import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { RoleCheckboxes, UnitSelect } from "@/components/admin/role-checkboxes";
import { fmtVN } from "@/lib/dates";
import { sp, type SearchParams } from "@/lib/search-params";
import { db } from "@/server/db";
import { pageData, requirePagePerm } from "@/server/authz/guard";
import { resetPasswordAction, updateUserAction } from "@/server/actions/admin";
import { listUnits } from "@/server/services/units";
import { getUserForAdmin } from "@/server/services/users";

export const metadata = { title: "Sửa người dùng" };

export default async function EditUserPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SearchParams;
}) {
  const actor = await requirePagePerm("users.manage");
  const { id } = await params;
  const created = sp(await searchParams, "created");
  const [u, unitList] = await Promise.all([
    pageData(() => getUserForAdmin(db, actor, id)),
    listUnits(db, actor, { includeInactive: true }),
  ]);
  return (
    <>
      <PageHeader
        title={u.name}
        sub={`${u.email}${u.lastLoginAt ? ` · Đăng nhập gần nhất ${fmtVN(u.lastLoginAt, "dd/MM/yyyy HH:mm")}` : ""}`}
        actions={
          <Link className="btn" href="/admin/users">
            Quay lại danh sách
          </Link>
        }
      />
      {created && <div className="msg msg-ok">Đã tạo người dùng.</div>}
      {u.roles.includes("admin") && u.roles.includes("coordinator") && (
        <div className="msg msg-warn">
          Người này vừa là Quản trị hệ thống vừa là Ban Điều phối 5S. Nên tách hai vai trò cho hai người khác nhau.
        </div>
      )}
      <div className="grid2b">
        <div className="card">
          <div className="card-head">
            <h3>Thông tin và vai trò</h3>
          </div>
          <ActionForm action={updateUserAction.bind(null, u.id)} submitLabel="Lưu thay đổi">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="name">Họ tên</label>
                <input id="name" name="name" className="input" defaultValue={u.name} required />
              </div>
              <div className="field">
                <label htmlFor="unitId">Đơn vị</label>
                <UnitSelect units={unitList} defaultValue={u.unitId} />
              </div>
              <div className="field">
                <label htmlFor="phone">Số điện thoại</label>
                <input id="phone" name="phone" className="input" defaultValue={u.phone ?? ""} inputMode="tel" />
              </div>
              <div className="field">
                <span className="lbl-txt">Trạng thái tài khoản</span>
                <label className="chip" style={{ cursor: "pointer", alignSelf: "flex-start" }}>
                  <input type="checkbox" name="isActive" defaultChecked={u.isActive} /> Đang hoạt động (bỏ chọn để khóa)
                </label>
              </div>
              <RoleCheckboxes selected={u.roles} />
            </div>
          </ActionForm>
        </div>
        <div className="card">
          <div className="card-head">
            <h3>Đặt lại mật khẩu</h3>
          </div>
          <p className="hint">Người dùng sẽ bị đăng xuất và phải đổi mật khẩu ở lần đăng nhập tới.</p>
          <ActionForm action={resetPasswordAction.bind(null, u.id)} submitLabel="Đặt mật khẩu tạm" submitClass="btn" resetOnSuccess>
            <div className="field">
              <label htmlFor="password">Mật khẩu tạm mới</label>
              <input id="password" name="password" type="text" className="input" minLength={8} autoComplete="new-password" />
            </div>
          </ActionForm>
          <p className="hint" style={{ marginTop: 12 }}>
            Chứng nhận kiểm tra viên:{" "}
            {u.auditorCertifiedAt ? fmtVN(u.auditorCertifiedAt) : "chưa có (cấp tự động khi hoàn thành khóa đào tạo)"}
          </p>
          <Link className="btn btn-ghost btn-sm" href={`/audit?objectId=${u.id}`}>
            Xem nhật ký thao tác của tài khoản
          </Link>
        </div>
      </div>
    </>
  );
}
