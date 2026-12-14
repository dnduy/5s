import { formatInTimeZone, toZonedTime } from "date-fns-tz";

export const APP_TZ = process.env.APP_TZ || "Asia/Ho_Chi_Minh";

/** Định dạng ngày giờ theo giờ Việt Nam. */
export function fmtVN(d: Date | string | null | undefined, pattern = "dd/MM/yyyy"): string {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d.length === 10 ? `${d}T00:00:00+07:00` : d) : d;
  return formatInTimeZone(date, APP_TZ, pattern);
}

/** Ngày hôm nay (YYYY-MM-DD) theo giờ Việt Nam. */
export function todayVN(now: Date = new Date()): string {
  return formatInTimeZone(now, APP_TZ, "yyyy-MM-dd");
}

export function zoned(d: Date): Date {
  return toZonedTime(d, APP_TZ);
}

/** Cộng số ngày lịch vào chuỗi ngày YYYY-MM-DD (D5: ngày lịch). */
export function addDaysISO(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

/** Số ngày từ a tới b (b - a), cả hai dạng YYYY-MM-DD. */
export function diffDaysISO(a: string, b: string): number {
  const pa = Date.parse(`${a}T00:00:00Z`);
  const pb = Date.parse(`${b}T00:00:00Z`);
  return Math.round((pb - pa) / 86_400_000);
}

/** Hiển thị số theo kiểu Việt Nam (dấu phẩy thập phân). */
export function fmtNum(n: number | null | undefined, digits = 1): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "–";
  return n.toLocaleString("vi-VN", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
