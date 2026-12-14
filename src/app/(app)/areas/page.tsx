import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { UnitSelect } from "@/components/admin/role-checkboxes";
import { riskLevelLabels } from "@/lib/labels";
import { sp, type SearchParams } from "@/lib/search-params";
import { db } from "@/server/db";
import { hasPerm, orgViewScope } from "@/server/authz/authorize";
import { requirePagePerm } from "@/server/authz/guard";
import { listAreas, listAreaTypes } from "@/server/services/areas";
import { listUnits } from "@/server/services/units";

export const metadata = { title: "Khu vực" };

export default async function AreasPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requirePagePerm(["units.manage", "areas.manage", "areas.assign_responsible", "dashboard.school", "dashboard.unit"]);
  const p = await searchParams;
  const f = {
    unitId: sp(p, "unit"),
    areaTypeId: sp(p, "type"),
    q: sp(p, "q"),
    missingResponsible: sp(p, "missing") === "1",
    includeInactive: sp(p, "inactive") === "1",
  };
  const [rows, unitList, types] = await Promise.all([listAreas(db, actor, f), listUnits(db, actor), listAreaTypes(db)]);
  const missing = rows.filter((r) => !r.responsibleId).length;
  const isSchool = orgViewScope(actor) === "global";
  return (
    <>
      <PageHeader
        title="Khu vực"
        sub="Mỗi khu vực thuộc một đơn vị, dùng bộ tiêu chí theo loại khu vực và có một người phụ trách tại mỗi thời điểm."
        actions={
          hasPerm(actor, "areas.manage") ? (
            <Link className="btn btn-primary" href="/areas/new">
              Thêm khu vực
            </Link>
          ) : null
        }
      />
      {missing > 0 && (
        <div className="alert-banner" role="note">
          <b>{missing} khu vực chưa có người phụ trách.</b> Khu vực công cộng bắt buộc có người phụ trách cá nhân.{" "}
          <Link href="/config-warnings">Xem cảnh báo cấu hình</Link>
        </div>
      )}
      <form className="card no-print" method="get" style={{ marginBottom: 14 }}>
        <div className="form-grid" style={{ gridTemplateColumns: "repeat(4,minmax(0,1fr))" }}>
          <div className="field">
            <label htmlFor="q">Tìm khu vực</label>
            <input id="q" name="q" className="input" defaultValue={f.q} />
          </div>
          {isSchool && (
            <div className="field">
              <label htmlFor="unit">Đơn vị</label>
              <UnitSelect units={unitList} id="unit" name="unit" defaultValue={f.unitId} emptyLabel="Tất cả đơn vị" />
            </div>
          )}
          <div className="field">
            <label htmlFor="type">Loại khu vực</label>
            <select id="type" name="type" className="input" defaultValue={f.areaTypeId ?? ""}>
              <option value="">Tất cả loại</option>
              {types.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <span className="lbl-txt">Tùy chọn</span>
            <label className="chip">
              <input type="checkbox" name="missing" value="1" defaultChecked={f.missingResponsible} /> Chỉ khu vực thiếu người phụ trách
            </label>
          </div>
        </div>
        <button className="btn" type="submit">
          Lọc
        </button>
      </form>
      <div className="card">
        <div className="card-head">
          <h3>{rows.length} khu vực</h3>
        </div>
        {rows.length === 0 ? (
          <p className="empty">Không có khu vực phù hợp bộ lọc.</p>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Khu vực</th>
                  <th>Đơn vị</th>
                  <th>Loại khu vực</th>
                  <th>Người phụ trách hôm nay</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <Link href={`/areas/${a.id}`}>
                        <b>{a.name}</b>
                      </Link>
                      <div className="small muted mono">{a.code}</div>
                    </td>
                    <td>{a.unitCode}</td>
                    <td>
                      {a.areaTypeName}
                      {a.riskLevel === "high" && (
                        <span className="pill pill-kem" style={{ marginLeft: 6 }}>
                          {riskLevelLabels.high}
                        </span>
                      )}
                      {a.isPublicSpace && (
                        <span className="pill pill-tot" style={{ marginLeft: 6 }}>
                          Công cộng
                        </span>
                      )}
                    </td>
                    <td>{a.responsibleName ?? <span className="pill pill-over">Thiếu người phụ trách</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
