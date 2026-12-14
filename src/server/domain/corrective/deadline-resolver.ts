import { addDaysISO } from "@/lib/dates";

export type Severity = "safety" | "housekeeping" | "procurement";

/**
 * Hạn xử lý theo mức độ (BR-19). Hàm thuần: số ngày lấy từ settings `due_days`.
 * procurement trả null: chờ Ban Điều phối duyệt hạn riêng.
 */
export function resolveDueOn(severity: Severity, detectedOn: string, dueDays: { safety: number; housekeeping: number }): string | null {
  if (severity === "procurement") return null;
  return addDaysISO(detectedOn, severity === "safety" ? dueDays.safety : dueDays.housekeeping);
}
