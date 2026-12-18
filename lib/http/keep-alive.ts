// A read that runs past its caller's wait keeps going to fill the cache for the next caller (lib/records/cache.ts, lib/bill/load.ts).
// In a JSON route the platform may freeze the function once the response is sent, so the read is handed to Next's after(), which
// keeps the invocation alive (Vercel's waitUntil) until it settles, up to the route's maxDuration (quality review 3; Next.js
// docs, "after", read through Context7 for 16.5.1). It is best-effort: after() does not retry, and outside a request (unit tests,
// scripts, the eve agent's own server) there is no request to outlive, so the read is simply left running.
import { after } from "next/server";

export function keepAlive(work: Promise<unknown>): void {
  const settled = work.then(() => undefined, () => undefined); // its own caller logs a failure
  try {
    after(() => settled);
  } catch {
    // outside a request scope: nothing to keep alive
  }
}
