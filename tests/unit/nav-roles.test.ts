import { describe, expect, it } from "vitest";
import { ROLE_CODES, type RoleCode } from "@/lib/labels";
import { filterNav } from "@/lib/nav";
import { permissionsForRoles } from "@/server/authz/permissions";
import { can, orgViewScope } from "@/server/authz/authorize";

const menuOf = (role: RoleCode) =>
  filterNav(permissionsForRoles([role]))
    .flatMap((g) => g.items)
    .map((i) => i.href);

describe("Menu theo 7 vai trò (docs/05, P01)", () => {
  it("mỗi vai trò thấy đúng các mục", () => {
    const expected: Record<RoleCode, string[]> = {
      admin: ["/", "/alerts", "/guides", "/training", "/units", "/areas", "/config-warnings", "/account", "/admin/users", "/admin/settings", "/audit"],
      coordinator: ["/", "/self-assessments", "/inspections", "/corrective", "/red-tags", "/forecast", "/reports", "/alerts", "/cycles", "/plans", "/guides", "/training", "/units", "/areas", "/config-warnings", "/criteria", "/account", "/audit"],
      unit_head: ["/", "/self-assessments", "/inspections", "/corrective", "/red-tags", "/forecast", "/reports", "/alerts", "/plans", "/daily-log", "/guides", "/training", "/units", "/areas", "/config-warnings", "/account"],
      unit_focal: ["/", "/self-assessments", "/inspections", "/corrective", "/red-tags", "/forecast", "/reports", "/alerts", "/plans", "/daily-log", "/guides", "/training", "/units", "/areas", "/config-warnings", "/account"],
      auditor: ["/", "/inspections", "/corrective", "/alerts", "/guides", "/training", "/account"],
      member: ["/", "/self-assessments", "/inspections", "/corrective", "/red-tags", "/forecast", "/alerts", "/daily-log", "/guides", "/training", "/units", "/areas", "/account"],
      leadership: ["/", "/self-assessments", "/inspections", "/corrective", "/red-tags", "/forecast", "/reports", "/alerts", "/cycles", "/plans", "/guides", "/training", "/units", "/areas", "/account"],
    };
    for (const r of ROLE_CODES) expect(menuOf(r), r).toEqual(expected[r]);
  });

  it("người nhiều vai trò được hợp quyền, giữ phạm vi rộng nhất", () => {
    const p = permissionsForRoles(["unit_focal", "coordinator"]);
    expect(p.get("areas.assign_responsible")).toBe("global");
    expect(p.get("self_assessment.edit")).toBe("unit");
  });

  it("◐ theo đơn vị: chỉ đúng đơn vị của mình", () => {
    const focal = { id: "u1", unitId: "A", perms: permissionsForRoles(["unit_focal"]) };
    expect(can(focal, "areas.assign_responsible", { unitId: "A" })).toBe(true);
    expect(can(focal, "areas.assign_responsible", { unitId: "B" })).toBe(false);
    expect(can(focal, "units.manage")).toBe(false);
    expect(orgViewScope(focal)).toBe("unit");
    const auditor = { id: "u2", unitId: "A", perms: permissionsForRoles(["auditor"]) };
    expect(can(auditor, "inspections.score", { assigned: true })).toBe(true);
    expect(can(auditor, "inspections.score", { assigned: false })).toBe(false);
    expect(orgViewScope(auditor)).toBe("none");
    const lead = { id: "u3", unitId: null, perms: permissionsForRoles(["leadership"]) };
    expect(orgViewScope(lead)).toBe("global");
  });
});
