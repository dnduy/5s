import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { UNIT_TYPES, riskLevelLabels, unitTypeLabels } from "@/lib/labels";
import { db } from "@/server/db";
import { hasPerm } from "@/server/authz/authorize";
import { pageData, requirePagePerm } from "@/server/authz/guard";
import { updateUnitAction } from "@/server/actions/admin";
import { listAreas } from "@/server/services/areas";
import { getUnit, unitMembers } from "@/server/services/units";

export const metadata = { title: "Đơn vị" };

export default async function UnitDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePagePerm(["units.manage", "areas.manage", "areas.assign_responsible", "dashboard.school", "dashboard.unit"]);
  const { id } = await params;
  const unit = await pageData(() => getUnit(db, actor, id));
  const [members, areaRows] = await Promise.all([unitMembers(db, unit.id), listAreas(db, actor, { unitId: unit.id })]);
  const canManage = hasPerm(actor, "units.manage");
  const nameOf = (uid: string | null) => members.find((m) => m.id === uid)?.name ?? "Chưa gán";
  return (
    <>
      <PageHeader
        title={unit.name}
        sub={`${unit.code} · ${unitTypeLabels[unit.type]}`}
        actions={
          <Link className="btn" href="/units">
            Tất cả đơn vị
          </Link>
        }
      />
      <div className="grid2b">
        <div className="card">
          <div className="card-head">
            <h3>Khu vực của đơn vị ({areaRows.length})</h3>
            <Link className="btn btn-sm" href={`/areas?unit=${unit.id}`}>
              Mở danh sách khu vực
            </Link>
          </div>
          {areaRows.length === 0 ? (
            <p className="empty">Đơn vị chưa có khu vực.</p>
          ) : (
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Khu vực</th>
                    <th>Loại</th>
                    <th>Người phụ trách</th>
                  </tr>
                </thead>
                <tbody>
                  {areaRows.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <Link href={`/areas/${a.id}`}>
                          <b>{a.name}</b>
                        </Link>
                        <div className="small muted mono">{a.code}</div>
                      </td>
                      <td>
                        {a.areaTypeName}
                        {a.riskLevel === "high" && <span className="pill pill-kem" style={{ marginLeft: 6 }}>{riskLevelLabels.high}</span>}
                      </td>
                      <td>{a.responsibleName ?? <span className="pill pill-over">Thiếu người phụ trách</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="card">
          <div className="card-head">
            <h3>Người chịu trách nhiệm</h3>
          </div>
          {canManage ? (
            <ActionForm action={updateUnitAction.bind(null, unit.id)} submitLabel="Lưu đơn vị">
              <div className="field">
                <label htmlFor="name">Tên đơn vị</label>
                <input id="name" name="name" className="input" defaultValue={unit.name} />
              </div>
              <div className="field">
                <label htmlFor="type">Loại</label>
                <select id="type" name="type" className="input" defaultValue={unit.type}>
                  {UNIT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {unitTypeLabels[t]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="headUserId">Trưởng đơn vị</label>
                <select id="headUserId" name="headUserId" className="input" defaultValue={unit.headUserId ?? ""}>
                  <option value="">Chưa gán</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="focalUserId">Đầu mối 5S</label>
                <select id="focalUserId" name="focalUserId" className="input" defaultValue={unit.coordinatorUserId ?? ""}>
                  <option value="">Chưa gán</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <span className="help">Danh sách gồm người dùng thuộc đơn vị này. Vai trò được quản trị hệ thống gán ở màn hình Người dùng.</span>
              </div>
              <label className="chip" style={{ cursor: "pointer" }}>
                <input type="checkbox" name="isActive" defaultChecked={unit.isActive} /> Đơn vị đang hoạt động
              </label>
            </ActionForm>
          ) : (
            <dl className="dl">
              <dt>Trưởng đơn vị</dt>
              <dd>{nameOf(unit.headUserId)}</dd>
              <dt>Đầu mối 5S</dt>
              <dd>{nameOf(unit.coordinatorUserId)}</dd>
              <dt>Số người dùng</dt>
              <dd>{members.length}</dd>
            </dl>
          )}
        </div>
      </div>
    </>
  );
}
