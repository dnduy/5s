// Giai đoạn 1 - dự báo theo quy tắc (docs/07 mục 2). TypeScript thuần, không truy cập DB.
import { classify, type ClassificationThresholds } from "@/server/domain/scoring/classification";
import { round2 } from "@/server/domain/scoring/score-calculator";
import type { ForecastParams, ForecastResult, Forecaster } from "./forecaster";

const clamp = (x: number) => Math.min(100, Math.max(0, x));

/** Độ lệch chuẩn mẫu (chia n − 1); 0 khi có dưới 2 giá trị. */
export function sampleSd(xs: readonly number[]): number {
  if (xs.length < 2) return 0;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
}

/** Hồi quy tuyến tính bình phương tối thiểu theo chỉ số 0..n−1. */
export function linearFit(ys: readonly number[]): { slope: number; intercept: number } {
  const n = ys.length;
  const mx = (n - 1) / 2;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  ys.forEach((y, i) => {
    sxy += (i - mx) * (y - my);
    sxx += (i - mx) ** 2;
  });
  const slope = sxx === 0 ? 0 : sxy / sxx;
  return { slope, intercept: my - slope * mx };
}

export class RuleBasedForecaster implements Forecaster {
  readonly method = "rule_v1";

  forecast(series: readonly number[], params: ForecastParams, thresholds: ClassificationThresholds): ForecastResult | null {
    const ys = series.filter((y) => Number.isFinite(y));
    const n = ys.length;
    if (n < 2) return null;
    const window = Math.max(2, Math.floor(params.window));
    const used = ys.slice(-window);

    let raw: number;
    let slope: number;
    let sd: number;
    if (used.length === 2) {
      // n = 2 (hoặc cửa sổ 2): y_n + (y_n − y_{n−1}); độ lệch chuẩn của toàn chuỗi.
      slope = used[1]! - used[0]!;
      raw = used[1]! + slope;
      sd = sampleSd(ys);
    } else {
      const fit = linearFit(used);
      slope = fit.slope;
      raw = fit.intercept + fit.slope * used.length;
      // n ≥ 3: độ lệch chuẩn phần dư của hồi quy (bậc tự do m − 2).
      const ssr = used.reduce((a, y, i) => a + (y - (fit.intercept + fit.slope * i)) ** 2, 0);
      sd = Math.sqrt(ssr / Math.max(1, used.length - 2));
    }

    const predicted = round2(clamp(raw));
    const halfWidth = Math.max(params.minCi, params.k * sd);
    return {
      predicted,
      ciLow: round2(clamp(predicted - halfWidth)),
      ciHigh: round2(clamp(predicted + halfWidth)),
      classification: classify(predicted, thresholds),
      inputs: { series: [...ys], used: [...used], slope: round2(slope), sd: round2(sd), halfWidth: round2(halfWidth), params, method: this.method },
    };
  }
}

/** Bộ dự báo đang dùng. Giai đoạn 2 chọn theo số kỳ dữ liệu; hiện luôn là quy tắc. */
export function forecasterFor(_periods: number): Forecaster {
  return new RuleBasedForecaster();
}

/**
 * BR-29.4: điểm tụt 2 kỳ liên tiếp (y_{n−2} > y_{n−1} > y_n) hoặc tụt quá `bigDrop` điểm trong 1 kỳ.
 * Trả lý do để ghi vào thông điệp, hoặc null.
 */
export function scoreDropReason(series: readonly (number | null)[], bigDrop = 10): "two_in_a_row" | "big_drop" | null {
  const ys = series.filter((y): y is number => y !== null && Number.isFinite(y));
  const n = ys.length;
  if (n >= 2 && ys[n - 2]! - ys[n - 1]! > bigDrop) return "big_drop";
  if (n >= 3 && ys[n - 3]! > ys[n - 2]! && ys[n - 2]! > ys[n - 1]!) return "two_in_a_row";
  return null;
}

/** Nhóm S tụt 2 kỳ liên tiếp (docs/07 mục 2.3), áp dụng cả khi điểm tổng vẫn ≥ 75. */
export function groupDropTwoInARow(series: readonly (number | null)[]): boolean {
  const ys = series.filter((y): y is number => y !== null && Number.isFinite(y));
  const n = ys.length;
  return n >= 3 && ys[n - 3]! > ys[n - 2]! && ys[n - 2]! > ys[n - 1]!;
}
