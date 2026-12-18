import type { Metadata } from "next";
import { LearnPage } from "@/components/learn/LearnPage";
import { noFakesStory } from "@/lib/learn/story";

export const metadata: Metadata = {
  title: "How lobbying works · Second Source",
  description: "Five short screens on one real bill, S. 1367, from its government lobbying forms.",
};

// Built on the server from saved records (lib/learn/no-fakes.json); the browser gets only the story's facts. A topic typed
// here or on the home screen (/learn?topic=…) finds real bills, and a picked bill's story replaces this one (Task 32c).
export default function Learn() {
  const story = noFakesStory();
  return <LearnPage initial={story} initialLabel={story.bill?.label ?? "S. 1367"} />;
}
