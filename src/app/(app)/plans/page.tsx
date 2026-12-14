import Link from "next/link";
import { forbidden } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { fmtVN } from "@/lib/dates";
import { cycleStatusLabels, planStatusLabels, planStatusPill } from "@/lib/labels";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { canSeePlans, listPlans } from "@/server/services/plans";

export const metadata = { title: "Kế hoạch 5S" };

export default async function PlansPage() {
  const actor = await requireActor();
  if (!canSeePlans(actor)) forbidden();
  const rows = await listPlans(db, actor);
  return (
    <>
      <PageHeader
        title="Kế hoạch 5S"
        sub="Đầu mối 5S xác nhận khu vực, người phụ trách và khai lịch; Trưởng đơn vị duyệt. Kế hoạch đã duyệt là căn cứ để nhắc việc."
      />
      {rows.length === 0 ? (
        <div className="card">
          <p className="empty">Chưa có kế hoạch nào. Kế hoạch được tạo khi Ban điều phối mở chu kỳ.</p>
        </div>
      ) : (
        <div className="stack">
          {rows.map((r) => (
            <Link key={r.id} href={`/plans/${r.id}`} className="card" style={{ textDecoration: "none", color: "inherit" }}>
              <div className="row">
                <div>
                  <b>{r.unitName}</b>
                  <div className="muted small">
                    {r.cycleName} · {cycleStatusLabels[r.cycleStatus]}
                  </div>
                </div>
                <span className="spacer" />
                <span className={`pill ${planStatusPill[r.status]}`}>{planStatusLabels[r.status]}</span>
              </div>
              <div className="muted small" style={{ marginTop: 6 }}>
                {r.scheduleCount} buổi đã khai
                {r.submittedAt ? ` · nộp ${fmtVN(r.submittedAt)}` : ""}
                {r.approvedAt ? ` · duyệt ${fmtVN(r.approvedAt)}` : ""}
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
