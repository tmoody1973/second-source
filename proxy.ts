// The eve agent's routes (/eve/*) are reachable only by this app's own server: any request without the internal token gets 403.
// Fails closed: with no EVE_INTERNAL_TOKEN set, every request is refused. The token is never logged or put in a response.
import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

export const config = { matcher: ["/eve/:path*"] };

function same(a: string, b: string): boolean {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}

export function proxy(req: NextRequest): NextResponse {
  const expected = process.env.EVE_INTERNAL_TOKEN;
  const given = req.headers.get("x-internal-token");
  if (!expected || !given || !same(given, expected)) return new NextResponse("Forbidden", { status: 403 });
  return NextResponse.next();
}
