import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { fmtVN } from "@/lib/dates";
import { redTagStatusLabels, redTagStatusPill } from "@/lib/labels";
import { sp, type SearchParams } from "@/lib/search-params";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { pageData } from "@/server/authz/guard";
import { listRedTags, redTagFilterOptions } from "@/server/services/red-tags";

export const metadata = { title: "Thẻ đỏ" };

const TABS = [
  ["open", "Đang mở"],
  ["backlog", "Tồn đọng"],
  ["done", "Đã xử lý"],
  ["all", "Tất cả"],
] as const;

export default async function RedTagsPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireActor();
  const p = await searchParams;
  const input = { view: sp(p, "view"), unitId: sp(p, "unit"), areaId: sp(p, "area") };
  const d = await pageData(() => listRedTags(db, actor, input as never));
  const opts = await redTagFilterOptions(db, actor);
  const qs = (view: string) => {
    const q = new URLSearchParams();
    q.set("view", view);
    if (d.filter.unitId) q.set("unit", d.filter.unitId);
    if (d.filter.areaId) q.set("area", d.filter.areaId);
    return `/red-tags?${q}`;
  };
  return (
    <>
      <PageHeader
        title="Thẻ đỏ"
        sub="Dán thẻ cho vật dụng không cần thiết, chờ Trưởng đơn vị quyết định giữ lại, chuyển nơi khác hoặc loại bỏ."
        actions={
          d.canCreate ? (
            <Link href="/red-tags/new" className="btn btn-danger btn-sm">
              Dán thẻ đỏ
            </Link>
          ) : undefined
        }
      />
      {d.reviewDays === null && (
        <div className="msg msg-warn" role="status">
          Chưa chốt hạn xem xét thẻ đỏ (D2), nên hệ thống chưa tính thẻ tồn đọng và chưa gửi cảnh báo. Quản trị cấu hình mục red_tag_review_days trong Cài đặt khi nhà trường đã quyết định.
        </div>
      )}
      <div className="area-tabs" role="tablist">
        {TABS.map(([k, label]) => (
          <Link key={k} href={qs(k)} className={`area-tab${d.filter.view === k ? " active" : ""}`} aria-current={d.filter.view === k ? "page" : undefined}>
            {label} ({d.counts[k] ?? 0})
          </Link>
        ))}
      </div>
      {(opts.units.length > 0 || opts.areas.length > 1) && (
        <form className="row" style={{ marginBottom: 12 }}>
          <input type="hidden" name="view" value={d.filter.view} />
          {opts.units.length > 0 && (
            <label className="field">
              <span className="lbl">Đơn vị</span>
              <select className="select" name="unit" defaultValue={d.filter.unitId ?? ""}>
                <option value="">Tất cả</option>
                {opts.units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            <span className="lbl">Khu vực</span>
            <select className="select" name="area" defaultValue={d.filter.areaId ?? ""}>
              <option value="">Tất cả</option>
              {opts.areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <button className="btn" type="submit">
            Lọc
          </button>
        </form>
      )}
      <div className="card" style={{ padding: "6px 18px" }}>
        {d.rows.length === 0 ? (
          <p className="empty">Không có thẻ đỏ nào ở mục này.</p>
        ) : (
          d.rows.map((r) => (
            <Link key={r.id} href={`/red-tags/${r.id}`} className="task" style={{ color: "inherit", textDecoration: "none" }}>
              <span className="sa-photo" style={{ flex: "none" }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/media/${r.mediaId}?size=thumb`} alt={`Ảnh ${r.itemName}`} loading="lazy" />
              </span>
              <div style={{ minWidth: 0 }}>
                <b>{r.itemName}</b>
                <p>
                  {r.unitName} · {r.areaName} · <span className="mono">{r.code}</span>
                </p>
                <p className="small muted">
                  {r.reason} · {r.taggerName} dán ngày {fmtVN(r.taggedOn)}
                </p>
              </div>
              <div className="meta">
                <span className={`pill ${r.backlog ? "pill-over" : redTagStatusPill[r.status]}`}>{r.backlog ? "Tồn đọng" : redTagStatusLabels[r.status]}</span>
                <div className="due" style={{ marginTop: 4 }}>
                  {r.processedOn ? `Xử lý ${fmtVN(r.processedOn, "dd/MM")}` : r.reviewDue ? `Hạn xem xét ${fmtVN(r.reviewDue, "dd/MM")}` : "Chưa có hạn"}
                </div>
              </div>
            </Link>
          ))
        )}
      </div>
      {d.byUnit.length > 0 && d.scope !== "unit" && (
        <div className="card">
          <h3>Thẻ còn mở theo đơn vị</h3>
          <table className="tbl">
            <thead>
              <tr>
                <th>Đơn vị</th>
                <th>Còn mở</th>
                <th>Tồn đọng</th>
              </tr>
            </thead>
            <tbody>
              {d.byUnit.map((u) => (
                <tr key={u.unitId}>
                  <td>
                    <Link href={`/red-tags?view=open&unit=${u.unitId}`}>{u.unitName}</Link>
                  </td>
                  <td>{u.open}</td>
                  <td>{d.reviewDays === null ? "Chưa tính" : u.backlog}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="foot-note">Ảnh vật dụng là bắt buộc khi dán thẻ. Chỉ Trưởng đơn vị hoặc Ban Điều phối ghi quyết định xử lý; ngày xử lý không được trước ngày dán thẻ.</p>
    </>
  );
}
