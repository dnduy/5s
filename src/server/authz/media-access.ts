import { and, eq, notInArray } from "drizzle-orm";
import { db, type DbOrTx } from "@/server/db";
import { areas, assessmentItemMedia, assessmentItems, assessments, correctiveActionMedia, correctiveActions } from "@/server/db/schema";
import type { Actor } from "./actor";
import { orgViewScope, scopeOf } from "./authorize";

type ActorLike = Pick<Actor, "id" | "unitId" | "perms">;

interface MediaRow {
  id?: string;
  areaId: string | null;
  uploadedBy: string;
}

/**
 * Ai xem được ảnh minh chứng (P04 siết theo phạm vi đơn vị):
 * - ảnh không gắn khu vực (ảnh mẫu của tiêu chí): mọi người đã đăng nhập;
 * - người tải ảnh lên;
 * - người có phạm vi toàn trường (Ban Điều phối, Lãnh đạo, Quản trị);
 * - người có quyền xem theo đơn vị, khi khu vực thuộc đơn vị của mình.
 * - người được giao chấm kiểm tra khu vực đó (P05); ảnh phiếu kiểm tra chưa công bố không hiện cho đơn vị.
 * - người được giao phúc tra: chỉ ảnh trước/sau của việc khắc phục được giao (P06).
 */
export async function canViewMedia(actor: ActorLike | null, m: MediaRow, conn: DbOrTx = db): Promise<boolean> {
  if (!actor) return false;
  if (!m.areaId || m.uploadedBy === actor.id) return true;
  const global =
    orgViewScope(actor) === "global" ||
    scopeOf(actor, "self_assessment.review") === "global" ||
    scopeOf(actor, "dashboard.school") === "global";
  if (global) return true;
  const assigned = await conn.query.assessments.findFirst({
    where: and(eq(assessments.areaId, m.areaId), eq(assessments.kind, "inspection"), eq(assessments.assessorId, actor.id)),
    columns: { id: true },
  });
  if (assigned) return true;
  if (m.id) {
    // Người phúc tra chỉ xem ảnh trước/sau của chính việc khắc phục được giao, không xem ảnh khác của khu vực.
    const [verifier] = await conn
      .select({ id: correctiveActions.id })
      .from(correctiveActionMedia)
      .innerJoin(correctiveActions, eq(correctiveActions.id, correctiveActionMedia.correctiveActionId))
      .where(and(eq(correctiveActionMedia.mediaId, m.id), eq(correctiveActions.verifierUserId, actor.id)))
      .limit(1);
    if (verifier) return true;
  }
  if (!actor.unitId) return false;
  const unitScoped =
    orgViewScope(actor) === "unit" ||
    (["self_assessment.edit", "self_assessment.submit", "self_assessment.confirm", "dashboard.unit", "corrective.update", "red_tags.create"] as const).some(
      (p) => scopeOf(actor, p) === "unit",
    );
  if (!unitScoped) return false;
  const area = await conn.query.areas.findFirst({ where: eq(areas.id, m.areaId), columns: { unitId: true } });
  if (area?.unitId !== actor.unitId) return false;
  // Ảnh của phiếu kiểm tra chỉ hiện cho đơn vị sau khi công bố (BR-13).
  if (m.id) {
    const [hidden] = await conn
      .select({ id: assessments.id })
      .from(assessmentItemMedia)
      .innerJoin(assessmentItems, eq(assessmentItems.id, assessmentItemMedia.assessmentItemId))
      .innerJoin(assessments, eq(assessments.id, assessmentItems.assessmentId))
      .where(
        and(
          eq(assessmentItemMedia.mediaId, m.id),
          eq(assessments.kind, "inspection"),
          notInArray(assessments.status, ["published", "has_feedback"]),
        ),
      )
      .limit(1);
    if (hidden) return false;
  }
  return true;
}
