import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { CourseFields } from "@/components/training/course-fields";
import { ActionForm } from "@/components/ui/action-form";
import { requirePagePerm } from "@/server/authz/guard";
import { createCourseAction } from "@/server/actions/training";

export const metadata = { title: "Thêm khóa đào tạo" };

export default async function NewCoursePage() {
  await requirePagePerm(["training.manage"]);
  return (
    <>
      <PageHeader
        title="Thêm khóa đào tạo"
        sub="Sau khi lưu, bạn thêm tài liệu, câu hỏi kiểm tra rồi giao khóa cho người học."
        actions={
          <Link href="/training" className="btn btn-ghost btn-sm">
            Hủy
          </Link>
        }
      />
      <div className="card" style={{ maxWidth: 820 }}>
        <ActionForm action={createCourseAction} submitLabel="Lưu khóa">
          <CourseFields />
        </ActionForm>
      </div>
    </>
  );
}
