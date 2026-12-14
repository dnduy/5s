import Link from "next/link";
import { asc } from "drizzle-orm";
import { PageHeader } from "@/components/shell/page-header";
import { fmtVN } from "@/lib/dates";
import { guideCategoryLabels } from "@/lib/labels";
import { sp, type SearchParams } from "@/lib/search-params";
import { db } from "@/server/db";
import { areaTypes } from "@/server/db/schema";
import { requireActor } from "@/server/authz/actor";
import { can } from "@/server/authz/authorize";
import { GUIDE_CATEGORIES, listGuides } from "@/server/services/guides";

export const metadata = { title: "Hướng dẫn 5S" };

const STEPS = [
  ["S1 · SEIRI", "Sàng lọc", "Dán thẻ đỏ vật không dùng, phân loại giữ lại, dán thẻ hoặc loại bỏ.", "var(--s1)"],
  ["S2 · SEITON", "Sắp xếp", "Sơ đồ bố trí A3, bảng vị trí dụng cụ, kẻ vạch. Mọi vật có vị trí cố định và nhãn.", "var(--s2)"],
  ["S3 · SEISO", "Sạch sẽ", "Tổng vệ sinh lần đầu, sau đó lịch vệ sinh ngày và tuần theo ca.", "var(--s3)"],
  ["S4 · SEIKETSU", "Săn sóc", "Nội quy khu vực, ảnh trạng thái chuẩn treo tại chỗ, SOP một trang cho từng vị trí.", "var(--s4)"],
  ["S5 · SHITSUKE", "Sẵn sàng", "Kiểm tra 5 phút đầu và cuối buổi, nhật ký 5S hằng ngày, báo cáo tuần.", "var(--s5)"],
] as const;

export default async function GuidesPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireActor();
  const p = await searchParams;
  const q = sp(p, "q") ?? "";
  const category = sp(p, "loai") ?? "";
  const [list, types] = await Promise.all([
    listGuides(db, actor, { q, category }),
    db.select({ id: areaTypes.id, name: areaTypes.name, count: areaTypes.expectedCriteriaCount }).from(areaTypes).orderBy(asc(areaTypes.name)),
  ]);
  const manage = can(actor, "guides.manage");
  return (
    <>
      <PageHeader
        title="Hướng dẫn 5S"
        sub="Quy định, hướng dẫn từng bước, ảnh mẫu, video và hỏi đáp về 5S tại HUEIC."
        actions={
          <>
            <Link href="/guides/samples" className="btn btn-sm">
              Thư viện ảnh mẫu
            </Link>
            {manage && (
              <Link href="/guides/new" className="btn btn-primary btn-sm">
                Thêm tài liệu
              </Link>
            )}
          </>
        }
      />
      <div className="card" style={{ marginBottom: 13 }}>
        <div className="card-head">
          <div>
            <h3>Năm bước 5S</h3>
            <p className="hint">Tóm tắt theo Hướng dẫn thực hiện 5S thí điểm v1.0</p>
          </div>
        </div>
        <div className="s5-steps">
          {STEPS.map(([tag, name, text, bg]) => (
            <div key={tag} className="s5-step" style={{ background: bg }}>
              <span>{tag}</span>
              <b>{name}</b>
              <p>{text}</p>
            </div>
          ))}
        </div>
      </div>

      <form className="row" style={{ marginBottom: 12, flexWrap: "wrap", gap: 8 }} role="search">
        <label className="field" style={{ flex: "1 1 220px" }}>
          <span className="lbl">Tìm kiếm</span>
          <input className="input" type="search" name="q" defaultValue={q} placeholder="Ví dụ: thẻ đỏ, vạch kẻ, hóa chất" />
        </label>
        <label className="field">
          <span className="lbl">Loại</span>
          <select className="select" name="loai" defaultValue={category}>
            <option value="">Tất cả</option>
            {GUIDE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {guideCategoryLabels[c]}
              </option>
            ))}
          </select>
        </label>
        <button className="btn" type="submit" style={{ alignSelf: "flex-end" }}>
          Lọc
        </button>
      </form>

      {list.length === 0 ? (
        <div className="card">
          <p className="muted">{q || category ? "Không có tài liệu phù hợp." : "Chưa có tài liệu nào được xuất bản."}</p>
        </div>
      ) : (
        <div className="guide-list" style={{ marginBottom: 13 }}>
          {list.map((g) => (
            <Link key={g.id} href={`/guides/${g.id}`} className="guide-card">
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                <span className="pill pill-tot">{guideCategoryLabels[g.category]}</span>
                {!g.isPublished && <span className="pill pill-dat">Bản nháp</span>}
                {g.needsReview && <span className="pill pill-kem">Chờ duyệt nội dung</span>}
              </div>
              <h4>{g.title}</h4>
              {g.summary && <p>{g.summary}</p>}
              <p>
                Phiên bản {g.version} · cập nhật {fmtVN(g.updatedAt)}
              </p>
            </Link>
          ))}
        </div>
      )}

      <div className="card-head" style={{ marginTop: 6 }}>
        <h3>Loại khu vực</h3>
      </div>
      <div className="area-grid">
        {types.map((t) => (
          <Link key={t.id} href={`/guides/samples?loai=${t.id}`} className="area-card" style={{ color: "inherit", textDecoration: "none" }}>
            <h4>{t.name}</h4>
            <p className="cnt">{t.count ? `${t.count} tiêu chí` : "Chưa có số tiêu chí"} · xem ảnh mẫu</p>
          </Link>
        ))}
      </div>
    </>
  );
}
