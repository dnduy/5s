import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { fmtVN } from "@/lib/dates";
import { AUDIT_ACTIONS, auditActionLabels } from "@/lib/labels";
import { sp, type SearchParams } from "@/lib/search-params";
import { db } from "@/server/db";
import { requirePagePerm } from "@/server/authz/guard";
import { AUDIT_TYPE_LABELS, listAudit } from "@/server/services/audit-query";
import { pickableUsers } from "@/server/services/users";

export const metadata = { title: "Nhật ký thao tác" };

function Json({ v }: { v: unknown }) {
  if (v === null || v === undefined) return <span className="muted">–</span>;
  return (
    <pre className="mono small" style={{ whiteSpace: "pre-wrap", wordBreak: "break-word", margin: 0, maxWidth: 360 }}>
      {JSON.stringify(v, null, 1)}
    </pre>
  );
}

export default async function AuditPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requirePagePerm("audit.view");
  const p = await searchParams;
  const f = {
    type: sp(p, "type"),
    userId: sp(p, "user"),
    action: sp(p, "action"),
    from: sp(p, "from"),
    to: sp(p, "to"),
    objectId: sp(p, "objectId"),
    page: Number(sp(p, "page") ?? 1) || 1,
  };
  const [res, people] = await Promise.all([listAudit(db, actor, f), pickableUsers(db, actor)]);
  const qs = (page: number) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ type: f.type, user: f.userId, action: f.action, from: f.from, to: f.to, objectId: f.objectId }))
      if (v) u.set(k, v);
    u.set("page", String(page));
    return `?${u.toString()}`;
  };
  return (
    <>
      <PageHeader title="Nhật ký thao tác" sub="Ghi nhận mọi thao tác nhạy cảm, không sửa và không xóa được." />
      <form className="card no-print" method="get" style={{ marginBottom: 14 }}>
        {f.objectId && <input type="hidden" name="objectId" value={f.objectId} />}
        <div className="form-grid" style={{ gridTemplateColumns: "repeat(5,minmax(0,1fr))" }}>
          <div className="field">
            <label htmlFor="type">Đối tượng</label>
            <select id="type" name="type" className="input" defaultValue={f.type ?? ""}>
              <option value="">Tất cả</option>
              {res.types.map((t) => (
                <option key={t} value={t}>
                  {AUDIT_TYPE_LABELS[t] ?? t}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="action">Thao tác</label>
            <select id="action" name="action" className="input" defaultValue={f.action ?? ""}>
              <option value="">Tất cả</option>
              {AUDIT_ACTIONS.map((a) => (
                <option key={a} value={a}>
                  {auditActionLabels[a]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="user">Người thực hiện</label>
            <select id="user" name="user" className="input" defaultValue={f.userId ?? ""}>
              <option value="">Tất cả</option>
              {people.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="from">Từ ngày</label>
            <input id="from" name="from" type="date" className="input" defaultValue={f.from} />
          </div>
          <div className="field">
            <label htmlFor="to">Đến ngày</label>
            <input id="to" name="to" type="date" className="input" defaultValue={f.to} />
          </div>
        </div>
        <div className="row">
          <button className="btn" type="submit">
            Lọc
          </button>
          {f.objectId && (
            <Link className="btn btn-ghost" href="/audit">
              Bỏ lọc theo đối tượng
            </Link>
          )}
        </div>
      </form>
      <div className="card">
        {res.rows.length === 0 ? (
          <p className="empty">Không có bản ghi phù hợp.</p>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Thời điểm</th>
                  <th>Người thực hiện</th>
                  <th>Thao tác</th>
                  <th>Đối tượng</th>
                  <th>Trước</th>
                  <th>Sau</th>
                </tr>
              </thead>
              <tbody>
                {res.rows.map((r) => (
                  <tr key={r.id}>
                    <td style={{ whiteSpace: "nowrap" }}>{fmtVN(r.createdAt, "dd/MM/yyyy HH:mm:ss")}</td>
                    <td>{r.userName ?? "Hệ thống"}</td>
                    <td>{auditActionLabels[r.action]}</td>
                    <td>
                      {AUDIT_TYPE_LABELS[r.type] ?? r.type}
                      {r.objectId && <div className="small muted mono">{r.objectId.slice(0, 8)}</div>}
                    </td>
                    <td>
                      <Json v={r.before} />
                    </td>
                    <td>
                      <Json v={r.after} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="row" style={{ marginTop: 12 }}>
          {res.page > 1 && (
            <Link className="btn btn-sm" href={qs(res.page - 1)}>
              Trang trước
            </Link>
          )}
          <span className="small muted">Trang {res.page}</span>
          {res.hasMore && (
            <Link className="btn btn-sm" href={qs(res.page + 1)}>
              Trang sau
            </Link>
          )}
        </div>
      </div>
    </>
  );
}
