import { PageHeader } from "@/components/shell/page-header";
import { SBars } from "@/components/dashboard/charts";
import { ClassPill, ScoreBar } from "@/components/results/class-pill";
import { fmtNum, fmtVN } from "@/lib/dates";
import { fiveSLabels, peerGroupLabel, type Classification } from "@/lib/labels";
import { sp, type SearchParams } from "@/lib/search-params";
import { db } from "@/server/db";
import { pageData, requirePagePerm } from "@/server/authz/guard";
import { reportData } from "@/server/services/reports";

export const metadata = { title: "Báo cáo kỳ" };

const EXPORTS = [
  ["scores", "Bảng điểm khu vực"],
  ["ranking", "Xếp hạng theo nhóm"],
  ["corrective", "Danh sách khắc phục"],
  ["red-tags", "Thẻ đỏ"],
] as const;

export default async function ReportsPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requirePagePerm(["reports.export"]);
  const p = await searchParams;
  const d = await pageData(() => reportData(db, actor, sp(p, "cycle")));
  if (!d) {
    return (
      <>
        <PageHeader title="Báo cáo kỳ" />
        <div className="card">
          <p className="hint">Chưa có kỳ nào đã đóng. Báo cáo có sau khi Ban Điều phối đóng kỳ.</p>
        </div>
      </>
    );
  }
  const q = `cycle=${d.cycle.id}`;
  const byGroup = new Map<string, typeof d.unitRows>();
  for (const r of d.unitRows) byGroup.set(r.peerGroup, [...(byGroup.get(r.peerGroup) ?? []), r]);

  return (
    <>
      <PageHeader
        title={`Báo cáo kỳ ${d.cycle.name}`}
        sub={
          <>
            <span className="mono">{d.cycle.code}</span> · {fmtVN(d.cycle.startsOn)} - {fmtVN(d.cycle.endsOn)}
            {d.unitName ? ` · ${d.unitName}` : " · Toàn trường"}
          </>
        }
        actions={
          <a className="btn btn-primary" href={`/api/reports/summary?${q}`} target="_blank" rel="noopener">
            Báo cáo tổng kết PDF
          </a>
        }
      />
      {sp(p, "closed") === "1" && (
        <div className="msg msg-ok" role="status">
          Đã đóng kỳ. Điểm chính thức và xếp hạng đã được chốt, đơn vị đã nhận thông báo.
        </div>
      )}
      <form className="row" style={{ marginBottom: 12 }} method="get">
        <select className="select" name="cycle" defaultValue={d.cycle.id} aria-label="Chọn kỳ đã đóng">
          {d.cycles.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.code})
            </option>
          ))}
        </select>
        <button className="btn" type="submit">
          Xem kỳ này
        </button>
      </form>

      <div className="kpis">
        <div className="kpi">
          <div className="lbl">Điểm trung bình{d.unitName ? " đơn vị" : " toàn trường"}</div>
          <div className="val">
            {fmtNum(d.overall)}
            <small> /100</small>
          </div>
          <div className="delta">
            <ClassPill value={d.overallClass} />
          </div>
        </div>
        {d.comparisons.map((c) => (
          <div className="kpi" key={c.key}>
            <div className="lbl">So với {c.label.charAt(0).toLowerCase() + c.label.slice(1)}</div>
            <div className="val">{c.delta === null ? "-" : `${c.delta >= 0 ? "+" : ""}${fmtNum(c.delta)}`}</div>
            <div className={`delta ${c.delta === null ? "" : c.delta >= 0 ? "up" : "down"}`}>
              {c.cycle ? `${c.cycle.name}: ${fmtNum(c.score)}` : "Chưa có kỳ để so sánh"}
            </div>
          </div>
        ))}
      </div>

      <div className="grid2">
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Xếp hạng trong từng nhóm</h3>
              <p className="hint">Chỉ so sánh các đơn vị cùng nhóm khu vực.</p>
            </div>
          </div>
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
                    <th className="num hide-m">Kỳ trước</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.unitId}>
                      <td>{r.rank ? `${r.rank}/${r.rankOf}` : "-"}</td>
                      <td>{r.unitName}</td>
                      <td className="num">
                        <ScoreBar score={r.score} />
                      </td>
                      <td className="hide-m">
                        <ClassPill value={r.classification as Classification | null} />
                      </td>
                      <td className="num hide-m">{fmtNum(r.prevScore)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
        <div className="card">
          <div className="card-head">
            <h3>Điểm theo từng chữ S</h3>
          </div>
          <SBars scores={d.groupScores} />
          <h4 className="sep-top">Điểm mạnh</h4>
          <p className="small">{d.strengths.length ? d.strengths.map((k) => fiveSLabels[k]).join(", ") : "Chưa có chữ S nào đạt mức Tốt."}</p>
          <h4>Cần cải thiện</h4>
          <ul className="small" style={{ paddingLeft: 18 }}>
            {d.weakS.map((k) => (
              <li key={k}>
                {fiveSLabels[k]}: {fmtNum(d.groupScores[k])}
              </li>
            ))}
            {d.weakCriteria.map((c) => (
              <li key={c.code}>
                <span className="mono">{c.code}</span> {c.content}: {c.times} khu vực bị chấm thấp
              </li>
            ))}
          </ul>
          <p className="small">
            Quá hạn khi đóng kỳ: <b>{d.overdue}</b> việc. Thẻ đỏ quá mốc: <b>{d.redTagBacklog}</b>.
          </p>
        </div>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <div className="card-head">
          <div>
            <h3>Xuất Excel</h3>
            <p className="hint">{d.unitName ? "Chỉ gồm dữ liệu của đơn vị bạn." : "Toàn trường."}</p>
          </div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {EXPORTS.map(([k, label]) => (
            <a key={k} className="btn" href={`/api/reports/excel/${k}?${q}`}>
              {label}
            </a>
          ))}
        </div>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <div className="card-head">
          <h3>Điểm theo khu vực</h3>
        </div>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Đơn vị</th>
                <th>Khu vực</th>
                <th className="num">Điểm</th>
                <th>Xếp loại</th>
                <th className="num hide-m">Quá hạn</th>
              </tr>
            </thead>
            <tbody>
              {d.areaRows.map((a) => (
                <tr key={a.areaId}>
                  <td>{a.unitName}</td>
                  <td>
                    <span className="mono">{a.areaCode}</span> {a.areaName}
                  </td>
                  <td className="num">
                    <ScoreBar score={a.score} />
                  </td>
                  <td>
                    <ClassPill value={a.classification as Classification | null} />
                  </td>
                  <td className="num hide-m">{a.overdueCount || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
