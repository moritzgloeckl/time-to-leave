import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Bell, Brain, Combine, Footprints, MapPin, MapPinCheck, Route, ShieldCheck, TrainFront, Plus } from "lucide-react";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import { LineBadge } from "@/components/LineBadge";

export const metadata: Metadata = { title: "So funktioniert's · Time to Leave" };

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 p-4">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-[14px] font-bold text-accent-text">
        {n}
      </span>
      <div className="min-w-0 flex-1 text-[14px] text-muted">
        <div className="mb-0.5 text-[15px] font-semibold text-text">{title}</div>
        {children}
      </div>
    </div>
  );
}

function Row({ icon, title, children }: { icon: ReactNode; title: ReactNode; children: ReactNode }) {
  return (
    <div className="flex gap-3 p-4">
      <span className="mt-0.5 shrink-0 text-muted">{icon}</span>
      <div className="min-w-0 flex-1 text-[14px] text-muted">
        <div className="mb-0.5 text-[15px] font-semibold text-text">{title}</div>
        {children}
      </div>
    </div>
  );
}

function Swatch({ className, label, children }: { className: string; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 p-3">
      <span className={`mt-0.5 shrink-0 rounded-full px-2.5 py-0.5 text-[13px] font-semibold ${className}`}>{label}</span>
      <span className="text-[14px] text-muted">{children}</span>
    </div>
  );
}

export default function HelpPage() {
  return (
    <div className="mx-auto min-h-dvh w-full max-w-md px-4 pb-16">
      <PageHeader title="So funktioniert's" />

      <p className="mb-6 px-1 text-[15px] text-muted">
        Time to Leave sagt dir, <b className="text-text">wann du zu Hause losgehen musst</b>, damit du nur 1–2 Minuten am
        Bahnsteig wartest – mit Echtzeitdaten der Wiener Linien.
      </p>

      <section className="mb-7">
        <SectionTitle>Einrichten</SectionTitle>
        <Card className="divide-y divide-line">
          <Step n={1} title="Startpunkt anlegen – z. B. Zuhause">
            Ein Startpunkt ist der Ort, von dem du losgehst. Leg dort die Linien an, die du meistens nimmst, egal wohin es
            danach geht – z. B. <LineBadge name="U3" size="sm" className="mx-0.5 align-middle" />,{" "}
            <LineBadge name="U6" size="sm" className="mx-0.5 align-middle" /> und{" "}
            <LineBadge name="18" size="sm" className="mx-0.5 align-middle" />.
          </Step>
          <Step n={2} title="Pro Linie: Einstiegsstation und Richtung">
            Nur die Station, an der du <b className="text-text">einsteigst</b>, und die Richtung. Die ganze Route brauchst du
            nicht – Umstiege und Ziel spielen keine Rolle, wichtig ist nur, wann das erste Fahrzeug abfährt.
          </Step>
          <Step n={3} title="Gehzeit einstellen: Tür bis Bahnsteig">
            Inklusive Stiegenhaus, Ampeln und Rolltreppen zur U-Bahn. Lieber ehrlich als optimistisch – die App misst später
            deine echte Gehzeit und schlägt eine bessere vor.
          </Step>
          <Step n={4} title="Weitere Startpunkte">
            Für die Arbeit, das Fitnessstudio oder Freunde: oben am Startbildschirm auf <b className="text-text">+ Startpunkt</b>.
            Zwischen den Startpunkten wechselst du mit einem Tipp – oder die App wählt automatisch den, bei dem du gerade
            bist (Einstellungen → <b className="text-text">Automatisch nach Standort</b>).
          </Step>
        </Card>
      </section>

      <section className="mb-7">
        <SectionTitle>Der Startbildschirm</SectionTitle>
        <Card className="divide-y divide-line">
          <Row icon={<Route className="size-5" />} title="Eine Karte pro Linie">
            Jede Linie zeigt, wann du für ihre nächste Abfahrt losgehen musst, und die Abfahrten danach. Tippe auf die Linie,
            die du heute brauchst.
          </Row>
          <Row icon={<Combine className="size-5" />} title="Mehrere Linien zum selben Ziel">
            Fahren z. B. vier Busse von derselben Station nach Hietzing, schlägt die App vor, sie zu{" "}
            <b className="text-text">einer Karte</b> zusammenzufassen: ein Countdown für den nächsten Bus, egal welche Linie.
            Trennen kannst du sie unter Bearbeiten.
          </Row>
          <Row icon={<Bell className="size-5" />} title="„Losgehen in 4:12“">
            Der große Countdown zeigt, wann du losgehen sollst – nicht, wann die Bahn fährt. Darunter der Zeitstrahl:
            noch da · Gehweg · Wartezeit am Bahnsteig. Mit dem X kommst du zurück zu allen Linien.
          </Row>
          <div className="py-1">
            <Swatch className="bg-surface-2 text-muted" label="grau">Noch Zeit – entspann dich.</Swatch>
            <Swatch className="bg-soon-bg text-soon" label="gelb">Bald – zieh dich an.</Swatch>
            <Swatch className="bg-go-bg text-go" label="grün">Jetzt losgehen.</Swatch>
            <Swatch className="bg-hurry-bg text-hurry" label="rot">Nur noch, wenn du dich beeilst (z. B. „Beeilen: 17:14“). Die App zeigt solche Abfahrten auch, wenn du sie nur zügig gehend erreichst – daneben steht immer die nächste, entspannte.</Swatch>
          </div>
          <Row icon={<ShieldCheck className="size-5" />} title="Puffer und Reserve">
            Geplant wird so, dass du etwas vor der Abfahrt am Bahnsteig stehst: dein <b className="text-text">Puffer</b>{" "}
            (Einstellungen, Standard 1 min). Bei der U-Bahn reicht das – sie fährt laut Echtzeit fast nie früher ab. Bei Bim
            und Bus kommt eine kleine <b className="text-text">Reserve</b> dazu, weil sie öfter zu früh dran sind. Bei „Nur
            Fahrplan“ (keine Echtzeit) ist die Reserve größer, bei der Bim 2 min.
          </Row>
        </Card>
      </section>

      <section className="mb-7">
        <SectionTitle>Erinnerungen</SectionTitle>
        <Card className="divide-y divide-line">
          <Row icon={<Bell className="size-5" />} title="„Erinnere mich ans Losgehen“">
            Du bekommst eine Vorwarnung (z. B. 2 min vorher), dann „Jetzt losgehen“, und unterwegs eine Warnung, falls die Bahn
            plötzlich früher kommt. Die Zeit wird laufend mit Echtzeitdaten nachgerechnet.
          </Row>
          <Row icon={<MapPin className="size-5" />} title="Auch bei gesperrtem Handy">
            Am iPhone nur, wenn die App am Home-Bildschirm ist: in Safari <b className="text-text">Teilen → Zum Home-Bildschirm</b>,
            App von dort öffnen und in den Einstellungen Mitteilungen aktivieren.
          </Row>
        </Card>
      </section>

      <section className="mb-7">
        <SectionTitle>Die App lernt von dir</SectionTitle>
        <Card className="divide-y divide-line">
          <Row icon={<Footprints className="size-5" />} title="„Ich gehe jetzt los“">
            Tippe, wenn du die Tür hinter dir zumachst. Die App begleitet dich und zeigt, ob du es in deinem Tempo schaffst.
          </Row>
          <Row icon={<MapPinCheck className="size-5" />} title="„Ich bin am Bahnsteig“">
            Misst deine echte Gehzeit. Nach drei Messungen schlägt die App eine passendere Gehzeit vor.
          </Row>
          <Row icon={<TrainFront className="size-5" />} title="„Sie fährt jetzt ab“ / „Schon weg“">
            Tippe, wenn die Türen schließen – oder wenn sie schon weg war. Nur so erfährt die App, ob eine Linie früher abfährt
            als angezeigt, und plant für sie mehr Reserve ein.
          </Row>
          <Row icon={<Brain className="size-5" />} title="Vertippt oder vergessen?">
            Kein Problem: Jeder Tipp lässt sich rückgängig machen, doppelte Tipps zählen nicht, und wer gar nicht tippt, verfälscht
            nichts – die App lernt dann einfach nichts aus dieser Fahrt. Ausreißer bei der Gehzeit werden ignoriert.
          </Row>
          <Row icon={<Brain className="size-5" />} title="Was gelernt wurde">
            Siehst du in den Einstellungen unter „Deine echten Wartezeiten“ und „Was die App gelernt hat“. Alle Daten bleiben auf
            diesem Gerät.
          </Row>
        </Card>
      </section>

      <Link
        href="/trip"
        className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-accent text-[16px] font-semibold text-accent-text transition active:scale-[0.98]"
      >
        <Plus className="size-5" /> Startpunkt anlegen
      </Link>
    </div>
  );
}
