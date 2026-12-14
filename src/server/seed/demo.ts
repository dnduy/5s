import { eq } from "drizzle-orm";
import type { DbOrTx } from "@/server/db";
import { units, user } from "@/server/db/schema";
import { grantRoleByCode } from "@/server/services/roles";
import { createUserWithPassword } from "@/server/services/user-accounts";
import { seedDemoCriteria } from "./demo-criteria";
import { seedDemoAssessments } from "./demo-assessments";
import { seedDemoInspections } from "./demo-inspections";
import { seedDemoCycle } from "./demo-cycle";
import { seedDemoCorrective } from "./demo-corrective";
import { seedDemoRedTags } from "./demo-red-tags";
import { publishGuideSkeletonForDemo } from "./guides";
import { seedDemoHistory } from "./demo-history";
import { seedDemoTraining } from "./training";

export const DEMO_PASSWORD = "password";

/** Tài khoản mẫu 7 vai trò (docs/09 mục 5). Chỉ chạy khi APP_DEMO=true, không bao giờ ở production. */
export const DEMO_ACCOUNTS = [
  { email: "admin@demo.local", name: "Quản trị hệ thống (mẫu)", role: "admin", unit: null },
  { email: "dieuphoi@demo.local", name: "Ban Điều phối 5S (mẫu)", role: "coordinator", unit: "P-QTDT" },
  { email: "truongkhoa.nhiet@demo.local", name: "Trưởng khoa Nhiệt (mẫu)", role: "unit_head", unit: "K-NHIET" },
  { email: "daumoi.nhiet@demo.local", name: "Đầu mối 5S Khoa Nhiệt (mẫu)", role: "unit_focal", unit: "K-NHIET" },
  { email: "kiemtravien@demo.local", name: "Kiểm tra viên nội bộ (mẫu)", role: "auditor", unit: "K-DIEN" },
  { email: "thanhvien@demo.local", name: "Thành viên Khoa Nhiệt (mẫu)", role: "member", unit: "K-NHIET" },
  { email: "lanhdao@demo.local", name: "Lãnh đạo nhà trường (mẫu)", role: "leadership", unit: null },
] as const;

/** DỮ LIỆU MẪU (APP_DEMO=true). Các giai đoạn sau bổ sung kỳ, điểm, việc khắc phục mẫu. */
export async function seedDemo(conn: DbOrTx): Promise<void> {
  const unitIds = new Map((await conn.select({ id: units.id, code: units.code }).from(units)).map((u) => [u.code, u.id]));
  const ids = new Map<string, string>();
  for (const a of DEMO_ACCOUNTS) {
    const unitId = a.unit ? (unitIds.get(a.unit) ?? null) : null;
    const { id } = await createUserWithPassword(conn, {
      email: a.email,
      name: a.name,
      password: DEMO_PASSWORD,
      mustChangePassword: true,
      unitId,
      isDemo: true,
    });
    await conn.update(user).set({ unitId }).where(eq(user.id, id));
    await grantRoleByCode(conn, id, a.role);
    ids.set(a.role, id);
  }
  // Khoa Nhiệt: gán trưởng đơn vị và đầu mối 5S mẫu.
  const nhiet = unitIds.get("K-NHIET");
  if (nhiet)
    await conn
      .update(units)
      .set({ headUserId: ids.get("unit_head")!, coordinatorUserId: ids.get("unit_focal")! })
      .where(eq(units.id, nhiet));
  // P09: xuất bản nội dung khung hướng dẫn để chạy thử.
  await publishGuideSkeletonForDemo(conn);
  // P10: câu hỏi giả và lượt học mẫu; kiểm tra viên mẫu hoàn thành khóa Kiểm tra viên nội bộ (BR-24).
  await seedDemoTraining(conn, Object.fromEntries(ids));
  // P02: 9 bộ tiêu chí giả, 152 tiêu chí, nhãn [DỮ LIỆU MẪU].
  await seedDemoCriteria(conn, ids.get("coordinator") ?? null);
  // P08: 6 kỳ tháng đã đóng (điểm, xếp hạng, xu hướng). Chạy trước kỳ đang mở.
  await seedDemoHistory(conn, { coordinator: ids.get("coordinator"), unit_focal: ids.get("unit_focal"), auditor: ids.get("auditor") });
  // P03: chu kỳ mẫu đang mở, kế hoạch Khoa Nhiệt chờ duyệt, nhật ký 5 phút.
  await seedDemoCycle(conn, {
    coordinator: ids.get("coordinator"),
    unit_focal: ids.get("unit_focal"),
    member: ids.get("member"),
  });
  // P04: ba phiếu tự đánh giá Khoa Nhiệt (đã duyệt, chờ duyệt, đang chấm).
  await seedDemoAssessments(conn, {
    coordinator: ids.get("coordinator"),
    unit_head: ids.get("unit_head"),
    unit_focal: ids.get("unit_focal"),
  });
  // P05: đợt kiểm tra định kỳ Khoa Nhiệt, Văn phòng đã công bố và có ý kiến phản hồi.
  await seedDemoInspections(conn, {
    coordinator: ids.get("coordinator"),
    auditor: ids.get("auditor"),
    unit_focal: ids.get("unit_focal"),
  });
  // P06: xưởng Khoa Nhiệt bị chấm thấp, sinh việc khắc phục ở đủ trạng thái và cảnh báo.
  await seedDemoCorrective(conn, {
    coordinator: ids.get("coordinator"),
    auditor: ids.get("auditor"),
    unit_focal: ids.get("unit_focal"),
  });
  // P07: thẻ đỏ mẫu ở Khoa Nhiệt (mới dán, chờ quyết định, đã loại bỏ).
  await seedDemoRedTags(conn, { unit_focal: ids.get("unit_focal"), unit_head: ids.get("unit_head") });
}
