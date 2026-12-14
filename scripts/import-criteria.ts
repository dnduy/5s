import "./_env";
import { readFile } from "node:fs/promises";
import { db } from "../src/server/db";
import { ValidationError } from "../src/lib/errors";
import { importParsedCriteria, parseCriteriaWorkbook, reviewLines } from "../src/server/services/criteria-import";

// Dùng: pnpm tsx scripts/import-criteria.ts data/import/checklist_5s.xlsx --version=HK1-2026-2027 [--dry-run]
const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
const version = args.find((a) => a.startsWith("--version="))?.slice("--version=".length);
const dryRun = args.includes("--dry-run");

async function main() {
  if (!file || !version) {
    console.error("Cách dùng: pnpm tsx scripts/import-criteria.ts <file.xlsx> --version=<nhãn> [--dry-run]");
    process.exit(2);
  }
  const parsed = await parseCriteriaWorkbook(await readFile(file));
  console.log("Bảng suy luận để Ban Điều phối duyệt lại (severity và so với kỳ trước chỉ là gợi ý):");
  for (const l of reviewLines(parsed)) console.log(l);
  const report = await db.transaction((tx) => importParsedCriteria(tx, parsed, { versionLabel: version, userId: null, dryRun }));
  console.log(`\n${dryRun ? "CHẠY THỬ (không ghi DB)" : "ĐÃ IMPORT"} phiên bản ${version}:`);
  let total = 0;
  for (const r of report) {
    total += r.count;
    const flag = r.expected !== null && r.expected !== r.count ? `  LỆCH (kỳ vọng ${r.expected})` : "";
    console.log(`  ${r.sheetName.padEnd(28)} ${r.areaTypeCode.padEnd(11)} ${String(r.count).padStart(3)} tiêu chí${flag}`);
  }
  console.log(`  Tổng: ${total} tiêu chí. Các bộ mới ở trạng thái Bản nháp, sẽ khóa khi mở chu kỳ.`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    if (e instanceof ValidationError) {
      console.error(`Lỗi: ${e.message}`);
      for (const i of e.issues) console.error(`  - ${i}`);
    } else console.error("Import lỗi:", e instanceof Error ? e.message : e);
    process.exit(1);
  });
