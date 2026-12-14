import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { fmtVN } from "@/lib/dates";
import {
  classificationLabels,
  inspectionStatusLabels,
  inspectionStatusPill,
  inspectionTypeLabels,
  type Classification,
  type InspectionStatus,
  type InspectionType,
} from "@/lib/labels";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { pageData } from "@/server/authz/guard";
import { inspectionsHome } from "@/server/services/inspections";

export const metadata = { title: "Kiểm tra" };

const fmtScore = (n: number | null) => (n === null ? "—" : n.toLocaleString("vi-VN", { maximumFractionDigits: 2 }));

type Row = Awaited<ReturnType<typeof inspectionsHome>>["mine"][number];

function InspectionTable({ rows, empty, showAssessor }: { rows: Row[]; empty: string; showAssessor?: boolean }) {
  if (rows.length === 0) return <p className="empty">{empty}</p>;
  return (
    <div className="tbl-wrap">
      <table className="tbl">
        <thead>
          <tr>
            <th>Khu vực</th>
            <th className="hide-m">Đợt</th>
            <th>Trạng thái</th>
            <th className="num">Điểm</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const st = r.status as InspectionStatus;
            return (
              <tr key={r.id}>
                <td>
                  <b>{r.areaName}</b>
                  <div className="small muted">
                    {r.unitName} · {r.areaCode}
                    {showAssessor ? ` · ${r.assessorName}` : ""}
                  </div>
                </td>
                <td className="hide-m small">
                  {r.type ? inspectionTypeLabels[r.type as InspectionType] : ""} · {fmtVN(r.plannedOn)}
                </td>
                <td>
                  <span className={`pill ${inspectionStatusPill[st]}`}>{inspectionStatusLabels[st]}</span>
                </td>
                <td className="num">
                  {fmtScore(r.score)}
                  {r.classification ? <div className="small muted">{classificationLabels[r.classification as Classification]}</div> : null}
                </td>
                <td>
                  <Link className="btn btn-sm" href={`/inspections/${r.id}`}>
                    {st === "not_started" || st === "in_progress" ? "Chấm" : "Xem"}
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default async function InspectionsPage() {
  const actor = await requireActor();
  const d = await pageData(() => inspectionsHome(db, actor));
  return (
    <>
      <PageHeader
        title="Kiểm tra"
        sub="Ban Điều phối lập đợt kiểm tra định kỳ, đột xuất hoặc chéo. Kiểm tra viên chấm trên phiếu riêng, không sửa phiếu tự đánh giá của đơn vị."
        actions={
          d.canSchedule ? (
            <>
              <Link className="btn btn-primary" href="/inspections/new">
                Lập đợt kiểm tra
              </Link>
              <Link className="btn" href="/inspections/cross/new">
                Kiểm tra chéo
              </Link>
              <Link className="btn" href="/inspections/gaps">
                Chênh lệch điểm
              </Link>
            </>
          ) : d.scope === "global" ? (
            <Link className="btn" href="/inspections/gaps">
              Chênh lệch điểm
            </Link>
          ) : null
        }
      />

      {d.mine.length > 0 || (d.scope === "assigned" && d.mine.length === 0) ? (
        <div className="card" style={{ marginBottom: 13 }}>
          <div className="card-head">
            <h3>Phiếu bạn được giao chấm</h3>
          </div>
          <InspectionTable rows={d.mine} empty="Bạn chưa được giao chấm khu vực nào." />
        </div>
      ) : null}

      {d.scope === "unit" && (
        <div className="card" style={{ marginBottom: 13 }}>
          <div className="card-head">
            <div>
              <h3>Kết quả kiểm tra của đơn vị</h3>
              <p className="hint">Đơn vị xem kết quả sau khi công bố và có thể gửi ý kiến trong hạn.</p>
            </div>
          </div>
          <InspectionTable rows={d.unitResults} empty="Chưa có kết quả kiểm tra nào được công bố." showAssessor />
        </div>
      )}

      {d.scope === "global" && (
        <div className="card">
          <div className="card-head">
            <h3>Các đợt kiểm tra</h3>
          </div>
          {d.rounds.length === 0 ? (
            <p className="empty">Chưa có đợt kiểm tra nào.</p>
          ) : (
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Đợt</th>
                    <th className="hide-m">Chu kỳ</th>
                    <th>Loại</th>
                    <th className="num">Đã công bố</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {d.rounds.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <b>{r.name}</b>
                        <div className="small muted">{fmtVN(r.plannedOn)}</div>
                      </td>
                      <td className="hide-m small">{r.cycleName}</td>
                      <td>{inspectionTypeLabels[r.type as InspectionType]}</td>
                      <td className="num">
                        {r.published}/{r.total}
                      </td>
                      <td>
                        <Link className="btn btn-sm" href={`/inspections/rounds/${r.id}`}>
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
      )}
    </>
  );
}
