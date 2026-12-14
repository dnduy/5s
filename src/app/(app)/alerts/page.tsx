import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { ActionButton, AlertAck, EmailToggle } from "@/components/corrective/alert-ack";
import { fmtVN } from "@/lib/dates";
import { alertLevelClass, alertLevelLabels, alertTypeLabels } from "@/lib/labels";
import { sp, type SearchParams } from "@/lib/search-params";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { pageData } from "@/server/authz/guard";
import { markAlertReadAction, markAllAlertsReadAction, setEmailEnabledAction } from "@/server/actions/alerts";
import { emailEnabled, listAlerts } from "@/server/services/alerts";
import { readSetting } from "@/server/settings/get-setting";

export const metadata = { title: "Cảnh báo" };

export default async function AlertsPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireActor();
  const p = await searchParams;
  const d = await pageData(() => listAlerts(db, actor, { view: sp(p, "view") || undefined, level: sp(p, "level") || undefined }));
  const [mail, remindBefore, escalateAfter] = await Promise.all([
    emailEnabled(db, actor.id),
    readSetting("remind_before_days"),
    readSetting("escalate_after_days"),
  ]);
  const views: [string, string][] = [
    ["unread", "Chưa đọc"],
    ["mine", "Tất cả của tôi"],
    ...(d.canSchool ? ([["school", "Toàn trường"]] as [string, string][]) : []),
  ];
  const unread = d.rows.filter((r) => r.recipientId && !r.readAt).length;
  const [esc1, esc2] = [escalateAfter[0] ?? 3, escalateAfter[escalateAfter.length - 1] ?? 7];
  return (
    <>
      <PageHeader
        title="Trung tâm cảnh báo"
        sub="Cảnh báo sinh tự động hằng ngày. Nhấn Đã đọc để Ban Điều phối biết bạn đã nhận."
        actions={unread > 0 ? <ActionButton label="Đánh dấu tất cả đã đọc" run={markAllAlertsReadAction} /> : undefined}
      />
      <div className="area-tabs" role="tablist">
        {views.map(([k, label]) => (
          <Link key={k} href={`/alerts?view=${k}`} className={`area-tab${d.filter.view === k ? " active" : ""}`} aria-current={d.filter.view === k ? "page" : undefined}>
            {label}
          </Link>
        ))}
      </div>
      <div className="card" style={{ padding: "4px 18px" }}>
        {d.rows.length === 0 ? (
          <p className="empty">{d.filter.view === "unread" ? "Bạn đã đọc hết cảnh báo." : "Chưa có cảnh báo."}</p>
        ) : (
          d.rows.map((r) => (
            <div key={r.id} className="alert-item">
              <span className={`lvl ${alertLevelClass[r.level]}`}>{alertLevelLabels[r.level]}</span>
              <div style={{ minWidth: 0 }}>
                <b>
                  {r.link ? (
                    <Link href={r.link} style={{ color: "inherit" }}>
                      {r.message}
                    </Link>
                  ) : (
                    r.message
                  )}
                </b>
                <p>
                  {alertTypeLabels[r.type]}
                  {r.unitName && ` · ${r.unitName}`}
                  {r.areaName && ` · ${r.areaName}`} · {fmtVN(r.createdAt, "dd/MM HH:mm")}
                  {r.status === "resolved" && " · Đã xử lý xong"}
                  {d.school && r.unacked > 0 && ` · ${r.unacked} người chưa đọc`}
                </p>
              </div>
              {r.recipientId && <AlertAck read={!!r.readAt} run={markAlertReadAction.bind(null, r.id)} />}
            </div>
          ))
        )}
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <h3>Quy tắc cảnh báo 3 cấp</h3>
        <table className="tbl rule-tbl">
          <thead>
            <tr>
              <th>Mức</th>
              <th>Khi nào</th>
              <th>Gửi tới</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <span className="lvl lvl-1 small">NHẮC</span>
              </td>
              <td>Trước hạn {remindBefore} ngày</td>
              <td>Đầu mối 5S đơn vị</td>
            </tr>
            <tr>
              <td>
                <span className="lvl lvl-2 small">CẢNH BÁO</span>
              </td>
              <td>Đến hạn chưa xong, hoặc tiêu chí an toàn bị 1 điểm</td>
              <td>Đầu mối và người phụ trách khu vực</td>
            </tr>
            <tr>
              <td>
                <span className="lvl lvl-3 small">LEO THANG</span>
              </td>
              <td>
                Quá hạn {esc1} ngày; quá {esc2} ngày vào báo cáo tuần
              </td>
              <td>Trưởng đơn vị và Ban Điều phối</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <h3>Nhận cảnh báo qua email</h3>
        <EmailToggle enabled={mail} run={setEmailEnabledAction} />
        <p className="small muted" style={{ marginTop: 6 }}>Ngoài thông báo trong ứng dụng, cảnh báo và yêu cầu làm lại sẽ gửi tới email của bạn.</p>
      </div>
    </>
  );
}
