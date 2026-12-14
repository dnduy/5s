import {
  aliasedTable,
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { z } from "zod";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { addDaysISO, diffDaysISO, fmtVN, todayVN } from "@/lib/dates";
import { severityLabels, type CorrectiveStatus, type Severity } from "@/lib/labels";
import type { DbOrTx } from "@/server/db";
import {
  areas,
  assessmentItemMedia,
  assessmentItems,
  assessments,
  correctiveActionMedia,
  correctiveActionUpdates,
  correctiveActions,
  criteria,
  cycles,
  riskCriteria,
  units,
  user,
} from "@/server/db/schema";
import { auditLog } from "@/server/audit/audit-logger";
import type { Actor } from "@/server/authz/actor";
import { assertCan, can, hasPerm, scopeOf } from "@/server/authz/authorize";
import {
  assertDutySegregation,
  dutyConflict,
  dutyMessage,
  registerCloseDutyChecker,
} from "@/server/authz/duty-segregation";
import {
  isOverdue,
  nextCorrectiveStatus,
  type CorrectiveEvent,
} from "@/server/domain/corrective/corrective-state";
import { resolveDueOn } from "@/server/domain/corrective/deadline-resolver";
import { saveEvidence } from "@/server/media/evidence-storage";
import { notifyInApp, unitUsersWithRoles, usersWithRoles } from "@/server/notify/notify";
import { readSetting } from "@/server/settings/get-setting";
import { responsibleOn } from "./areas";
import { eligibleAssessors } from "./inspections";
import { resolveAlertsFor } from "./alerts";

type ActorLike = Pick<Actor, "id" | "unitId" | "perms">;

const MAX_AFTER_PHOTOS = 6;
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày không hợp lệ.");

function assertUuid(id: string, what = "việc khắc phục") {
  if (!z.uuid().safeParse(id).success) throw new NotFoundError(`Không tìm thấy ${what}.`);
}

/* ===================== BR-23: đã đóng việc ở khu vực trong kỳ ===================== */

async function hasClosed(conn: DbOrTx, userId: string, areaId: string, cycleId: string) {
  const row = await conn.query.correctiveActions.findFirst({
    columns: { id: true },
    where: and(
      eq(correctiveActions.closedBy, userId),
      eq(correctiveActions.areaId, areaId),
      eq(correctiveActions.cycleId, cycleId),
    ),
  });
  return !!row;
}
registerCloseDutyChecker(hasClosed);

/* ===================== BR-18: tự sinh yêu cầu khắc phục ===================== */

async function nextCode(tx: DbOrTx, cycleCode: string) {
  const res = await tx.execute<{ n: string }>(sql`select nextval('corrective_code_seq')::text as n`);
  const n = res.rows[0]?.n ?? "0";
  return `KP-${cycleCode}-${n.padStart(6, "0")}`;
}

/**
 * Sinh việc khắc phục cho mọi dòng có điểm ≤ corrective_threshold của một phiếu (BR-18).
 * Chạy trong transaction của thao tác duyệt / công bố. Mỗi (khu vực, tiêu chí, kỳ) có tối đa 1 việc đang mở:
 * phát sinh lại thì ghi nhật ký "Phát sinh lại" vào việc cũ.
 */
export async function generateCorrectiveActions(
  tx: DbOrTx,
  assessmentId: string,
  actorId: string,
  today = todayVN(),
) {
  const [a] = await tx
    .select({
      id: assessments.id,
      kind: assessments.kind,
      cycleId: assessments.cycleId,
      cycleCode: cycles.code,
      areaId: assessments.areaId,
      areaName: areas.name,
      unitId: areas.unitId,
      isDemo: assessments.isDemo,
    })
    .from(assessments)
    .innerJoin(areas, eq(areas.id, assessments.areaId))
    .innerJoin(cycles, eq(cycles.id, assessments.cycleId))
    .where(eq(assessments.id, assessmentId));
  if (!a) return { created: 0, recurred: 0 };
  const threshold = await readSetting("corrective_threshold", tx);
  const dueDays = await readSetting("due_days", tx);
  const items = await tx
    .select({
      id: assessmentItems.id,
      criterionId: assessmentItems.criterionId,
      score: assessmentItems.score,
      code: criteria.code,
      content: criteria.content,
      note: assessmentItems.note,
      rootCause: assessmentItems.rootCause,
      proposedAction: assessmentItems.proposedAction,
      severity: sql<Severity>`coalesce(${assessmentItems.severity}, ${criteria.defaultSeverity})`,
    })
    .from(assessmentItems)
    .innerJoin(criteria, eq(criteria.id, assessmentItems.criterionId))
    .where(
      and(
        eq(assessmentItems.assessmentId, assessmentId),
        isNotNull(assessmentItems.score),
        lte(assessmentItems.score, threshold),
      ),
    );
  if (items.length === 0) return { created: 0, recurred: 0 };

  const responsible = await responsibleOn(tx, a.areaId, today);
  const source = a.kind === "self" ? "phiếu tự đánh giá" : "phiếu kiểm tra";
  let created = 0;
  let recurred = 0;
  let procurement = 0;
  for (const it of items) {
    const photos = await tx
      .select({ mediaId: assessmentItemMedia.mediaId })
      .from(assessmentItemMedia)
      .where(eq(assessmentItemMedia.assessmentItemId, it.id));
    const existing = await tx.query.correctiveActions.findFirst({
      where: and(
        eq(correctiveActions.areaId, a.areaId),
        eq(correctiveActions.criterionId, it.criterionId),
        eq(correctiveActions.cycleId, a.cycleId),
        ne(correctiveActions.status, "closed"),
      ),
    });
    if (existing) {
      if (existing.assessmentItemId === it.id) continue;
      await tx.insert(correctiveActionUpdates).values({
        correctiveActionId: existing.id,
        userId: actorId,
        type: "recurred",
        content: `Tiêu chí ${it.code} tiếp tục bị chấm ${it.score} ở ${source}.`,
      });
      if (photos.length)
        await tx
          .insert(correctiveActionMedia)
          .values(
            photos.map((p) => ({
              correctiveActionId: existing.id,
              mediaId: p.mediaId,
              kind: "before" as const,
            })),
          )
          .onConflictDoNothing();
      await auditLog(tx, {
        userId: actorId,
        action: "update",
        type: "corrective_action",
        id: existing.id,
        after: { recurredFrom: it.id },
      });
      recurred++;
      continue;
    }
    const dueOn = resolveDueOn(it.severity, today, dueDays);
    const parts = [`Tiêu chí ${it.code}: ${it.content}`];
    if (it.rootCause) parts.push(`Nguyên nhân: ${it.rootCause}`);
    if (it.proposedAction) parts.push(`Đề xuất: ${it.proposedAction}`);
    else if (it.note) parts.push(`Ghi chú: ${it.note}`);
    const code = await nextCode(tx, a.cycleCode);
    const [ca] = await tx
      .insert(correctiveActions)
      .values({
        code,
        assessmentItemId: it.id,
        assessmentId: a.id,
        cycleId: a.cycleId,
        areaId: a.areaId,
        unitId: a.unitId,
        criterionId: it.criterionId,
        severity: it.severity,
        dueOn,
        responsibleUserId: responsible?.id ?? null,
        status: "new",
        description: parts.join("\n"),
        isDemo: a.isDemo,
      })
      .returning({ id: correctiveActions.id });
    if (!ca) throw new Error("Không tạo được việc khắc phục.");
    await tx.insert(correctiveActionUpdates).values({
      correctiveActionId: ca.id,
      userId: actorId,
      type: "create",
      content: `Phát sinh từ ${source}. ${dueOn ? `Hạn: ${fmtVN(dueOn)}.` : "Chờ Ban Điều phối duyệt hạn."}`,
      newDueOn: dueOn,
    });
    if (photos.length)
      await tx
        .insert(correctiveActionMedia)
        .values(
          photos.map((p) => ({ correctiveActionId: ca.id, mediaId: p.mediaId, kind: "before" as const })),
        );
    await auditLog(tx, {
      userId: actorId,
      action: "create",
      type: "corrective_action",
      id: ca.id,
      after: { code, severity: it.severity, dueOn, assessmentItemId: it.id },
    });
    created++;
    if (it.severity === "procurement") procurement++;
  }
  if (created > 0) {
    const people = await unitUsersWithRoles(tx, [a.unitId], ["unit_focal", "unit_head"]);
    await notifyInApp(tx, [...people.map((p) => p.id), ...(responsible ? [responsible.id] : [])], {
      type: "corrective_created",
      title: `${created} việc khắc phục mới tại ${a.areaName}`,
      body: "Cập nhật tiến độ và gửi ảnh sau khi xử lý xong.",
      link: "/corrective",
    });
  }
  if (procurement > 0) {
    const coords = await usersWithRoles(tx, ["coordinator"]);
    await notifyInApp(tx, coords, {
      type: "corrective_due_pending",
      title: `${procurement} việc cần mua sắm, sửa chữa tại ${a.areaName} chờ duyệt hạn`,
      link: "/corrective?view=due_pending",
    });
  }
  return { created, recurred };
}

/* ===================== Phạm vi xem ===================== */

export type CorrectiveScope = "global" | "unit" | "assigned";

export function correctiveViewScope(actor: ActorLike): CorrectiveScope | null {
  if (
    scopeOf(actor, "corrective.verify_close") === "global" ||
    scopeOf(actor, "corrective.approve_due") === "global" ||
    scopeOf(actor, "dashboard.school") === "global"
  )
    return "global";
  if (
    actor.unitId &&
    (scopeOf(actor, "corrective.update") === "unit" || scopeOf(actor, "dashboard.unit") === "unit")
  )
    return "unit";
  if (scopeOf(actor, "corrective.verify_close") === "assigned") return "assigned";
  return null;
}

function scopeCondition(actor: ActorLike): SQL | undefined {
  const s = correctiveViewScope(actor);
  if (!s) throw new ForbiddenError("Bạn không có quyền xem việc khắc phục.");
  if (s === "global") return undefined;
  // Kiểm tra viên vừa thuộc một đơn vị vừa được giao phúc tra: thấy cả hai.
  const assigned =
    scopeOf(actor, "corrective.verify_close") === "assigned"
      ? eq(correctiveActions.verifierUserId, actor.id)
      : undefined;
  if (s === "unit")
    return assigned
      ? or(eq(correctiveActions.unitId, actor.unitId!), assigned)
      : eq(correctiveActions.unitId, actor.unitId!);
  return assigned;
}

/* ===================== Danh sách ===================== */

export const correctiveFilterSchema = z.object({
  view: z
    .enum(["open", "overdue", "doing", "waiting", "due_pending", "closed", "all"])
    .optional()
    .default("open"),
  severity: z
    .enum(["safety", "housekeeping", "procurement"])
    .optional()
    .or(z.literal("").transform(() => undefined)),
  unitId: z
    .uuid()
    .optional()
    .or(z.literal("").transform(() => undefined)),
  areaId: z
    .uuid()
    .optional()
    .or(z.literal("").transform(() => undefined)),
  cycleId: z
    .uuid()
    .optional()
    .or(z.literal("").transform(() => undefined)),
});
export type CorrectiveFilter = z.input<typeof correctiveFilterSchema>;

const OPEN: CorrectiveStatus[] = ["new", "in_progress", "pending_verification", "rework"];
const DOING: CorrectiveStatus[] = ["new", "in_progress", "rework"];

function viewCondition(view: string, today: string): SQL | undefined {
  switch (view) {
    case "open":
      return inArray(correctiveActions.status, OPEN);
    case "overdue":
      return and(inArray(correctiveActions.status, DOING), lt(correctiveActions.dueOn, today));
    case "doing":
      return inArray(correctiveActions.status, DOING);
    case "waiting":
      return eq(correctiveActions.status, "pending_verification");
    case "due_pending":
      return and(
        eq(correctiveActions.severity, "procurement"),
        isNull(correctiveActions.dueOn),
        ne(correctiveActions.status, "closed"),
      );
    case "closed":
      return eq(correctiveActions.status, "closed");
    default:
      return undefined;
  }
}

/**
 * Lỗi lặp (docs/07 mục 4): tiêu chí cùng khu vực đã vào risk_criteria của chính kỳ sinh ra việc khắc phục,
 * hoặc của kỳ đã đóng ngay trước kỳ đó (việc ở kỳ đang mở lặp lại lỗi nhiều kỳ trước).
 */
const isRepeatSql = sql<boolean>`exists (select 1 from ${riskCriteria} where ${riskCriteria.areaId} = ${correctiveActions.areaId} and ${riskCriteria.criterionCode} = ${criteria.code} and (${riskCriteria.cycleId} = ${correctiveActions.cycleId} or ${riskCriteria.cycleId} = (select pc.id from ${cycles} pc where pc.status = 'closed' and pc.ends_on < (select cc.starts_on from ${cycles} cc where cc.id = ${correctiveActions.cycleId}) order by pc.ends_on desc limit 1)))`;

export async function listCorrective(
  conn: DbOrTx,
  actor: ActorLike,
  input: CorrectiveFilter = {},
  today = todayVN(),
) {
  const f = correctiveFilterSchema.parse(input);
  const scope = scopeCondition(actor);
  const filters = and(
    scope,
    f.severity ? eq(correctiveActions.severity, f.severity) : undefined,
    f.unitId ? eq(correctiveActions.unitId, f.unitId) : undefined,
    f.areaId ? eq(correctiveActions.areaId, f.areaId) : undefined,
    f.cycleId ? eq(correctiveActions.cycleId, f.cycleId) : undefined,
  );
  const rows = await conn
    .select({
      id: correctiveActions.id,
      code: correctiveActions.code,
      severity: correctiveActions.severity,
      status: correctiveActions.status,
      dueOn: correctiveActions.dueOn,
      returnCount: correctiveActions.returnCount,
      description: correctiveActions.description,
      criterionCode: criteria.code,
      criterionContent: criteria.content,
      areaName: areas.name,
      unitName: units.name,
      cycleName: cycles.name,
      closedAt: correctiveActions.closedAt,
      isRepeat: isRepeatSql,
    })
    .from(correctiveActions)
    .innerJoin(criteria, eq(criteria.id, correctiveActions.criterionId))
    .innerJoin(areas, eq(areas.id, correctiveActions.areaId))
    .innerJoin(units, eq(units.id, correctiveActions.unitId))
    .innerJoin(cycles, eq(cycles.id, correctiveActions.cycleId))
    .where(and(filters, viewCondition(f.view, today)))
    .orderBy(
      sql`case when ${isRepeatSql} then 0 else 1 end`,
      sql`case ${correctiveActions.severity} when 'safety' then 0 when 'housekeeping' then 1 else 2 end`,
      sql`${correctiveActions.dueOn} asc nulls last`,
      asc(correctiveActions.code),
    )
    .limit(500);

  const counts: Record<string, number> = {};
  for (const v of ["open", "overdue", "doing", "waiting", "due_pending", "closed"]) {
    const [c] = await conn
      .select({ n: count() })
      .from(correctiveActions)
      .where(and(filters, viewCondition(v, today)));
    counts[v] = c?.n ?? 0;
  }
  const media = rows.length
    ? await conn
        .select({
          id: correctiveActionMedia.correctiveActionId,
          mediaId: correctiveActionMedia.mediaId,
          kind: correctiveActionMedia.kind,
        })
        .from(correctiveActionMedia)
        .where(
          inArray(
            correctiveActionMedia.correctiveActionId,
            rows.map((r) => r.id),
          ),
        )
        .orderBy(asc(correctiveActionMedia.createdAt))
    : [];
  return {
    filter: f,
    counts,
    scope: correctiveViewScope(actor),
    rows: rows.map((r) => ({
      ...r,
      overdue: isOverdue({ status: r.status, dueOn: r.dueOn }, today),
      daysLeft: r.dueOn ? diffDaysISO(today, r.dueOn) : null,
      beforeId: media.find((m) => m.id === r.id && m.kind === "before")?.mediaId ?? null,
      afterId: media.findLast((m) => m.id === r.id && m.kind === "after")?.mediaId ?? null,
    })),
  };
}

/** Số việc cần chú ý cho huy hiệu menu: đang làm hoặc quá hạn trong phạm vi (giống bản mẫu). */
export async function correctiveBadge(conn: DbOrTx, actor: ActorLike) {
  if (!correctiveViewScope(actor)) return 0;
  const cond =
    scopeOf(actor, "corrective.verify_close") === "global"
      ? or(
          eq(correctiveActions.status, "pending_verification"),
          and(
            eq(correctiveActions.severity, "procurement"),
            isNull(correctiveActions.dueOn),
            ne(correctiveActions.status, "closed"),
          ),
        )
      : scopeOf(actor, "corrective.verify_close") === "assigned" &&
          scopeOf(actor, "corrective.update") !== "unit"
        ? eq(correctiveActions.status, "pending_verification")
        : inArray(correctiveActions.status, DOING);
  const [c] = await conn
    .select({ n: count() })
    .from(correctiveActions)
    .where(and(scopeCondition(actor), cond));
  return c?.n ?? 0;
}

export async function correctiveFilterOptions(conn: DbOrTx, actor: ActorLike) {
  const scope = correctiveViewScope(actor);
  const unitRows =
    scope === "global"
      ? await conn.select({ id: units.id, name: units.name }).from(units).orderBy(asc(units.name))
      : [];
  const areaRows = await conn
    .select({ id: areas.id, name: areas.name, unitId: areas.unitId })
    .from(areas)
    .where(scope === "unit" && actor.unitId ? eq(areas.unitId, actor.unitId) : undefined)
    .orderBy(asc(areas.name));
  const cycleRows = await conn
    .select({ id: cycles.id, name: cycles.name })
    .from(cycles)
    .orderBy(desc(cycles.startsOn));
  return { units: unitRows, areas: scope === "assigned" ? [] : areaRows, cycles: cycleRows };
}

/* ===================== Chi tiết ===================== */

async function lockCorrective(tx: DbOrTx, id: string) {
  assertUuid(id);
  const [ca] = await tx.select().from(correctiveActions).where(eq(correctiveActions.id, id)).for("update");
  if (!ca) throw new NotFoundError("Không tìm thấy việc khắc phục.");
  return ca;
}
type Locked = Awaited<ReturnType<typeof lockCorrective>>;

function assertTransition(ca: Locked, ev: CorrectiveEvent) {
  const next = nextCorrectiveStatus(ca.status, ev);
  if (!next) {
    if (ca.status === "closed") throw new ValidationError("Việc khắc phục đã đóng.");
    if (ca.status === "pending_verification" && (ev === "progress" || ev === "submit"))
      throw new ValidationError("Việc đang chờ xác nhận, chưa cập nhật thêm được.");
    throw new ValidationError("Việc chưa được gửi xác nhận.");
  }
  return next;
}

function assertUnitCanUpdate(actor: ActorLike, ca: Locked) {
  assertCan(
    actor,
    "corrective.update",
    { unitId: ca.unitId },
    "Chỉ Đầu mối 5S hoặc Trưởng đơn vị thực hiện mới cập nhật được việc này.",
  );
}

/** Ai được xác nhận đạt / yêu cầu làm lại (BR-21). Trả về lý do không được, hoặc null. */
async function verifyProblem(conn: DbOrTx, actor: ActorLike, ca: Locked): Promise<string | null> {
  const s = scopeOf(actor, "corrective.verify_close");
  if (!s) return "Chỉ Ban Điều phối hoặc kiểm tra viên được giao mới xác nhận được việc khắc phục.";
  if (s === "assigned" && ca.verifierUserId !== actor.id) return "Bạn không được giao phúc tra việc này.";
  const me = await conn.query.user.findFirst({ where: eq(user.id, actor.id), columns: { unitId: true } });
  if ((me?.unitId ?? actor.unitId) === ca.unitId)
    return "Người thuộc đơn vị thực hiện không được đóng việc khắc phục.";
  if (ca.responsibleUserId === actor.id)
    return "Người phụ trách khu vực không được tự xác nhận việc của mình.";
  const done = await dutyConflict(conn, actor.id, ca.areaId, ca.cycleId, "close");
  if (done) return dutyMessage(done, "close");
  return null;
}

async function assertCanVerify(tx: DbOrTx, actor: ActorLike, ca: Locked) {
  const p = await verifyProblem(tx, actor, ca);
  if (p) throw new ForbiddenError(p);
  await assertDutySegregation(tx, actor, ca.areaId, ca.cycleId, "close");
}

async function addUpdate(
  tx: DbOrTx,
  caId: string,
  userId: string,
  type: typeof correctiveActionUpdates.$inferInsert.type,
  content: string | null,
  newDueOn: string | null = null,
) {
  await tx
    .insert(correctiveActionUpdates)
    .values({ correctiveActionId: caId, userId, type, content, newDueOn });
}

async function unitAudience(tx: DbOrTx, ca: Locked) {
  const people = await unitUsersWithRoles(tx, [ca.unitId], ["unit_focal", "unit_head"]);
  return [...people.map((p) => p.id), ...(ca.responsibleUserId ? [ca.responsibleUserId] : [])];
}

export async function loadCorrective(conn: DbOrTx, actor: ActorLike, id: string, today = todayVN()) {
  assertUuid(id);
  const verifier = aliasedTable(user, "verifier");
  const responsible = aliasedTable(user, "responsible");
  const closer = aliasedTable(user, "closer");
  const [ca] = await conn
    .select({
      ca: correctiveActions,
      criterionCode: criteria.code,
      criterionContent: criteria.content,
      areaName: areas.name,
      unitName: units.name,
      cycleName: cycles.name,
      assessmentKind: assessments.kind,
      verifierName: verifier.name,
      responsibleName: responsible.name,
      closerName: closer.name,
    })
    .from(correctiveActions)
    .innerJoin(criteria, eq(criteria.id, correctiveActions.criterionId))
    .innerJoin(areas, eq(areas.id, correctiveActions.areaId))
    .innerJoin(units, eq(units.id, correctiveActions.unitId))
    .innerJoin(cycles, eq(cycles.id, correctiveActions.cycleId))
    .innerJoin(assessments, eq(assessments.id, correctiveActions.assessmentId))
    .leftJoin(verifier, eq(verifier.id, correctiveActions.verifierUserId))
    .leftJoin(responsible, eq(responsible.id, correctiveActions.responsibleUserId))
    .leftJoin(closer, eq(closer.id, correctiveActions.closedBy))
    .where(and(eq(correctiveActions.id, id), scopeCondition(actor)));
  if (!ca) throw new NotFoundError("Không tìm thấy việc khắc phục.");
  const c = ca.ca;
  const updates = await conn
    .select({
      id: correctiveActionUpdates.id,
      type: correctiveActionUpdates.type,
      content: correctiveActionUpdates.content,
      newDueOn: correctiveActionUpdates.newDueOn,
      createdAt: correctiveActionUpdates.createdAt,
      userName: user.name,
    })
    .from(correctiveActionUpdates)
    .leftJoin(user, eq(user.id, correctiveActionUpdates.userId))
    .where(eq(correctiveActionUpdates.correctiveActionId, id))
    .orderBy(asc(correctiveActionUpdates.createdAt));
  const media = await conn
    .select({ mediaId: correctiveActionMedia.mediaId, kind: correctiveActionMedia.kind })
    .from(correctiveActionMedia)
    .where(eq(correctiveActionMedia.correctiveActionId, id))
    .orderBy(asc(correctiveActionMedia.createdAt));

  const canUpdate =
    can(actor, "corrective.update", { unitId: c.unitId }) &&
    (c.status === "new" || c.status === "in_progress" || c.status === "rework");
  const verifyBlocked = c.status === "pending_verification" ? await verifyProblem(conn, actor, c) : null;
  const canVerify = c.status === "pending_verification" && !verifyBlocked;
  const canApproveDue =
    can(actor, "corrective.approve_due") && c.severity === "procurement" && c.status !== "closed";
  const canAssign = scopeOf(actor, "corrective.verify_close") === "global" && c.status !== "closed";
  const verifierOptions = canAssign
    ? (await eligibleAssessors(conn)).filter(
        (v) => !v.isCoordinator && v.unitId !== c.unitId && v.id !== c.responsibleUserId,
      )
    : [];
  return {
    ...c,
    criterionCode: ca.criterionCode,
    criterionContent: ca.criterionContent,
    areaName: ca.areaName,
    unitName: ca.unitName,
    cycleName: ca.cycleName,
    sourceKind: ca.assessmentKind,
    verifierName: ca.verifierName,
    responsibleName: ca.responsibleName,
    closerName: ca.closerName,
    overdue: isOverdue({ status: c.status, dueOn: c.dueOn }, today),
    daysLeft: c.dueOn ? diffDaysISO(today, c.dueOn) : null,
    updates,
    before: media.filter((m) => m.kind === "before").map((m) => m.mediaId),
    after: media.filter((m) => m.kind === "after").map((m) => m.mediaId),
    maxAfter: MAX_AFTER_PHOTOS,
    can: { update: canUpdate, verify: canVerify, approveDue: canApproveDue, assign: canAssign },
    verifyBlocked: hasPerm(actor, "corrective.verify_close") ? verifyBlocked : null,
    verifierOptions,
    today,
  };
}

/* ===================== Đơn vị cập nhật ===================== */

export const progressSchema = z.object({
  content: z.string().trim().min(1, "Nhập nội dung cập nhật.").max(2000),
});

export async function updateProgress(tx: DbOrTx, actor: ActorLike, id: string, input: unknown) {
  const v = progressSchema.parse(input);
  const ca = await lockCorrective(tx, id);
  assertUnitCanUpdate(actor, ca);
  const next = assertTransition(ca, "progress");
  if (next !== ca.status)
    await tx.update(correctiveActions).set({ status: next }).where(eq(correctiveActions.id, id));
  await addUpdate(tx, id, actor.id, "progress", v.content);
  await auditLog(tx, {
    userId: actor.id,
    action: "update",
    type: "corrective_action",
    id,
    before: { status: ca.status },
    after: { status: next },
  });
}

export async function addAfterPhoto(tx: DbOrTx, actor: ActorLike, id: string, bytes: Buffer) {
  const ca = await lockCorrective(tx, id);
  assertUnitCanUpdate(actor, ca);
  assertTransition(ca, "progress");
  const [n] = await tx
    .select({ n: count() })
    .from(correctiveActionMedia)
    .where(and(eq(correctiveActionMedia.correctiveActionId, id), eq(correctiveActionMedia.kind, "after")));
  if ((n?.n ?? 0) >= MAX_AFTER_PHOTOS)
    throw new ValidationError(`Tối đa ${MAX_AFTER_PHOTOS} ảnh sau khắc phục.`);
  const [ctx] = await tx
    .select({ cycleCode: cycles.code, areaCode: areas.code, criterionCode: criteria.code })
    .from(correctiveActions)
    .innerJoin(cycles, eq(cycles.id, correctiveActions.cycleId))
    .innerJoin(areas, eq(areas.id, correctiveActions.areaId))
    .innerJoin(criteria, eq(criteria.id, correctiveActions.criterionId))
    .where(eq(correctiveActions.id, id));
  if (!ctx) throw new NotFoundError("Không tìm thấy việc khắc phục.");
  const saved = await saveEvidence(tx, {
    bytes,
    kind: "after",
    uploadedBy: actor.id,
    codes: ctx,
    ids: { areaId: ca.areaId, cycleId: ca.cycleId, criterionId: ca.criterionId },
  });
  await tx.insert(correctiveActionMedia).values({ correctiveActionId: id, mediaId: saved.id, kind: "after" });
  if (ca.status === "new" || ca.status === "rework")
    await tx.update(correctiveActions).set({ status: "in_progress" }).where(eq(correctiveActions.id, id));
  await auditLog(tx, {
    userId: actor.id,
    action: "create",
    type: "corrective_action_media",
    id,
    after: { mediaId: saved.id, kind: "after" },
  });
  return { mediaId: saved.id };
}

export async function removeAfterPhoto(tx: DbOrTx, actor: ActorLike, id: string, mediaId: string) {
  assertUuid(mediaId, "ảnh");
  const ca = await lockCorrective(tx, id);
  assertUnitCanUpdate(actor, ca);
  assertTransition(ca, "progress");
  const del = await tx
    .delete(correctiveActionMedia)
    .where(
      and(
        eq(correctiveActionMedia.correctiveActionId, id),
        eq(correctiveActionMedia.mediaId, mediaId),
        eq(correctiveActionMedia.kind, "after"),
      ),
    )
    .returning({ mediaId: correctiveActionMedia.mediaId });
  if (del.length === 0) throw new NotFoundError("Không tìm thấy ảnh.");
  await auditLog(tx, {
    userId: actor.id,
    action: "delete",
    type: "corrective_action_media",
    id,
    before: { mediaId },
  });
}

export const submitSchema = z.object({
  content: z.string().trim().max(2000).optional().default(""),
  reportedCompletedOn: isoDate,
});

/** Đơn vị gửi đề nghị xác nhận: bắt buộc ít nhất 1 ảnh sau (P06a.4). */
export async function submitForVerification(
  tx: DbOrTx,
  actor: ActorLike,
  id: string,
  input: unknown,
  today = todayVN(),
) {
  const v = submitSchema.parse(input);
  const ca = await lockCorrective(tx, id);
  assertUnitCanUpdate(actor, ca);
  const next = assertTransition(ca, "submit");
  if (v.reportedCompletedOn > today) throw new ValidationError("Ngày hoàn thành không được sau hôm nay.");
  const [n] = await tx
    .select({ n: count() })
    .from(correctiveActionMedia)
    .where(and(eq(correctiveActionMedia.correctiveActionId, id), eq(correctiveActionMedia.kind, "after")));
  if ((n?.n ?? 0) === 0) throw new ValidationError("Cần ít nhất 1 ảnh sau khắc phục trước khi gửi xác nhận.");
  await tx
    .update(correctiveActions)
    .set({ status: next, submittedForReviewAt: new Date(), reportedCompletedOn: v.reportedCompletedOn })
    .where(eq(correctiveActions.id, id));
  await addUpdate(
    tx,
    id,
    actor.id,
    "submit",
    v.content || `Đơn vị báo hoàn thành ngày ${fmtVN(v.reportedCompletedOn)}.`,
  );
  await auditLog(tx, {
    userId: actor.id,
    action: "submit",
    type: "corrective_action",
    id,
    before: { status: ca.status },
    after: { status: next },
  });
  // Đã gửi xác nhận thì hết cờ quá hạn: đóng cảnh báo đang mở của việc này.
  await resolveAlertsFor(tx, "corrective_action", id);
  const to = ca.verifierUserId ? [ca.verifierUserId] : await usersWithRoles(tx, ["coordinator"]);
  await notifyInApp(tx, to, {
    type: "corrective_submitted",
    title: `${ca.code} chờ xác nhận`,
    body: "Đơn vị đã gửi ảnh sau khắc phục.",
    link: `/corrective/${id}`,
  });
}

/* ===================== Ban Điều phối, kiểm tra viên ===================== */

export const approveDueSchema = z.object({ dueOn: isoDate });

/** BR-19: Ban Điều phối duyệt hạn riêng cho việc cần mua sắm, sửa chữa. */
export async function approveDue(
  tx: DbOrTx,
  actor: ActorLike,
  id: string,
  input: unknown,
  today = todayVN(),
) {
  const v = approveDueSchema.parse(input);
  assertCan(actor, "corrective.approve_due", undefined, "Chỉ Ban Điều phối duyệt hạn khắc phục.");
  const ca = await lockCorrective(tx, id);
  if (ca.severity !== "procurement")
    throw new ValidationError("Chỉ việc cần mua sắm, sửa chữa mới duyệt hạn riêng.");
  if (ca.status === "closed") throw new ValidationError("Việc khắc phục đã đóng.");
  if (v.dueOn < today) throw new ValidationError("Hạn không được trước hôm nay.");
  await tx
    .update(correctiveActions)
    .set({ dueOn: v.dueOn, dueApprovedBy: actor.id, dueApprovedAt: new Date() })
    .where(eq(correctiveActions.id, id));
  await addUpdate(
    tx,
    id,
    actor.id,
    ca.dueOn ? "extend" : "due_set",
    `Hạn xử lý: ${fmtVN(v.dueOn)}.`,
    v.dueOn,
  );
  await auditLog(tx, {
    userId: actor.id,
    action: "approve",
    type: "corrective_action",
    id,
    before: { dueOn: ca.dueOn },
    after: { dueOn: v.dueOn },
  });
  await notifyInApp(tx, await unitAudience(tx, ca), {
    type: "corrective_due_set",
    title: `${ca.code} đã có hạn xử lý ${fmtVN(v.dueOn)}`,
    link: `/corrective/${id}`,
  });
}

export const assignVerifierSchema = z.object({ verifierId: z.uuid({ message: "Chọn kiểm tra viên." }) });

/** Ban Điều phối giao kiểm tra viên phúc tra (người được giao không thuộc đơn vị thực hiện). */
export async function assignVerifier(tx: DbOrTx, actor: ActorLike, id: string, input: unknown) {
  const v = assignVerifierSchema.parse(input);
  if (scopeOf(actor, "corrective.verify_close") !== "global")
    throw new ForbiddenError("Chỉ Ban Điều phối giao người phúc tra.");
  const ca = await lockCorrective(tx, id);
  if (ca.status === "closed") throw new ValidationError("Việc khắc phục đã đóng.");
  const options = await eligibleAssessors(tx);
  const pick = options.find((o) => o.id === v.verifierId && !o.isCoordinator);
  if (!pick) throw new ValidationError("Người này chưa phải kiểm tra viên đã có chứng nhận.");
  if (pick.unitId === ca.unitId || pick.id === ca.responsibleUserId)
    throw new ValidationError("Người thuộc đơn vị thực hiện không được giao phúc tra.");
  const done = await dutyConflict(tx, pick.id, ca.areaId, ca.cycleId, "close");
  if (done) throw new ValidationError(`${pick.name}: ${dutyMessage(done, "close").replace(/^Bạn/, "đã")}`);
  await tx.update(correctiveActions).set({ verifierUserId: pick.id }).where(eq(correctiveActions.id, id));
  await addUpdate(tx, id, actor.id, "assign", `Giao ${pick.name} phúc tra.`);
  await auditLog(tx, {
    userId: actor.id,
    action: "update",
    type: "corrective_action",
    id,
    before: { verifier: ca.verifierUserId },
    after: { verifier: pick.id },
  });
  await notifyInApp(tx, [pick.id], {
    type: "corrective_assigned",
    title: `Bạn được giao phúc tra ${ca.code}`,
    link: `/corrective/${id}`,
  });
}

export const closeSchema = z.object({
  actualCompletedOn: isoDate,
  content: z.string().trim().max(2000).optional().default(""),
});

/** BR-21: xác nhận Đạt và đóng việc. Bắt buộc ảnh sau và ngày hoàn thành thực tế (BR-36). */
export async function verifyAndClose(
  tx: DbOrTx,
  actor: ActorLike,
  id: string,
  input: unknown,
  today = todayVN(),
) {
  const v = closeSchema.parse(input);
  const ca = await lockCorrective(tx, id);
  const next = assertTransition(ca, "close");
  await assertCanVerify(tx, actor, ca);
  if (v.actualCompletedOn > today)
    throw new ValidationError("Ngày hoàn thành thực tế không được sau hôm nay.");
  if (v.actualCompletedOn < fmtVN(ca.createdAt, "yyyy-MM-dd"))
    throw new ValidationError("Ngày hoàn thành thực tế không được trước ngày phát sinh việc.");
  const [n] = await tx
    .select({ n: count() })
    .from(correctiveActionMedia)
    .where(and(eq(correctiveActionMedia.correctiveActionId, id), eq(correctiveActionMedia.kind, "after")));
  if ((n?.n ?? 0) === 0) throw new ValidationError("Chưa có ảnh sau khắc phục, không đóng được việc.");
  await tx
    .update(correctiveActions)
    .set({ status: next, closedBy: actor.id, closedAt: new Date(), actualCompletedOn: v.actualCompletedOn })
    .where(eq(correctiveActions.id, id));
  await addUpdate(
    tx,
    id,
    actor.id,
    "approve",
    v.content || `Đạt. Hoàn thành thực tế ngày ${fmtVN(v.actualCompletedOn)}.`,
  );
  await auditLog(tx, {
    userId: actor.id,
    action: "close",
    type: "corrective_action",
    id,
    before: { status: ca.status },
    after: { status: next, actualCompletedOn: v.actualCompletedOn },
  });
  await resolveAlertsFor(tx, "corrective_action", id);
  await notifyInApp(tx, await unitAudience(tx, ca), {
    type: "corrective_closed",
    title: `${ca.code} đã được xác nhận đạt và đóng`,
    link: `/corrective/${id}`,
  });
}

export const reworkSchema = z.object({
  content: z.string().trim().min(1, "Nhập phần chưa đạt.").max(2000),
  newDueOn: isoDate,
});

/** BR-22: yêu cầu làm lại phải có phần chưa đạt và hạn mới. */
export async function requestRework(
  tx: DbOrTx,
  actor: ActorLike,
  id: string,
  input: unknown,
  today = todayVN(),
) {
  const v = reworkSchema.parse(input);
  const ca = await lockCorrective(tx, id);
  const next = assertTransition(ca, "rework");
  await assertCanVerify(tx, actor, ca);
  if (v.newDueOn < today) throw new ValidationError("Hạn mới không được trước hôm nay.");
  await tx
    .update(correctiveActions)
    .set({ status: next, returnCount: ca.returnCount + 1, dueOn: v.newDueOn, submittedForReviewAt: null })
    .where(eq(correctiveActions.id, id));
  await addUpdate(tx, id, actor.id, "rework", v.content, v.newDueOn);
  await auditLog(tx, {
    userId: actor.id,
    action: "rework",
    type: "corrective_action",
    id,
    before: { status: ca.status, dueOn: ca.dueOn, returnCount: ca.returnCount },
    after: { status: next, dueOn: v.newDueOn, returnCount: ca.returnCount + 1 },
  });
  await notifyInApp(tx, await unitAudience(tx, ca), {
    type: "corrective_rework",
    title: `${ca.code} cần làm lại, hạn mới ${fmtVN(v.newDueOn)}`,
    body: v.content,
    link: `/corrective/${id}`,
  });
}

/* ===================== Dùng cho cảnh báo và báo cáo ===================== */

/** Việc còn mở, có hạn, tới hạn nhắc (hạn ≤ hôm nay + số ngày nhắc). Dùng trong job cảnh báo theo lô. */
export async function correctiveDueBatch(
  conn: DbOrTx,
  horizon: string,
  afterId: string | null,
  limit: number,
) {
  return conn
    .select({
      id: correctiveActions.id,
      code: correctiveActions.code,
      severity: correctiveActions.severity,
      dueOn: correctiveActions.dueOn,
      unitId: correctiveActions.unitId,
      areaId: correctiveActions.areaId,
      areaName: areas.name,
      unitName: units.name,
      responsibleUserId: correctiveActions.responsibleUserId,
      isDemo: correctiveActions.isDemo,
    })
    .from(correctiveActions)
    .innerJoin(areas, eq(areas.id, correctiveActions.areaId))
    .innerJoin(units, eq(units.id, correctiveActions.unitId))
    .where(
      and(
        inArray(correctiveActions.status, DOING),
        isNotNull(correctiveActions.dueOn),
        lte(correctiveActions.dueOn, horizon),
        afterId ? sql`${correctiveActions.id} > ${afterId}` : undefined,
      ),
    )
    .orderBy(asc(correctiveActions.id))
    .limit(limit);
}

/** Việc quá hạn từ `minDays` ngày trở lên (báo cáo tuần, BR-27). */
export async function overdueSince(conn: DbOrTx, today: string, minDays: number) {
  return conn
    .select({
      id: correctiveActions.id,
      code: correctiveActions.code,
      severity: correctiveActions.severity,
      dueOn: correctiveActions.dueOn,
      unitName: units.name,
      areaName: areas.name,
    })
    .from(correctiveActions)
    .innerJoin(areas, eq(areas.id, correctiveActions.areaId))
    .innerJoin(units, eq(units.id, correctiveActions.unitId))
    .where(
      and(
        inArray(correctiveActions.status, DOING),
        lte(correctiveActions.dueOn, addDaysISO(today, -minDays)),
      ),
    )
    .orderBy(asc(correctiveActions.dueOn));
}

export function severityText(s: Severity) {
  return severityLabels[s];
}

export { OPEN as OPEN_CORRECTIVE };
