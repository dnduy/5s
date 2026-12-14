import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { AssessmentForm, type FinishButton } from "@/components/assessment/assessment-form";
import { ActionForm } from "@/components/ui/action-form";
import { fmtVN, todayVN } from "@/lib/dates";
import { classificationLabels, inspectionStatusLabels, inspectionStatusPill, inspectionTypeLabels } from "@/lib/labels";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { pageData } from "@/server/authz/guard";
import {
  publishInspectionAction,
  removeInspectionPhotoAction,
  saveInspectionConclusionAction,
  saveInspectionItemAction,
  submitFeedbackAction,
  uploadInspectionPhotoAction,
} from "@/server/actions/inspections";
import { loadInspection } from "@/server/services/inspections";

export const metadata = { title: "Phiếu kiểm tra" };

const fmtScore = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("vi-VN", { maximumFractionDigits: 2 }));

export default async function InspectionPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  const { id } = await params;
  const today = todayVN();
  const d = await pageData(() => loadInspection(db, actor, id, today));
  const a = d.assessment;
  const published = a.status === "published" || a.status === "has_feedback";
  const finish: FinishButton[] = d.can.edit
    ? [
        {
          label: "Công bố kết quả",
          confirm: "Công bố kết quả kiểm tra? Sau khi công bố không sửa được điểm.",
          primary: true,
          needsComplete: true,
          run: publishInspectionAction.bind(null, id),
        },
      ]
    : [];
  const flagged = d.items.filter((i) => i.compare?.largeGap).length;
  return (
    <>
      <PageHeader
        title={`Kiểm tra ${d.area.name}`}
        sub={
          <>
            {d.unit.name} · {a.inspectionType ? inspectionTypeLabels[a.inspectionType] : ""} · {d.round.name}{" "}
            <span className={`pill ${inspectionStatusPill[a.status]}`} style={{ marginLeft: 6 }}>
              {inspectionStatusLabels[a.status]}
            </span>
          </>
        }
        actions={
          <Link className="btn" href="/inspections">
            Danh sách kiểm tra
          </Link>
        }
      />

      {d.blocked && (
        <div className="msg msg-err" role="alert">
          {d.blocked}
        </div>
      )}
      {!published && d.can.edit && (
        <div className="msg msg-info" role="status">
          Người chấm: {d.assessorName}. Điểm từ {d.evidenceMax} trở xuống cần ảnh minh chứng và nhận xét. Phiếu này tách riêng với phiếu tự đánh giá của đơn vị.
        </div>
      )}
      {published && (
        <div className="msg msg-ok" role="status">
          Công bố {fmtVN(a.publishedAt, "HH:mm dd/MM/yyyy")} bởi {d.assessorName}. Điểm kiểm tra {fmtScore(a.score)} (
          {a.classification ? classificationLabels[a.classification] : ""}).
          {d.self ? ` Điểm tự đánh giá cùng kỳ: ${fmtScore(d.self.score)}.` : " Khu vực chưa có phiếu tự đánh giá đã nộp để đối chiếu."}
          {flagged ? ` ${flagged} tiêu chí chênh lệch lớn.` : ""}
          {a.inspectionType === "surprise" ? " Kiểm tra đột xuất không thay điểm chính thức." : ""}
        </div>
      )}

      <AssessmentForm
        storageKey={`insp-pending-${id}`}
        title={`${d.area.name} · ${d.area.code}`}
        subtitle={`${d.cycle.name} · ${d.area.typeName}`}
        items={d.items}
        thresholds={d.thresholds}
        evidenceMax={d.evidenceMax}
        editable={d.can.edit}
        conclusion={{ strengths: a.strengths ?? "", improvements: a.improvements ?? "" }}
        actions={{
          saveItem: saveInspectionItemAction,
          uploadPhoto: uploadInspectionPhotoAction,
          removePhoto: removeInspectionPhotoAction,
          saveConclusion: d.can.edit ? saveInspectionConclusionAction.bind(null, id) : undefined,
        }}
        finish={finish}
        photoAltPrefix={`${d.area.name} - kiểm tra ${fmtVN(a.publishedAt ?? d.round.plannedOn)}`}
        mode="inspection"
      />

      {published && (
        <div className="card" style={{ marginTop: 13 }}>
          <div className="card-head">
            <div>
              <h3>Ý kiến phản hồi của đơn vị</h3>
              <p className="hint">
                {d.feedbackDeadline ? `Hạn gửi ý kiến: ${fmtVN(d.feedbackDeadline)}. ` : ""}Ý kiến được lưu lại, không làm thay đổi điểm kiểm tra.
              </p>
            </div>
          </div>
          {d.feedback.length === 0 ? (
            <p className="empty">Chưa có ý kiến.</p>
          ) : (
            <ul className="feed">
              {d.feedback.map((f) => (
                <li key={f.id}>
                  <b>{f.userName}</b> <span className="small muted">{fmtVN(f.submittedAt, "HH:mm dd/MM/yyyy")}</span>
                  <p style={{ whiteSpace: "pre-wrap" }}>{f.content}</p>
                </li>
              ))}
            </ul>
          )}
          {d.can.feedback && (
            <ActionForm action={submitFeedbackAction.bind(null, id)} submitLabel="Gửi ý kiến" resetOnSuccess>
              <label className="field">
                <span className="lbl">Ý kiến của đơn vị</span>
                <textarea className="textarea" name="content" rows={3} required minLength={5} maxLength={4000} />
              </label>
            </ActionForm>
          )}
        </div>
      )}
    </>
  );
}
