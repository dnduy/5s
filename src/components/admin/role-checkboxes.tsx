import { ROLE_CODES, roleLabels, type RoleCode } from "@/lib/labels";

export function RoleCheckboxes({ selected = [] }: { selected?: readonly RoleCode[] }) {
  return (
    <fieldset className="field full" style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="lbl-txt">Vai trò (có thể chọn nhiều)</legend>
      <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
        {ROLE_CODES.map((r) => (
          <label key={r} className="chip" style={{ cursor: "pointer" }}>
            <input type="checkbox" name="roles[]" value={r} defaultChecked={selected.includes(r)} /> {roleLabels[r]}
          </label>
        ))}
      </div>
      <span className="help">Không nên giao cùng lúc Quản trị hệ thống và Ban Điều phối cho một người.</span>
    </fieldset>
  );
}

export function UnitSelect({
  units,
  defaultValue,
  name = "unitId",
  id = "unitId",
  allowEmpty = true,
  emptyLabel = "Không thuộc đơn vị",
}: {
  units: { id: string; code: string; name: string }[];
  defaultValue?: string | null;
  name?: string;
  id?: string;
  allowEmpty?: boolean;
  emptyLabel?: string;
}) {
  return (
    <select id={id} name={name} className="input" defaultValue={defaultValue ?? ""}>
      {allowEmpty && <option value="">{emptyLabel}</option>}
      {units.map((u) => (
        <option key={u.id} value={u.id}>
          {u.code} · {u.name}
        </option>
      ))}
    </select>
  );
}
