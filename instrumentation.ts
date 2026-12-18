// At server start, name any signing secret that is too short to be used (lib/env.ts), so a production deploy that quietly turned
// eve or web results off says why in its logs. Names only, never values.
import { shortSecrets, SECRET_MIN } from "@/lib/env";

export function register(): void {
  const short = shortSecrets();
  if (short.length > 0) console.error(`config: ${short.join(", ")} shorter than ${SECRET_MIN} characters; not used outside test and development`);
}
