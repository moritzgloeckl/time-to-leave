import { cn } from "@/lib/utils";

/** Brand colour of the logo tile (Wiener Linien red), kept separate from the "hurry" red. */
const TILE = "linear-gradient(#e8202a, #c40d18)";

/** The app's mark: a classic Vienna tram with a clock. Same drawing as the home-screen icon. */
export function TramClock({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.25}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <g transform="translate(12 12) scale(0.93) translate(-12.4 -11.6)">
        <path d="M9.6 2.4h4.8M12 5.4V4.1M12 4.1 10.4 2.4M12 4.1l1.6-1.7" />
        <path d="M5 7V6.1c0-.4.3-.7.7-.7h12.6c.4 0 .7.3.7.7V7" />
        <rect x="2.6" y="7" width="18.8" height="9.6" rx="1.9" />
        <rect x="4.3" y="8.7" width="4" height="3" rx=".6" />
        <rect x="10" y="8.7" width="4" height="3" rx=".6" />
        <rect x="15.7" y="8.7" width="4" height="3" rx=".6" />
        <path d="M2.6 13.5h18.8" />
        <circle cx="7" cy="18.3" r="1.15" />
        <circle cx="17" cy="18.3" r="1.15" />
        <path d="M1.6 20.4h20.8" />
        <circle cx="20.3" cy="4.3" r="4.1" fill="#d9141e" stroke="none" />
        <circle cx="20.3" cy="4.3" r="3" />
        <path d="M20.3 4.3V2.6M20.3 4.3l1.2.7" />
      </g>
    </svg>
  );
}

/** The logo on its red tile, sized by `className` (e.g. "size-8 rounded-[10px]"). */
export function AppLogo({ className, iconClassName }: { className?: string; iconClassName?: string }) {
  return (
    <span className={cn("inline-flex items-center justify-center text-white", className)} style={{ background: TILE }}>
      <TramClock className={iconClassName} />
    </span>
  );
}
