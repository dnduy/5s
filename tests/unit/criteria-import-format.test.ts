/**
 * Importer đọc đúng định dạng checklist của nhà trường (tên sheet có emoji, cột STT,
 * "Tiêu chí đánh giá (…)", "Trọng số (%)", sheet thí điểm không có trọng số).
 * Dữ liệu ở đây là FIXTURE giả, chỉ mô phỏng bố cục, không phải tiêu chí thật.
 */
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { normalizeLabel, parseCriteriaWorkbook } from "@/server/services/criteria-import";

const GROUPS = ["Sàng lọc", "Sắp xếp", "Sạch sẽ", "Săn sóc", "Sẵn sàng"];

function addWeightedSheet(wb: ExcelJS.Workbook, name: string, perGroup: number) {
  const ws = wb.addWorksheet(name);
  ws.addRow(["FIXTURE - dữ liệu giả"]);
  ws.addRow(["Đơn vị:", null]);
  ws.addRow([]);
  ws.addRow(["Thang điểm: 4 Xuất sắc, 3 Tốt, 2 Đạt, 1 Chưa đạt, 0 Không áp dụng"]);
  ws.addRow([]);
  ws.addRow([
    null,
    "STT",
    "Chữ S",
    "Tiêu chí đánh giá",
    "Điểm tối đa",
    "Điểm thực tế\n(0–4)",
    "Trọng số\n(%)",
    "Ghi chú / Bằng chứng",
  ]);
  GROUPS.forEach((g, gi) => {
    ws.addRow([null, null, `  S${gi + 1} – ${g}`]);
    for (let i = 1; i <= perGroup; i++) {
      const note = gi === 1 && i === 4 ? "Bình chữa cháy, lối thoát hiểm" : null;
      const content =
        gi === 4 && i === 3
          ? "Fixture: điểm cải thiện so với kỳ đánh giá trước"
          : `Fixture tiêu chí S${gi + 1}${i}`;
      ws.addRow([null, `S${gi + 1}${i}`, `S${gi + 1}`, content, 4, null, i === 1 ? 20 : 10, note]);
    }
  });
  ws.addRow([null, "TỔNG ĐIỂM (Có trọng số)", null, null, null, null, null]);
  ws.addRow([null, "Chữ ký Đội trưởng 5S:", null, "..."]);
}

async function buildWorkbook(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  addWeightedSheet(wb, "📚 Phòng Học LT", 3);
  addWeightedSheet(wb, "🔧 Xưởng Thực Hành", 4);
  const pilot = wb.addWorksheet("🏢 VP Khoa — T1-T4");
  pilot.addRow(["FIXTURE thí điểm"]);
  pilot.addRow([]);
  pilot.addRow([]);
  pilot.addRow([]);
  pilot.addRow([null, "STT", "S", "Tiêu chí đánh giá (Văn phòng Khoa)", "T1", "T2", "T3", "T4", "Ghi chú"]);
  pilot.addRow([null, "S1 — SEIRI"]);
  pilot.addRow([null, "S11", "S1", "Fixture thí điểm 1", null, null, null, null, null]);
  pilot.addRow([null, "S12", "S1", "Fixture thí điểm 2", null, null, null, null, null]);
  for (const name of ["⚡ Kiểm Tra Nhanh 5 Phút", "📓 Nhật Ký 5S", "📊 Tổng Hợp"]) {
    const ws = wb.addWorksheet(name);
    ws.addRow(["STT", "Tiêu chí đánh giá"]);
    ws.addRow(["S11", "Không được import"]);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe("importer: định dạng checklist của nhà trường", () => {
  it("normalizeLabel bỏ emoji, phần trong ngoặc và dấu", () => {
    expect(normalizeLabel("📚 Phòng Học LT")).toBe("phong hoc lt");
    expect(normalizeLabel("Trọng số\n(%)")).toBe("trong so");
    expect(normalizeLabel("Tiêu chí đánh giá (Văn phòng Khoa)")).toBe("tieu chi danh gia");
  });

  it("đọc sheet có emoji, cột STT, trọng số %, bỏ sheet phụ và dòng tiêu đề nhóm", async () => {
    const parsed = await parseCriteriaWorkbook(await buildWorkbook());
    expect(parsed.errors).toEqual([]);
    expect(parsed.skipped).toEqual(["⚡ Kiểm Tra Nhanh 5 Phút", "📓 Nhật Ký 5S", "📊 Tổng Hợp"]);
    expect(parsed.sheets.map((s) => [s.areaTypeCode, s.criteria.length])).toEqual([
      ["CLASSROOM", 15],
      ["WORKSHOP", 20],
      ["OFFICE", 2],
    ]);
    const cls = parsed.sheets[0]!;
    expect(cls.errors).toEqual([]);
    expect(cls.warnings.filter((w) => !w.includes("kỳ vọng"))).toEqual([]);
    expect(cls.criteria[0]).toMatchObject({ code: "S11", group: "S1", weight: 20, maxScore: 4 });
    expect(cls.criteria.find((c) => c.code === "S53")!.comparesPrevious).toBe(true);
    const ws = parsed.sheets[1]!;
    expect(ws.warnings).toEqual([]);
    expect(ws.criteria.find((c) => c.code === "S24")!.severity).toBe("safety");
    const pilot = parsed.sheets[2]!;
    expect(pilot.criteria.every((c) => c.weight === 1)).toBe(true);
    expect(pilot.warnings.filter((w) => w.includes("trọng số"))).toHaveLength(1);
  });
});
