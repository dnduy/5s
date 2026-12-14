import Link from "next/link";
import { GuideFields } from "@/components/guides/guide-fields";
import { PageHeader } from "@/components/shell/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { db } from "@/server/db";
import { pageData, requirePagePerm } from "@/server/authz/guard";
import { updateGuideAction } from "@/server/actions/guides";
import { getGuide } from "@/server/services/guides";

export const metadata = { title: "Sửa tài liệu hướng dẫn" };

export default async function EditGuidePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requirePagePerm(["guides.manage"]);
  const g = await pageData(() => getGuide(db, actor, id));
  return (
    <>
      <PageHeader
        title={`Sửa: ${g.title}`}
        sub={g.isPublished ? `Đang xuất bản, phiên bản ${g.version}. Sửa nội dung sẽ tăng phiên bản.` : "Bản nháp"}
        actions={
          <Link href={`/guides/${g.id}`} className="btn btn-ghost btn-sm">
            Hủy
          </Link>
        }
      />
      <div className="card" style={{ maxWidth: 820 }}>
        <ActionForm action={updateGuideAction.bind(null, g.id)} submitLabel="Lưu">
          <GuideFields d={g} />
        </ActionForm>
      </div>
    </>
  );
}
