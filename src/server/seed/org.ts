// Dữ liệu cấu hình thật (docs/09 mục 1-3) và ma trận quyền (docs/05). Idempotent: upsert theo code.
import { and, eq, notInArray, sql } from "drizzle-orm";
import { ROLE_CODES, roleLabels, type RiskLevel, type UnitType } from "@/lib/labels";
import type { DbOrTx } from "@/server/db";
import { areas, areaTypes, permissions, rolePermissions, roles, units } from "@/server/db/schema";
import { PERMISSIONS, PERMISSION_CODES, ROLE_MATRIX } from "@/server/authz/permissions";

export const AREA_TYPES: {
  code: string;
  name: string;
  riskLevel: RiskLevel;
  isPublicSpace: boolean;
  peerGroup: string;
  expected: number;
}[] = [
  { code: "CLASSROOM", name: "Phòng học lý thuyết", riskLevel: "normal", isPublicSpace: false, peerGroup: "classroom", expected: 16 },
  { code: "LAB_IT", name: "Lab CNTT", riskLevel: "normal", isPublicSpace: false, peerGroup: "lab", expected: 16 },
  { code: "WORKSHOP", name: "Xưởng thực hành", riskLevel: "high", isPublicSpace: false, peerGroup: "workshop", expected: 20 },
  { code: "OFFICE", name: "Phòng làm việc", riskLevel: "normal", isPublicSpace: false, peerGroup: "office", expected: 16 },
  { code: "LAB_CHEM", name: "Phòng thí nghiệm", riskLevel: "high", isPublicSpace: false, peerGroup: "lab", expected: 16 },
  { code: "STORAGE", name: "Kho vật tư", riskLevel: "normal", isPublicSpace: false, peerGroup: "storage", expected: 20 },
  { code: "PUBLIC", name: "Khu vực công cộng", riskLevel: "normal", isPublicSpace: true, peerGroup: "public", expected: 16 },
  { code: "LAB_BEAUTY", name: "Lab chăm sóc sắc đẹp", riskLevel: "normal", isPublicSpace: false, peerGroup: "lab", expected: 16 },
  { code: "SPORT", name: "Sân thể chất", riskLevel: "normal", isPublicSpace: false, peerGroup: "sport", expected: 16 },
];

export const UNITS: { code: string; name: string; type: UnitType }[] = [
  { code: "K-CNTT", name: "Khoa Công nghệ thông tin - Kinh tế số", type: "faculty" },
  { code: "K-DIEN", name: "Khoa Điện", type: "faculty" },
  { code: "K-OTO", name: "Khoa Ô tô", type: "faculty" },
  { code: "K-NHIET", name: "Khoa Nhiệt", type: "faculty" },
  { code: "K-CB", name: "Khoa Cơ bản", type: "faculty" },
  { code: "P-DT", name: "Phòng Đào tạo", type: "office" },
  { code: "P-HC", name: "Phòng Hành chính", type: "office" },
  { code: "TT-TS", name: "Trung tâm Tuyển sinh", type: "center" },
  { code: "P-QTDT", name: "Phòng Quản trị Đầu tư", type: "office" },
];

export const AREAS: { code: string; unit: string; name: string; type: string; notes?: string }[] = [
  { code: "K-CNTT-LABIT", unit: "K-CNTT", name: "Phòng thực hành máy tính", type: "LAB_IT", notes: "Seed 1 bản ghi, Ban Điều phối tách thành từng phòng sau." },
  { code: "K-CNTT-LABBEAUTY", unit: "K-CNTT", name: "Lab chăm sóc sắc đẹp", type: "LAB_BEAUTY" },
  { code: "K-CNTT-VP", unit: "K-CNTT", name: "Văn phòng khoa", type: "OFFICE" },
  { code: "K-DIEN-XUONG", unit: "K-DIEN", name: "Xưởng thực hành Điện", type: "WORKSHOP" },
  { code: "K-DIEN-VP", unit: "K-DIEN", name: "Văn phòng khoa", type: "OFFICE" },
  { code: "K-OTO-XUONG", unit: "K-OTO", name: "Xưởng thực hành Ô tô", type: "WORKSHOP", notes: "Gầm xe, dầu nhớt, lốp, ắc quy." },
  { code: "K-OTO-VP", unit: "K-OTO", name: "Văn phòng khoa", type: "OFFICE" },
  { code: "K-NHIET-XUONG", unit: "K-NHIET", name: "Xưởng thực hành Nhiệt", type: "WORKSHOP" },
  { code: "K-NHIET-HOA", unit: "K-NHIET", name: "Phòng thí nghiệm Hóa", type: "LAB_CHEM" },
  { code: "K-NHIET-VP", unit: "K-NHIET", name: "Văn phòng khoa", type: "OFFICE" },
  { code: "K-CB-VP", unit: "K-CB", name: "Văn phòng khoa", type: "OFFICE" },
  { code: "K-CB-SAN", unit: "K-CB", name: "Sân học thể chất", type: "SPORT" },
  { code: "P-DT-VP", unit: "P-DT", name: "Văn phòng phòng", type: "OFFICE" },
  { code: "P-HC-VP", unit: "P-HC", name: "Văn phòng phòng", type: "OFFICE" },
  { code: "TT-TS-VP", unit: "TT-TS", name: "Văn phòng trung tâm", type: "OFFICE" },
  { code: "P-QTDT-VP", unit: "P-QTDT", name: "Văn phòng phòng", type: "OFFICE" },
  { code: "P-QTDT-KHO", unit: "P-QTDT", name: "Kho vật tư", type: "STORAGE" },
  { code: "P-QTDT-GD", unit: "P-QTDT", name: "Giảng đường", type: "CLASSROOM", notes: "Dùng checklist Phòng học lý thuyết." },
  { code: "P-QTDT-WC", unit: "P-QTDT", name: "Phòng vệ sinh", type: "PUBLIC" },
  { code: "P-QTDT-HL", unit: "P-QTDT", name: "Hành lang", type: "PUBLIC" },
  { code: "P-QTDT-CT", unit: "P-QTDT", name: "Cầu thang", type: "PUBLIC" },
  { code: "P-QTDT-NX", unit: "P-QTDT", name: "Nhà xe", type: "PUBLIC" },
  { code: "P-QTDT-SAN", unit: "P-QTDT", name: "Sân trường", type: "PUBLIC" },
];

export async function seedRbac(conn: DbOrTx): Promise<void> {
  for (const code of ROLE_CODES) {
    await conn
      .insert(roles)
      .values({ code, name: roleLabels[code] })
      .onConflictDoUpdate({ target: roles.code, set: { name: roleLabels[code] } });
  }
  for (const code of PERMISSION_CODES) {
    const p = PERMISSIONS[code];
    await conn
      .insert(permissions)
      .values({ code, name: p.name, scope: p.scope })
      .onConflictDoUpdate({ target: permissions.code, set: { name: p.name, scope: p.scope } });
  }
  const roleIds = new Map((await conn.select().from(roles)).map((r) => [r.code, r.id]));
  const permIds = new Map((await conn.select().from(permissions)).map((p) => [p.code, p.id]));
  for (const code of ROLE_CODES) {
    const roleId = roleIds.get(code)!;
    const entries = Object.entries(ROLE_MATRIX[code]);
    const keep: string[] = [];
    for (const [perm, scope] of entries) {
      const permissionId = permIds.get(perm)!;
      keep.push(permissionId);
      await conn
        .insert(rolePermissions)
        .values({ roleId, permissionId, scope })
        .onConflictDoUpdate({ target: [rolePermissions.roleId, rolePermissions.permissionId], set: { scope } });
    }
    // Ma trận là nguồn chuẩn: gỡ quyền không còn trong ma trận.
    await conn
      .delete(rolePermissions)
      .where(and(eq(rolePermissions.roleId, roleId), keep.length ? notInArray(rolePermissions.permissionId, keep) : sql`true`));
  }
}

export async function seedOrg(conn: DbOrTx): Promise<void> {
  for (const t of AREA_TYPES) {
    const v = {
      name: t.name,
      riskLevel: t.riskLevel,
      isPublicSpace: t.isPublicSpace,
      peerGroup: t.peerGroup,
      expectedCriteriaCount: t.expected,
    };
    await conn.insert(areaTypes).values({ code: t.code, ...v }).onConflictDoUpdate({ target: areaTypes.code, set: v });
  }
  for (const u of UNITS) {
    await conn
      .insert(units)
      .values(u)
      .onConflictDoUpdate({ target: units.code, set: { name: u.name, type: u.type } });
  }
  const typeIds = new Map((await conn.select().from(areaTypes)).map((r) => [r.code, r.id]));
  const unitIds = new Map((await conn.select().from(units)).map((r) => [r.code, r.id]));
  for (const a of AREAS) {
    // Chỉ thêm khi chưa có: không ghi đè chỉnh sửa của Ban Điều phối.
    await conn
      .insert(areas)
      .values({
        code: a.code,
        name: a.name,
        unitId: unitIds.get(a.unit)!,
        areaTypeId: typeIds.get(a.type)!,
        notes: a.notes ?? null,
      })
      .onConflictDoNothing({ target: areas.code });
  }
}
