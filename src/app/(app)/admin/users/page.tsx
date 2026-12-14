import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { fmtVN } from "@/lib/dates";
import { ROLE_CODES, roleLabels } from "@/lib/labels";
import { sp, type SearchParams } from "@/lib/search-params";
import { db } from "@/server/db";
import { requirePagePerm } from "@/server/authz/guard";
import { listUnits } from "@/server/services/units";
import { listUsers } from "@/server/services/users";

export const metadata = { title: "Người dùng" };

export default async function UsersPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requirePagePerm("users.manage");
  const p = await searchParams;
  const f = {
    unitId: sp(p, "unit"),
    role: sp(p, "role"),
    q: sp(p, "q"),
    status: (sp(p, "status") as "active" | "locked" | "all" | undefined) ?? "active",
  };
  const [rows, unitList] = await Promise.all([listUsers(db, actor, f), listUnits(db, actor, { includeInactive: true })]);
  const both = rows.filter((u) => u.roles.includes("admin") && u.roles.includes("coordinator"));
  return (
    <>
      <PageHeader
        title="Người dùng"
        sub="Tạo tài khoản, gán đơn vị và vai trò, khóa tài khoản khi nghỉ việc."
        actions={
          <Link className="btn btn-primary" href="/admin/users/new">
            Thêm người dùng
          </Link>
        }
      />
      {both.length > 0 && (
        <div className="msg msg-warn" role="note">
          {both.map((u) => u.name).join(", ")} đang vừa là Quản trị hệ thống vừa là Ban Điều phối 5S. Nên tách hai vai trò cho hai
          người khác nhau.
        </div>
      )}
      <form className="card no-print" method="get" style={{ marginBottom: 14 }}>
        <div className="form-grid" style={{ gridTemplateColumns: "repeat(4,minmax(0,1fr))" }}>
          <div className="field">
            <label htmlFor="q">Tìm theo tên hoặc email</label>
            <input id="q" name="q" className="input" defaultValue={f.q} />
          </div>
          <div className="field">
            <label htmlFor="unit">Đơn vị</label>
            <select id="unit" name="unit" className="input" defaultValue={f.unitId ?? ""}>
              <option value="">Tất cả đơn vị</option>
              {unitList.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.code} · {u.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="role">Vai trò</label>
            <select id="role" name="role" className="input" defaultValue={f.role ?? ""}>
              <option value="">Tất cả vai trò</option>
              {ROLE_CODES.map((r) => (
                <option key={r} value={r}>
                  {roleLabels[r]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="status">Trạng thái</label>
            <select id="status" name="status" className="input" defaultValue={f.status}>
              <option value="active">Đang hoạt động</option>
              <option value="locked">Đã khóa</option>
              <option value="all">Tất cả</option>
            </select>
          </div>
        </div>
        <button className="btn" type="submit">
          Lọc
        </button>
      </form>
      <div className="card">
        <div className="card-head">
          <h3>{rows.length} người dùng</h3>
        </div>
        {rows.length === 0 ? (
          <p className="empty">Không có người dùng phù hợp bộ lọc.</p>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Họ tên</th>
                  <th>Email</th>
                  <th>Đơn vị</th>
                  <th>Vai trò</th>
                  <th>Đăng nhập gần nhất</th>
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <Link href={`/admin/users/${u.id}`}>
                        <b>{u.name}</b>
                      </Link>
                      {u.isDemo && <span className="pill pill-violet" style={{ marginLeft: 6 }}>DỮ LIỆU MẪU</span>}
                    </td>
                    <td>{u.email}</td>
                    <td>{u.unitCode ?? "–"}</td>
                    <td>{u.roles.length ? u.roles.map((r) => roleLabels[r]).join(", ") : <span className="muted">Chưa gán</span>}</td>
                    <td>{u.lastLoginAt ? fmtVN(u.lastLoginAt, "dd/MM/yyyy HH:mm") : "Chưa đăng nhập"}</td>
                    <td>
                      {u.isActive ? <span className="pill pill-done">Đang hoạt động</span> : <span className="pill pill-gray">Đã khóa</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
