import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { todayVN } from "@/lib/dates";
import { sp, type SearchParams } from "@/lib/search-params";
import { db } from "@/server/db";
import { createCrossRoundAction } from "@/server/actions/inspections";
import { pageData, requirePagePerm } from "@/server/authz/guard";
import { crossPairingProposal, roundFormOptions } from "@/server/services/inspections";

export const metadata = { title: "Kiểm tra chéo" };

export default async function CrossRoundPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requirePagePerm("inspections.schedule");
  const p = await searchParams;
  const o = await pageData(() => roundFormOptions(db, actor));
  const cycle = o.cycles.find((c) => c.id === sp(p, "cycle")) ?? o.cycles[0];
  const proposal = cycle ? await pageData(() => crossPairingProposal(db, actor, cycle.id)) : null;
  return (
    <>
      <PageHeader
        title="Kiểm tra chéo"
        sub="Hệ thống đề xuất cặp: ưu tiên đơn vị cùng nhóm, không tự chấm mình, không lặp cặp kỳ trước khi còn lựa chọn khác. Bạn có thể đổi người chấm trước khi tạo đợt."
        actions={
          <Link className="btn" href="/inspections">
            Quay lại
          </Link>
        }
      />
      {!cycle || !proposal ? (
        <div className="card">
          <p className="empty">Chưa có chu kỳ đang diễn ra.</p>
        </div>
      ) : (
        <>
          <div className="card" style={{ marginBottom: 13 }}>
            <ActionForm action={createCrossRoundAction} submitLabel="Tạo đợt kiểm tra chéo" pendingLabel="Đang tạo...">
              <input type="hidden" name="cycleId" value={cycle.id} />
              <div className="grid2">
                <label className="field">
                  <span className="lbl">Tên đợt</span>
                  <input className="input" name="name" defaultValue={`Kiểm tra chéo ${cycle.name}`} required maxLength={200} />
                </label>
                <label className="field">
                  <span className="lbl">Ngày kiểm tra</span>
                  <input className="input" type="date" name="plannedOn" defaultValue={todayVN()} required />
                </label>
              </div>
              {proposal.pairs.length === 0 ? (
                <p className="empty">Không ghép được cặp nào. Kiểm tra lại danh sách kiểm tra viên đủ điều kiện.</p>
              ) : (
                <div className="tbl-wrap">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Chọn</th>
                        <th>Đơn vị được kiểm tra</th>
                        <th>Người chấm</th>
                        <th className="hide-m">Ghi chú</th>
                      </tr>
                    </thead>
                    <tbody>
                      {proposal.pairs.map((pr) => (
                        <tr key={pr.inspectedUnitId}>
                          <td>
                            <input type="checkbox" name="pair[]" value={pr.inspectedUnitId} defaultChecked aria-label={`Chọn ${pr.inspectedName}`} />
                          </td>
                          <td>
                            <b>{pr.inspectedName}</b>
                            <div className="small muted">
                              {pr.samePeerGroup ? "Cùng nhóm so sánh" : "Khác nhóm so sánh"}
                              {pr.repeatsPrevious ? " · Lặp cặp kỳ trước (không còn lựa chọn khác)" : ""}
                            </div>
                          </td>
                          <td>
                            <select className="select" name={`inspector_${pr.inspectedUnitId}`} defaultValue={pr.inspectorUserId} aria-label={`Người chấm ${pr.inspectedName}`}>
                              {pr.alternatives.map((a) => (
                                <option key={a.id} value={a.id}>
                                  {a.name}
                                  {a.unitName ? ` · ${a.unitName}` : ""}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="hide-m">
                            <input className="input" name={`reason_${pr.inspectedUnitId}`} placeholder="Lý do đổi cặp (nếu có)" maxLength={500} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </ActionForm>
          </div>
          {proposal.unpaired.length > 0 && (
            <div className="msg msg-warn" role="status">
              Chưa ghép được: {proposal.unpaired.map((u) => `${u.inspectedName} (${u.reason})`).join("; ")}.
            </div>
          )}
          {proposal.exclusions.length > 0 && (
            <details className="card">
              <summary>
                <b>Lý do loại trừ ({proposal.exclusions.length})</b>
              </summary>
              <ul className="small" style={{ marginTop: 8 }}>
                {proposal.exclusions.map((e, i) => (
                  <li key={i}>
                    {e.inspectedName} không xếp {e.userName ? `${e.userName} (${e.candidateName})` : e.candidateName}: {e.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </>
  );
}
