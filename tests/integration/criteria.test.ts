import { readFile } from "node:fs/promises";
import path from "node:path";
import { and, count, eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/errors";
import { auditLogs, criteria, criteriaSets } from "@/server/db/schema";
import {
  cloneCriteriaSet,
  createCriteriaSet,
  createCriterion,
  deleteCriterion,
  lockCriteriaSet,
  reorderCriteria,
  updateCriterion,
  loadCriteriaSet,
} from "@/server/services/criteria";
import { importParsedCriteria, parseCriteriaWorkbook } from "@/server/services/criteria-import";
import { DEMO_CRITERIA_VERSION, seedDemoCriteria } from "@/server/seed/demo-criteria";
import { areaTypeId, inRollback, makeActor } from "./helpers";

const FIXTURE = path.join(__dirname, "..", "Fixtures", "criteria-fixture.xlsx");

const base = { maxScore: 4, weight: 2, defaultSeverity: "housekeeping" as const };

async function draftWith(tx: Parameters<Parameters<typeof inRollback>[0]>[0], n = 3) {
  const coord = await makeActor(tx, ["coordinator"], "P-QTDT");
  const set = await createCriteriaSet(tx, coord, { areaTypeId: await areaTypeId(tx, "OFFICE"), versionLabel: "TEST-1" });
  for (let i = 1; i <= n; i++) await createCriterion(tx, coord, set.id, { ...base, code: `S1${i}`, content: `Tiêu chí thử ${i}` });
  return { coord, set };
}

describe("Bộ tiêu chí (P02)", () => {
  it("BR-08 sửa tiêu chí của bộ locked bị chặn ở service", async () => {
    await inRollback(async (tx) => {
      const { coord, set } = await draftWith(tx);
      const [first] = await tx.select().from(criteria).where(eq(criteria.criteriaSetId, set.id));
      await lockCriteriaSet(tx, coord, set.id);
      await expect(createCriterion(tx, coord, set.id, { ...base, code: "S21", content: "Thêm sau khi khóa" })).rejects.toThrow(
        ValidationError,
      );
      await expect(updateCriterion(tx, coord, first!.id, { ...base, code: "S11", content: "Sửa sau khi khóa" })).rejects.toThrow(
        /đã khóa/,
      );
      await expect(deleteCriterion(tx, coord, first!.id)).rejects.toThrow(/đã khóa/);
      const audit = await tx
        .select()
        .from(auditLogs)
        .where(and(eq(auditLogs.auditableType, "criteria_set"), eq(auditLogs.auditableId, set.id), eq(auditLogs.action, "lock")));
      expect(audit).toHaveLength(1);
    });
  });

  it("BR-08 trigger Postgres chặn sửa tiêu chí và mở khóa bộ locked (bỏ qua service)", async () => {
    await inRollback(async (tx) => {
      const { coord, set } = await draftWith(tx);
      await lockCriteriaSet(tx, coord, set.id);
      await expect(
        tx.transaction(async (t2) => {
          await t2.execute(sql`update criteria set content = 'x' where criteria_set_id = ${set.id}`);
        }),
      ).rejects.toThrow();
      await expect(
        tx.transaction(async (t2) => {
          await t2.execute(sql`delete from criteria where criteria_set_id = ${set.id}`);
        }),
      ).rejects.toThrow();
      await expect(
        tx.transaction(async (t2) => {
          await t2.execute(sql`insert into criteria (criteria_set_id, code, "group", content, weight) values (${set.id}, 'S99', 'S5', 'x', 1)`);
        }),
      ).rejects.toThrow();
      await expect(
        tx.transaction(async (t2) => {
          await t2.execute(sql`update criteria_sets set status = 'draft' where id = ${set.id}`);
        }),
      ).rejects.toThrow();
      await expect(
        tx.transaction(async (t2) => {
          await t2.execute(sql`delete from criteria_sets where id = ${set.id}`);
        }),
      ).rejects.toThrow();
      const [r] = await tx.select({ n: count() }).from(criteria).where(eq(criteria.criteriaSetId, set.id));
      expect(r!.n).toBe(3);
    });
  });

  it("BR-08 nhân bản tạo bộ draft mới, độc lập với bộ cũ", async () => {
    await inRollback(async (tx) => {
      const { coord, set } = await draftWith(tx);
      await lockCriteriaSet(tx, coord, set.id);
      const copy = await cloneCriteriaSet(tx, coord, set.id, { versionLabel: "TEST-2" });
      expect(copy.status).toBe("draft");
      expect(copy.clonedFromId).toBe(set.id);
      const copied = await loadCriteriaSet(tx, copy.id);
      expect(copied.criteria.map((c) => c.code)).toEqual(["S11", "S12", "S13"]);
      await updateCriterion(tx, coord, copied.criteria[0]!.id, { ...base, code: "S11", content: "Nội dung mới ở bản sao" });
      await createCriterion(tx, coord, copy.id, { ...base, code: "S21", content: "Chỉ có ở bản sao" });
      const orig = await loadCriteriaSet(tx, set.id);
      expect(orig.criteria).toHaveLength(3);
      expect(orig.criteria[0]!.content).toBe("Tiêu chí thử 1");
      await expect(cloneCriteriaSet(tx, coord, set.id, { versionLabel: "TEST-2" })).rejects.toThrow(/đã có phiên bản/);
    });
  });

  it("chỉ Ban Điều phối quản lý và khóa bộ tiêu chí", async () => {
    await inRollback(async (tx) => {
      const { set } = await draftWith(tx);
      const focal = await makeActor(tx, ["unit_focal"], "K-NHIET");
      const admin = await makeActor(tx, ["admin"]);
      await expect(lockCriteriaSet(tx, focal, set.id)).rejects.toThrow(ForbiddenError);
      await expect(createCriterion(tx, admin, set.id, { ...base, code: "S21", content: "Quản trị thêm" })).rejects.toThrow(
        ForbiddenError,
      );
    });
  });

  it("mã trùng, mã sai dạng bị từ chối; nhóm S suy ra từ mã; sắp xếp trong nhóm", async () => {
    await inRollback(async (tx) => {
      const { coord, set } = await draftWith(tx);
      await expect(createCriterion(tx, coord, set.id, { ...base, code: "S11", content: "Trùng mã" })).rejects.toThrow(/đã có/);
      await expect(createCriterion(tx, coord, set.id, { ...base, code: "X1", content: "Sai mã" })).rejects.toThrow();
      const { criterion } = await createCriterion(tx, coord, set.id, { ...base, code: "S53", content: "So với kỳ trước", comparesPrevious: "on" });
      expect(criterion.group).toBe("S5");
      expect(criterion.comparesPrevious).toBe(true);
      const s1 = (await loadCriteriaSet(tx, set.id)).criteria.filter((c) => c.group === "S1");
      await reorderCriteria(tx, coord, set.id, "S1", [s1[2]!.id, s1[0]!.id, s1[1]!.id]);
      const after = (await loadCriteriaSet(tx, set.id)).criteria.filter((c) => c.group === "S1").map((c) => c.code);
      expect(after).toEqual(["S13", "S11", "S12"]);
      await expect(reorderCriteria(tx, coord, set.id, "S1", [s1[0]!.id])).rejects.toThrow(/không khớp/);
    });
  });

  it("BR-09 cảnh báo khi vượt 40 tiêu chí nhưng vẫn cho thêm", async () => {
    await inRollback(async (tx) => {
      const { coord, set } = await draftWith(tx, 0);
      let warnings: string[] = [];
      for (let i = 0; i < 41; i++) {
        const g = (i % 5) + 1;
        const r = await createCriterion(tx, coord, set.id, { ...base, code: `S${g}${10 + Math.floor(i / 5)}`, content: `Tiêu chí ${i}` });
        warnings = r.warnings;
      }
      expect(warnings[0]).toMatch(/BR-09/);
    });
  });

  it("importer đọc fixture: bỏ sheet Tổng hợp, đếm đúng, suy luận nhóm, severity và so với kỳ trước", async () => {
    const parsed = await parseCriteriaWorkbook(await readFile(FIXTURE));
    expect(parsed.skipped).toEqual(["Tổng hợp"]);
    expect(parsed.sheets.map((s) => [s.areaTypeCode, s.criteria.length])).toEqual([
      ["CLASSROOM", 6],
      ["WORKSHOP", 4],
    ]);
    const cls = parsed.sheets[0]!;
    expect(cls.criteria.map((c) => `${c.code}:${c.group}`)).toEqual(["S11:S1", "S12:S1", "S21:S2", "S31:S3", "S53:S5", "S54:S5"]);
    expect(cls.criteria.filter((c) => c.comparesPrevious).map((c) => c.code)).toEqual(["S53", "S54"]);
    expect(cls.criteria.find((c) => c.code === "S21")!.severity).toBe("safety");
    expect(cls.criteria.find((c) => c.code === "S31")!.maxScore).toBe(4);
    expect(cls.criteria.find((c) => c.code === "S12")!.weight).toBe(1.5);
    expect(cls.warnings.some((w) => w.includes("kỳ vọng 16"))).toBe(true);
    const ws = parsed.sheets[1]!;
    expect(ws.criteria.filter((c) => c.severity === "safety").map((c) => c.code)).toEqual(["S24", "S52"]);
    expect(ws.warnings.some((w) => w.includes("S44") && w.includes("trọng số"))).toBe(true);
    expect(cls.criteria.some((c) => c.content.includes("không được import"))).toBe(false);

    await inRollback(async (tx) => {
      const dry = await importParsedCriteria(tx, parsed, { versionLabel: "FIX-1", userId: null, dryRun: true });
      expect(dry.every((r) => r.criteriaSetId === null)).toBe(true);
      expect(await tx.query.criteriaSets.findFirst({ where: eq(criteriaSets.versionLabel, "FIX-1") })).toBeUndefined();
      const report = await importParsedCriteria(tx, parsed, { versionLabel: "FIX-1", userId: null });
      expect(report.map((r) => r.count)).toEqual([6, 4]);
      const set = await loadCriteriaSet(tx, report[0]!.criteriaSetId!);
      expect(set.set.status).toBe("draft");
      expect(set.criteria).toHaveLength(6);
      await expect(importParsedCriteria(tx, parsed, { versionLabel: "FIX-1", userId: null })).rejects.toThrow(/đã có phiên bản/);
    });
  });

  it("seed placeholder tạo đúng 152 tiêu chí DỮ LIỆU MẪU, chạy lại không nhân đôi", async () => {
    await inRollback(async (tx) => {
      expect(await seedDemoCriteria(tx, null)).toBe(152);
      expect(await seedDemoCriteria(tx, null)).toBe(0);
      const sets = await tx.select().from(criteriaSets).where(eq(criteriaSets.versionLabel, DEMO_CRITERIA_VERSION));
      expect(sets).toHaveLength(9);
      expect(sets.every((s) => s.isDemo && s.status === "draft")).toBe(true);
      const [r] = await tx
        .select({ n: count() })
        .from(criteria)
        .innerJoin(criteriaSets, eq(criteria.criteriaSetId, criteriaSets.id))
        .where(eq(criteriaSets.versionLabel, DEMO_CRITERIA_VERSION));
      expect(r!.n).toBe(152);
    });
  });
});
