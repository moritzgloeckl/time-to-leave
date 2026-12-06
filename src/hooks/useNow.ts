"use client";
import { useSyncExternalStore } from "react";

let now = 0;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;

function tick() {
  now = Date.now();
  listeners.forEach((l) => l());
  // Align ticks to the start of each second so countdowns change in sync with the clock.
  timer = setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (listeners.size === 1) {
    now = Date.now();
    timer = setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
  }
  return () => {
    listeners.delete(cb);
    if (!listeners.size) clearTimeout(timer);
  };
}

/** Current time in ms, re-rendering once per second. 0 during server rendering. */
export function useNow(): number {
  return useSyncExternalStore(subscribe, () => now || Date.now(), () => 0);
}
