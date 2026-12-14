import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { sp, type SearchParams } from "@/lib/search-params";
import { db } from "@/server/db";
import { requireActor } from "@/server/authz/actor";
import { sampleLibrary } from "@/server/services/guides";

export const metadata = { title: "Thư viện ảnh mẫu" };

const GROUPS = ["S1", "S2", "S3", "S4", "S5"] as const;

export default async function SampleLibraryPage({ searchParams }: { searchParams: SearchParams }) {
  await requireActor();
  const p = await searchParams;
  const areaTypeId = sp(p, "loai") ?? "";
  const group = sp(p, "s") ?? "";
  const d = await sampleLibrary(db, { areaTypeId: /^[0-9a-f-]{36}$/i.test(areaTypeId) ? areaTypeId : null, group });
  return (
    <>
      <PageHeader
        title="Thư viện ảnh mẫu"
        sub="Ảnh đạt và chưa đạt của từng tiêu chí, gom theo loại khu vực, để đối chiếu khi tự đánh giá."
        actions={
          <Link href="/guides" className="btn btn-ghost btn-sm">
            Hướng dẫn 5S
          </Link>
        }
      />
      <form className="row" style={{ marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
        <label className="field">
          <span className="lbl">Loại khu vực</span>
          <select className="select" name="loai" defaultValue={areaTypeId}>
            <option value="">Tất cả</option>
            {d.types.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="lbl">Chữ S</span>
          <select className="select" name="s" defaultValue={group}>
            <option value="">Cả 5S</option>
            {GROUPS.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </label>
        <button className="btn" type="submit" style={{ alignSelf: "flex-end" }}>
          Lọc
        </button>
      </form>
      {d.items.length === 0 ? (
        <div className="card">
          <p className="muted">
            Chưa có ảnh mẫu cho lựa chọn này. Ban Điều phối thêm ảnh đạt và chưa đạt cho từng tiêu chí ở màn hình Bộ tiêu chí.
          </p>
        </div>
      ) : (
        <div className="sample-grid">
          {d.items.map((c) => (
            <div key={c.id} className="card" style={{ margin: 0 }}>
              <p className="small muted" style={{ margin: 0 }}>
                <span className="mono">{c.code}</span> · {c.areaTypeName}
              </p>
              <p style={{ margin: "4px 0 0", fontSize: 14 }}>{c.content}</p>
              <div className="sample-pair">
                {(
                  [
                    [c.passId, "Đạt", "var(--primary)"],
                    [c.failId, "Chưa đạt", "var(--red)"],
                  ] as const
                ).map(([mid, label, color]) => (
                  <figure key={label}>
                    {mid ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={`/api/media/${mid}?size=thumb`} alt={`Ảnh mẫu ${label.toLowerCase()} ${c.code}`} loading="lazy" />
                    ) : (
                      <div className="placeholder-box" style={{ aspectRatio: "4/3" }}>
                        Chưa có ảnh
                      </div>
                    )}
                    <figcaption style={{ color, fontWeight: 600 }}>{label}</figcaption>
                  </figure>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
