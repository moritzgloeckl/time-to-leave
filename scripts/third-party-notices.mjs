// Writes public/third-party-notices.txt: the licenses of the libraries and fonts the app ships.
// Runs before `npm run dev` and `npm run build`. Run by hand: node scripts/third-party-notices.mjs
import { execSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "public/third-party-notices.txt");
// Dev dependencies whose output still reaches the browser (Tailwind's generated CSS).
const EXTRA_DEV = ["tailwindcss"];
const FONTS = [{ name: "Geist and Geist Mono fonts", url: "https://github.com/vercel/geist-font", file: "scripts/licenses/Geist-OFL.txt" }];

function productionPackageDirs() {
  let stdout;
  try {
    stdout = execSync("npm ls --omit=dev --all --parseable", { cwd: root, stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 26 });
  } catch (err) {
    // npm ls exits non-zero for e.g. missing optional packages but still prints the tree.
    stdout = err.stdout;
  }
  const dirs = String(stdout).trim().split("\n").slice(1);
  return [...dirs, ...EXTRA_DEV.map((name) => path.join(root, "node_modules", name))].filter((d) => existsSync(path.join(d, "package.json")));
}

function licenseOf(pkg) {
  if (typeof pkg.license === "string") return pkg.license;
  if (pkg.license?.type) return pkg.license.type;
  if (Array.isArray(pkg.licenses)) return pkg.licenses.map((l) => l.type ?? l).join(" OR ");
  return "unknown";
}

function sourceOf(pkg) {
  const repo = typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url;
  return (pkg.homepage || repo || `https://www.npmjs.com/package/${pkg.name}`).replace(/^git\+/, "").replace(/\.git$/, "");
}

/** LICENSE / COPYING / NOTICE files shipped with the package (Apache-2.0 asks to pass NOTICE files on). */
function licenseTexts(dir) {
  return readdirSync(dir)
    .filter((f) => /^(licen[cs]e|copying|notice)([.-]|$)/i.test(f))
    .sort()
    .map((f) => readFileSync(path.join(dir, f), "utf8").trim());
}

const seen = new Map();
for (const dir of productionPackageDirs()) {
  const pkg = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8"));
  const id = `${pkg.name} ${pkg.version}`;
  if (seen.has(id)) continue;
  const texts = licenseTexts(dir);
  seen.set(id, { title: `${id} (${licenseOf(pkg)})`, source: sourceOf(pkg), text: texts.join("\n\n") || `Licensed under ${licenseOf(pkg)}. The package contains no license file.` });
}
const entries = [...seen.values()].sort((a, b) => a.title.localeCompare(b.title));
for (const f of FONTS) entries.push({ title: `${f.name} (OFL-1.1)`, source: f.url, text: readFileSync(path.join(root, f.file), "utf8").trim() });

const rule = "-".repeat(80);
const body = entries.map((e) => `${rule}\n${e.title}\n${e.source}\n\n${e.text}\n`).join("\n");
writeFileSync(
  out,
  `Time to Leave – third-party software\n\nThe app is MIT-licensed (see LICENSE in the source repository). It includes the\nfollowing open-source software and fonts, under their own licenses:\n\n${body}`,
);
console.log(`wrote ${path.relative(root, out)} (${entries.length} entries)`);
