/** Đọc file danh sách phòng: chỉ lấy số hiệu và tên phòng, bỏ dòng tên người. Dữ liệu FIXTURE giả. */
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { cleanRoomName, parseRoomsWorkbook, roomNoToAreaCode } from "@/server/services/rooms-import";

async function buildRooms(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Sheet1");
  ws.addRow(["DANH SÁCH PHÒNG (FIXTURE)"]);
  ws.addRow([]);
  ws.addRow(["TT", "Số hiệu phòng", "Tên phòng ", null, "Người phụ trách/Số điện thoại"]);
  ws.addRow([null, null, "Tiếng Việt", "Tiếng Anh"]);
  ws.mergeCells("B3:B4");
  ws.addRow([1, "Z.101", "PHÒNG MẪU\nThS. Người Giả", "SAMPLE"]);
  ws.addRow([2, "Z.102", "PHÒNG MẪU 2\nBỘ PHẬN MẪU", null, "Người Giả/0000000000"]);
  ws.addRow([3]);
  ws.addRow([4, "Z.102", "Trùng"]);
  ws.addRow([5, "Q9", ""]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe("import danh sách phòng", () => {
  it("chuyển số hiệu phòng thành mã khu vực và bỏ dòng tên người", () => {
    expect(roomNoToAreaCode("A.101")).toBe("A-101");
    expect(roomNoToAreaCode(" d2.500 ")).toBe("D2-500");
    expect(cleanRoomName("PHÓ HIỆU TRƯỞNG\nTS. Người Giả")).toBe("PHÓ HIỆU TRƯỞNG");
    expect(cleanRoomName("PHÒNG A\nBỘ PHẬN B")).toBe("PHÒNG A - BỘ PHẬN B");
  });

  it("chỉ đọc số hiệu và tên phòng, bỏ dòng trống, dòng tiêu đề phụ, phòng trùng, phòng thiếu tên", async () => {
    const { rooms, warnings } = await parseRoomsWorkbook(await buildRooms());
    expect(rooms.map((r) => [r.areaCode, r.name])).toEqual([
      ["Z-101", "PHÒNG MẪU"],
      ["Z-102", "PHÒNG MẪU 2 - BỘ PHẬN MẪU"],
    ]);
    expect(JSON.stringify(rooms)).not.toMatch(/Người Giả|0000/);
    expect(warnings).toHaveLength(2);
  });
});
