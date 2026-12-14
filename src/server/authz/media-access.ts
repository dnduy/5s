import type { Actor } from "./actor";

interface MediaRow {
  areaId: string | null;
  uploadedBy: string;
}

/** P00: mọi người đã đăng nhập xem được ảnh. Các giai đoạn sau siết theo phạm vi đơn vị. */
export async function canViewMedia(actor: Actor, _m: MediaRow): Promise<boolean> {
  return Boolean(actor);
}
