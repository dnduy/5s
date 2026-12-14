import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { requirePagePerm } from "@/server/authz/guard";
import { importCriteriaAction } from "@/server/actions/criteria";

export const metadata = { title: "Import bộ tiêu chí" };

export default async function ImportCriteriaPage() {
  await requirePagePerm("criteria.manage");
  return (
    <>
      <PageHeader
        title="Import bộ tiêu chí từ Excel"
        sub="Mỗi sheet là một loại khu vực. Sheet Tổng hợp được bỏ qua. Kết quả tạo các bộ ở trạng thái Bản nháp để Ban Điều phối duyệt."
        actions={
          <Link className="btn" href="/criteria">
            Quay lại
          </Link>
        }
      />
      <div className="card" style={{ maxWidth: 760 }}>
        <ActionForm action={importCriteriaAction} submitLabel="Đọc file" pendingLabel="Đang đọc file...">
          <div className="field">
            <label htmlFor="file">File checklist (.xlsx, tối đa 4MB)</label>
            <input
              id="file"
              name="file"
              type="file"
              className="input"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            />
          </div>
          <div className="field">
            <label htmlFor="versionLabel">Nhãn phiên bản</label>
            <input id="versionLabel" name="versionLabel" className="input" placeholder="VD: HK1-2026-2027" />
          </div>
          <label className="chk">
            <input type="checkbox" name="dryRun" defaultChecked /> Chỉ chạy thử, chưa ghi dữ liệu
          </label>
          <p className="hint">
            Hệ thống gợi ý mức An toàn theo từ khóa (lối thoát hiểm, bình chữa cháy, bảo hộ, hóa chất, MSDS, tủ hút, an toàn,
            tai nạn, sự cố) và đánh dấu tiêu chí so với kỳ trước (mã S53 hoặc có cụm &quot;so với kỳ trước&quot;). Đây chỉ là gợi ý,
            Ban Điều phối duyệt lại ở từng tiêu chí sau khi import. Xem hướng dẫn ở docs/user-guide/import-tieu-chi.md.
          </p>
        </ActionForm>
      </div>
    </>
  );
}
