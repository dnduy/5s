import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { CycleInfoFields } from "@/components/cycles/cycle-info-fields";
import { WizardSteps } from "@/components/cycles/wizard-steps";
import { fmtVN } from "@/lib/dates";
import { criteriaSetStatusLabels } from "@/lib/labels";
import { sp, type SearchParams } from "@/lib/search-params";
import { db } from "@/server/db";
import { pageData, requirePagePerm } from "@/server/authz/guard";
import {
  deleteCycleAction,
  openCycleAction,
  setCycleCriteriaSetsAction,
  setCycleUnitDatesAction,
  updateCycleInfoAction,
} from "@/server/actions/cycles";
import { loadCycleSetup, openBlockers, selectableSets } from "@/server/services/cycles";
import { listUnits } from "@/server/services/units";

export const metadata = { title: "Thiết lập chu kỳ" };

export default async function CycleSetupPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SearchParams;
}) {
  const actor = await requirePagePerm("cycles.manage");
  const { id } = await params;
  const raw = Number(sp(await searchParams, "step") ?? "1");
  const step = (raw === 2 || raw === 3 ? raw : 1) as 1 | 2 | 3;
  const s = await pageData(() => loadCycleSetup(db, actor, id));
  if (s.cycle.status !== "draft") redirect(`/cycles/${id}`);
  const header = (
    <PageHeader
      title={s.cycle.name}
      sub={
        <>
          <span className="mono">{s.cycle.code}</span> · {fmtVN(s.cycle.startsOn)} - {fmtVN(s.cycle.endsOn)} · Đang chuẩn bị
        </>
      }
      actions={
        <Link className="btn" href="/cycles">
          Danh sách chu kỳ
        </Link>
      }
    />
  );
  const tabs = (
    <div className="tabs" role="navigation">
      {[1, 2, 3].map((n) => (
        <Link key={n} href={`/cycles/${id}/setup?step=${n}`} className={step === n ? "active" : ""}>
          Bước {n}
        </Link>
      ))}
    </div>
  );

  if (step === 1) {
    const units = await listUnits(db, actor);
    return (
      <>
        {header}
        <WizardSteps step={1} />
        {tabs}
        <div className="card">
          <ActionForm action={updateCycleInfoAction.bind(null, id)} submitLabel="Lưu và sang bước 2">
            <CycleInfoFields
              units={units}
              d={{ ...s.cycle, unitIds: s.units.map((u) => u.unitId) }}
            />
          </ActionForm>
        </div>
        <div className="card" style={{ marginTop: 14 }}>
          <div className="card-head">
            <h3>Xóa chu kỳ đang chuẩn bị</h3>
          </div>
          <ActionForm
            action={deleteCycleAction.bind(null, id)}
            submitLabel="Xóa chu kỳ"
            submitClass="btn btn-danger"
            confirm="Xóa chu kỳ này? Bộ tiêu chí không bị ảnh hưởng."
          />
        </div>
      </>
    );
  }

  if (step === 2) {
    const sets = await selectableSets(
      db,
      s.required.map((r) => r.id),
    );
    return (
      <>
        {header}
        <WizardSteps step={2} />
        {tabs}
        <div className="card">
          <p className="hint" style={{ marginBottom: 12 }}>
            Chọn phiên bản tiêu chí cho từng loại khu vực có trong các đơn vị tham gia. Khi mở chu kỳ, phiên bản đang ở bản nháp
            sẽ bị khóa, không sửa được nữa.
          </p>
          {s.required.length === 0 ? (
            <p className="empty">Các đơn vị tham gia chưa có khu vực nào. Quay lại bước 1 hoặc thêm khu vực trước.</p>
          ) : (
            <ActionForm action={setCycleCriteriaSetsAction.bind(null, id)} submitLabel="Lưu và sang bước 3">
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Loại khu vực</th>
                      <th className="num">Số khu vực</th>
                      <th>Phiên bản tiêu chí</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.required.map((t) => {
                      const opts = sets.filter((x) => x.areaTypeId === t.id);
                      const cur = s.chosen.find((c) => c.areaTypeId === t.id)?.criteriaSetId ?? opts[0]?.id ?? "";
                      return (
                        <tr key={t.id}>
                          <td>{t.name}</td>
                          <td className="num">{t.areaCount}</td>
                          <td>
                            {opts.length === 0 ? (
                              <span className="err small">
                                Chưa có phiên bản nào có tiêu chí. <Link href="/criteria">Tạo hoặc import bộ tiêu chí</Link>.
                              </span>
                            ) : (
                              <select name={`set_${t.id}`} className="input" defaultValue={cur} aria-label={`Phiên bản cho ${t.name}`}>
                                <option value="">Chưa chọn</option>
                                {opts.map((o) => (
                                  <option key={o.id} value={o.id}>
                                    {o.versionLabel} · {o.criteriaCount} tiêu chí · {criteriaSetStatusLabels[o.status]}
                                    {o.isDemo ? " · dữ liệu mẫu" : ""}
                                  </option>
                                ))}
                              </select>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </ActionForm>
          )}
        </div>
      </>
    );
  }

  const blockers = await openBlockers(db, id);
  return (
    <>
      {header}
      <WizardSteps step={3} />
      {tabs}
      <div className="card">
        <div className="card-head">
          <h3>Hạn tự đánh giá và ngày kiểm tra dự kiến</h3>
        </div>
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
                {s.units.map((u) => (
                  <tr key={u.unitId}>
                    <td>
                      <span className="mono">{u.code}</span> {u.name}
                    </td>
                    <td>
                      <input
                        type="date"
                        name={`due_${u.unitId}`}
                        className="input"
                        defaultValue={u.selfAssessmentDueOn ?? ""}
                        min={s.cycle.startsOn}
                        max={s.cycle.endsOn}
                        aria-label={`Hạn tự đánh giá của ${u.name}`}
                      />
                    </td>
                    <td>
                      <input
                        type="date"
                        name={`insp_${u.unitId}`}
                        className="input"
                        defaultValue={u.inspectionPlannedOn ?? ""}
                        min={s.cycle.startsOn}
                        max={s.cycle.endsOn}
                        aria-label={`Ngày kiểm tra dự kiến của ${u.name}`}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ActionForm>
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <div className="card-head">
          <h3>Mở chu kỳ</h3>
        </div>
        {blockers.length > 0 ? (
          <div className="msg msg-warn">
            Chưa mở được:
            <ul>
              {blockers.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="hint" style={{ marginBottom: 10 }}>
            Khi mở: {s.chosen.filter((c) => c.status === "draft").length} bộ tiêu chí đang ở bản nháp sẽ bị khóa; mỗi đơn vị có
            một kế hoạch để lập và nộp; Trưởng đơn vị và Đầu mối 5S nhận thông báo. Không thể mở lại hay quay về chuẩn bị.
          </p>
        )}
        <ActionForm
          action={openCycleAction.bind(null, id)}
          submitLabel="Mở chu kỳ"
          pendingLabel="Đang mở..."
          confirm="Mở chu kỳ và khóa các bộ tiêu chí đã chọn? Thao tác này không hoàn tác được."
        />
      </div>
    </>
  );
}
