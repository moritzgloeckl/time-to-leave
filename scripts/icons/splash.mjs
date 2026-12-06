// Renders iPhone launch screens (apple-touch-startup-image) to public/splash/. Run: node scripts/icons/splash.mjs
// (once before: npx playwright install chromium)
// Prints the matching <link> media queries, used in src/app/splash.ts.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const dir = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(dir, "../../public/splash");
mkdirSync(out, { recursive: true });
const svg = readFileSync(path.join(dir, "icon.svg"), "utf8").replace(/<rect [^>]*\/>/, "");

// iPhone screens in CSS points and pixel ratio (SE up to 16 Pro Max).
export const DEVICES = [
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
const THEMES = { light: { bg: "#f3f4f7", text: "#14161b" }, dark: { bg: "#090b0f", text: "#f2f3f5" } };

const browser = await chromium.launch();
for (const [w, h, dpr] of DEVICES) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  for (const [name, t] of Object.entries(THEMES)) {
    const tile = 96;
    await page.setContent(`<html><body style="margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;background:${t.bg};font-family:-apple-system,system-ui,sans-serif">
      <div style="width:${tile}px;height:${tile}px;border-radius:22px;overflow:hidden;background:linear-gradient(#e8202a,#c40d18);box-shadow:0 8px 24px rgba(200,16,27,.25)">
        ${svg.replace("<svg ", `<svg width="${tile}" height="${tile}" `)}</div>
      <div style="font-size:20px;font-weight:700;letter-spacing:-.01em;color:${t.text}">Time to Leave</div></body></html>`);
    const file = `${w * dpr}x${h * dpr}-${name}.png`;
    await page.screenshot({ path: path.join(out, file) });
    console.log("wrote", file);
  }
  await page.close();
}
await browser.close();
