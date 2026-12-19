// The presenter's way past the network cap (T30a; lib/limits/guest.ts presenterCookie). GET shows one password field; POST checks
// the key on the server and, when it is right, sets the cookie and goes to the workspace. The key is posted, never put in a URL,
// so it stays out of logs and history. A wrong key gets the same page again, with no hint of why.
import { presenterCookie } from "@/lib/limits/guest";

const page = (note: string): Response =>
  new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Presenter · Second Source</title>
<style>body{background:#0E0E0B;color:#E9E6DC;font:15px system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0}
form{display:flex;flex-direction:column;gap:12px;border:2px solid #E9E6DC;padding:32px;background:#171712;min-width:320px}
input,button{font:inherit;min-height:44px;border:2px solid #E9E6DC;border-radius:0;background:#171712;color:#E9E6DC;padding:0 12px}
button{background:#E9E6DC;color:#171712;font-weight:600;text-transform:uppercase;letter-spacing:.06em}p{margin:0;color:#A9A69A;font-size:13px}@media (width < 48rem),(max-height:500px) and (pointer:coarse){input{font-size:16px}}</style></head>
<body><form method="post"><label for="key">Presenter key</label><input id="key" name="key" type="password" autocomplete="off" required>
<button type="submit">Use this browser to present</button><p>${note}</p></form></body></html>`,
    { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );

export function GET(): Response {
  return page("Lifts the shared network limit for this browser only, for 7 days.");
}

export async function POST(req: Request): Promise<Response> {
  let given = "";
  try {
    const v = (await req.formData()).get("key");
    given = typeof v === "string" ? v.slice(0, 512) : "";
  } catch {
    // not a form: treated as a wrong key
  }
  const cookie = presenterCookie(given);
  if (cookie === null) return page("That key did not work.");
  return new Response(null, { status: 303, headers: { location: "/", "set-cookie": cookie, "cache-control": "no-store" } });
}
