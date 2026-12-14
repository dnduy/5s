import { PageHeader } from "@/components/shell/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { addDaysISO, fmtVN, todayVN, zoned } from "@/lib/dates";
import { DAILY_SESSIONS, dailySessionLabels } from "@/lib/labels";
import { sp, type SearchParams } from "@/lib/search-params";
import { db } from "@/server/db";
import { pageData, requirePagePerm } from "@/server/authz/guard";
import { saveDailyLogAction } from "@/server/actions/daily-log";
import { DAILY_LOG_BACKFILL_DAYS, dailyLogAreas, listDailyLogs } from "@/server/services/daily-logs";
import { getSetting } from "@/server/settings/get-setting";

export const metadata = { title: "Nhật ký 5S" };

export default async function DailyLogPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requirePagePerm("daily_log.write");
  const q = await searchParams;
  const areaFilter = sp(q, "area") ?? undefined;
  const today = todayVN();
  const [areas, items, logs] = await Promise.all([
    pageData(() => dailyLogAreas(db, actor, today)),
    getSetting("daily_log_items"),
    pageData(() => listDailyLogs(db, actor, { areaId: areaFilter }, today)),
  ]);
  const session = zoned(new Date()).getHours() < 12 ? "start" : "end";
  return (
    <>
      <PageHeader
        title="Nhật ký 5S hằng ngày"
        sub="Kiểm tra 5 phút đầu và cuối buổi: tích các mục đạt, ghi chú việc cần xử lý, chụp ảnh nếu cần. Nhật ký không tính vào điểm 5S."
      />
      <div className="grid2b" style={{ alignItems: "start" }}>
        <div className="card">
          <div className="card-head">
            <h3>Ghi nhật ký</h3>
          </div>
          {areas.length === 0 ? (
            <p className="empty">Đơn vị của bạn chưa có khu vực nào.</p>
          ) : (
            <ActionForm action={saveDailyLogAction} submitLabel="Lưu nhật ký" resetOnSuccess>
              <div className="field">
                <label htmlFor="areaId">Khu vực</label>
                <select id="areaId" name="areaId" className="input" defaultValue={areas[0]?.id}>
                  {areas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code} · {a.name}
                      {a.responsibleId === actor.id ? " (bạn phụ trách)" : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="logDate">Ngày</label>
                  <input
                    id="logDate"
                    name="logDate"
                    type="date"
                    className="input"
                    defaultValue={today}
                    max={today}
                    min={addDaysISO(today, -DAILY_LOG_BACKFILL_DAYS)}
                  />
                </div>
                <fieldset className="field" style={{ border: 0, padding: 0 }}>
                  <legend style={{ fontWeight: 600, fontSize: 13 }}>Buổi</legend>
                  <div className="row">
                    {DAILY_SESSIONS.map((s) => (
                      <label key={s} className="chk" style={{ marginBottom: 0 }}>
                        <input type="radio" name="session" value={s} defaultChecked={s === session} />
                        <span>{dailySessionLabels[s]}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              </div>
              <fieldset className="field" style={{ border: 0, padding: 0 }}>
                <legend style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>Các mục kiểm tra (tích nếu đạt)</legend>
                {items.map((it, i) => (
                  <label key={it} className="chk" style={{ minHeight: 44, alignItems: "center" }}>
                    <input type="checkbox" name="ok[]" value={i} />
                    <span>{it}</span>
                  </label>
                ))}
              </fieldset>
              <div className="field">
                <label htmlFor="note">Ghi chú</label>
                <textarea id="note" name="note" className="textarea" placeholder="Việc chưa đạt và cách xử lý" />
              </div>
              <div className="field">
                <label htmlFor="file">Ảnh (không bắt buộc)</label>
                <input id="file" name="file" type="file" accept="image/*" capture="environment" className="input" />
              </div>
            </ActionForm>
          )}
        </div>
        <div className="card">
          <div className="card-head">
            <h3>Nhật ký gần đây</h3>
            <span className="hint">
              {fmtVN(logs.from)} - {fmtVN(logs.to)}
            </span>
          </div>
          {logs.rows.length === 0 ? (
            <p className="empty">Chưa có nhật ký trong 14 ngày qua.</p>
          ) : (
            <div className="stack">
              {logs.rows.map((r) => {
                const ok = r.checkedItems.filter((c) => c.ok).length;
                const total = r.checkedItems.length;
                return (
                  <div key={r.id} style={{ borderBottom: "1px solid var(--line)", paddingBottom: 8 }}>
                    <div className="row">
                      <b>{fmtVN(r.logDate)}</b>
                      <span className="muted small">{dailySessionLabels[r.session]}</span>
                      <span className="spacer" />
                      <span className={`pill ${ok === total ? "pill-done" : "pill-soon"}`}>
                        {ok}/{total} mục đạt
                      </span>
                    </div>
                    <div className="small">
                      <span className="mono">{r.areaCode}</span> {r.areaName} · {r.userName}
                    </div>
                    {ok < total && (
                      <div className="small muted">
                        Chưa đạt: {r.checkedItems.filter((c) => !c.ok).map((c) => c.item).join("; ")}
                      </div>
                    )}
                    {r.note && <div className="small">Ghi chú: {r.note}</div>}
                    {r.mediaId && (
                      <a className="small" href={`/api/media/${r.mediaId}`} target="_blank" rel="noreferrer">
                        Xem ảnh
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
