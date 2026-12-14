import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { fmtVN, todayVN } from "@/lib/dates";
import { sp, type SearchParams } from "@/lib/search-params";
import { db } from "@/server/db";
import { createRoundAction } from "@/server/actions/inspections";
import { pageData, requirePagePerm } from "@/server/authz/guard";
import { roundFormOptions } from "@/server/services/inspections";

export const metadata = { title: "Lập đợt kiểm tra" };

export default async function NewRoundPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requirePagePerm("inspections.schedule");
  const p = await searchParams;
  const o = await pageData(() => roundFormOptions(db, actor));
  const cycle = o.cycles.find((c) => c.id === sp(p, "cycle")) ?? o.cycles[0];
  const type = sp(p, "type") === "surprise" ? "surprise" : "periodic";
  const units = o.units.filter((u) => u.cycleId === cycle?.id);
  const today = todayVN();
  return (
    <>
      <PageHeader
        title="Lập đợt kiểm tra"
        sub="Chọn đơn vị và người chấm. Hệ thống tạo một phiếu kiểm tra cho mỗi khu vực đang hoạt động của đơn vị."
        actions={
          <Link className="btn" href="/inspections">
            Quay lại
          </Link>
        }
      />
      {!cycle ? (
        <div className="card">
          <p className="empty">Chưa có chu kỳ đang diễn ra nên chưa lập được đợt kiểm tra.</p>
        </div>
      ) : (
        <div className="card">
          {o.cycles.length > 1 && (
            <form className="row" style={{ marginBottom: 10 }}>
              <label className="field">
                <span className="lbl">Chu kỳ</span>
                <select className="select" name="cycle" defaultValue={cycle.id}>
                  {o.cycles.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <input type="hidden" name="type" value={type} />
              <button className="btn" type="submit">
                Đổi chu kỳ
              </button>
            </form>
          )}
          <ActionForm action={createRoundAction} submitLabel="Tạo đợt kiểm tra" pendingLabel="Đang tạo...">
            <input type="hidden" name="cycleId" value={cycle.id} />
            <div className="grid2">
              <label className="field">
                <span className="lbl">Loại kiểm tra</span>
                <select className="select" name="type" defaultValue={type}>
                  <option value="periodic">Định kỳ (tính vào kết quả chính thức)</option>
                  <option value="surprise">Đột xuất (không tính vào kết quả chính thức)</option>
                </select>
              </label>
              <label className="field">
                <span className="lbl">Ngày kiểm tra</span>
                <input className="input" type="date" name="plannedOn" defaultValue={today} required />
              </label>
            </div>
            <label className="field">
              <span className="lbl">Tên đợt</span>
              <input className="input" name="name" defaultValue={`Kiểm tra ${cycle.name}`} required maxLength={200} />
            </label>
            {o.assessors.length === 0 ? (
              <div className="msg msg-warn" role="status">
                Chưa có kiểm tra viên nào đủ điều kiện. Kiểm tra viên cần hoàn thành khóa Kiểm tra viên nội bộ trước khi được giao chấm.
              </div>
            ) : null}
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Chọn</th>
                    <th>Đơn vị</th>
                    <th className="hide-m">Kiểm tra dự kiến</th>
                    <th>Người chấm</th>
                  </tr>
                </thead>
                <tbody>
                  {units.map((u) => (
                    <tr key={u.unitId}>
                      <td>
                        <input type="checkbox" name="unit[]" value={u.unitId} aria-label={`Chọn ${u.name}`} />
                      </td>
                      <td>
                        <b>{u.name}</b>
                        <div className="small muted">
                          {u.code} · {u.areaCount} khu vực
                        </div>
                      </td>
                      <td className="hide-m small">{u.plannedOn ? fmtVN(u.plannedOn) : "—"}</td>
                      <td>
                        <select className="select" name={`assessor_${u.unitId}`} defaultValue="" aria-label={`Người chấm ${u.name}`}>
                          <option value="">Chọn người chấm</option>
                          {o.assessors
                            .filter((a) => a.isCoordinator || a.unitId !== u.unitId)
                            .map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name}
                                {a.isCoordinator ? " (Ban Điều phối)" : ""}
                              </option>
                            ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="small muted" style={{ margin: "8px 0" }}>
              Hệ thống từ chối người đang phụ trách khu vực, tài khoản quản trị và người đã duyệt phiếu tự đánh giá của khu vực trong kỳ.
            </p>
          </ActionForm>
        </div>
      )}
    </>
  );
}
