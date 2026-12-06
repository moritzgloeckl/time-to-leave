"use client";
import { sanitizeTrips } from "./store";
import { getLearner } from "./learner";

/** Everything worth keeping: start points, settings, learned forecasts, walk and wait measurements. */
const KEYS = ["ttl.places.v1", "ttl.settings.v1", "ttl.learn.v1", "ttl.walklog.v1"] as const;

export interface Backup {
  app: "time-to-leave";
  version: 1;
  createdAt: string;
  data: Partial<Record<(typeof KEYS)[number], unknown>>;
}

export function createBackup(): Backup {
  const data: Backup["data"] = {};
  for (const key of KEYS) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) data[key] = JSON.parse(raw);
    } catch {
      /* skip unreadable entries */
    }
  }
  return { app: "time-to-leave", version: 1, createdAt: new Date().toISOString(), data };
}

/** Save the backup as a file. On iPhone this opens the share sheet ("In Dateien sichern"). */
export async function saveBackup(): Promise<"shared" | "downloaded" | "cancelled"> {
  const backup = createBackup();
  const date = backup.createdAt.slice(0, 10);
  const name = `time-to-leave-backup-${date}.json`;
  const blob = new Blob([JSON.stringify(backup)], { type: "application/json" });
  const file = new File([blob], name, { type: "application/json" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "Time to Leave – Backup" });
      return "shared";
    } catch (err) {
      if ((err as Error).name === "AbortError") return "cancelled";
    }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "downloaded";
}

/** Restore a backup file. Returns the number of start points, or throws with a German message. */
export async function restoreBackup(file: File): Promise<number> {
  let backup: Backup;
  try {
    backup = JSON.parse(await file.text());
  } catch {
    throw new Error("Die Datei ist kein gültiges Backup.");
  }
  if (backup?.app !== "time-to-leave" || !backup.data || typeof backup.data !== "object") {
    throw new Error("Die Datei ist kein Time-to-Leave-Backup.");
  }
  const places = sanitizeTrips(backup.data["ttl.places.v1"]);
  if (!places?.length) throw new Error("Im Backup sind keine Startpunkte.");
  for (const key of KEYS) {
    const value = backup.data[key];
    if (value === undefined) continue;
    localStorage.setItem(key, JSON.stringify(key === "ttl.places.v1" ? places : value));
  }
  // The learner keeps its samples in memory and saves them when the page closes – replace them there too.
  const samples = backup.data["ttl.learn.v1"];
  if (Array.isArray(samples)) getLearner().samples = samples;
  return places.length;
}
