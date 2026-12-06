import webpush, { type PushSubscription } from "web-push";

let configured: boolean | null = null;

export function pushConfigured(): boolean {
  if (configured !== null) return configured;
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) {
    configured = false;
    return false;
  }
  try {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT || "https://github.com/moritzgloeckl/time-to-leave",
      publicKey,
      privateKey,
    );
    configured = true;
  } catch (err) {
    console.error("Invalid VAPID configuration", err);
    configured = false;
  }
  return configured;
}

/** Hosts of the browsers' push services (Chrome & co., Firefox, Safari, Edge). */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /\.notify\.windows\.com$/];

/** Only send to real push services, so the server can't be used to post to arbitrary URLs. */
export function isPushEndpoint(endpoint: unknown): boolean {
  if (typeof endpoint !== "string") return false;
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && !url.port && PUSH_HOSTS.some((re) => re.test(url.hostname));
  } catch {
    return false;
  }
}

export function vapidPublicKey(): string | null {
  return pushConfigured() ? process.env.VAPID_PUBLIC_KEY! : null;
}

export interface PushMessage {
  title: string;
  body: string;
  tag: string;
  url?: string;
  urgent?: boolean;
}

export type PushResult = "sent" | "gone" | "failed";

export async function sendPush(subscription: PushSubscription, message: PushMessage): Promise<PushResult> {
  if (!pushConfigured()) return "failed";
  try {
    await webpush.sendNotification(subscription, JSON.stringify(message), {
      TTL: 120,
      urgency: "high",
      topic: message.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || undefined,
    });
    return "sent";
  } catch (err: unknown) {
    const status = (err as { statusCode?: number })?.statusCode;
    if (status === 404 || status === 410) return "gone";
    console.error("Push failed", status, err);
    return "failed";
  }
}
