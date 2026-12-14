import Link from "next/link";
import { ActionButton } from "@/components/corrective/alert-ack";
import { Markdown } from "@/components/guides/markdown";
import { PageHeader } from "@/components/shell/page-header";
import { fmtVN } from "@/lib/dates";
import { guideCategoryLabels } from "@/lib/labels";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { can } from "@/server/authz/authorize";
import { pageData } from "@/server/authz/guard";
import { setGuidePublishedAction } from "@/server/actions/guides";
import { getGuide } from "@/server/services/guides";

export const metadata = { title: "Tài liệu hướng dẫn" };

export default async function GuideDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireActor();
  const g = await pageData(() => getGuide(db, actor, id));
  const manage = can(actor, "guides.manage");
  return (
    <>
      <PageHeader
        title={g.title}
        sub={`${guideCategoryLabels[g.category]} · phiên bản ${g.version} · cập nhật ${fmtVN(g.updatedAt)}`}
        actions={
          <>
            {manage && (
              <>
                <Link href={`/guides/${g.id}/edit`} className="btn btn-sm">
                  Sửa
                </Link>
                {g.isPublished ? (
                  <ActionButton label="Gỡ xuất bản" run={setGuidePublishedAction.bind(null, g.id, false)} confirm="Gỡ tài liệu này khỏi trang Hướng dẫn?" />
                ) : (
                  <ActionButton
                    label={g.needsReview ? "Duyệt và xuất bản" : "Xuất bản"}
                    className="btn btn-primary btn-sm"
                    run={setGuidePublishedAction.bind(null, g.id, true)}
                  />
                )}
              </>
            )}
            <Link href="/guides" className="btn btn-ghost btn-sm">
              Danh sách
            </Link>
          </>
        }
      />
      {g.needsReview && (
        <div className="msg msg-warn" role="status">
          Đây là nội dung khung lấy đề mục từ Hướng dẫn thực hiện 5S v1.0, chờ nhà trường cung cấp nội dung chi tiết và Ban Điều phối duyệt.
        </div>
      )}
      {!g.isPublished && !g.needsReview && (
        <div className="msg msg-warn" role="status">
          Bản nháp, chỉ Ban Điều phối nhìn thấy.
        </div>
      )}
      <article className="card" style={{ maxWidth: 820 }}>
        {g.summary && <p className="muted" style={{ marginTop: 0 }}>{g.summary}</p>}
        {g.mediaId && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/media/${g.mediaId}`} alt={g.title} className="guide-img" loading="lazy" />
        )}
        {g.url && (
          <p>
            <a href={g.url} target="_blank" rel="noreferrer noopener" className="btn btn-sm">
              {g.category === "video" ? "Xem video" : "Mở tài liệu đính kèm"}
            </a>
          </p>
        )}
        {g.body ? <Markdown text={g.body} /> : <p className="muted">Chưa có nội dung chi tiết.</p>}
      </article>
    </>
  );
}
