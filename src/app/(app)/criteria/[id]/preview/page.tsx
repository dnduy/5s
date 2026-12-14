import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { ChecklistPreview } from "@/components/criteria/checklist-preview";
import { db } from "@/server/db";
import { pageData, requirePagePerm } from "@/server/authz/guard";
import { getCriteriaSet } from "@/server/services/criteria";

export const metadata = { title: "Xem trước checklist" };

export default async function PreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePagePerm("criteria.manage");
  const { id } = await params;
  const { set, areaType, criteria } = await pageData(() => getCriteriaSet(db, actor, id));
  return (
    <>
      <PageHeader
        title="Xem trước checklist"
        sub="Đúng như người chấm thấy trên điện thoại. Bấm thử điểm không lưu lại."
        actions={
          <Link className="btn" href={`/criteria/${set.id}`}>
            Quay lại bộ tiêu chí
          </Link>
        }
      />
      <ChecklistPreview
        title={`${areaType.name} · ${set.versionLabel}`}
        items={criteria.map((c) => ({
          id: c.id,
          code: c.code,
          group: c.group,
          content: c.content,
          evidenceNote: c.evidenceNote,
          weight: c.weight,
          comparesPrevious: c.comparesPrevious,
          samplePassId: c.samplePassMediaId,
          sampleFailId: c.sampleFailMediaId,
        }))}
      />
    </>
  );
}
