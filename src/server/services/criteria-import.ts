import ExcelJS from "exceljs";
import { eq } from "drizzle-orm";
import { ValidationError } from "@/lib/errors";
import type { FiveS, Severity } from "@/lib/labels";
import { criteriaImportConfig } from "@/config/criteria-import";
import type { DbOrTx } from "@/server/db";
import { areaTypes, criteria, criteriaSets } from "@/server/db/schema";
import { auditLog } from "@/server/audit/audit-logger";
import {
  CRITERION_CODE_RE,
  inferComparesPrevious,
  inferGroup,
  inferSeverity,
  normalizeCode,
  normalizeText,
} from "@/server/domain/criteria/infer";
import { AREA_TYPES } from "@/server/seed/org";

/**
 * Import bộ tiêu chí từ file Excel của nhà trường (docs/09 mục 4).
 * Dùng chung cho script `scripts/import-criteria.ts` và (sau này) màn hình upload của Ban Điều phối.
 */

export type ImportConfig = typeof criteriaImportConfig;

export interface ParsedCriterion {
  row: number;
  code: string;
  group: FiveS;
  content: string;
  maxScore: number;
  weight: number;
  evidenceNote: string | null;
  comparesPrevious: boolean;
  severity: Severity;
  matchedKeywords: string[];
}

export interface ParsedSheet {
  sheetName: string;
  areaTypeCode: string | null;
  expected: number | null;
  criteria: ParsedCriterion[];
  errors: string[];
  warnings: string[];
}

export interface ParseResult {
  sheets: ParsedSheet[];
  skipped: string[];
  errors: string[];
}

type FieldKey = keyof ImportConfig["columns"];

/** Lấy chữ từ ô exceljs (chuỗi, số, rich text, công thức, hyperlink). */
export function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v.trim();
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") {
    if ("richText" in v && Array.isArray(v.richText)) return v.richText.map((r) => r.text).join("").trim();
    if ("result" in v) return cellText((v as { result?: ExcelJS.CellValue }).result ?? null);
    if ("text" in v && typeof (v as { text: unknown }).text === "string") return (v as { text: string }).text.trim();
  }
  return "";
}

function parseNumber(s: string): number | null {
  if (!s) return null;
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/** So khớp tên sheet, tên cột: bỏ dấu, bỏ emoji và ký tự trang trí, bỏ phần trong ngoặc. */
export function normalizeLabel(s: string): string {
  return normalizeText(
    s
      .replace(/\([^)]*\)/g, " ")
      .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, " "),
  );
}

function mapSheet(name: string, cfg: ImportConfig): string | null {
  const n = normalizeLabel(name);
  for (const [k, v] of Object.entries(cfg.sheetToAreaType)) if (normalizeLabel(k) === n) return v;
  return null;
}

function findHeader(ws: ExcelJS.Worksheet, cfg: ImportConfig): { row: number; cols: Partial<Record<FieldKey, number>> } | null {
  const want = Object.entries(cfg.columns) as [FieldKey, readonly string[]][];
  for (let r = 1; r <= Math.min(cfg.headerSearchRows, ws.rowCount); r++) {
    const row = ws.getRow(r);
    const cols: Partial<Record<FieldKey, number>> = {};
    const rank: Partial<Record<FieldKey, number>> = {};
    row.eachCell({ includeEmpty: false }, (cell, col) => {
      const t = normalizeLabel(cellText(cell.value));
      for (const [key, names] of want) {
        const i = names.findIndex((nm) => normalizeLabel(nm) === t);
        if (i >= 0 && (rank[key] === undefined || i < rank[key]!)) {
          cols[key] = col;
          rank[key] = i;
        }
      }
    });
    if (cols.code !== undefined && cols.content !== undefined) return { row: r, cols };
  }
  return null;
}

/** Đọc workbook, suy luận nhóm S, compares_previous và severity. Không ghi DB. */
export async function parseCriteriaWorkbook(
  input: Buffer | ArrayBuffer,
  cfg: ImportConfig = criteriaImportConfig,
): Promise<ParseResult> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(input as ArrayBuffer);
  } catch {
    throw new ValidationError("Không đọc được file Excel (.xlsx).");
  }
  const skipped: string[] = [];
  const sheets: ParsedSheet[] = [];
  const errors: string[] = [];
  const skip = new Set(cfg.skipSheets.map(normalizeLabel));
  const seenTypes = new Map<string, string>();

  for (const ws of wb.worksheets) {
    if (skip.has(normalizeLabel(ws.name))) {
      skipped.push(ws.name);
      continue;
    }
    const areaTypeCode = mapSheet(ws.name, cfg);
    const expected = AREA_TYPES.find((t) => t.code === areaTypeCode)?.expected ?? null;
    const sheet: ParsedSheet = { sheetName: ws.name, areaTypeCode, expected, criteria: [], errors: [], warnings: [] };
    sheets.push(sheet);
    if (!areaTypeCode) {
      sheet.errors.push(`Sheet "${ws.name}" chưa map sang loại khu vực. Thêm vào src/config/criteria-import.ts.`);
      continue;
    }
    if (seenTypes.has(areaTypeCode)) {
      sheet.errors.push(`Sheet "${ws.name}" trùng loại khu vực ${areaTypeCode} với sheet "${seenTypes.get(areaTypeCode)}".`);
      continue;
    }
    seenTypes.set(areaTypeCode, ws.name);
    const header = findHeader(ws, cfg);
    if (!header) {
      sheet.errors.push(`Sheet "${ws.name}" không tìm thấy dòng tiêu đề có cột Mã và Nội dung.`);
      continue;
    }
    const codes = new Set<string>();
    const hasWeightCol = header.cols.weight !== undefined;
    if (!hasWeightCol) sheet.warnings.push(`Sheet "${ws.name}" không có cột trọng số, mọi tiêu chí tạm đặt trọng số 1.`);
    for (let r = header.row + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const get = (k: FieldKey) => (header.cols[k] ? cellText(row.getCell(header.cols[k]!).value) : "");
      const rawCode = get("code");
      const content = get("content");
      if (!rawCode && !content) continue;
      const code = normalizeCode(rawCode);
      if (!CRITERION_CODE_RE.test(code)) {
        // Dòng tiêu đề nhóm ("S1 - Sàng lọc") hoặc dòng tổng: bỏ qua, chỉ cảnh báo khi có cả mã lạ.
        if (rawCode && content && /^s\s*[1-5]\d/i.test(rawCode)) sheet.warnings.push(`Dòng ${r}: mã "${rawCode}" không đúng dạng Sxx, đã bỏ qua.`);
        continue;
      }
      if (!content) {
        sheet.errors.push(`Dòng ${r}: tiêu chí ${code} thiếu nội dung.`);
        continue;
      }
      if (codes.has(code)) {
        sheet.errors.push(`Dòng ${r}: mã ${code} bị trùng trong sheet.`);
        continue;
      }
      codes.add(code);
      const maxRaw = parseNumber(get("maxScore"));
      let maxScore = 4;
      if (maxRaw !== null) {
        if (!Number.isInteger(maxRaw) || maxRaw < 1 || maxRaw > 4) {
          sheet.errors.push(`Dòng ${r}: điểm tối đa ${maxRaw} của ${code} không hợp lệ (1 đến 4).`);
          continue;
        }
        maxScore = maxRaw;
      }
      const wRaw = parseNumber(get("weight"));
      let weight = 1;
      if (wRaw === null) {
        if (hasWeightCol) sheet.warnings.push(`Dòng ${r}: ${code} không có trọng số, tạm đặt 1.`);
      } else if (wRaw <= 0) {
        sheet.errors.push(`Dòng ${r}: trọng số của ${code} phải lớn hơn 0.`);
        continue;
      } else weight = Math.round(wRaw * 100) / 100;
      const evidenceNote = get("evidenceNote") || null;
      const sev = inferSeverity(`${content} ${evidenceNote ?? ""}`, cfg.safetyKeywords);
      sheet.criteria.push({
        row: r,
        code,
        group: inferGroup(code)!,
        content,
        maxScore,
        weight,
        evidenceNote,
        comparesPrevious: inferComparesPrevious(code, content, {
          codes: cfg.comparesPreviousCodes,
          phrases: cfg.comparesPreviousPhrases,
        }),
        severity: sev.severity,
        matchedKeywords: sev.matched,
      });
    }
    if (expected !== null && sheet.criteria.length !== expected)
      sheet.warnings.push(`Sheet "${ws.name}" có ${sheet.criteria.length} tiêu chí, kỳ vọng ${expected}.`);
  }
  if (!sheets.some((s) => s.criteria.length)) errors.push("Không tìm thấy tiêu chí nào trong file.");
  return { sheets, skipped, errors };
}

export interface ImportReportRow {
  sheetName: string;
  areaTypeCode: string;
  criteriaSetId: string | null;
  count: number;
  expected: number | null;
}

/**
 * Ghi kết quả parse vào DB: mỗi sheet thành một bộ tiêu chí nháp với nhãn `versionLabel`.
 * Chạy trong transaction do nơi gọi mở; có lỗi ở bất kỳ sheet nào thì không ghi gì.
 */
export async function importParsedCriteria(
  tx: DbOrTx,
  parsed: ParseResult,
  opts: { versionLabel: string; userId: string | null; dryRun?: boolean },
): Promise<ImportReportRow[]> {
  const label = opts.versionLabel.trim();
  if (label.length < 2 || label.length > 40) throw new ValidationError("Nhãn phiên bản từ 2 đến 40 ký tự.");
  const errs = [...parsed.errors, ...parsed.sheets.flatMap((s) => s.errors)];
  if (errs.length) throw new ValidationError("File còn lỗi, chưa import.", errs);
  const report: ImportReportRow[] = [];
  for (const s of parsed.sheets) {
    if (!s.areaTypeCode || !s.criteria.length) continue;
    const t = await tx.query.areaTypes.findFirst({ where: eq(areaTypes.code, s.areaTypeCode) });
    if (!t) throw new ValidationError(`Loại khu vực ${s.areaTypeCode} chưa có trong hệ thống (chạy pnpm db:seed trước).`);
    const dup = await tx.query.criteriaSets.findFirst({
      where: (cs, { and }) => and(eq(cs.areaTypeId, t.id), eq(cs.versionLabel, label)),
    });
    if (dup) throw new ValidationError(`${t.name} đã có phiên bản ${label}. Chọn nhãn khác.`);
    let setId: string | null = null;
    if (!opts.dryRun) {
      const [set] = await tx
        .insert(criteriaSets)
        .values({ areaTypeId: t.id, versionLabel: label, createdBy: opts.userId })
        .returning();
      setId = set!.id;
      const order: Record<string, number> = {};
      await tx.insert(criteria).values(
        s.criteria.map((c) => ({
          criteriaSetId: setId!,
          code: c.code,
          group: c.group,
          content: c.content,
          maxScore: c.maxScore,
          weight: c.weight,
          evidenceNote: c.evidenceNote,
          defaultSeverity: c.severity,
          comparesPrevious: c.comparesPrevious,
          sortOrder: (order[c.group] = (order[c.group] ?? 0) + 1),
        })),
      );
      await auditLog(tx, {
        userId: opts.userId,
        action: "create",
        type: "criteria_set",
        id: setId,
        after: { ...set, source: "import", sheet: s.sheetName, criteriaCount: s.criteria.length },
      });
    }
    report.push({ sheetName: s.sheetName, areaTypeCode: s.areaTypeCode, criteriaSetId: setId, count: s.criteria.length, expected: s.expected });
  }
  return report;
}

/** Bảng duyệt lại suy luận (in ra cho Ban Điều phối): đây là gợi ý, không phải chuẩn. */
export function reviewLines(parsed: ParseResult): string[] {
  const out: string[] = [];
  for (const s of parsed.sheets) {
    out.push(`\n== ${s.sheetName} → ${s.areaTypeCode ?? "CHƯA MAP"} (${s.criteria.length}${s.expected ? `/${s.expected}` : ""} tiêu chí) ==`);
    for (const c of s.criteria) {
      const flags = [
        c.severity === "safety" ? `AN TOÀN [${c.matchedKeywords.join(", ")}]` : "",
        c.comparesPrevious ? "SO VỚI KỲ TRƯỚC" : "",
      ].filter(Boolean);
      out.push(
        `${c.code.padEnd(5)} ${c.group}  max ${c.maxScore}  w ${String(c.weight).padEnd(5)} ${c.content.slice(0, 70)}${flags.length ? `  <${flags.join("; ")}>` : ""}`,
      );
    }
    for (const w of s.warnings) out.push(`  ! ${w}`);
    for (const e of s.errors) out.push(`  LỖI: ${e}`);
  }
  if (parsed.skipped.length) out.push(`\nĐã bỏ qua sheet: ${parsed.skipped.join(", ")}`);
  for (const e of parsed.errors) out.push(`LỖI: ${e}`);
  return out;
}
