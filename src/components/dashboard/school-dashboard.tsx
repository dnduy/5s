import Link from "next/link";
import { ClassPill, ScoreBar } from "@/components/results/class-pill";
import { fmtNum, fmtVN } from "@/lib/dates";
import { peerGroupLabel, type Classification } from "@/lib/labels";
import type { SchoolDashboard } from "@/server/services/dashboard";
import { SBars, TaskRow, TrendChart, heatClass } from "./charts";

export function SchoolDashboardView({ d, today }: { d: SchoolDashboard; today: string }) {
  const byGroup = new Map<string, typeof d.ranking>();
  for (const r of d.ranking) byGroup.set(r.peerGroup, [...(byGroup.get(r.peerGroup) ?? []), r]);
  return (
    <>
      {d.safetyOverdue.length > 0 && (
        <div className="alert-banner" role="alert">
          <div>
            <b>{d.safetyOverdue.length} việc khắc phục an toàn đã quá hạn</b>
            <p>
              {d.safetyOverdue
                .slice(0, 3)
                .map((s) => `${s.description} tại ${s.areaName}, ${s.unitName} (hạn ${fmtVN(s.dueOn)})`)
                .join(" · ")}
            </p>
          </div>
          <Link className="btn" href="/corrective?view=overdue&severity=safety">
            Xử lý ngay
          </Link>
        </div>
      )}

      <div className="kpis">
        <div className="kpi">
          <div className="lbl">Điểm 5S trung bình toàn trường</div>
          <div className="val">
            {fmtNum(d.kpi.score)}
            <small> /100</small>
          </div>
          {d.kpi.delta !== null && d.previous ? (
            <div className={`delta ${d.kpi.delta >= 0 ? "up" : "down"}`}>
              {d.kpi.delta >= 0 ? "▲ +" : "▼ "}
              {fmtNum(d.kpi.delta)} so với {d.previous.name}
            </div>
          ) : (
            <div className="delta">{d.latest ? `Kỳ ${d.latest.name}` : "Chưa có kỳ nào đã đóng"}</div>
          )}
        </div>
        <div className="kpi">
          <div className="lbl">Đơn vị đã nộp tự đánh giá</div>
          <div className="val">
            {d.kpi.unitsSubmitted}
            <small> /{d.kpi.unitsTotal}</small>
          </div>
          <div className="delta warn">
            {d.current ? `Kỳ đang mở: ${d.current.name}` : "Không có kỳ đang mở"}
          </div>
        </div>
        <div className="kpi">
          <div className="lbl">Việc khắc phục đang mở</div>
          <div className="val">{d.kpi.correctiveOpen}</div>
          <div className="delta down">{d.kpi.correctiveOverdue} việc đã quá hạn</div>
        </div>
        <div className="kpi">
          <div className="lbl">Thẻ đỏ chưa xử lý</div>
          <div className="val">{d.redTags.open}</div>
          <div className="delta warn">
            {d.redTags.reviewDays === null
              ? "Chưa đặt mốc xem xét thẻ đỏ"
              : `${d.redTags.stale} thẻ quá mốc ${d.redTags.reviewDays} ngày`}
          </div>
        </div>
      </div>

      <div className="grid2">
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Xếp hạng đơn vị{d.latest ? `, ${d.latest.name}` : ""}</h3>
              <p className="hint">
                Chỉ so sánh trong cùng nhóm khu vực. Ngưỡng: từ {d.thresholds.excellent} Xuất sắc, từ{" "}
                {d.thresholds.good} Tốt, từ {d.thresholds.pass} Đạt, dưới {d.thresholds.pass} Cần cải thiện.
              </p>
            </div>
            {d.latest && <Link href={`/reports?cycle=${d.latest.id}`}>Báo cáo kỳ →</Link>}
          </div>
          {!d.ranking.length && (
            <p className="hint">Chưa có kỳ nào đã đóng. Xếp hạng có sau khi Ban Điều phối đóng kỳ.</p>
          )}
          {[...byGroup.entries()].map(([g, rows]) => (
            <div key={g} style={{ marginBottom: 12 }}>
              <h4 style={{ margin: "6px 0" }}>{peerGroupLabel(g)}</h4>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Đơn vị</th>
                    <th className="num">Điểm</th>
                    <th className="hide-m">Xếp loại</th>
                    <th className="num hide-m">Dự báo kỳ tới</th>
                    <th className="num">Xu hướng</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.unitId}>
                      <td>
                        {r.rank ? (
                          <span className={`rank-n${r.rank === 1 ? " top" : ""}`}>{r.rank}</span>
                        ) : (
                          "-"
                        )}
                      </td>
                      <td>
                        <b>{r.unitName}</b>
                      </td>
                      <td className="num">
                        <ScoreBar score={r.score} />
                      </td>
                      <td className="hide-m">
                        <ClassPill value={r.classification as Classification | null} />
                      </td>
                      <td className="num hide-m">
                        {r.forecast === null ? (
                          <span className="muted small">Chưa đủ dữ liệu</span>
                        ) : (
                          `≈ ${fmtNum(r.forecast, 0)}`
                        )}
                      </td>
                      <td className="num">
                        {r.delta === null ? (
                          <span className="muted">-</span>
                        ) : (
                          <span className={`trend ${r.delta >= 0 ? "up" : "down"}`}>
                            {r.delta >= 0 ? "▲ " : "▼ "}
                            {fmtNum(Math.abs(r.delta))}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Điểm theo từng chữ S</h3>
              <p className="hint">Trung bình toàn trường{d.latest ? `, ${d.latest.name}` : ""}</p>
            </div>
          </div>
          {d.groupScores ? <SBars scores={d.groupScores} /> : <p className="hint">Chưa có dữ liệu.</p>}
        </div>
      </div>

      <div className="grid2b">
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Xu hướng điểm toàn trường</h3>
              <p className="hint">
                {d.trend.length} kỳ đã đóng gần nhất. Chi tiết dự báo từng khu vực ở mục Dự báo.
              </p>
            </div>
          </div>
          <TrendChart points={d.trend} label="Biểu đồ xu hướng điểm 5S toàn trường" />
          <div className="legend">
            <span>
              <i style={{ background: "var(--primary)" }} />
              Điểm thực tế
            </span>
            <span>
              <i style={{ background: "var(--amber)" }} />* Dự báo kỳ tới (tham khảo)
            </span>
            <Link href="/forecast">Xem dự báo →</Link>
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
          {d.urgent.length ? (
            d.urgent.map((t) => <TaskRow key={t.id} t={t} today={today} />)
          ) : (
            <p className="hint">Không có việc gấp.</p>
          )}
          <p className="small sep-top">
            Chờ duyệt: <Link href="/self-assessments">{d.queue.selfToReview} phiếu tự đánh giá</Link>,{" "}
            <Link href="/corrective?view=waiting">
              {d.queue.correctiveToVerify} việc khắc phục chờ xác nhận
            </Link>
            .
          </p>
        </div>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <div className="card-head">
          <div>
            <h3>Bản đồ nhiệt đơn vị theo kỳ</h3>
            <p className="hint">Điểm trung bình các khu vực của đơn vị trong từng kỳ đã đóng</p>
          </div>
        </div>
        {d.heatmap.length ? (
          <div className="tbl-wrap">
            <table className="heat">
              <thead>
                <tr>
                  <th>Đơn vị</th>
                  {d.heatmapCycles.map((c) => (
                    <th key={c.id} className="mono">
                      {c.code}
                    </th>
                  ))}
                  <th className="mono">Kỳ tới*</th>
                </tr>
              </thead>
              <tbody>
                {d.heatmap.map((u) => (
                  <tr key={u.unitId}>
                    <th>{u.unitName}</th>
                    {u.cells.map((v, i) => (
                      <td key={i} className={`cell ${heatClass(v, d.thresholds)}`}>
                        {v === null ? "-" : fmtNum(v, 0)}
                      </td>
                    ))}
                    <td
                      className={`cell ${u.safetyOpen ? "heat-kem" : heatClass(u.forecast?.score ?? null, d.thresholds)}`}
                      title={
                        u.safetyOpen
                          ? "Còn việc khắc phục an toàn chưa xong"
                          : u.forecast
                            ? `Khoảng ${fmtNum(u.forecast.low, 0)} đến ${fmtNum(u.forecast.high, 0)}`
                            : "Chưa đủ dữ liệu"
                      }
                    >
                      {u.forecast ? `${fmtNum(u.forecast.score, 0)}*` : "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="hint">Chưa có kỳ nào đã đóng.</p>
        )}
        {d.heatmap.length > 0 && (
          <p className="small muted">
            * Dự báo kỳ tới, thông tin tham khảo. Ô đỏ ở cột dự báo: đơn vị còn việc khắc phục an toàn chưa
            xong.
          </p>
        )}
      </div>

      <div className="grid2" style={{ marginTop: 14 }}>
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Khu vực rủi ro cao</h3>
              <p className="hint">Xưởng và phòng thí nghiệm có rủi ro an toàn cao</p>
            </div>
          </div>
          {d.highRisk.map((g) => (
            <div key={g.unitId} className={`risk-unit${g.emphasized ? " emph" : ""}`}>
              <b>{g.unitName}</b>
              {g.emphasized && (
                <span className="pill pill-kem" style={{ marginLeft: 8 }}>
                  Nhiều khu vực rủi ro nhất
                </span>
              )}
              <ul className="small" style={{ paddingLeft: 18, margin: "6px 0 0" }}>
                {g.areas.map((a) => (
                  <li key={a.areaId}>
                    {a.areaName} ({a.typeName}): điểm kỳ trước{" "}
                    {a.score === null ? "chưa có" : fmtNum(a.score)}
                    {a.openSafety > 0 && (
                      <span className="pill pill-over" style={{ marginLeft: 6 }}>
                        {a.openSafety} việc an toàn mở
                      </span>
                    )}
                    {a.overdue > 0 && (
                      <span className="pill pill-soon" style={{ marginLeft: 6 }}>
                        {a.overdue} quá hạn
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {!d.highRisk.length && <p className="hint">Không có khu vực rủi ro cao.</p>}
        </div>
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Chênh lệch tự đánh giá và kiểm tra</h3>
              <p className="hint">
                {d.gapCycle ? d.gapCycle.name : ""}. Dương là đơn vị tự chấm cao hơn kiểm tra.
              </p>
            </div>
            <Link href="/inspections/gaps">Chi tiết →</Link>
          </div>
          {d.gaps.length ? (
            <table className="tbl">
              <thead>
                <tr>
                  <th>Khu vực</th>
                  <th className="num">Tự chấm</th>
                  <th className="num">Kiểm tra</th>
                  <th className="num">Chênh</th>
                </tr>
              </thead>
              <tbody>
                {d.gaps.map((g) => (
                  <tr key={g.id}>
                    <td>
                      {g.name}
                      <br />
                      <span className="small muted">{g.unitName}</span>
                    </td>
                    <td className="num">{fmtNum(g.self)}</td>
                    <td className="num">{fmtNum(g.inspection)}</td>
                    <td className="num">
                      <b>{g.gap > 0 ? `+${fmtNum(g.gap)}` : fmtNum(g.gap)}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="hint">Chưa có khu vực nào vừa tự đánh giá vừa được kiểm tra.</p>
          )}
          <h4 className="sep-top">Lỗi lặp lại nhiều nhất</h4>
          {d.repeatedFaults.length ? (
            <ol className="small" style={{ paddingLeft: 18 }}>
              {d.repeatedFaults.map((f) => (
                <li key={f.code}>
                  <span className="mono">{f.code}</span> {f.content}: {f.times} lần, {f.cyclesHit} kỳ
                </li>
              ))}
            </ol>
          ) : (
            <p className="hint">Chưa có tiêu chí nào bị chấm thấp lặp lại.</p>
          )}
          <h4 className="sep-top">Tiêu chí lỗi lặp nhiều kỳ liên tiếp</h4>
          {d.topRepeat.length ? (
            <ol className="small" style={{ paddingLeft: 18 }}>
              {d.topRepeat.map((f) => (
                <li key={f.code}>
                  <span className="mono">{f.code}</span> {f.content}: {f.areas} khu vực, dài nhất {f.maxRun}{" "}
                  kỳ liên tiếp
                </li>
              ))}
            </ol>
          ) : (
            <p className="hint">Chưa có tiêu chí nào bị chấm thấp ở 2 kỳ liên tiếp.</p>
          )}
        </div>
      </div>
      {d.current && (
        <p className="small" style={{ marginTop: 10 }}>
          Tiến độ kỳ đang mở: <Link href={`/cycles/${d.current.id}`}>{d.current.name}</Link>.
        </p>
      )}
      <p className="foot-note">
        Quy trình chuẩn: đơn vị tự đánh giá, Ban Điều phối duyệt và kiểm tra độc lập, hệ thống sinh yêu cầu
        khắc phục có hạn, đơn vị gửi ảnh sau, Ban Điều phối xác nhận hoàn thành. Mọi điểm trừ đều gắn ảnh minh
        chứng và lưu vết người chấm.
      </p>
    </>
  );
}
