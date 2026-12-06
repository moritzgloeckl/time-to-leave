"use client";
import { useSyncExternalStore } from "react";
import { PredictionLearner, type Sample } from "../learning";

// Bumps whenever learned data changes, so plans that depend on it recompute.
let version = 0;
const listeners = new Set<() => void>();
function bump() {
  version++;
  listeners.forEach((l) => l());
}
export function useLearnerVersion(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => version,
    () => 0,
  );
}

const KEY = "ttl.learn.v1";
let instance: PredictionLearner | null = null;
let saveTimer: ReturnType<typeof setTimeout> | undefined;

export function getLearner(): PredictionLearner {
  if (instance) return instance;
  let samples: Sample[] = [];
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (Array.isArray(raw)) samples = raw;
  } catch {
    /* ignore */
  }
  instance = new PredictionLearner(samples);
  instance.prune(Date.now());
  return instance;
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(getLearner().samples));
  } catch {
    /* ignore */
  }
}

/** Save learned data. `immediate` for user-confirmed samples that must survive closing the app. */
export function persistLearner(immediate = false) {
  bump();
  clearTimeout(saveTimer);
  if (immediate) save();
  else saveTimer = setTimeout(save, 1000);
}

if (typeof window !== "undefined") {
  // Flush pending writes when the app is hidden or closed.
  window.addEventListener("pagehide", () => {
    if (instance) save();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && instance) save();
  });
}

export function resetLearner() {
  getLearner().samples = [];
  bump();
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
