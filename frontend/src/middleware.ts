import { NextRequest, NextResponse } from "next/server";

// Fast redirect for unauthenticated visitors. Real authorization is enforced by the API.
const PROTECTED = ["/dashboard", "/fields", "/irrigation", "/sensors", "/analytics", "/water-loss", "/weather",
  "/assistant", "/notifications", "/profile", "/settings"];

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (PROTECTED.some((p) => pathname === p || pathname.startsWith(p + "/")) && !req.cookies.get("sikg_session")) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!api|_next|favicon.ico).*)"] };
