// Each browser test starts at "/" as a fresh page would: the workspace keeps its investigation in the address (shares wave),
// and a later test must not reopen an earlier one's.
import { afterEach } from "vitest";

afterEach(() => {
  if (typeof window !== "undefined") window.history.replaceState(null, "", "/");
});
