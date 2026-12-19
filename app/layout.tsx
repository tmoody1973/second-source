import type { Metadata, Viewport } from "next";
import { Archivo_Black, Space_Grotesk, Space_Mono } from "next/font/google";
import "./globals.css";

const archivo = Archivo_Black({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-archivo",
  display: "swap",
});

const grotesk = Space_Grotesk({
  weight: ["400", "500", "600"],
  subsets: ["latin"],
  variable: "--font-grotesk",
  display: "swap",
});

const spaceMono = Space_Mono({
  weight: ["400", "700"],
  subsets: ["latin"],
  variable: "--font-space-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Second Source",
  description: "A map-first investigation tool for money in politics.",
  // Ruling: "black" (opaque bar, content starts below it) rather than "black-translucent" (content slides under the bar and
  // needs env(safe-area-inset-top) padding, which the phone top bar does not have until Tasks 2 and 3).
  appleWebApp: { capable: true, title: "Second Source", statusBarStyle: "black" },
};

// viewportFit "cover" lets the page reach the screen edges (safe areas are padded in CSS). No maximumScale or userScalable:
// pinch zoom stays on for accessibility.
export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: "#0E0E0B", // --ground in docs/design/DESIGN.md
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${archivo.variable} ${grotesk.variable} ${spaceMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
