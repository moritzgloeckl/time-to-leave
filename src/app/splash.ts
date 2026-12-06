/** iPhone launch screens, rendered by scripts/icons/splash.mjs (CSS points and pixel ratio). */
const DEVICES: [number, number, number][] = [
  [375, 667, 2],
  [375, 812, 3],
  [414, 896, 2],
  [414, 896, 3],
  [390, 844, 3],
  [428, 926, 3],
  [393, 852, 3],
  [430, 932, 3],
  [402, 874, 3],
  [440, 956, 3],
];

export const startupImages = DEVICES.flatMap(([w, h, dpr]) =>
  (["light", "dark"] as const).map((theme) => ({
    url: `/splash/${w * dpr}x${h * dpr}-${theme}.png`,
    media:
      `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${dpr}) ` +
      `and (orientation: portrait) and (prefers-color-scheme: ${theme})`,
  })),
);
