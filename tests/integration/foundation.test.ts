import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { GET as cronGET } from "@/app/api/cron/[job]/route";
import { auditLog } from "@/server/audit/audit-logger";
import { db } from "@/server/db";
import { auditLogs, jobRuns, settings } from "@/server/db/schema";
import { runJob } from "@/server/jobs";
import { readSetting } from "@/server/settings/get-setting";

describe("Nền móng P00", () => {
  it("BR-35 audit_logs: DB từ chối UPDATE và DELETE", async () => {
    await auditLog(db, { userId: null, action: "create", type: "test", after: { a: 1 } });
    const [row] = await db.select().from(auditLogs).where(eq(auditLogs.auditableType, "test")).limit(1);
    expect(row).toBeDefined();
    await expect(db.update(auditLogs).set({ auditableType: "x" }).where(eq(auditLogs.id, row!.id))).rejects.toThrow();
    await expect(db.delete(auditLogs).where(eq(auditLogs.id, row!.id))).rejects.toThrow();
    await expect(db.execute(sql`truncate audit_logs`)).rejects.toThrow();
  });

  it("getSetting trả mặc định docs/09 khi chưa có dòng, và đọc giá trị đã lưu", async () => {
    await db.delete(settings).where(eq(settings.key, "large_gap_total"));
    expect(await readSetting("large_gap_total")).toBe(10);
    expect(await readSetting("red_tag_review_days")).toBeNull();
    expect(await readSetting("classification_thresholds")).toEqual({ excellent: 90, good: 75, pass: 60 });
    await db.insert(settings).values({ key: "large_gap_total", value: 12 });
    expect(await readSetting("large_gap_total")).toBe(12);
  });

  it("/api/cron/alerts trả 401 khi thiếu hoặc sai CRON_SECRET", async () => {
    const ctx = { params: Promise.resolve({ job: "alerts" }) };
    const r1 = await cronGET(new Request("http://x/api/cron/alerts"), ctx);
    expect(r1.status).toBe(401);
    const r2 = await cronGET(new Request("http://x/api/cron/alerts", { headers: { authorization: "Bearer sai" } }), ctx);
    expect(r2.status).toBe(401);
    const r3 = await cronGET(
      new Request("http://x/api/cron/alerts?date=2027-01-01", { headers: { authorization: "Bearer test-cron-secret" } }),
      ctx,
    );
    expect(r3.status).toBe(200);
  });

  it("job idempotent theo (job, run_date)", async () => {
    const a = await runJob("forecast", "2027-02-02");
    const b = await runJob("forecast", "2027-02-02");
    expect(a.status).toBe("done");
    expect(b.status).toBe("skipped");
    const rows = await db.select().from(jobRuns).where(eq(jobRuns.job, "forecast"));
    expect(rows.filter((r) => r.runDate === "2027-02-02")).toHaveLength(1);
  });
});
