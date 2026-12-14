import { NextResponse } from "next/server";
import { todayVN } from "@/lib/dates";
import { isAuthorizedCron } from "@/server/jobs/cron-auth";
import { isJobName, runJob } from "@/server/jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request, ctx: { params: Promise<{ job: string }> }) {
  if (!isAuthorizedCron(req.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Không có quyền" }, { status: 401 });
  }
  const { job } = await ctx.params;
  if (!isJobName(job)) return NextResponse.json({ error: "Không có job này" }, { status: 404 });
  const url = new URL(req.url);
  const date = url.searchParams.get("date");
  const runDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : todayVN();
  const result = await runJob(job, runDate);
  return NextResponse.json({ job, runDate, ...result });
}
