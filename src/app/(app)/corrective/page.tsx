import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { fmtVN } from "@/lib/dates";
import { correctiveStatusLabels, correctiveStatusPill, severityLabels } from "@/lib/labels";
import { sp, type SearchParams } from "@/lib/search-params";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { pageData } from "@/server/authz/guard";
import { correctiveFilterOptions, listCorrective } from "@/server/services/corrective";

export const metadata = { title: "Khắc phục" };

const TABS = [
  ["open", "Đang mở"],
  ["overdue", "Quá hạn"],
  ["doing", "Đang khắc phục"],
  ["waiting", "Chờ xác nhận"],
  ["due_pending", "Chờ duyệt hạn"],
  ["closed", "Đã đóng"],
] as const;

function dueLabel(r: { dueOn: string | null; daysLeft: number | null; status: string; overdue: boolean }) {
  if (r.status === "closed") return "Đã đóng";
  if (!r.dueOn || r.daysLeft === null) return "Chờ duyệt hạn";
  if (r.overdue) return `Quá ${-r.daysLeft} ngày`;
  if (r.daysLeft === 0) return "Hạn hôm nay";
  return `Còn ${r.daysLeft} ngày · ${fmtVN(r.dueOn, "dd/MM")}`;
}

export default async function CorrectivePage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireActor();
  const p = await searchParams;
  const input = { view: sp(p, "view"), severity: sp(p, "severity"), unitId: sp(p, "unit"), areaId: sp(p, "area"), cycleId: sp(p, "cycle") };
  const d = await pageData(() => listCorrective(db, actor, input as never));
  const opts = await correctiveFilterOptions(db, actor);
  const qs = (view: string) => {
    const q = new URLSearchParams();
    q.set("view", view);
    for (const [k, v] of Object.entries({ severity: d.filter.severity, unit: d.filter.unitId, area: d.filter.areaId, cycle: d.filter.cycleId }))
      if (v) q.set(k, v);
    return `/corrective?${q}`;
  };
  return (
    <>
      <PageHeader
        title="Việc khắc phục"
        sub="Việc sinh tự động từ tiêu chí chưa đạt. Đơn vị cập nhật tiến độ và gửi ảnh sau; việc chỉ đóng khi Ban Điều phối hoặc kiểm tra viên được giao xác nhận đạt."
      />
      <div className="area-tabs" role="tablist">
        {TABS.map(([k, label]) => (
          <Link key={k} href={qs(k)} className={`area-tab${d.filter.view === k ? " active" : ""}`} aria-current={d.filter.view === k ? "page" : undefined}>
            {label} ({d.counts[k] ?? 0})
          </Link>
        ))}
      </div>
      <form className="row" style={{ marginBottom: 12 }}>
        <input type="hidden" name="view" value={d.filter.view} />
        <label className="field">
          <span className="lbl">Mức độ</span>
          <select className="select" name="severity" defaultValue={d.filter.severity ?? ""}>
            <option value="">Tất cả</option>
            {Object.entries(severityLabels).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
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
        {opts.areas.length > 0 && (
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
        )}
        <label className="field">
          <span className="lbl">Chu kỳ</span>
          <select className="select" name="cycle" defaultValue={d.filter.cycleId ?? ""}>
            <option value="">Tất cả</option>
            {opts.cycles.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <button className="btn" type="submit">
          Lọc
        </button>
      </form>
      <div className="card" style={{ padding: "6px 18px" }}>
        {d.rows.length === 0 ? (
          <p className="empty">Không có việc nào ở trạng thái này.</p>
        ) : (
          d.rows.map((r) => {
            const dot = r.overdue ? "var(--red)" : r.status === "pending_verification" ? "var(--blue)" : r.status === "closed" ? "var(--primary)" : "var(--amber)";
            return (
              <Link key={r.id} href={`/corrective/${r.id}`} className="task" style={{ color: "inherit", textDecoration: "none" }}>
                <span className="dot" style={{ background: dot }} />
                <div style={{ minWidth: 0 }}>
                  <b>
                    {r.criterionCode} · {r.criterionContent}
                  </b>
                  <p>
                    {r.unitName} · {r.areaName} · <span className="mono">{r.code}</span>
                    {r.severity === "safety" && (
                      <>
                        {" "}
                        · <span className="tag-safety">An toàn</span>
                      </>
                    )}
                    {r.severity === "procurement" && ` · ${severityLabels.procurement}`}
                    {r.returnCount > 0 && ` · Làm lại ${r.returnCount} lần`}
                    {r.isRepeat && (
                      <>
                        {" "}
                        · <span className="risk risk-high">Lỗi lặp</span>
                      </>
                    )}
                  </p>
                  {(r.beforeId || r.afterId) && (
                    <div className="sa-photos" style={{ marginTop: 6 }}>
                      {r.beforeId && (
                        <span className="sa-photo" title="Ảnh trước">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={`/api/media/${r.beforeId}?size=thumb`} alt={`Ảnh trước ${r.criterionCode} - ${r.areaName}`} loading="lazy" />
                        </span>
                      )}
                      {r.afterId && (
                        <span className="sa-photo" title="Ảnh sau">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={`/api/media/${r.afterId}?size=thumb`} alt={`Ảnh sau ${r.criterionCode} - ${r.areaName}`} loading="lazy" />
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <div className="meta">
                  <span className={`pill ${r.overdue ? "pill-over" : correctiveStatusPill[r.status]}`}>
                    {r.overdue ? "Quá hạn" : correctiveStatusLabels[r.status]}
                  </span>
                  <div className="due" style={{ marginTop: 4 }}>
                    {dueLabel(r)}
                  </div>
                </div>
              </Link>
            );
          })
        )}
      </div>
      <p className="foot-note">
        Đơn vị chỉ được gửi ảnh sau và đề nghị xác nhận. Quá hạn 3 ngày: cảnh báo leo thang lên Trưởng đơn vị và Ban Điều phối. Quá hạn 7 ngày: đưa vào báo cáo tuần toàn trường.
      </p>
    </>
  );
}
