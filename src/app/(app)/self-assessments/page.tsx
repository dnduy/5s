import Link from "next/link";
import { forbidden } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { fmtVN, todayVN } from "@/lib/dates";
import {
  classificationLabels,
  selfAssessmentStatusLabels,
  selfAssessmentStatusPill,
  type SelfAssessmentStatus,
} from "@/lib/labels";
import { sp, type SearchParams } from "@/lib/search-params";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { can } from "@/server/authz/authorize";
import { createSelfAssessmentAction } from "@/server/actions/self-assessments";
import {
  queueFilterOptions,
  selfAssessmentQueue,
  selfAssessmentViewScope,
  unitSelfAssessmentBoard,
} from "@/server/services/self-assessments";

export const metadata = { title: "Tự đánh giá" };

const fmtScore = (n: number | null) => (n === null ? "—" : n.toLocaleString("vi-VN", { maximumFractionDigits: 2 }));
const STATUS_FILTERS = [
  ["pending_review", "Chờ duyệt"],
  ["returned", "Bị trả lại"],
  ["approved", "Đã duyệt"],
  ["draft", "Đang chấm"],
  ["all", "Tất cả"],
] as const;

function Flow() {
  return (
    <div className="flow">
      <span className="flow-step on">1 · Tự đánh giá</span>
      <span className="flow-arrow">→</span>
      <span className="flow-step">2 · Trưởng đơn vị xác nhận</span>
      <span className="flow-arrow">→</span>
      <span className="flow-step">3 · Gửi báo cáo + ảnh</span>
      <span className="flow-arrow">→</span>
      <span className="flow-step">4 · Ban Điều phối duyệt</span>
    </div>
  );
}

export default async function SelfAssessmentsPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireActor();
  const scope = selfAssessmentViewScope(actor);
  if (scope === "none") forbidden();
  const p = await searchParams;
  const today = todayVN();
  const isUnit = !!actor.unitId && (can(actor, "self_assessment.edit", { unitId: actor.unitId }) || scope === "unit" || can(actor, "self_assessment.confirm", { unitId: actor.unitId }));
  const board = isUnit ? await unitSelfAssessmentBoard(db, actor, today) : [];
  const filter = { status: sp(p, "status") ?? "pending_review", unitId: sp(p, "unit"), areaTypeId: sp(p, "type") };
  const [queue, opts] =
    scope === "global" ? await Promise.all([selfAssessmentQueue(db, actor, filter), queueFilterOptions(db)]) : [null, null];
  const canStart = !!actor.unitId && can(actor, "self_assessment.edit", { unitId: actor.unitId });

  return (
    <>
      <PageHeader
        title="Tự đánh giá"
        sub="Đơn vị chấm theo checklist của từng loại khu vực, Trưởng đơn vị xác nhận, Đầu mối 5S nộp kèm ảnh; Ban Điều phối duyệt hoặc trả lại."
      />
      <Flow />

      {isUnit &&
        (board.length === 0 ? (
          <div className="card">
            <p className="empty">Chưa có chu kỳ 5S đang diễn ra cho đơn vị của bạn.</p>
          </div>
        ) : (
          board.map((b) => (
            <div className="card" key={b.cycle.id} style={{ marginBottom: 13 }}>
              <div className="card-head">
                <div>
                  <h3>{b.cycle.name}</h3>
                  <p className="hint">{b.cycle.dueOn ? `Hạn tự đánh giá: ${fmtVN(b.cycle.dueOn)}` : "Chưa đặt hạn tự đánh giá"}</p>
                </div>
              </div>
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Khu vực</th>
                      <th className="hide-m">Loại</th>
                      <th>Trạng thái</th>
                      <th className="num">Điểm</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {b.areas.map(({ area, assessment: a }) => {
                      const st = a?.status as SelfAssessmentStatus | undefined;
                      return (
                        <tr key={area.id}>
                          <td>
                            <b>{area.name}</b>
                            <div className="small muted">
                              {area.code}
                              {area.responsibleName ? ` · ${area.responsibleName}` : ""}
                            </div>
                          </td>
                          <td className="hide-m small">{area.areaTypeName}</td>
                          <td>
                            {st ? (
                              <>
                                <span className={`pill ${selfAssessmentStatusPill[st]}`}>{selfAssessmentStatusLabels[st]}</span>
                                <div className="small muted">
                                  {a!.done}/{a!.total} tiêu chí
                                  {st === "draft" && a!.confirmedAt ? " · đã xác nhận" : ""}
                                  {a!.returnDeadline && (st === "returned" || st === "draft") ? ` · hạn sửa ${fmtVN(a!.returnDeadline)}` : ""}
                                </div>
                              </>
                            ) : (
                              <span className="pill pill-gray">Chưa chấm</span>
                            )}
                          </td>
                          <td className="num">
                            {a?.score !== null && a?.score !== undefined ? (
                              <>
                                <b>{fmtScore(a.score)}</b>
                                <div className="small muted">{a.classification ? classificationLabels[a.classification] : ""}</div>
                              </>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td>
                            {a ? (
                              <Link className="btn btn-sm" href={`/self-assessments/${a.id}`}>
                                Mở phiếu
                              </Link>
                            ) : canStart ? (
                              <ActionForm
                                action={createSelfAssessmentAction.bind(null, b.cycle.id, area.id)}
                                submitLabel="Bắt đầu chấm"
                                pendingLabel="Đang tạo..."
                                submitClass="btn btn-sm btn-primary"
                              />
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))
        ))}

      {queue && opts && (
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Hàng đợi duyệt</h3>
              <p className="hint">Phiếu nộp trước đứng trước.</p>
            </div>
          </div>
          <form className="row" style={{ gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            <select className="select" name="status" defaultValue={filter.status} aria-label="Trạng thái">
              {STATUS_FILTERS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
            <select className="select" name="unit" defaultValue={filter.unitId ?? ""} aria-label="Đơn vị">
              <option value="">Mọi đơn vị</option>
              {opts.units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
            <select className="select" name="type" defaultValue={filter.areaTypeId ?? ""} aria-label="Loại khu vực">
              <option value="">Mọi loại khu vực</option>
              {opts.areaTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <button className="btn" type="submit">
              Lọc
            </button>
          </form>
          {queue.length === 0 ? (
            <p className="empty">Không có phiếu nào.</p>
          ) : (
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Khu vực</th>
                    <th className="hide-m">Đơn vị</th>
                    <th>Trạng thái</th>
                    <th className="num">Điểm</th>
                    <th className="hide-m">Nộp</th>
                  </tr>
                </thead>
                <tbody>
                  {queue.map((r) => {
                    const st = r.status as SelfAssessmentStatus;
                    return (
                      <tr key={r.id}>
                        <td>
                          <Link href={`/self-assessments/${r.id}`}>
                            <b>{r.areaName}</b>
                          </Link>
                          <div className="small muted">
                            {r.areaCode} · {r.areaTypeName}
                          </div>
                        </td>
                        <td className="hide-m">{r.unitName}</td>
                        <td>
                          <span className={`pill ${selfAssessmentStatusPill[st]}`}>{selfAssessmentStatusLabels[st]}</span>
                        </td>
                        <td className="num">
                          <b>{fmtScore(r.score)}</b>
                          <div className="small muted">{r.classification ? classificationLabels[r.classification] : ""}</div>
                        </td>
                        <td className="hide-m small">{r.submittedAt ? fmtVN(r.submittedAt, "dd/MM/yyyy HH:mm") : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </>
  );
}
