import Link from "next/link";
import { ClassPill, ScoreBar } from "@/components/results/class-pill";
import { fmtNum, fmtVN } from "@/lib/dates";
import { peerGroupLabel, type Classification } from "@/lib/labels";
import type { UnitDashboard } from "@/server/services/dashboard";
import { SBars, TaskRow, TrendChart } from "./charts";

export function UnitDashboardView({ d, today }: { d: UnitDashboard; today: string }) {
  return (
    <>
      {d.safetyOverdue.length > 0 && (
        <div className="alert-banner" role="alert">
          <div>
            <b>{d.safetyOverdue.length} việc khắc phục an toàn của đơn vị đã quá hạn</b>
            <p>{d.safetyOverdue.map((s) => `${s.description} tại ${s.areaName} (hạn ${fmtVN(s.dueOn)})`).join(" · ")}</p>
          </div>
          <Link className="btn" href="/corrective?view=overdue">
            Xử lý ngay
          </Link>
        </div>
      )}

      <div className="kpis">
        {d.position.map((p) => (
          <div className="kpi" key={p.peerGroup}>
            <div className="lbl">{peerGroupLabel(p.peerGroup)}</div>
            <div className="val">
              {fmtNum(p.score)}
              <small> /100</small>
            </div>
            <div className="delta">{p.rank ? `Tạm xếp ${p.rank}/${p.rankOf} trong nhóm` : "Chưa có điểm kỳ này"}</div>
          </div>
        ))}
        <div className="kpi">
          <div className="lbl">Việc khắc phục gấp</div>
          <div className="val">{d.urgent.length}</div>
          <div className="delta down">Quá hạn hoặc đến hạn trong 7 ngày</div>
        </div>
        <div className="kpi">
          <div className="lbl">Thẻ đỏ chưa xử lý</div>
          <div className="val">{d.redTags.open}</div>
          <div className="delta warn">
            {d.redTags.reviewDays === null ? "Chưa đặt mốc xem xét" : `${d.redTags.stale} thẻ quá mốc ${d.redTags.reviewDays} ngày`}
          </div>
        </div>
      </div>

      <div className="grid2">
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Điểm kỳ hiện tại theo khu vực</h3>
              <p className="hint">
                {d.current ? `${d.current.name}. Điểm tạm tính, chốt khi đóng kỳ.` : "Không có kỳ đang mở."}
              </p>
            </div>
            <Link href="/self-assessments">Tự đánh giá →</Link>
          </div>
          <table className="tbl">
            <thead>
              <tr>
                <th>Khu vực</th>
                <th className="num">Điểm</th>
                <th className="hide-m">Xếp loại</th>
                <th className="num">Quá hạn</th>
              </tr>
            </thead>
            <tbody>
              {d.areas.map((a) => (
                <tr key={a.areaId}>
                  <td>
                    <b>{a.areaName}</b>
                    <br />
                    <span className="small muted">{peerGroupLabel(a.peerGroup)}</span>
                  </td>
                  <td className="num">
                    <ScoreBar score={a.score} />
                  </td>
                  <td className="hide-m">
                    <ClassPill value={a.classification as Classification | null} />
                  </td>
                  <td className="num">{a.overdueCount || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!d.areas.length && <p className="hint">Đơn vị chưa có khu vực trong kỳ đang mở.</p>}
        </div>
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Điểm theo từng chữ S</h3>
              <p className="hint">Trung bình các khu vực đã có điểm</p>
            </div>
          </div>
          {d.groupScores ? <SBars scores={d.groupScores} /> : <p className="hint">Chưa có điểm kỳ này.</p>}
          <h4 className="sep-top">Tiêu chí hay bị chấm thấp</h4>
          {d.riskCriteria.length ? (
            <ol className="small" style={{ paddingLeft: 18 }}>
              {d.riskCriteria.map((f) => (
                <li key={f.code}>
                  <span className="mono">{f.code}</span> {f.content}: {f.times} lần trong {f.cyclesHit} kỳ
                </li>
              ))}
            </ol>
          ) : (
            <p className="hint">Chưa có tiêu chí nào bị chấm thấp lặp lại.</p>
          )}
        </div>
      </div>

      <div className="grid2b">
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Xu hướng điểm đơn vị</h3>
              <p className="hint">Các kỳ đã đóng gần nhất</p>
            </div>
            {d.latest && <Link href={`/reports?cycle=${d.latest.id}`}>Báo cáo kỳ →</Link>}
          </div>
          <TrendChart points={d.trend} label="Biểu đồ xu hướng điểm 5S của đơn vị" />
          <div className="placeholder-box" style={{ marginTop: 8 }}>
            Dự báo kỳ tới sẽ hiển thị ở đây khi có đủ dữ liệu các kỳ trước.
          </div>
        </div>
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Việc cần xử lý trước</h3>
              <p className="hint">Ưu tiên: an toàn, quá hạn, sắp đến hạn</p>
            </div>
            <Link href="/corrective">Tất cả việc →</Link>
          </div>
          {d.urgent.length ? d.urgent.map((t) => <TaskRow key={t.id} t={t} today={today} />) : <p className="hint">Không có việc gấp.</p>}
          {d.latestRank.length > 0 && d.latest && (
            <p className="small sep-top">
              Kỳ đã đóng gần nhất ({d.latest.name}):{" "}
              {d.latestRank.map((r) => `${peerGroupLabel(r.peerGroup)} hạng ${r.rank ?? "-"}/${r.rankOf}`).join(", ")}.
            </p>
          )}
        </div>
      </div>
    </>
  );
}
