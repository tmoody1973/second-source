// Two guards in front of the app's routes.
// 1. The eve agent's routes (/eve/*) are reachable only by this app's own server: any request without the internal token gets
//    403. Fails closed: with no usable EVE_INTERNAL_TOKEN set, every request is refused. The token is never logged or put in a
//    response.
// 2. Every route that writes (/api/* and /presenter) refuses a request from another site (security review I2,
//    lib/http/same-origin.ts): one place, so a route added later is covered too.
import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { crossSiteRefusal } from "@/lib/http/same-origin";
import { usableSecret } from "@/lib/env";

export const config = { matcher: ["/eve/:path*", "/api/:path*", "/presenter"] };

function same(a: string, b: string): boolean {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}

export function proxy(req: NextRequest): NextResponse | Response {
  const path = req.nextUrl.pathname;
  if (path === "/eve" || path.startsWith("/eve/")) {
    const expected = usableSecret("EVE_INTERNAL_TOKEN");
    const given = req.headers.get("x-internal-token");
    if (!expected || !given || !same(given, expected)) return new NextResponse("Forbidden", { status: 403 });
    return NextResponse.next();
  }
  return crossSiteRefusal(req, { form: path === "/presenter" }) ?? NextResponse.next();
}
