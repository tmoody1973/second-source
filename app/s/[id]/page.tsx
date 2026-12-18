// A shared link (shares wave): the saved copy of an investigation, read from the database and replayed in the browser.
// Opening it makes no model call and no source call (rule 7); links to filings still open lda.gov.
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Workspace } from "@/components/workspace/Workspace";
import { savedOn } from "@/lib/share/saved-on";
import { getDb } from "@/lib/db/client";
import { readShare } from "@/lib/share/store";


/** The preview a pasted link shows: the question, and the bill's title from its Congress.gov record when the answer has one. */
export async function generateMetadata({ params }: PageProps<"/s/[id]">): Promise<Metadata> {
  const { id } = await params;
  await connection(); // read at request time: a link can be deleted, and the database driver opens a socket
  const saved = await readShare(getDb(), id);
  if (!saved) return { title: "Link not found | Second Source", robots: { index: false } };
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const { question, bill } = saved.snapshot;
  const description = `${bill ? `${bill.label}: ${bill.title}. ` : ""}Saved ${savedOn(saved.savedAt)}: the map and the filings behind it.`;
  // Task 30b (8): the picture is this link's own saved map and question (./preview.png/route.tsx), not a generic card.
  const image = { url: `/s/${id}/preview.png`, width: 1200, height: 630, alt: `The saved map for "${question}", Second Source` };
  return {
    metadataBase: new URL(`${proto}://${host}`),
    title: `${question} | Second Source`,
    description,
    robots: { index: false },
    openGraph: { type: "article", siteName: "Second Source", title: question, description, url: `/s/${id}`, images: [image] },
    twitter: { card: "summary_large_image", title: question, description, images: [image] },
  };
}

async function Saved({ params }: { params: PageProps<"/s/[id]">["params"] }) {
  const { id } = await params;
  await connection();
  const saved = await readShare(getDb(), id);
  if (!saved) notFound();
  return <Workspace saved={{ question: saved.snapshot.question, savedAt: saved.savedAt, segments: saved.snapshot.segments }} />;
}

export default function SharePage({ params }: PageProps<"/s/[id]">) {
  return (
    <Suspense fallback={<p className="m-0 p-6 text-sm text-bone">Opening the saved investigation…</p>}>
      <Saved params={params} />
    </Suspense>
  );
}
