import type { MetadataRoute } from "next";

const GROUND = "#0E0E0B"; // --ground in docs/design/DESIGN.md

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Second Source",
    short_name: "Second Source",
    description: "A map-first investigation tool for money in politics.",
    start_url: "/",
    display: "standalone",
    background_color: GROUND,
    theme_color: GROUND,
    icons: [
      { src: "/icon/192", sizes: "192x192", type: "image/png" },
      { src: "/icon/512", sizes: "512x512", type: "image/png" },
    ],
  };
}
