import { describe, expect, it } from "vitest";
import { groupDropTwoInARow, linearFit, RuleBasedForecaster, sampleSd, scoreDropReason } from "@/server/domain/forecast/rule-based-forecaster";

const P = { k: 1.5, minCi: 4, window: 3 };
const T = { excellent: 90, good: 75, pass: 60 };
const f = new RuleBasedForecaster();

describe("RuleBasedForecaster (docs/07 mục 2)", () => {
  it("ví dụ chuẩn 82, 78, 74 → 70,0, xếp loại Đạt, CI tối thiểu ±4", () => {
    const r = f.forecast([82, 78, 74], P, T)!;
    expect(r.predicted).toBe(70);
    expect(r.classification).toBe("pass");
    expect(r.ciLow).toBe(66);
    expect(r.ciHigh).toBe(74);
    expect(r.inputs.slope).toBe(-4);
    expect(r.inputs.method).toBe("rule_v1");
  });

  it("n = 2: y_n + (y_n − y_{n−1}), CI theo độ lệch chuẩn toàn chuỗi", () => {
    const r = f.forecast([70, 80], P, T)!;
    expect(r.predicted).toBe(90);
    expect(r.classification).toBe("excellent");
    // sd mẫu của [70, 80] = 7.07; 1.5 × 7.07 = 10.61
    expect(r.ciLow).toBeCloseTo(79.39, 2);
    expect(r.ciHigh).toBe(100);
  });

  it("chưa đủ dữ liệu khi dưới 2 kỳ", () => {
    expect(f.forecast([], P, T)).toBeNull();
    expect(f.forecast([80], P, T)).toBeNull();
  });

  it("chuỗi phẳng: dự báo giữ nguyên, CI đúng bằng min_ci", () => {
    const r = f.forecast([76, 76, 76, 76], P, T)!;
    expect(r.predicted).toBe(76);
    expect(r.ciHigh - r.ciLow).toBe(8);
    expect(r.classification).toBe("good");
  });

  it("chỉ dùng tối đa `window` kỳ gần nhất cho xu hướng", () => {
    const r = f.forecast([40, 50, 80, 80, 80], P, T)!;
    expect(r.predicted).toBe(80);
    expect(r.inputs.used).toEqual([80, 80, 80]);
  });

  it("kẹp dự báo và khoảng tin cậy trong [0, 100]", () => {
    const up = f.forecast([90, 96, 99], P, T)!;
    expect(up.predicted).toBeLessThanOrEqual(100);
    expect(up.ciHigh).toBe(100);
    const down = f.forecast([20, 8], P, T)!;
    expect(down.predicted).toBe(0);
    expect(down.ciLow).toBe(0);
  });

  it("CI không bao giờ hẹp hơn min_ci và rộng ra theo k × độ lệch phần dư", () => {
    const noisy = f.forecast([60, 85, 70], P, T)!;
    expect(noisy.ciHigh - noisy.predicted).toBeGreaterThan(4);
    const wide = f.forecast([82, 78, 74], { ...P, minCi: 10 }, T)!;
    expect(wide.ciLow).toBe(60);
    expect(wide.ciHigh).toBe(80);
  });

  it("hàm phụ trợ", () => {
    expect(linearFit([82, 78, 74])).toEqual({ slope: -4, intercept: 82 });
    expect(sampleSd([5])).toBe(0);
  });
});

describe("Cảnh báo tụt điểm (BR-29.4)", () => {
  it("tụt 2 kỳ liên tiếp", () => {
    expect(scoreDropReason([85, 82, 80])).toBe("two_in_a_row");
    expect(scoreDropReason([80, 82, 80])).toBeNull();
  });
  it("tụt quá 10 điểm trong 1 kỳ, kể cả khi mới có 2 kỳ", () => {
    expect(scoreDropReason([90, 79])).toBe("big_drop");
    expect(scoreDropReason([90, 80])).toBeNull();
  });
  it("bỏ qua kỳ không có điểm", () => {
    expect(scoreDropReason([85, null, 82, 80])).toBe("two_in_a_row");
  });
  it("nhóm S tụt 2 kỳ liên tiếp", () => {
    expect(groupDropTwoInARow([90, 85, 80])).toBe(true);
    expect(groupDropTwoInARow([90, 90, 80])).toBe(false);
  });
});
