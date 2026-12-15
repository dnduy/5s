import "./_env";
import { readFile } from "node:fs/promises";
import { db } from "../src/server/db";
import { ValidationError } from "../src/lib/errors";
import { importRooms, parseRoomsWorkbook, roomMapSchema } from "../src/server/services/rooms-import";

// Dùng: pnpm tsx scripts/import-rooms.ts data/import/danh_sach_phong.xlsx --map=data/import/rooms-map.json [--dry-run]
// File gán phòng (JSON): { "A.102": { "unit": "P-HC", "type": "OFFICE" }, "A.301": "skip" }
const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
const mapFile = args.find((a) => a.startsWith("--map="))?.slice("--map=".length);
const dryRun = args.includes("--dry-run");

const LABEL = {
  created: "TẠO",
  exists: "ĐÃ CÓ",
  skipped: "BỎ QUA",
  unmapped: "CHƯA GÁN",
  error: "LỖI",
} as const;

async function main() {
  if (!file || !mapFile) {
    console.error(
      "Cách dùng: pnpm tsx scripts/import-rooms.ts <file.xlsx> --map=<rooms-map.json> [--dry-run]",
    );
    process.exit(2);
  }
  const { rooms, warnings } = await parseRoomsWorkbook(await readFile(file));
  for (const w of warnings) console.log(`  ! ${w}`);
  const map = roomMapSchema.parse(JSON.parse(await readFile(mapFile, "utf8")));
  const lines = await db.transaction((tx) => importRooms(tx, rooms, map, { userId: null, dryRun }));
  console.log(`\n${dryRun ? "CHẠY THỬ (không ghi DB)" : "ĐÃ IMPORT"} ${rooms.length} phòng:`);
  for (const l of lines) {
    const target = l.unitCode ? `${l.unitCode} / ${l.typeCode}` : "";
    console.log(
      `  ${LABEL[l.status].padEnd(9)} ${l.areaCode.padEnd(10)} ${l.name.slice(0, 40).padEnd(40)} ${target} ${l.message ?? ""}`,
    );
  }
  const count = (s: string) => lines.filter((l) => l.status === s).length;
  console.log(
    `  Tạo ${count("created")}, đã có ${count("exists")}, bỏ qua ${count("skipped")}, chưa gán ${count("unmapped")}, lỗi ${count("error")}.`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    if (e instanceof ValidationError) console.error(`Lỗi: ${e.message}`);
    else console.error("Import lỗi:", e instanceof Error ? e.message : e);
    process.exit(1);
  });
