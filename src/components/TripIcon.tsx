import { Briefcase, Coffee, Dumbbell, GraduationCap, Heart, Home, MapPin, ShoppingBag, Star, type LucideIcon } from "lucide-react";
import type { TripIcon as TripIconName } from "@/lib/types";
import { cn } from "@/lib/utils";

export const TRIP_ICONS: Record<TripIconName, { icon: LucideIcon; label: string }> = {
  home: { icon: Home, label: "Zuhause" },
  work: { icon: Briefcase, label: "Arbeit" },
  school: { icon: GraduationCap, label: "Schule" },
  gym: { icon: Dumbbell, label: "Training" },
  heart: { icon: Heart, label: "Liebste" },
  star: { icon: Star, label: "Favorit" },
  shop: { icon: ShoppingBag, label: "Einkaufen" },
  coffee: { icon: Coffee, label: "Café" },
  pin: { icon: MapPin, label: "Ort" },
};

export function TripIcon({ icon, className }: { icon: TripIconName; className?: string }) {
  const Icon = TRIP_ICONS[icon]?.icon ?? MapPin;
  return (
    <span className={cn("inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-text", className)}>
      <Icon className="size-[18px]" strokeWidth={2.2} aria-hidden />
    </span>
  );
}
