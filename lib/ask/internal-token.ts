// Route auth for the eve agent: the app's own server calls it with x-internal-token. Anything else is skipped (and, with no other
// authenticator in the walk, answered 401). With EVE_INTERNAL_TOKEN unset, empty or short (lib/env.ts) nothing matches: fail closed.
// Never logged.
import { timingSafeEqual } from "node:crypto";
import { usableSecret } from "@/lib/env";

const same = (a: string, b: string): boolean => {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
};

export const internalToken = () => (request: Request) => {
  const expected = usableSecret("EVE_INTERNAL_TOKEN");
  const given = request.headers.get("x-internal-token");
  if (!expected || !given || !same(given, expected)) return null;
  return { attributes: {}, authenticator: "internal-token", principalId: "second-source:app", principalType: "service" };
};
