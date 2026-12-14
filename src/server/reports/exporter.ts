// D9: mỗi loại báo cáo là một class riêng có cùng giao diện, để sau thay bằng template mẫu của nhà trường
// mà không đụng tới route hay dịch vụ dữ liệu.
export interface ReportFile {
  filename: string;
  contentType: string;
  body: Buffer;
}

export interface ReportExporter {
  render(): Promise<ReportFile>;
}

/** Tên file an toàn (không dấu, không ký tự lạ). */
export function safeName(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}
