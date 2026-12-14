import Link from "next/link";
import { GuideFields } from "@/components/guides/guide-fields";
import { PageHeader } from "@/components/shell/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { requirePagePerm } from "@/server/authz/guard";
import { createGuideAction } from "@/server/actions/guides";

export const metadata = { title: "Thêm tài liệu hướng dẫn" };

export default async function NewGuidePage() {
  await requirePagePerm(["guides.manage"]);
  return (
    <>
      <PageHeader
        title="Thêm tài liệu hướng dẫn"
        sub="Tài liệu mới lưu dạng nháp, bấm Xuất bản để mọi người xem được."
        actions={
          <Link href="/guides" className="btn btn-ghost btn-sm">
            Hủy
          </Link>
        }
      />
      <div className="card" style={{ maxWidth: 820 }}>
        <ActionForm action={createGuideAction} submitLabel="Lưu nháp">
          <GuideFields />
        </ActionForm>
      </div>
    </>
  );
}
