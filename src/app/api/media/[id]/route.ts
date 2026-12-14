import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getActor } from "@/server/authz/actor";
import { canViewMedia } from "@/server/authz/media-access";
import { db } from "@/server/db";
import { media } from "@/server/db/schema";
import { readStoredBytes } from "@/server/media/evidence-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Proxy ảnh minh chứng: kiểm tra quyền rồi mới stream nội dung (không redirect sang blob_url). */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Không tìm thấy" }, { status: 404 });
  const row = await db.query.media.findFirst({ where: eq(media.id, id) });
  if (!row || !(await canViewMedia(actor, row))) {
    return NextResponse.json({ error: "Không tìm thấy" }, { status: 404 });
  }
  const thumb = new URL(req.url).searchParams.get("size") === "thumb";
  const bytes = await readStoredBytes(thumb && row.thumbUrl ? row.thumbUrl : row.blobUrl);
  if (!bytes) return NextResponse.json({ error: "Không đọc được ảnh" }, { status: 404 });
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
