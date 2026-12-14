import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { ActionButton } from "@/components/corrective/alert-ack";
import { ActionForm } from "@/components/ui/action-form";
import { fmtVN } from "@/lib/dates";
import { RED_TAG_DECISIONS, redTagDecisionLabels, redTagStatusLabels, redTagStatusPill } from "@/lib/labels";
import { sp, type SearchParams } from "@/lib/search-params";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { pageData } from "@/server/authz/guard";
import { decideRedTagAction, holdRedTagAction } from "@/server/actions/red-tags";
import { loadRedTag } from "@/server/services/red-tags";

export const metadata = { title: "Chi tiết thẻ đỏ" };

export default async function RedTagDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SearchParams }) {
  const { id } = await params;
  const justCreated = sp(await searchParams, "moi") === "1";
  const actor = await requireActor();
  const d = await pageData(() => loadRedTag(db, actor, id));
  return (
    <>
      <PageHeader
        title={d.itemName}
        sub={`${d.unitName} · ${d.areaName}`}
        actions={
          <>
            <a href={`/api/red-tags/${d.id}/label`} className="btn btn-sm" target="_blank" rel="noreferrer">
              In nhãn A6
            </a>
            <Link href="/red-tags" className="btn btn-ghost btn-sm">
              Danh sách
            </Link>
          </>
        }
      />
      {justCreated && (
        <div className="msg msg-ok" role="status">
          Đã dán thẻ {d.code}. Trưởng đơn vị đã nhận thông báo.
        </div>
      )}
      <div className="grid-2">
        <div className="card">
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <span className={`pill ${d.backlog ? "pill-over" : redTagStatusPill[d.status]}`}>{d.backlog ? "Tồn đọng" : redTagStatusLabels[d.status]}</span>
            <span className="mono small muted">{d.code}</span>
          </div>
          <dl className="kv" style={{ marginTop: 10 }}>
            <dt>Lý do</dt>
            <dd>{d.reason}</dd>
            <dt>Người dán</dt>
            <dd>
              {d.taggerName}, ngày {fmtVN(d.taggedOn)}
            </dd>
            <dt>Hạn xem xét</dt>
            <dd>{d.reviewDue ? fmtVN(d.reviewDue) : "Chưa chốt (D2)"}</dd>
            {d.decision && (
              <>
                <dt>Quyết định</dt>
                <dd>
                  {redTagDecisionLabels[d.decision]}
                  {d.deciderName ? `, ${d.deciderName}` : ""}
                </dd>
                <dt>Ngày xử lý</dt>
                <dd>{d.processedOn ? fmtVN(d.processedOn) : ""}</dd>
                {d.decisionNote && (
                  <>
                    <dt>Ghi chú</dt>
                    <dd>{d.decisionNote}</dd>
                  </>
                )}
              </>
            )}
          </dl>
          {d.can.hold && (
            <div className="sep-top">
              <ActionButton label="Chuyển sang chờ quyết định" run={holdRedTagAction.bind(null, d.id)} />
            </div>
          )}
        </div>
        <div className="card">
          <h3>Ảnh vật dụng</h3>
          <a className="sa-photo" style={{ width: "100%", height: "auto", aspectRatio: "4 / 3" }} href={`/api/media/${d.mediaId}`} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/media/${d.mediaId}?size=thumb`} alt={`Ảnh ${d.itemName} tại ${d.areaName}`} />
          </a>
        </div>
      </div>
      {d.can.decide && (
        <div className="card" style={{ marginTop: 14 }}>
          <h3>Quyết định xử lý</h3>
          <ActionForm action={decideRedTagAction.bind(null, d.id)} submitLabel="Ghi quyết định" submitClass="btn btn-sm btn-primary" confirm="Ghi quyết định xử lý thẻ đỏ này? Sau khi ghi sẽ không sửa được.">
            <fieldset className="field" style={{ border: 0, padding: 0 }}>
              <legend className="lbl-txt">Cách xử lý</legend>
              <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
                {RED_TAG_DECISIONS.map((k) => (
                  <label key={k} className="row" style={{ gap: 6 }}>
                    <input type="radio" name="decision" value={k} required /> {redTagDecisionLabels[k]}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="rt-date">Ngày xử lý</label>
                <input id="rt-date" name="processedOn" type="date" className="input" min={d.taggedOn} max={d.today} defaultValue={d.today} />
              </div>
              <div className="field">
                <label htmlFor="rt-note">Ghi chú</label>
                <input id="rt-note" name="note" className="input" placeholder="Ví dụ: chuyển về kho vật tư" />
              </div>
            </div>
          </ActionForm>
        </div>
      )}
    </>
  );
}
