import { SEVERITIES, severityLabels } from "@/lib/labels";

export interface CriterionDefaults {
  code?: string;
  content?: string;
  maxScore?: number;
  weight?: number;
  evidenceNote?: string | null;
  defaultSeverity?: string;
  comparesPrevious?: boolean;
  requiresCrossUnitConfirmation?: boolean;
}

/** Ô nhập của một tiêu chí, dùng chung cho thêm mới và sửa. */
export function CriterionFields({ d = {}, idPrefix = "c" }: { d?: CriterionDefaults; idPrefix?: string }) {
  const id = (s: string) => `${idPrefix}-${s}`;
  return (
    <div className="form-grid">
      <div className="field">
        <label htmlFor={id("code")}>Mã tiêu chí</label>
        <input id={id("code")} name="code" className="input mono" placeholder="VD: S11, S53" defaultValue={d.code} />
        <span className="help">Nhóm S lấy theo chữ số thứ 2 của mã (S24 thuộc S2 Sắp xếp).</span>
      </div>
      <div className="field">
        <label htmlFor={id("weight")}>Trọng số</label>
        <input id={id("weight")} name="weight" className="input" inputMode="decimal" defaultValue={d.weight ?? 1} />
      </div>
      <div className="field full">
        <label htmlFor={id("content")}>Nội dung (dấu hiệu quan sát được)</label>
        <textarea id={id("content")} name="content" className="textarea" defaultValue={d.content} />
      </div>
      <div className="field full">
        <label htmlFor={id("evidenceNote")}>Ghi chú, bằng chứng cần có</label>
        <textarea id={id("evidenceNote")} name="evidenceNote" className="textarea" defaultValue={d.evidenceNote ?? ""} />
      </div>
      <div className="field">
        <label htmlFor={id("maxScore")}>Điểm tối đa</label>
        <select id={id("maxScore")} name="maxScore" className="input" defaultValue={String(d.maxScore ?? 4)}>
          {[4, 3, 2, 1].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor={id("defaultSeverity")}>Mức độ mặc định khi chưa đạt</label>
        <select id={id("defaultSeverity")} name="defaultSeverity" className="input" defaultValue={d.defaultSeverity ?? "housekeeping"}>
          {SEVERITIES.map((s) => (
            <option key={s} value={s}>
              {severityLabels[s]}
            </option>
          ))}
        </select>
      </div>
      <label className="chk full">
        <input type="checkbox" name="comparesPrevious" defaultChecked={d.comparesPrevious} /> So với kỳ trước (kỳ đầu tiên tự để Không áp dụng)
      </label>
      <label className="chk full">
        <input type="checkbox" name="requiresCrossUnitConfirmation" defaultChecked={d.requiresCrossUnitConfirmation} /> Cần xác nhận liên đơn vị (VD: Y tế và P.QTĐT xác nhận không có tai nạn, sự cố)
      </label>
    </div>
  );
}
