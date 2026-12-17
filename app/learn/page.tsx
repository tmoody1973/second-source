import type { Metadata } from "next";
import { Walkthrough } from "@/components/learn/Walkthrough";
import { noFakesStory } from "@/lib/learn/story";

export const metadata: Metadata = {
  title: "How lobbying works · Second Source",
  description: "Five short screens on one real bill, S. 1367, from its government lobbying forms.",
};

// Built on the server from saved records (lib/learn/no-fakes.json); the browser gets only the story's facts.
export default function Learn() {
  return <Walkthrough story={noFakesStory()} />;
}
