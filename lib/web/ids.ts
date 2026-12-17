// A web result's id (Task 26, SSRF rule): the browser never sends a URL to fetch. It sends back an id the server issued for one
// search result, bound to the box it was found for. The id carries the URL and an HMAC of box + URL keyed from a server secret,
// so only a URL this server returned verifies.
// ponytail: stateless signed ids, no table; a web_results table if results ever need to outlive the key or be listed.
import { createHmac, timingSafeEqual } from "node:crypto";
import { httpUrl } from "./search";

const MAX_URL = 2048;
const mac = (secret: string, nodeId: string, url: string): string =>
  createHmac("sha256", `second-source:web-result:${secret}`).update(`${nodeId}\n${url}`).digest("base64url").slice(0, 32);

export const resultId = (secret: string, nodeId: string, url: string): string => `${Buffer.from(url, "utf8").toString("base64url")}.${mac(secret, nodeId, url)}`;

/** The URL behind an id this server issued for this box, or null for anything else. */
export function resultUrl(secret: string, nodeId: string, id: string): string | null {
  const dot = id.lastIndexOf(".");
  if (dot < 1) return null;
  const url = Buffer.from(id.slice(0, dot), "base64url").toString("utf8");
  if (url.length > MAX_URL || !httpUrl(url)) return null;
  const [given, expected] = [Buffer.from(id.slice(dot + 1)), Buffer.from(mac(secret, nodeId, url))];
  return given.length === expected.length && timingSafeEqual(given, expected) ? url : null;
}
