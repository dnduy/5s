import { asc, eq, inArray, sql } from "drizzle-orm";
import type { FiveS } from "@/lib/labels";
import type { DbOrTx } from "@/server/db";
import { assessmentItemMedia, assessmentItems, criteria } from "@/server/db/schema";
import { calculateScore, type ItemScore, type ItemValue } from "@/server/domain/scoring/score-calculator";

// Phần dùng chung giữa phiếu tự đánh giá (P04) và phiếu kiểm tra (P05): đọc dòng chấm, ảnh, tính điểm.

export async function photosOf(conn: DbOrTx, itemIds: string[]) {
  if (itemIds.length === 0) return [];
  return conn
    .select({ itemId: assessmentItemMedia.assessmentItemId, mediaId: assessmentItemMedia.mediaId })
    .from(assessmentItemMedia)
    .where(inArray(assessmentItemMedia.assessmentItemId, itemIds))
    .orderBy(asc(assessmentItemMedia.createdAt));
}

export async function itemRows(conn: DbOrTx, assessmentId: string) {
  return conn
    .select({
      id: assessmentItems.id,
      criterionId: criteria.id,
      code: criteria.code,
      group: criteria.group,
      content: criteria.content,
      evidenceNote: criteria.evidenceNote,
      weight: criteria.weight,
      maxScore: criteria.maxScore,
      defaultSeverity: criteria.defaultSeverity,
      /** Mức độ hiệu lực: người chấm đổi (BR-19) hoặc theo tiêu chí. */
      severity: sql<"safety" | "housekeeping" | "procurement">`coalesce(${assessmentItems.severity}, ${criteria.defaultSeverity})`,
      comparesPrevious: criteria.comparesPrevious,
      samplePassId: criteria.samplePassMediaId,
      sampleFailId: criteria.sampleFailMediaId,
      score: assessmentItems.score,
      isNotApplicable: assessmentItems.isNotApplicable,
      naAuto: assessmentItems.naAuto,
      note: assessmentItems.note,
      rootCause: assessmentItems.rootCause,
      proposedAction: assessmentItems.proposedAction,
    })
    .from(assessmentItems)
    .innerJoin(criteria, eq(criteria.id, assessmentItems.criterionId))
    .where(eq(assessmentItems.assessmentId, assessmentId))
    .orderBy(asc(criteria.group), asc(criteria.sortOrder), asc(criteria.code));
}

/** Dòng chấm + số ảnh, dùng cho tính điểm và chặn nộp. */
export async function scoringRows(conn: DbOrTx, assessmentId: string) {
  const rows = await itemRows(conn, assessmentId);
  const photos = await photosOf(
    conn,
    rows.map((r) => r.id),
  );
  return rows.map((r) => ({ ...r, photoIds: photos.filter((p) => p.itemId === r.id).map((p) => p.mediaId) }));
}

export function toItemScore(r: { score: number | null; isNotApplicable: boolean; weight: number; maxScore: number; group: FiveS }): ItemScore {
  return {
    score: (r.score as ItemValue | null) ?? null,
    isNotApplicable: r.isNotApplicable,
    weight: r.weight,
    maxScore: r.maxScore,
    group: r.group,
  };
}

export async function projectedScore(conn: DbOrTx, assessmentId: string): Promise<number | null> {
  const rows = await itemRows(conn, assessmentId);
  return calculateScore(rows.map(toItemScore));
}
