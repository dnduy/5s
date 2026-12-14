import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

// Next 16: "proxy" thay cho middleware. Chỉ kiểm tra có cookie phiên, KHÔNG truy vấn DB.
export function proxy(req: NextRequest) {
  const cookie = getSessionCookie(req, { cookiePrefix: "hueic5s" });
  if (!cookie) {
    const url = new URL("/login", req.url);
    const next = req.nextUrl.pathname + req.nextUrl.search;
    if (next !== "/") url.searchParams.set("next", next);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // Bỏ qua trang đăng nhập, API, tệp tĩnh, manifest, service worker.
  matcher: ["/((?!login|api|_next|favicon.ico|manifest.webmanifest|sw.js|icons|fonts|offline).*)"],
};
