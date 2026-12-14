import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { fmtVN } from "@/lib/dates";
import { trainingAudienceLabels, trainingStatusClass, trainingStatusLabels } from "@/lib/labels";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { can, scopeOf } from "@/server/authz/authorize";
import { listCourses, myEnrollments } from "@/server/services/training";

export const metadata = { title: "Đào tạo 5S" };

function firstLine(text: string) {
  const line = text.split(/\r?\n/).find((l) => l.trim()) ?? "";
  return line.replace(/^#+\s*/, "");
}

export default async function TrainingPage() {
  const actor = await requireActor();
  const [courses, mine] = await Promise.all([listCourses(db, actor), myEnrollments(db, actor)]);
  const manage = can(actor, "training.manage");
  const canReport = manage || (scopeOf(actor, "reports.export") ?? "assigned") !== "assigned";
  return (
    <>
      <PageHeader
        title="Đào tạo 5S"
        sub="Khóa đào tạo nội bộ: xem tài liệu, làm bài kiểm tra ngắn. Kiểm tra viên phải hoàn thành khóa Kiểm tra viên nội bộ mới được giao chấm."
        actions={
          <>
            {canReport && (
              <Link href="/training/report" className="btn btn-sm">
                Báo cáo đào tạo
              </Link>
            )}
            {manage && (
              <Link href="/training/new" className="btn btn-primary btn-sm">
                Thêm khóa
              </Link>
            )}
          </>
        }
      />
      <div className="card" style={{ marginBottom: 13 }}>
        <div className="card-head">
          <div>
            <h3>Khóa của bạn</h3>
            <p className="hint">Các khóa được giao cho bạn và hạn hoàn thành</p>
          </div>
        </div>
        {mine.length === 0 ? (
          <p className="muted">Bạn chưa được giao khóa nào. Bạn vẫn có thể tự học các khóa bên dưới.</p>
        ) : (
          mine.map((e) => (
            <div key={e.id} className="train-row">
              <div>
                <b>
                  <Link href={`/training/${e.courseId}`}>{e.name}</Link>
                </b>
                <p>
                  {e.status === "completed"
                    ? `Hoàn thành ngày ${fmtVN(e.completedAt)}${e.score !== null ? `, điểm ${e.score}` : ""}`
                    : `Hạn ${fmtVN(e.dueOn)}${e.score !== null ? `, lần gần nhất ${e.score} điểm` : ""}`}
                </p>
              </div>
              <span className={trainingStatusClass[e.status]}>{trainingStatusLabels[e.status]}</span>
            </div>
          ))
        )}
      </div>
      <div className="card">
        <div className="card-head">
          <div>
            <h3>Tất cả khóa học</h3>
            <p className="hint">{manage ? "Tỷ lệ hoàn thành trên số người đã được giao" : "Bấm vào khóa để xem tài liệu và làm bài"}</p>
          </div>
        </div>
        {courses.map((c) => {
          const pct = c.enrolled ? Math.round((c.completed * 100) / c.enrolled) : 0;
          return (
            <div key={c.id} className="train-row">
              <div>
                <b>
                  <Link href={`/training/${c.id}`}>{c.name}</Link>
                </b>
                {c.isRequiredForScoring && <span className="tag-safety">Bắt buộc để chấm</span>}
                <p>
                  {trainingAudienceLabels[c.audience]} · {firstLine(c.description)}
                </p>
              </div>
              {manage ? (
                <span className={`pill ${pct >= 85 ? "pill-xs" : pct >= 70 ? "pill-tot" : "pill-dat"}`}>{pct}% hoàn thành</span>
              ) : c.myStatus ? (
                <span className={trainingStatusClass[c.myStatus]}>{trainingStatusLabels[c.myStatus]}</span>
              ) : (
                <span className="pill pill-gray">Chưa được giao</span>
              )}
              {manage && (
                <>
                  <div className="progress">
                    <i style={{ width: `${pct}%` }} />
                  </div>
                  <p style={{ fontSize: 12 }}>
                    {c.completed}/{c.enrolled} người hoàn thành · {c.questionCount} câu hỏi
                    {c.needsReview ? " · nội dung chờ biên soạn" : ""}
                    {!c.isActive ? " · đã ngừng" : ""}
                  </p>
                </>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
