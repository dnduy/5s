import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { ClassPill, ScoreBar } from "@/components/results/class-pill";
import { ActionForm } from "@/components/ui/action-form";
import { fmtVN } from "@/lib/dates";
import { cycleStatusLabels, peerGroupLabel } from "@/lib/labels";
import { db } from "@/server/db";
import { pageData, requirePagePerm } from "@/server/authz/guard";
import { closeCycleAction } from "@/server/actions/cycles";
import { closePreview } from "@/server/services/cycle-close";

export const metadata = { title: "Đóng chu kỳ" };

export default async function CloseCyclePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePagePerm(["cycles.close"]);
  const { id } = await params;
  const p = await pageData(() => closePreview(db, actor, id));
  const byGroup = new Map<string, typeof p.unitResults>();
  for (const u of p.unitResults) byGroup.set(u.peerGroup, [...(byGroup.get(u.peerGroup) ?? []), u]);

  return (
    <>
      <PageHeader
        title={`Đóng chu kỳ ${p.cycle.name}`}
        sub={
          <>
            <span className="mono">{p.cycle.code}</span> · {fmtVN(p.cycle.startsOn)} - {fmtVN(p.cycle.endsOn)} · {cycleStatusLabels[p.cycle.status]}
          </>
        }
        actions={
          <Link className="btn" href={`/cycles/${id}`}>
            Quay lại tiến độ
          </Link>
        }
      />
      {!p.canClose ? (
        <div className="msg msg-warn" role="status">
          Chu kỳ này {p.cycle.status === "closed" ? "đã đóng" : "chưa mở"}, không đóng được.{" "}
          {p.cycle.status === "closed" && <Link href={`/reports?cycle=${id}`}>Xem báo cáo kỳ</Link>}
        </div>
      ) : (
        <div className="alert-banner" role="note">
          <b>Đóng kỳ là bước không làm lại được.</b> Sau khi đóng, mọi phiếu tự đánh giá và kiểm tra của kỳ bị khóa, điểm chính thức và xếp
          hạng được chốt để làm mốc so sánh cho kỳ sau.
        </div>
      )}

      <div className="kpis">
        <div className="kpi">
          <div className="lbl">Khu vực có điểm chính thức</div>
          <div className="val">
            {p.withOfficial}
            <small>/{p.areasTotal}</small>
          </div>
        </div>
        <div className="kpi">
          <div className="lbl">Phiếu tự đánh giá chưa duyệt</div>
          <div className="val">{p.pendingSelf}</div>
        </div>
        <div className="kpi">
          <div className="lbl">Phiếu kiểm tra chưa công bố</div>
          <div className="val">{p.pendingInspection}</div>
        </div>
        <div className="kpi">
          <div className="lbl">Đơn vị cần cải thiện</div>
          <div className="val">{new Set(p.needsImprovement.map((u) => u.unitId)).size}</div>
        </div>
      </div>

      {(p.pendingSelf > 0 || p.pendingInspection > 0) && (
        <div className="msg msg-warn" role="status">
          Còn phiếu chưa xong. Nếu đóng bây giờ, các phiếu này bị khóa và không được tính điểm.
        </div>
      )}

      <div className="card">
        <div className="card-head">
          <h3>Kết quả sẽ chốt, xếp hạng trong từng nhóm</h3>
        </div>
        {[...byGroup.entries()].map(([g, rows]) => (
          <div key={g} style={{ marginBottom: 14 }}>
            <h4 style={{ margin: "8px 0" }}>{peerGroupLabel(g)}</h4>
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th className="num">#</th>
                    <th>Đơn vị</th>
                    <th>Điểm</th>
                    <th>Xếp loại</th>
                    <th className="num">Khu vực</th>
                  </tr>
                </thead>
                <tbody>
                  {[...rows]
                    .sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999))
                    .map((u) => (
                      <tr key={u.unitId}>
                        <td className="num">{u.rank ? `${u.rank}/${u.rankOf}` : "-"}</td>
                        <td>{u.unitName}</td>
                        <td>
                          <ScoreBar score={u.score} />
                        </td>
                        <td>
                          <ClassPill value={u.classification} />
                        </td>
                        <td className="num">{u.areaCount}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
        {p.withoutOfficial.length > 0 && (
          <details className="sep-top">
            <summary className="small">{p.withoutOfficial.length} khu vực chưa có điểm chính thức (không tính vào xếp hạng)</summary>
            <ul className="small" style={{ paddingLeft: 18 }}>
              {p.withoutOfficial.map((a) => (
                <li key={a.areaId}>
                  {a.unitName}: <span className="mono">{a.areaCode}</span> {a.areaName}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      {p.canClose && (
        <div className="card" style={{ marginTop: 14 }}>
          <div className="card-head">
            <h3>Xác nhận đóng kỳ</h3>
          </div>
          <ActionForm action={closeCycleAction.bind(null, id)} submitLabel="Đóng chu kỳ" submitClass="btn btn-danger">
            <label className="field">
              <span>
                Nhập lại mã chu kỳ <b className="mono">{p.cycle.code}</b> để xác nhận
              </span>
              <input name="confirmCode" className="input mono" autoComplete="off" required />
            </label>
          </ActionForm>
        </div>
      )}
    </>
  );
}
