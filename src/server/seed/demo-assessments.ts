import { asc, eq } from "drizzle-orm";
import sharp from "sharp";
import type { DbOrTx } from "@/server/db";
import { areas, assessmentItems, assessments, criteria, cycles, units } from "@/server/db/schema";
import { loadActor } from "@/server/authz/actor";
import {
  addItemPhoto,
  confirmSelfAssessment,
  createSelfAssessment,
  reviewSelfAssessment,
  saveAssessmentItem,
  saveConclusion,
  submitSelfAssessment,
} from "@/server/services/self-assessments";
import { DEMO_PREFIX } from "./demo-criteria";
import { DEMO_CYCLE_CODE } from "./demo-cycle";

/** Ảnh minh chứng giả: ô màu có chữ, đủ để thấy luồng ảnh hoạt động. */
async function placeholderPhoto(label: string, bg: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="100%" height="100%" fill="${bg}"/><text x="50%" y="46%" font-size="44" text-anchor="middle" fill="#fff" font-family="sans-serif">ẢNH MẪU</text><text x="50%" y="60%" font-size="36" text-anchor="middle" fill="#fff" font-family="sans-serif">${label}</text></svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 70 }).toBuffer();
}

// Mẫu điểm lặp lại; điểm thấp đi kèm ảnh, nguyên nhân và đề xuất (BR-11, BR-12).
const PATTERN = [3, 4, 3, 2, 4, 3, 3, 4, 1, 3, 4, 3] as const;

/**
 * DỮ LIỆU MẪU P04: ba phiếu tự đánh giá Khoa Nhiệt ở ba trạng thái để thử luồng:
 * Văn phòng đã duyệt, Phòng thí nghiệm chờ Ban Điều phối duyệt, Xưởng đang chấm dở.
 */
export async function seedDemoAssessments(
  conn: DbOrTx,
  ids: { coordinator?: string; unit_head?: string; unit_focal?: string },
): Promise<boolean> {
  if (!ids.coordinator || !ids.unit_head || !ids.unit_focal) return false;
  const cycle = await conn.query.cycles.findFirst({ where: eq(cycles.code, DEMO_CYCLE_CODE) });
  const nhiet = await conn.query.units.findFirst({ where: eq(units.code, "K-NHIET") });
  if (!cycle || !nhiet) return false;
  const [coord, head, focal] = await Promise.all([
    loadActor(conn, ids.coordinator),
    loadActor(conn, ids.unit_head),
    loadActor(conn, ids.unit_focal),
  ]);
  if (!coord || !head || !focal) return false;
  const nhietAreas = await conn.select().from(areas).where(eq(areas.unitId, nhiet.id)).orderBy(asc(areas.code));
  const plan: Record<string, "approved" | "pending_review" | "draft"> = {
    "K-NHIET-VP": "approved",
    "K-NHIET-HOA": "pending_review",
    "K-NHIET-XUONG": "draft",
  };

  for (const area of nhietAreas) {
    const target = plan[area.code];
    if (!target) continue;
    const id = await createSelfAssessment(conn, focal, cycle.id, area.id);
    await conn.update(assessments).set({ isDemo: true }).where(eq(assessments.id, id));
    const items = await conn
      .select({ id: assessmentItems.id, naAuto: assessmentItems.naAuto, code: criteria.code })
      .from(assessmentItems)
      .innerJoin(criteria, eq(criteria.id, assessmentItems.criterionId))
      .where(eq(assessmentItems.assessmentId, id))
      .orderBy(asc(criteria.sortOrder), asc(criteria.code));
    const scorable = items.filter((i) => !i.naAuto);
    const limit = target === "draft" ? Math.ceil(scorable.length * 0.4) : scorable.length;
    for (const [k, it] of scorable.slice(0, limit).entries()) {
      const score = PATTERN[k % PATTERN.length]!;
      await saveAssessmentItem(conn, focal, it.id, {
        score,
        note: score <= 2 ? `${DEMO_PREFIX} Ghi nhận tại khu vực.` : null,
        rootCause: score === 1 ? `${DEMO_PREFIX} Chưa phân công người kiểm tra cuối ca.` : null,
        proposedAction: score === 1 ? `${DEMO_PREFIX} Giao người phụ trách kiểm tra cuối ca, dán nhãn vị trí.` : null,
      });
      if (score <= 2) await addItemPhoto(conn, focal, it.id, await placeholderPhoto(it.code, score === 1 ? "#b9473f" : "#b7791f"));
    }
    if (target === "draft") continue;
    await saveConclusion(conn, focal, id, {
      strengths: `${DEMO_PREFIX} Khu vực gọn, nhãn vị trí rõ.`,
      improvements: `${DEMO_PREFIX} Cần duy trì kiểm tra cuối ca.`,
    });
    await confirmSelfAssessment(conn, head, id);
    await submitSelfAssessment(conn, focal, id);
    if (target === "approved") await reviewSelfAssessment(conn, coord, id, { decision: "approve" });
  }
  return true;
}

