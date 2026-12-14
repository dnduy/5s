import { and, asc, eq } from "drizzle-orm";
import sharp from "sharp";
import { todayVN } from "@/lib/dates";
import type { DbOrTx } from "@/server/db";
import { areas, assessmentItems, assessments, criteria, cycles, inspectionRounds, units, user } from "@/server/db/schema";
import { loadActor } from "@/server/authz/actor";
import {
  addInspectionPhoto,
  createInspectionRound,
  publishInspection,
  saveInspectionConclusion,
  saveInspectionItem,
  submitInspectionFeedback,
} from "@/server/services/inspections";
import { DEMO_PREFIX } from "./demo-criteria";
import { DEMO_CYCLE_CODE } from "./demo-cycle";

async function placeholderPhoto(label: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="100%" height="100%" fill="#5b6b8a"/><text x="50%" y="46%" font-size="44" text-anchor="middle" fill="#fff" font-family="sans-serif">ẢNH MẪU KIỂM TRA</text><text x="50%" y="60%" font-size="36" text-anchor="middle" fill="#fff" font-family="sans-serif">${label}</text></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 70 }).toBuffer();
}

// Kiểm tra viên chấm chặt hơn đơn vị ở vài tiêu chí để có chênh lệch lớn (BR-14).
const PATTERN = [3, 2, 3, 2, 2, 3, 3, 2, 1, 3, 4, 3] as const;

/**
 * DỮ LIỆU MẪU P05: một đợt kiểm tra định kỳ Khoa Nhiệt do kiểm tra viên mẫu (Khoa Điện) chấm.
 * Văn phòng đã công bố, có chênh lệch và ý kiến của Đầu mối 5S; hai khu vực còn lại chưa chấm.
 */
export async function seedDemoInspections(
  conn: DbOrTx,
  ids: { coordinator?: string; auditor?: string; unit_focal?: string },
): Promise<boolean> {
  if (!ids.coordinator || !ids.auditor || !ids.unit_focal) return false;
  const cycle = await conn.query.cycles.findFirst({ where: eq(cycles.code, DEMO_CYCLE_CODE) });
  const nhiet = await conn.query.units.findFirst({ where: eq(units.code, "K-NHIET") });
  if (!cycle || !nhiet) return false;
  // BR-24: kiểm tra viên mẫu coi như đã hoàn thành khóa Kiểm tra viên nội bộ.
  await conn.update(user).set({ auditorCertifiedAt: new Date() }).where(eq(user.id, ids.auditor));
  const [coord, auditor, focal] = await Promise.all([
    loadActor(conn, ids.coordinator),
    loadActor(conn, ids.auditor),
    loadActor(conn, ids.unit_focal),
  ]);
  if (!coord || !auditor || !focal) return false;

  const r = await createInspectionRound(conn, coord, {
    cycleId: cycle.id,
    type: "periodic",
    name: `${DEMO_PREFIX} Kiểm tra định kỳ Khoa Nhiệt`,
    plannedOn: todayVN(),
    assignments: [{ unitId: nhiet.id, assessorId: auditor.id }],
  });
  await conn.update(inspectionRounds).set({ isDemo: true }).where(eq(inspectionRounds.id, r.id));
  await conn.update(assessments).set({ isDemo: true }).where(eq(assessments.inspectionRoundId, r.id));

  const vp = await conn.query.areas.findFirst({ where: eq(areas.code, "K-NHIET-VP") });
  if (!vp) return true;
  const insp = await conn.query.assessments.findFirst({
    where: and(eq(assessments.inspectionRoundId, r.id), eq(assessments.areaId, vp.id)),
  });
  if (!insp) return true;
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
      note: score <= 2 ? `${DEMO_PREFIX} Kiểm tra viên ghi nhận tại chỗ.` : null,
      rootCause: score === 1 ? `${DEMO_PREFIX} Chưa có người kiểm tra cuối ngày.` : null,
      proposedAction: score === 1 ? `${DEMO_PREFIX} Phân công kiểm tra cuối ngày, chụp ảnh sau khắc phục.` : null,
    });
    if (score <= 2) await addInspectionPhoto(conn, auditor, it.id, await placeholderPhoto(it.code));
  }
  await saveInspectionConclusion(conn, auditor, insp.id, {
    strengths: `${DEMO_PREFIX} Hồ sơ sắp xếp theo nhãn, lối đi thông thoáng.`,
    improvements: `${DEMO_PREFIX} Dây điện dưới bàn chưa gom gọn, tủ tài liệu chưa có danh mục.`,
  });
  await publishInspection(conn, auditor, insp.id);
  await submitInspectionFeedback(conn, focal, insp.id, {
    content: `${DEMO_PREFIX} Đơn vị đề nghị xem lại tiêu chí tủ tài liệu: danh mục đã dán ở mặt trong cửa tủ.`,
  });
  return true;
}
