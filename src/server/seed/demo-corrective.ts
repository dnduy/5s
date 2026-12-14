import { and, asc, eq, inArray } from "drizzle-orm";
import sharp from "sharp";
import { addDaysISO, todayVN } from "@/lib/dates";
import type { DbOrTx } from "@/server/db";
import { areas, assessmentItems, assessments, correctiveActions, criteria, cycles } from "@/server/db/schema";
import { loadActor } from "@/server/authz/actor";
import { addInspectionPhoto, publishInspection, saveInspectionItem } from "@/server/services/inspections";
import {
  addAfterPhoto,
  requestRework,
  submitForVerification,
  updateProgress,
  verifyAndClose,
} from "@/server/services/corrective";
import { runAlertSweep } from "@/server/jobs/alert-sweep";
import { DEMO_PREFIX } from "./demo-criteria";
import { DEMO_CYCLE_CODE } from "./demo-cycle";

async function photo(label: string, color: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="100%" height="100%" fill="${color}"/><text x="50%" y="46%" font-size="44" text-anchor="middle" fill="#fff" font-family="sans-serif">ẢNH MẪU</text><text x="50%" y="60%" font-size="36" text-anchor="middle" fill="#fff" font-family="sans-serif">${label}</text></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 70 }).toBuffer();
}

// Xưởng Nhiệt bị chấm thấp ở nhiều tiêu chí để có đủ các trạng thái việc khắc phục.
const PATTERN = [1, 3, 2, 1, 4, 3, 1, 2, 3, 1, 3, 4, 1, 3] as const;

/**
 * DỮ LIỆU MẪU P06: kiểm tra viên mẫu chấm xưởng Khoa Nhiệt, công bố để hệ thống sinh việc khắc phục,
 * rồi đẩy các việc qua đủ trạng thái (đang làm, chờ xác nhận, làm lại, đã đóng, quá hạn) và chạy quét cảnh báo.
 * Hạn được lùi về trước để có việc quá hạn; mọi nội dung mang nhãn [DỮ LIỆU MẪU].
 */
export async function seedDemoCorrective(
  conn: DbOrTx,
  ids: { coordinator?: string; auditor?: string; unit_focal?: string },
): Promise<boolean> {
  if (!ids.coordinator || !ids.auditor || !ids.unit_focal) return false;
  const cycle = await conn.query.cycles.findFirst({ where: eq(cycles.code, DEMO_CYCLE_CODE) });
  const xuong = await conn.query.areas.findFirst({ where: eq(areas.code, "K-NHIET-XUONG") });
  if (!cycle || !xuong) return false;
  const [coord, auditor, focal] = await Promise.all([loadActor(conn, ids.coordinator), loadActor(conn, ids.auditor), loadActor(conn, ids.unit_focal)]);
  if (!coord || !auditor || !focal) return false;
  const insp = await conn.query.assessments.findFirst({
    where: and(eq(assessments.kind, "inspection"), eq(assessments.cycleId, cycle.id), eq(assessments.areaId, xuong.id)),
  });
  if (!insp) return false;
  const items = await conn
    .select({ id: assessmentItems.id, naAuto: assessmentItems.naAuto, code: criteria.code })
    .from(assessmentItems)
    .innerJoin(criteria, eq(criteria.id, assessmentItems.criterionId))
    .where(eq(assessmentItems.assessmentId, insp.id))
    .orderBy(asc(criteria.sortOrder), asc(criteria.code));
  for (const [k, it] of items.filter((i) => !i.naAuto).entries()) {
    const score = PATTERN[k % PATTERN.length]!;
    await saveInspectionItem(conn, auditor, it.id, {
      score,
      note: score <= 2 ? `${DEMO_PREFIX} Ghi nhận tại xưởng.` : null,
      rootCause: score === 1 ? `${DEMO_PREFIX} Chưa phân công người kiểm tra cuối ca.` : null,
      proposedAction: score === 1 ? `${DEMO_PREFIX} Giao tổ trưởng kiểm tra cuối ca, chụp ảnh sau khắc phục.` : null,
    });
    if (score <= 2) await addInspectionPhoto(conn, auditor, it.id, await photo(it.code, score === 1 ? "#b9473f" : "#b7791f"));
  }
  await publishInspection(conn, auditor, insp.id);

  const today = todayVN();
  const list = await conn
    .select()
    .from(correctiveActions)
    .where(and(eq(correctiveActions.cycleId, cycle.id), inArray(correctiveActions.areaId, [xuong.id])))
    .orderBy(asc(correctiveActions.code));
  if (list.length === 0) return true;
  await conn
    .update(correctiveActions)
    .set({ isDemo: true, createdAt: new Date(Date.now() - 12 * 86_400_000) })
    .where(inArray(correctiveActions.id, list.map((c) => c.id)));
  const dated = list.filter((c) => c.dueOn);
  const [a, b, c, d, e, f] = dated;
  // a: quá hạn 8 ngày (leo thang, vào báo cáo tuần); b: quá hạn 2 ngày (cảnh báo); c: còn 2 ngày (nhắc).
  if (a) await conn.update(correctiveActions).set({ dueOn: addDaysISO(today, -8) }).where(eq(correctiveActions.id, a.id));
  if (b) await conn.update(correctiveActions).set({ dueOn: addDaysISO(today, -2) }).where(eq(correctiveActions.id, b.id));
  if (c) await conn.update(correctiveActions).set({ dueOn: addDaysISO(today, 2) }).where(eq(correctiveActions.id, c.id));
  if (b) await updateProgress(conn, focal, b.id, { content: `${DEMO_PREFIX} Đã đặt mua giá treo dụng cụ, chờ giao hàng.` });
  // d: chờ xác nhận; e: bị yêu cầu làm lại; f: đã đóng.
  for (const x of [d, e, f].filter(Boolean)) {
    await addAfterPhoto(conn, focal, x!.id, await photo(`${x!.code.slice(-6)} SAU`, "#2f7d5b"));
    await submitForVerification(conn, focal, x!.id, { content: `${DEMO_PREFIX} Đã sắp xếp lại, gửi ảnh sau.`, reportedCompletedOn: today });
  }
  if (e) await requestRework(conn, coord, e.id, { content: `${DEMO_PREFIX} Nhãn vị trí còn thiếu ở 2 kệ.`, newDueOn: addDaysISO(today, 4) });
  if (f) await verifyAndClose(conn, coord, f.id, { actualCompletedOn: today, content: `${DEMO_PREFIX} Phúc tra tại chỗ: đạt.` });
  await runAlertSweep(today, { conn });
  return true;
}
