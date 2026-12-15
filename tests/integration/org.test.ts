import { and, desc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/lib/errors";
import { db } from "@/server/db";
import { areaAssignments, areaTypes, areas, auditLogs, permissions, rolePermissions, roles, units } from "@/server/db/schema";
import { ROLE_MATRIX } from "@/server/authz/permissions";
import {
  assignResponsible,
  configWarnings,
  createArea,
  getArea,
  listAreas,
  responsibleOn,
  updateArea,
} from "@/server/services/areas";
import { setUserRoles } from "@/server/services/roles";
import { updateSetting } from "@/server/services/settings-admin";
import { updateUnit } from "@/server/services/units";
import { areaByCode, areaTypeId, inRollback, makeActor, unitId } from "./helpers";

describe("P01 seed cấu hình (docs/09)", () => {
  it("tạo đúng 9 đơn vị, 9 loại khu vực, khu vực khởi tạo và 5 khu vực công cộng của P-QTDT", async () => {
    const u = await db.select().from(units);
    expect(u.map((x) => x.code).sort()).toEqual(
      ["K-CB", "K-CNTT", "K-DIEN", "K-NHIET", "K-OTO", "P-DT", "P-HC", "P-QTDT", "TT-TS"].sort(),
    );
    const t = await db.select().from(areaTypes);
    expect(t).toHaveLength(9);
    expect(t.reduce((s, x) => s + (x.expectedCriteriaCount ?? 0), 0)).toBe(152);
    expect(t.find((x) => x.code === "PUBLIC")?.isPublicSpace).toBe(true);
    expect(t.filter((x) => x.riskLevel === "high").map((x) => x.code).sort()).toEqual(["LAB_CHEM", "WORKSHOP"]);
    const a = await db.select().from(areas);
    expect(a).toHaveLength(23);
    const qtdt = await unitId(db, "P-QTDT");
    const pub = await areaTypeId(db, "PUBLIC");
    expect(a.filter((x) => x.unitId === qtdt && x.areaTypeId === pub)).toHaveLength(5);
  });

  it("ma trận quyền trong DB khớp docs/05 cho cả 7 vai trò", async () => {
    const rows = await db
      .select({ role: roles.code, perm: permissions.code, scope: rolePermissions.scope })
      .from(rolePermissions)
      .innerJoin(roles, eq(roles.id, rolePermissions.roleId))
      .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId));
    for (const [role, perms] of Object.entries(ROLE_MATRIX)) {
      const got = Object.fromEntries(rows.filter((r) => r.role === role).map((r) => [r.perm, r.scope]));
      expect(got).toEqual(perms);
    }
    // admin không chấm điểm, không xem dashboard đơn vị
    expect(ROLE_MATRIX.admin["inspections.score"]).toBeUndefined();
  });

  it("seed idempotent: chạy lại không nhân đôi dữ liệu", async () => {
    const { seedBase } = await import("@/server/seed/base");
    await seedBase(db);
    expect(await db.$count(units)).toBe(9);
    expect(await db.$count(areas)).toBe(23);
    expect(await db.$count(roles)).toBe(7);
  });
});

describe("P01 khu vực và người phụ trách", () => {
  it("điều phối đổi được đơn vị quản lý của khu vực gán tạm, có audit; đơn vị không tồn tại bị từ chối", async () => {
    await inRollback(async (tx) => {
      const coord = await makeActor(tx, ["coordinator"], "P-QTDT");
      const area = await areaByCode(tx, "P-QTDT-KHO");
      const cntt = await unitId(tx, "K-CNTT");
      const input = { name: area.name, areaTypeId: area.areaTypeId, notes: "", isActive: true };
      const after = await updateArea(tx, coord, area.id, { ...input, unitId: cntt });
      expect(after?.unitId).toBe(cntt);
      const log = await tx.query.auditLogs.findFirst({
        where: and(eq(auditLogs.auditableId, area.id), eq(auditLogs.action, "update")),
        orderBy: desc(auditLogs.createdAt),
      });
      expect((log?.before as { unitId: string }).unitId).toBe(area.unitId);
      const kept = await updateArea(tx, coord, area.id, { ...input, unitId: "" });
      expect(kept?.unitId).toBe(cntt);
      await expect(updateArea(tx, coord, area.id, { ...input, unitId: "00000000-0000-4000-8000-000000000000" })).rejects.toThrow(
        ValidationError,
      );
    });
  });

  it("không tạo được khu vực công cộng khi thiếu người phụ trách", async () => {
    await inRollback(async (tx) => {
      const coord = await makeActor(tx, ["coordinator"], "P-QTDT");
      const base = { code: "P-QTDT-TEST1", name: "Sảnh tầng 1", unitId: await unitId(tx, "P-QTDT"), areaTypeId: await areaTypeId(tx, "PUBLIC") };
      await expect(createArea(tx, coord, base)).rejects.toThrow(ValidationError);
      await expect(createArea(tx, coord, base)).rejects.toThrow("bắt buộc có người phụ trách");
      const staff = await makeActor(tx, ["member"], "P-QTDT", "Nhân viên P-QTDT");
      const a = await createArea(tx, coord, { ...base, responsibleUserId: staff.id, effectiveFrom: "2026-12-01" });
      expect((await responsibleOn(tx, a.id, "2026-12-14"))?.id).toBe(staff.id);
    });
  });

  it("lịch sử người phụ trách đúng theo ngày; đổi người đóng bản ghi cũ bằng effective_to", async () => {
    await inRollback(async (tx) => {
      const coord = await makeActor(tx, ["coordinator"], "P-QTDT");
      const a1 = await makeActor(tx, ["member"], "K-NHIET", "Người A");
      const b1 = await makeActor(tx, ["member"], "K-NHIET", "Người B");
      const area = await areaByCode(tx, "K-NHIET-XUONG");
      await assignResponsible(tx, coord, { areaId: area.id, userId: a1.id, effectiveFrom: "2026-01-01" });
      await assignResponsible(tx, coord, { areaId: area.id, userId: b1.id, effectiveFrom: "2026-03-01" });
      expect(await responsibleOn(tx, area.id, "2025-12-31")).toBeNull();
      expect((await responsibleOn(tx, area.id, "2026-01-01"))?.name).toBe("Người A");
      expect((await responsibleOn(tx, area.id, "2026-02-28"))?.name).toBe("Người A");
      expect((await responsibleOn(tx, area.id, "2026-03-01"))?.name).toBe("Người B");
      expect((await responsibleOn(tx, area.id, "2027-06-01"))?.name).toBe("Người B");
      const hist = await tx
        .select()
        .from(areaAssignments)
        .where(eq(areaAssignments.areaId, area.id))
        .orderBy(desc(areaAssignments.effectiveFrom));
      expect(hist.map((h) => [h.effectiveFrom, h.effectiveTo])).toEqual([
        ["2026-03-01", null],
        ["2026-01-01", "2026-02-28"],
      ]);
      // không chèn ngược ngày vào giữa lịch sử
      await expect(assignResponsible(tx, coord, { areaId: area.id, userId: a1.id, effectiveFrom: "2026-02-01" })).rejects.toThrow(
        ValidationError,
      );
      // giao lại cho người đang phụ trách bị từ chối
      await expect(assignResponsible(tx, coord, { areaId: area.id, userId: b1.id, effectiveFrom: "2026-05-01" })).rejects.toThrow(
        "đang phụ trách",
      );
      const audits = await tx.select().from(auditLogs).where(eq(auditLogs.auditableType, "area_assignment"));
      expect(audits.length).toBeGreaterThanOrEqual(3);
    });
  });

  it("đầu mối đơn vị A không xem được khu vực đơn vị B (403) và chỉ thấy khu vực đơn vị mình", async () => {
    await inRollback(async (tx) => {
      const focal = await makeActor(tx, ["unit_focal"], "K-NHIET");
      const other = await areaByCode(tx, "K-DIEN-XUONG");
      const own = await areaByCode(tx, "K-NHIET-HOA");
      await expect(getArea(tx, focal, other.id)).rejects.toThrow(ForbiddenError);
      expect((await getArea(tx, focal, own.id)).id).toBe(own.id);
      const list = await listAreas(tx, focal);
      expect(list.length).toBe(3);
      expect(new Set(list.map((a) => a.unitCode))).toEqual(new Set(["K-NHIET"]));
      // kiểm tra viên không có quyền ◐ theo đơn vị: không thấy khu vực nào ở P01
      const auditor = await makeActor(tx, ["auditor"], "K-DIEN");
      expect(await listAreas(tx, auditor)).toHaveLength(0);
      // lãnh đạo xem toàn trường
      const lead = await makeActor(tx, ["leadership"]);
      expect((await listAreas(tx, lead)).length).toBe(23);
    });
  });

  it("đầu mối chỉ đổi người phụ trách trong đơn vị mình, cho người thuộc đơn vị mình", async () => {
    await inRollback(async (tx) => {
      const focal = await makeActor(tx, ["unit_focal"], "K-NHIET");
      const staff = await makeActor(tx, ["member"], "K-NHIET");
      const outsider = await makeActor(tx, ["member"], "K-DIEN");
      const own = await areaByCode(tx, "K-NHIET-VP");
      const other = await areaByCode(tx, "K-DIEN-VP");
      await assignResponsible(tx, focal, { areaId: own.id, userId: staff.id, effectiveFrom: "2026-12-01" });
      await expect(
        assignResponsible(tx, focal, { areaId: other.id, userId: outsider.id, effectiveFrom: "2026-12-01" }),
      ).rejects.toThrow(ForbiddenError);
      await expect(
        assignResponsible(tx, focal, { areaId: own.id, userId: outsider.id, effectiveFrom: "2026-12-10" }),
      ).rejects.toThrow("thuộc đơn vị");
      // thành viên không có quyền gán
      await expect(
        assignResponsible(tx, staff, { areaId: own.id, userId: staff.id, effectiveFrom: "2026-12-20" }),
      ).rejects.toThrow(ForbiddenError);
    });
  });

  it("cảnh báo cấu hình: khu vực thiếu người phụ trách và người phụ trách quá số khu vực", async () => {
    await inRollback(async (tx) => {
      const coord = await makeActor(tx, ["coordinator"], "P-QTDT");
      const w0 = await configWarnings(tx, coord, "2026-12-14");
      expect(w0.missing.filter((m) => m.isPublicSpace)).toHaveLength(5);
      await updateSetting(tx, coord as never, "max_areas_per_person", 2).catch(() => undefined); // coordinator không có quyền
      const admin = await makeActor(tx, ["admin"]);
      await updateSetting(tx, admin, "max_areas_per_person", 2);
      const busy = await makeActor(tx, ["member"], "P-QTDT", "Người bận");
      for (const code of ["P-QTDT-WC", "P-QTDT-HL", "P-QTDT-CT"]) {
        const a = await areaByCode(tx, code);
        await assignResponsible(tx, coord, { areaId: a.id, userId: busy.id, effectiveFrom: "2026-12-01" });
      }
      const w1 = await configWarnings(tx, coord, "2026-12-14");
      expect(w1.missing.filter((m) => m.isPublicSpace)).toHaveLength(2);
      expect(w1.overloaded.map((o) => [o.name, Number(o.total)])).toEqual([["Người bận", 3]]);
    });
  });
});

describe("P01 audit vai trò, tham số, đơn vị (BR-34)", () => {
  it("đổi vai trò ghi role_change với danh sách trước/sau; cảnh báo admin + coordinator", async () => {
    await inRollback(async (tx) => {
      const admin = await makeActor(tx, ["admin"]);
      const u = await makeActor(tx, ["member"], "K-CB");
      const r = await setUserRoles(tx, admin.id, u.id, ["admin", "coordinator"]);
      expect(r.warnings).toHaveLength(1);
      const [log] = await tx
        .select()
        .from(auditLogs)
        .where(and(eq(auditLogs.auditableId, u.id), eq(auditLogs.action, "role_change")));
      expect(log?.before).toEqual({ roles: ["member"] });
      expect(log?.after).toEqual({ roles: ["admin", "coordinator"] });
      expect(log?.userId).toBe(admin.id);
    });
  });

  it("đổi tham số ghi setting_change với giá trị trước/sau; giá trị sai bị từ chối; chỉ admin được đổi", async () => {
    await inRollback(async (tx) => {
      const admin = await makeActor(tx, ["admin"]);
      const coord = await makeActor(tx, ["coordinator"]);
      await expect(updateSetting(tx, coord, "large_gap_total", 12)).rejects.toThrow(ForbiddenError);
      await expect(
        updateSetting(tx, admin, "classification_thresholds", { excellent: 70, good: 75, pass: 60 }),
      ).rejects.toThrow("giảm dần");
      await updateSetting(tx, admin, "red_tag_review_days", 30);
      const [log] = await tx
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.action, "setting_change"))
        .orderBy(desc(auditLogs.createdAt))
        .limit(1);
      expect(log?.before).toEqual({ key: "red_tag_review_days", value: null });
      expect(log?.after).toEqual({ key: "red_tag_review_days", value: 30 });
    });
  });

  it("gán trưởng đơn vị chưa có vai trò thì cảnh báo, không tự cấp quyền; người ngoài đơn vị bị từ chối", async () => {
    await inRollback(async (tx) => {
      const coord = await makeActor(tx, ["coordinator"]);
      const nhiet = await unitId(tx, "K-NHIET");
      const person = await makeActor(tx, ["member"], "K-NHIET", "Giảng viên Nhiệt");
      const outsider = await makeActor(tx, ["member"], "K-DIEN");
      const r = await updateUnit(tx, coord, nhiet, { name: "Khoa Nhiệt", type: "faculty", isActive: true, headUserId: person.id });
      expect(r.warnings[0]).toContain("chưa có vai trò Trưởng đơn vị");
      await expect(
        updateUnit(tx, coord, nhiet, { name: "Khoa Nhiệt", type: "faculty", isActive: true, headUserId: outsider.id }),
      ).rejects.toThrow("không thuộc đơn vị");
      const focal = await makeActor(tx, ["unit_focal"], "K-NHIET");
      await expect(updateUnit(tx, focal, nhiet, { name: "X", type: "faculty", isActive: true })).rejects.toThrow(ForbiddenError);
    });
  });
});
