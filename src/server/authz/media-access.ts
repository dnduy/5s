import { eq } from "drizzle-orm";
import { db, type DbOrTx } from "@/server/db";
import { areas } from "@/server/db/schema";
import type { Actor } from "./actor";
import { orgViewScope, scopeOf } from "./authorize";

type ActorLike = Pick<Actor, "id" | "unitId" | "perms">;

interface MediaRow {
  areaId: string | null;
  uploadedBy: string;
}

/**
 * Ai xem được ảnh minh chứng (P04 siết theo phạm vi đơn vị):
 * - ảnh không gắn khu vực (ảnh mẫu của tiêu chí): mọi người đã đăng nhập;
 * - người tải ảnh lên;
 * - người có phạm vi toàn trường (Ban Điều phối, Lãnh đạo, Quản trị);
 * - người có quyền xem theo đơn vị, khi khu vực thuộc đơn vị của mình.
 * Kiểm tra viên được xem ảnh khu vực mình được phân công từ P05.
 */
export async function canViewMedia(actor: ActorLike | null, m: MediaRow, conn: DbOrTx = db): Promise<boolean> {
  if (!actor) return false;
  if (!m.areaId || m.uploadedBy === actor.id) return true;
  const global =
    orgViewScope(actor) === "global" ||
    scopeOf(actor, "self_assessment.review") === "global" ||
    scopeOf(actor, "dashboard.school") === "global";
  if (global) return true;
  if (!actor.unitId) return false;
  const unitScoped =
    orgViewScope(actor) === "unit" ||
    (["self_assessment.edit", "self_assessment.submit", "self_assessment.confirm", "dashboard.unit"] as const).some(
      (p) => scopeOf(actor, p) === "unit",
    );
  if (!unitScoped) return false;
  const area = await conn.query.areas.findFirst({ where: eq(areas.id, m.areaId), columns: { unitId: true } });
  return area?.unitId === actor.unitId;
}
