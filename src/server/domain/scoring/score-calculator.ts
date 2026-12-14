// Engine tính điểm duy nhất của hệ thống (BR-03). Thuần TypeScript: không import db/next,
// dùng chung cho server (lưu điểm) và client component (điểm dự kiến, BR-06).
import { FIVE_S, type FiveS } from "@/lib/labels";

export type ItemValue = 1 | 2 | 3 | 4;

export interface ItemScore {
  /** 1..4; null khi N/A hoặc chưa chấm. Không có giá trị 0 (BR-01). */
  score: ItemValue | null;
  isNotApplicable: boolean;
  weight: number;
  maxScore: number;
  group: FiveS;
}

/** Làm tròn 2 chữ số ở bước cuối, khử sai số dấu phẩy động (ví dụ 1.005). */
export function round2(x: number): number {
  return Math.round((x + Number.EPSILON) * 100) / 100;
}

/**
 * BR-03: Σ(score×weight) / Σ(max×weight) × 100 trên tập tiêu chí đã chấm và không N/A.
 * Tập rỗng thì trả null. N/A bị loại khỏi cả tử số và mẫu số (BR-02).
 */
export function calculateScore(items: readonly ItemScore[]): number | null {
  let num = 0;
  let den = 0;
  for (const it of items) {
    if (it.isNotApplicable || it.score === null) continue;
    if (!(it.weight > 0) || !(it.maxScore > 0)) continue;
    num += it.score * it.weight;
    den += it.maxScore * it.weight;
  }
  if (den === 0) return null;
  return round2((num / den) * 100);
}

/** Điểm từng nhóm S1..S5, cùng công thức BR-03 trong phạm vi nhóm. */
export function calculateByGroup(items: readonly ItemScore[]): Record<FiveS, number | null> {
  const out = {} as Record<FiveS, number | null>;
  for (const g of FIVE_S) out[g] = calculateScore(items.filter((i) => i.group === g));
  return out;
}

/** Số tiêu chí đã có kết quả (chấm điểm hoặc N/A) trên tổng. */
export function progressOf(items: readonly Pick<ItemScore, "score" | "isNotApplicable">[]): { done: number; total: number } {
  return { done: items.filter((i) => i.isNotApplicable || i.score !== null).length, total: items.length };
}
