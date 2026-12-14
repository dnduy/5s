// Giao diện bộ dự báo (docs/07 mục 1). Giai đoạn 1 dùng RuleBasedForecaster; giai đoạn 2 (học máy nhẹ,
// chỉ bật khi khu vực có ≥ ml_min_periods kỳ) sẽ cài một Forecaster khác cùng giao diện. Chưa cài học máy.
import type { Classification } from "@/lib/labels";
import type { ClassificationThresholds } from "@/server/domain/scoring/classification";

export interface ForecastParams {
  /** Hệ số nhân độ lệch chuẩn cho khoảng tin cậy (mặc định 1.5). */
  k: number;
  /** Nửa độ rộng tối thiểu của khoảng tin cậy, đơn vị điểm (mặc định 4). */
  minCi: number;
  /** Số kỳ gần nhất dùng cho hồi quy (mặc định 3). */
  window: number;
}

export interface ForecastResult {
  predicted: number;
  ciLow: number;
  ciHigh: number;
  classification: Classification;
  /** Dữ liệu đầu vào và tham số, lưu vào inputs_json để truy vết. */
  inputs: {
    series: number[];
    used: number[];
    slope: number;
    sd: number;
    halfWidth: number;
    params: ForecastParams;
    method: string;
  };
}

export interface Forecaster {
  readonly method: string;
  /** Trả null khi chưa đủ dữ liệu (dưới 2 kỳ). */
  forecast(series: readonly number[], params: ForecastParams, thresholds: ClassificationThresholds): ForecastResult | null;
}
