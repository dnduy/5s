import { cookies } from "next/headers";
import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { RedTagForm } from "@/components/red-tags/red-tag-form";
import { RED_TAG_REASONS } from "@/lib/labels";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { assertCan } from "@/server/authz/authorize";
import { pageData } from "@/server/authz/guard";
import { createRedTagAction } from "@/server/actions/red-tags";
import { taggableAreas } from "@/server/services/red-tags";

export const metadata = { title: "Dán thẻ đỏ" };

export default async function NewRedTagPage() {
  const actor = await requireActor();
  const areas = await pageData(async () => {
    assertCan(actor, "red_tags.create");
    return taggableAreas(db, actor);
  });
  const last = (await cookies()).get("redtag-area")?.value;
  const defaultAreaId = areas.length === 1 ? areas[0]!.id : areas.find((a) => a.id === last)?.id;
  return (
    <>
      <PageHeader
        title="Dán thẻ đỏ"
        sub="Chụp ảnh, ghi tên vật dụng và chọn lý do. Thẻ chuyển ngay đến Trưởng đơn vị."
        actions={
          <Link href="/red-tags" className="btn btn-ghost btn-sm">
            Danh sách
          </Link>
        }
      />
      {areas.length === 0 ? (
        <p className="empty">Đơn vị của bạn chưa có khu vực nào đang hoạt động.</p>
      ) : (
        <RedTagForm areas={areas.map((a) => ({ id: a.id, name: a.name, unitName: a.unitName }))} defaultAreaId={defaultAreaId} reasons={RED_TAG_REASONS} submit={createRedTagAction} />
      )}
    </>
  );
}
