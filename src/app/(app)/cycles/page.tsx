import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { fmtVN } from "@/lib/dates";
import { cycleStatusLabels, periodTypeLabels, type CycleStatus } from "@/lib/labels";
import { db } from "@/server/db";
import { hasPerm } from "@/server/authz/authorize";
import { requirePagePerm } from "@/server/authz/guard";
import { listCycles } from "@/server/services/cycles";

export const metadata = { title: "Chu kỳ 5S" };

const STATUS_PILL: Record<CycleStatus, string> = { draft: "pill-soon", open: "pill-doing", closed: "pill-gray" };

export default async function CyclesPage() {
  const actor = await requirePagePerm(["cycles.manage", "dashboard.school"]);
  const rows = await listCycles(db, actor);
  const canManage = hasPerm(actor, "cycles.manage");
  return (
    <>
      <PageHeader
        title="Chu kỳ 5S"
        sub="Mỗi chu kỳ chốt bộ tiêu chí, đơn vị tham gia và các hạn. Mở chu kỳ thì bộ tiêu chí được khóa."
        actions={
          canManage ? (
            <Link className="btn btn-primary" href="/cycles/new">
              Tạo chu kỳ
            </Link>
          ) : null
        }
      />
      <div className="card">
        {rows.length === 0 ? (
          <p className="empty">Chưa có chu kỳ nào.{canManage ? " Bấm Tạo chu kỳ để bắt đầu." : ""}</p>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Chu kỳ</th>
                  <th>Loại</th>
                  <th>Thời gian</th>
                  <th>Trạng thái</th>
                  <th className="num">Đơn vị</th>
                  <th className="num">Đã nộp kế hoạch</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link href={c.status === "draft" && canManage ? `/cycles/${c.id}/setup` : `/cycles/${c.id}`}>{c.name}</Link>
                      <div className="muted small mono">{c.code}</div>
                    </td>
                    <td>{periodTypeLabels[c.periodType]}</td>
                    <td>
                      {fmtVN(c.startsOn)} - {fmtVN(c.endsOn)}
                    </td>
                    <td>
                      <span className={`pill ${STATUS_PILL[c.status]}`}>{cycleStatusLabels[c.status]}</span>
                      {c.isDemo && (
                        <span className="pill pill-violet" style={{ marginLeft: 6 }}>
                          Dữ liệu mẫu
                        </span>
                      )}
                    </td>
                    <td className="num">{c.unitCount}</td>
                    <td className="num">{c.status === "draft" ? "-" : `${c.plansSubmitted}/${c.unitCount}`}</td>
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
