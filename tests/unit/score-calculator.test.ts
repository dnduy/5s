import { describe, expect, it } from "vitest";
import { calculateByGroup, calculateScore, progressOf, round2, type ItemScore } from "@/server/domain/scoring/score-calculator";
import { classify } from "@/server/domain/scoring/classification";
import type { FiveS } from "@/lib/labels";

const it4 = (score: ItemScore["score"], weight = 1, group: FiveS = "S1", na = false): ItemScore => ({
  score: na ? null : score,
  isNotApplicable: na,
  weight,
  maxScore: 4,
  group,
});
const T = { excellent: 90, good: 75, pass: 60 };

describe("Engine tính điểm", () => {
  it("BR-03 phiếu toàn điểm 4 ra 100", () => {
    expect(calculateScore([it4(4), it4(4, 2), it4(4, 1.5)])).toBe(100);
  });

  it("BR-02 BR-03 loại tiêu chí N/A khỏi cả tử số và mẫu số: (4, 2, N/A) ra 75,00", () => {
    expect(calculateScore([it4(4), it4(2), it4(null, 1, "S1", true)])).toBe(75);
  });

  it("BR-03 trọng số khác nhau ra đúng giá trị tính tay (bộ 1)", () => {
    // (4×2 + 3×1 + 1×1) / (4×4) × 100 = 12/16 = 75
    expect(calculateScore([it4(4, 2), it4(3), it4(1)])).toBe(75);
  });

  it("BR-03 trọng số khác nhau ra đúng giá trị tính tay (bộ 2)", () => {
    // (3×1.5 + 2×0.5 + 4×1) / (4×3) × 100 = 9.5/12 = 79.1666 → 79.17
    expect(calculateScore([it4(3, 1.5), it4(2, 0.5), it4(4, 1)])).toBe(79.17);
  });

  it("BR-03 trọng số khác nhau ra đúng giá trị tính tay (bộ 3, có N/A)", () => {
    // (1×3 + 2×1) / (4×4) × 100 = 31.25 ; N/A trọng số 5 không tính
    expect(calculateScore([it4(1, 3), it4(2, 1), it4(null, 5, "S2", true)])).toBe(31.25);
  });

  it("BR-03 tiêu chí chưa chấm không được tính như 0", () => {
    expect(calculateScore([it4(4), it4(null)])).toBe(100);
  });

  it("BR-03 toàn N/A hoặc rỗng thì điểm là null", () => {
    expect(calculateScore([])).toBeNull();
    expect(calculateScore([it4(null, 1, "S1", true), it4(null, 2, "S2", true)])).toBeNull();
  });

  it("BR-03 làm tròn 2 chữ số, không lỗi dấu phẩy động", () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(74.995)).toBe(75);
    // 2/3 × 100
    expect(calculateScore([it4(2), it4(3), it4(3)])).toBe(66.67);
    // 0.1 + 0.2 trọng số
    expect(calculateScore([it4(3, 0.1), it4(3, 0.2)])).toBe(75);
  });

  it("BR-03 điểm theo nhóm S1..S5", () => {
    const g = calculateByGroup([it4(4, 1, "S1"), it4(2, 1, "S1"), it4(3, 1, "S3"), it4(null, 1, "S5", true)]);
    expect(g).toEqual({ S1: 75, S2: null, S3: 75, S4: null, S5: null });
  });

  it("BR-03 tiến độ chấm tính cả N/A", () => {
    expect(progressOf([it4(4), it4(null, 1, "S1", true), it4(null)])).toEqual({ done: 2, total: 3 });
  });

  it("BR-04 xếp loại đúng ở các biên", () => {
    expect(classify(89.99, T)).toBe("good");
    expect(classify(90, T)).toBe("excellent");
    expect(classify(74.99, T)).toBe("pass");
    expect(classify(75, T)).toBe("good");
    expect(classify(59.99, T)).toBe("needs_improvement");
    expect(classify(60, T)).toBe("pass");
    expect(classify(100, T)).toBe("excellent");
  });

  it("BR-04 ngưỡng đọc từ tham số, đổi ngưỡng thì đổi xếp loại", () => {
    expect(classify(85, { excellent: 85, good: 70, pass: 50 })).toBe("excellent");
  });
});
