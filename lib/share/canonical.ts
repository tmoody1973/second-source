// A shared link's preview picture has one address (security review M4): a query string, which would skip the CDN cache and make
// the server draw the picture again, is sent to the plain address before any database read.
export function withoutQuery(req: Request): Response | null {
  const url = new URL(req.url);
  if (url.search === "") return null;
  url.search = "";
  return Response.redirect(url.toString(), 308);
}
