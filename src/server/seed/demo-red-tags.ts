import { eq } from "drizzle-orm";
import sharp from "sharp";
import { addDaysISO, todayVN } from "@/lib/dates";
import type { DbOrTx } from "@/server/db";
import { areas, redTags } from "@/server/db/schema";
import { loadActor } from "@/server/authz/actor";
import { createRedTag, decideRedTag, holdRedTag } from "@/server/services/red-tags";
import { DEMO_PREFIX } from "./demo-criteria";

async function photo(label: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="100%" height="100%" fill="#a33a3a"/><text x="50%" y="46%" font-size="44" text-anchor="middle" fill="#fff" font-family="sans-serif">ẢNH MẪU</text><text x="50%" y="60%" font-size="30" text-anchor="middle" fill="#fff" font-family="sans-serif">${label}</text></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 70 }).toBuffer();
}

const TAGS = [
  { area: "K-NHIET-XUONG", item: "Máy mài cầm tay hỏng công tắc", reason: "Hỏng, chờ sửa", daysAgo: 26, step: "hold" },
  { area: "K-NHIET-XUONG", item: "Thùng phôi thép thừa", reason: "Thừa so với nhu cầu", daysAgo: 12, step: "none" },
  { area: "K-NHIET-HOA", item: "Lọ hóa chất không nhãn", reason: "Không rõ chủ sở hữu", daysAgo: 9, step: "dispose" },
  { area: "K-NHIET-VP", item: "Máy in cũ", reason: "Không dùng đến", daysAgo: 3, step: "none" },
] as const;

/**
 * DỮ LIỆU MẪU P07: vài thẻ đỏ ở Khoa Nhiệt, ngày dán lùi về trước, một thẻ chờ quyết định và một thẻ đã xử lý.
 * Hạn xem xét (D2) vẫn để trống nên không sinh cảnh báo tồn đọng.
 */
export async function seedDemoRedTags(conn: DbOrTx, ids: { unit_focal?: string; unit_head?: string }): Promise<boolean> {
  if (!ids.unit_focal || !ids.unit_head) return false;
  const [focal, head] = await Promise.all([loadActor(conn, ids.unit_focal), loadActor(conn, ids.unit_head)]);
  if (!focal || !head) return false;
  const today = todayVN();
  for (const t of TAGS) {
    const area = await conn.query.areas.findFirst({ where: eq(areas.code, t.area) });
    if (!area) continue;
    const taggedOn = addDaysISO(today, -t.daysAgo);
    const row = await createRedTag(
      conn,
      focal,
      { areaId: area.id, itemName: `${DEMO_PREFIX} ${t.item}`, reason: t.reason },
      await photo(t.item.slice(0, 22)),
      taggedOn,
    );
    await conn.update(redTags).set({ isDemo: true }).where(eq(redTags.id, row.id));
    if (t.step === "hold") await holdRedTag(conn, focal, row.id);
    if (t.step === "dispose")
      await decideRedTag(conn, head, row.id, { decision: "dispose", processedOn: addDaysISO(taggedOn, 2), note: `${DEMO_PREFIX} Bàn giao tổ vật tư xử lý.` }, today);
  }
  return true;
}
