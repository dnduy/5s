// BR-17: chọn phiếu tính điểm chính thức của một khu vực trong kỳ. Thuần, không import db.
export type OfficialSource = "inspection_then_self" | "self_only";

export interface OfficialCandidate {
  id: string;
  kind: "self" | "inspection";
  inspectionType: "periodic" | "surprise" | "cross" | null;
  status: string;
  /** Thời điểm công bố (phiếu kiểm tra) hoặc duyệt (tự đánh giá), ISO. */
  at: string | null;
  score: number | null;
}

const PUBLISHED = new Set(["published", "has_feedback"]);

/**
 * 1. Có phiếu kiểm tra định kỳ hoặc chéo đã công bố thì lấy phiếu công bố mới nhất;
 * 2. Không có thì lấy tự đánh giá đã duyệt;
 * 3. Kiểm tra đột xuất không thay điểm chính thức.
 * Với `self_only` chỉ xét bước 2. Phiếu không có điểm (toàn N/A) không được chọn.
 */
export function pickOfficial<T extends OfficialCandidate>(candidates: readonly T[], source: OfficialSource): T | null {
  const scored = candidates.filter((c) => c.score !== null);
  if (source === "inspection_then_self") {
    const insp = scored
      .filter((c) => c.kind === "inspection" && c.inspectionType !== "surprise" && PUBLISHED.has(c.status))
      .sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""));
    if (insp[0]) return insp[0];
  }
  return scored.find((c) => c.kind === "self" && c.status === "approved") ?? null;
}
