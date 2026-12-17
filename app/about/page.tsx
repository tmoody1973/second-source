import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "About · Second Source",
  description: "What Second Source is, where its records come from, and the Latent Trace toolkit it builds on.",
};

const LINK = "text-bone underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral";
const HEADING = "m-0 font-display text-lg uppercase tracking-wide text-bone";

// The about screen CLAUDE.md "Credit and licence" asks for: the credit and licence terms of the Latent Trace toolkit (NOTICE).
export default function About() {
  return (
    <div className="flex min-h-dvh flex-col bg-ground text-bone">
      <header className="flex min-h-16 shrink-0 items-center gap-5 border-b border-rule bg-panel px-6 py-3">
        <Link href="/" className="font-display text-[22px] leading-none uppercase text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral">Second Source</Link>
        <Link href="/" className={`ml-auto text-[13px] ${LINK}`}>Back to search</Link>
      </header>
      <main className="flex max-w-[68ch] flex-col gap-8 px-6 py-10 lg:px-12">
        <h1 className="m-0 font-display text-3xl uppercase leading-tight">About Second Source</h1>
        <section aria-labelledby="about-what" className="flex flex-col gap-3">
          <h2 id="about-what" className={HEADING}>What it is</h2>
          <p className="m-0 text-[15px] leading-relaxed">
            Second Source is a map-first tool for following money in politics. One question goes in; a map and a side panel come out.
            Every solid line on the map opens the filed record behind it, and anything inferred stays dashed until its checks pass.
          </p>
          <p className="m-0 text-[15px] leading-relaxed">
            The records come from lda.gov (lobbying reports), Congress.gov (bills), the FEC (campaign money) and the congress-legislators
            dataset (members of Congress). The screens state records and dates only.
          </p>
        </section>
        <section aria-labelledby="about-credit" className="flex flex-col gap-3 border-2 border-bone p-5">
          <h2 id="about-credit" className={HEADING}>Credit</h2>
          <p className="m-0 text-[15px] leading-relaxed">
            The investigation method and the lobbying screens come from the{" "}
            <a href="https://github.com/latentrace/toolkit" className={LINK}>Latent Trace toolkit</a>. Its code is licensed under the{" "}
            <a href="https://www.apache.org/licenses/LICENSE-2.0" className={LINK}>Apache License, Version 2.0</a>, and its documentation
            under <a href="https://creativecommons.org/licenses/by/4.0/" className={LINK}>CC BY 4.0</a>. Files ported from the toolkit keep
            its licence notice and say what was changed. Second Source does not use the Latent Trace mark.
          </p>
        </section>
      </main>
    </div>
  );
}
