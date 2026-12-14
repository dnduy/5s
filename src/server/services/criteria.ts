import { and, asc, count, desc, eq, inArray, max, sql } from "drizzle-orm";
import { z } from "zod";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { FIVE_S, SEVERITIES, type FiveS } from "@/lib/labels";
import type { DbOrTx } from "@/server/db";
import { areaTypes, criteria, criteriaSets, cycleCriteriaSets, media } from "@/server/db/schema";
import { auditLog } from "@/server/audit/audit-logger";
import type { Actor } from "@/server/authz/actor";
import { assertCan } from "@/server/authz/authorize";
import { CRITERION_CODE_RE, criteriaCountWarning, inferGroup, normalizeCode } from "@/server/domain/criteria/infer";
import { saveEvidence } from "@/server/media/evidence-storage";

type ActorLike = Pick<Actor, "id" | "unitId" | "perms">;

const LOCKED_MSG = "Bộ tiêu chí đã khóa, không sửa được. Muốn thay đổi, hãy nhân bản ra phiên bản mới cho kỳ sau (BR-08).";

function assertUuid(id: string, what = "bộ tiêu chí") {
  if (!z.uuid().safeParse(id).success) throw new NotFoundError(`Không tìm thấy ${what}.`);
}

// ---------- Đọc ----------

/** Danh sách phiên bản theo loại khu vực, kèm số tiêu chí. */
export async function listCriteriaSets(conn: DbOrTx, actor: ActorLike) {
  assertCan(actor, "criteria.manage");
  const types = await conn.select().from(areaTypes).orderBy(asc(areaTypes.name));
  const sets = await conn
    .select({
      id: criteriaSets.id,
      areaTypeId: criteriaSets.areaTypeId,
      versionLabel: criteriaSets.versionLabel,
      status: criteriaSets.status,
      lockedAt: criteriaSets.lockedAt,
      isDemo: criteriaSets.isDemo,
      clonedFromId: criteriaSets.clonedFromId,
      createdAt: criteriaSets.createdAt,
    })
    .from(criteriaSets)
    .orderBy(desc(criteriaSets.createdAt));
  const counts = await conn
    .select({ setId: criteria.criteriaSetId, n: count() })
    .from(criteria)
    .groupBy(criteria.criteriaSetId);
  const cm = new Map(counts.map((c) => [c.setId, c.n]));
  return types.map((t) => ({
    ...t,
    sets: sets.filter((s) => s.areaTypeId === t.id).map((s) => ({ ...s, criteriaCount: cm.get(s.id) ?? 0 })),
  }));
}

export async function getCriteriaSet(conn: DbOrTx, actor: ActorLike, id: string) {
  assertCan(actor, "criteria.manage");
  return loadCriteriaSet(conn, id);
}

/** Đọc bộ tiêu chí kèm tiêu chí đã sắp theo nhóm S và thứ tự (dùng chung cho chấm điểm ở các giai đoạn sau). */
export async function loadCriteriaSet(conn: DbOrTx, id: string) {
  assertUuid(id);
  const set = await conn.query.criteriaSets.findFirst({ where: eq(criteriaSets.id, id) });
  if (!set) throw new NotFoundError("Không tìm thấy bộ tiêu chí.");
  const areaType = await conn.query.areaTypes.findFirst({ where: eq(areaTypes.id, set.areaTypeId) });
  const items = await conn
    .select()
    .from(criteria)
    .where(eq(criteria.criteriaSetId, id))
    .orderBy(asc(criteria.group), asc(criteria.sortOrder), asc(criteria.code));
  const clonedFrom = set.clonedFromId
    ? await conn.query.criteriaSets.findFirst({ where: eq(criteriaSets.id, set.clonedFromId) })
    : null;
  return {
    set,
    areaType: areaType!,
    criteria: items,
    clonedFrom: clonedFrom ? { id: clonedFrom.id, versionLabel: clonedFrom.versionLabel } : null,
    warning: criteriaCountWarning(items.length),
  };
}

export async function getCriterion(conn: DbOrTx, actor: ActorLike, id: string) {
  assertCan(actor, "criteria.manage");
  assertUuid(id, "tiêu chí");
  const c = await conn.query.criteria.findFirst({ where: eq(criteria.id, id) });
  if (!c) throw new NotFoundError("Không tìm thấy tiêu chí.");
  const set = await conn.query.criteriaSets.findFirst({ where: eq(criteriaSets.id, c.criteriaSetId) });
  return { criterion: c, set: set! };
}

// ---------- Bộ tiêu chí ----------

/** Khóa hàng bộ tiêu chí để sửa; ném lỗi nếu đã khóa (BR-08, lớp service). */
async function lockDraftForUpdate(tx: DbOrTx, setId: string) {
  assertUuid(setId);
  const rows = await tx.execute<{ id: string; status: string }>(
    sql`select id, status from criteria_sets where id = ${setId} for update`,
  );
  const row = rows.rows[0];
  if (!row) throw new NotFoundError("Không tìm thấy bộ tiêu chí.");
  if (row.status !== "draft") throw new ValidationError(LOCKED_MSG);
}

const versionLabel = z
  .string()
  .trim()
  .min(2, "Nhập nhãn phiên bản, ví dụ HK1-2026-2027.")
  .max(40, "Nhãn phiên bản tối đa 40 ký tự.");

export const createSetSchema = z.object({
  areaTypeId: z.uuid({ message: "Chọn loại khu vực." }),
  versionLabel,
});

async function assertVersionFree(tx: DbOrTx, areaTypeId: string, label: string) {
  const dup = await tx.query.criteriaSets.findFirst({
    where: and(eq(criteriaSets.areaTypeId, areaTypeId), eq(criteriaSets.versionLabel, label)),
  });
  if (dup) throw new ValidationError(`Loại khu vực này đã có phiên bản ${label}.`);
}

export async function createCriteriaSet(tx: DbOrTx, actor: ActorLike, input: z.input<typeof createSetSchema>) {
  assertCan(actor, "criteria.manage");
  const v = createSetSchema.parse(input);
  const t = await tx.query.areaTypes.findFirst({ where: eq(areaTypes.id, v.areaTypeId) });
  if (!t) throw new ValidationError("Loại khu vực không tồn tại.");
  await assertVersionFree(tx, v.areaTypeId, v.versionLabel);
  const [s] = await tx
    .insert(criteriaSets)
    .values({ areaTypeId: v.areaTypeId, versionLabel: v.versionLabel, createdBy: actor.id })
    .returning();
  await auditLog(tx, { userId: actor.id, action: "create", type: "criteria_set", id: s!.id, after: s });
  return s!;
}

export const cloneSetSchema = z.object({ versionLabel });

/** BR-08: nhân bản toàn bộ tiêu chí (kể cả ảnh mẫu) sang một phiên bản nháp mới, độc lập với bản gốc. */
export async function cloneCriteriaSet(tx: DbOrTx, actor: ActorLike, sourceId: string, input: z.input<typeof cloneSetSchema>) {
  assertCan(actor, "criteria.manage");
  const v = cloneSetSchema.parse(input);
  assertUuid(sourceId);
  const src = await tx.query.criteriaSets.findFirst({ where: eq(criteriaSets.id, sourceId) });
  if (!src) throw new NotFoundError("Không tìm thấy bộ tiêu chí.");
  await assertVersionFree(tx, src.areaTypeId, v.versionLabel);
  const [copy] = await tx
    .insert(criteriaSets)
    .values({
      areaTypeId: src.areaTypeId,
      versionLabel: v.versionLabel,
      clonedFromId: src.id,
      isDemo: src.isDemo,
      createdBy: actor.id,
    })
    .returning();
  const items = await tx.select().from(criteria).where(eq(criteria.criteriaSetId, src.id));
  if (items.length) {
    await tx.insert(criteria).values(
      items.map((c) => ({
        criteriaSetId: copy!.id,
        code: c.code,
        group: c.group,
        content: c.content,
        maxScore: c.maxScore,
        weight: c.weight,
        evidenceNote: c.evidenceNote,
        defaultSeverity: c.defaultSeverity,
        comparesPrevious: c.comparesPrevious,
        requiresCrossUnitConfirmation: c.requiresCrossUnitConfirmation,
        sortOrder: c.sortOrder,
        // Ảnh mẫu là bản ghi media bất biến nên dùng chung được giữa các phiên bản.
        samplePassMediaId: c.samplePassMediaId,
        sampleFailMediaId: c.sampleFailMediaId,
      })),
    );
  }
  await auditLog(tx, {
    userId: actor.id,
    action: "create",
    type: "criteria_set",
    id: copy!.id,
    after: { ...copy, clonedFrom: src.versionLabel, criteriaCount: items.length },
  });
  return copy!;
}

/** Khóa bộ tiêu chí (thủ công bởi Ban Điều phối, hoặc tự động khi mở chu kỳ ở P03). */
export async function lockCriteriaSet(tx: DbOrTx, actor: ActorLike, id: string) {
  assertCan(actor, "criteria.lock");
  return lockCriteriaSetInternal(tx, actor.id, id);
}

/** Dùng nội bộ khi chu kỳ chuyển sang `open` (BR-08); quyền đã kiểm ở service chu kỳ. Idempotent. */
export async function lockCriteriaSetInternal(tx: DbOrTx, userId: string | null, id: string) {
  assertUuid(id);
  const before = await tx.query.criteriaSets.findFirst({ where: eq(criteriaSets.id, id) });
  if (!before) throw new NotFoundError("Không tìm thấy bộ tiêu chí.");
  if (before.status === "locked") return before;
  const [r] = await tx.select({ n: count() }).from(criteria).where(eq(criteria.criteriaSetId, id));
  if (!r?.n) throw new ValidationError("Bộ tiêu chí chưa có tiêu chí nào, không khóa được.");
  const [after] = await tx
    .update(criteriaSets)
    .set({ status: "locked", lockedBy: userId, lockedAt: new Date() })
    .where(eq(criteriaSets.id, id))
    .returning();
  await auditLog(tx, { userId, action: "lock", type: "criteria_set", id, before, after });
  return after!;
}

/** Xóa bộ nháp (chưa dùng ở kỳ nào). Bộ đã khóa không xóa được. */
export async function deleteDraftSet(tx: DbOrTx, actor: ActorLike, id: string) {
  assertCan(actor, "criteria.manage");
  await lockDraftForUpdate(tx, id);
  const before = await tx.query.criteriaSets.findFirst({ where: eq(criteriaSets.id, id) });
  const used = await tx.query.cycleCriteriaSets.findFirst({ where: eq(cycleCriteriaSets.criteriaSetId, id) });
  if (used) throw new ValidationError("Bộ tiêu chí đang được chọn cho một chu kỳ, bỏ chọn ở chu kỳ đó trước khi xóa.");
  await tx.update(criteriaSets).set({ clonedFromId: null }).where(eq(criteriaSets.clonedFromId, id));
  await tx.delete(criteriaSets).where(eq(criteriaSets.id, id));
  await auditLog(tx, { userId: actor.id, action: "delete", type: "criteria_set", id, before });
}

// ---------- Tiêu chí ----------

const boolField = z.union([z.boolean(), z.literal("on"), z.literal("true"), z.literal("false"), z.literal("")]).optional()
  .transform((v) => v === true || v === "on" || v === "true");

export const criterionInputSchema = z.object({
  code: z
    .string()
    .transform(normalizeCode)
    .pipe(z.string().regex(CRITERION_CODE_RE, "Mã tiêu chí dạng S + nhóm (1-5) + số thứ tự, ví dụ S11, S53.")),
  content: z.string().trim().min(5, "Nhập nội dung tiêu chí (dấu hiệu quan sát được).").max(2000),
  maxScore: z.coerce.number().int().min(1).max(4, "Điểm tối đa từ 1 đến 4 (BR-01).").default(4),
  weight: z.coerce
    .number({ message: "Trọng số phải là số." })
    .positive("Trọng số phải lớn hơn 0.")
    .max(999.99, "Trọng số tối đa 999,99.")
    .transform((n) => Math.round(n * 100) / 100),
  evidenceNote: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .transform((s) => s || null),
  defaultSeverity: z.enum(SEVERITIES, { message: "Chọn mức độ mặc định." }),
  comparesPrevious: boolField,
  requiresCrossUnitConfirmation: boolField,
});
export type CriterionInput = z.input<typeof criterionInputSchema>;

async function assertCodeFree(tx: DbOrTx, setId: string, code: string, exceptId?: string) {
  const dup = await tx.query.criteria.findFirst({
    where: and(eq(criteria.criteriaSetId, setId), eq(criteria.code, code)),
  });
  if (dup && dup.id !== exceptId) throw new ValidationError(`Mã ${code} đã có trong bộ tiêu chí này.`);
}

async function nextSortOrder(tx: DbOrTx, setId: string, group: FiveS) {
  const [r] = await tx
    .select({ m: max(criteria.sortOrder) })
    .from(criteria)
    .where(and(eq(criteria.criteriaSetId, setId), eq(criteria.group, group)));
  return (r?.m ?? 0) + 1;
}

async function countWarning(tx: DbOrTx, setId: string): Promise<string[]> {
  const [r] = await tx.select({ n: count() }).from(criteria).where(eq(criteria.criteriaSetId, setId));
  const w = criteriaCountWarning(r?.n ?? 0);
  return w ? [w] : [];
}

export async function createCriterion(tx: DbOrTx, actor: ActorLike, setId: string, input: CriterionInput) {
  assertCan(actor, "criteria.manage");
  const v = criterionInputSchema.parse(input);
  await lockDraftForUpdate(tx, setId);
  await assertCodeFree(tx, setId, v.code);
  const group = inferGroup(v.code)!;
  const [c] = await tx
    .insert(criteria)
    .values({ ...v, criteriaSetId: setId, group, sortOrder: await nextSortOrder(tx, setId, group) })
    .returning();
  await auditLog(tx, { userId: actor.id, action: "create", type: "criterion", id: c!.id, after: c });
  return { criterion: c!, warnings: await countWarning(tx, setId) };
}

export async function updateCriterion(tx: DbOrTx, actor: ActorLike, id: string, input: CriterionInput) {
  assertCan(actor, "criteria.manage");
  const v = criterionInputSchema.parse(input);
  assertUuid(id, "tiêu chí");
  const before = await tx.query.criteria.findFirst({ where: eq(criteria.id, id) });
  if (!before) throw new NotFoundError("Không tìm thấy tiêu chí.");
  await lockDraftForUpdate(tx, before.criteriaSetId);
  await assertCodeFree(tx, before.criteriaSetId, v.code, id);
  const group = inferGroup(v.code)!;
  const sortOrder = group === before.group ? before.sortOrder : await nextSortOrder(tx, before.criteriaSetId, group);
  const [after] = await tx.update(criteria).set({ ...v, group, sortOrder }).where(eq(criteria.id, id)).returning();
  await auditLog(tx, { userId: actor.id, action: "update", type: "criterion", id, before, after });
  return after!;
}

export async function deleteCriterion(tx: DbOrTx, actor: ActorLike, id: string) {
  assertCan(actor, "criteria.manage");
  assertUuid(id, "tiêu chí");
  const before = await tx.query.criteria.findFirst({ where: eq(criteria.id, id) });
  if (!before) throw new NotFoundError("Không tìm thấy tiêu chí.");
  await lockDraftForUpdate(tx, before.criteriaSetId);
  await tx.delete(criteria).where(eq(criteria.id, id));
  await auditLog(tx, { userId: actor.id, action: "delete", type: "criterion", id, before });
  return before;
}

/** Sắp xếp lại các tiêu chí trong một nhóm S theo danh sách id (kéo thả hoặc nút lên/xuống). */
export async function reorderCriteria(tx: DbOrTx, actor: ActorLike, setId: string, group: FiveS, orderedIds: string[]) {
  assertCan(actor, "criteria.manage");
  if (!FIVE_S.includes(group)) throw new ValidationError("Nhóm S không hợp lệ.");
  await lockDraftForUpdate(tx, setId);
  const current = await tx
    .select({ id: criteria.id, sortOrder: criteria.sortOrder })
    .from(criteria)
    .where(and(eq(criteria.criteriaSetId, setId), eq(criteria.group, group)));
  const ids = new Set(current.map((c) => c.id));
  if (orderedIds.length !== ids.size || new Set(orderedIds).size !== ids.size || !orderedIds.every((i) => ids.has(i)))
    throw new ValidationError("Danh sách sắp xếp không khớp với tiêu chí hiện có. Tải lại trang rồi thử lại.");
  const before = Object.fromEntries(current.map((c) => [c.id, c.sortOrder]));
  for (const [i, cid] of orderedIds.entries()) {
    if (before[cid] !== i + 1) await tx.update(criteria).set({ sortOrder: i + 1 }).where(eq(criteria.id, cid));
  }
  await auditLog(tx, {
    userId: actor.id,
    action: "update",
    type: "criteria_set",
    id: setId,
    before: { group, order: current.sort((a, b) => a.sortOrder - b.sortOrder).map((c) => c.id) },
    after: { group, order: orderedIds },
  });
}

/** Gắn ảnh mẫu đạt / không đạt cho tiêu chí (EvidenceStorage kind sample_pass / sample_fail). */
export async function setSamplePhoto(
  tx: DbOrTx,
  actor: ActorLike,
  id: string,
  kind: "sample_pass" | "sample_fail",
  bytes: Buffer,
) {
  assertCan(actor, "criteria.manage");
  assertUuid(id, "tiêu chí");
  const before = await tx.query.criteria.findFirst({ where: eq(criteria.id, id) });
  if (!before) throw new NotFoundError("Không tìm thấy tiêu chí.");
  await lockDraftForUpdate(tx, before.criteriaSetId);
  const set = await tx.query.criteriaSets.findFirst({ where: eq(criteriaSets.id, before.criteriaSetId) });
  const type = await tx.query.areaTypes.findFirst({ where: eq(areaTypes.id, set!.areaTypeId) });
  const saved = await saveEvidence(tx, {
    bytes,
    kind,
    uploadedBy: actor.id,
    codes: { cycleCode: `mau-${set!.versionLabel}`, areaCode: type!.code, criterionCode: before.code },
    ids: { criterionId: id },
  });
  const patch = kind === "sample_pass" ? { samplePassMediaId: saved.id } : { sampleFailMediaId: saved.id };
  const [after] = await tx.update(criteria).set(patch).where(eq(criteria.id, id)).returning();
  await auditLog(tx, { userId: actor.id, action: "update", type: "criterion", id, before, after });
  return after!;
}

export async function removeSamplePhoto(tx: DbOrTx, actor: ActorLike, id: string, kind: "sample_pass" | "sample_fail") {
  assertCan(actor, "criteria.manage");
  assertUuid(id, "tiêu chí");
  const before = await tx.query.criteria.findFirst({ where: eq(criteria.id, id) });
  if (!before) throw new NotFoundError("Không tìm thấy tiêu chí.");
  await lockDraftForUpdate(tx, before.criteriaSetId);
  const patch = kind === "sample_pass" ? { samplePassMediaId: null } : { sampleFailMediaId: null };
  const [after] = await tx.update(criteria).set(patch).where(eq(criteria.id, id)).returning();
  await auditLog(tx, { userId: actor.id, action: "update", type: "criterion", id, before, after });
  return after!;
}

/** Kiểm tra id media thuộc ảnh mẫu (dùng khi hiển thị). */
export async function sampleMediaExists(conn: DbOrTx, ids: string[]) {
  if (!ids.length) return new Set<string>();
  const rows = await conn.select({ id: media.id }).from(media).where(inArray(media.id, ids));
  return new Set(rows.map((r) => r.id));
}
