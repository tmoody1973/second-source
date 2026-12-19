"use client";
import { useCallback, useSyncExternalStore } from "react";

/**
 * A CSS media query, live. The server and the first (hydrating) render say false, so the desktop markup is what the server sends
 * and what hydrates; a phone switches to its own layout on the render right after. No browser support: false.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (on: () => void) => {
      const m = typeof window.matchMedia === "function" ? window.matchMedia(query) : null;
      m?.addEventListener("change", on);
      return () => m?.removeEventListener("change", on);
    },
    [query],
  );
  const get = () => (typeof window.matchMedia === "function" ? window.matchMedia(query).matches : false);
  return useSyncExternalStore(subscribe, get, () => false);
}
