import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { fmtVN } from "@/lib/dates";
import { cycleStatusLabels, periodTypeLabels, planStatusLabels, planStatusPill, semesterPhaseLabels } from "@/lib/labels";
import { sp, type SearchParams } from "@/lib/search-params";
import { db } from "@/server/db";
import { hasPerm } from "@/server/authz/authorize";
import { pageData, requirePagePerm } from "@/server/authz/guard";
import { setCycleUnitDatesAction } from "@/server/actions/cycles";
import { cycleProgress, loadCycleSetup } from "@/server/services/cycles";

export const metadata = { title: "Tiến độ chu kỳ" };

export default async function CycleProgressPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SearchParams;
}) {
  const actor = await requirePagePerm(["cycles.manage", "dashboard.school"]);
  const { id } = await params;
  const opened = sp(await searchParams, "opened") === "1";
  const p = await pageData(() => cycleProgress(db, actor, id));
  const canManage = hasPerm(actor, "cycles.manage");
  if (p.cycle.status === "draft" && canManage) redirect(`/cycles/${id}/setup`);
  const setup = await loadCycleSetup(db, actor, id);
  const pct = p.summary.units ? Math.round((p.summary.submitted / p.summary.units) * 100) : 0;
  return (
    <>
      <PageHeader
        title={p.cycle.name}
        sub={
          <>
            <span className="mono">{p.cycle.code}</span> · {periodTypeLabels[p.cycle.periodType]} · {fmtVN(p.cycle.startsOn)} -{" "}
            {fmtVN(p.cycle.endsOn)}
            {p.cycle.semesterPhase ? ` · ${semesterPhaseLabels[p.cycle.semesterPhase]}` : ""} · {cycleStatusLabels[p.cycle.status]}
          </>
        }
        actions={
          <>
            {p.cycle.status === "open" && hasPerm(actor, "cycles.close") && (
              <Link className="btn btn-danger" href={`/cycles/${id}/close`}>
                Đóng kỳ
              </Link>
            )}
            {p.cycle.status === "closed" && (
              <Link className="btn" href={`/reports?cycle=${id}`}>
                Báo cáo kỳ
              </Link>
            )}
            <Link className="btn" href="/cycles">
              Danh sách chu kỳ
            </Link>
          </>
        }
      />
      {opened && (
        <div className="msg msg-ok" role="status">
          Đã mở chu kỳ. Các bộ tiêu chí đã khóa, đơn vị đã nhận thông báo lập kế hoạch.
        </div>
      )}
      <div className="kpis">
        <div className="kpi">
          <div className="lbl">Đơn vị tham gia</div>
          <div className="val">{p.summary.units}</div>
        </div>
        <div className="kpi">
          <div className="lbl">Đã nộp kế hoạch</div>
          <div className="val">
            {p.summary.submitted}
            <small>/{p.summary.units}</small>
          </div>
          <div className="progress">
            <i style={{ width: `${pct}%` }} />
          </div>
        </div>
        <div className="kpi">
          <div className="lbl">Đã duyệt kế hoạch</div>
          <div className="val">{p.summary.approved}</div>
        </div>
        <div className="kpi">
          <div className="lbl">Chưa nộp kế hoạch</div>
          <div className="val">{p.summary.notSubmitted}</div>
        </div>
      </div>
      <div className="card">
        <div className="card-head">
          <h3>Tiến độ từng đơn vị</h3>
        </div>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Đơn vị</th>
                <th>Kế hoạch</th>
                <th className="num">Số buổi đã khai</th>
                <th>Tự đánh giá</th>
                <th>Hạn tự đánh giá</th>
                <th>Kiểm tra dự kiến</th>
              </tr>
            </thead>
            <tbody>
              {p.rows.map((r) => (
                <tr key={r.unitId}>
                  <td>
                    <span className="mono">{r.unitCode}</span> {r.unitName}
                  </td>
                  <td>
                    {r.planStatus ? (
                      <Link href={`/plans/${r.planId}`}>
                        <span className={`pill ${planStatusPill[r.planStatus]}`}>{planStatusLabels[r.planStatus]}</span>
                      </Link>
                    ) : (
                      "-"
                    )}
                  </td>
                  <td className="num">{r.scheduleCount ?? 0}</td>
                  <td className="small">
                    {r.selfAssessment.approved}/{r.selfAssessment.areas} khu vực đã duyệt
                    {r.selfAssessment.submitted - r.selfAssessment.approved > 0 &&
                      `, ${r.selfAssessment.submitted - r.selfAssessment.approved} chờ duyệt`}
                    {r.selfAssessment.returned > 0 && `, ${r.selfAssessment.returned} bị trả lại`}
                    {r.selfAssessment.started === 0 && <span className="muted"> (chưa mở phiếu)</span>}
                  </td>
                  <td>
                    {fmtVN(r.selfAssessmentDueOn) || "-"}
                    {r.overdue && <span className="pill pill-over" style={{ marginLeft: 6 }}>Đã qua hạn</span>}
                    {r.dueSoon && <span className="pill pill-soon" style={{ marginLeft: 6 }}>Sắp đến hạn</span>}
                  </td>
                  <td>{fmtVN(r.inspectionPlannedOn) || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <div className="card-head">
          <h3>Bộ tiêu chí dùng trong chu kỳ</h3>
        </div>
        <ul className="small" style={{ paddingLeft: 18 }}>
          {setup.required.map((t) => {
            const c = setup.chosen.find((x) => x.areaTypeId === t.id);
            return (
              <li key={t.id}>
                {t.name}:{" "}
                {c ? (
                  hasPerm(actor, "criteria.manage") ? <Link href={`/criteria/${c.criteriaSetId}`}>{c.versionLabel}</Link> : c.versionLabel
                ) : (
                  "chưa chọn"
                )}
              </li>
            );
          })}
        </ul>
      </div>
      {canManage && p.cycle.status === "open" && (
        <details className="card" style={{ marginTop: 14 }}>
          <summary style={{ fontWeight: 700, cursor: "pointer" }}>Đổi hạn tự đánh giá, ngày kiểm tra dự kiến</summary>
          <div style={{ marginTop: 12 }}>
            <ActionForm action={setCycleUnitDatesAction.bind(null, id)} submitLabel="Lưu ngày">
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Đơn vị</th>
                      <th>Hạn tự đánh giá</th>
                      <th>Ngày kiểm tra dự kiến</th>
                    </tr>
                  </thead>
                  <tbody>
                    {setup.units.map((u) => (
                      <tr key={u.unitId}>
                        <td>{u.name}</td>
                        <td>
                          <input type="date" name={`due_${u.unitId}`} className="input" defaultValue={u.selfAssessmentDueOn ?? ""} aria-label={`Hạn tự đánh giá của ${u.name}`} />
                        </td>
                        <td>
                          <input type="date" name={`insp_${u.unitId}`} className="input" defaultValue={u.inspectionPlannedOn ?? ""} aria-label={`Ngày kiểm tra dự kiến của ${u.name}`} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </ActionForm>
          </div>
        </details>
      )}
    </>
  );
}
