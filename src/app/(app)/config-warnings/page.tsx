import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { db } from "@/server/db";
import { requirePagePerm } from "@/server/authz/guard";
import { configWarnings } from "@/server/services/areas";

export const metadata = { title: "Cảnh báo cấu hình" };

export default async function ConfigWarningsPage() {
  const actor = await requirePagePerm(["areas.manage", "areas.assign_responsible"]);
  const w = await configWarnings(db, actor);
  const total = w.missing.length + w.overloaded.length;
  return (
    <>
      <PageHeader
        title="Cảnh báo cấu hình"
        sub={total ? `${total} vấn đề cần xử lý trước khi mở kỳ đánh giá.` : "Cấu hình khu vực và người phụ trách đã đầy đủ."}
      />
      <div className="grid2b">
        <div className="card">
          <div className="card-head">
            <h3>Khu vực chưa có người phụ trách ({w.missing.length})</h3>
          </div>
          {w.missing.length === 0 ? (
            <p className="empty">Không có.</p>
          ) : (
            <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {w.missing.map((a) => (
                <li key={a.id} className="task">
                  <div>
                    <Link href={`/areas/${a.id}`}>
                      <b>{a.name}</b>
                    </Link>
                    <div className="small muted">
                      {a.unitName} · <span className="mono">{a.code}</span>
                    </div>
                  </div>
                  {a.isPublicSpace ? <span className="pill pill-over">Công cộng, bắt buộc</span> : <span className="pill pill-soon">Nên gán</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="card">
          <div className="card-head">
            <h3>Người phụ trách quá {w.max} khu vực ({w.overloaded.length})</h3>
          </div>
          {w.overloaded.length === 0 ? (
            <p className="empty">Không có.</p>
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>Người phụ trách</th>
                  <th>Đơn vị</th>
                  <th className="num">Số khu vực</th>
                </tr>
              </thead>
              <tbody>
                {w.overloaded.map((u) => (
                  <tr key={u.userId}>
                    <td>{u.name}</td>
                    <td>{u.unitName ?? "–"}</td>
                    <td className="num">{u.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="hint" style={{ marginTop: 10 }}>
            Ngưỡng đổi ở Tham số hệ thống (Số khu vực tối đa mỗi người phụ trách).
          </p>
        </div>
      </div>
    </>
  );
}
