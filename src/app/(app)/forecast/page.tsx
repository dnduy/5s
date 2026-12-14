import Link from "next/link";
import { ClassPill } from "@/components/results/class-pill";
import { PageHeader } from "@/components/shell/page-header";
import { ForecastChart } from "@/components/dashboard/charts";
import { fmtNum } from "@/lib/dates";
import { FIVE_S, fiveSLabels, type Classification } from "@/lib/labels";
import { sp, type SearchParams } from "@/lib/search-params";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { pageData } from "@/server/authz/guard";
import { forecastOverview, type RiskLevel } from "@/server/services/forecast";

export const metadata = { title: "Dự báo xu hướng" };

const RISK_TEXT: Record<RiskLevel, string> = { high: "Nguy cơ cao", mid: "Cần theo dõi", low: "Ổn định" };
const RISK_COLOR = ["var(--red)", "var(--amber)", "var(--blue)", "var(--primary)"];

function trendText(recent: number[], slope: number) {
  const chain = recent.map((v) => fmtNum(v, 0)).join(" → ");
  if (Math.abs(slope) < 0.5) return `Điểm gần như đi ngang (${chain}).`;
  return `Xu hướng ${slope < 0 ? "giảm" : "tăng"} khoảng ${fmtNum(Math.abs(slope))} điểm mỗi kỳ (${chain}).`;
}

export default async function ForecastPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireActor();
  const p = await searchParams;
  const d = await pageData(() => forecastOverview(db, actor, sp(p, "khuvuc")));
  const cards = d.cards.slice(0, d.global ? 6 : 12);
  return (
    <>
      <PageHeader
        title="Dự báo xu hướng"
        sub={
          d.global
            ? "Khu vực có nguy cơ tụt điểm kỳ tới, toàn trường"
            : "Dự báo điểm kỳ tới các khu vực của đơn vị"
        }
        actions={
          <Link href="/alerts" className="btn btn-ghost btn-sm">
            Cảnh báo
          </Link>
        }
      />
      <div className="msg msg-info" role="note">
        Thông tin tham khảo. Dự báo tính theo xu hướng các kỳ đã đóng, luôn kèm khoảng tin cậy, không thay
        điểm chính thức và không dùng làm căn cứ kỷ luật.
      </div>

      {!d.hasBase && <p className="hint">Chưa có kỳ nào đã đóng. Dự báo có từ kỳ thứ 2 trở đi.</p>}
      {d.hasBase && !cards.length && (
        <p className="hint">
          Chưa đủ dữ liệu: khu vực cần ít nhất 2 kỳ đã đóng có điểm chính thức mới có dự báo.
        </p>
      )}

      {cards.length > 0 && (
        <div className="fc-grid">
          {cards.map((c) => (
            <Link
              key={c.areaId}
              href={`/forecast?khuvuc=${c.areaId}`}
              className="fc-card"
              style={{ color: "inherit", textDecoration: "none" }}
            >
              <div className="unit">{c.unitName}</div>
              <div className="area">{c.areaName}</div>
              <div className="fc-big">
                <span className="n">≈ {fmtNum(c.predicted, 0)}</span>
                <span style={{ color: "var(--muted)", fontWeight: 600 }}>điểm kỳ tới</span>
              </div>
              <div className="range">
                Hiện tại {fmtNum(c.current)} · Khoảng tin cậy {fmtNum(c.ciLow, 0)}–{fmtNum(c.ciHigh, 0)}
              </div>
              <span className={`risk risk-${c.risk}`}>{RISK_TEXT[c.risk]}</span>
              <p className="why">
                {trendText(c.recent, c.slope)}
                {c.weakest
                  ? ` Nhóm yếu nhất dự kiến: ${fiveSLabels[c.weakest.group]} (${fmtNum(c.weakest.score, 0)}).`
                  : ""}
              </p>
            </Link>
          ))}
        </div>
      )}
      {d.notEnough > 0 && d.hasBase && (
        <p className="small muted" style={{ marginTop: -4 }}>
          {d.notEnough} khu vực chưa đủ dữ liệu (cần ít nhất 2 kỳ đã đóng có điểm) nên chưa có dự báo.
        </p>
      )}

      <div className="grid2">
        <div className="card">
          {d.detail ? (
            <>
              <div className="card-head">
                <div>
                  <h3>
                    Dự báo điểm {d.detail.areaName}, {d.detail.unitName}
                  </h3>
                  <p className="hint">Hồi quy xu hướng tối đa 3 kỳ gần nhất, kèm khoảng tin cậy</p>
                </div>
              </div>
              <ForecastChart
                points={d.detail.history}
                forecast={{ score: d.detail.predicted, low: d.detail.ciLow, high: d.detail.ciHigh }}
                thresholds={d.thresholds}
                label={`Biểu đồ dự báo điểm ${d.detail.areaName}`}
              />
              <p className="scale-note">
                {trendText(d.detail.recent, d.detail.slope)} Dự báo kỳ tới khoảng{" "}
                <b>{fmtNum(d.detail.predicted)} điểm</b> (khoảng tin cậy {fmtNum(d.detail.ciLow, 0)}–
                {fmtNum(d.detail.ciHigh, 0)}), xếp loại dự kiến{" "}
                <ClassPill value={d.detail.classification as Classification} />.
              </p>
              <table className="tbl" style={{ marginTop: 8 }}>
                <thead>
                  <tr>
                    <th>Nhóm</th>
                    <th className="num">Dự báo kỳ tới</th>
                  </tr>
                </thead>
                <tbody>
                  {FIVE_S.map((s) => (
                    <tr key={s}>
                      <td>{fiveSLabels[s]}</td>
                      <td className="num">
                        {d.detail!.groups[s] === null ? (
                          <span className="muted">Chưa đủ dữ liệu</span>
                        ) : (
                          fmtNum(d.detail!.groups[s])
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <>
              <h3>Dự báo theo khu vực</h3>
              <p className="hint">Chưa có khu vực nào đủ dữ liệu để dự báo.</p>
            </>
          )}
        </div>
        <div className="card">
          <div className="card-head">
            <div>
              <h3>{d.global ? "Tiêu chí nguy cơ cao nhất toàn trường" : "Tiêu chí có nguy cơ lỗi lặp"}</h3>
              <p className="hint">
                Bị chấm thấp ở các kỳ chính thức liên tiếp, kỳ tới dễ bị trừ tiếp nếu không sửa tận gốc
              </p>
            </div>
          </div>
          {d.risks.length ? (
            d.risks.map((r, i) => (
              <div className="task" key={`${r.code}-${i}`}>
                <span
                  className="mono"
                  style={{
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: "#fff",
                    borderRadius: 7,
                    padding: "3px 8px",
                    background: RISK_COLOR[Math.min(i, 3)],
                    flex: "none",
                    marginTop: 2,
                  }}
                >
                  {r.code}
                </span>
                <div>
                  <b>{r.content}</b>
                  <p>{r.where}</p>
                  {r.suggestion && <p className="small">Gợi ý: {r.suggestion}</p>}
                  {r.mediaId && (
                    <a href={`/api/media/${r.mediaId}`} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`/api/media/${r.mediaId}?size=thumb`}
                        alt={`Ảnh kỳ trước tiêu chí ${r.code}`}
                        loading="lazy"
                        className="thumb-sm"
                      />
                    </a>
                  )}
                </div>
              </div>
            ))
          ) : (
            <p className="hint">Chưa có tiêu chí nào bị chấm thấp ở 2 kỳ liên tiếp.</p>
          )}
        </div>
      </div>
    </>
  );
}
