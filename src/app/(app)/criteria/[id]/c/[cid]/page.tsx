import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { CriterionFields } from "@/components/criteria/criterion-fields";
import { fiveSLabels, severityLabels } from "@/lib/labels";
import { db } from "@/server/db";
import { pageData, requirePagePerm } from "@/server/authz/guard";
import {
  deleteCriterionAction,
  removeSamplePhotoAction,
  updateCriterionAction,
  uploadSamplePhotoAction,
} from "@/server/actions/criteria";
import { getCriterion } from "@/server/services/criteria";
import { notFound } from "next/navigation";

export const metadata = { title: "Tiêu chí" };

const SAMPLES = [
  { kind: "sample_pass", label: "Ảnh mẫu đạt", field: "samplePassMediaId" },
  { kind: "sample_fail", label: "Ảnh mẫu không đạt", field: "sampleFailMediaId" },
] as const;

export default async function CriterionPage({ params }: { params: Promise<{ id: string; cid: string }> }) {
  const actor = await requirePagePerm("criteria.manage");
  const { id, cid } = await params;
  const { criterion: c, set } = await pageData(() => getCriterion(db, actor, cid));
  if (set.id !== id) notFound();
  const draft = set.status === "draft";
  return (
    <>
      <PageHeader
        title={`Tiêu chí ${c.code}`}
        sub={`${fiveSLabels[c.group]} · phiên bản ${set.versionLabel}${draft ? "" : " (đã khóa, chỉ xem)"}`}
        actions={
          <Link className="btn" href={`/criteria/${set.id}`}>
            Quay lại bộ tiêu chí
          </Link>
        }
      />
      <div className="grid2b" style={{ alignItems: "start" }}>
        <div className="card">
          {draft ? (
            <ActionForm action={updateCriterionAction.bind(null, c.id)} submitLabel="Lưu tiêu chí">
              <CriterionFields d={c} idPrefix="edit" />
            </ActionForm>
          ) : (
            <dl className="dl">
              <dt>Nội dung</dt>
              <dd>{c.content}</dd>
              <dt>Ghi chú, bằng chứng</dt>
              <dd>{c.evidenceNote ?? "Không có"}</dd>
              <dt>Trọng số</dt>
              <dd>{c.weight.toLocaleString("vi-VN")}</dd>
              <dt>Điểm tối đa</dt>
              <dd>{c.maxScore}</dd>
              <dt>Mức độ mặc định</dt>
              <dd>{severityLabels[c.defaultSeverity]}</dd>
              <dt>So với kỳ trước</dt>
              <dd>{c.comparesPrevious ? "Có" : "Không"}</dd>
              <dt>Xác nhận liên đơn vị</dt>
              <dd>{c.requiresCrossUnitConfirmation ? "Có" : "Không"}</dd>
            </dl>
          )}
        </div>
        <div className="stack">
          {SAMPLES.map((s) => {
            const mediaId = c[s.field];
            return (
              <div className="card" key={s.kind}>
                <div className="card-head">
                  <h3>{s.label}</h3>
                </div>
                {mediaId ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`/api/media/${mediaId}`}
                    alt={`${s.label} cho ${c.code}`}
                    style={{ width: "100%", borderRadius: 10, border: "1px solid var(--line)" }}
                  />
                ) : (
                  <p className="muted small">Chưa có ảnh.</p>
                )}
                {draft && (
                  <>
                    <ActionForm
                      action={uploadSamplePhotoAction.bind(null, c.id, s.kind)}
                      submitLabel={mediaId ? "Thay ảnh" : "Tải ảnh lên"}
                      pendingLabel="Đang tải ảnh..."
                      submitClass="btn btn-sm"
                    >
                      <div className="field" style={{ marginTop: 8 }}>
                        <label htmlFor={`file-${s.kind}`}>Chọn ảnh (JPG, PNG, WEBP, HEIC, tối đa 4MB)</label>
                        <input id={`file-${s.kind}`} name="file" type="file" accept="image/*" className="input" />
                      </div>
                    </ActionForm>
                    {mediaId && (
                      <ActionForm
                        action={removeSamplePhotoAction.bind(null, c.id, s.kind)}
                        submitLabel="Gỡ ảnh"
                        submitClass="btn btn-sm btn-ghost"
                      />
                    )}
                  </>
                )}
              </div>
            );
          })}
          {draft && (
            <div className="card">
              <ActionForm
                action={deleteCriterionAction.bind(null, c.id)}
                submitLabel="Xóa tiêu chí"
                submitClass="btn btn-danger"
                confirm={`Xóa tiêu chí ${c.code}?`}
              />
            </div>
          )}
        </div>
      </div>
    </>
  );
}
