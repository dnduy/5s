import Link from "next/link";
import { and, asc, eq, isNull } from "drizzle-orm";
import { PageHeader } from "@/components/shell/page-header";
import { fmtVN } from "@/lib/dates";
import { trainingStatusClass, trainingStatusLabels } from "@/lib/labels";
import { sp, type SearchParams } from "@/lib/search-params";
import { db } from "@/server/db";
import { courses, units } from "@/server/db/schema";
import { requireActor } from "@/server/authz/actor";
import { pageData } from "@/server/authz/guard";
import { trainingReport } from "@/server/services/training";

export const metadata = { title: "Báo cáo đào tạo" };

export default async function TrainingReportPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireActor();
  const p = await searchParams;
  const courseId = sp(p, "khoa") ?? "";
  const unitId = sp(p, "donvi") ?? "";
  const r = await pageData(() => trainingReport(db, actor, { courseId, unitId }));
  const [courseList, unitList] = await Promise.all([
    db.select({ id: courses.id, name: courses.name }).from(courses).orderBy(asc(courses.sortOrder), asc(courses.name)),
    r.scope === "global"
      ? db
          .select({ id: units.id, code: units.code, name: units.name })
          .from(units)
          .where(and(eq(units.isActive, true), isNull(units.deletedAt)))
          .orderBy(asc(units.code))
      : Promise.resolve([]),
  ]);
  return (
    <>
      <PageHeader
        title="Báo cáo đào tạo"
        sub={r.scope === "global" ? "Ai đã học, chưa học, điểm, theo đơn vị (toàn trường)" : "Ai đã học, chưa học, điểm (đơn vị của bạn)"}
        actions={
          <Link href="/training" className="btn btn-ghost btn-sm">
            Đào tạo
          </Link>
        }
      />
      <form className="card filters" style={{ marginBottom: 13 }} method="get">
        <div className="form-grid">
          <div className="field">
            <label htmlFor="khoa">Khóa</label>
            <select id="khoa" name="khoa" className="input" defaultValue={courseId}>
              <option value="">Tất cả khóa</option>
              {courseList.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          {r.scope === "global" && (
            <div className="field">
              <label htmlFor="donvi">Đơn vị</label>
              <select id="donvi" name="donvi" className="input" defaultValue={unitId}>
                <option value="">Tất cả đơn vị</option>
                {unitList.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.code} · {u.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        <button type="submit" className="btn btn-sm">
          Lọc
        </button>
      </form>
      <div className="card" style={{ marginBottom: 13 }}>
        <div className="card-head">
          <div>
            <h3>Tổng hợp theo đơn vị</h3>
          </div>
        </div>
        {r.summary.length === 0 ? (
          <p className="muted">Chưa có lượt học nào.</p>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Đơn vị</th>
                  <th>Được giao</th>
                  <th>Đã hoàn thành</th>
                  <th>Chưa xong</th>
                  <th>Quá hạn</th>
                  <th>Điểm trung bình</th>
                </tr>
              </thead>
              <tbody>
                {r.summary.map((s) => (
                  <tr key={s.unitName}>
                    <td>{s.unitName}</td>
                    <td>{s.total}</td>
                    <td>
                      {s.completed} ({s.completionPct}%)
                    </td>
                    <td>{s.notDone}</td>
                    <td>{s.overdue}</td>
                    <td>{s.avgScore ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <div className="card">
        <div className="card-head">
          <div>
            <h3>Chi tiết từng người ({r.rows.length})</h3>
          </div>
        </div>
        {r.rows.length > 0 && (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Người học</th>
                  <th>Đơn vị</th>
                  <th>Khóa</th>
                  <th>Trạng thái</th>
                  <th>Điểm</th>
                  <th>Hạn</th>
                  <th>Hoàn thành</th>
                </tr>
              </thead>
              <tbody>
                {r.rows.map((x) => (
                  <tr key={x.id}>
                    <td>{x.userName}</td>
                    <td>{x.unitName ?? "—"}</td>
                    <td>{x.courseName}</td>
                    <td>
                      <span className={trainingStatusClass[x.status]}>{trainingStatusLabels[x.status]}</span>
                    </td>
                    <td>{x.score ?? "—"}</td>
                    <td>{fmtVN(x.dueOn)}</td>
                    <td>{x.completedAt ? fmtVN(x.completedAt) : "—"}</td>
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
