import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { CriterionFields } from "@/components/criteria/criterion-fields";
import { SortableGroup, type RowItem } from "@/components/criteria/sortable-group";
import { fmtVN } from "@/lib/dates";
import { FIVE_S, criteriaSetStatusLabels, fiveSLabels } from "@/lib/labels";
import { sp, type SearchParams } from "@/lib/search-params";
import { db } from "@/server/db";
import { hasPerm } from "@/server/authz/authorize";
import { pageData, requirePagePerm } from "@/server/authz/guard";
import {
  cloneCriteriaSetAction,
  createCriterionAction,
  deleteCriteriaSetAction,
  lockCriteriaSetAction,
} from "@/server/actions/criteria";
import { getCriteriaSet } from "@/server/services/criteria";

export const metadata = { title: "Bộ tiêu chí" };

export default async function CriteriaSetPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SearchParams;
}) {
  const actor = await requirePagePerm("criteria.manage");
  const { id } = await params;
  const q = await searchParams;
  const data = await pageData(() => getCriteriaSet(db, actor, id));
  const { set, areaType, criteria: items } = data;
  const draft = set.status === "draft";
  const canLock = hasPerm(actor, "criteria.lock");
  const safety = items.filter((c) => c.defaultSeverity === "safety").length;
  const toRow = (c: (typeof items)[number]): RowItem => ({
    id: c.id,
    code: c.code,
    content: c.content,
    weight: c.weight,
    maxScore: c.maxScore,
    severity: c.defaultSeverity,
    comparesPrevious: c.comparesPrevious,
    requiresCrossUnitConfirmation: c.requiresCrossUnitConfirmation,
    hasSamples: Boolean(c.samplePassMediaId || c.sampleFailMediaId),
  });
  return (
    <>
      <PageHeader
        title={`${areaType.name} · ${set.versionLabel}`}
        sub={
          <>
            <span className={`pill ${draft ? "pill-soon" : "pill-gray"}`}>{criteriaSetStatusLabels[set.status]}</span>{" "}
            {items.length} tiêu chí · {safety} tiêu chí An toàn
            {set.isDemo ? " · DỮ LIỆU MẪU" : ""}
            {data.clonedFrom ? ` · nhân bản từ ${data.clonedFrom.versionLabel}` : ""}
            {set.lockedAt ? ` · khóa ngày ${fmtVN(set.lockedAt)}` : ""}
          </>
        }
        actions={
          <>
            <Link className="btn" href={`/criteria/${set.id}/preview`}>
              Xem trước trên điện thoại
            </Link>
            <Link className="btn" href="/criteria">
              Tất cả bộ tiêu chí
            </Link>
          </>
        }
      />
      {sp(q, "cloned") && <div className="msg msg-ok">Đã nhân bản thành phiên bản nháp mới, độc lập với bản gốc.</div>}
      {data.warning && <div className="msg msg-warn">{data.warning}</div>}
      {!draft && (
        <div className="msg msg-info">
          Bộ tiêu chí đã khóa vì đã hoặc sắp được dùng để chấm. Điểm các kỳ cũ giữ nguyên theo phiên bản này (BR-07). Muốn
          thay đổi cho kỳ sau, hãy nhân bản ra phiên bản mới.
        </div>
      )}
      {areaType.expectedCriteriaCount && items.length !== areaType.expectedCriteriaCount && (
        <div className="msg msg-warn">
          Bộ có {items.length} tiêu chí, khác số kỳ vọng {areaType.expectedCriteriaCount} của loại khu vực này. Kiểm tra lại
          với file gốc.
        </div>
      )}
      <div className="grid2b" style={{ alignItems: "start" }}>
        <div>
          {FIVE_S.map((g) => {
            const list = items.filter((c) => c.group === g).map(toRow);
            return (
              <div className="card" key={g} style={{ marginBottom: 12 }}>
                <div className="card-head">
                  <h3>
                    {fiveSLabels[g]} ({list.length})
                  </h3>
                  {draft && list.length > 1 && <span className="hint">Kéo thả hoặc dùng nút mũi tên để sắp xếp</span>}
                </div>
                <SortableGroup setId={set.id} group={g} items={list} editable={draft} />
              </div>
            );
          })}
        </div>
        <div className="stack">
          {draft && (
            <div className="card">
              <div className="card-head">
                <h3>Thêm tiêu chí</h3>
              </div>
              <ActionForm action={createCriterionAction.bind(null, set.id)} submitLabel="Thêm tiêu chí" resetOnSuccess>
                <CriterionFields idPrefix="new" />
              </ActionForm>
            </div>
          )}
          <div className="card">
            <div className="card-head">
              <h3>Nhân bản sang phiên bản mới</h3>
            </div>
            <p className="hint" style={{ marginBottom: 10 }}>
              Sao chép toàn bộ tiêu chí và ảnh mẫu sang một bản nháp mới. Bản này giữ nguyên.
            </p>
            <ActionForm action={cloneCriteriaSetAction.bind(null, set.id)} submitLabel="Nhân bản">
              <div className="field">
                <label htmlFor="clone-label">Nhãn phiên bản mới</label>
                <input id="clone-label" name="versionLabel" className="input" placeholder="VD: HK2-2026-2027" />
              </div>
            </ActionForm>
          </div>
          {draft && canLock && (
            <div className="card">
              <div className="card-head">
                <h3>Khóa bộ tiêu chí</h3>
              </div>
              <p className="hint" style={{ marginBottom: 10 }}>
                Bình thường hệ thống tự khóa khi mở chu kỳ dùng bộ này. Khóa tay khi đã duyệt xong và không muốn ai sửa nữa.
                Đã khóa thì không mở lại được.
              </p>
              <ActionForm
                action={lockCriteriaSetAction.bind(null, set.id)}
                submitLabel="Khóa bộ tiêu chí"
                submitClass="btn"
                confirm="Khóa bộ tiêu chí này? Sau khi khóa không sửa được, chỉ nhân bản được."
              />
            </div>
          )}
          {draft && (
            <div className="card">
              <div className="card-head">
                <h3>Xóa bản nháp</h3>
              </div>
              <ActionForm
                action={deleteCriteriaSetAction.bind(null, set.id)}
                submitLabel="Xóa bản nháp này"
                submitClass="btn btn-danger"
                confirm="Xóa bản nháp và toàn bộ tiêu chí trong đó?"
              />
            </div>
          )}
        </div>
      </div>
    </>
  );
}
