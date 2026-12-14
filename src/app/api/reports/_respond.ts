import { NextResponse } from "next/server";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { ReportFile } from "@/server/reports/exporter";

export function fileResponse(f: ReportFile, inline = false) {
  return new NextResponse(new Uint8Array(f.body), {
    headers: {
      "Content-Type": f.contentType,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${f.filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export function errorResponse(e: unknown, what: string) {
  if (e instanceof ForbiddenError) return NextResponse.json({ error: "Không có quyền" }, { status: 403 });
  if (e instanceof NotFoundError) return NextResponse.json({ error: "Không tìm thấy" }, { status: 404 });
  if (e instanceof ValidationError) return NextResponse.json({ error: e.message }, { status: 400 });
  logger.error(`${what} failed`, { err: e instanceof Error ? e.message : String(e) });
  return NextResponse.json({ error: "Không tạo được báo cáo" }, { status: 500 });
}
