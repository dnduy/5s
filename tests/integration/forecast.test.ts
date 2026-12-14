import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ForbiddenError } from "@/lib/errors";
import type { FiveS } from "@/lib/labels";
import type { DbOrTx } from "@/server/db";
import { alerts, areaTypes, cycleResults, cycles, forecasts, riskCriteria } from "@/server/db/schema";
import { seedDemo } from "@/server/seed/demo";
import {
  forecastOverview,
  raiseScoreDropAlerts,
  refreshForecasts,
  runForecastJob,
} from "@/server/services/forecast";
import { areaByCode, inRollback, makeActor } from "./helpers";

type G = Record<FiveS, number | null>;
const g = (s1: number, s2: number, s3: number, s4: number, s5: number): G => ({
  S1: s1,
  S2: s2,
  S3: s3,
  S4: s4,
  S5: s5,
});

/** Tạo các kỳ đã đóng (tháng 1..n của năm 2090 để không đụng dữ liệu khác) và ghi kết quả khu vực trực tiếp. */
async function closedCycles(tx: DbOrTx, n: number) {
  const ids: string[] = [];
  for (let i = 1; i <= n; i++) {
    const m = String(i).padStart(2, "0");
    const [c] = await tx
      .insert(cycles)
      .values({
        code: `FC-T${m}`,
        name: `Kỳ thử ${m}/2090`,
        periodType: "month",
        startsOn: `2090-${m}-01`,
        endsOn: `2090-${m}-25`,
        status: "open",
      })
      .returning({ id: cycles.id });
    ids.push(c!.id);
  }
  return ids;
}

/** Đóng các kỳ thử sau khi đã ghi kết quả (trigger BR-33 chặn ghi vào kỳ đã đóng). */
async function closeAll(tx: DbOrTx, ids: string[]) {
  for (const id of ids)
    await tx.update(cycles).set({ status: "closed", closedAt: new Date() }).where(eq(cycles.id, id));
}

async function result(tx: DbOrTx, cycleId: string, areaCode: string, score: number, groups: G) {
  const a = await areaByCode(tx, areaCode);
  const [t] = await tx
    .select({ peerGroup: areaTypes.peerGroup })
    .from(areaTypes)
    .where(eq(areaTypes.id, a.areaTypeId));
  await tx
    .insert(cycleResults)
    .values({
      cycleId,
      unitId: a.unitId,
      areaId: a.id,
      peerGroup: t!.peerGroup,
      score,
      classification: "good",
      groupScores: groups,
    });
  return a;
}

describe("P11 dự báo và cảnh báo tụt điểm (docs/07)", () => {
  it("S3 tụt 2 kỳ liên tiếp thì có cảnh báo dù điểm tổng ≥ 75, chạy lại không sinh trùng", async () => {
    await inRollback(async (tx) => {
      const [c1, c2, c3] = await closedCycles(tx, 3);
      await result(tx, c1!, "K-NHIET-XUONG", 82, g(85, 85, 80, 80, 80));
      await result(tx, c2!, "K-NHIET-XUONG", 81, g(86, 85, 72, 80, 82));
      const area = await result(tx, c3!, "K-NHIET-XUONG", 80, g(86, 86, 64, 82, 82));
      await closeAll(tx, [c1!, c2!, c3!]);
      const r1 = await raiseScoreDropAlerts(tx, c3!);
      expect(r1.raised).toBeGreaterThanOrEqual(1);
      const rows = await tx
        .select()
        .from(alerts)
        .where(and(eq(alerts.type, "score_drop"), eq(alerts.subjectId, area.id)));
      expect(rows.some((r) => r.message.includes("S3"))).toBe(true);
      // Tổng 82 → 81 → 80 không đủ "tụt mạnh" nhưng giảm 2 kỳ liên tiếp nên cũng có cảnh báo tổng.
      const before = rows.length;
      await raiseScoreDropAlerts(tx, c3!);
      const again = await tx
        .select()
        .from(alerts)
        .where(and(eq(alerts.type, "score_drop"), eq(alerts.subjectId, area.id)));
      expect(again.length).toBe(before);
    });
  });

  it("khu vực chỉ có 1 kỳ thì chưa có dự báo, 3 kỳ thì có dự báo kèm khoảng tin cậy", async () => {
    await inRollback(async (tx) => {
      const [c1, c2, c3] = await closedCycles(tx, 3);
      for (const [c, s] of [
        [c1!, 82],
        [c2!, 78],
        [c3!, 74],
      ] as const)
        await result(tx, c, "K-NHIET-XUONG", s, g(s, s, s, s, s));
      const one = await result(tx, c3!, "K-NHIET-HOA", 90, g(90, 90, 90, 90, 90));
      await closeAll(tx, [c1!, c2!, c3!]);
      const out = await refreshForecasts(tx);
      expect(out.rows).toBeGreaterThan(0);
      const xuong = await areaByCode(tx, "K-NHIET-XUONG");
      const [f] = await tx
        .select()
        .from(forecasts)
        .where(and(eq(forecasts.areaId, xuong.id), eq(forecasts.scope, "area")));
      const total = (await tx.select().from(forecasts).where(eq(forecasts.areaId, xuong.id))).find(
        (r) => r.fiveSGroup === null,
      );
      expect(f).toBeDefined();
      expect(total!.predictedScore).toBe(70);
      expect(total!.ciLow).toBe(66);
      expect(total!.ciHigh).toBe(74);
      expect(total!.predictedClassification).toBe("pass");
      expect(await tx.select().from(forecasts).where(eq(forecasts.areaId, one.id))).toHaveLength(0);

      const coord = await makeActor(tx, ["coordinator"], "P-QTDT");
      const ov = await forecastOverview(tx, coord, undefined);
      expect(ov.cards.some((c) => c.areaId === xuong.id)).toBe(true);
      expect(ov.cards.some((c) => c.areaId === one.id)).toBe(false);
      expect(ov.notEnough).toBeGreaterThan(0);
      // Chạy lại cho cùng kỳ gốc thì thay thế, không nhân đôi.
      const n1 = (await tx.select().from(forecasts)).length;
      await refreshForecasts(tx);
      expect((await tx.select().from(forecasts)).length).toBe(n1);
    });
  });

  it("phạm vi xem dự báo: đơn vị chỉ thấy khu vực của mình, kiểm tra viên không có quyền", async () => {
    await inRollback(async (tx) => {
      const [c1, c2] = await closedCycles(tx, 2);
      for (const code of ["K-NHIET-XUONG", "K-DIEN-XUONG"]) {
        await result(tx, c1!, code, 80, g(80, 80, 80, 80, 80));
        await result(tx, c2!, code, 76, g(76, 76, 76, 76, 76));
      }
      await closeAll(tx, [c1!, c2!]);
      await refreshForecasts(tx);
      const head = await makeActor(tx, ["unit_head"], "K-NHIET");
      const ov = await forecastOverview(tx, head, undefined);
      const dien = await areaByCode(tx, "K-DIEN-XUONG");
      expect(ov.global).toBe(false);
      expect(ov.cards.length).toBeGreaterThan(0);
      expect(ov.cards.every((c) => c.areaId !== dien.id)).toBe(true);
      const auditor = await makeActor(tx, ["auditor"], "P-DT");
      await expect(forecastOverview(tx, auditor, undefined)).rejects.toBeInstanceOf(ForbiddenError);
    });
  });

  it("dữ liệu mẫu 6 kỳ: đóng kỳ sinh dự báo, job chạy lại giữ nguyên số dòng", async () => {
    await inRollback(async (tx) => {
      await seedDemo(tx);
      const n = (await tx.select().from(forecasts)).length;
      expect(n).toBeGreaterThan(0);
      await runForecastJob(tx);
      await runForecastJob(tx);
      expect((await tx.select().from(forecasts)).length).toBe(n);
      const rc = await tx.select().from(riskCriteria);
      for (const r of rc) expect(r.consecutiveFailCount).toBeGreaterThanOrEqual(2);
    });
  }, 60_000);
});
