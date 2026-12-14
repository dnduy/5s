import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { fmtVN } from "@/lib/dates";
import { criteriaSetStatusLabels } from "@/lib/labels";
import { db } from "@/server/db";
import { requirePagePerm } from "@/server/authz/guard";
import { createCriteriaSetAction } from "@/server/actions/criteria";
import { listCriteriaSets } from "@/server/services/criteria";

export const metadata = { title: "Bộ tiêu chí" };

export default async function CriteriaPage() {
  const actor = await requirePagePerm("criteria.manage");
  const types = await listCriteriaSets(db, actor);
  const total = types.reduce((s, t) => s + (t.sets[0]?.criteriaCount ?? 0), 0);
  return (
    <>
      <PageHeader
        title="Bộ tiêu chí 5S"
        sub={`9 loại khu vực, mỗi loại có các phiên bản riêng. Phiên bản mới nhất hiện có ${total} tiêu chí. Bộ được khóa khi mở chu kỳ dùng nó.`}
        actions={
          <Link className="btn" href="/criteria/import">
            Import từ Excel
          </Link>
        }
      />
      <div className="grid2b" style={{ alignItems: "start" }}>
        <div>
          {types.map((t) => (
            <div className="card" key={t.id} style={{ marginBottom: 12 }}>
              <div className="card-head">
                <h3>{t.name}</h3>
                <span className="hint">
                  Kỳ vọng {t.expectedCriteriaCount ?? "?"} tiêu chí{t.riskLevel === "high" ? " · rủi ro cao" : ""}
                </span>
              </div>
              {t.sets.length === 0 ? (
                <p className="muted small">Chưa có phiên bản nào. Tạo mới hoặc import từ Excel.</p>
              ) : (
                <div className="tbl-wrap">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Phiên bản</th>
                        <th>Trạng thái</th>
                        <th className="num">Tiêu chí</th>
                        <th>Ngày tạo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {t.sets.map((s) => (
                        <tr key={s.id}>
                          <td>
                            <Link href={`/criteria/${s.id}`}>{s.versionLabel}</Link>
                            {s.isDemo && (
                              <span className="pill pill-violet" style={{ marginLeft: 6 }}>
                                Dữ liệu mẫu
                              </span>
                            )}
                          </td>
                          <td>
                            <span className={`pill ${s.status === "locked" ? "pill-gray" : "pill-soon"}`}>
                              {criteriaSetStatusLabels[s.status]}
                            </span>
                          </td>
                          <td className="num">
                            {s.criteriaCount}
                            {t.expectedCriteriaCount && s.criteriaCount !== t.expectedCriteriaCount ? (
                              <span className="muted"> / {t.expectedCriteriaCount}</span>
                            ) : null}
                          </td>
                          <td>{fmtVN(s.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="card">
          <div className="card-head">
            <h3>Tạo phiên bản trống</h3>
          </div>
          <p className="hint" style={{ marginBottom: 10 }}>
            Thường nên nhân bản phiên bản cũ để giữ tiêu chí và ảnh mẫu. Tạo trống khi bắt đầu một loại khu vực mới.
          </p>
          <ActionForm action={createCriteriaSetAction} submitLabel="Tạo phiên bản">
            <div className="field">
              <label htmlFor="areaTypeId">Loại khu vực</label>
              <select id="areaTypeId" name="areaTypeId" className="input" defaultValue="">
                <option value="">Chọn loại khu vực</option>
                {types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="versionLabel">Nhãn phiên bản</label>
              <input id="versionLabel" name="versionLabel" className="input" placeholder="VD: HK1-2026-2027" />
            </div>
          </ActionForm>
        </div>
      </div>
    </>
  );
}
