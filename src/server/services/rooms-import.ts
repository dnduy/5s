import ExcelJS from "exceljs";
import { z } from "zod";
import { ValidationError } from "@/lib/errors";
import type { DbOrTx } from "@/server/db";
import { areas } from "@/server/db/schema";
import { auditLog } from "@/server/audit/audit-logger";
import { normalizeLabel } from "@/server/services/criteria-import";

/**
 * Import danh sách phòng (file thống kê phòng làm việc) thành khu vực 5S.
 * Chỉ đọc cột Số hiệu phòng và Tên phòng. Cột người phụ trách, số điện thoại không bao giờ được đọc:
 * người phụ trách giao trong app (BR phân công), không lấy từ file.
 */

export type ParsedRoom = { row: number; roomNo: string; areaCode: string; name: string };

const ROOM_NO_HEADERS = ["Số hiệu phòng", "Số phòng", "Mã phòng"];
const NAME_HEADERS = ["Tên phòng", "Tên phòng tiếng Việt"];
/** Dòng phụ trong ô tên phòng bắt đầu bằng học hàm, danh xưng là tên người: bỏ. */
const PERSON_LINE = /^(ts|ths|pgs|gs|ks|cn|bs|ông|bà|thầy|cô|anh|chị)\.?\s/i;

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number") return String(v);
  if (typeof v === "object" && "richText" in v && Array.isArray(v.richText))
    return v.richText.map((r) => r.text).join("");
  if (typeof v === "object" && "result" in v)
    return cellText((v as { result?: ExcelJS.CellValue }).result ?? null);
  return "";
}

/** "A.101" → "A-101" (mã khu vực chỉ gồm chữ, số, gạch nối). */
export function roomNoToAreaCode(roomNo: string): string {
  return roomNo
    .trim()
    .toUpperCase()
    .replace(/[.\s/]+/g, "-")
    .replace(/[^A-Z0-9_-]/g, "");
}

/** Giữ các dòng mô tả phòng, bỏ dòng tên người; viết hoa chữ đầu mỗi dòng còn lại cho dễ đọc. */
export function cleanRoomName(raw: string): string {
  return raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !PERSON_LINE.test(l))
    .join(" - ");
}

export async function parseRoomsWorkbook(
  input: Buffer | ArrayBuffer,
): Promise<{ rooms: ParsedRoom[]; warnings: string[] }> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(input as ArrayBuffer);
  } catch {
    throw new ValidationError("Không đọc được file Excel (.xlsx).");
  }
  const ws = wb.worksheets[0];
  if (!ws) throw new ValidationError("File không có sheet nào.");
  let header: { row: number; roomCol: number; nameCol: number } | null = null;
  for (let r = 1; r <= Math.min(15, ws.rowCount) && !header; r++) {
    let roomCol = 0;
    let nameCol = 0;
    ws.getRow(r).eachCell({ includeEmpty: false }, (cell, col) => {
      const t = normalizeLabel(cellText(cell.value));
      if (!roomCol && ROOM_NO_HEADERS.some((h) => normalizeLabel(h) === t)) roomCol = col;
      if (!nameCol && NAME_HEADERS.some((h) => normalizeLabel(h) === t)) nameCol = col;
    });
    if (roomCol && nameCol) header = { row: r, roomCol, nameCol };
  }
  if (!header) throw new ValidationError("Không tìm thấy dòng tiêu đề có cột Số hiệu phòng và Tên phòng.");
  const rooms: ParsedRoom[] = [];
  const warnings: string[] = [];
  const seen = new Set<string>();
  for (let r = header.row + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const roomNo = cellText(row.getCell(header.roomCol).value).trim();
    // Bỏ dòng trống và dòng tiêu đề phụ (ô gộp lặp lại chữ "Số hiệu phòng"): số hiệu phòng luôn có chữ số.
    if (!roomNo || !/\d/.test(roomNo)) continue;
    const name = cleanRoomName(cellText(row.getCell(header.nameCol).value));
    const areaCode = roomNoToAreaCode(roomNo);
    if (areaCode.length < 2) {
      warnings.push(`Dòng ${r}: số hiệu phòng "${roomNo}" không hợp lệ, đã bỏ qua.`);
      continue;
    }
    if (!name) {
      warnings.push(`Dòng ${r}: phòng ${roomNo} chưa có tên, đã bỏ qua.`);
      continue;
    }
    if (seen.has(areaCode)) {
      warnings.push(`Dòng ${r}: phòng ${roomNo} bị trùng, đã bỏ qua.`);
      continue;
    }
    seen.add(areaCode);
    rooms.push({ row: r, roomNo, areaCode, name });
  }
  return { rooms, warnings };
}

/**
 * File gán phòng: số hiệu phòng → đơn vị và loại khu vực, hoặc "skip" nếu phòng không chấm 5S.
 * Để trong data/import/ (không đưa lên repo) vì gắn với cơ cấu thật của nhà trường.
 */
export const roomMapSchema = z.record(
  z.string(),
  z.union([
    z.literal("skip"),
    z.object({
      unit: z.string().min(1),
      type: z.string().min(1),
      name: z.string().optional(),
      notes: z.string().optional(),
    }),
  ]),
);
export type RoomMap = z.infer<typeof roomMapSchema>;

export type RoomImportLine = ParsedRoom & {
  status: "created" | "exists" | "skipped" | "unmapped" | "error";
  unitCode?: string;
  typeCode?: string;
  message?: string;
};

export async function importRooms(
  tx: DbOrTx,
  rooms: ParsedRoom[],
  map: RoomMap,
  opts: { userId: string | null; dryRun?: boolean },
): Promise<RoomImportLine[]> {
  const unitByCode = new Map((await tx.query.units.findMany()).map((u) => [u.code, u]));
  const typeByCode = new Map((await tx.query.areaTypes.findMany()).map((t) => [t.code, t]));
  const existing = new Set((await tx.query.areas.findMany({ columns: { code: true } })).map((a) => a.code));
  const out: RoomImportLine[] = [];
  for (const room of rooms) {
    const m = map[room.roomNo] ?? map[room.areaCode];
    if (m === undefined) {
      out.push({ ...room, status: "unmapped" });
      continue;
    }
    if (m === "skip") {
      out.push({ ...room, status: "skipped" });
      continue;
    }
    const unit = unitByCode.get(m.unit);
    const type = typeByCode.get(m.type);
    const line: RoomImportLine = {
      ...room,
      status: "created",
      unitCode: m.unit,
      typeCode: m.type,
      name: m.name ?? room.name,
    };
    if (!unit) line.message = `Đơn vị ${m.unit} chưa có trong hệ thống.`;
    else if (!type) line.message = `Loại khu vực ${m.type} không tồn tại.`;
    else if (type.isPublicSpace)
      line.message = "Khu vực công cộng cần người phụ trách cá nhân: tạo trong trang Khu vực.";
    if (line.message) {
      out.push({ ...line, status: "error" });
      continue;
    }
    if (existing.has(room.areaCode)) {
      out.push({ ...line, status: "exists" });
      continue;
    }
    if (!opts.dryRun) {
      const [a] = await tx
        .insert(areas)
        .values({
          code: room.areaCode,
          name: line.name,
          unitId: unit!.id,
          areaTypeId: type!.id,
          notes: `Phòng ${room.roomNo}`,
        })
        .returning();
      await auditLog(tx, { userId: opts.userId, action: "create", type: "area", id: a!.id, after: a });
    }
    existing.add(room.areaCode);
    out.push(line);
  }
  return out;
}
