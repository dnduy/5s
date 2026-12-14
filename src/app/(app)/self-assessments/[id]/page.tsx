import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { AssessmentForm, type FinishButton } from "@/components/assessment/assessment-form";
import { ActionForm } from "@/components/ui/action-form";
import { addDaysISO, fmtVN, todayVN } from "@/lib/dates";
import { classificationLabels, selfAssessmentStatusLabels, selfAssessmentStatusPill } from "@/lib/labels";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { pageData } from "@/server/authz/guard";
import {
  confirmSelfAssessmentAction,
  extendDeadlineAction,
  removeItemPhotoAction,
  reviewSelfAssessmentAction,
  saveConclusionAction,
  saveItemAction,
  submitSelfAssessmentAction,
  uploadItemPhotoAction,
} from "@/server/actions/self-assessments";
import { loadSelfAssessment } from "@/server/services/self-assessments";

export const metadata = { title: "Phiếu tự đánh giá" };

export default async function SelfAssessmentPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  const { id } = await params;
  const today = todayVN();
  const d = await pageData(() => loadSelfAssessment(db, actor, id, today));
  const a = d.assessment;

  const finish: FinishButton[] = [];
  if (d.can.confirm)
    finish.push({
      label: "Trưởng đơn vị xác nhận",
      confirm: "Xác nhận nội dung phiếu tự đánh giá này?",
      primary: !d.can.submit,
      needsComplete: true,
      run: confirmSelfAssessmentAction.bind(null, id),
    });
  if (d.can.submit && a.unitHeadConfirmedAt)
    finish.push({
      label: "Gửi báo cáo cho Ban Điều phối",
      confirm: "Nộp phiếu? Sau khi nộp đơn vị không sửa được.",
      primary: true,
      needsComplete: true,
      run: submitSelfAssessmentAction.bind(null, id),
    });

  const photoDate = fmtVN(a.submittedAt ?? a.createdAt);
  return (
    <>
      <PageHeader
        title={`Tự đánh giá ${d.area.name}`}
        sub={
          <>
            {d.unit.name} · {d.area.typeName} · {d.cycle.name}{" "}
            <span className={`pill ${selfAssessmentStatusPill[a.status]}`} style={{ marginLeft: 6 }}>
              {selfAssessmentStatusLabels[a.status]}
            </span>
          </>
        }
        actions={
          <Link className="btn" href="/self-assessments">
            Danh sách phiếu
          </Link>
        }
      />

      {a.status === "returned" || (a.status === "draft" && a.returnReason) ? (
        <div className="msg msg-warn" role="status">
          Ban Điều phối trả lại phiếu: {a.returnReason}
          {a.returnDeadline ? ` Hạn sửa: ${fmtVN(a.returnDeadline)}.` : ""}
          {a.returnDeadline && a.returnDeadline < today ? " Đã quá hạn sửa, liên hệ Ban Điều phối để gia hạn." : ""}
        </div>
      ) : null}
      {(a.status === "draft" || a.status === "returned") && (
        <div className={`msg ${a.unitHeadConfirmedAt ? "msg-ok" : "msg-info"}`} role="status">
          {a.unitHeadConfirmedAt
            ? `Trưởng đơn vị ${d.names.confirmedBy ?? ""} đã xác nhận lúc ${fmtVN(a.unitHeadConfirmedAt, "HH:mm dd/MM/yyyy")}. Đầu mối 5S có thể nộp phiếu. Sửa bất kỳ dòng nào sẽ phải xác nhận lại.`
            : "Chấm đủ tiêu chí và ảnh minh chứng, sau đó Trưởng đơn vị xác nhận rồi Đầu mối 5S nộp phiếu."}
        </div>
      )}
      {a.status === "pending_review" && (
        <div className="msg msg-info" role="status">
          Đã nộp {fmtVN(a.submittedAt, "HH:mm dd/MM/yyyy")}
          {d.names.submittedBy ? ` bởi ${d.names.submittedBy}` : ""}. Điểm tự đánh giá {a.score?.toLocaleString("vi-VN")} (
          {a.classification ? classificationLabels[a.classification] : ""}), chờ Ban Điều phối duyệt.
        </div>
      )}
      {a.status === "approved" && (
        <div className="msg msg-ok" role="status">
          Ban Điều phối {d.names.reviewedBy ?? ""} đã duyệt {fmtVN(a.reviewedAt)}. Điểm tự đánh giá {a.score?.toLocaleString("vi-VN")} (
          {a.classification ? classificationLabels[a.classification] : ""}).
        </div>
      )}

      {d.reviewBlocked && (
        <div className="msg msg-warn" role="status">
          {d.reviewBlocked}
        </div>
      )}
      {d.can.review && (
        <div className="card" style={{ marginBottom: 12 }}>
          <h3 style={{ marginBottom: 8 }}>Duyệt phiếu</h3>
          <div className="grid2">
            <ActionForm
              action={reviewSelfAssessmentAction.bind(null, id)}
              submitLabel="Duyệt phiếu"
              confirm="Duyệt phiếu tự đánh giá này?"
            >
              <input type="hidden" name="decision" value="approve" />
              <p className="small muted" style={{ marginBottom: 8 }}>
                Duyệt khi ảnh minh chứng và nguyên nhân khớp với điểm đơn vị chấm.
              </p>
            </ActionForm>
            <ActionForm action={reviewSelfAssessmentAction.bind(null, id)} submitLabel="Trả lại" submitClass="btn btn-danger">
              <input type="hidden" name="decision" value="return" />
              <label className="field">
                <span className="lbl">Lý do trả lại</span>
                <textarea className="textarea" name="reason" rows={2} required />
              </label>
              <label className="field">
                <span className="lbl">Hạn sửa</span>
                <input className="input" type="date" name="deadline" defaultValue={addDaysISO(today, 3)} min={today} />
              </label>
            </ActionForm>
          </div>
        </div>
      )}
      {d.can.extend && (
        <div className="card" style={{ marginBottom: 12 }}>
          <ActionForm action={extendDeadlineAction.bind(null, id)} submitLabel="Gia hạn sửa" submitClass="btn">
            <label className="field">
              <span className="lbl">Hạn sửa mới</span>
              <input className="input" type="date" name="deadline" defaultValue={addDaysISO(today, 3)} min={today} />
            </label>
          </ActionForm>
        </div>
      )}

      <AssessmentForm
        storageKey={`sa-pending-${id}`}
        title={`${d.area.name} · ${d.area.code}`}
        subtitle={`${d.cycle.name} · ${d.area.typeName}`}
        items={d.items}
        thresholds={d.thresholds}
        evidenceMax={d.evidenceMax}
        editable={d.can.edit}
        conclusion={{ strengths: a.strengths ?? "", improvements: a.improvements ?? "" }}
        actions={{
          saveItem: saveItemAction,
          uploadPhoto: uploadItemPhotoAction,
          removePhoto: removeItemPhotoAction,
          saveConclusion: d.can.edit ? saveConclusionAction.bind(null, id) : undefined,
        }}
        finish={finish}
        photoAltPrefix={`${d.area.name} - ${photoDate}`}
      />
    </>
  );
}
