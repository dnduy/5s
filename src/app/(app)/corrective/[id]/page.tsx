import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { AfterPhotos } from "@/components/corrective/after-photos";
import { fmtVN } from "@/lib/dates";
import { correctiveStatusLabels, correctiveStatusPill, correctiveUpdateLabels, severityLabels } from "@/lib/labels";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { pageData } from "@/server/authz/guard";
import {
  approveDueAction,
  assignVerifierAction,
  closeAction,
  progressAction,
  removeAfterPhotoAction,
  reworkAction,
  submitVerificationAction,
  uploadAfterPhotoAction,
} from "@/server/actions/corrective";
import { loadCorrective } from "@/server/services/corrective";

export const metadata = { title: "Chi tiết việc khắc phục" };

function Photos({ ids, alt }: { ids: string[]; alt: string }) {
  if (ids.length === 0) return <p className="muted small">Chưa có ảnh.</p>;
  return (
    <div className="sa-photos">
      {ids.map((m, i) => (
        <a key={m} className="sa-photo" href={`/api/media/${m}`} target="_blank" rel="noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/media/${m}?size=thumb`} alt={`${alt} ${i + 1}`} loading="lazy" />
        </a>
      ))}
    </div>
  );
}

export default async function CorrectiveDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireActor();
  const d = await pageData(() => loadCorrective(db, actor, id));
  const due = !d.dueOn
    ? "Chờ Ban Điều phối duyệt hạn"
    : d.status === "closed"
      ? fmtVN(d.dueOn)
      : d.overdue
        ? `${fmtVN(d.dueOn)} (quá ${-(d.daysLeft ?? 0)} ngày)`
        : `${fmtVN(d.dueOn)} (còn ${d.daysLeft} ngày)`;
  const alt = `${d.criterionCode} - ${d.areaName}`;
  return (
    <>
      <PageHeader
        title={`${d.criterionCode} · ${d.criterionContent}`}
        sub={`${d.unitName} · ${d.areaName} · ${d.cycleName}`}
        actions={
          <Link href="/corrective" className="btn btn-ghost btn-sm">
            Danh sách
          </Link>
        }
      />
      <div className="card">
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <span className={`pill ${d.overdue ? "pill-over" : correctiveStatusPill[d.status]}`}>{d.overdue ? "Quá hạn" : correctiveStatusLabels[d.status]}</span>
          {d.severity === "safety" ? <span className="tag-safety">An toàn</span> : <span className="pill pill-gray">{severityLabels[d.severity]}</span>}
          <span className="mono small muted">{d.code}</span>
          {d.returnCount > 0 && <span className="pill pill-soon">Làm lại {d.returnCount} lần</span>}
        </div>
        <dl className="kv" style={{ marginTop: 10 }}>
          <dt>Hạn xử lý</dt>
          <dd>{due}</dd>
          <dt>Nguồn</dt>
          <dd>{d.sourceKind === "inspection" ? "Kiểm tra chéo" : "Tự đánh giá"}</dd>
          <dt>Người phụ trách khu vực</dt>
          <dd>{d.responsibleName ?? "Chưa giao"}</dd>
          <dt>Người phúc tra</dt>
          <dd>{d.verifierName ?? "Ban Điều phối"}</dd>
          {d.reportedCompletedOn && (
            <>
              <dt>Đơn vị báo hoàn thành</dt>
              <dd>{fmtVN(d.reportedCompletedOn)}</dd>
            </>
          )}
          {d.status === "closed" && (
            <>
              <dt>Hoàn thành thực tế</dt>
              <dd>
                {fmtVN(d.actualCompletedOn)} · xác nhận bởi {d.closerName}
              </dd>
            </>
          )}
        </dl>
        <p style={{ whiteSpace: "pre-line", marginTop: 10 }}>{d.description}</p>
      </div>

      <div className="grid-2" style={{ marginTop: 14 }}>
        <div className="card">
          <h3>Ảnh trước khắc phục</h3>
          <Photos ids={d.before} alt={`Ảnh trước ${alt}`} />
        </div>
        <div className="card">
          <h3>Ảnh sau khắc phục</h3>
          {d.can.update ? (
            <AfterPhotos
              ids={d.after}
              max={d.maxAfter}
              editable
              alt={`Ảnh sau ${alt}`}
              upload={uploadAfterPhotoAction.bind(null, d.id)}
              remove={removeAfterPhotoAction.bind(null, d.id)}
            />
          ) : (
            <Photos ids={d.after} alt={`Ảnh sau ${alt}`} />
          )}
        </div>
      </div>

      {d.can.update && (
        <div className="card" style={{ marginTop: 14 }}>
          <h3>Cập nhật của đơn vị</h3>
          <ActionForm action={progressAction.bind(null, d.id)} submitLabel="Ghi tiến độ" submitClass="btn btn-sm" resetOnSuccess>
            <div className="field">
              <label htmlFor="p-content">Tiến độ</label>
              <textarea id="p-content" name="content" className="input" rows={2} placeholder="Đã làm gì, còn vướng gì" />
            </div>
          </ActionForm>
          {d.dueOn && (
            <ActionForm
              action={submitVerificationAction.bind(null, d.id)}
              submitLabel="Gửi đề nghị xác nhận"
              className="sep-top"
              confirm="Gửi đề nghị xác nhận? Ban Điều phối sẽ phúc tra tại chỗ."
            >
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="s-date">Ngày hoàn thành</label>
                  <input id="s-date" name="reportedCompletedOn" type="date" className="input" max={d.today} defaultValue={d.today} />
                </div>
                <div className="field">
                  <label htmlFor="s-content">Ghi chú</label>
                  <input id="s-content" name="content" className="input" placeholder="Không bắt buộc" />
                </div>
              </div>
              <p className="small muted">Cần ít nhất 1 ảnh sau khắc phục. Đơn vị không tự đóng việc.</p>
            </ActionForm>
          )}
        </div>
      )}

      {d.can.approveDue && (
        <div className="card" style={{ marginTop: 14 }}>
          <h3>{d.dueOn ? "Gia hạn xử lý" : "Duyệt hạn xử lý"}</h3>
          <p className="small muted">Việc cần mua sắm hoặc sửa chữa do Ban Điều phối duyệt hạn riêng (BR-19).</p>
          <ActionForm action={approveDueAction.bind(null, d.id)} submitLabel={d.dueOn ? "Gia hạn" : "Duyệt hạn"} submitClass="btn btn-sm btn-primary">
            <div className="field">
              <label htmlFor="due">Hạn mới</label>
              <input id="due" name="dueOn" type="date" className="input" min={d.today} defaultValue={d.dueOn ?? ""} />
            </div>
          </ActionForm>
        </div>
      )}

      {d.can.assign && (
        <div className="card" style={{ marginTop: 14 }}>
          <h3>Giao người phúc tra</h3>
          {d.verifierOptions.length === 0 ? (
            <p className="muted small">Chưa có kiểm tra viên đủ điều kiện ngoài đơn vị này. Ban Điều phối tự phúc tra.</p>
          ) : (
            <ActionForm action={assignVerifierAction.bind(null, d.id)} submitLabel="Giao" submitClass="btn btn-sm">
              <div className="field">
                <label htmlFor="v">Kiểm tra viên</label>
                <select id="v" name="verifierId" className="input" defaultValue={d.verifierUserId ?? ""}>
                  <option value="">Chọn người</option>
                  {d.verifierOptions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </div>
            </ActionForm>
          )}
        </div>
      )}

      {d.status === "pending_verification" && d.verifyBlocked && <div className="msg msg-warn" style={{ marginTop: 14 }}>{d.verifyBlocked}</div>}

      {d.can.verify && (
        <div className="card" style={{ marginTop: 14 }}>
          <h3>Phúc tra tại chỗ</h3>
          <ActionForm action={closeAction.bind(null, d.id)} submitLabel="Xác nhận Đạt và đóng" confirm="Xác nhận Đạt và đóng việc khắc phục này?">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="c-date">Ngày hoàn thành thực tế</label>
                <input id="c-date" name="actualCompletedOn" type="date" className="input" max={d.today} defaultValue={d.reportedCompletedOn ?? d.today} />
              </div>
              <div className="field">
                <label htmlFor="c-content">Nhận xét</label>
                <input id="c-content" name="content" className="input" placeholder="Không bắt buộc" />
              </div>
            </div>
          </ActionForm>
          <ActionForm action={reworkAction.bind(null, d.id)} submitLabel="Yêu cầu làm lại" submitClass="btn btn-danger btn-sm" className="sep-top">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="r-content">Phần chưa đạt</label>
                <input id="r-content" name="content" className="input" />
              </div>
              <div className="field">
                <label htmlFor="r-due">Hạn mới</label>
                <input id="r-due" name="newDueOn" type="date" className="input" min={d.today} />
              </div>
            </div>
          </ActionForm>
        </div>
      )}

      <div className="card" style={{ marginTop: 14 }}>
        <h3>Diễn biến</h3>
        {d.updates.length === 0 ? (
          <p className="empty">Chưa có cập nhật.</p>
        ) : (
          <ol className="timeline">
            {d.updates.map((u) => (
              <li key={u.id}>
                <b>{correctiveUpdateLabels[u.type]}</b>
                <span className="muted small">
                  {" "}
                  · {u.userName ?? "Hệ thống"} · {fmtVN(u.createdAt, "dd/MM/yyyy HH:mm")}
                  {u.newDueOn && ` · hạn ${fmtVN(u.newDueOn)}`}
                </span>
                {u.content && <p style={{ whiteSpace: "pre-line", margin: "2px 0 0" }}>{u.content}</p>}
              </li>
            ))}
          </ol>
        )}
      </div>
    </>
  );
}
