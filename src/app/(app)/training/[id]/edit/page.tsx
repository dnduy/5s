import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { CourseFields } from "@/components/training/course-fields";
import { ActionForm } from "@/components/ui/action-form";
import { db } from "@/server/db";
import { pageData, requirePagePerm } from "@/server/authz/guard";
import { updateCourseAction } from "@/server/actions/training";
import { getCourseDetail } from "@/server/services/training";

export const metadata = { title: "Sửa khóa đào tạo" };

export default async function EditCoursePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requirePagePerm(["training.manage"]);
  const d = await pageData(() => getCourseDetail(db, actor, id));
  return (
    <>
      <PageHeader
        title={`Sửa khóa: ${d.course.name}`}
        actions={
          <Link href={`/training/${id}`} className="btn btn-ghost btn-sm">
            Hủy
          </Link>
        }
      />
      <div className="card" style={{ maxWidth: 820 }}>
        <ActionForm action={updateCourseAction.bind(null, id)} submitLabel="Lưu thay đổi">
          <CourseFields d={{ ...d.course, passScore: d.passScore }} editing />
        </ActionForm>
      </div>
    </>
  );
}
