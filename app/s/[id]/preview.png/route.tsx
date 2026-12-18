// A shared link's preview picture (Task 30b, item 8), for Open Graph and the X card: the investigation's question, its bill,
// the day it was saved and the saved map itself, drawn from the saved events (lib/share/preview.ts). Real records only: no
// sample data, and a map with nothing on it says no boxes were drawn. Fonts: Archivo Black and Space Mono, SIL OFL 1.1
// (assets/fonts, with their licences).
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { connection } from "next/server";
import { getDb } from "@/lib/db/client";
import { BOX_H } from "@/lib/map/layout";
import { FRAME_TOP, HEADING_LEADING, previewCounts, previewHeading, previewMap } from "@/lib/share/preview";
import { savedOn } from "@/lib/share/saved-on";
import { withoutQuery } from "@/lib/share/canonical";
import { readShare } from "@/lib/share/store";

const SIZE = { width: 1200, height: 630 };
const C = { ground: "#0E0E0B", panel: "#171712", bone: "#E9E6DC", mute: "#A9A69A", rule: "#4A483F" };
const font = (f: string) => readFile(join(process.cwd(), "assets/fonts", f));
const FONTS = Promise.all([font("ArchivoBlack-Regular.ttf"), font("SpaceMono-Regular.ttf"), font("SpaceMono-Bold.ttf")]);
/** The map's frame in the picture. */
const FRAME = { x: 48, y: FRAME_TOP, w: 1104, h: 334 };

const cut = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`);

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await connection(); // read at request time: a link can be deleted
  const plain = withoutQuery(req); // one address, one cached picture (security review M4)
  if (plain) return plain;
  const saved = await readShare(getDb(), id);
  if (!saved) return new Response("Link not found", { status: 404 });
  const [archivo, mono, monoBold] = await FONTS;
  const { question, bill, segments } = saved.snapshot;
  const m = previewMap(segments);
  // Wide enough to read the names; a tall map shows its top rows, as the screen opens on them.
  const scale = m.boxes.length === 0 ? 1 : Math.max(0.55, Math.min(0.85, FRAME.w / m.width));
  const q = cut(question, 140);
  const heading = previewHeading(q, bill != null);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: C.ground, color: C.bone, padding: "36px 48px 0", fontFamily: "Space Mono" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 18 }}>
          <span style={{ fontFamily: "Archivo Black", fontSize: 26, textTransform: "uppercase" }}>Second Source</span>
          <span style={{ color: C.mute, textTransform: "uppercase", letterSpacing: 1 }}>Saved {savedOn(saved.savedAt)}</span>
        </div>
        <div style={{ display: "block", marginTop: 22, fontFamily: "Archivo Black", fontSize: heading.size, lineHeight: HEADING_LEADING, textTransform: "uppercase", lineClamp: heading.lines, overflow: "hidden", maxHeight: heading.size * HEADING_LEADING * heading.lines }}>{q}</div>
        {bill ? <div style={{ display: "flex", marginTop: 12, fontSize: 18, color: C.mute }}>{cut(`${bill.label}: ${bill.title}`, 100)}</div> : null}
        <div style={{ position: "absolute", left: FRAME.x, top: FRAME.y, width: FRAME.w, height: FRAME.h, display: "flex", overflow: "hidden", borderTop: `2px solid ${C.bone}` }}>
          {/* An empty map says so once, in the count line under the frame (quality review 16). */}
          {m.boxes.length === 0 ? null : (
            <div style={{ position: "relative", display: "flex", width: m.width * scale, height: m.height * scale, marginTop: 20 }}>
              <svg width={m.width * scale} height={m.height * scale} viewBox={`0 0 ${m.width} ${m.height}`} style={{ position: "absolute", left: 0, top: 0 }}>
                {m.lines.map((l, i) => (
                  <path key={i} d={l.d} fill="none" stroke={C.bone} strokeWidth={2 / scale} strokeDasharray={l.solid ? undefined : `${6 / scale} ${6 / scale}`} />
                ))}
              </svg>
              {m.boxes.map((b) => (
                <div
                  key={b.id}
                  style={{ position: "absolute", left: b.x * scale, top: b.y * scale, width: b.w * scale, height: BOX_H * scale, display: "flex", background: C.panel, border: `2px solid ${C.bone}`, padding: `${8 * scale}px ${10 * scale}px`, overflow: "hidden" }}
                >
                  <span style={{ fontFamily: "Space Mono", fontWeight: 700, fontSize: Math.round(15 * scale), lineHeight: 1.2, lineClamp: 3 }}>{b.label}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div style={{ position: "absolute", left: 48, right: 48, bottom: 0, height: 60, display: "flex", alignItems: "center", fontSize: 17, color: C.bone, background: C.ground, borderTop: `1px solid ${C.rule}` }}>
          {previewCounts(m)}
        </div>
      </div>
    ),
    {
      ...SIZE,
      fonts: [
        { name: "Archivo Black", data: archivo, weight: 400, style: "normal" },
        { name: "Space Mono", data: mono, weight: 400, style: "normal" },
        { name: "Space Mono", data: monoBold, weight: 700, style: "normal" },
      ],
      // A deleted link must stop showing its map: kept a short while, never for a year.
      headers: { "cache-control": "public, max-age=300" },
    },
  );
}
