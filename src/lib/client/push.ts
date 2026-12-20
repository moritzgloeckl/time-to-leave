"use client";

export interface PushConfig {
  enabled: boolean;
  publicKey: string | null;
  scheduler: "qstash" | "memory";
}

let configPromise: Promise<PushConfig> | null = null;

export function getPushConfig(): Promise<PushConfig> {
  configPromise ??= fetch("/api/push", { cache: "no-store" })
    .then((r) => r.json() as Promise<PushConfig>)
    .catch(() => {
      configPromise = null;
      return { enabled: false, publicKey: null, scheduler: "memory" as const };
    });
  return configPromise;
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function isIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function notificationsSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window && "serviceWorker" in navigator;
}

export function pushSupported(): boolean {
  return notificationsSupported() && "PushManager" in window;
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!notificationsSupported()) return "denied";
  if (Notification.permission !== "default") return Notification.permission;
  return Notification.requestPermission();
}

/** Returns a push subscription, or null if push isn't available here. */
export async function ensurePushSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const config = await getPushConfig();
  if (!config.enabled || !config.publicKey) return null;
  if ((await requestNotificationPermission()) !== "granted") return null;
  const reg = await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();
  if (existing) return existing;
  try {
    return await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(config.publicKey),
    });
  } catch (err) {
    console.warn("Push subscription failed", err);
    return null;
  }
}

export interface ServerReminderRequest {
  id: string;
  subscription: PushSubscriptionJSON;
  stopId: number;
  lineId: number;
  lineName: string;
  towards: string;
  planned: string;
  walkSeconds: number;
  bufferSeconds: number;
  headsUpSeconds: number;
  riskRealtimeSeconds: number;
  riskScheduledSeconds: number;
  /** The user has already left: skip "leave" notifications and only watch for an earlier departure. */
  left?: boolean;
}

export async function createServerReminder(req: ServerReminderRequest): Promise<boolean> {
  try {
    const res = await fetch("/api/reminders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function cancelServerReminder(id: string) {
  void fetch(`/api/reminders?id=${encodeURIComponent(id)}`, { method: "DELETE", keepalive: true }).catch(() => {});
}

// ---------- In-app alerts (work while the app is open) ----------

export async function showLocalNotification(title: string, body: string, tag: string) {
  if (!notificationsSupported() || Notification.permission !== "granted") return;
  try {
    const reg = await navigator.serviceWorker.ready;
    await reg.showNotification(title, {
      body,
      tag,
      icon: "/icon-192.png",
      data: { url: "/" },
    });
  } catch {
    /* ignore */
  }
}

let audioCtx: AudioContext | null = null;

/** Must be called from a user gesture once so iOS allows sound later. */
export function unlockAudio() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx ??= new Ctx();
    if (audioCtx.state === "suspended") void audioCtx.resume();
  } catch {
    /* ignore */
  }
}

export function playChime(urgent: boolean) {
  try {
    unlockAudio();
    const ctx = audioCtx;
    if (!ctx) return;
    const notes = urgent ? [880, 1175, 1568] : [660, 880];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const t = ctx.currentTime + i * 0.18;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.55);
    });
  } catch {
    /* ignore */
  }
}
