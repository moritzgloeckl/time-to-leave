"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Bell, BellOff, Brain, Check, ChevronRight, CircleHelp, Copy, Download, Info, LocateFixed, Upload, Volume2 } from "lucide-react";
import { Button, Card, PageHeader, SectionTitle, Segmented, Toggle } from "@/components/ui";
import { LineBadge } from "@/components/LineBadge";
import { TripIcon } from "@/components/TripIcon";
import { encodeTrips, moveTrip, settingsStore, tripsStore, useHydrated, useStore, walkLogStore } from "@/lib/client/store";
import { quantile } from "@/lib/learning";
import { formatDuration } from "@/lib/timing";
import { getLearner, resetLearner } from "@/lib/client/learner";
import { restoreBackup, saveBackup } from "@/lib/client/backup";
import { currentPosition } from "@/hooks/useAutoPlace";
import {
  ensurePushSubscription,
  getPushConfig,
  isIOS,
  isStandalone,
  notificationsSupported,
  requestNotificationPermission,
  unlockAudio,
  type PushConfig,
} from "@/lib/client/push";
import { legKey } from "@/lib/timing";
import type { Leg } from "@/lib/types";

const BUFFER_OPTIONS = [
  { value: 30, label: "30 s" },
  { value: 60, label: "1 min" },
  { value: 90, label: "90 s" },
  { value: 120, label: "2 min" },
  { value: 180, label: "3 min" },
];

const HEADSUP_OPTIONS = [
  { value: 0, label: "Aus" },
  { value: 60, label: "1 min" },
  { value: 120, label: "2 min" },
  { value: 180, label: "3 min" },
  { value: 300, label: "5 min" },
];

export default function SettingsScreen() {
  const hydrated = useHydrated();
  if (!hydrated) return <div className="min-h-dvh" />;
  return <Settings />;
}

function Settings() {
  const settings = useStore(settingsStore);
  const trips = useStore(tripsStore);
  const walkLog = useStore(walkLogStore);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(() =>
    notificationsSupported() ? Notification.permission : "unsupported",
  );
  const [push, setPush] = useState<PushConfig | null>(null);
  const [copied, setCopied] = useState(false);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [locationMsg, setLocationMsg] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [, force] = useState(0);

  useEffect(() => {
    void getPushConfig().then(setPush);
  }, []);

  async function enableNotifications() {
    unlockAudio();
    const p = await requestNotificationPermission();
    setPermission(p);
    if (p === "granted") await ensurePushSubscription();
  }

  async function toggleAutoPlace(on: boolean) {
    setLocationMsg(null);
    if (!on) {
      settingsStore.set((s) => ({ ...s, autoPlace: false }));
      return;
    }
    try {
      await currentPosition();
      settingsStore.set((s) => ({ ...s, autoPlace: true }));
    } catch {
      setLocationMsg("Kein Zugriff auf den Standort. Erlaube ihn in den iPhone-Einstellungen unter Datenschutz → Ortungsdienste.");
    }
  }

  async function backup() {
    const result = await saveBackup();
    if (result !== "cancelled") setBackupMsg("Backup erstellt. Leg es am besten in iCloud Drive ab.");
  }

  async function restore(file: File | undefined) {
    if (!file) return;
    if (!window.confirm("Backup wiederherstellen? Deine aktuellen Startpunkte und gelernten Daten werden ersetzt.")) return;
    try {
      const n = await restoreBackup(file);
      setBackupMsg(`${n} Startpunkt${n === 1 ? "" : "e"} wiederhergestellt.`);
      setTimeout(() => window.location.reload(), 800);
    } catch (err) {
      setBackupMsg((err as Error).message);
    }
  }

  async function share() {
    const url = `${window.location.origin}/?import=${encodeTrips(trips)}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Meine Startpunkte in Time to Leave", url });
        return;
      }
    } catch {
      /* fall back to copying */
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const learner = getLearner();
  const waits = walkLog.waits.slice(-20).map((w) => w.waitSec);
  const onTarget = waits.filter((w) => w >= 20 && w <= 150).length;
  const legs = dedupeLegs(trips.flatMap((t) => t.legs));
  const ios = isIOS();
  const standalone = isStandalone();

  return (
    <div className="mx-auto min-h-dvh w-full max-w-md px-4 pb-16">
      <PageHeader title="Einstellungen" />

      <section className="mb-7">
        <SectionTitle>Ankunft am Bahnsteig</SectionTitle>
        <Card className="p-4">
          <Segmented
            label="Puffer am Bahnsteig"
            value={settings.bufferSeconds}
            options={BUFFER_OPTIONS}
            onChange={(v) => settingsStore.set({ ...settings, bufferSeconds: v })}
          />
          <p className="mt-3 text-[13px] text-muted">
            Wie lange vor der Abfahrt du am Bahnsteig stehen willst. Dazu kommt eine kleine Reserve für Fahrzeuge, die
            früher abfahren – gelernt aus deinen eigenen Fahrten.
          </p>
        </Card>
      </section>

      <section className="mb-7">
        <SectionTitle>Erinnerungen</SectionTitle>
        <Card className="divide-y divide-line">
          <div className="p-4">
            <div className="mb-3 text-[15px] font-medium">Vorwarnung vor dem Losgehen</div>
            <Segmented
              label="Vorwarnung"
              value={settings.headsUpSeconds}
              options={HEADSUP_OPTIONS}
              onChange={(v) => settingsStore.set({ ...settings, headsUpSeconds: v })}
            />
          </div>
          <div className="flex items-center gap-3 p-4">
            <Volume2 className="size-5 text-muted" />
            <div className="flex-1 text-[15px] font-medium">Ton in der App</div>
            <Toggle label="Ton" checked={settings.sound} onChange={(v) => settingsStore.set({ ...settings, sound: v })} />
          </div>
          <div className="p-4">
            <div className="flex items-center gap-3">
              {permission === "granted" ? <Bell className="size-5 text-go" /> : <BellOff className="size-5 text-muted" />}
              <div className="flex-1">
                <div className="text-[15px] font-medium">Mitteilungen</div>
                <div className="text-[13px] text-muted">
                  {permission === "unsupported"
                    ? ios && !standalone
                      ? "Füge die App zuerst zum Home-Bildschirm hinzu (Teilen → Zum Home-Bildschirm)."
                      : "In diesem Browser nicht unterstützt."
                    : permission === "denied"
                      ? "Blockiert – erlaube sie in den Browser- oder Systemeinstellungen."
                      : permission === "granted"
                        ? push?.enabled
                          ? "An – auch bei gesperrtem Handy."
                          : "An, solange die App offen ist (Push ist auf diesem Server nicht eingerichtet)."
                        : "Lass dich benachrichtigen, wenn es Zeit ist loszugehen."}
                </div>
              </div>
              {permission === "default" && (
                <Button variant="primary" className="h-9 px-3" onClick={enableNotifications}>
                  Aktivieren
                </Button>
              )}
            </div>
          </div>
        </Card>
      </section>

      <section className="mb-7">
        <SectionTitle>Deine Startpunkte</SectionTitle>
        {trips.length === 0 ? (
          <Card className="p-4 text-[14px] text-muted">Noch keine Startpunkte.</Card>
        ) : (
          <Card className="divide-y divide-line">
            {trips.map((t, i) => (
              <div key={t.id} className="flex items-center gap-2 p-3">
                <Link href={`/trip?id=${t.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                  <TripIcon icon={t.icon} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{t.name}</div>
                    <div className="truncate text-[13px] text-muted">{[...new Set(t.legs.map((l) => l.lineName))].join(", ")}</div>
                  </div>
                  <ChevronRight className="size-5 text-faint" />
                </Link>
                <div className="flex gap-1">
                  <button
                    type="button"
                    aria-label={`${t.name} nach oben`}
                    disabled={i === 0}
                    onClick={() => moveTrip(t.id, -1)}
                    className="flex size-10 items-center justify-center rounded-xl text-muted hover:bg-surface-2 active:bg-surface-2 disabled:opacity-20"
                  >
                    <ArrowUp className="size-5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`${t.name} nach unten`}
                    disabled={i === trips.length - 1}
                    onClick={() => moveTrip(t.id, 1)}
                    className="flex size-10 items-center justify-center rounded-xl text-muted hover:bg-surface-2 active:bg-surface-2 disabled:opacity-20"
                  >
                    <ArrowDown className="size-5" />
                  </button>
                </div>
              </div>
            ))}
          </Card>
        )}
        {trips.length > 1 && (
          <Card className="mt-3 p-4">
            <div className="flex items-center gap-3">
              <LocateFixed className="size-5 text-muted" />
              <div className="flex-1 text-[15px] font-medium">Automatisch nach Standort</div>
              <Toggle label="Startpunkt nach Standort wählen" checked={settings.autoPlace} onChange={(v) => void toggleAutoPlace(v)} />
            </div>
            <p className="mt-2 text-[13px] text-muted">
              Beim Öffnen nimmt die App den Startpunkt, in dessen Nähe du bist (bis 1,5 km). Dein Standort bleibt auf dem Handy.
            </p>
            {locationMsg && <p className="mt-2 text-[13px] text-hurry">{locationMsg}</p>}
          </Card>
        )}
        {trips.length > 0 && (
          <Button className="mt-3 w-full" onClick={share}>
            {copied ? <Check className="size-4 text-go" /> : <Copy className="size-4" />}
            {copied ? "Link kopiert" : "Startpunkte teilen oder übertragen"}
          </Button>
        )}
      </section>

      <section className="mb-7">
        <SectionTitle>Deine echten Wartezeiten</SectionTitle>
        <Card className="p-4">
          {waits.length === 0 ? (
            <p className="text-[13px] text-muted">
              Tippe beim Losgehen auf <b className="text-text">Ich gehe jetzt los</b> und bei der Ankunft auf{" "}
              <b className="text-text">Ich bin am Bahnsteig</b>. Die App misst deinen echten Weg und deine Wartezeit und schlägt bessere Gehzeiten vor.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div>
                  <div className="tabular text-[22px] font-bold">{formatDuration(quantile(waits, 0.5))}</div>
                  <div className="text-[12px] text-muted">typische Wartezeit</div>
                </div>
                <div>
                  <div className="tabular text-[22px] font-bold text-go">
                    {onTarget}/{waits.length}
                  </div>
                  <div className="text-[12px] text-muted">20 s – 2½ min</div>
                </div>
                <div>
                  <div className="tabular text-[22px] font-bold">{walkLog.walks.length}</div>
                  <div className="text-[12px] text-muted">Wege gemessen</div>
                </div>
              </div>
              <div className="mt-4 flex h-16 items-end gap-1" aria-label="Letzte Wartezeiten">
                {waits.map((w, i) => (
                  <div
                    key={i}
                    title={formatDuration(w)}
                    className={`flex-1 rounded-t ${w < 20 ? "bg-hurry" : w <= 150 ? "bg-go" : "bg-soon"}`}
                    style={{ height: `${Math.max(6, Math.min(100, (w / 300) * 100))}%` }}
                  />
                ))}
              </div>
              <p className="mt-2 text-[12px] text-faint">Letzte {waits.length} Fahrten, älteste links.</p>
            </>
          )}
        </Card>
      </section>

      {legs.length > 0 && (
        <section className="mb-7">
          <SectionTitle>Was die App gelernt hat</SectionTitle>
          <Card className="divide-y divide-line">
            {legs.map((leg) => {
              const stats = learner.stats(legKey(leg));
              const rt = learner.risk(leg, true, leg.walkMinutes * 60 + settings.bufferSeconds);
              const tt = learner.risk(leg, false, leg.walkMinutes * 60 + settings.bufferSeconds);
              return (
                <div key={legKey(leg)} className="flex items-start gap-3 p-3">
                  <LineBadge name={leg.lineName} size="sm" className="mt-0.5" />
                  <div className="min-w-0 flex-1 text-[13px]">
                    <div className="truncate text-[14px] font-medium">
                      {leg.stationName} → {leg.towards}
                    </div>
                    <div className="text-muted">
                      {stats.departures > 0
                        ? `${stats.departures} Abfahrten beobachtet${stats.confirmed ? ` (${stats.confirmed} von dir bestätigt)` : ""}. `
                        : "Noch nichts beobachtet. "}
                      {stats.p10 !== null && stats.p90 !== null && (
                        <>
                          Die Echtzeit-Prognose liegt meist zwischen{" "}
                          <b className="text-text">{fmtSigned(stats.p10)}</b> und <b className="text-text">{fmtSigned(stats.p90)}</b>.{" "}
                        </>
                      )}
                      Reserve: {rt.seconds} s Echtzeit ({sourceLabel(rt.source)}) · {tt.seconds} s Fahrplan ({sourceLabel(tt.source)}).
                    </div>
                  </div>
                </div>
              );
            })}
            <div className="flex items-start gap-3 p-3 text-[13px] text-muted">
              <Brain className="mt-0.5 size-4 shrink-0" />
              <div className="flex-1">
                Solange die App offen ist, verfolgt sie, wie sich Prognosen vor der Abfahrt ändern. Wenn du am Bahnsteig auf{" "}
                <i>Sie fährt jetzt ab</i> tippst, lernt sie, wann das Fahrzeug wirklich fuhr – so werden frühe Abfahrten erkannt.
                Du kommst so früh an, dass du neun von zehn erwischst.
              </div>
            </div>
            <div className="p-3">
              <Button
                variant="ghost"
                className="h-9 w-full"
                onClick={() => {
                  if (window.confirm("Alles Gelernte über deine Linien vergessen?")) {
                    resetLearner();
                    force((n) => n + 1);
                  }
                }}
              >
                Gelerntes zurücksetzen
              </Button>
            </div>
          </Card>
        </section>
      )}

      <section className="mb-7">
        <SectionTitle>Backup</SectionTitle>
        <Card className="p-4">
          <p className="mb-3 text-[13px] text-muted">
            Startpunkte, Einstellungen und alles Gelernte liegen nur auf diesem Gerät. Sichere sie als Datei – z. B. für ein
            neues iPhone oder falls iOS den Speicher leert.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button className="h-10" onClick={backup}>
              <Download className="size-4" /> Sichern
            </Button>
            <Button className="h-10" onClick={() => fileInput.current?.click()}>
              <Upload className="size-4" /> Wiederherstellen
            </Button>
          </div>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              void restore(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          {backupMsg && <p className="mt-3 text-[13px] text-text" role="status">{backupMsg}</p>}
        </Card>
      </section>

      <Link
        href="/hilfe"
        className="mb-7 flex items-center gap-3 rounded-3xl border border-line bg-surface p-4 text-[15px] font-medium shadow-card"
      >
        <CircleHelp className="size-5 text-accent" />
        <span className="flex-1">So funktioniert&apos;s</span>
        <ChevronRight className="size-5 text-faint" />
      </Link>

      <section>
        <SectionTitle>Über die App</SectionTitle>
        <Card className="flex gap-3 p-4 text-[13px] text-muted">
          <Info className="mt-0.5 size-4 shrink-0" />
          <div>
            Echtzeit- und Netzdaten der{" "}
            <a className="underline" href="https://www.wienerlinien.at/open-data" target="_blank" rel="noreferrer">
              Wiener Linien
            </a>{" "}
            unter{" "}
            <a className="underline" href="https://creativecommons.org/licenses/by/4.0/deed.de" target="_blank" rel="noreferrer">
              CC BY 4.0
            </a>
            , für die App aufbereitet. Time to Leave ist kein Angebot der Wiener Linien. Deine Startpunkte und gelernten
            Daten bleiben auf diesem Gerät.
            <p className="mt-2 text-faint">
              Version {process.env.APP_VERSION} ·{" "}
              <a className="underline" href="/third-party-notices.txt" target="_blank" rel="noreferrer">
                Open-Source-Lizenzen
              </a>
            </p>
          </div>
        </Card>
      </section>
    </div>
  );
}

function fmtSigned(sec: number) {
  const s = Math.round(sec);
  if (Math.abs(s) < 5) return "pünktlich";
  return s < 0 ? `${-s} s früher` : `${s} s später`;
}

function sourceLabel(source: string) {
  return source === "learned" ? "gelernt" : source === "default" ? "Standard" : source;
}

function dedupeLegs(legs: Leg[]): Leg[] {
  const map = new Map<string, Leg>();
  for (const l of legs) if (!map.has(legKey(l))) map.set(legKey(l), l);
  return [...map.values()];
}
