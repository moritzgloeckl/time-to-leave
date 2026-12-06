"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Check, ChevronRight, Combine, Footprints, LocateFixed, Loader2, MapPin, Plus, Search, Split, Trash2, X } from "lucide-react";
import { Button, Card, PageHeader, SectionTitle, Stepper } from "@/components/ui";
import { LineBadge } from "@/components/LineBadge";
import { TRIP_ICONS, TripIcon } from "@/components/TripIcon";
import { useNetwork, searchStations, distanceM, walkMinutesFor } from "@/hooks/useNetwork";
import { useLiveData } from "@/hooks/useLiveData";
import { useNow } from "@/hooks/useNow";
import { deleteTrip, newId, saveTrip, selectedTripStore, tripsStore, useHydrated, useStore } from "@/lib/client/store";
import { kindLabel, lineKind, type LineKind } from "@/lib/lines";
import { applyBundle, bundleSuggestions, formatClock, groupLineNames, legKey, removeBundle, type BundleSuggestion } from "@/lib/timing";
import type { Leg, NetworkData, NetworkStation, Trip, TripIcon as TripIconName } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Located {
  lat: number;
  lon: number;
}

const KIND_ORDER: LineKind[] = ["metro", "tram", "bus", "night", "regional"];

export default function TripEditor() {
  const hydrated = useHydrated();
  const params = useSearchParams();
  const id = params.get("id");
  const trips = useStore(tripsStore);
  const existing = id ? trips.find((t) => t.id === id) : undefined;
  if (!hydrated) return <div className="min-h-dvh" />;
  return <Editor key={existing?.id ?? "new"} existing={existing} />;
}

function Editor({ existing }: { existing?: Trip }) {
  const router = useRouter();
  const network = useNetwork();
  const [name, setName] = useState(existing?.name ?? "");
  const [icon, setIcon] = useState<TripIconName>(existing?.icon ?? (tripsStore.get().length === 0 ? "home" : "work"));
  const [legs, setLegs] = useState<Leg[]>(existing?.legs ?? []);
  const [picking, setPicking] = useState(!existing);
  const [station, setStation] = useState<NetworkStation | null>(null);
  const [location, setLocation] = useState<Located | null>(null);

  const stations = useMemo(() => [...new Set(legs.map((l) => l.stationName))], [legs]);

  function save() {
    if (!legs.length) return;
    const trip: Trip = {
      id: existing?.id ?? newId(),
      name: name.trim() || TRIP_ICONS[icon].label,
      icon,
      legs,
    };
    saveTrip(trip);
    selectedTripStore.set(trip.id);
    router.push("/");
  }

  function remove() {
    if (!existing) return;
    if (!window.confirm(`Startpunkt „${existing.name}“ löschen?`)) return;
    deleteTrip(existing.id);
    router.push("/");
  }

  if (picking) {
    return (
      <StationPicker
        network={network.data}
        error={network.error}
        retry={network.retry}
        legs={legs}
        location={location}
        setLocation={setLocation}
        station={station}
        setStation={setStation}
        onToggle={(group) =>
          setLegs((prev) => {
            const keys = new Set(group.map(legKey));
            const exists = prev.some((l) => keys.has(legKey(l)));
            return exists ? prev.filter((l) => !keys.has(legKey(l))) : [...prev, ...group];
          })
        }
        onDone={() => {
          setStation(null);
          setPicking(false);
        }}
        onCancel={existing || legs.length ? () => (setStation(null), setPicking(false)) : undefined}
      />
    );
  }

  return (
    <div className="mx-auto min-h-dvh w-full max-w-md px-4 pb-32">
      <PageHeader title={existing ? "Startpunkt bearbeiten" : "Neuer Startpunkt"} />

      <section className="mb-6">
        <SectionTitle>Startpunkt</SectionTitle>
        <Card className="p-4">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={TRIP_ICONS[icon].label}
            maxLength={40}
            className="h-11 w-full rounded-2xl bg-surface-2 px-4 text-[16px] outline-none placeholder:text-faint focus:ring-2 focus:ring-accent"
            aria-label="Name des Startpunkts"
          />
          <div className="mt-3 grid grid-cols-9 gap-1" role="radiogroup" aria-label="Icon">
            {(Object.keys(TRIP_ICONS) as TripIconName[]).map((key) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={icon === key}
                aria-label={TRIP_ICONS[key].label}
                onClick={() => setIcon(key)}
                className={cn("rounded-xl p-0.5 transition", icon === key ? "ring-2 ring-accent" : "opacity-60 hover:opacity-100")}
              >
                <TripIcon icon={key} className="size-full aspect-square" />
              </button>
            ))}
          </div>
        </Card>
      </section>

      <section className="mb-6">
        <SectionTitle>Linien</SectionTitle>
        <p className="mb-3 px-1 text-[13px] text-muted">
          Die Linien, die du von hier aus nimmst – jeweils nur die Station, an der du <b className="text-text">einsteigst</b>, und
          die Richtung. Umstiege und Ziel brauchst du nicht. Jede Linie bekommt am Startbildschirm ihren eigenen Countdown –
          Linien zum selben Ziel kannst du zu einer Karte zusammenfassen.{" "}
          <Link href="/hilfe" className="font-semibold text-accent">
            Mehr
          </Link>
        </p>
        <div className="space-y-3">
          {stations.map((stationName) => (
            <StationLegs
              key={stationName}
              stationName={stationName}
              legs={legs.filter((l) => l.stationName === stationName)}
              onWalkChange={(m) => setLegs((prev) => prev.map((l) => (l.stationName === stationName ? { ...l, walkMinutes: m } : l)))}
              onRemove={(leg) =>
                setLegs((prev) => {
                  const next = prev.filter((l) => legKey(l) !== legKey(leg));
                  // A merged card with only one line left is just a line again.
                  const label = leg.bundle;
                  if (label && groupLineNames(next.filter((l) => l.bundle === label)).length < 2) return removeBundle(next, label);
                  return next;
                })
              }
              onBundle={(s) => setLegs((prev) => applyBundle(prev, s.legs, s.label))}
              onUnbundle={(label) => setLegs((prev) => removeBundle(prev, label))}
            />
          ))}
          <button
            type="button"
            onClick={() => setPicking(true)}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-3xl border border-dashed border-line text-[15px] font-semibold text-muted transition hover:bg-surface hover:text-text"
          >
            <Plus className="size-5" /> {legs.length ? "Weitere Linie oder Station" : "Station wählen"}
          </button>
        </div>
      </section>

      {existing && (
        <Button variant="danger" className="w-full" onClick={remove}>
          <Trash2 className="size-4" /> Startpunkt löschen
        </Button>
      )}

      <div className="safe-bottom fixed inset-x-0 bottom-0 z-20 bg-gradient-to-t from-bg via-bg to-transparent px-4 pt-6">
        <div className="mx-auto max-w-md">
          <Button variant="primary" className="h-12 w-full text-[16px]" disabled={!legs.length} onClick={save}>
            <Check className="size-5" /> Speichern
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Legs of the same line and direction (several platforms) are shown as one row. */
function groupLegs(legs: Leg[]): Leg[][] {
  const map = new Map<string, Leg[]>();
  for (const l of legs) {
    const k = `${l.lineId}|${l.towards}`;
    map.set(k, [...(map.get(k) ?? []), l]);
  }
  return [...map.values()];
}

function StationLegs({
  stationName,
  legs,
  onWalkChange,
  onRemove,
  onBundle,
  onUnbundle,
}: {
  stationName: string;
  legs: Leg[];
  onWalkChange: (m: number) => void;
  onRemove: (leg: Leg) => void;
  onBundle: (s: BundleSuggestion) => void;
  onUnbundle: (label: string) => void;
}) {
  const bundles = [...new Set(legs.flatMap((l) => (l.bundle ? [l.bundle] : [])))];
  const suggestions = bundleSuggestions(legs);
  const live = useLiveData(legs);
  const now = useNow();
  const walk = legs[0]?.walkMinutes ?? 0;
  const hasMetro = legs.some((l) => lineKind(l.lineName) === "metro");
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2">
        <MapPin className="size-4 text-muted" />
        <div className="flex-1 truncate font-semibold">{stationName}</div>
      </div>
      <ul className="mt-3 space-y-2">
        {groupLegs(legs).map((group) => {
          const leg = group[0];
          const next = group
            .flatMap((l) => live.byKey.get(legKey(l))?.departures ?? [])
            .map((d) => Date.parse(d.time))
            .filter((t) => t > now)
            .sort((a, b) => a - b)
            .slice(0, 3);
          const loaded = group.some((l) => live.byKey.has(legKey(l))) || live.updatedAt !== null;
          return (
            <li key={legKey(leg)} className="flex items-center gap-3">
              <LineBadge name={leg.lineName} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px]">→ {leg.towards}</div>
                <div className="tabular truncate text-[12px] text-muted">
                  {!loaded ? "Lade Echtzeit…" : next.length ? `Nächste: ${next.map((t) => formatClock(t)).join(", ")}` : "Gerade keine Abfahrten"}
                </div>
              </div>
              <button
                type="button"
                aria-label={`${leg.lineName} Richtung ${leg.towards} entfernen`}
                onClick={() => group.forEach(onRemove)}
                className="rounded-full p-1.5 text-faint hover:bg-surface-2 hover:text-hurry"
              >
                <X className="size-4" />
              </button>
            </li>
          );
        })}
      </ul>
      {(bundles.length > 0 || suggestions.length > 0) && (
        <div className="mt-3 space-y-2">
          {bundles.map((label) => (
            <div key={label} className="flex items-center gap-2 rounded-2xl bg-surface-2 px-3 py-2 text-[13px]">
              <Combine className="size-4 shrink-0 text-muted" />
              <div className="min-w-0 flex-1">
                Eine Karte <b>→ {label}</b>: {groupLineNames(legs.filter((l) => l.bundle === label)).join(", ")}
              </div>
              <button type="button" onClick={() => onUnbundle(label)} className="inline-flex items-center gap-1 font-semibold text-accent">
                <Split className="size-3.5" /> Trennen
              </button>
            </div>
          ))}
          {suggestions.map((s) => (
            <div key={s.label} className="flex items-center gap-2 rounded-2xl border border-dashed border-line px-3 py-2 text-[13px]">
              <Combine className="size-4 shrink-0 text-muted" />
              <div className="min-w-0 flex-1 text-muted">
                {groupLineNames(s.legs).join(", ")} fahren alle nach <b className="text-text">{s.label}</b>
              </div>
              <button type="button" onClick={() => onBundle(s)} className="font-semibold text-accent">
                Zusammenfassen
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="mt-4 flex items-center gap-3 border-t border-line pt-4">
        <Footprints className="size-5 text-muted" />
        <div className="flex-1">
          <div className="text-[15px] font-medium">Tür bis Bahnsteig</div>
          {hasMetro && <div className="text-[12px] text-muted">Inklusive Stiegen/Rolltreppen hinunter zur U-Bahn.</div>}
        </div>
        <Stepper value={walk} onChange={onWalkChange} min={0} max={60} step={0.5} suffix="min" label="Gehzeit" />
      </div>
    </Card>
  );
}

function StationPicker({
  network,
  error,
  retry,
  legs,
  location,
  setLocation,
  station,
  setStation,
  onToggle,
  onDone,
  onCancel,
}: {
  network: NetworkData | null;
  error: string | null;
  retry: () => void;
  legs: Leg[];
  location: Located | null;
  setLocation: (l: Located | null) => void;
  station: NetworkStation | null;
  setStation: (s: NetworkStation | null) => void;
  onToggle: (legs: Leg[]) => void;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const [query, setQuery] = useState("");
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  const results = useMemo(() => {
    if (!network) return [];
    if (query.trim()) return searchStations(network.stations, query);
    if (location) {
      return network.stations
        .map((s) => ({ s, d: distanceM(location.lat, location.lon, s.lat, s.lon) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, 12)
        .map((x) => x.s);
    }
    return [];
  }, [network, query, location]);

  function locate() {
    if (!navigator.geolocation) {
      setGeoError("Standort ist auf diesem Gerät nicht verfügbar.");
      return;
    }
    setLocating(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setQuery("");
        setLocation({ lat: pos.coords.latitude, lon: pos.coords.longitude });
      },
      () => {
        setLocating(false);
        setGeoError("Standort nicht gefunden. Suche lieber nach Namen.");
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  }

  if (station && network) {
    return (
      <StationLines
        network={network}
        station={station}
        legs={legs}
        location={location}
        onToggle={onToggle}
        onBack={() => setStation(null)}
        onDone={onDone}
      />
    );
  }

  return (
    <div className="mx-auto min-h-dvh w-full max-w-md px-4 pb-10">
      <header className="safe-top sticky top-0 z-20 -mx-4 bg-bg/85 px-4 pb-3 backdrop-blur-xl">
        <div className="flex items-center gap-2 pb-3">
          <div className="flex-1">
            <h1 className="text-[22px] font-bold tracking-tight">Wo steigst du ein?</h1>
            <p className="text-[13px] text-muted">Nur die Einstiegsstation – nicht die ganze Route.</p>
          </div>
          {onCancel && (
            <Button variant="ghost" className="h-9 px-3" onClick={onCancel}>
              Abbrechen
            </Button>
          )}
        </div>
        <div className="flex items-center gap-2 rounded-2xl bg-surface px-3 shadow-card ring-1 ring-line focus-within:ring-2 focus-within:ring-accent">
          <Search className="size-5 text-faint" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Station suchen, z. B. Karlsplatz"
            className="h-12 flex-1 bg-transparent text-[16px] outline-none placeholder:text-faint"
            aria-label="Station suchen"
            enterKeyHint="search"
          />
          {query && (
            <button type="button" aria-label="Suche löschen" onClick={() => setQuery("")} className="text-faint">
              <X className="size-5" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={locate}
          className="mt-3 inline-flex h-9 items-center gap-2 rounded-full bg-surface-2 px-3.5 text-[14px] font-semibold text-accent"
        >
          {locating ? <Loader2 className="size-4 animate-spin" /> : <LocateFixed className="size-4" />}
          Stationen in der Nähe
        </button>
        {geoError && <p className="mt-2 text-[13px] text-hurry">{geoError}</p>}
        {location && !query && (
          <p className="mt-2 text-[12px] text-muted">Tipp: Mach das zu Hause – dann wird deine Gehzeit geschätzt.</p>
        )}
      </header>

      {error ? (
        <div className="mt-10 text-center">
          <p className="text-muted">{error}</p>
          <Button className="mt-3" onClick={retry}>
            Nochmal versuchen
          </Button>
        </div>
      ) : !network ? (
        <div className="mt-10 flex items-center justify-center gap-2 text-muted">
          <Loader2 className="size-5 animate-spin" /> Lade Stationen…
        </div>
      ) : results.length === 0 ? (
        query.trim() ? (
          <p className="mt-10 text-center text-muted">Keine Station passt zu „{query}“.</p>
        ) : null
      ) : (
        <ul className="mt-1 space-y-1">
          {results.map((s) => {
            const lineIds = [...new Set(s.platforms.map((p) => p.lineId))]
              .filter((lid) => network.lines[lid])
              .sort((a, b) => network.lines[a][1] - network.lines[b][1]);
            const dist = location ? distanceM(location.lat, location.lon, s.lat, s.lon) : null;
            const chosen = legs.some((l) => s.platforms.some((p) => p.stopId === l.stopId));
            return (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => setStation(s)}
                  className="flex w-full items-center gap-3 rounded-2xl px-2 py-3 text-left transition hover:bg-surface"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[16px] font-semibold">{s.name}</span>
                      {chosen && <Check className="size-4 shrink-0 text-go" />}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {lineIds.slice(0, 10).map((lid) => (
                        <LineBadge key={lid} name={network.lines[lid][0]} size="sm" />
                      ))}
                      {lineIds.length > 10 && <span className="text-[12px] text-muted">+{lineIds.length - 10}</span>}
                    </div>
                  </div>
                  {dist !== null && (
                    <span className="tabular shrink-0 text-[13px] text-muted">
                      {dist < 1000 ? `${Math.round(dist / 10) * 10} m` : `${(dist / 1000).toFixed(1).replace(".", ",")} km`}
                    </span>
                  )}
                  <ChevronRight className="size-5 shrink-0 text-faint" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function StationLines({
  network,
  station,
  legs,
  location,
  onToggle,
  onBack,
  onDone,
}: {
  network: NetworkData;
  station: NetworkStation;
  legs: Leg[];
  location: Located | null;
  onToggle: (legs: Leg[]) => void;
  onBack: () => void;
  onDone: () => void;
}) {
  const now = useNow();
  // One entry per line + direction. A direction can be served from several platforms.
  const groups = useMemo(() => {
    const byLine = new Map<number, { lineId: number; name: string; sort: number; dirs: { dir: string; stopIds: number[]; towards: string }[] }>();
    for (const p of station.platforms) {
      const meta = network.lines[p.lineId];
      if (!meta) continue;
      let g = byLine.get(p.lineId);
      if (!g) {
        g = { lineId: p.lineId, name: meta[0], sort: meta[1], dirs: [] };
        byLine.set(p.lineId, g);
      }
      let d = g.dirs.find((x) => x.dir === p.dir);
      if (!d) {
        d = { dir: p.dir, stopIds: [], towards: network.towards[`${p.lineId}-${p.dir}`] ?? "" };
        g.dirs.push(d);
      }
      if (!d.stopIds.includes(p.stopId)) d.stopIds.push(p.stopId);
    }
    const list = [...byLine.values()].sort((a, b) => a.sort - b.sort);
    list.forEach((g) => g.dirs.sort((a, b) => a.dir.localeCompare(b.dir)));
    return KIND_ORDER.map((kind) => ({ kind, lines: list.filter((g) => lineKind(g.name) === kind) })).filter((k) => k.lines.length);
  }, [network, station]);

  const previewLegs = useMemo(
    () =>
      groups.flatMap((k) =>
        k.lines.flatMap((g) =>
          g.dirs.flatMap((d) =>
            d.stopIds.map((stopId) => ({ stopId, lineId: g.lineId, lineName: g.name, stationName: station.name, towards: d.towards, walkMinutes: 0 })),
          ),
        ),
      ),
    [groups, station.name],
  );
  const live = useLiveData(previewLegs.slice(0, 30));

  const existingWalk = legs.find((l) => l.stationName === station.name)?.walkMinutes;
  const estimatedWalk = location ? walkMinutesFor(distanceM(location.lat, location.lon, station.lat, station.lon)) : null;
  const defaultWalk = existingWalk ?? estimatedWalk ?? 5;
  const selectedCount = new Set(legs.filter((l) => l.stationName === station.name).map((l) => `${l.lineId}|${l.towards}`)).size;

  return (
    <div className="mx-auto min-h-dvh w-full max-w-md px-4 pb-32">
      <header className="safe-top sticky top-0 z-20 -mx-4 mb-2 flex items-center gap-1 bg-bg/85 px-2 pb-2 backdrop-blur-xl">
        <Button variant="ghost" className="h-10 px-3" onClick={onBack}>
          ‹ Stationen
        </Button>
      </header>
      <h1 className="px-1 text-[26px] font-bold leading-tight tracking-tight">{station.name}</h1>
      <p className="mt-1 px-1 text-[14px] text-muted">Wähle die Linien und Richtungen, die du von hier nimmst.</p>

      <div className="mt-5 space-y-6">
        {groups.map(({ kind, lines }) => (
          <section key={kind}>
            <SectionTitle>{kindLabel(kind)}</SectionTitle>
            <Card className="divide-y divide-line">
              {lines.map((g) => (
                <div key={g.lineId} className="flex items-start gap-3 p-3">
                  <LineBadge name={g.name} size="md" className="mt-1" />
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    {g.dirs.map((d) => {
                      // Prefer the live destination name if the static data has none.
                      const liveLines = d.stopIds.map((stopId) => live.byKey.get(legKey({ stopId, lineId: g.lineId }))).filter(Boolean);
                      const towards = d.towards || liveLines[0]?.towards || "Unbekannte Richtung";
                      const group: Leg[] = d.stopIds.map((stopId) => ({
                        stopId,
                        lineId: g.lineId,
                        lineName: g.name,
                        stationName: station.name,
                        towards,
                        walkMinutes: defaultWalk,
                      }));
                      const selected = legs.some((l) => group.some((x) => legKey(x) === legKey(l)));
                      const nextMs = liveLines
                        .flatMap((l) => l!.departures.map((x) => Date.parse(x.time)))
                        .filter((t) => t > now)
                        .sort((a, b) => a - b)[0];
                      const mins = nextMs ? Math.max(0, Math.round((nextMs - now) / 60000)) : null;
                      return (
                        <button
                          key={d.dir}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => onToggle(group)}
                          className={cn(
                            "flex min-h-11 w-full items-center gap-2 rounded-2xl px-3 py-2 text-left text-[15px] transition",
                            selected ? "bg-accent text-accent-text" : "bg-surface-2 hover:bg-surface-3",
                          )}
                        >
                          <span className="min-w-0 flex-1 truncate">→ {towards}</span>
                          {mins !== null && (
                            <span className={cn("tabular shrink-0 text-[12px]", selected ? "opacity-80" : "text-muted")}>
                              {mins === 0 ? "jetzt" : `${mins} min`}
                            </span>
                          )}
                          {selected && <Check className="size-4 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </Card>
          </section>
        ))}
      </div>

      <div className="safe-bottom fixed inset-x-0 bottom-0 z-20 bg-gradient-to-t from-bg via-bg to-transparent px-4 pt-6">
        <div className="mx-auto max-w-md">
          {estimatedWalk !== null && existingWalk === undefined && (
            <p className="mb-2 text-center text-[12px] text-muted">
              Gehzeit von deinem Standort auf ~{estimatedWalk} min geschätzt – du kannst sie gleich anpassen.
            </p>
          )}
          <Button variant="primary" className="h-12 w-full text-[16px]" onClick={onDone} disabled={!legs.length}>
            {selectedCount ? `Weiter mit ${selectedCount} ${selectedCount === 1 ? "Linie" : "Linien"}` : "Weiter"}
          </Button>
        </div>
      </div>
    </div>
  );
}
