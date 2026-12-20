"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CircleHelp, LocateFixed, MapPin, Pencil, Plus, Settings2, TriangleAlert, Smartphone, X } from "lucide-react";
import { AppLogo } from "@/components/AppLogo";
import { LineBadge } from "@/components/LineBadge";
import { HeroCard } from "@/components/HeroCard";
import { DepartureRow } from "@/components/DepartureRow";
import { LineCard } from "@/components/LineCard";
import { TripIcon } from "@/components/TripIcon";
import { LiveStatus } from "@/components/LiveStatus";
import { AlertOverlay } from "@/components/AlertOverlay";
import { Button, SectionTitle } from "@/components/ui";
import { cn } from "@/lib/utils";
import { useLiveData } from "@/hooks/useLiveData";
import { useNow } from "@/hooks/useNow";
import { useReminder } from "@/hooks/useReminder";
import { useWakeLock } from "@/hooks/useWakeLock";
import { useWalk } from "@/hooks/useWalk";
import { currentPosition, useAutoPlace } from "@/hooks/useAutoPlace";
import { WalkCard, WalkResultCard, WalkSuggestionCard } from "@/components/WalkCard";
import {
  decodeTrips,
  reminderStore,
  walkSessionStore,
  selectedTripStore,
  focusedLineStore,
  settingsStore,
  tripsStore,
  uiStore,
  useHydrated,
  useStore,
  type ActiveReminder,
} from "@/lib/client/store";
import { getLearner, useLearnerVersion } from "@/lib/client/learner";
import { isIOS, isStandalone } from "@/lib/client/push";
import { applyBundle, bundleSuggestions, buildOption, findOption, formatClock, groupLineNames, legKey, lineGroups, tripOptions, type DepartureOption } from "@/lib/timing";
import type { Trip } from "@/lib/types";

function useImportFromLink() {
  const [pending, setPending] = useState<Trip[] | null>(null);
  useEffect(() => {
    const url = new URL(window.location.href);
    const encoded = url.searchParams.get("import") ?? new URLSearchParams(url.hash.slice(1)).get("import");
    if (!encoded) return;
    const trips = decodeTrips(encoded);
    window.history.replaceState(null, "", "/");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading the URL once on mount
    if (trips?.length) setPending(trips);
  }, []);
  return {
    pending,
    accept() {
      if (pending) tripsStore.set((prev) => [...prev, ...pending]);
      setPending(null);
    },
    dismiss: () => setPending(null),
  };
}

export default function HomeScreen() {
  const hydrated = useHydrated();
  const trips = useStore(tripsStore);
  const settings = useStore(settingsStore);
  const selectedId = useStore(selectedTripStore);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [hideInstallHint, setHideInstallHint] = useState(false);
  const importer = useImportFromLink();

  const allLegs = useMemo(() => trips.flatMap((t) => t.legs), [trips]);
  const reminderActive = useStore(reminderStore) !== null;
  const walking = useStore(walkSessionStore) !== null;
  const live = useLiveData(allLegs, reminderActive || walking);
  const rawNow = useNow();
  const now = rawNow ? rawNow + live.clockOffsetMs : 0;

  const learnerVersion = useLearnerVersion();
  const riskFn = useMemo(
    () => getLearner().riskFn(settings.bufferSeconds),
    // The learner is mutable; its version bumps whenever new samples arrive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings.bufferSeconds, learnerVersion, hydrated],
  );

  const resolve = useCallback(
    (r: ActiveReminder) => {
      const trip = trips.find((t) => t.id === r.tripId);
      const legIndex = trip?.legs.findIndex((l) => l.stopId === r.stopId && l.lineId === r.lineId) ?? -1;
      const line = live.byKey.get(legKey(r));
      if (!trip || legIndex < 0 || !line || !now) return { option: undefined, live: Boolean(line) };
      const dep = line.departures.find((d) => d.planned === r.planned);
      const leg = trip.legs[legIndex];
      return {
        option: dep ? buildOption(leg, legIndex, dep, now, settings.bufferSeconds, riskFn(leg, dep)) : undefined,
        live: true,
      };
    },
    [trips, live.byKey, now, settings.bufferSeconds, riskFn],
  );

  const reminderCtl = useReminder({ resolve, now, settings });
  const walk = useWalk({ trips, byKey: live.byKey, now });
  useWakeLock(reminderCtl.reminder !== null || walk.session !== null);

  const place = trips.find((t) => t.id === selectedId) ?? trips[0];
  const ui = useStore(uiStore);
  const autoPlace = useAutoPlace({
    places: trips,
    enabled: hydrated && settings.autoPlace,
    paused: reminderActive || walking,
    selectedId: place?.id,
    onPick: (id) => selectedTripStore.set(id),
  });
  const [askingLocation, setAskingLocation] = useState(false);
  const bundleSuggestion = useMemo(() => {
    if (!place) return undefined;
    return bundleSuggestions(place.legs)
      .map((s) => ({ ...s, id: `${place.id}|${s.stationName}|${s.label}|${groupLineNames(s.legs).sort().join(",")}` }))
      .find((s) => !ui.bundlesDismissed.includes(s.id));
  }, [place, ui.bundlesDismissed]);
  async function enableAutoPlace() {
    setAskingLocation(true);
    try {
      await currentPosition();
      settingsStore.set((s) => ({ ...s, autoPlace: true }));
    } catch {
      /* declined – the setting stays off and can be turned on in Settings */
    }
    setAskingLocation(false);
    uiStore.set((u) => ({ ...u, autoPlaceAsked: true }));
  }
  const groups = useMemo(() => (place ? lineGroups(place.legs) : []), [place]);
  const optionsByGroup = useMemo(() => {
    const map = new Map<string, DepartureOption[]>();
    if (!now) return map;
    for (const g of groups) map.set(g.key, tripOptions(g.legs, live.byKey, now, settings.bufferSeconds, riskFn));
    return map;
  }, [groups, live.byKey, now, settings.bufferSeconds, riskFn]);

  // The tapped line; while a reminder runs for a line of this start point, that line is shown.
  const focusedLine = useStore(focusedLineStore);
  const reminderGroup =
    reminderCtl.reminder && place && reminderCtl.reminder.tripId === place.id
      ? groups.find((g) => g.legs.some((l) => l.stopId === reminderCtl.reminder!.stopId && l.lineId === reminderCtl.reminder!.lineId))
      : undefined;
  const focusedGroup =
    (place && groups.find((g) => `${place.id}|${g.key}` === focusedLine)) || reminderGroup;
  const focusLine = useCallback(
    (key: string | null) => {
      setFocusedKey(null);
      focusedLineStore.set(key && place ? `${place.id}|${key}` : null);
      if (key) uiStore.set((u) => ({ ...u, lineTaps: u.lineTaps + 1 }));
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [place],
  );

  const heroOptions = focusedGroup ? (optionsByGroup.get(focusedGroup.key) ?? []) : [];
  const heroOption = (focusedKey && findOption(heroOptions, focusedKey)) || heroOptions[0];
  const heroHasData = focusedGroup ? focusedGroup.legs.some((l) => live.byKey.has(legKey(l))) : false;
  const multiStation = focusedGroup ? new Set(focusedGroup.legs.map((l) => l.stationName)).size > 1 : false;

  const relevantDisruptions = useMemo(() => {
    if (!place) return [];
    const names = new Set(place.legs.map((l) => l.lineName));
    const stops = new Set(place.legs.map((l) => l.stopId));
    return live.disruptions.filter((d) => d.lines.some((l) => names.has(l)) || d.stopIds.some((s) => stops.has(s)));
  }, [place, live.disruptions]);

  const showInstallHint =
    hydrated && !hideInstallHint && reminderCtl.reminder && !reminderCtl.reminder.server && isIOS() && !isStandalone();

  if (!hydrated) {
    return <div className="min-h-dvh" />;
  }

  return (
    <div className="mx-auto min-h-dvh w-full max-w-md px-4 pb-10">
      <header className="safe-top flex items-center gap-2 pb-3">
        <div className="flex flex-1 items-center gap-2">
          <AppLogo className="size-8 rounded-[10px]" iconClassName="size-[24px]" />
          <span className="text-[17px] font-bold tracking-tight">Time to Leave</span>
        </div>
        {trips.length > 0 && (
          <LiveStatus now={rawNow} updatedAt={live.updatedAt} error={live.error} loading={live.loading} onRefresh={live.refresh} />
        )}
        <Link
          href="/hilfe"
          aria-label="So funktioniert's"
          className="inline-flex size-10 items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-text"
        >
          <CircleHelp className="size-5" />
        </Link>
        <Link
          href="/settings"
          aria-label="Einstellungen"
          className="inline-flex size-10 items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-text"
        >
          <Settings2 className="size-5" />
        </Link>
      </header>

      {importer.pending && (
        <div className="mb-4 flex items-center gap-3 rounded-3xl border border-line bg-surface p-4 shadow-card">
          <div className="flex-1 text-[14px]">
            <b>{importer.pending.length}</b> {importer.pending.length === 1 ? "Startpunkt" : "Startpunkte"} aus diesem Link importieren?
          </div>
          <Button variant="ghost" className="h-9 px-3" onClick={importer.dismiss}>
            Nein
          </Button>
          <Button variant="primary" className="h-9 px-3" onClick={importer.accept}>
            Importieren
          </Button>
        </div>
      )}

      {trips.length === 0 ? (
        <EmptyState />
      ) : (
        <main className="space-y-5">
          <div>
            <PlaceChips
              places={trips}
              selectedId={place?.id}
              onSelect={(id) => {
                selectedTripStore.set(id);
                autoPlace.clearPicked();
              }}
            />
            {place && autoPlace.picked === place.id && (
              <p className="mt-1 flex items-center gap-1.5 px-1 text-[12px] text-muted">
                <MapPin className="size-3.5" /> Du bist in der Nähe – {place.name} automatisch gewählt.
              </p>
            )}
          </div>

          {bundleSuggestion && place && !focusedGroup && (
            <div className="rounded-3xl border border-line bg-surface p-4 shadow-card">
              <div className="flex flex-wrap items-center gap-1">
                {groupLineNames(bundleSuggestion.legs).map((n) => (
                  <LineBadge key={n} name={n} size="sm" />
                ))}
              </div>
              <div className="mt-2 text-[15px] font-semibold">Alle nach {bundleSuggestion.label} – als eine Karte zeigen?</div>
              <p className="mt-0.5 text-[13px] text-muted">
                Ab {bundleSuggestion.stationName}. Du siehst dann den nächsten Bus egal welcher Linie – mit einem Countdown statt
                {" "}{groupLineNames(bundleSuggestion.legs).length}. Trennen kannst du sie jederzeit unter Bearbeiten.
              </p>
              <div className="mt-3 flex gap-2">
                <Button
                  variant="ghost"
                  className="h-9 px-3"
                  onClick={() => uiStore.set((u) => ({ ...u, bundlesDismissed: [...u.bundlesDismissed, bundleSuggestion.id] }))}
                >
                  Getrennt lassen
                </Button>
                <Button
                  variant="primary"
                  className="h-9 px-3"
                  onClick={() =>
                    tripsStore.set((prev) =>
                      prev.map((t) =>
                        t.id === place.id ? { ...t, legs: applyBundle(t.legs, bundleSuggestion.legs, bundleSuggestion.label) } : t,
                      ),
                    )
                  }
                >
                  Zusammenfassen
                </Button>
              </div>
            </div>
          )}

          {trips.length >= 2 && !settings.autoPlace && !ui.autoPlaceAsked && !focusedGroup && !bundleSuggestion && (
            <div className="flex gap-3 rounded-3xl border border-line bg-surface p-4 shadow-card">
              <LocateFixed className="mt-0.5 size-5 shrink-0 text-accent" />
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-semibold">Startpunkt automatisch wählen?</div>
                <p className="mt-0.5 text-[13px] text-muted">
                  Beim Öffnen nimmt die App den Startpunkt, bei dem du gerade bist. Dein Standort bleibt auf dem Handy.
                </p>
                <div className="mt-3 flex gap-2">
                  <Button
                    variant="ghost"
                    className="h-9 px-3"
                    onClick={() => uiStore.set((u) => ({ ...u, autoPlaceAsked: true }))}
                  >
                    Nein danke
                  </Button>
                  <Button variant="primary" className="h-9 px-3" disabled={askingLocation} onClick={() => void enableAutoPlace()}>
                    Aktivieren
                  </Button>
                </div>
              </div>
            </div>
          )}

          {relevantDisruptions.length > 0 && (
            <div className="space-y-2">
            {relevantDisruptions.map((d) => (
              <div key={d.id} className="flex gap-2.5 rounded-2xl bg-soon-bg px-3 py-2.5 text-[13px]">
                <TriangleAlert className="mt-px size-4 shrink-0 text-soon" />
                <div className="min-w-0">
                  <div className="font-semibold">{d.title}</div>
                  {d.description && <div className="line-clamp-2 text-muted">{d.description}</div>}
                </div>
              </div>
            ))}
            </div>
          )}

          {walk.result && <WalkResultCard result={walk.result} onDismiss={walk.dismissResult} />}
          {walk.suggestions.slice(0, 1).map((sug) => (
            <WalkSuggestionCard
              key={sug.key}
              suggestion={sug}
              onAccept={() => walk.acceptSuggestion(sug)}
              onDismiss={() => walk.dismissSuggestion(sug)}
            />
          ))}

          {walk.session ? (
            <WalkCard
              session={walk.session}
              now={now}
              onArrive={walk.arrive}
              onCancel={walk.cancel}
              onLeft={walk.confirmLeft}
              onMissed={walk.reportMissed}
            />
          ) : (
            place &&
            focusedGroup && (
              <HeroCard
                legs={focusedGroup.legs}
                onClose={() => focusLine(null)}
                option={heroOption}
                now={now}
                bufferSeconds={settings.bufferSeconds}
                hasData={heroHasData}
                error={live.error}
                reminder={reminderCtl.reminder}
                reminderOption={reminderCtl.option}
                onRemind={(o) => void reminderCtl.remind(place, o)}
                onCancelReminder={reminderCtl.cancel}
                nextOption={heroOption ? heroOptions[heroOptions.indexOf(heroOption) + 1] : undefined}
                onFocusOption={(o) => setFocusedKey(o.key)}
                onLeave={(o) => {
                  walk.start(place, o);
                  void reminderCtl.markLeft(o);
                }}
              />
            )
          )}

          {showInstallHint && (
            <div className="flex gap-3 rounded-3xl border border-line bg-surface p-4 text-[14px] shadow-card">
              <Smartphone className="mt-0.5 size-5 shrink-0 text-accent" />
              <div className="flex-1 text-muted">
                <b className="text-text">Lass diese Seite offen</b> – es klingelt, wenn es Zeit ist. Für Mitteilungen bei gesperrtem
                Handy tippe auf <b className="text-text">Teilen → Zum Home-Bildschirm</b> und öffne die App von dort.
              </div>
              <button type="button" aria-label="Schließen" onClick={() => setHideInstallHint(true)} className="self-start text-muted">
                <X className="size-4" />
              </button>
            </div>
          )}

          {focusedGroup && heroOptions.length > 1 && (
            <section>
              <SectionTitle>Nächste Abfahrten</SectionTitle>
              <ul className="space-y-1 rounded-3xl border border-line bg-surface p-2 shadow-card">
                {heroOptions.slice(0, 6).map((o) => (
                  <DepartureRow
                    key={o.key}
                    option={o}
                    selected={o.key === heroOption?.key}
                    showStation={multiStation}
                    compact
                    showLine={!!focusedGroup.bundle && groupLineNames(focusedGroup.legs).length > 1}
                    showSeconds={heroOptions.slice(0, 6).filter((x) => formatClock(x.departureMs) === formatClock(o.departureMs)).length > 1}
                    onSelect={() => setFocusedKey(o.key === heroOptions[0]?.key ? null : o.key)}
                  />
                ))}
              </ul>
            </section>
          )}

          {place && (
            <section>
              <div className="mb-2 flex items-end justify-between px-1">
                <h2 className="text-[13px] font-semibold uppercase tracking-wide text-faint">
                  {focusedGroup ? "Andere Linien" : `Deine Linien ab ${place.name}`}
                </h2>
                <Link href={`/trip?id=${place.id}`} className="inline-flex items-center gap-1 text-[13px] font-semibold text-accent">
                  <Pencil className="size-3.5" /> Bearbeiten
                </Link>
              </div>
              <ul className="space-y-2">
                {groups
                  .filter((g) => g !== focusedGroup)
                  .map((g) => (
                    <LineCard
                      key={g.key}
                      group={g}
                      options={optionsByGroup.get(g.key) ?? []}
                      hasData={g.legs.some((l) => live.byKey.has(legKey(l)))}
                      reminded={g === reminderGroup}
                      onSelect={() => focusLine(g.key)}
                    />
                  ))}
              </ul>
              {!focusedGroup && ui.lineTaps < 3 && (
                <p className="mt-2 px-1 text-[12px] text-faint">Tippe auf eine Linie für Countdown, Erinnerung und Check-in.</p>
              )}
            </section>
          )}

          <p className="px-2 pt-2 text-center text-[12px] text-faint">
            Daten:{" "}
            <a className="underline" href="https://www.wienerlinien.at/open-data" target="_blank" rel="noreferrer">
              Wiener Linien
            </a>{" "}
            (
            <a className="underline" href="https://creativecommons.org/licenses/by/4.0/deed.de" target="_blank" rel="noreferrer">
              CC BY 4.0
            </a>
            ), aufbereitet
          </p>
        </main>
      )}

      <AlertOverlay
        alert={reminderCtl.alert}
        liveOption={reminderCtl.option}
        now={now}
        onDismiss={reminderCtl.dismissAlert}
        onOnMyWay={() => {
          const r = reminderCtl.reminder;
          const trip = r && trips.find((t) => t.id === r.tripId);
          if (trip && reminderCtl.option && !walk.session) {
            walk.start(trip, reminderCtl.option);
            void reminderCtl.markLeft(reminderCtl.option);
          }
        }}
      />
    </div>
  );
}

function PlaceChips({ places, selectedId, onSelect }: { places: Trip[]; selectedId?: string; onSelect: (id: string) => void }) {
  return (
    <div className="-mx-4 -mt-2 flex gap-2 overflow-x-auto px-4 py-2 [scrollbar-width:none]" role="tablist" aria-label="Startpunkte">
      {places.map((p) => {
        const selected = p.id === selectedId;
        return (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onSelect(p.id)}
            className={cn(
              "inline-flex h-10 shrink-0 items-center gap-2 rounded-full pl-1.5 pr-4 text-[14px] font-semibold transition",
              selected ? "bg-text text-bg" : "bg-surface text-text shadow-card ring-1 ring-line",
            )}
          >
            <TripIcon icon={p.icon} className={cn("size-7 rounded-full", selected && "bg-bg/15 text-bg")} />
            {p.name}
          </button>
        );
      })}
      <Link
        href="/trip"
        className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-[14px] font-semibold text-muted ring-1 ring-dashed ring-line"
      >
        <Plus className="size-4" /> Startpunkt
      </Link>
    </div>
  );
}

function EmptyState() {
  return (
    <main className="flex flex-col items-center px-4 pt-16 text-center">
      <div className="relative mb-8">
        <AppLogo className="size-24 rounded-[28px] shadow-card" iconClassName="size-[68px]" />
        <div className="absolute -right-3 -bottom-3 rounded-full bg-go px-2.5 py-1 text-[13px] font-bold text-white shadow-card">
          1 min
        </div>
      </div>
      <h1 className="text-[28px] font-bold leading-tight tracking-tight">Nie wieder lange am Bahnsteig warten</h1>
      <p className="mt-3 max-w-xs text-[15px] text-muted">
        Speichere die Linien, die du von zu Hause nimmst. Die App sagt dir für jede genau, wann du losgehen musst – damit du
        knapp vor deiner U-Bahn, Bim oder deinem Bus ankommst.
      </p>
      <Link
        href="/trip"
        className="mt-8 inline-flex h-12 items-center gap-2 rounded-2xl bg-accent px-6 text-[16px] font-semibold text-accent-text transition active:scale-[0.98]"
      >
        <Plus className="size-5" /> Linien von zu Hause anlegen
      </Link>
      <ol className="mt-10 w-full max-w-xs space-y-3 text-left text-[14px] text-muted">
        <li className="flex gap-3"><b className="text-text">1.</b> <span>Station wählen, an der du <b className="text-text">einsteigst</b>, und die Linie mit Richtung.</span></li>
        <li className="flex gap-3"><b className="text-text">2.</b> <span>Weitere Linien hinzufügen, die du von zu Hause oft nimmst.</span></li>
        <li className="flex gap-3"><b className="text-text">3.</b> <span>Gehzeit von der Wohnungstür bis zum Bahnsteig einstellen. Später kannst du weitere Startpunkte (z. B. Arbeit) anlegen.</span></li>
      </ol>
      <Link href="/hilfe" className="mt-6 text-[14px] font-semibold text-accent">
        So funktioniert&apos;s →
      </Link>
    </main>
  );
}
