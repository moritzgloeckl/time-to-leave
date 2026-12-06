import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("rounded-3xl border border-line bg-surface shadow-card", className)}>{children}</div>;
}

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

export function Button({
  variant = "secondary",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  const variants: Record<ButtonVariant, string> = {
    primary: "bg-accent text-accent-text hover:brightness-110",
    secondary: "bg-surface-2 text-text hover:bg-surface-3",
    ghost: "text-muted hover:bg-surface-2 hover:text-text",
    danger: "bg-hurry-bg text-hurry hover:brightness-95",
  };
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-11 items-center justify-center gap-2 rounded-2xl px-4 text-[15px] font-semibold transition active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40",
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}

export function IconButton({ className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { "aria-label": string }) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex size-10 items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-text active:scale-95",
        className,
      )}
      {...props}
    />
  );
}

export function PageHeader({ title, back = "/", right }: { title: string; back?: string; right?: ReactNode }) {
  return (
    <header className="safe-top sticky top-0 z-20 -mx-4 mb-2 flex items-center gap-1 bg-bg/85 px-2 pb-2 backdrop-blur-xl">
      <Link
        href={back}
        aria-label="Zurück"
        className="inline-flex size-10 items-center justify-center rounded-full text-text transition hover:bg-surface-2"
      >
        <ChevronLeft className="size-6" />
      </Link>
      <h1 className="flex-1 truncate text-[17px] font-semibold">{title}</h1>
      {right}
    </header>
  );
}

export function SectionTitle({ children, className }: { children: ReactNode; className?: string }) {
  return <h2 className={cn("mb-2 px-1 text-[13px] font-semibold uppercase tracking-wide text-faint", className)}>{children}</h2>;
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-2xl bg-surface-2 p-1">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-9 flex-1 rounded-xl text-[14px] font-semibold transition",
            o.value === value ? "bg-surface text-text shadow-card" : "text-muted hover:text-text",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Stepper({
  value,
  onChange,
  min = 0,
  max = 60,
  suffix,
  label,
  step = 1,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  label: string;
}) {
  return (
    <div className="inline-flex items-center rounded-2xl bg-surface-2 p-1" aria-label={label} role="group">
      <button
        type="button"
        aria-label={`Decrease ${label}`}
        onClick={() => onChange(Math.max(min, Math.round((value - step) / step) * step))}
        className="size-9 rounded-xl text-xl font-semibold text-muted transition hover:bg-surface hover:text-text disabled:opacity-30"
        disabled={value <= min}
      >
        −
      </button>
      <span className="tabular min-w-16 text-center text-[15px] font-semibold" aria-live="polite">
        {Number.isInteger(value) ? value : value.toFixed(1)}
        {suffix ? <span className="ml-0.5 text-muted">{suffix}</span> : null}
      </span>
      <button
        type="button"
        aria-label={`Increase ${label}`}
        onClick={() => onChange(Math.min(max, Math.round((value + step) / step) * step))}
        className="size-9 rounded-xl text-xl font-semibold text-muted transition hover:bg-surface hover:text-text disabled:opacity-30"
        disabled={value >= max}
      >
        +
      </button>
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn("relative h-7 w-12 shrink-0 rounded-full transition", checked ? "bg-go" : "bg-surface-3")}
    >
      <span
        className={cn(
          "absolute top-0.5 size-6 rounded-full bg-white shadow transition-all",
          checked ? "left-[calc(100%-1.625rem)]" : "left-0.5",
        )}
      />
    </button>
  );
}
