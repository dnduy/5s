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
            <p>
              {d.safetyOverdue
                .map((s) => `${s.description} tại ${s.areaName} (hạn ${fmtVN(s.dueOn)})`)
                .join(" · ")}
            </p>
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
            <div className="delta">
              {p.rank ? `Tạm xếp ${p.rank}/${p.rankOf} trong nhóm` : "Chưa có điểm kỳ này"}
            </div>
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
            {d.redTags.reviewDays === null
              ? "Chưa đặt mốc xem xét"
              : `${d.redTags.stale} thẻ quá mốc ${d.redTags.reviewDays} ngày`}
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
                <th className="num hide-m">Dự báo*</th>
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
                  <td className="num hide-m">
                    <AreaForecast f={d.areaForecasts[a.areaId]} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!d.areas.length && <p className="hint">Đơn vị chưa có khu vực trong kỳ đang mở.</p>}
          {d.areas.length > 0 && <p className="small muted">* Dự báo kỳ tới, thông tin tham khảo.</p>}
        </div>
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Điểm theo từng chữ S</h3>
              <p className="hint">Trung bình các khu vực đã có điểm</p>
            </div>
          </div>
          {d.groupScores ? <SBars scores={d.groupScores} /> : <p className="hint">Chưa có điểm kỳ này.</p>}
          <h4 className="sep-top">Tiêu chí có nguy cơ lỗi lặp</h4>
          {d.riskTop.length ? (
            d.riskTop.map((r) => (
              <div className="task" key={`${r.id}`}>
                {r.mediaId ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`/api/media/${r.mediaId}?size=thumb`}
                    alt={`Ảnh kỳ trước tiêu chí ${r.code}`}
                    loading="lazy"
                    width={48}
                    height={48}
                    style={{ borderRadius: 8, objectFit: "cover", flex: "none" }}
                  />
                ) : (
                  <span
                    className="mono"
                    style={{ fontSize: 11.5, fontWeight: 600, flex: "none", marginTop: 2 }}
                  >
                    {r.code}
                  </span>
                )}
                <div>
                  <b>
                    {r.code} {r.content}
                  </b>
                  <p>
                    {r.areaName}: điểm thấp {r.count} kỳ liên tiếp (gần nhất {r.lastScore})
                  </p>
                  {r.suggestion && <p className="small">Gợi ý: {r.suggestion}</p>}
                </div>
              </div>
            ))
          ) : (
            <p className="hint">Chưa có tiêu chí nào bị chấm thấp ở 2 kỳ đã đóng liên tiếp.</p>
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
          <TrendChart
            points={d.trend}
            forecast={d.forecast?.score}
            label="Biểu đồ xu hướng điểm 5S của đơn vị"
          />
          {d.compare && (
            <p className="small">
              {d.compare.latest.name}: <b>{fmtNum(d.compare.latest.score)}</b>
              {d.compare.previous
                ? ` · Kỳ trước (${d.compare.previous.name}): ${fmtNum(d.compare.previous.score)}`
                : ""}
              {d.compare.samePhase
                ? ` · Cùng giai đoạn học kỳ trước (${d.compare.samePhase.name}): ${fmtNum(d.compare.samePhase.score)}`
                : ""}
            </p>
          )}
          {d.forecast ? (
            <div className="msg msg-info" style={{ marginTop: 8 }}>
              <b>Dự báo kỳ tới: khoảng {fmtNum(d.forecast.score)} điểm</b> (khoảng {fmtNum(d.forecast.low, 0)}{" "}
              đến {fmtNum(d.forecast.high, 0)}), <ClassPill value={d.forecast.classification} />. Thông tin
              tham khảo, không thay điểm chính thức. <Link href="/forecast">Xem dự báo →</Link>
            </div>
          ) : (
            <div className="placeholder-box" style={{ marginTop: 8 }}>
              Dự báo kỳ tới: chưa đủ dữ liệu (cần ít nhất 2 kỳ đã đóng có điểm chính thức).
            </div>
          )}
        </div>
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Việc cần xử lý trước</h3>
              <p className="hint">Ưu tiên: an toàn, quá hạn, sắp đến hạn</p>
            </div>
            <Link href="/corrective">Tất cả việc →</Link>
          </div>
          {d.urgent.length ? (
            d.urgent.map((t) => <TaskRow key={t.id} t={t} today={today} />)
          ) : (
            <p className="hint">Không có việc gấp.</p>
          )}
          {d.latestRank.length > 0 && d.latest && (
            <p className="small sep-top">
              Kỳ đã đóng gần nhất ({d.latest.name}):{" "}
              {d.latestRank
                .map((r) => `${peerGroupLabel(r.peerGroup)} hạng ${r.rank ?? "-"}/${r.rankOf}`)
                .join(", ")}
              .
            </p>
          )}
        </div>
      </div>
    </>
  );
}

function AreaForecast({ f }: { f?: { score: number; low: number; high: number } }) {
  if (!f) return <span className="small muted">Chưa đủ dữ liệu</span>;
  return <span title={`Khoảng ${fmtNum(f.low, 0)} đến ${fmtNum(f.high, 0)}`}>≈ {fmtNum(f.score, 0)}</span>;
}
