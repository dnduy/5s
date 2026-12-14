import Link from "next/link";
import { and, asc, eq, isNull } from "drizzle-orm";
import { ActionButton } from "@/components/corrective/alert-ack";
import { Markdown } from "@/components/guides/markdown";
import { PageHeader } from "@/components/shell/page-header";
import { QuizForm } from "@/components/training/quiz-form";
import { ActionForm } from "@/components/ui/action-form";
import { addDaysISO, fmtVN, todayVN } from "@/lib/dates";
import {
  COURSE_MATERIAL_TYPES,
  ROLE_CODES,
  courseMaterialTypeLabels,
  roleLabels,
  trainingAudienceLabels,
  trainingStatusClass,
  trainingStatusLabels,
} from "@/lib/labels";
import { db } from "@/server/db";
import { units } from "@/server/db/schema";
import { requireActor } from "@/server/authz/actor";
import { pageData } from "@/server/authz/guard";
import {
  addMaterialAction,
  addQuestionAction,
  assignCourseAction,
  deleteMaterialAction,
  deleteQuestionAction,
} from "@/server/actions/training";
import { AUDIENCE_ROLES, getCourseDetail } from "@/server/services/training";

export const metadata = { title: "Khóa đào tạo" };

export default async function CoursePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireActor();
  const d = await pageData(() => getCourseDetail(db, actor, id));
  const { course, enrollment } = d;
  const unitList = d.canManage
    ? await db
        .select({ id: units.id, code: units.code, name: units.name })
        .from(units)
        .where(and(eq(units.isActive, true), isNull(units.deletedAt)))
        .orderBy(asc(units.code))
    : [];
  const today = todayVN();
  const suggested = AUDIENCE_ROLES[course.audience];
  return (
    <>
      <PageHeader
        title={course.name}
        sub={`${trainingAudienceLabels[course.audience]} · hoàn thành trong ${course.deadlineDays} ngày kể từ khi giao · điểm đạt ${d.passScore}%`}
        actions={
          <>
            {d.canManage && (
              <Link href={`/training/${id}/edit`} className="btn btn-sm">
                Sửa khóa
              </Link>
            )}
            <Link href="/training" className="btn btn-ghost btn-sm">
              Danh sách
            </Link>
          </>
        }
      />
      {course.needsReview && (
        <div className="msg msg-warn" role="status">
          Khóa này mới có khung, nội dung đang chờ nhà trường biên soạn và Ban Điều phối duyệt.
        </div>
      )}
      {!course.isActive && (
        <div className="msg msg-warn" role="status">
          Khóa đã ngừng sử dụng.
        </div>
      )}
      {course.isRequiredForScoring && (
        <div className="msg msg-info" role="note">
          Kiểm tra viên phải hoàn thành khóa này mới được giao lịch chấm.
        </div>
      )}

      {enrollment && (
        <div className="card" style={{ marginBottom: 13 }}>
          <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
            <span>
              {enrollment.status === "completed"
                ? `Bạn hoàn thành ngày ${fmtVN(enrollment.completedAt)} với ${enrollment.score ?? 0} điểm.`
                : `Hạn hoàn thành ${fmtVN(enrollment.dueOn)}${enrollment.attempts ? `, đã làm ${enrollment.attempts} lần, lần gần nhất ${enrollment.score ?? 0} điểm` : ""}.`}
            </span>
            <span className={trainingStatusClass[enrollment.status]}>{trainingStatusLabels[enrollment.status]}</span>
          </div>
        </div>
      )}

      <div className="grid2" style={{ alignItems: "start" }}>
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Tài liệu</h3>
              {course.description && <p className="hint">{course.description.split(/\r?\n/)[0]}</p>}
            </div>
          </div>
          {d.materials.length === 0 && <p className="muted">Chưa có tài liệu.</p>}
          {d.materials.map((m) => (
            <div key={m.id} className="material">
              <h4>
                {m.title} <span className="pill pill-gray">{courseMaterialTypeLabels[m.type]}</span>
              </h4>
              {m.mediaId && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/media/${m.mediaId}`} alt={m.title} className="guide-img" loading="lazy" />
              )}
              {m.url && (
                <p>
                  <a href={m.url} target="_blank" rel="noreferrer noopener" className="btn btn-sm">
                    {m.type === "video" ? "Xem video" : "Mở tài liệu"}
                  </a>
                </p>
              )}
              {m.body && <Markdown text={m.body} />}
              {d.canManage && (
                <ActionButton label="Xóa tài liệu" run={deleteMaterialAction.bind(null, m.id)} confirm={`Xóa tài liệu "${m.title}"?`} />
              )}
            </div>
          ))}
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <h3>Bài kiểm tra</h3>
              <p className="hint">Trắc nghiệm một đáp án</p>
            </div>
          </div>
          {enrollment?.status === "completed" ? (
            <p>Bạn đã hoàn thành khóa này.</p>
          ) : !course.isActive ? (
            <p className="muted">Khóa đã ngừng nên không làm bài được.</p>
          ) : d.questions.length === 0 ? (
            <p className="muted">Bài kiểm tra chưa được biên soạn.</p>
          ) : (
            <QuizForm courseId={id} questions={d.questions} passScore={d.passScore} />
          )}
        </div>
      </div>

      {d.canManage && (
        <>
          <div className="card" style={{ marginTop: 13 }}>
            <div className="card-head">
              <div>
                <h3>Giao khóa</h3>
                <p className="hint">Chọn vai trò và/hoặc đơn vị. Người đã được giao giữ nguyên trạng thái.</p>
              </div>
            </div>
            <ActionForm action={assignCourseAction.bind(null, id)} submitLabel="Giao khóa" confirm="Giao khóa cho những người khớp điều kiện?">
              <fieldset className="field full" style={{ border: 0, padding: 0, margin: 0 }}>
                <legend className="lbl-txt">Vai trò (gợi ý theo đối tượng của khóa)</legend>
                <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
                  {ROLE_CODES.filter((r) => r !== "admin").map((r) => (
                    <label key={r} className="chip" style={{ cursor: "pointer" }}>
                      <input type="checkbox" name="roles[]" value={r} defaultChecked={suggested.includes(r)} /> {roleLabels[r]}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="unitId">Đơn vị</label>
                  <select id="unitId" name="unitId" className="input" defaultValue="">
                    <option value="">Tất cả đơn vị</option>
                    {unitList.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.code} · {u.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="dueOn">Hạn hoàn thành</label>
                  <input id="dueOn" name="dueOn" type="date" className="input" min={today} defaultValue={addDaysISO(today, course.deadlineDays)} />
                </div>
              </div>
            </ActionForm>
          </div>

          <div className="grid2" style={{ alignItems: "start", marginTop: 13 }}>
            <div className="card">
              <div className="card-head">
                <div>
                  <h3>Thêm tài liệu</h3>
                </div>
              </div>
              <ActionForm action={addMaterialAction.bind(null, id)} submitLabel="Thêm tài liệu" resetOnSuccess>
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="m-title">Tiêu đề</label>
                    <input id="m-title" name="title" className="input" required />
                  </div>
                  <div className="field">
                    <label htmlFor="m-type">Loại</label>
                    <select id="m-type" name="type" className="input" defaultValue="document">
                      {COURSE_MATERIAL_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {courseMaterialTypeLabels[t]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="m-body">Nội dung (loại Tài liệu)</label>
                  <textarea id="m-body" name="body" className="textarea" rows={6} />
                </div>
                <div className="field">
                  <label htmlFor="m-url">Đường dẫn (video, liên kết; https://)</label>
                  <input id="m-url" name="url" type="url" className="input" placeholder="https://" />
                </div>
                <div className="field">
                  <label htmlFor="m-image">Ảnh (loại Hình ảnh)</label>
                  <input id="m-image" name="image" type="file" accept="image/jpeg,image/png,image/webp,image/heic" className="input" />
                </div>
              </ActionForm>
            </div>

            <div className="card">
              <div className="card-head">
                <div>
                  <h3>Câu hỏi kiểm tra ({d.questions.length})</h3>
                </div>
              </div>
              {d.questions.map((q, i) => (
                <div key={q.id} className="q-admin">
                  <b>
                    Câu {i + 1}. {q.prompt}
                  </b>
                  <ul>
                    {q.options.map((o) => (
                      <li key={o.id} className={"isCorrect" in o && o.isCorrect ? "ok" : undefined}>
                        {o.label}
                        {"isCorrect" in o && o.isCorrect ? " (đáp án đúng)" : ""}
                      </li>
                    ))}
                  </ul>
                  <ActionButton label="Xóa câu hỏi" run={deleteQuestionAction.bind(null, q.id)} confirm="Xóa câu hỏi này?" />
                </div>
              ))}
              <ActionForm action={addQuestionAction.bind(null, id)} submitLabel="Thêm câu hỏi" resetOnSuccess>
                <div className="field">
                  <label htmlFor="q-prompt">Câu hỏi</label>
                  <textarea id="q-prompt" name="prompt" className="textarea" rows={2} required />
                </div>
                <div className="field">
                  <label htmlFor="q-options">Phương án, mỗi dòng một phương án</label>
                  <textarea id="q-options" name="options" className="textarea" rows={4} required placeholder={"Phương án A\n*Phương án đúng\nPhương án C"} />
                  <p className="small muted">Đặt dấu * ở đầu dòng của đáp án đúng (đúng một đáp án).</p>
                </div>
              </ActionForm>
            </div>
          </div>
        </>
      )}
    </>
  );
}
