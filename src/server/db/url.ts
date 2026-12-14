/** true khi chuỗi kết nối trỏ tới Neon (dùng driver WebSocket của Neon). */
export function isNeonUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    return new URL(url).hostname.endsWith(".neon.tech");
  } catch {
    return false;
  }
}
