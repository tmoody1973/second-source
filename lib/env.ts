// Server secrets that sign or authenticate (security review M1): at least 32 characters, or they are not used. Production fails
// closed: a short EVE_INTERNAL_TOKEN refuses every eve request, a short WEB_RESULT_SECRET turns web results off. Only test and
// development runs may use a short one. Values are never logged; instrumentation.ts names the short ones at startup.
export const SECRET_MIN = 32;
export const SECRETS = ["EVE_INTERNAL_TOKEN", "WEB_RESULT_SECRET"] as const;
type Env = Record<string, string | undefined>;

export function usableSecret(name: (typeof SECRETS)[number], env: Env = process.env): string | undefined {
  const v = env[name];
  if (!v) return undefined;
  const lax = env.NODE_ENV === "test" || env.NODE_ENV === "development";
  return v.length >= SECRET_MIN || lax ? v : undefined;
}

/** The secrets that are set but shorter than SECRET_MIN: names only. */
export const shortSecrets = (env: Env = process.env): string[] => SECRETS.filter((n) => (env[n] ?? "").length > 0 && (env[n] ?? "").length < SECRET_MIN);
