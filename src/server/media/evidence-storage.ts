import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { formatInTimeZone } from "date-fns-tz";
import sharp from "sharp";
import { get as blobGet, put } from "@vercel/blob";
import type { MediaKind } from "@/lib/labels";
import { APP_TZ } from "@/lib/dates";
import { ValidationError } from "@/lib/errors";
import type { DbOrTx } from "@/server/db";
import { media } from "@/server/db/schema";

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
export const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
const MAX_DIM = 1600;
const THUMB_DIM = 400;

export interface PathContext {
  cycleCode: string;
  areaCode: string;
  criterionCode: string;
  kind: MediaKind;
  at: Date;
  rand?: string;
}

function safeSegment(s: string): string {
  return s.replace(/[^A-Za-z0-9._-]/g, "-");
}

/** evidence/{cycleCode}/{areaCode}/{criterionCode}/{kind}_{yyyymmdd_HHmmss}_{rand}.jpg (docs/02 mục 4). */
export function buildEvidencePathname(c: PathContext): string {
  const stamp = formatInTimeZone(c.at, APP_TZ, "yyyyMMdd_HHmmss");
  const rand = c.rand ?? randomBytes(6).toString("hex");
  return `evidence/${safeSegment(c.cycleCode)}/${safeSegment(c.areaCode)}/${safeSegment(c.criterionCode)}/${c.kind}_${stamp}_${rand}.jpg`;
}

/** Đọc ngày chụp (DateTimeOriginal) từ khối EXIF thô, coi là giờ Việt Nam. */
export function parseExifTakenAt(exif: Buffer | undefined): Date | null {
  if (!exif) return null;
  const m = exif.toString("latin1").match(/(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m;
  const date = new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}+07:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export interface ProcessedImage {
  jpeg: Buffer;
  thumb: Buffer;
  width: number;
  height: number;
  sha256: string;
  takenAt: Date | null;
}

/** Chuẩn hóa ảnh: xoay theo EXIF, thu về ≤1600px, JPEG, bỏ toàn bộ metadata (gồm GPS), tạo thumbnail 400px. */
export async function processImage(input: Buffer): Promise<ProcessedImage> {
  if (input.byteLength > MAX_UPLOAD_BYTES) throw new ValidationError("Ảnh vượt quá 8MB.");
  let meta: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
  try {
    meta = await sharp(input).metadata();
  } catch {
    throw new ValidationError("Tệp không phải ảnh hợp lệ (nhận JPG, PNG, WEBP, HEIC).");
  }
  const takenAt = parseExifTakenAt(meta.exif);
  // sharp mặc định KHÔNG giữ metadata khi xuất → GPS bị loại bỏ.
  const { data: jpeg, info } = await sharp(input)
    .rotate()
    .resize({ width: MAX_DIM, height: MAX_DIM, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });
  const thumb = await sharp(jpeg)
    .resize({ width: THUMB_DIM, height: THUMB_DIM, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 75 })
    .toBuffer();
  const sha256 = createHash("sha256").update(jpeg).digest("hex");
  return { jpeg, thumb, width: info.width, height: info.height, sha256, takenAt };
}

// ---------- Lưu trữ: Vercel Blob khi có token, thư mục .data/media khi chạy local ----------

const LOCAL_PREFIX = "local:";
const blobAccess = (process.env.BLOB_ACCESS === "public" ? "public" : "private") as "public" | "private";

function localRoot(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.env.MEDIA_LOCAL_DIR ?? path.join(process.cwd(), ".data", "media"));
}

export function usingBlob(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

async function storeBytes(pathname: string, bytes: Buffer): Promise<string> {
  if (usingBlob()) {
    const res = await put(pathname, bytes, {
      access: blobAccess,
      contentType: "image/jpeg",
      addRandomSuffix: true,
    });
    return res.url;
  }
  if (process.env.VERCEL) throw new Error("Thiếu BLOB_READ_WRITE_TOKEN trên Vercel.");
  const full = path.join(localRoot(), pathname);
  if (!full.startsWith(localRoot())) throw new Error("Đường dẫn ảnh không hợp lệ.");
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, bytes);
  return `${LOCAL_PREFIX}${pathname}`;
}

/** Đọc nội dung ảnh để proxy qua /api/media/[id] (không bao giờ đưa URL gốc ra client). */
export async function readStoredBytes(url: string): Promise<Buffer | null> {
  if (url.startsWith(LOCAL_PREFIX)) {
    const full = path.join(localRoot(), url.slice(LOCAL_PREFIX.length));
    if (!full.startsWith(localRoot())) return null;
    try {
      return await readFile(full);
    } catch {
      return null;
    }
  }
  const res = await blobGet(url, { access: blobAccess });
  if (!res || !res.stream) return null;
  const chunks: Uint8Array[] = [];
  const reader = res.stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export interface SaveEvidenceInput {
  bytes: Buffer;
  kind: MediaKind;
  uploadedBy: string;
  codes: { cycleCode: string; areaCode: string; criterionCode: string };
  ids?: { areaId?: string | null; cycleId?: string | null; criterionId?: string | null };
  now?: Date;
}

/** Xử lý + lưu ảnh + ghi bảng media. Trả về id media. */
export async function saveEvidence(conn: DbOrTx, input: SaveEvidenceInput): Promise<{ id: string; pathname: string }> {
  const img = await processImage(input.bytes);
  const pathname = buildEvidencePathname({ ...input.codes, kind: input.kind, at: input.now ?? new Date() });
  const url = await storeBytes(pathname, img.jpeg);
  const thumbUrl = await storeBytes(pathname.replace(/\.jpg$/, "_thumb.jpg"), img.thumb);
  const [row] = await conn
    .insert(media)
    .values({
      blobPathname: pathname,
      blobUrl: url,
      thumbUrl,
      kind: input.kind,
      areaId: input.ids?.areaId ?? null,
      cycleId: input.ids?.cycleId ?? null,
      criterionId: input.ids?.criterionId ?? null,
      uploadedBy: input.uploadedBy,
      takenAt: img.takenAt,
      sizeBytes: img.jpeg.byteLength,
      width: img.width,
      height: img.height,
      sha256: img.sha256,
    })
    .returning({ id: media.id });
  if (!row) throw new Error("Không lưu được ảnh.");
  return { id: row.id, pathname };
}
