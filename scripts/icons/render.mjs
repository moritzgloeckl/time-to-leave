// Renders scripts/icons/icon.svg to the PNG icons in public/. Run: node scripts/icons/render.mjs
// (once before: npx playwright install chromium)
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const dir = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(dir, "../../public");
const svg = readFileSync(path.join(dir, "icon.svg"), "utf8");
// [file, size, inner scale] – maskable icons keep the artwork inside the 80% safe zone.
const targets = [
  ["apple-touch-icon.png", 180, 1],
  ["icon-192.png", 192, 1],
  ["icon-512.png", 512, 1],
  ["icon-maskable-512.png", 512, 0.82],
  ["favicon-32.png", 32, 1],
];
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [file, size, scale] of targets) {
  await page.setViewportSize({ width: size, height: size });
  // The outer div paints the background, so drop the SVG one (avoids a visible seam when scaled).
  const inner = svg.replace("<svg ", `<svg width="${size}" height="${size}" `).replace(/<rect [^>]*\/>/, "");
  // Background fills the whole canvas; artwork is scaled around the centre for maskable.
  const html = `<html><body style="margin:0;background:#c40d18">
    <div style="width:${size}px;height:${size}px;overflow:hidden;background:linear-gradient(#e8202a,#c40d18)">
      <div style="transform:scale(${scale});transform-origin:50% 50%">${inner}</div></div></body></html>`;
  await page.setContent(html);
  await page.screenshot({ path: path.join(out, file), omitBackground: false });
  console.log("wrote", file);
}
await browser.close();
