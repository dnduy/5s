import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { fmtVN, todayVN } from "@/lib/dates";
import { SCHEDULE_KINDS, planStatusLabels, planStatusPill, scheduleKindLabels } from "@/lib/labels";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { pageData } from "@/server/authz/guard";
import { assignResponsibleAction } from "@/server/actions/admin";
import {
  addScheduleAction,
  approvePlanAction,
  deleteScheduleAction,
  returnPlanAction,
  submitPlanAction,
} from "@/server/actions/plans";
import { loadPlan } from "@/server/services/plans";
import { pickableUsers } from "@/server/services/users";

export const metadata = { title: "Kế hoạch đơn vị" };

const MONTH_FMT = (m: string) => `Tháng ${Number(m.slice(5, 7))}/${m.slice(0, 4)}`;

export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  const { id } = await params;
  const d = await pageData(() => loadPlan(db, actor, id));
  const people = d.can.assign ? (await pickableUsers(db, actor)).filter((u) => u.unitId === d.unit.id) : [];
  const today = todayVN();
  const defaultDay = today < d.cycle.startsOn ? d.cycle.startsOn : today > d.cycle.endsOn ? d.cycle.endsOn : today;
  return (
    <>
      <PageHeader
        title={`Kế hoạch 5S ${d.unit.name}`}
        sub={
          <>
            {d.cycle.name} · {fmtVN(d.cycle.startsOn)} - {fmtVN(d.cycle.endsOn)}{" "}
            <span className={`pill ${planStatusPill[d.plan.status]}`} style={{ marginLeft: 6 }}>
              {planStatusLabels[d.plan.status]}
            </span>
          </>
        }
        actions={
          <Link className="btn" href="/plans">
            Tất cả kế hoạch
          </Link>
        }
      />
      {d.plan.status === "returned" && d.plan.returnReason && (
        <div className="msg msg-warn" role="status">
          Trưởng đơn vị trả lại kế hoạch: {d.plan.returnReason}
        </div>
      )}
      {d.plan.status === "submitted" && (
        <div className="msg msg-info" role="status">
          Đã nộp {fmtVN(d.plan.submittedAt)}
          {d.plan.submittedByName ? ` bởi ${d.plan.submittedByName}` : ""}, đang chờ Trưởng đơn vị duyệt.
        </div>
      )}
      {d.plan.status === "approved" && (
        <div className="msg msg-ok" role="status">
          Đã duyệt {fmtVN(d.plan.approvedAt)}
          {d.plan.approvedByName ? ` bởi ${d.plan.approvedByName}` : ""}.
        </div>
      )}

      <div className="card">
        <div className="card-head">
          <h3>1. Khu vực và người phụ trách</h3>
          <span className="hint">{d.areas.length} khu vực</span>
        </div>
        <div className="stack">
          {d.areas.map((a) => (
            <div key={a.id} style={{ borderBottom: "1px solid var(--line)", paddingBottom: 10 }}>
              <div className="row">
                <div>
                  <b>{a.name}</b>
                  <div className="muted small">
                    <span className="mono">{a.code}</span> · {a.areaTypeName}
                  </div>
                </div>
                <span className="spacer" />
                {a.responsibleName ? (
                  <span className="chip">{a.responsibleName}</span>
                ) : (
                  <span className="pill pill-over">Chưa có người phụ trách</span>
                )}
              </div>
              {d.can.assign && (
                <details style={{ marginTop: 6 }}>
                  <summary className="small" style={{ cursor: "pointer" }}>
                    Đổi người phụ trách
                  </summary>
                  <ActionForm action={assignResponsibleAction.bind(null, a.id)} submitLabel="Lưu" submitClass="btn btn-sm">
                    <div className="form-grid">
                      <div className="field">
                        <label htmlFor={`u-${a.id}`}>Người phụ trách</label>
                        <select id={`u-${a.id}`} name="userId" className="input" defaultValue="">
                          <option value="">Chọn người</option>
                          {people.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="field">
                        <label htmlFor={`f-${a.id}`}>Từ ngày</label>
                        <input id={`f-${a.id}`} name="effectiveFrom" type="date" className="input" defaultValue={today} />
                      </div>
                    </div>
                  </ActionForm>
                </details>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <div className="card-head">
          <h3>2. Lịch tự vệ sinh, tự kiểm tra, kiểm tra 5 phút</h3>
          <span className="hint">{d.schedules.length} buổi</span>
        </div>
        {d.can.edit && (
          <ActionForm action={addScheduleAction.bind(null, id)} submitLabel="Thêm lịch" resetOnSuccess>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="areaId">Khu vực</label>
                <select id="areaId" name="areaId" className="input" defaultValue="">
                  <option value="">Chọn khu vực</option>
                  {d.areas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code} · {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="kind">Loại</label>
                <select id="kind" name="kind" className="input" defaultValue="self_clean">
                  {SCHEDULE_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {scheduleKindLabels[k]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="scheduledOn">Ngày</label>
                <input
                  id="scheduledOn"
                  name="scheduledOn"
                  type="date"
                  className="input"
                  min={d.cycle.startsOn}
                  max={d.cycle.endsOn}
                  defaultValue={defaultDay}
                />
              </div>
              <div className="field">
                <label htmlFor="note">Ghi chú</label>
                <input id="note" name="note" className="input" placeholder="VD: cả lớp trực, 15 phút cuối giờ" />
              </div>
            </div>
            <label className="chk">
              <input type="checkbox" name="repeatWeekly" />
              <span>Lặp lại hằng tuần đến hết chu kỳ</span>
            </label>
          </ActionForm>
        )}
        {d.months.length === 0 ? (
          <p className="empty">Chưa khai lịch nào.</p>
        ) : (
          d.months.map((m) => (
            <div key={m.month} style={{ marginTop: 14 }}>
              <h4>
                {MONTH_FMT(m.month)} <span className="muted small">({m.items.length} buổi)</span>
              </h4>
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Ngày</th>
                      <th>Khu vực</th>
                      <th>Loại</th>
                      <th>Ghi chú</th>
                      {d.can.edit && <th aria-label="Thao tác" />}
                    </tr>
                  </thead>
                  <tbody>
                    {m.items.map((s) => (
                      <tr key={s.id}>
                        <td>{fmtVN(s.scheduledOn)}</td>
                        <td>
                          <span className="mono">{s.areaCode}</span> {s.areaName}
                        </td>
                        <td>{scheduleKindLabels[s.kind]}</td>
                        <td>{s.note ?? ""}</td>
                        {d.can.edit && (
                          <td>
                            <ActionForm
                              action={deleteScheduleAction.bind(null, s.id)}
                              submitLabel="Xóa"
                              submitClass="btn btn-ghost btn-sm"
                              confirm="Xóa buổi này khỏi lịch?"
                            />
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))
        )}
      </div>

      {(d.can.submit || d.can.decide) && (
        <div className="card" style={{ marginTop: 14 }}>
          <div className="card-head">
            <h3>3. {d.can.decide ? "Duyệt kế hoạch" : "Nộp kế hoạch"}</h3>
          </div>
          {d.can.submit && (
            <>
              {d.blockers.length > 0 && (
                <div className="msg msg-warn">
                  Cần hoàn tất trước khi nộp:
                  <ul>
                    {d.blockers.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                </div>
              )}
              <ActionForm action={submitPlanAction.bind(null, id)} submitLabel="Nộp để Trưởng đơn vị duyệt">
                <div className="field">
                  <label htmlFor="planNote">Ghi chú cho Trưởng đơn vị</label>
                  <textarea id="planNote" name="note" className="textarea" defaultValue={d.plan.note ?? ""} />
                </div>
              </ActionForm>
            </>
          )}
          {d.can.decide && (
            <div className="grid2" style={{ alignItems: "start" }}>
              <div>
                {d.plan.note && <p className="small">Ghi chú của đơn vị: {d.plan.note}</p>}
                <ActionForm action={approvePlanAction.bind(null, id)} submitLabel="Duyệt kế hoạch" confirm="Duyệt kế hoạch này?" />
              </div>
              <ActionForm action={returnPlanAction.bind(null, id)} submitLabel="Trả lại" submitClass="btn btn-danger">
                <div className="field">
                  <label htmlFor="reason">Lý do trả lại</label>
                  <textarea id="reason" name="reason" className="textarea" placeholder="Nêu rõ cần bổ sung gì" />
                </div>
              </ActionForm>
            </div>
          )}
        </div>
      )}
    </>
  );
}
