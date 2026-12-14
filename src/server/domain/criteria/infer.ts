import type { FiveS, Severity } from "@/lib/labels";

/** Bỏ dấu tiếng Việt, hạ chữ thường, gom khoảng trắng: dùng để so khớp tên sheet, tên cột, từ khóa. */
export function normalizeText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Mã tiêu chí hợp lệ: S + nhóm 1..5 + số thứ tự (S11, S53, S120). */
export const CRITERION_CODE_RE = /^S[1-5]\d{1,2}$/;

export function normalizeCode(raw: string): string {
  return raw.replace(/\s+/g, "").toUpperCase();
}

/** Suy ra nhóm 5S từ ký tự thứ 2 của mã (S11 → S1). Trả null nếu mã không hợp lệ. */
export function inferGroup(code: string): FiveS | null {
  const c = normalizeCode(code);
  if (!CRITERION_CODE_RE.test(c)) return null;
  return `S${c[1]}` as FiveS;
}

/** BR-05: tiêu chí so với kỳ trước (mã S53 hoặc nội dung có cụm "so với kỳ trước"). */
export function inferComparesPrevious(
  code: string,
  content: string,
  opts: { codes: readonly string[]; phrases: readonly string[] },
): boolean {
  if (opts.codes.includes(normalizeCode(code))) return true;
  const n = normalizeText(content);
  return opts.phrases.some((p) => n.includes(normalizeText(p)));
}

/** D4: severity mặc định theo từ khóa; khớp từ khóa an toàn thì `safety`, ngược lại `housekeeping`. */
export function inferSeverity(text: string, keywords: readonly string[]): { severity: Severity; matched: string[] } {
  const n = normalizeText(text);
  const matched = keywords.filter((k) => n.includes(normalizeText(k)));
  return { severity: matched.length ? "safety" : "housekeeping", matched };
}

/**
 * BR-02: chuẩn hóa điểm cũ khi import dữ liệu lịch sử. Ô trống hoặc 0 → N/A; 1..4 → điểm; còn lại → lỗi.
 */
export function normalizeLegacyScore(v: unknown): { na: true } | { na: false; score: 1 | 2 | 3 | 4 } | { error: string } {
  if (v === null || v === undefined || (typeof v === "string" && v.trim() === "")) return { na: true };
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  if (n === 0) return { na: true };
  if (n === 1 || n === 2 || n === 3 || n === 4) return { na: false, score: n };
  return { error: `Điểm không hợp lệ: ${String(v)} (chỉ nhận 1 đến 4, hoặc 0/ô trống là Không áp dụng).` };
}

/** BR-09: checklist nên có 16-20 tiêu chí; vượt 40 thì cảnh báo, không chặn. */
export const CRITERIA_WARN_ABOVE = 40;
export function criteriaCountWarning(n: number): string | null {
  return n > CRITERIA_WARN_ABOVE
    ? `Bộ tiêu chí có ${n} tiêu chí, vượt mức khuyến nghị 40 (BR-09). Checklist quá dài sẽ khó chấm trên điện thoại.`
    : null;
}
