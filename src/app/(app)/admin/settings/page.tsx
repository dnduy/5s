import { PageHeader } from "@/components/shell/page-header";
import { ActionForm } from "@/components/ui/action-form";
import { fmtVN } from "@/lib/dates";
import { db } from "@/server/db";
import { requirePagePerm } from "@/server/authz/guard";
import { updateSettingAction } from "@/server/actions/admin";
import { listSettings } from "@/server/services/settings-admin";
import { SETTING_DEFAULTS, SETTING_LABELS } from "@/server/settings/defaults";
import { OFFICIAL_SCORE_SOURCE_LABELS, SETTING_INPUT } from "@/server/settings/schemas";

export const metadata = { title: "Tham số hệ thống" };

function display(v: unknown): string {
  if (v === null || v === undefined) return "";
  return typeof v === "object" ? JSON.stringify(v) : String(v);
}

export default async function SettingsPage() {
  const actor = await requirePagePerm("settings.manage");
  const rows = await listSettings(db, actor);
  return (
    <>
      <PageHeader
        title="Tham số hệ thống"
        sub="Ngưỡng và thời hạn dùng trong tính điểm, khắc phục, cảnh báo. Mỗi lần đổi đều ghi nhật ký giá trị trước và sau."
      />
      {rows.some((r) => r.key === "red_tag_review_days" && r.value === null) && (
        <div className="alert-banner" role="note">
          <b>Hạn xem xét thẻ đỏ chưa được chốt.</b> Hệ thống chưa sinh cảnh báo thẻ đỏ tồn đọng cho đến khi có giá trị.
        </div>
      )}
      <div className="stack">
        {rows.map((r) => {
          const kind = SETTING_INPUT[r.key];
          return (
            <div className="card" key={r.key}>
              <div className="card-head">
                <h3>{SETTING_LABELS[r.key]}</h3>
                <span className="small muted mono">{r.key}</span>
              </div>
              <ActionForm action={updateSettingAction.bind(null, r.key)} submitLabel="Lưu" submitClass="btn btn-sm btn-primary">
                <div className="field">
                  <label htmlFor={`v-${r.key}`} className="small">
                    Giá trị hiện tại {r.isDefault ? "(mặc định)" : r.updatedAt ? `(sửa ${fmtVN(r.updatedAt, "dd/MM/yyyy HH:mm")})` : ""}
                  </label>
                  {kind === "select" ? (
                    <select id={`v-${r.key}`} name="value" className="input" defaultValue={display(r.value)}>
                      {Object.entries(OFFICIAL_SCORE_SOURCE_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id={`v-${r.key}`}
                      name="value"
                      className="input mono"
                      type={kind === "time" ? "time" : kind === "json" ? "text" : "text"}
                      inputMode={kind === "number" || kind === "nullable-number" ? "decimal" : undefined}
                      defaultValue={display(r.value)}
                      placeholder={kind === "nullable-number" ? "Để trống nếu chưa chốt" : undefined}
                    />
                  )}
                  <span className="help">Mặc định: {display(SETTING_DEFAULTS[r.key]) || "để trống"}</span>
                </div>
              </ActionForm>
            </div>
          );
        })}
      </div>
    </>
  );
}
