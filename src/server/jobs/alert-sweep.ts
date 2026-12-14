import { and, asc, count, eq, inArray, isNotNull, isNull, lte, notInArray, sql } from "drizzle-orm";
import { addDaysISO, diffDaysISO, fmtVN } from "@/lib/dates";
import { severityLabels } from "@/lib/labels";
import { db, type DbOrTx } from "@/server/db";
import {
  alertRecipients,
  alerts,
  areas,
  assessments,
  correctiveActions,
  courses,
  enrollments,
  redTags,
  cycleCriteriaSets,
  cycleUnits,
  cycles,
  roles,
  units,
  user,
  userRoles,
} from "@/server/db/schema";
import { escalationFor, type EscalationStage, type RecipientGroup } from "@/server/domain/alerts/escalation-rules";
import { unitUsersWithRoles, usersWithRoles } from "@/server/notify/notify";
import { raiseAlert } from "@/server/services/alerts";
import { correctiveDueBatch } from "@/server/services/corrective";
import { redTagBacklogBatch } from "@/server/services/red-tags";
import { redTagReviewDue } from "@/server/domain/red-tags/red-tag-rules";
import { readSetting } from "@/server/settings/get-setting";
import { basicTrainedIds, markOverdueEnrollments, scoringCertifiedIds } from "@/server/services/training";

export type SweepPhase = "resolve" | "corrective" | "self" | "scorer" | "training" | "redtag" | "done";
export interface SweepCursor {
  phase: SweepPhase;
  lastId: string | null;
}
export interface SweepOptions {
  conn?: DbOrTx;
  cursor?: SweepCursor | null;
  batchSize?: number;
  /** Thời gian tối đa (ms) trước khi lưu con trỏ và dừng; lần chạy sau tiếp tục (docs/02 mục 6). */
  budgetMs?: number;
  saveCursor?: (c: SweepCursor, processed: number) => Promise<void>;
}

const PHASES: SweepPhase[] = ["resolve", "corrective", "self", "scorer", "training", "redtag", "done"];

function dueText(stage: EscalationStage, due: string) {
  if (stage.daysOverdue < 0) return `còn ${-stage.daysOverdue} ngày (hạn ${fmtVN(due)})`;
  if (stage.daysOverdue === 0) return `đến hạn hôm nay (${fmtVN(due)})`;
  return `quá hạn ${stage.daysOverdue} ngày (hạn ${fmtVN(due)})`;
}

async function recipientsFor(
  conn: DbOrTx,
  groups: RecipientGroup[],
  unitId: string,
  responsibleUserId: string | null,
  coordsCache: { ids?: string[] },
) {
  const ids: string[] = [];
  const unitRoles = groups.filter((g): g is "unit_focal" | "unit_head" => g === "unit_focal" || g === "unit_head");
  if (unitRoles.length) ids.push(...(await unitUsersWithRoles(conn, [unitId], unitRoles)).map((p) => p.id));
  if (groups.includes("responsible") && responsibleUserId) ids.push(responsibleUserId);
  if (groups.includes("coordinator")) {
    coordsCache.ids ??= await usersWithRoles(conn, ["coordinator"]);
    ids.push(...coordsCache.ids);
  }
  return [...new Set(ids)];
}

/** Đóng cảnh báo của việc đã đóng / đã gửi xác nhận, và của phiếu tự đánh giá đã nộp đủ. */
async function resolvePhase(conn: DbOrTx) {
  const r1 = await conn
    .update(alerts)
    .set({ status: "resolved", resolvedAt: new Date() })
    .where(
      and(
        eq(alerts.status, "open"),
        eq(alerts.subjectType, "corrective_action"),
        inArray(
          alerts.subjectId,
          conn
            .select({ id: correctiveActions.id })
            .from(correctiveActions)
            .where(inArray(correctiveActions.status, ["closed", "pending_verification"])),
        ),
      ),
    )
    .returning({ id: alerts.id });
  const r2 = await conn
    .update(alerts)
    .set({ status: "resolved", resolvedAt: new Date() })
    .where(
      and(
        eq(alerts.status, "open"),
        eq(alerts.subjectType, "red_tag"),
        inArray(alerts.subjectId, conn.select({ id: redTags.id }).from(redTags).where(notInArray(redTags.status, ["tagged", "pending_decision"]))),
      ),
    )
    .returning({ id: alerts.id });
  const r3 = await conn
    .update(alerts)
    .set({ status: "resolved", resolvedAt: new Date() })
    .where(
      and(
        eq(alerts.status, "open"),
        eq(alerts.subjectType, "enrollment"),
        inArray(alerts.subjectId, conn.select({ id: enrollments.id }).from(enrollments).where(eq(enrollments.status, "completed"))),
      ),
    )
    .returning({ id: alerts.id });
  return r1.length + r2.length + r3.length;
}

/** Số khu vực của đơn vị trong chu kỳ chưa nộp tự đánh giá. */
async function missingSelfAssessments(conn: DbOrTx, cycleId: string, unitId: string) {
  const [r] = await conn
    .select({ n: count() })
    .from(areas)
    .innerJoin(cycleCriteriaSets, and(eq(cycleCriteriaSets.cycleId, cycleId), eq(cycleCriteriaSets.areaTypeId, areas.areaTypeId)))
    .where(
      and(
        eq(areas.unitId, unitId),
        eq(areas.isActive, true),
        isNull(areas.deletedAt),
        sql`not exists (select 1 from ${assessments} a where a.area_id = ${areas.id} and a.cycle_id = ${cycleId}
              and a.kind = 'self' and a.status in ('submitted','pending_review','approved'))`,
      ),
    );
  return r?.n ?? 0;
}

/**
 * Quét cảnh báo hằng đêm (BR-27..BR-30): overdue_corrective, late_self_assessment, untrained_scorer, training_overdue.
 * Idempotent nhờ dedupe_key; xử lý theo lô với con trỏ để chạy tiếp nếu hết thời gian.
 */
export async function runAlertSweep(runDate: string, opts: SweepOptions = {}) {
  const conn = opts.conn ?? db;
  const batch = opts.batchSize ?? 200;
  const started = Date.now();
  const budget = opts.budgetMs ?? 45_000;
  const cfg = {
    remindBeforeDays: await readSetting("remind_before_days", conn),
    escalateAfterDays: await readSetting("escalate_after_days", conn),
    redTagReviewDays: await readSetting("red_tag_review_days", conn),
  };
  const horizon = addDaysISO(runDate, cfg.remindBeforeDays);
  const coords: { ids?: string[] } = {};
  let cursor: SweepCursor = opts.cursor ?? { phase: "resolve", lastId: null };
  let processed = 0;
  let raised = 0;
  const outOfTime = () => Date.now() - started > budget;

  while (cursor.phase !== "done") {
    if (cursor.phase === "resolve") {
      processed += await resolvePhase(conn);
      cursor = { phase: "corrective", lastId: null };
      continue;
    }

    if (cursor.phase === "corrective") {
      const rows = await correctiveDueBatch(conn, horizon, cursor.lastId, batch);
      for (const ca of rows) {
        const stage = escalationFor(ca.dueOn!, runDate, cfg);
        if (!stage) continue;
        const to = await recipientsFor(conn, stage.recipients, ca.unitId, ca.responsibleUserId, coords);
        const id = await raiseAlert(conn, {
          type: "overdue_corrective",
          level: stage.level,
          stage: stage.stage,
          subjectType: "corrective_action",
          subjectId: ca.id,
          unitId: ca.unitId,
          areaId: ca.areaId,
          dueReferenceOn: ca.dueOn,
          message: `${ca.code} (${severityLabels[ca.severity]}) tại ${ca.areaName}, ${ca.unitName}: ${dueText(stage, ca.dueOn!)}`,
          recipients: to,
          link: `/corrective/${ca.id}`,
          isDemo: ca.isDemo,
        });
        if (id) raised++;
        processed++;
      }
      cursor = rows.length < batch ? { phase: "self", lastId: null } : { phase: "corrective", lastId: rows[rows.length - 1]!.id };
    } else if (cursor.phase === "self") {
      const rows = await conn
        .select({
          id: cycleUnits.id,
          cycleId: cycleUnits.cycleId,
          unitId: cycleUnits.unitId,
          dueOn: cycleUnits.selfAssessmentDueOn,
          unitName: units.name,
          cycleName: cycles.name,
          isDemo: cycles.isDemo,
        })
        .from(cycleUnits)
        .innerJoin(cycles, eq(cycles.id, cycleUnits.cycleId))
        .innerJoin(units, eq(units.id, cycleUnits.unitId))
        .where(
          and(
            eq(cycles.status, "open"),
            isNotNull(cycleUnits.selfAssessmentDueOn),
            lte(cycleUnits.selfAssessmentDueOn, horizon),
            cursor.lastId ? sql`${cycleUnits.id} > ${cursor.lastId}` : undefined,
          ),
        )
        .orderBy(asc(cycleUnits.id))
        .limit(batch);
      for (const cu of rows) {
        const stage = escalationFor(cu.dueOn!, runDate, cfg);
        if (!stage) continue;
        const missing = await missingSelfAssessments(conn, cu.cycleId, cu.unitId);
        processed++;
        if (missing === 0) {
          await conn
            .update(alerts)
            .set({ status: "resolved", resolvedAt: new Date() })
            .where(and(eq(alerts.subjectType, "cycle_unit"), eq(alerts.subjectId, cu.id), eq(alerts.status, "open")));
          continue;
        }
        const groups = stage.recipients.filter((g) => g !== "responsible");
        const to = await recipientsFor(conn, groups, cu.unitId, null, coords);
        const id = await raiseAlert(conn, {
          type: "late_self_assessment",
          level: stage.level,
          stage: stage.stage,
          subjectType: "cycle_unit",
          subjectId: cu.id,
          unitId: cu.unitId,
          dueReferenceOn: cu.dueOn,
          message: `${cu.unitName} còn ${missing} khu vực chưa nộp tự đánh giá kỳ ${cu.cycleName}: ${dueText(stage, cu.dueOn!)}`,
          recipients: to,
          link: "/self-assessments",
          isDemo: cu.isDemo,
        });
        if (id) raised++;
      }
      cursor = rows.length < batch ? { phase: "scorer", lastId: null } : { phase: "self", lastId: rows[rows.length - 1]!.id };
    } else if (cursor.phase === "scorer") {
      // untrained_scorer (BR-24, BR-29.6, P10): người đang được giao chấm mà chưa hoàn thành khóa 5S cơ bản,
      // hoặc kiểm tra viên chưa hoàn thành khóa Kiểm tra viên nội bộ (Ban Điều phối được miễn khóa này).
      const rows = await conn
        .select({
          id: assessments.id,
          assessorId: user.id,
          assessorName: user.name,
          areaId: areas.id,
          areaName: areas.name,
          unitId: areas.unitId,
          isDemo: assessments.isDemo,
        })
        .from(assessments)
        .innerJoin(cycles, eq(cycles.id, assessments.cycleId))
        .innerJoin(user, eq(user.id, assessments.assessorId))
        .innerJoin(areas, eq(areas.id, assessments.areaId))
        .where(
          and(
            eq(cycles.status, "open"),
            eq(assessments.kind, "inspection"),
            inArray(assessments.status, ["not_started", "in_progress"]),
            cursor.lastId ? sql`${assessments.id} > ${cursor.lastId}` : undefined,
          ),
        )
        .orderBy(asc(assessments.id))
        .limit(batch);
      const people = [...new Set(rows.map((r) => r.assessorId))];
      const coordinatorIds = new Set(
        people.length
          ? (
              await conn
                .select({ id: userRoles.userId })
                .from(userRoles)
                .innerJoin(roles, eq(roles.id, userRoles.roleId))
                .where(and(eq(roles.code, "coordinator"), inArray(userRoles.userId, people)))
            ).map((r) => r.id)
          : [],
      );
      const basicOk = await basicTrainedIds(conn, people);
      const scoringOk = await scoringCertifiedIds(conn, people);
      for (const r of rows) {
        processed++;
        const missing: string[] = [];
        if (!basicOk.has(r.assessorId)) missing.push("khóa 5S cơ bản");
        if (!coordinatorIds.has(r.assessorId) && !scoringOk.has(r.assessorId)) missing.push("khóa Kiểm tra viên nội bộ");
        if (missing.length === 0) continue;
        coords.ids ??= await usersWithRoles(conn, ["coordinator"]);
        const id = await raiseAlert(conn, {
          type: "untrained_scorer",
          level: "escalated",
          stage: "assigned",
          subjectType: "assessment",
          subjectId: r.id,
          unitId: r.unitId,
          areaId: r.areaId,
          message: `${r.assessorName} chưa hoàn thành ${missing.join(" và ")} nhưng đang được giao chấm ${r.areaName}`,
          recipients: coords.ids,
          link: `/inspections/${r.id}`,
          isDemo: r.isDemo,
        });
        if (id) raised++;
      }
      cursor = rows.length < batch ? { phase: "training", lastId: null } : { phase: "scorer", lastId: rows[rows.length - 1]!.id };
    } else if (cursor.phase === "training") {
      // Khóa đào tạo quá hạn (P10): gắn trạng thái overdue rồi nhắc người học và lãnh đạo đơn vị.
      if (!cursor.lastId) processed += await markOverdueEnrollments(conn, runDate);
      const rows = await conn
        .select({
          id: enrollments.id,
          userId: enrollments.userId,
          userName: user.name,
          unitId: user.unitId,
          courseId: courses.id,
          courseName: courses.name,
          dueOn: enrollments.dueOn,
          isDemo: enrollments.isDemo,
        })
        .from(enrollments)
        .innerJoin(user, eq(user.id, enrollments.userId))
        .innerJoin(courses, eq(courses.id, enrollments.courseId))
        .where(
          and(
            eq(enrollments.status, "overdue"),
            eq(user.isActive, true),
            eq(courses.isActive, true),
            cursor.lastId ? sql`${enrollments.id} > ${cursor.lastId}` : undefined,
          ),
        )
        .orderBy(asc(enrollments.id))
        .limit(batch);
      for (const r of rows) {
        processed++;
        const days = diffDaysISO(r.dueOn, runDate);
        // Leo thang lên Ban Điều phối khi quá mốc leo thang cuối cùng (escalate_after_days).
        const escalate = cfg.escalateAfterDays.length > 0 && days >= Math.max(...cfg.escalateAfterDays);
        const leads = r.unitId ? (await unitUsersWithRoles(conn, [r.unitId], ["unit_head", "unit_focal"])).map((p) => p.id) : [];
        if (escalate || leads.length === 0) coords.ids ??= await usersWithRoles(conn, ["coordinator"]);
        const id = await raiseAlert(conn, {
          type: "training_overdue",
          level: escalate ? "escalated" : "warning",
          stage: escalate ? "escalated" : "overdue",
          subjectType: "enrollment",
          subjectId: r.id,
          unitId: r.unitId,
          dueReferenceOn: r.dueOn,
          message: `${r.userName} chưa hoàn thành khóa "${r.courseName}", quá hạn ${days} ngày (hạn ${fmtVN(r.dueOn)})`,
          recipients: [r.userId, ...leads, ...(escalate || leads.length === 0 ? (coords.ids ?? []) : [])],
          link: `/training/${r.courseId}`,
          isDemo: r.isDemo,
        });
        if (id) raised++;
      }
      cursor = rows.length < batch ? { phase: "redtag", lastId: null } : { phase: "training", lastId: rows[rows.length - 1]!.id };
    } else if (cursor.phase === "redtag") {
      // BR-26: chưa chốt red_tag_review_days (null) thì không phát cảnh báo tồn đọng.
      const rows = await redTagBacklogBatch(conn, runDate, cfg.redTagReviewDays, cursor.lastId, batch);
      for (const r of rows) {
        const due = redTagReviewDue(r.taggedOn, cfg.redTagReviewDays)!;
        const recipients = (await unitUsersWithRoles(conn, [r.unitId], ["unit_focal", "unit_head"])).map((p) => p.id);
        const id = await raiseAlert(conn, {
          type: "red_tag_backlog",
          level: "warning",
          stage: "overdue",
          subjectType: "red_tag",
          subjectId: r.id,
          unitId: r.unitId,
          areaId: r.areaId,
          message: `Thẻ đỏ ${r.code} (${r.itemName}) tại ${r.areaName} quá hạn xem xét ${fmtVN(due)}`,
          dueReferenceOn: due,
          recipients,
          link: `/red-tags/${r.id}`,
          isDemo: r.isDemo,
        });
        if (id) raised++;
        processed++;
      }
      cursor = rows.length < batch ? { phase: "done", lastId: null } : { phase: "redtag", lastId: rows[rows.length - 1]!.id };
    }
    if (cursor.phase !== "done" && outOfTime()) {
      await opts.saveCursor?.(cursor, processed);
      return { processed, raised, done: false, cursor };
    }
  }
  return { processed, raised, done: true, cursor };
}

export function isSweepCursor(c: unknown): c is SweepCursor {
  return !!c && typeof c === "object" && PHASES.includes((c as SweepCursor).phase);
}

/** Số người nhận chưa đọc của một cảnh báo (BR-28), dùng cho báo cáo tuần. */
export async function unreadRecipients(conn: DbOrTx, alertId: string) {
  const [r] = await conn
    .select({ n: count() })
    .from(alertRecipients)
    .where(and(eq(alertRecipients.alertId, alertId), isNull(alertRecipients.readAt)));
  return r?.n ?? 0;
}
