"use client";
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { reminderStore, useStore, newId, type ActiveReminder } from "@/lib/client/store";
import {
  cancelServerReminder,
  createServerReminder,
  ensurePushSubscription,
  playChime,
  requestNotificationPermission,
  showLocalNotification,
  unlockAudio,
} from "@/lib/client/push";
import { getLearner } from "@/lib/client/learner";
import { formatClock, formatRelative, type DepartureOption } from "@/lib/timing";
import type { Settings, Trip } from "@/lib/types";
import type { ServerReminderRequest } from "@/lib/client/push";


export type AlertKind = "soon" | "go" | "early" | "gone";

export interface ReminderAlert {
  kind: AlertKind;
  title: string;
  body: string;
  option?: DepartureOption;
  at: number;
}

// Alerts live outside React state: they are triggered by the clock, not by rendering.
let currentAlert: ReminderAlert | null = null;
const alertListeners = new Set<() => void>();
function setAlert(a: ReminderAlert | null) {
  currentAlert = a;
  alertListeners.forEach((l) => l());
}
function subscribeAlert(cb: () => void) {
  alertListeners.add(cb);
  return () => alertListeners.delete(cb);
}

interface Fired {
  id: string;
  headsup: boolean;
  leave: boolean;
  baseline: number | null;
}

/** Where we are in the reminder: before leaving, or already walking. */
export type ReminderPhase = "waiting" | "walking";

export function useReminder({
  resolve,
  now,
  settings,
}: {
  /**
   * Look up the reminded departure in the latest live data – also when it can no
   * longer be caught. `live` is false if there is no live data for its line yet.
   */
  resolve: (r: ActiveReminder) => { option: DepartureOption | undefined; live: boolean };
  now: number;
  settings: Settings;
}) {
  const reminder = useStore(reminderStore);
  const alert = useSyncExternalStore(subscribeAlert, () => currentAlert, () => null);
  const fired = useRef<Fired | null>(null);

  const { option, live } = reminder ? resolve(reminder) : { option: undefined, live: false };

  const raise = useCallback(
    (a: Omit<ReminderAlert, "at">, urgent: boolean, r: ActiveReminder) => {
      setAlert({ ...a, at: Date.now() });
      if (settings.sound) playChime(urgent);
      // When the page is visible the overlay is enough; when hidden and no server push, notify locally.
      if (document.visibilityState !== "visible" && !r.server) {
        void showLocalNotification(a.title, a.body, `ttl-${r.id}`);
      }
    },
    [settings.sound],
  );

  useEffect(() => {
    if (!reminder || !now) return;
    if (!fired.current || fired.current.id !== reminder.id) {
      fired.current = { id: reminder.id, headsup: false, leave: false, baseline: null };
    }
    const f = fired.current;
    if (reminder.leftAt) {
      // Already on the way: never say "leave now", but keep warning if it gets earlier.
      f.leave = true;
      f.headsup = true;
      if (f.baseline === null && option) f.baseline = option.departureMs;
    }

    if (!option) {
      const plannedMs = Date.parse(reminder.planned);
      if (live) {
        // Live data is there but our vehicle isn't (or can't be reached any more).
        if (!f.leave && now < plannedMs - 60_000) {
          raise(
            {
              kind: "gone",
              title: `${reminder.lineName} um ${formatClock(plannedMs)} wird nicht mehr angezeigt`,
              body: "Sie fällt vielleicht aus – wähle eine andere Abfahrt.",
            },
            true,
            reminder,
          );
        }
        reminderStore.set(null);
        if (reminder.server) cancelServerReminder(reminder.id);
      } else if (now > plannedMs + 15 * 60_000) {
        reminderStore.set(null);
      }
      return;
    }

    if (now > option.departureMs + 30_000) {
      // It has left – we're done.
      reminderStore.set(null);
      return;
    }

    if (!f.leave && now > option.latestLeaveMs) {
      // Too late to make it (e.g. the app was reopened long after) – don't shout "leave now".
      reminderStore.set(null);
      if (reminder.server) cancelServerReminder(reminder.id);
      return;
    }

    const label = `${option.leg.lineName} → ${option.departure.towards || option.leg.towards}`;
    const s = option.secondsUntilLeave;

    if (!f.headsup && !f.leave && settings.headsUpSeconds > 0 && s <= settings.headsUpSeconds && s > 20) {
      f.headsup = true;
      raise({ kind: "soon", title: `Los in ${formatRelative(s)}`, body: `${label} um ${formatClock(option.departureMs)}. Mach dich fertig.`, option }, false, reminder);
    }
    if (!f.leave && s <= 0) {
      f.leave = true;
      f.headsup = true;
      f.baseline = option.departureMs;
      raise(
        {
          kind: "go",
          title: "Jetzt losgehen",
          body: `${label} fährt um ${formatClock(option.departureMs)}.`,
          option,
        },
        true,
        reminder,
      );
    }
    if (f.leave && f.baseline !== null && f.baseline - option.departureMs >= 40_000) {
      const diff = (f.baseline - option.departureMs) / 1000;
      f.baseline = option.departureMs;
      raise(
        {
          kind: "early",
          title: `Beeil dich – ${option.leg.lineName} ist ${formatRelative(diff)} früher`,
          body: `Fährt jetzt um ${formatClock(option.departureMs)}.`,
          option,
        },
        true,
        reminder,
      );
    }
  }, [now, reminder, option, live, settings.headsUpSeconds, raise]);

  const cancel = useCallback(() => {
    const r = reminderStore.get();
    if (r?.server) cancelServerReminder(r.id);
    reminderStore.set(null);
    setAlert(null);
  }, []);

  const remind = useCallback(
    async (trip: Trip, opt: DepartureOption) => {
      unlockAudio();
      const prev = reminderStore.get();
      if (prev?.server) cancelServerReminder(prev.id);
      const r: ActiveReminder = {
        id: newId(),
        tripId: trip.id,
        optionKey: opt.key,
        stopId: opt.leg.stopId,
        lineId: opt.leg.lineId,
        lineName: opt.leg.lineName,
        towards: opt.departure.towards || opt.leg.towards,
        planned: opt.departure.planned,
        server: false,
        createdAt: Date.now(),
      };
      reminderStore.set(r);
      setAlert(null);

      const sub = await ensurePushSubscription();
      if (!sub) {
        await requestNotificationPermission();
        return;
      }
      const ok = await createServerReminder(serverRequest(r, opt, sub.toJSON(), settings));
      const latest = reminderStore.get();
      if (ok && latest?.id === r.id) reminderStore.set({ ...latest, server: true });
    },
    [settings],
  );

  /** "Ich gehe jetzt los": stop the leave alerts for this departure, keep the warnings while walking. */
  const markLeft = useCallback(
    async (opt: DepartureOption) => {
      const r = reminderStore.get();
      if (!r) return;
      const same = r.stopId === opt.leg.stopId && r.lineId === opt.leg.lineId && r.planned === opt.departure.planned;
      if (!same) {
        // Left for another departure – a reminder to leave for this one makes no sense any more.
        if (r.server) cancelServerReminder(r.id);
        reminderStore.set(null);
        setAlert(null);
        return;
      }
      if (r.leftAt) return;
      reminderStore.set({ ...r, leftAt: Date.now() });
      if (currentAlert?.kind === "soon" || currentAlert?.kind === "go") setAlert(null);
      if (!r.server) return;
      const sub = await ensurePushSubscription();
      if (!sub) {
        cancelServerReminder(r.id);
        return;
      }
      if (!(await createServerReminder({ ...serverRequest(r, opt, sub.toJSON(), settings), left: true }))) cancelServerReminder(r.id);
    },
    [settings],
  );

  const phase: ReminderPhase = reminder?.leftAt || (option && option.secondsUntilLeave <= 0) ? "walking" : "waiting";

  const dismissAlert = useCallback(() => setAlert(null), []);
  return { reminder, option, alert, dismissAlert, remind, cancel, markLeft, phase };
}

function serverRequest(r: ActiveReminder, opt: DepartureOption, subscription: PushSubscriptionJSON, settings: Settings): ServerReminderRequest {
  const learner = getLearner();
  const lead = opt.leg.walkMinutes * 60 + settings.bufferSeconds;
  return {
    id: r.id,
    subscription,
    stopId: r.stopId,
    lineId: r.lineId,
    lineName: r.lineName,
    towards: r.towards,
    planned: r.planned,
    walkSeconds: Math.round(opt.leg.walkMinutes * 60),
    bufferSeconds: settings.bufferSeconds,
    headsUpSeconds: settings.headsUpSeconds,
    riskRealtimeSeconds: learner.risk(opt.leg, true, lead).seconds,
    riskScheduledSeconds: learner.risk(opt.leg, false, lead).seconds,
  };
}
