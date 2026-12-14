import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { inspectionTypeLabels, type InspectionType } from "@/lib/labels";
import { sp, type SearchParams } from "@/lib/search-params";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { pageData } from "@/server/authz/guard";
import { gapReport } from "@/server/services/inspections";

export const metadata = { title: "Chênh lệch điểm" };

const f = (n: number | null) => (n === null ? "—" : n.toLocaleString("vi-VN", { maximumFractionDigits: 2 }));

export default async function GapsPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireActor();
  const p = await searchParams;
  const all = sp(p, "all") === "1";
  const d = await pageData(() => gapReport(db, actor, { cycleId: sp(p, "cycle"), all }));
  return (
    <>
      <PageHeader
        title="Chênh lệch tự đánh giá và kiểm tra"
        sub={`Hiện các khu vực có điểm tự đánh giá cao hơn điểm kiểm tra từ ${f(d.threshold)} điểm trở lên. Chênh lệch lớn kéo dài là dấu hiệu tự đánh giá chưa sát thực tế.`}
        actions={
          <Link className="btn" href="/inspections">
            Quay lại
          </Link>
        }
      />
      <form className="row" style={{ marginBottom: 10 }}>
        <label className="field">
          <span className="lbl">Chu kỳ</span>
          <select className="select" name="cycle" defaultValue={d.cycleId ?? ""}>
            {d.cycles.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="row small">
          <input type="checkbox" name="all" value="1" defaultChecked={all} /> Hiện mọi khu vực
        </label>
        <button className="btn" type="submit">
          Lọc
        </button>
      </form>
      <div className="card">
        {d.rows.length === 0 ? (
          <p className="empty">Không có khu vực nào chênh lệch lớn trong chu kỳ này.</p>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Khu vực</th>
                  <th className="num">Tự đánh giá</th>
                  <th className="num">Kiểm tra</th>
                  <th className="num">Chênh lệch</th>
                  <th className="num hide-m">Tiêu chí lệch lớn</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <b>{r.areaName}</b>
                      <div className="small muted">
                        {r.unitName} · {r.type ? inspectionTypeLabels[r.type as InspectionType] : ""}
                      </div>
                    </td>
                    <td className="num">{f(r.selfScore)}</td>
                    <td className="num">{f(r.inspectionScore)}</td>
                    <td className="num">
                      <span className={`pill ${r.delta >= d.threshold ? "pill-over" : "pill-gray"}`}>{f(r.delta)}</span>
                    </td>
                    <td className="num hide-m">{r.flagged}</td>
                    <td>
                      <Link className="btn btn-sm" href={`/inspections/${r.id}`}>
                        Xem
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
