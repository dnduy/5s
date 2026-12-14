import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { fmtVN } from "@/lib/dates";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { getActor } from "@/server/authz/actor";
import { db } from "@/server/db";
import { media } from "@/server/db/schema";
import { logger } from "@/lib/logger";
import { readStoredBytes } from "@/server/media/evidence-storage";
import { renderRedTagLabel } from "@/server/pdf/red-tag-label";
import { loadRedTag } from "@/server/services/red-tags";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Nhãn thẻ đỏ khổ A6 để in và dán lên vật dụng (P07). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  const { id } = await ctx.params;
  try {
    const t = await loadRedTag(db, actor, id);
    const m = await db.query.media.findFirst({ where: eq(media.id, t.mediaId), columns: { blobUrl: true, thumbUrl: true } });
    const photo = m ? await readStoredBytes(m.thumbUrl ?? m.blobUrl) : null;
    const pdf = await renderRedTagLabel({
      code: t.code,
      itemName: t.itemName,
      reason: t.reason,
      unitName: t.unitName,
      areaName: t.areaName,
      areaCode: t.areaCode,
      taggedOn: fmtVN(t.taggedOn),
      taggerName: t.taggerName,
      reviewDue: t.reviewDue ? fmtVN(t.reviewDue) : null,
      photo,
    });
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${t.code}.pdf"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    if (e instanceof NotFoundError || e instanceof ValidationError || e instanceof ForbiddenError)
      return NextResponse.json({ error: "Không tìm thấy" }, { status: 404 });
    logger.error("red-tag label failed", { id, err: e instanceof Error ? e.message : String(e) });
    return NextResponse.json({ error: "Không tạo được nhãn" }, { status: 500 });
  }
}
