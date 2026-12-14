import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { RoleCheckboxes, UnitSelect } from "@/components/admin/role-checkboxes";
import { db } from "@/server/db";
import { requirePagePerm } from "@/server/authz/guard";
import { createUserAction } from "@/server/actions/admin";
import { listUnits } from "@/server/services/units";

export const metadata = { title: "Thêm người dùng" };

export default async function NewUserPage() {
  const actor = await requirePagePerm("users.manage");
  const unitList = await listUnits(db, actor);
  return (
    <>
      <PageHeader
        title="Thêm người dùng"
        sub="Người dùng phải đổi mật khẩu tạm ở lần đăng nhập đầu."
        actions={
          <Link className="btn" href="/admin/users">
            Quay lại danh sách
          </Link>
        }
      />
      <div className="card" style={{ maxWidth: 760 }}>
        <ActionForm action={createUserAction} submitLabel="Tạo người dùng">
          <div className="form-grid">
            <div className="field">
              <label htmlFor="name">Họ tên</label>
              <input id="name" name="name" className="input" required />
            </div>
            <div className="field">
              <label htmlFor="email">Email đăng nhập</label>
              <input id="email" name="email" type="email" className="input" required autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor="unitId">Đơn vị</label>
              <UnitSelect units={unitList} />
            </div>
            <div className="field">
              <label htmlFor="phone">Số điện thoại (không bắt buộc)</label>
              <input id="phone" name="phone" className="input" inputMode="tel" />
            </div>
            <div className="field full">
              <label htmlFor="password">Mật khẩu tạm</label>
              <input id="password" name="password" type="text" className="input" minLength={8} required autoComplete="new-password" />
              <span className="help">Tối thiểu 8 ký tự. Gửi cho người dùng qua kênh riêng, không gửi qua nhóm chung.</span>
            </div>
            <RoleCheckboxes />
          </div>
        </ActionForm>
      </div>
    </>
  );
}
