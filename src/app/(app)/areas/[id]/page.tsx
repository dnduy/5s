import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { fmtVN, todayVN } from "@/lib/dates";
import { riskLevelLabels } from "@/lib/labels";
import { sp, type SearchParams } from "@/lib/search-params";
import { db } from "@/server/db";
import { can, hasPerm } from "@/server/authz/authorize";
import { pageData, requirePagePerm } from "@/server/authz/guard";
import { assignResponsibleAction, updateAreaAction } from "@/server/actions/admin";
import { assignmentHistory, getArea, listAreaTypes, responsibleOn } from "@/server/services/areas";
import { listUnits } from "@/server/services/units";
import { pickableUsers } from "@/server/services/users";

export const metadata = { title: "Khu vực" };

export default async function AreaDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SearchParams;
}) {
  const actor = await requirePagePerm(["units.manage", "areas.manage", "areas.assign_responsible", "dashboard.school", "dashboard.unit"]);
  const { id } = await params;
  const created = sp(await searchParams, "created");
  const area = await pageData(() => getArea(db, actor, id));
  const today = todayVN();
  const canAssign = can(actor, "areas.assign_responsible", { unitId: area.unitId });
  const canEdit = hasPerm(actor, "areas.manage");
  const [current, history] = await Promise.all([responsibleOn(db, area.id, today), assignmentHistory(db, area.id)]);
  const people = canAssign ? await pickableUsers(db, actor) : [];
  const types = canEdit ? await listAreaTypes(db) : [];
  const unitOptions = canEdit ? await listUnits(db, actor) : [];
  return (
    <>
      <PageHeader
        title={area.name}
        sub={
          <>
            <span className="mono">{area.code}</span> · {area.unitName} · {area.areaTypeName}
            {area.riskLevel === "high" ? ` · ${riskLevelLabels.high}` : ""}
          </>
        }
        actions={
          <Link className="btn" href="/areas">
            Tất cả khu vực
          </Link>
        }
      />
      {created && <div className="msg msg-ok">Đã tạo khu vực.</div>}
      {!current && (
        <div className="alert-banner" role="note">
          <b>Thiếu người phụ trách.</b>{" "}
          {area.isPublicSpace ? "Khu vực công cộng bắt buộc có người phụ trách cá nhân." : "Gán người phụ trách để giao việc và cảnh báo đúng người."}
        </div>
      )}
      <div className="grid2b">
        <div className="card">
          <div className="card-head">
            <h3>Người phụ trách</h3>
          </div>
          <dl className="dl" style={{ marginBottom: 12 }}>
            <dt>Hiện tại</dt>
            <dd>{current ? current.name : "Chưa gán"}</dd>
          </dl>
          {canAssign && (
            <ActionForm action={assignResponsibleAction.bind(null, area.id)} submitLabel="Đổi người phụ trách">
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="userId">Người phụ trách mới</label>
                  <select id="userId" name="userId" className="input" defaultValue="">
                    <option value="">Chọn người</option>
                    {people.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} {u.unitCode ? `(${u.unitCode})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="effectiveFrom">Có hiệu lực từ ngày</label>
                  <input id="effectiveFrom" name="effectiveFrom" type="date" className="input" defaultValue={today} />
                  <span className="help">Người trước đó được ghi nhận phụ trách đến hết ngày liền trước.</span>
                </div>
              </div>
            </ActionForm>
          )}
          <h4 style={{ marginTop: 18 }}>Lịch sử phụ trách</h4>
          {history.length === 0 ? (
            <p className="empty">Chưa có lịch sử.</p>
          ) : (
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Người phụ trách</th>
                    <th>Từ ngày</th>
                    <th>Đến ngày</th>
                    <th>Người giao</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((h) => (
                    <tr key={h.id}>
                      <td>{h.userName}</td>
                      <td>{fmtVN(h.effectiveFrom)}</td>
                      <td>{h.effectiveTo ? fmtVN(h.effectiveTo) : "Đang phụ trách"}</td>
                      <td>{h.assignedByName ?? "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="card">
          <div className="card-head">
            <h3>Thông tin khu vực</h3>
          </div>
          {canEdit ? (
            <ActionForm action={updateAreaAction.bind(null, area.id)} submitLabel="Lưu khu vực">
              <div className="field">
                <label htmlFor="name">Tên khu vực</label>
                <input id="name" name="name" className="input" defaultValue={area.name} />
              </div>
              <div className="field">
                <label htmlFor="unitId">Đơn vị quản lý</label>
                <select id="unitId" name="unitId" className="input" defaultValue={area.unitId}>
                  {unitOptions.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="areaTypeId">Loại khu vực</label>
                <select id="areaTypeId" name="areaTypeId" className="input" defaultValue={area.areaTypeId}>
                  {types.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="notes">Ghi chú</label>
                <textarea id="notes" name="notes" className="textarea" defaultValue={area.notes ?? ""} />
              </div>
              <label className="chip" style={{ cursor: "pointer" }}>
                <input type="checkbox" name="isActive" defaultChecked={area.isActive} /> Khu vực đang sử dụng
              </label>
            </ActionForm>
          ) : (
            <dl className="dl">
              <dt>Đơn vị</dt>
              <dd>{area.unitName}</dd>
              <dt>Loại khu vực</dt>
              <dd>{area.areaTypeName}</dd>
              <dt>Ghi chú</dt>
              <dd>{area.notes ?? "–"}</dd>
            </dl>
          )}
        </div>
      </div>
    </>
  );
}
