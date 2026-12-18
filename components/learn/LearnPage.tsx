"use client";
// Task 32c: /learn. It opens on the saved S. 1367 story (32a); a topic typed and a bill picked swap in that bill's story, built
// on the server from every lobbying form that names it. The walkthrough starts again at step 1 for each new story; the topic
// box is not remounted, so it neither forgets its topic nor searches again.
import { useState } from "react";
import type { LearnStory } from "@/lib/learn/types";
import { TopicPicker } from "./TopicPicker";
import { Walkthrough } from "./Walkthrough";

export function LearnPage({ initial, initialLabel }: { initial: LearnStory; initialLabel: string }) {
  const [shown, setShown] = useState({ story: initial, label: initialLabel, n: 0 });
  const [choosing, setChoosing] = useState(false); // a topic's bills are listed: the story's steps step aside (Task 30b, h)
  const picked = shown.n > 0;
  return (
    <Walkthrough
      story={shown.story}
      title={picked ? `How lobbying works, on ${shown.label}` : undefined}
      steps={!choosing}
      top={<TopicPicker showing={shown.label} onChoosing={setChoosing} onStory={(story, label) => setShown((s) => ({ story, label, n: s.n + 1 }))} />}
    />
  );
}
