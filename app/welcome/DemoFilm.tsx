"use client";
import Image from "next/image";
import { useState } from "react";

export const embedUrl = (id: string) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;

const FRAME = "relative aspect-video w-full border-2 border-bone bg-panel";

// Click-to-load: until the visitor presses play the page holds only a local still, so no third-party script, frame or cookie loads.
export function DemoFilm({ videoId }: { videoId: string | null }) {
  const [playing, setPlaying] = useState(false);
  if (videoId === null) {
    return (
      <div className={`${FRAME} flex items-center justify-center p-6 text-center`}>
        <p className="m-0 font-display text-xl uppercase tracking-wide text-mute">Demo film: link coming</p>
      </div>
    );
  }
  if (playing) {
    return (
      <div className={FRAME}>
        <iframe
          className="absolute inset-0 size-full"
          src={embedUrl(videoId)}
          title="Second Source demo film"
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
        />
      </div>
    );
  }
  return (
    <div className={FRAME}>
      <Image
        src="/welcome/receipt.webp"
        alt="Second Source's map of Continental Strategy, a lobbying firm, with a line's tooltip offering to open the government form."
        width={1600}
        height={900}
        unoptimized
        className="size-full object-cover opacity-60"
      />
      <button
        type="button"
        onClick={() => setPlaying(true)}
        className="absolute left-1/2 top-1/2 flex min-h-14 -translate-x-1/2 -translate-y-1/2 items-center gap-3 whitespace-nowrap border-2 border-bone bg-ground px-5 font-display text-sm md:px-6 md:text-base uppercase tracking-wide text-bone hover:bg-bone hover:text-panel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral"
      >
        <span aria-hidden="true" className="size-0 border-y-[9px] border-l-[14px] border-y-transparent border-l-current" />
        Play the demo film
      </button>
    </div>
  );
}
