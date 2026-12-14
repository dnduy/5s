import "./_env";
import { todayVN } from "@/lib/dates";
import { isJobName, runJob } from "@/server/jobs";

// Chạy job theo ngày giả lập: pnpm tsx scripts/run-job.ts alerts --date=2026-12-20
async function main() {
  const [name, ...rest] = process.argv.slice(2);
  if (!name || !isJobName(name)) {
    console.error("Cách dùng: pnpm tsx scripts/run-job.ts <alerts|weekly-report|forecast> [--date=YYYY-MM-DD]");
    process.exit(1);
  }
  const arg = rest.find((a) => a.startsWith("--date="));
  const date = arg ? arg.slice("--date=".length) : todayVN();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    console.error("Ngày phải có dạng YYYY-MM-DD.");
    process.exit(1);
  }
  const r = await runJob(name, date);
  console.log(JSON.stringify({ job: name, date, ...r }));
  process.exit(r.status === "failed" ? 1 : 0);
}

void main();
