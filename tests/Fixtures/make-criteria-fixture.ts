/**
 * Tạo file Excel FIXTURE (dữ liệu giả, chỉ để test importer). Không phải bộ tiêu chí thật của nhà trường.
 * Chạy lại: pnpm tsx tests/Fixtures/make-criteria-fixture.ts
 */
import path from "node:path";
import ExcelJS from "exceljs";

export const FIXTURE_PATH = path.join(__dirname, "criteria-fixture.xlsx");

export async function buildCriteriaFixture(): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  // Sheet Tổng hợp: phải bị bỏ qua (file gốc tham chiếu sai ô).
  const sum = wb.addWorksheet("Tổng hợp");
  sum.addRow(["FIXTURE - dữ liệu giả"]);
  sum.addRow(["Mã", "Nội dung", "Điểm tối đa", "Trọng số"]);
  sum.addRow(["S11", "Dòng này không được import", 4, 1]);

  const cls = wb.addWorksheet("Phòng học lý thuyết");
  cls.addRow(["FIXTURE - dữ liệu giả, không phải tiêu chí thật"]);
  cls.addRow([]);
  cls.addRow(["Mã", "Nội dung", "Điểm tối đa", "Trọng số", "Ghi chú/Bằng chứng"]);
  cls.addRow(["S1 - SÀNG LỌC"]);
  cls.addRow(["S11", "Fixture: không có vật dụng thừa", 4, 2, "Quan sát"]);
  cls.addRow(["S12", "Fixture: bàn ghế hỏng được dán nhãn", 4, 1.5, null]);
  cls.addRow(["S2 - SẮP XẾP"]);
  cls.addRow(["S21", "Fixture: lối thoát hiểm thông thoáng", 4, 3, "Kiểm tra thực tế"]);
  cls.addRow(["S3 - SẠCH SẼ"]);
  cls.addRow(["s31", "Fixture: sàn sạch", "", 2, null]);
  cls.addRow(["S5 - SẴN SÀNG"]);
  cls.addRow(["S53", "Fixture: duy trì kết quả", 4, 1, null]);
  cls.addRow(["S54", "Fixture: điểm cải thiện so với kỳ trước", 4, 1, null]);
  cls.addRow(["Tổng", null, null, null]);

  const ws = wb.addWorksheet("Xưởng thực hành");
  ws.addRow(["Mã tiêu chí", "Nội dung tiêu chí", "Điểm max", "Hệ số", "Ghi chú"]);
  ws.addRow(["S11", "Fixture: phế liệu được phân loại", 4, 3, null]);
  ws.addRow(["S24", "Fixture: bình chữa cháy không bị che", 4, 4, null]);
  ws.addRow(["S52", "Fixture: sinh viên mang đồ BẢO HỘ", 4, 3, "Quan sát tại ca"]);
  ws.addRow(["S44", "Fixture: lịch bảo trì công khai", 4, null, null]);
  return wb;
}

if (require.main === module) {
  buildCriteriaFixture()
    .then((wb) => wb.xlsx.writeFile(FIXTURE_PATH))
    .then(() => process.stdout.write(`Đã tạo ${FIXTURE_PATH}\n`));
}
