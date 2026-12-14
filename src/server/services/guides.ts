import { and, asc, desc, eq, ilike, inArray, isNotNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { auditLog } from "@/server/audit/audit-logger";
import type { Actor } from "@/server/authz/actor";
import { assertCan, can } from "@/server/authz/authorize";
import type { DbOrTx } from "@/server/db";
import { areaTypes, criteria, criteriaSets, guides } from "@/server/db/schema";
import { saveEvidence } from "@/server/media/evidence-storage";

type ActorLike = Pick<Actor, "id" | "unitId" | "perms">;

export const GUIDE_CATEGORIES = ["regulation", "guide", "sample_image", "video", "faq"] as const;
export type GuideCategory = (typeof GUIDE_CATEGORIES)[number];

const canManage = (actor: ActorLike) => can(actor, "guides.manage");

export interface GuideFilter {
  q?: string | null;
  category?: string | null;
}

/** Danh sách hướng dẫn. Người thường chỉ thấy bản đã xuất bản; Ban Điều phối thấy cả bản nháp. */
export async function listGuides(conn: DbOrTx, actor: ActorLike, f: GuideFilter = {}) {
  const manage = canManage(actor);
  const q = f.q?.trim();
  const cat = GUIDE_CATEGORIES.includes(f.category as GuideCategory) ? (f.category as GuideCategory) : null;
  const like = q ? `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%` : null;
  return conn
    .select({
      id: guides.id,
      title: guides.title,
      category: guides.category,
      summary: guides.summary,
      version: guides.version,
      isPublished: guides.isPublished,
      needsReview: guides.needsReview,
      hasMedia: sql<boolean>`${guides.mediaId} is not null`,
      url: guides.url,
      updatedAt: guides.updatedAt,
    })
    .from(guides)
    .where(
      and(
        manage ? undefined : eq(guides.isPublished, true),
        cat ? eq(guides.category, cat) : undefined,
        like ? or(ilike(guides.title, like), ilike(guides.summary, like), ilike(guides.body, like)) : undefined,
      ),
    )
    .orderBy(asc(guides.sortOrder), asc(guides.title));
}

export async function getGuide(conn: DbOrTx, actor: ActorLike, id: string) {
  if (!z.uuid().safeParse(id).success) throw new NotFoundError("Không tìm thấy tài liệu.");
  const g = await conn.query.guides.findFirst({ where: eq(guides.id, id) });
  if (!g || (!g.isPublished && !canManage(actor))) throw new NotFoundError("Không tìm thấy tài liệu.");
  return g;
}

const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

export const guideSchema = z
  .object({
    title: z.string().trim().min(3, "Tiêu đề ít nhất 3 ký tự.").max(200, "Tiêu đề tối đa 200 ký tự."),
    category: z.enum(GUIDE_CATEGORIES, { message: "Chọn loại tài liệu." }),
    summary: optText(500),
    body: z.string().max(50_000, "Nội dung quá dài.").optional().default(""),
    url: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? v : null))
      .refine((v) => !v || /^https:\/\/[^\s]+$/.test(v), "Đường dẫn phải bắt đầu bằng https://"),
    sortOrder: z.coerce.number().int().min(0).max(999).optional().default(100),
  })
  .refine((v) => v.category !== "video" || !!v.url, { message: "Video cần đường dẫn (YouTube, Google Drive...).", path: ["url"] });

async function saveGuideImage(tx: DbOrTx, actor: ActorLike, bytes: Buffer | null) {
  if (!bytes) return null;
  const saved = await saveEvidence(tx, {
    bytes,
    kind: "other",
    uploadedBy: actor.id,
    codes: { cycleCode: "HUONG-DAN", areaCode: "CHUNG", criterionCode: "ANH" },
  });
  return saved.id;
}

/** Tạo tài liệu dạng nháp (BR-34: có audit). */
export async function createGuide(tx: DbOrTx, actor: ActorLike, input: unknown, image: Buffer | null = null) {
  assertCan(actor, "guides.manage", undefined, "Chỉ Ban Điều phối quản lý tài liệu hướng dẫn.");
  const v = guideSchema.parse(input);
  const mediaId = await saveGuideImage(tx, actor, image);
  if (v.category === "sample_image" && !mediaId) throw new ValidationError("Ảnh mẫu cần tải một ảnh lên.");
  const [row] = await tx
    .insert(guides)
    .values({ ...v, mediaId, createdBy: actor.id, updatedBy: actor.id })
    .returning();
  await auditLog(tx, { userId: actor.id, action: "create", type: "guide", id: row!.id, after: row });
  return row!;
}

/** Sửa tài liệu. Bản đã xuất bản thì tăng phiên bản khi nội dung đổi. */
export async function updateGuide(tx: DbOrTx, actor: ActorLike, id: string, input: unknown, image: Buffer | null = null) {
  assertCan(actor, "guides.manage", undefined, "Chỉ Ban Điều phối quản lý tài liệu hướng dẫn.");
  const before = await getGuide(tx, actor, id);
  const v = guideSchema.parse(input);
  const mediaId = (await saveGuideImage(tx, actor, image)) ?? before.mediaId;
  if (v.category === "sample_image" && !mediaId) throw new ValidationError("Ảnh mẫu cần tải một ảnh lên.");
  const changed =
    v.title !== before.title || v.body !== before.body || v.summary !== before.summary || v.url !== before.url || mediaId !== before.mediaId;
  const [after] = await tx
    .update(guides)
    .set({ ...v, mediaId, updatedBy: actor.id, version: before.isPublished && changed ? before.version + 1 : before.version })
    .where(eq(guides.id, id))
    .returning();
  await auditLog(tx, { userId: actor.id, action: "update", type: "guide", id, before, after });
  return after!;
}

/** Xuất bản (đồng thời coi là Ban Điều phối đã duyệt nội dung khung) hoặc gỡ xuất bản. */
export async function setGuidePublished(tx: DbOrTx, actor: ActorLike, id: string, publish: boolean) {
  assertCan(actor, "guides.manage", undefined, "Chỉ Ban Điều phối quản lý tài liệu hướng dẫn.");
  const before = await getGuide(tx, actor, id);
  if (before.isPublished === publish) return before;
  const [after] = await tx
    .update(guides)
    .set(publish ? { isPublished: true, publishedAt: new Date(), needsReview: false, updatedBy: actor.id } : { isPublished: false, updatedBy: actor.id })
    .where(eq(guides.id, id))
    .returning();
  await auditLog(tx, { userId: actor.id, action: "update", type: "guide", id, before: { isPublished: before.isPublished }, after: { isPublished: publish } });
  return after!;
}

/** Thư viện ảnh mẫu: ảnh đạt/chưa đạt của tiêu chí trong bộ tiêu chí mới nhất (đã chốt) của từng loại khu vực. */
export async function sampleLibrary(conn: DbOrTx, f: { areaTypeId?: string | null; group?: string | null } = {}) {
  const sets = await conn
    .selectDistinctOn([criteriaSets.areaTypeId], { id: criteriaSets.id, areaTypeId: criteriaSets.areaTypeId })
    .from(criteriaSets)
    .where(eq(criteriaSets.status, "locked"))
    .orderBy(criteriaSets.areaTypeId, desc(criteriaSets.lockedAt));
  const setIds = sets.filter((s) => !f.areaTypeId || s.areaTypeId === f.areaTypeId).map((s) => s.id);
  const types = await conn.select({ id: areaTypes.id, name: areaTypes.name }).from(areaTypes).orderBy(asc(areaTypes.name));
  if (setIds.length === 0) return { types, items: [] };
  const group = ["S1", "S2", "S3", "S4", "S5"].includes(f.group ?? "") ? f.group! : null;
  const items = await conn
    .select({
      id: criteria.id,
      code: criteria.code,
      content: criteria.content,
      group: criteria.group,
      areaTypeName: areaTypes.name,
      passId: criteria.samplePassMediaId,
      failId: criteria.sampleFailMediaId,
    })
    .from(criteria)
    .innerJoin(criteriaSets, eq(criteriaSets.id, criteria.criteriaSetId))
    .innerJoin(areaTypes, eq(areaTypes.id, criteriaSets.areaTypeId))
    .where(
      and(
        inArray(criteria.criteriaSetId, setIds),
        or(isNotNull(criteria.samplePassMediaId), isNotNull(criteria.sampleFailMediaId)),
        group ? eq(criteria.group, group as "S1") : undefined,
      ),
    )
    .orderBy(asc(areaTypes.name), asc(criteria.sortOrder));
  return { types, items };
}
