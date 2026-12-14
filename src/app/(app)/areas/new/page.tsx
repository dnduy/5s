import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { UnitSelect } from "@/components/admin/role-checkboxes";
import { todayVN } from "@/lib/dates";
import { db } from "@/server/db";
import { requirePagePerm } from "@/server/authz/guard";
import { createAreaAction } from "@/server/actions/admin";
import { listAreaTypes } from "@/server/services/areas";
import { listUnits } from "@/server/services/units";
import { pickableUsers } from "@/server/services/users";

export const metadata = { title: "Thêm khu vực" };

export default async function NewAreaPage() {
  const actor = await requirePagePerm("areas.manage");
  const [unitList, types, people] = await Promise.all([listUnits(db, actor), listAreaTypes(db), pickableUsers(db, actor)]);
  return (
    <>
      <PageHeader
        title="Thêm khu vực"
        actions={
          <Link className="btn" href="/areas">
            Quay lại danh sách
          </Link>
        }
      />
      <div className="card" style={{ maxWidth: 760 }}>
        <ActionForm action={createAreaAction} submitLabel="Tạo khu vực">
          <div className="form-grid">
            <div className="field">
              <label htmlFor="code">Mã khu vực</label>
              <input id="code" name="code" className="input" placeholder="VD: K-CNTT-LAB2" />
            </div>
            <div className="field">
              <label htmlFor="name">Tên khu vực</label>
              <input id="name" name="name" className="input" />
            </div>
            <div className="field">
              <label htmlFor="unitId">Đơn vị quản lý</label>
              <UnitSelect units={unitList} allowEmpty emptyLabel="Chọn đơn vị" />
            </div>
            <div className="field">
              <label htmlFor="areaTypeId">Loại khu vực (quyết định bộ tiêu chí)</label>
              <select id="areaTypeId" name="areaTypeId" className="input" defaultValue="">
                <option value="">Chọn loại khu vực</option>
                {types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                    {t.isPublicSpace ? " (công cộng, bắt buộc người phụ trách)" : ""}
                    {t.riskLevel === "high" ? " (rủi ro cao)" : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="responsibleUserId">Người phụ trách</label>
              <select id="responsibleUserId" name="responsibleUserId" className="input" defaultValue="">
                <option value="">Chưa gán</option>
                {people.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} {u.unitCode ? `(${u.unitCode})` : ""}
                  </option>
                ))}
              </select>
              <span className="help">Bắt buộc với khu vực công cộng.</span>
            </div>
            <div className="field">
              <label htmlFor="effectiveFrom">Phụ trách từ ngày</label>
              <input id="effectiveFrom" name="effectiveFrom" type="date" className="input" defaultValue={todayVN()} />
            </div>
            <div className="field full">
              <label htmlFor="notes">Ghi chú</label>
              <textarea id="notes" name="notes" className="textarea" />
            </div>
          </div>
        </ActionForm>
      </div>
    </>
  );
}
