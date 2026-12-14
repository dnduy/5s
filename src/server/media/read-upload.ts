import { ValidationError } from "@/lib/errors";
import { ACCEPTED_TYPES, MAX_UPLOAD_BYTES } from "./evidence-storage";

/** Đọc ảnh từ FormData. required=false: không chọn ảnh thì trả null. */
export async function readImageField(fd: FormData, name = "file", required = true): Promise<Buffer | null> {
  const f = fd.get(name);
  if (!(f instanceof File) || f.size === 0) {
    if (required) throw new ValidationError("Chọn ảnh để tải lên.");
    return null;
  }
  if (f.size > MAX_UPLOAD_BYTES) throw new ValidationError("Ảnh vượt quá 8MB.");
  if (f.type && !ACCEPTED_TYPES.includes(f.type)) throw new ValidationError("Chỉ nhận ảnh JPG, PNG, WEBP, HEIC.");
  return Buffer.from(await f.arrayBuffer());
}
