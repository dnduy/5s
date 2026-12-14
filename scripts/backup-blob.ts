import "./_env";
import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { list } from "@vercel/blob";

/**
 * Sao lưu ảnh minh chứng trên Vercel Blob về máy (P12, docs/deploy.md mục Sao lưu).
 * Cách dùng: pnpm backup:blob [thư-mục-đích]   (mặc định ./backup/blob)
 * Cần BLOB_READ_WRITE_TOKEN của môi trường muốn sao lưu. Chỉ đọc, không xóa gì trên Blob.
 * File đã có cùng kích thước thì bỏ qua, nên chạy lại hằng tuần chỉ tải ảnh mới.
 */
async function main() {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) {
    console.error(
      "Thiếu BLOB_READ_WRITE_TOKEN. Môi trường local lưu ảnh ở .data/media, chép thư mục đó là đủ.",
    );
    process.exit(1);
  }
  const dest = path.resolve(process.argv[2] ?? "backup/blob");
  let cursor: string | undefined;
  let downloaded = 0;
  let skipped = 0;
  do {
    const page = await list({ token, cursor, limit: 1000 });
    for (const b of page.blobs) {
      const file = path.join(dest, b.pathname);
      if (!file.startsWith(dest + path.sep)) continue; // chặn pathname lạ thoát khỏi thư mục đích
      const existing = await stat(file).catch(() => null);
      if (existing && existing.size === b.size) {
        skipped++;
        continue;
      }
      const res = await fetch(b.downloadUrl, { headers: { authorization: `Bearer ${token}` } });
      if (!res.ok) {
        console.error(`Lỗi tải ${b.pathname}: HTTP ${res.status}`);
        continue;
      }
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, Buffer.from(await res.arrayBuffer()));
      downloaded++;
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  console.log(JSON.stringify({ dest, downloaded, skipped }));
}

void main();
