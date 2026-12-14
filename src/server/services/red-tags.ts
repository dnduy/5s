import { aliasedTable, and, asc, count, desc, eq, inArray, lt, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { addDaysISO, todayVN } from "@/lib/dates";
import type { DbOrTx } from "@/server/db";
import { areas, redTags, units, user } from "@/server/db/schema";
import { auditLog } from "@/server/audit/audit-logger";
import type { Actor } from "@/server/authz/actor";
import { assertCan, can, scopeOf } from "@/server/authz/authorize";
import {
  isOpenRedTag,
  isRedTagBacklog,
  nextRedTagStatus,
  redTagReviewDue,
  type RedTagDecision,
  type RedTagStatus,
} from "@/server/domain/red-tags/red-tag-rules";
import { saveEvidence } from "@/server/media/evidence-storage";
import { notifyInApp, unitUsersWithRoles } from "@/server/notify/notify";
import { readSetting } from "@/server/settings/get-setting";
import { resolveAlertsFor } from "./alerts";

type ActorLike = Pick<Actor, "id" | "unitId" | "perms">;
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày không hợp lệ.");
const OPEN: RedTagStatus[] = ["tagged", "pending_decision"];

function assertUuid(id: string, msg = "Không tìm thấy thẻ đỏ.") {
  if (!z.uuid().safeParse(id).success) throw new NotFoundError(msg);
}

/* ===================== Phạm vi xem ===================== */

export type RedTagScope = "global" | "unit";

export function redTagViewScope(actor: ActorLike): RedTagScope | null {
  if (
    scopeOf(actor, "red_tags.create") === "global" ||
    scopeOf(actor, "red_tags.decide") === "global" ||
    scopeOf(actor, "dashboard.school") === "global"
  )
    return "global";
  if (
    actor.unitId &&
    (scopeOf(actor, "red_tags.create") === "unit" || scopeOf(actor, "red_tags.decide") === "unit" || scopeOf(actor, "dashboard.unit") === "unit")
  )
    return "unit";
  return null;
}

function scopeCondition(actor: ActorLike): SQL | undefined {
  const s = redTagViewScope(actor);
  if (!s) throw new ForbiddenError("Bạn không có quyền xem thẻ đỏ.");
  return s === "global" ? undefined : eq(redTags.unitId, actor.unitId!);
}

/** Khu vực người dùng được dán thẻ: toàn trường hoặc khu vực đang hoạt động của đơn vị mình. */
export async function taggableAreas(conn: DbOrTx, actor: ActorLike) {
  const s = scopeOf(actor, "red_tags.create");
  if (!s || s === "assigned") return [];
  const rows = await conn
    .select({ id: areas.id, code: areas.code, name: areas.name, unitId: areas.unitId, unitName: units.name })
    .from(areas)
    .innerJoin(units, eq(units.id, areas.unitId))
    .where(and(eq(areas.isActive, true), s === "unit" ? eq(areas.unitId, actor.unitId ?? "00000000-0000-0000-0000-000000000000") : undefined))
    .orderBy(asc(units.name), asc(areas.name));
  return rows;
}

/* ===================== Dán thẻ ===================== */

export const createRedTagSchema = z.object({
  areaId: z.uuid({ message: "Chọn khu vực." }),
  itemName: z.string().trim().min(1, "Nhập tên vật dụng.").max(200),
  reason: z.string().trim().min(1, "Chọn hoặc nhập lý do.").max(1000),
});

async function nextCode(tx: DbOrTx, today: string) {
  const res = await tx.execute(sql`select nextval('red_tag_code_seq') as n`);
  const n = Number((res.rows[0] as { n: string | number }).n);
  return `TD-${today.slice(0, 4)}-${String(n).padStart(6, "0")}`;
}

/** Dán thẻ đỏ: ảnh bắt buộc, mã sinh tự động, báo người quyết định của đơn vị. */
export async function createRedTag(tx: DbOrTx, actor: ActorLike, input: unknown, bytes: Buffer | null, today = todayVN()) {
  const v = createRedTagSchema.parse(input);
  if (!bytes) throw new ValidationError("Cần chụp ảnh vật dụng trước khi dán thẻ.");
  const area = await tx.query.areas.findFirst({ where: eq(areas.id, v.areaId) });
  if (!area || !area.isActive) throw new NotFoundError("Không tìm thấy khu vực.");
  assertCan(actor, "red_tags.create", { unitId: area.unitId }, "Bạn chỉ dán thẻ đỏ ở khu vực của đơn vị mình.");
  const code = await nextCode(tx, today);
  const saved = await saveEvidence(tx, {
    bytes,
    kind: "redtag",
    uploadedBy: actor.id,
    codes: { cycleCode: "THE-DO", areaCode: area.code, criterionCode: code },
    ids: { areaId: area.id },
  });
  const [row] = await tx
    .insert(redTags)
    .values({ code, areaId: area.id, unitId: area.unitId, itemName: v.itemName, reason: v.reason, taggedOn: today, taggedBy: actor.id, mediaId: saved.id })
    .returning();
  await auditLog(tx, { userId: actor.id, action: "create", type: "red_tag", id: row!.id, after: { code, areaId: area.id, itemName: v.itemName } });
  const deciders = await unitUsersWithRoles(tx, [area.unitId], ["unit_head"]);
  await notifyInApp(
    tx,
    deciders.map((d) => d.id).filter((id) => id !== actor.id),
    { type: "red_tag_new", title: `Thẻ đỏ mới ${code}`, body: `${v.itemName} tại ${area.name} chờ quyết định xử lý.`, link: `/red-tags/${row!.id}` },
  );
  return row!;
}

async function lockRedTag(tx: DbOrTx, id: string) {
  assertUuid(id);
  const [t] = await tx.select().from(redTags).where(eq(redTags.id, id)).for("update");
  if (!t) throw new NotFoundError("Không tìm thấy thẻ đỏ.");
  return t;
}

/** Đơn vị đã chuyển vật dụng về nơi chờ xử lý: tagged → pending_decision. */
export async function holdRedTag(tx: DbOrTx, actor: ActorLike, id: string) {
  const t = await lockRedTag(tx, id);
  assertCan(actor, "red_tags.create", { unitId: t.unitId }, "Bạn không cập nhật được thẻ đỏ của đơn vị khác.");
  const next = nextRedTagStatus(t.status, "hold");
  if (!next) throw new ValidationError("Thẻ này không còn ở bước dán thẻ.");
  await tx.update(redTags).set({ status: next }).where(eq(redTags.id, id));
  await auditLog(tx, { userId: actor.id, action: "update", type: "red_tag", id, before: { status: t.status }, after: { status: next } });
}

export const decideRedTagSchema = z.object({
  decision: z.enum(["keep", "relocate", "dispose"], { message: "Chọn cách xử lý." }),
  processedOn: isoDate,
  note: z.string().trim().max(1000).optional().default(""),
});

/** Quyết định xử lý (Trưởng đơn vị hoặc Ban Điều phối) kèm ngày xử lý thực tế. */
export async function decideRedTag(tx: DbOrTx, actor: ActorLike, id: string, input: unknown, today = todayVN()) {
  const v = decideRedTagSchema.parse(input);
  const t = await lockRedTag(tx, id);
  assertCan(actor, "red_tags.decide", { unitId: t.unitId }, "Chỉ Trưởng đơn vị hoặc Ban Điều phối quyết định xử lý thẻ đỏ.");
  const next = nextRedTagStatus(t.status, v.decision);
  if (!next) throw new ValidationError("Thẻ đỏ này đã được quyết định.");
  if (v.processedOn > today) throw new ValidationError("Ngày xử lý không được sau hôm nay.");
  if (v.processedOn < t.taggedOn) throw new ValidationError("Ngày xử lý không được trước ngày dán thẻ.");
  await tx
    .update(redTags)
    .set({ status: next, decision: v.decision, decidedBy: actor.id, decidedAt: new Date(), processedOn: v.processedOn, decisionNote: v.note || null })
    .where(eq(redTags.id, id));
  await auditLog(tx, {
    userId: actor.id,
    action: "approve",
    type: "red_tag",
    id,
    before: { status: t.status },
    after: { status: next, decision: v.decision, processedOn: v.processedOn },
  });
  await resolveAlertsFor(tx, "red_tag", id);
  if (t.taggedBy !== actor.id)
    await notifyInApp(tx, [t.taggedBy], { type: "red_tag_decided", title: `Thẻ đỏ ${t.code} đã có quyết định`, body: redTagDecisionText(v.decision), link: `/red-tags/${id}` });
}

export function redTagDecisionText(d: RedTagDecision) {
  return d === "keep" ? "Giữ lại" : d === "relocate" ? "Chuyển nơi khác" : "Loại bỏ";
}

/* ===================== Danh sách ===================== */

export const redTagFilterSchema = z.object({
  view: z.enum(["open", "backlog", "done", "all"]).optional().default("open"),
  unitId: z.uuid().optional().or(z.literal("").transform(() => undefined)),
  areaId: z.uuid().optional().or(z.literal("").transform(() => undefined)),
});

export async function listRedTags(conn: DbOrTx, actor: ActorLike, input: unknown = {}, today = todayVN()) {
  const f = redTagFilterSchema.parse(input);
  const scope = redTagViewScope(actor);
  const reviewDays = await readSetting("red_tag_review_days", conn);
  const base = and(scopeCondition(actor), f.unitId ? eq(redTags.unitId, f.unitId) : undefined, f.areaId ? eq(redTags.areaId, f.areaId) : undefined);
  const backlogCond = reviewDays === null ? sql`false` : and(inArray(redTags.status, OPEN), lt(redTags.taggedOn, addDaysISO(today, -reviewDays)));
  const viewCond =
    f.view === "open" ? inArray(redTags.status, OPEN) : f.view === "done" ? inArray(redTags.status, ["keep", "relocate", "disposed"]) : f.view === "backlog" ? backlogCond : undefined;
  const tagger = aliasedTable(user, "tagger");
  const rows = await conn
    .select({
      id: redTags.id,
      code: redTags.code,
      itemName: redTags.itemName,
      reason: redTags.reason,
      taggedOn: redTags.taggedOn,
      status: redTags.status,
      decision: redTags.decision,
      processedOn: redTags.processedOn,
      mediaId: redTags.mediaId,
      areaName: areas.name,
      unitName: units.name,
      taggerName: tagger.name,
    })
    .from(redTags)
    .innerJoin(areas, eq(areas.id, redTags.areaId))
    .innerJoin(units, eq(units.id, redTags.unitId))
    .innerJoin(tagger, eq(tagger.id, redTags.taggedBy))
    .where(and(base, viewCond))
    .orderBy(desc(redTags.taggedOn), desc(redTags.code))
    .limit(300);
  const counts = await conn
    .select({
      open: sql<number>`count(*) filter (where ${inArray(redTags.status, OPEN)})`.mapWith(Number),
      backlog: sql<number>`count(*) filter (where ${backlogCond})`.mapWith(Number),
      done: sql<number>`count(*) filter (where ${redTags.status} not in ('tagged','pending_decision'))`.mapWith(Number),
      all: count(),
    })
    .from(redTags)
    .where(base);
  // Số thẻ tồn đọng theo đơn vị (đếm thẻ còn mở; có thêm cột quá hạn khi đã chốt hạn).
  const byUnit = await conn
    .select({
      unitId: units.id,
      unitName: units.name,
      open: count(),
      backlog: sql<number>`count(*) filter (where ${backlogCond})`.mapWith(Number),
    })
    .from(redTags)
    .innerJoin(units, eq(units.id, redTags.unitId))
    .where(and(scopeCondition(actor), inArray(redTags.status, OPEN)))
    .groupBy(units.id, units.name)
    .orderBy(desc(count()));
  return {
    filter: f,
    scope,
    reviewDays,
    counts: counts[0] ?? { open: 0, backlog: 0, done: 0, all: 0 },
    byUnit,
    rows: rows.map((r) => ({ ...r, backlog: isRedTagBacklog(r, reviewDays, today), reviewDue: redTagReviewDue(r.taggedOn, reviewDays) })),
    canCreate: !!scopeOf(actor, "red_tags.create"),
  };
}

export async function redTagFilterOptions(conn: DbOrTx, actor: ActorLike) {
  const scope = redTagViewScope(actor);
  const unitRows = scope === "global" ? await conn.select({ id: units.id, name: units.name }).from(units).orderBy(asc(units.name)) : [];
  const areaRows = await conn
    .select({ id: areas.id, name: areas.name })
    .from(areas)
    .where(scope === "unit" && actor.unitId ? eq(areas.unitId, actor.unitId) : undefined)
    .orderBy(asc(areas.name));
  return { units: unitRows, areas: areaRows };
}

export async function loadRedTag(conn: DbOrTx, actor: ActorLike, id: string, today = todayVN()) {
  assertUuid(id);
  const tagger = aliasedTable(user, "tagger");
  const [r] = await conn
    .select({
      tag: redTags,
      areaName: areas.name,
      areaCode: areas.code,
      unitName: units.name,
      taggerName: tagger.name,
    })
    .from(redTags)
    .innerJoin(areas, eq(areas.id, redTags.areaId))
    .innerJoin(units, eq(units.id, redTags.unitId))
    .innerJoin(tagger, eq(tagger.id, redTags.taggedBy))
    .where(and(eq(redTags.id, id), scopeCondition(actor)));
  if (!r) throw new NotFoundError("Không tìm thấy thẻ đỏ.");
  const reviewDays = await readSetting("red_tag_review_days", conn);
  const t = r.tag;
  return {
    ...t,
    areaName: r.areaName,
    areaCode: r.areaCode,
    unitName: r.unitName,
    taggerName: r.taggerName,
    deciderName: t.decidedBy ? ((await conn.query.user.findFirst({ where: eq(user.id, t.decidedBy), columns: { name: true } }))?.name ?? null) : null,
    reviewDays,
    reviewDue: redTagReviewDue(t.taggedOn, reviewDays),
    backlog: isRedTagBacklog(t, reviewDays, today),
    can: {
      hold: t.status === "tagged" && can(actor, "red_tags.create", { unitId: t.unitId }),
      decide: isOpenRedTag(t.status) && can(actor, "red_tags.decide", { unitId: t.unitId }),
    },
    today,
  };
}

/** Thẻ còn mở đã qua hạn xem xét (cho quét cảnh báo BR-26). Trả rỗng khi hạn chưa chốt. */
export async function redTagBacklogBatch(conn: DbOrTx, runDate: string, reviewDays: number | null, afterId: string | null, limit: number) {
  if (reviewDays === null) return [];
  return conn
    .select({ id: redTags.id, code: redTags.code, itemName: redTags.itemName, unitId: redTags.unitId, areaId: redTags.areaId, taggedOn: redTags.taggedOn, isDemo: redTags.isDemo, areaName: areas.name })
    .from(redTags)
    .innerJoin(areas, eq(areas.id, redTags.areaId))
    .where(
      and(
        inArray(redTags.status, OPEN),
        lt(redTags.taggedOn, addDaysISO(runDate, -reviewDays)),
        afterId ? sql`${redTags.id} > ${afterId}` : undefined,
      ),
    )
    .orderBy(asc(redTags.id))
    .limit(limit);
}

/** Số thẻ mở theo đơn vị cho huy hiệu/bảng điều khiển. */
export async function redTagOpenCount(conn: DbOrTx, actor: ActorLike) {
  if (!redTagViewScope(actor)) return 0;
  const [r] = await conn.select({ n: count() }).from(redTags).where(and(scopeCondition(actor), inArray(redTags.status, OPEN)));
  return r?.n ?? 0;
}

