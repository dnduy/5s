import { guideCategoryLabels } from "@/lib/labels";
import { GUIDE_CATEGORIES } from "@/server/services/guides";

export interface GuideDefaults {
  title?: string;
  category?: string;
  summary?: string | null;
  body?: string;
  url?: string | null;
  sortOrder?: number;
  mediaId?: string | null;
}

/** Trường nhập tài liệu hướng dẫn (Ban Điều phối). */
export function GuideFields({ d = {} }: { d?: GuideDefaults }) {
  return (
    <>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="title">Tiêu đề</label>
          <input id="title" name="title" className="input" defaultValue={d.title} required />
        </div>
        <div className="field">
          <label htmlFor="category">Loại</label>
          <select id="category" name="category" className="input" defaultValue={d.category ?? "guide"}>
            {GUIDE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {guideCategoryLabels[c]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="summary">Tóm tắt (hiện ở danh sách)</label>
        <input id="summary" name="summary" className="input" maxLength={500} defaultValue={d.summary ?? ""} />
      </div>
      <div className="field">
        <label htmlFor="body">Nội dung</label>
        <textarea id="body" name="body" className="textarea" rows={14} defaultValue={d.body ?? ""} />
        <p className="small muted">Viết đề mục bằng #, ##; gạch đầu dòng bằng dấu -; chữ đậm bằng **chữ**; liên kết [chữ](https://...).</p>
      </div>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="url">Đường dẫn video hoặc tệp (https://)</label>
          <input id="url" name="url" type="url" className="input" defaultValue={d.url ?? ""} placeholder="https://" />
        </div>
        <div className="field">
          <label htmlFor="sortOrder">Thứ tự hiển thị</label>
          <input id="sortOrder" name="sortOrder" type="number" min={0} max={999} className="input" defaultValue={d.sortOrder ?? 100} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="image">{d.mediaId ? "Thay ảnh minh họa" : "Ảnh minh họa (bắt buộc với loại Ảnh mẫu)"}</label>
        <input id="image" name="image" type="file" accept="image/jpeg,image/png,image/webp,image/heic" className="input" />
      </div>
    </>
  );
}
