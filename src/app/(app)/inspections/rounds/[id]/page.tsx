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
} from "@/lib/labels";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { pageData } from "@/server/authz/guard";
import { loadRound } from "@/server/services/inspections";

export const metadata = { title: "Đợt kiểm tra" };

export default async function RoundPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  const { id } = await params;
  const d = await pageData(() => loadRound(db, actor, id));
  const r = d.round;
  return (
    <>
      <PageHeader
        title={r.name}
        sub={`${inspectionTypeLabels[r.type]} · ${r.cycleName} · ${fmtVN(r.plannedOn)} · lập bởi ${r.createdByName}`}
        actions={
          <Link className="btn" href="/inspections">
            Danh sách đợt
          </Link>
        }
      />
      {r.type === "surprise" && (
        <div className="msg msg-info" role="status">
          Kết quả kiểm tra đột xuất dùng để theo dõi, không thay điểm chính thức của kỳ.
        </div>
      )}
      <div className="card">
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Khu vực</th>
                <th>Người chấm</th>
                <th>Trạng thái</th>
                <th className="num">Điểm</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {d.rows.map((x) => {
                const st = x.status as InspectionStatus;
                return (
                  <tr key={x.id}>
                    <td>
                      <b>{x.areaName}</b>
                      <div className="small muted">
                        {x.unitName} · {x.areaCode}
                      </div>
                    </td>
                    <td className="small">{x.assessorName}</td>
                    <td>
                      <span className={`pill ${inspectionStatusPill[st]}`}>{inspectionStatusLabels[st]}</span>
                    </td>
                    <td className="num">
                      {x.score === null ? "—" : x.score.toLocaleString("vi-VN", { maximumFractionDigits: 2 })}
                      {x.classification ? <div className="small muted">{classificationLabels[x.classification as Classification]}</div> : null}
                    </td>
                    <td>
                      <Link className="btn btn-sm" href={`/inspections/${x.id}`}>
                        Xem
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
