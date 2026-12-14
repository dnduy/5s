import { and, asc, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { fmtVN, todayVN } from "@/lib/dates";
import type { FiveS, SelfAssessmentStatus } from "@/lib/labels";
import type { DbOrTx } from "@/server/db";
import {
  areaTypes,
  areas,
  assessmentItemMedia,
  assessmentItems,
  assessments,
  criteria,
  cycleCriteriaSets,
  cycleUnits,
  cycles,
  units,
  user,
} from "@/server/db/schema";
import { auditLog } from "@/server/audit/audit-logger";
import type { Actor } from "@/server/authz/actor";
import { assertCan, can, scopeOf } from "@/server/authz/authorize";
import type { Permission } from "@/server/authz/permissions";
import { itemIssues, type ItemIssue } from "@/server/domain/assessment/item-rules";
import { nextSelfAssessmentStatus, selfAssessmentEditable, type SelfAssessmentAction } from "@/server/domain/assessment/self-assessment-state";
import { classify } from "@/server/domain/scoring/classification";
import { calculateScore, type ItemScore, type ItemValue } from "@/server/domain/scoring/score-calculator";
import { emit } from "@/server/events";
import { saveEvidence } from "@/server/media/evidence-storage";
import { readSetting } from "@/server/settings/get-setting";
import { listUnitAreas } from "./areas";
import { hasOfficialPrevious } from "./previous-period";

type ActorLike = Pick<Actor, "id" | "unitId" | "perms">;

const UNIT_VIEW_PERMS: Permission[] = [
  "self_assessment.edit",
  "self_assessment.submit",
  "self_assessment.confirm",
  "dashboard.unit",
];

function assertUuid(id: string, what = "phiếu tự đánh giá") {
  if (!z.uuid().safeParse(id).success) throw new NotFoundError(`Không tìm thấy ${what}.`);
}

/** Phạm vi xem phiếu tự đánh giá: Ban Điều phối, lãnh đạo toàn trường; đơn vị xem phiếu của mình. */
export function selfAssessmentViewScope(actor: ActorLike): "global" | "unit" | "none" {
  if (scopeOf(actor, "self_assessment.review") === "global" || scopeOf(actor, "dashboard.school") === "global")
    return "global";
  if (actor.unitId && UNIT_VIEW_PERMS.some((p) => scopeOf(actor, p) === "unit")) return "unit";
  return "none";
}

function assertCanView(actor: ActorLike, unitId: string) {
  const s = selfAssessmentViewScope(actor);
  if (s === "global" || (s === "unit" && actor.unitId === unitId)) return;
  throw new ForbiddenError("Bạn không có quyền xem phiếu tự đánh giá của đơn vị này.");
}

/** Dòng phiếu kèm đơn vị của khu vực, khóa FOR UPDATE khi cần ghi. */
async function lockAssessment(tx: DbOrTx, id: string) {
  assertUuid(id);
  const [a] = await tx
    .select({ a: assessments, unitId: areas.unitId, cycleStatus: cycles.status })
    .from(assessments)
    .innerJoin(areas, eq(areas.id, assessments.areaId))
    .innerJoin(cycles, eq(cycles.id, assessments.cycleId))
    .where(and(eq(assessments.id, id), eq(assessments.kind, "self")))
    .for("update", { of: assessments });
  if (!a) throw new NotFoundError("Không tìm thấy phiếu tự đánh giá.");
  return { ...a.a, status: a.a.status as SelfAssessmentStatus, unitId: a.unitId, cycleStatus: a.cycleStatus };
}

type LockedAssessment = Awaited<ReturnType<typeof lockAssessment>>;

function assertCycleOpen(a: LockedAssessment) {
  if (a.cycleStatus !== "open") throw new ValidationError("Chu kỳ không ở trạng thái đang diễn ra.");
}

/** Đơn vị còn được sửa phiếu không: trạng thái cho phép, chu kỳ mở, chưa quá hạn sửa khi bị trả lại. */
function assertUnitCanEdit(a: LockedAssessment, today: string) {
  assertCycleOpen(a);
  if (!selfAssessmentEditable(a.status)) throw new ValidationError("Phiếu đã nộp, không sửa được.");
  if (a.returnDeadline && a.returnDeadline < today)
    throw new ValidationError(`Đã quá hạn sửa phiếu (${fmtVN(a.returnDeadline)}). Liên hệ Ban Điều phối để gia hạn.`);
}

function transition(a: LockedAssessment, action: SelfAssessmentAction): SelfAssessmentStatus {
  const next = nextSelfAssessmentStatus(a.status, action);
  if (!next) throw new ValidationError("Không thực hiện được thao tác ở trạng thái hiện tại của phiếu.");
  return next;
}

/* ===================== Tạo phiếu ===================== */

/**
 * Tạo phiếu tự đánh giá cho một khu vực trong chu kỳ: lấy bộ tiêu chí đã chốt của loại khu vực
 * (BR-07), tạo đủ dòng, đặt N/A tự động cho tiêu chí so với kỳ trước khi chưa có kỳ trước (BR-05).
 * Mỗi khu vực mỗi chu kỳ chỉ có một phiếu tự đánh giá; gọi lại trả về phiếu cũ.
 */
export async function createSelfAssessment(tx: DbOrTx, actor: ActorLike, cycleId: string, areaId: string): Promise<string> {
  assertUuid(cycleId, "chu kỳ");
  assertUuid(areaId, "khu vực");
  const area = await tx.query.areas.findFirst({ where: and(eq(areas.id, areaId), isNull(areas.deletedAt)) });
  if (!area || !area.isActive) throw new NotFoundError("Không tìm thấy khu vực.");
  assertCan(actor, "self_assessment.edit", { unitId: area.unitId }, "Bạn chỉ chấm được khu vực của đơn vị mình.");

  const cycle = await tx.query.cycles.findFirst({ where: eq(cycles.id, cycleId) });
  if (!cycle) throw new NotFoundError("Không tìm thấy chu kỳ.");
  if (cycle.status !== "open") throw new ValidationError("Chỉ tự đánh giá trong chu kỳ đang diễn ra.");
  const cu = await tx.query.cycleUnits.findFirst({
    where: and(eq(cycleUnits.cycleId, cycleId), eq(cycleUnits.unitId, area.unitId)),
  });
  if (!cu) throw new ValidationError("Đơn vị không tham gia chu kỳ này.");

  const existing = await tx.query.assessments.findFirst({
    where: and(eq(assessments.kind, "self"), eq(assessments.cycleId, cycleId), eq(assessments.areaId, areaId)),
  });
  if (existing) return existing.id;

  const ccs = await tx.query.cycleCriteriaSets.findFirst({
    where: and(eq(cycleCriteriaSets.cycleId, cycleId), eq(cycleCriteriaSets.areaTypeId, area.areaTypeId)),
  });
  if (!ccs) throw new ValidationError("Chu kỳ chưa chọn bộ tiêu chí cho loại khu vực này. Báo Ban Điều phối.");
  const list = await tx
    .select({ id: criteria.id, comparesPrevious: criteria.comparesPrevious })
    .from(criteria)
    .where(eq(criteria.criteriaSetId, ccs.criteriaSetId));
  if (list.length === 0) throw new ValidationError("Bộ tiêu chí của loại khu vực này chưa có tiêu chí.");

  const hasPrev = await hasOfficialPrevious(tx, areaId, cycleId);
  const [row] = await tx
    .insert(assessments)
    .values({
      kind: "self",
      cycleId,
      areaId,
      criteriaSetId: ccs.criteriaSetId,
      assessorId: actor.id,
      status: "draft",
      isDemo: cycle.isDemo,
    })
    .onConflictDoNothing()
    .returning({ id: assessments.id });
  if (!row) {
    const again = await tx.query.assessments.findFirst({
      where: and(eq(assessments.kind, "self"), eq(assessments.cycleId, cycleId), eq(assessments.areaId, areaId)),
    });
    if (again) return again.id;
    throw new Error("Không tạo được phiếu tự đánh giá.");
  }
  await tx.insert(assessmentItems).values(
    list.map((c) => {
      const auto = c.comparesPrevious && !hasPrev;
      return { assessmentId: row.id, criterionId: c.id, isNotApplicable: auto, naAuto: auto };
    }),
  );
  await auditLog(tx, {
    userId: actor.id,
    action: "create",
    type: "assessment",
    id: row.id,
    after: { kind: "self", cycleId, areaId, criteriaSetId: ccs.criteriaSetId, naAuto: list.filter((c) => c.comparesPrevious && !hasPrev).length },
  });
  return row.id;
}

/* ===================== Đọc ===================== */

/** Bảng việc tự đánh giá của đơn vị: mọi khu vực của các chu kỳ đang mở mà đơn vị tham gia. */
export async function unitSelfAssessmentBoard(conn: DbOrTx, actor: ActorLike, today = todayVN()) {
  if (selfAssessmentViewScope(actor) === "none" || !actor.unitId) throw new ForbiddenError();
  const unitId = actor.unitId;
  const open = await conn
    .select({ id: cycles.id, name: cycles.name, code: cycles.code, dueOn: cycleUnits.selfAssessmentDueOn })
    .from(cycleUnits)
    .innerJoin(cycles, eq(cycles.id, cycleUnits.cycleId))
    .where(and(eq(cycleUnits.unitId, unitId), eq(cycles.status, "open")))
    .orderBy(desc(cycles.startsOn));
  if (open.length === 0) return [];
  const unitAreas = await listUnitAreas(conn, unitId, today);
  const rows = await conn
    .select({
      id: assessments.id,
      cycleId: assessments.cycleId,
      areaId: assessments.areaId,
      status: assessments.status,
      score: assessments.score,
      classification: assessments.classification,
      returnDeadline: assessments.returnDeadline,
      confirmedAt: assessments.unitHeadConfirmedAt,
      total: sql<number>`(select count(*)::int from ${assessmentItems} where ${assessmentItems.assessmentId} = ${assessments.id})`,
      done: sql<number>`(select count(*)::int from ${assessmentItems} where ${assessmentItems.assessmentId} = ${assessments.id} and (${assessmentItems.score} is not null or ${assessmentItems.isNotApplicable}))`,
    })
    .from(assessments)
    .where(
      and(
        eq(assessments.kind, "self"),
        inArray(
          assessments.cycleId,
          open.map((c) => c.id),
        ),
        inArray(
          assessments.areaId,
          unitAreas.map((a) => a.id),
        ),
      ),
    );
  return open.map((c) => ({
    cycle: c,
    areas: unitAreas.map((a) => ({
      area: a,
      assessment: rows.find((r) => r.cycleId === c.id && r.areaId === a.id) ?? null,
    })),
  }));
}

export const queueFilterSchema = z.object({
  status: z.enum(["pending_review", "returned", "approved", "draft", "all"]).optional().default("pending_review"),
  unitId: z.uuid().optional().catch(undefined),
  areaTypeId: z.uuid().optional().catch(undefined),
  cycleId: z.uuid().optional().catch(undefined),
});

/** Hàng đợi duyệt cho Ban Điều phối (toàn trường), lọc theo trạng thái, đơn vị, loại khu vực. */
export async function selfAssessmentQueue(conn: DbOrTx, actor: ActorLike, input: unknown) {
  if (selfAssessmentViewScope(actor) !== "global") throw new ForbiddenError();
  const f = queueFilterSchema.parse(input ?? {});
  const conds = [
    eq(assessments.kind, "self"),
    f.status !== "all" ? eq(assessments.status, f.status) : undefined,
    f.unitId ? eq(areas.unitId, f.unitId) : undefined,
    f.areaTypeId ? eq(areas.areaTypeId, f.areaTypeId) : undefined,
    f.cycleId ? eq(assessments.cycleId, f.cycleId) : undefined,
  ];
  return conn
    .select({
      id: assessments.id,
      status: assessments.status,
      score: assessments.score,
      classification: assessments.classification,
      submittedAt: assessments.submittedAt,
      returnDeadline: assessments.returnDeadline,
      areaCode: areas.code,
      areaName: areas.name,
      areaTypeName: areaTypes.name,
      unitCode: units.code,
      unitName: units.name,
      cycleName: cycles.name,
    })
    .from(assessments)
    .innerJoin(areas, eq(areas.id, assessments.areaId))
    .innerJoin(areaTypes, eq(areaTypes.id, areas.areaTypeId))
    .innerJoin(units, eq(units.id, areas.unitId))
    .innerJoin(cycles, eq(cycles.id, assessments.cycleId))
    .where(and(...conds))
    .orderBy(asc(assessments.submittedAt), asc(units.code), asc(areas.code));
}

async function photosOf(conn: DbOrTx, itemIds: string[]) {
  if (itemIds.length === 0) return [];
  return conn
    .select({ itemId: assessmentItemMedia.assessmentItemId, mediaId: assessmentItemMedia.mediaId })
    .from(assessmentItemMedia)
    .where(inArray(assessmentItemMedia.assessmentItemId, itemIds))
    .orderBy(asc(assessmentItemMedia.createdAt));
}

async function itemRows(conn: DbOrTx, assessmentId: string) {
  return conn
    .select({
      id: assessmentItems.id,
      criterionId: criteria.id,
      code: criteria.code,
      group: criteria.group,
      content: criteria.content,
      evidenceNote: criteria.evidenceNote,
      weight: criteria.weight,
      maxScore: criteria.maxScore,
      severity: criteria.defaultSeverity,
      comparesPrevious: criteria.comparesPrevious,
      samplePassId: criteria.samplePassMediaId,
      sampleFailId: criteria.sampleFailMediaId,
      score: assessmentItems.score,
      isNotApplicable: assessmentItems.isNotApplicable,
      naAuto: assessmentItems.naAuto,
      note: assessmentItems.note,
      rootCause: assessmentItems.rootCause,
      proposedAction: assessmentItems.proposedAction,
    })
    .from(assessmentItems)
    .innerJoin(criteria, eq(criteria.id, assessmentItems.criterionId))
    .where(eq(assessmentItems.assessmentId, assessmentId))
    .orderBy(asc(criteria.group), asc(criteria.sortOrder), asc(criteria.code));
}

/** Dòng chấm + số ảnh, dùng cho tính điểm và chặn nộp. */
async function scoringRows(conn: DbOrTx, assessmentId: string) {
  const rows = await itemRows(conn, assessmentId);
  const photos = await photosOf(
    conn,
    rows.map((r) => r.id),
  );
  return rows.map((r) => ({ ...r, photoIds: photos.filter((p) => p.itemId === r.id).map((p) => p.mediaId) }));
}

function toItemScore(r: { score: number | null; isNotApplicable: boolean; weight: number; maxScore: number; group: FiveS }): ItemScore {
  return {
    score: (r.score as ItemValue | null) ?? null,
    isNotApplicable: r.isNotApplicable,
    weight: r.weight,
    maxScore: r.maxScore,
    group: r.group,
  };
}

async function issuesFor(conn: DbOrTx, rows: Awaited<ReturnType<typeof scoringRows>>): Promise<ItemIssue[]> {
  const evidenceMax = await readSetting("evidence_required_max_score", conn);
  return itemIssues(
    rows.map((r) => ({
      id: r.id,
      code: r.code,
      score: r.score,
      isNotApplicable: r.isNotApplicable,
      rootCause: r.rootCause,
      proposedAction: r.proposedAction,
      photoCount: r.photoIds.length,
    })),
    evidenceMax,
  );
}

/** Chi tiết phiếu cho màn hình chấm hoặc xem: dòng chấm, ảnh, lỗi chặn nộp, quyền thao tác. */
export async function loadSelfAssessment(conn: DbOrTx, actor: ActorLike, id: string, today = todayVN()) {
  assertUuid(id);
  const [head] = await conn
    .select({
      a: assessments,
      areaCode: areas.code,
      areaName: areas.name,
      unitId: units.id,
      unitName: units.name,
      areaTypeName: areaTypes.name,
      cycleName: cycles.name,
      cycleCode: cycles.code,
      cycleStatus: cycles.status,
    })
    .from(assessments)
    .innerJoin(areas, eq(areas.id, assessments.areaId))
    .innerJoin(units, eq(units.id, areas.unitId))
    .innerJoin(areaTypes, eq(areaTypes.id, areas.areaTypeId))
    .innerJoin(cycles, eq(cycles.id, assessments.cycleId))
    .where(and(eq(assessments.id, id), eq(assessments.kind, "self")));
  if (!head) throw new NotFoundError("Không tìm thấy phiếu tự đánh giá.");
  assertCanView(actor, head.unitId);
  const a = { ...head.a, status: head.a.status as SelfAssessmentStatus };

  const rows = await scoringRows(conn, id);
  const issues = await issuesFor(conn, rows);
  const people = await conn
    .select({ id: user.id, name: user.name })
    .from(user)
    .where(
      inArray(
        user.id,
        [a.assessorId, a.submittedBy, a.reviewedBy, a.unitHeadConfirmedBy].filter((x): x is string => !!x),
      ),
    );
  const nameOf = (uid: string | null) => people.find((p) => p.id === uid)?.name ?? null;
  const thresholds = await readSetting("classification_thresholds", conn);
  const evidenceMax = await readSetting("evidence_required_max_score", conn);

  const unit = { unitId: head.unitId };
  const open = head.cycleStatus === "open";
  const withinDeadline = !a.returnDeadline || a.returnDeadline >= today;
  const editable = open && selfAssessmentEditable(a.status) && withinDeadline;
  return {
    assessment: a,
    area: { code: head.areaCode, name: head.areaName, typeName: head.areaTypeName },
    unit: { id: head.unitId, name: head.unitName },
    cycle: { id: a.cycleId, name: head.cycleName, code: head.cycleCode, status: head.cycleStatus },
    items: rows,
    issues,
    thresholds,
    evidenceMax,
    names: {
      assessor: nameOf(a.assessorId),
      submittedBy: nameOf(a.submittedBy),
      reviewedBy: nameOf(a.reviewedBy),
      confirmedBy: nameOf(a.unitHeadConfirmedBy),
    },
    can: {
      edit: editable && can(actor, "self_assessment.edit", unit),
      confirm: editable && can(actor, "self_assessment.confirm", unit) && !a.unitHeadConfirmedAt,
      submit: editable && a.status === "draft" && can(actor, "self_assessment.submit", unit),
      review: open && a.status === "pending_review" && can(actor, "self_assessment.review", unit),
      extend: open && a.status === "returned" && can(actor, "self_assessment.review", unit),
    },
  };
}

/* ===================== Chấm từng dòng ===================== */

export const saveItemSchema = z.object({
  score: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.null()]).optional(),
  na: z.boolean().optional(),
  note: z.string().trim().max(2000, "Ghi chú tối đa 2000 ký tự.").nullable().optional(),
  rootCause: z.string().trim().max(2000, "Nguyên nhân tối đa 2000 ký tự.").nullable().optional(),
  proposedAction: z.string().trim().max(2000, "Đề xuất tối đa 2000 ký tự.").nullable().optional(),
});
export type SaveItemInput = z.input<typeof saveItemSchema>;

async function lockItem(tx: DbOrTx, itemId: string) {
  assertUuid(itemId, "dòng chấm");
  const item = await tx.query.assessmentItems.findFirst({ where: eq(assessmentItems.id, itemId) });
  if (!item) throw new NotFoundError("Không tìm thấy dòng chấm.");
  const a = await lockAssessment(tx, item.assessmentId);
  return { item, a };
}

/** Sửa phiếu bị trả lại thì mở lại thành bản nháp; mọi chỉnh sửa xóa xác nhận cũ của Trưởng đơn vị. */
async function touchForEdit(tx: DbOrTx, a: LockedAssessment) {
  const patch: Partial<typeof assessments.$inferInsert> = {};
  if (a.status === "returned") patch.status = transition(a, "reopen");
  if (a.unitHeadConfirmedAt) {
    patch.unitHeadConfirmedAt = null;
    patch.unitHeadConfirmedBy = null;
  }
  if (Object.keys(patch).length) await tx.update(assessments).set(patch).where(eq(assessments.id, a.id));
}

const empty = (s: string | null | undefined) => (s === undefined ? undefined : s && s.length ? s : null);

/**
 * Lưu một dòng chấm (tự lưu nháp). Điểm 1..4 hoặc N/A; không có 0 (BR-01, BR-02).
 * N/A tự động (BR-05) không bỏ được. Trả về điểm dự kiến của cả phiếu.
 */
export async function saveAssessmentItem(tx: DbOrTx, actor: ActorLike, itemId: string, input: SaveItemInput, today = todayVN()) {
  const v = saveItemSchema.parse(input);
  const { item, a } = await lockItem(tx, itemId);
  assertCan(actor, "self_assessment.edit", { unitId: a.unitId }, "Bạn chỉ chấm được phiếu của đơn vị mình.");
  assertUnitCanEdit(a, today);

  const patch: Partial<typeof assessmentItems.$inferInsert> = {};
  const scoreChange = v.score !== undefined || v.na !== undefined;
  if (scoreChange && item.naAuto)
    throw new ValidationError("Tiêu chí này tự để Không áp dụng vì kỳ trước chưa có kết quả chính thức.");
  if (v.na === true) {
    patch.isNotApplicable = true;
    patch.score = null;
  } else if (v.score !== undefined) {
    patch.score = v.score;
    patch.isNotApplicable = false;
  } else if (v.na === false) patch.isNotApplicable = false;
  if (v.note !== undefined) patch.note = empty(v.note);
  if (v.rootCause !== undefined) patch.rootCause = empty(v.rootCause);
  if (v.proposedAction !== undefined) patch.proposedAction = empty(v.proposedAction);
  if (Object.keys(patch).length === 0) return projectedScore(tx, a.id);
  if (scoreChange) {
    patch.scoredBy = actor.id;
    patch.scoredAt = new Date();
  }
  await touchForEdit(tx, a);
  await tx.update(assessmentItems).set(patch).where(eq(assessmentItems.id, itemId));
  if (scoreChange && (item.score !== (patch.score ?? null) || item.isNotApplicable !== patch.isNotApplicable)) {
    await auditLog(tx, {
      userId: actor.id,
      action: "score",
      type: "assessment_item",
      id: itemId,
      before: { score: item.score, na: item.isNotApplicable },
      after: { score: patch.score ?? null, na: patch.isNotApplicable ?? false },
    });
    await emit(tx, "AssessmentItemScored", { assessmentId: a.id, itemId, actorId: actor.id });
  }
  return projectedScore(tx, a.id);
}

async function projectedScore(conn: DbOrTx, assessmentId: string): Promise<number | null> {
  const rows = await itemRows(conn, assessmentId);
  return calculateScore(rows.map(toItemScore));
}

/** Thêm ảnh minh chứng cho dòng chấm (ảnh đã nén phía client, server xử lý lại qua EvidenceStorage). */
export async function addItemPhoto(tx: DbOrTx, actor: ActorLike, itemId: string, bytes: Buffer, today = todayVN()) {
  const { item, a } = await lockItem(tx, itemId);
  assertCan(actor, "self_assessment.edit", { unitId: a.unitId }, "Bạn chỉ chấm được phiếu của đơn vị mình.");
  assertUnitCanEdit(a, today);
  const [n] = await tx
    .select({ n: count() })
    .from(assessmentItemMedia)
    .where(eq(assessmentItemMedia.assessmentItemId, itemId));
  if ((n?.n ?? 0) >= 6) throw new ValidationError("Mỗi tiêu chí tối đa 6 ảnh.");
  const [ctx] = await tx
    .select({ cycleCode: cycles.code, areaCode: areas.code, criterionCode: criteria.code })
    .from(assessmentItems)
    .innerJoin(assessments, eq(assessments.id, assessmentItems.assessmentId))
    .innerJoin(cycles, eq(cycles.id, assessments.cycleId))
    .innerJoin(areas, eq(areas.id, assessments.areaId))
    .innerJoin(criteria, eq(criteria.id, assessmentItems.criterionId))
    .where(eq(assessmentItems.id, itemId));
  if (!ctx) throw new NotFoundError("Không tìm thấy dòng chấm.");
  const saved = await saveEvidence(tx, {
    bytes,
    kind: "before",
    uploadedBy: actor.id,
    codes: ctx,
    ids: { areaId: a.areaId, cycleId: a.cycleId, criterionId: item.criterionId },
  });
  await touchForEdit(tx, a);
  await tx.insert(assessmentItemMedia).values({ assessmentItemId: itemId, mediaId: saved.id });
  await auditLog(tx, { userId: actor.id, action: "create", type: "assessment_item_media", id: itemId, after: { mediaId: saved.id } });
  return { mediaId: saved.id };
}

export async function removeItemPhoto(tx: DbOrTx, actor: ActorLike, itemId: string, mediaId: string, today = todayVN()) {
  assertUuid(mediaId, "ảnh");
  const { a } = await lockItem(tx, itemId);
  assertCan(actor, "self_assessment.edit", { unitId: a.unitId }, "Bạn chỉ chấm được phiếu của đơn vị mình.");
  assertUnitCanEdit(a, today);
  const del = await tx
    .delete(assessmentItemMedia)
    .where(and(eq(assessmentItemMedia.assessmentItemId, itemId), eq(assessmentItemMedia.mediaId, mediaId)))
    .returning({ mediaId: assessmentItemMedia.mediaId });
  if (del.length === 0) throw new NotFoundError("Không tìm thấy ảnh.");
  await touchForEdit(tx, a);
  await auditLog(tx, { userId: actor.id, action: "delete", type: "assessment_item_media", id: itemId, before: { mediaId } });
}

export const conclusionSchema = z.object({
  strengths: z.string().trim().max(3000, "Điểm mạnh tối đa 3000 ký tự.").optional().default(""),
  improvements: z.string().trim().max(3000, "Điểm cần cải thiện tối đa 3000 ký tự.").optional().default(""),
});

/** Phần kết luận cuối phiếu. */
export async function saveConclusion(tx: DbOrTx, actor: ActorLike, id: string, input: unknown, today = todayVN()) {
  const v = conclusionSchema.parse(input);
  const a = await lockAssessment(tx, id);
  assertCan(actor, "self_assessment.edit", { unitId: a.unitId }, "Bạn chỉ sửa được phiếu của đơn vị mình.");
  assertUnitCanEdit(a, today);
  await touchForEdit(tx, a);
  await tx
    .update(assessments)
    .set({ strengths: v.strengths || null, improvements: v.improvements || null })
    .where(eq(assessments.id, id));
}

/* ===================== Luồng BR-10 ===================== */

function assertNoIssues(issues: ItemIssue[]) {
  if (issues.length) throw new ValidationError(`Phiếu còn ${issues.length} lỗi cần sửa trước khi tiếp tục.`, issues.map((i) => i.message));
}

/** Trưởng đơn vị xác nhận nội dung phiếu (bắt buộc trước khi Đầu mối nộp). */
export async function confirmSelfAssessment(tx: DbOrTx, actor: ActorLike, id: string, today = todayVN()) {
  const a = await lockAssessment(tx, id);
  assertCan(actor, "self_assessment.confirm", { unitId: a.unitId }, "Chỉ Trưởng đơn vị của khu vực này được xác nhận.");
  assertUnitCanEdit(a, today);
  transition(a, "confirm");
  if (a.unitHeadConfirmedAt) throw new ValidationError("Phiếu đã được xác nhận.");
  const rows = await scoringRows(tx, id);
  assertNoIssues(await issuesFor(tx, rows));
  if (calculateScore(rows.map(toItemScore)) === null)
    throw new ValidationError("Phiếu toàn tiêu chí Không áp dụng, không có điểm để xác nhận.");
  const status = a.status === "returned" ? transition(a, "reopen") : a.status;
  await tx
    .update(assessments)
    .set({ status, unitHeadConfirmedBy: actor.id, unitHeadConfirmedAt: new Date() })
    .where(eq(assessments.id, id));
  await auditLog(tx, { userId: actor.id, action: "approve", type: "assessment_confirm", id });
  await emit(tx, "SelfAssessmentConfirmed", { assessmentId: id, actorId: actor.id });
}

/**
 * Đầu mối nộp phiếu (BR-10): cần Trưởng đơn vị xác nhận, đủ tiêu chí, đủ ảnh và nguyên nhân
 * (BR-11, BR-12), có điểm (BR-03). Tính và lưu điểm, xếp loại; khóa phiếu ở `pending_review`.
 */
export async function submitSelfAssessment(tx: DbOrTx, actor: ActorLike, id: string, today = todayVN()) {
  const a = await lockAssessment(tx, id);
  assertCan(actor, "self_assessment.submit", { unitId: a.unitId }, "Bạn chỉ nộp được phiếu của đơn vị mình.");
  assertUnitCanEdit(a, today);
  const next = transition(a, "submit");
  if (!a.unitHeadConfirmedAt) throw new ValidationError("Cần Trưởng đơn vị xác nhận phiếu trước khi nộp.");
  const rows = await scoringRows(tx, id);
  assertNoIssues(await issuesFor(tx, rows));
  const score = calculateScore(rows.map(toItemScore));
  if (score === null) throw new ValidationError("Phiếu toàn tiêu chí Không áp dụng, không nộp được.");
  const classification = classify(score, await readSetting("classification_thresholds", tx));
  await tx
    .update(assessments)
    .set({ status: next, score, classification, submittedAt: new Date(), submittedBy: actor.id })
    .where(eq(assessments.id, id));
  await auditLog(tx, {
    userId: actor.id,
    action: "submit",
    type: "assessment",
    id,
    before: { status: a.status },
    after: { status: next, score, classification },
  });
  await emit(tx, "SelfAssessmentSubmitted", { assessmentId: id, actorId: actor.id });
  return { score, classification };
}

export const reviewSchema = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("approve") }),
  z.object({
    decision: z.literal("return"),
    reason: z.string().trim().min(5, "Ghi lý do trả lại (ít nhất 5 ký tự).").max(2000),
    deadline: z.iso.date({ message: "Chọn hạn sửa." }),
  }),
]);

/** Ban Điều phối duyệt hoặc trả lại (kèm lý do và hạn sửa). Người chấm/xác nhận/nộp không tự duyệt (BR-23). */
export async function reviewSelfAssessment(tx: DbOrTx, actor: ActorLike, id: string, input: unknown, today = todayVN()) {
  const v = reviewSchema.parse(input);
  const a = await lockAssessment(tx, id);
  assertCan(actor, "self_assessment.review", { unitId: a.unitId }, "Chỉ Ban Điều phối được duyệt phiếu tự đánh giá.");
  assertCycleOpen(a);
  if ([a.assessorId, a.submittedBy, a.unitHeadConfirmedBy].includes(actor.id))
    throw new ForbiddenError("Người đã chấm, xác nhận hoặc nộp phiếu không được tự duyệt (tách quyền).");
  const next = transition(a, v.decision);
  if (v.decision === "return" && v.deadline < today) throw new ValidationError("Hạn sửa phải từ hôm nay trở đi.");
  await tx
    .update(assessments)
    .set({
      status: next,
      reviewedBy: actor.id,
      reviewedAt: new Date(),
      returnReason: v.decision === "return" ? v.reason : null,
      returnDeadline: v.decision === "return" ? v.deadline : null,
      ...(v.decision === "return" ? { unitHeadConfirmedAt: null, unitHeadConfirmedBy: null } : {}),
    })
    .where(eq(assessments.id, id));
  await auditLog(tx, {
    userId: actor.id,
    action: v.decision === "approve" ? "approve" : "return",
    type: "assessment",
    id,
    before: { status: a.status },
    after: v.decision === "approve" ? { status: next } : { status: next, reason: v.reason, deadline: v.deadline },
  });
  if (v.decision === "approve") await emit(tx, "SelfAssessmentApproved", { assessmentId: id, actorId: actor.id });
  else await emit(tx, "SelfAssessmentReturned", { assessmentId: id, actorId: actor.id });
}

/** Ban Điều phối gia hạn sửa cho phiếu bị trả lại. */
export async function extendReturnDeadline(tx: DbOrTx, actor: ActorLike, id: string, input: unknown, today = todayVN()) {
  const { deadline } = z.object({ deadline: z.iso.date({ message: "Chọn hạn sửa mới." }) }).parse(input);
  const a = await lockAssessment(tx, id);
  assertCan(actor, "self_assessment.review", { unitId: a.unitId }, "Chỉ Ban Điều phối được gia hạn.");
  assertCycleOpen(a);
  if (a.status !== "returned" && a.status !== "draft") throw new ValidationError("Chỉ gia hạn phiếu đang bị trả lại.");
  if (!a.returnDeadline) throw new ValidationError("Phiếu không có hạn sửa.");
  if (deadline < today) throw new ValidationError("Hạn sửa phải từ hôm nay trở đi.");
  await tx.update(assessments).set({ returnDeadline: deadline }).where(eq(assessments.id, id));
  await auditLog(tx, { userId: actor.id, action: "update", type: "assessment", id, before: { returnDeadline: a.returnDeadline }, after: { returnDeadline: deadline } });
}

/** Tóm tắt tự đánh giá theo đơn vị cho trang tiến độ chu kỳ. */
export async function selfAssessmentSummaryByUnit(conn: DbOrTx, cycleId: string) {
  return conn
    .select({
      unitId: areas.unitId,
      started: count(assessments.id),
      submitted: sql<number>`count(*) filter (where ${assessments.status} in ('pending_review','approved'))::int`,
      approved: sql<number>`count(*) filter (where ${assessments.status} = 'approved')::int`,
      returned: sql<number>`count(*) filter (where ${assessments.status} = 'returned')::int`,
    })
    .from(assessments)
    .innerJoin(areas, eq(areas.id, assessments.areaId))
    .where(and(eq(assessments.kind, "self"), eq(assessments.cycleId, cycleId)))
    .groupBy(areas.unitId);
}

/** Tính lại điểm từ dòng chấm và bộ tiêu chí đã lưu cứng trong phiếu (BR-07, dùng cho hồi quy và đóng kỳ). */
export async function recomputeScore(conn: DbOrTx, assessmentId: string): Promise<number | null> {
  return projectedScore(conn, assessmentId);
}

/** Danh sách đơn vị và loại khu vực cho bộ lọc hàng đợi duyệt. */
export async function queueFilterOptions(conn: DbOrTx) {
  const [unitList, typeList] = await Promise.all([
    conn.select({ id: units.id, code: units.code, name: units.name }).from(units).orderBy(asc(units.code)),
    conn.select({ id: areaTypes.id, name: areaTypes.name }).from(areaTypes).orderBy(asc(areaTypes.name)),
  ]);
  return { units: unitList, areaTypes: typeList };
}
