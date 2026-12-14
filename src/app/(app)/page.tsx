import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { SchoolDashboardView } from "@/components/dashboard/school-dashboard";
import { UnitDashboardView } from "@/components/dashboard/unit-dashboard";
import { todayVN } from "@/lib/dates";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { hasPerm } from "@/server/authz/authorize";
import { schoolDashboard, unitDashboard } from "@/server/services/dashboard";

export const metadata = { title: "Tổng quan" };

/** Trang chủ theo vai trò (docs/06 mục 2). */
export default async function HomePage() {
  const actor = await requireActor();
  const today = todayVN();
  if (hasPerm(actor, "dashboard.school")) {
    const d = await schoolDashboard(db, actor, today);
    return (
      <>
        <PageHeader title="Tổng quan toàn trường" sub={`Xin chào ${actor.name}`} />
        <SchoolDashboardView d={d} today={today} />
      </>
    );
  }
  if (actor.unitId && hasPerm(actor, "dashboard.unit")) {
    const d = await unitDashboard(db, actor, today);
    return (
      <>
        <PageHeader title={`Tổng quan ${d.unit?.name ?? "đơn vị"}`} sub={`Xin chào ${actor.name}`} />
        <UnitDashboardView d={d} today={today} />
      </>
    );
  }
  const links: [string, string, string][] = [];
  if (hasPerm(actor, "inspections.score")) links.push(["/inspections", "Phiếu kiểm tra được phân công", "Chấm điểm, chụp ảnh minh chứng, công bố kết quả."]);
  if (hasPerm(actor, "corrective.verify_close")) links.push(["/corrective?view=waiting", "Việc khắc phục chờ xác nhận", "Xem ảnh sau và xác nhận hoàn thành."]);
  if (hasPerm(actor, "daily_log.write")) links.push(["/daily-log", "Ghi nhận 5 phút hằng ngày", "Đánh dấu đầu ca và cuối ca cho khu vực của bạn."]);
  if (hasPerm(actor, "red_tags.create")) links.push(["/red-tags/new", "Gắn thẻ đỏ", "Chụp ảnh vật dụng không cần thiết và ghi lý do."]);
  if (hasPerm(actor, "users.manage")) links.push(["/admin/users", "Người dùng và vai trò", "Tạo tài khoản, gán vai trò, khóa tài khoản."]);
  if (hasPerm(actor, "settings.manage")) links.push(["/admin/settings", "Tham số hệ thống", "Ngưỡng xếp loại, hạn khắc phục, mốc thẻ đỏ."]);
  if (hasPerm(actor, "audit.view")) links.push(["/audit", "Nhật ký thao tác", "Ai đã làm gì, khi nào."]);
  return (
    <>
      <PageHeader title="Trang chủ" sub={`Xin chào ${actor.name}`} />
      <div className="grid2">
        {links.map(([href, title, sub]) => (
          <Link key={href} href={href} className="card" style={{ color: "inherit", textDecoration: "none" }}>
            <h3>{title}</h3>
            <p className="hint">{sub}</p>
          </Link>
        ))}
      </div>
      {!links.length && (
        <div className="card">
          <p className="hint">Tài khoản của bạn chưa được gán vai trò. Liên hệ quản trị hệ thống.</p>
        </div>
      )}
    </>
  );
}
