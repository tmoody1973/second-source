import { ImageResponse } from "next/og";
import { Mark } from "@/lib/brand/mark";

const SIZES = [192, 512] as const;

// Two PNGs for the browser tab and the install manifest (app/manifest.ts points at /icon/192 and /icon/512).
export async function generateImageMetadata() {
  return SIZES.map((s) => ({ id: String(s), size: { width: s, height: s }, contentType: "image/png" }));
}

export default async function Icon({ id }: { id: Promise<string | number> }) {
  const s = Number(await id);
  return new ImageResponse(<Mark size={s} />, { width: s, height: s });
}
