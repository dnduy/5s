import { TRAINING_AUDIENCES, trainingAudienceLabels } from "@/lib/labels";

export interface CourseDefaults {
  code?: string;
  name?: string;
  description?: string;
  audience?: string;
  deadlineDays?: number;
  passScore?: number;
  isRequiredForScoring?: boolean;
  isActive?: boolean;
  needsReview?: boolean;
  sortOrder?: number;
}

/** Trường nhập khóa đào tạo (Ban Điều phối). */
export function CourseFields({ d = {}, editing = false }: { d?: CourseDefaults; editing?: boolean }) {
  return (
    <>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="name">Tên khóa</label>
          <input id="name" name="name" className="input" defaultValue={d.name} required />
        </div>
        <div className="field">
          <label htmlFor="code">Mã khóa</label>
          <input id="code" name="code" className="input" defaultValue={d.code} required placeholder="VD: 5S-CO-BAN" />
        </div>
      </div>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="audience">Đối tượng</label>
          <select id="audience" name="audience" className="input" defaultValue={d.audience ?? "all_staff"}>
            {TRAINING_AUDIENCES.map((a) => (
              <option key={a} value={a}>
                {trainingAudienceLabels[a]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="deadlineDays">Hạn hoàn thành (ngày kể từ khi giao)</label>
          <input id="deadlineDays" name="deadlineDays" type="number" min={1} max={365} className="input" defaultValue={d.deadlineDays ?? 30} />
        </div>
        <div className="field">
          <label htmlFor="passScore">Điểm đạt bài kiểm tra (%)</label>
          <input id="passScore" name="passScore" type="number" min={1} max={100} className="input" defaultValue={d.passScore ?? 80} />
        </div>
        <div className="field">
          <label htmlFor="sortOrder">Thứ tự hiển thị</label>
          <input id="sortOrder" name="sortOrder" type="number" min={0} max={999} className="input" defaultValue={d.sortOrder ?? 100} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="description">Mô tả</label>
        <textarea id="description" name="description" className="textarea" rows={4} defaultValue={d.description ?? ""} />
      </div>
      <label className="chk">
        <input type="checkbox" name="isRequiredForScoring" defaultChecked={d.isRequiredForScoring ?? false} /> Bắt buộc hoàn thành mới được giao chấm
        (BR-24)
      </label>
      <label className="chk">
        <input type="checkbox" name="reviewed" defaultChecked={d.needsReview === undefined ? true : !d.needsReview} /> Nội dung đã biên soạn xong và
        được Ban Điều phối duyệt
      </label>
      {editing ? (
        <label className="chk">
          <input type="checkbox" name="isActive" defaultChecked={d.isActive ?? true} /> Đang sử dụng (bỏ chọn để ngừng khóa)
        </label>
      ) : (
        <input type="hidden" name="isActive" value="on" />
      )}
    </>
  );
}
