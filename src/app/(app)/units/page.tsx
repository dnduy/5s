import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { UNIT_TYPES, unitTypeLabels } from "@/lib/labels";
import { db } from "@/server/db";
import { user } from "@/server/db/schema";
import { inArray } from "drizzle-orm";
import { hasPerm } from "@/server/authz/authorize";
import { requirePagePerm } from "@/server/authz/guard";
import { createUnitAction } from "@/server/actions/admin";
import { listUnits } from "@/server/services/units";

export const metadata = { title: "Đơn vị" };

export default async function UnitsPage() {
  const actor = await requirePagePerm(["units.manage", "areas.manage", "areas.assign_responsible", "dashboard.school", "dashboard.unit"]);
  const rows = await listUnits(db, actor, { includeInactive: hasPerm(actor, "units.manage") });
  const peopleIds = rows.flatMap((r) => [r.headUserId, r.focalUserId]).filter((x): x is string => !!x);
  const people = peopleIds.length
    ? new Map((await db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, peopleIds))).map((u) => [u.id, u.name]))
    : new Map<string, string>();
  const canManage = hasPerm(actor, "units.manage");
  return (
    <>
      <PageHeader title="Đơn vị" sub="Cơ cấu khoa, phòng, trung tâm và người chịu trách nhiệm 5S của từng đơn vị." />
      {UNIT_TYPES.map((t) => {
        const list = rows.filter((r) => r.type === t);
        if (!list.length) return null;
        return (
          <div className="card" key={t} style={{ marginBottom: 14 }}>
            <div className="card-head">
              <h3>
                {unitTypeLabels[t]} ({list.length})
              </h3>
            </div>
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Mã</th>
                    <th>Tên đơn vị</th>
                    <th>Trưởng đơn vị</th>
                    <th>Đầu mối 5S</th>
                    <th className="num">Khu vực</th>
                    <th className="num">Người dùng</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((u) => (
                    <tr key={u.id}>
                      <td className="mono">{u.code}</td>
                      <td>
                        <Link href={`/units/${u.id}`}>
                          <b>{u.name}</b>
                        </Link>
                        {!u.isActive && <span className="pill pill-gray" style={{ marginLeft: 6 }}>Ngừng hoạt động</span>}
                      </td>
                      <td>{u.headUserId ? people.get(u.headUserId) : <span className="muted">Chưa gán</span>}</td>
                      <td>{u.focalUserId ? people.get(u.focalUserId) : <span className="muted">Chưa gán</span>}</td>
                      <td className="num">{u.areaCount}</td>
                      <td className="num">{u.userCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
      {canManage && (
        <div className="card" style={{ maxWidth: 760 }}>
          <div className="card-head">
            <h3>Thêm đơn vị</h3>
          </div>
          <ActionForm action={createUnitAction} submitLabel="Thêm đơn vị" resetOnSuccess>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="code">Mã đơn vị</label>
                <input id="code" name="code" className="input" placeholder="VD: K-CK" />
              </div>
              <div className="field">
                <label htmlFor="type">Loại</label>
                <select id="type" name="type" className="input" defaultValue="faculty">
                  {UNIT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {unitTypeLabels[t]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field full">
                <label htmlFor="name">Tên đơn vị</label>
                <input id="name" name="name" className="input" />
              </div>
            </div>
          </ActionForm>
        </div>
      )}
    </>
  );
}
