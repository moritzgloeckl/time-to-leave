"use client";
import { useEffect } from "react";

export function ServiceWorker() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/service-worker.js").catch(() => {});
    }
    // Ask the browser not to clear saved start points and learned data when storage runs low.
    void navigator.storage?.persist?.().catch(() => false);
  }, []);
  return null;
}
