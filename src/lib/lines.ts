export type LineKind = "metro" | "tram" | "bus" | "night" | "regional";

/** Infer the kind of a Wiener Linien line from its public name (U2, 13A, N25, D, WLB …). */
export function lineKind(name: string): LineKind {
  const n = name.trim().toUpperCase();
  if (/^U\d/.test(n)) return "metro";
  if (/^N\d/.test(n)) return "night";
  if (n === "WLB" || n.startsWith("VOR")) return "regional";
  if (/^\d+[A-Z]$/.test(n)) return "bus";
  return "tram";
}

const METRO_COLORS: Record<string, string> = {
  U1: "#E3000F",
  U2: "#A862A4",
  U3: "#EF7C00",
  U4: "#00963F",
  U5: "#28A6A6",
  U6: "#9D6830",
};

export interface LineStyle {
  bg: string;
  fg: string;
  shape: "square" | "rounded" | "pill";
}

export function lineStyle(name: string): LineStyle {
  const kind = lineKind(name);
  switch (kind) {
    case "metro":
      return { bg: METRO_COLORS[name.toUpperCase()] ?? "#5B6170", fg: "#fff", shape: "square" };
    case "tram":
      return { bg: "#C8102E", fg: "#fff", shape: "rounded" };
    case "bus":
      return { bg: "#1F3B73", fg: "#fff", shape: "pill" };
    case "night":
      return { bg: "#141B33", fg: "#F7C948", shape: "pill" };
    case "regional":
      return { bg: "#0067B1", fg: "#fff", shape: "rounded" };
  }
}

export function kindLabel(kind: LineKind): string {
  return { metro: "U-Bahn", tram: "Bim", bus: "Bus", night: "Nightline", regional: "Regional" }[kind];
}
