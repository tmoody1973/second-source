import { Workspace } from "@/components/workspace/Workspace";
import { webCaps } from "@/lib/web/search";
import { usableSecret } from "@/lib/env";

export default function Home() {
  // Only whether each key is set reaches the browser, never the key (Task 26).
  return <Workspace web={webCaps({ monidKey: process.env.MONID_API_KEY, exaKey: process.env.EXA_API_KEY, resultSecret: usableSecret("WEB_RESULT_SECRET") })} />;
}
