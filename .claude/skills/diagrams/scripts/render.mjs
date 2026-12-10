#!/usr/bin/env node
// Render a diagram HTML file to a 2x PNG in Frances's style, then check it.
//
//   node scripts/render.mjs <diagram.html> <out.png> [--fonts <dir>] [--preview] [--force]
//
// --fonts <dir>  Folder holding LatinaEssential-{Light,Medium,Bold,Heavy}.otf.
//                Also read from $LATINA_FONTS_DIR. Without it, an installed copy of
//                Latina Essential is used, and failing that Figtree (OFL).
// --preview      Also write <out>.preview.png: the diagram at phone width on
//                GitHub's light and dark backgrounds, side by side.
// --force        Write the PNG even when a check fails.
//
// The HTML file holds only the diagram markup (a single .diagram element) plus a
// <meta name="description"> with the alt text. This script adds the styles, the
// fonts, the Lucide icons (<i data-lucide="name"></i>) and company logos
// from Simple Icons (<i data-brand="slug"></i>).

import { createRequire } from "node:module";
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { dirname, resolve, join, basename } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL, fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const skillDir = resolve(here, "..");
const require = createRequire(import.meta.url);

// ---------- args ----------
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const positional = args.filter((a, i) => !a.startsWith("--") && !(args[i - 1] === "--fonts"));
const [input, output] = positional;
if (!input || !output) {
  console.error("usage: node scripts/render.mjs <diagram.html> <out.png> [--fonts <dir>] [--preview] [--force]");
  process.exit(2);
}
const fontsDir = opt("--fonts") || process.env.LATINA_FONTS_DIR;

// ---------- dependencies ----------
let chromium;
try {
  ({ chromium } = require("playwright"));
} catch {
  console.error("✗ Playwright is not installed. Run: npm i -g playwright && npx playwright install chromium");
  process.exit(2);
}
const lucideDir = (() => {
  try {
    return join(dirname(require.resolve("lucide-static/package.json")), "icons");
  } catch {
    console.error(`✗ Missing lucide-static. Run: npm ci --prefix "${skillDir}"`);
    process.exit(2);
  }
})();

// ---------- fonts ----------
const b64 = (path) => readFileSync(path).toString("base64");
const fontFaces = [];
const latinaWeights = { Light: 300, Medium: 500, Bold: 700, Heavy: 800 };
let latina = false;
if (fontsDir) {
  for (const [name, weight] of Object.entries(latinaWeights)) {
    const file = join(fontsDir, `LatinaEssential-${name}.otf`);
    if (!existsSync(file)) {
      console.error(`✗ ${file} not found. Fetch the fonts from the design system first (see SKILL.md).`);
      process.exit(2);
    }
    fontFaces.push(`@font-face{font-family:"Latina Essential";font-weight:${weight};src:url(data:font/otf;base64,${b64(file)}) format("opentype");}`);
  }
  latina = true;
} else {
  // No folder given: use Latina Essential if it is installed on this machine.
  for (const [name, weight] of Object.entries(latinaWeights)) {
    fontFaces.push(`@font-face{font-family:"Latina Essential";font-weight:${weight};src:local("LatinaEssential-${name}"),local("Latina Essential ${name}");}`);
  }
}
try {
  const figtree = dirname(require.resolve("@fontsource/figtree/package.json"));
  for (const w of [300, 500, 700, 800]) {
    fontFaces.push(`@font-face{font-family:"Figtree";font-weight:${w};src:url(data:font/woff2;base64,${b64(join(figtree, "files", `figtree-latin-${w}-normal.woff2`))}) format("woff2");}`);
  }
} catch {
  if (!latina) {
    console.error(`✗ No font available. Pass --fonts or run: npm ci --prefix "${skillDir}"`);
    process.exit(2);
  }
}

// ---------- build the page ----------
const inputPath = resolve(input);
let body = readFileSync(inputPath, "utf8");
const missingIcons = new Set();
body = body.replace(/<i\s+data-lucide="([a-z0-9-]+)"([^>]*)><\/i>/g, (_, name, rest) => {
  const file = join(lucideDir, `${name}.svg`);
  if (!existsSync(file)) {
    missingIcons.add(name);
    return "";
  }
  const svg = readFileSync(file, "utf8").replace(/<!--[\s\S]*?-->/g, "").trim();
  const cls = /class="([^"]*)"/.exec(rest)?.[1];
  return svg.replace('class="lucide', `aria-hidden="true" class="lucide${cls ? " " + cls : ""}`);
});
// Company and tool logos from Simple Icons (CC0): <i data-brand="vercel"></i>.
// One color (currentColor) by default; add data-color to use the brand's own hex.
const missingBrands = new Set();
let brands;
body = body.replace(/<i\s+data-brand="([a-z0-9.-]+)"([^>]*)><\/i>/g, (_, slug, rest) => {
  try {
    brands ??= Object.values(require("simple-icons"));
  } catch {
    console.error(`✗ Missing simple-icons. Run: npm ci --prefix "${skillDir}"`);
    process.exit(2);
  }
  const icon = brands.find((i) => i.slug === slug);
  if (!icon) {
    missingBrands.add(slug);
    return "";
  }
  const fill = /data-color/.test(rest) ? `#${icon.hex}` : "currentColor";
  return icon.svg
    .replace(/<title>[\s\S]*?<\/title>/, "")
    .replace('<svg role="img"', `<svg aria-hidden="true" class="lucide brand" fill="${fill}"`);
});
const css = readFileSync(join(skillDir, "assets", "diagram.css"), "utf8");
const page = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<base href="${pathToFileURL(dirname(inputPath) + "/").href}">
<style>${fontFaces.join("\n")}</style><style>${css}</style></head>
<body>${body}</body></html>`;

const work = mkdtempSync(join(tmpdir(), "diagram-"));
const pagePath = join(work, "page.html");
writeFileSync(pagePath, page);

// ---------- render ----------
const browser = await chromium.launch();
const problems = { fail: [], warn: [] };
try {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 1000 }, deviceScaleFactor: 2 });
  const tab = await ctx.newPage();
  await tab.goto(pathToFileURL(pagePath).href, { waitUntil: "load" });
  await tab.evaluate(() => document.fonts.ready);

  const report = await tab.evaluate(CHECKS);
  for (const name of missingIcons) problems.fail.push(`Unknown Lucide icon "${name}" (see lucide.dev/icons).`);
  for (const slug of missingBrands) problems.fail.push(`No Simple Icons logo "${slug}" (see simpleicons.org). Some brands, such as Slack and OpenAI, are not available: use a text pill or a local SVG instead.`);
  problems.fail.push(...report.fail);
  problems.warn.push(...report.warn);
  if (latina && !report.latinaUsed) problems.fail.push("Latina Essential did not load.");
  if (!report.latinaUsed) problems.warn.push("Rendered with the Figtree fallback. Pass --fonts for Latina Essential.");

  if (problems.fail.length && !flag("--force")) {
    printReport(report, problems);
    process.exitCode = 1;
  } else {
    const card = tab.locator(".diagram").first();
    await card.screenshot({ path: output, omitBackground: true });
    if (flag("--preview")) await writePreview(ctx, output);
    printReport(report, problems);
    console.log(`✓ Wrote ${output}${flag("--preview") ? ` and ${previewPath(output)}` : ""}`);
  }
} finally {
  await browser.close();
  rmSync(work, { recursive: true, force: true });
}

function previewPath(out) {
  return out.replace(/\.png$/i, "") + ".preview.png";
}

// Phone-width preview on GitHub's light and dark page colors.
async function writePreview(ctx, out) {
  const src = `data:image/png;base64,${b64(out)}`;
  const tab = await ctx.newPage();
  await tab.setViewportSize({ width: 860, height: 100 });
  await tab.setContent(`<html><body style="margin:0;display:flex;font:500 14px system-ui">
    <div style="background:#ffffff;color:#1f2328;padding:24px 20px;width:430px">
      <p style="margin:0 0 12px">GitHub light · 390px phone</p><img src="${src}" style="width:390px;display:block"></div>
    <div style="background:#0d1117;color:#e6edf3;padding:24px 20px;width:430px">
      <p style="margin:0 0 12px">GitHub dark · 390px phone</p><img src="${src}" style="width:390px;display:block"></div>
  </body></html>`);
  await tab.screenshot({ path: previewPath(out), fullPage: true });
}

function printReport(report, { fail, warn }) {
  console.log(`Font: ${report.latinaUsed ? "Latina Essential" : "Figtree (free fallback)"}`);
  console.log(`Size: ${report.width}×${report.height} CSS px, ${report.width * 2}×${report.height * 2} PNG`);
  console.log(`Smallest text: ${report.minFont}px`);
  for (const f of fail) console.log(`✗ ${f}`);
  for (const w of warn) console.log(`! ${w}`);
  if (report.alt) {
    console.log("\nAlt text:\n" + report.alt);
    console.log(`\nMarkdown:\n<img src="${basename(output)}" alt="${report.alt.replace(/"/g, "&quot;")}" width="900">`);
  }
}

// ---------- checks, run inside the page ----------
function CHECKS() {
  const fail = [];
  const warn = [];
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return { r, g, b, a };
  };
  const lum = ({ r, g, b }) => {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const blend = (top, under) => ({
    r: top.r * top.a + under.r * (1 - top.a),
    g: top.g * top.a + under.g * (1 - top.a),
    b: top.b * top.a + under.b * (1 - top.a),
    a: 1,
  });
  // Effective background: blend translucent layers down to the first opaque one.
  const bgOf = (el) => {
    const layers = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const c = parse(getComputedStyle(n).backgroundColor);
      if (c && c.a > 0) {
        layers.push(c);
        if (c.a >= 1) break;
      }
    }
    let color = { r: 246, g: 242, b: 240, a: 1 }; // bg-warm
    for (const layer of layers.reverse()) color = layer.a >= 1 ? layer : blend(layer, color);
    return color;
  };
  const label = (el, text) => `"${text.slice(0, 40)}${text.length > 40 ? "…" : ""}"`;

  const root = document.querySelector(".diagram");
  if (!root) return { fail: ["No .diagram element found."], warn, width: 0, height: 0, minFont: 0, latinaUsed: false, alt: "" };
  if (document.querySelectorAll(".diagram").length > 1) warn.push("More than one .diagram: only the first is rendered.");

  let minFont = Infinity;
  const emojiRe = /\p{Extended_Pictographic}/gu;
  const envRe = /\b[A-Z][A-Z0-9]*_[A-Z0-9_]{2,}\b/;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    const text = t.textContent.trim();
    const el = t.parentElement;
    if (!text || seen.has(el)) continue;
    seen.add(el);
    const s = getComputedStyle(el);
    const size = parseFloat(s.fontSize);
    minFont = Math.min(minFont, size);
    if (size < 18) fail.push(`Text under 18px (${size}px), unreadable on a phone: ${label(el, text)}`);
    else if (size < 20) warn.push(`Text at ${size}px; prefer 20px+: ${label(el, text)}`);

    const fg = parse(s.color);
    const bg = bgOf(el);
    const fgFlat = fg.a < 1 ? blend(fg, bg) : fg;
    const [hi, lo] = [lum(fgFlat), lum(bg)].sort((a, b) => b - a);
    const ratio = (hi + 0.05) / (lo + 0.05);
    if (ratio < 4.5) fail.push(`Contrast ${ratio.toFixed(1)}:1 (needs 4.5:1): ${label(el, text)}`);

    if (text.includes("!") && !el.closest(".terminal, .env, code")) fail.push(`Exclamation mark (voice rule): ${label(el, text)}`);
    const emoji = text.match(emojiRe) || [];
    if (emoji.length > 1) warn.push(`More than one emoji on a line: ${label(el, text)}`);
    if (emoji.length === 1 && !new RegExp(`${emoji[0]}\\s*$`, "u").test(text)) warn.push(`Emoji only as end-of-line punctuation: ${label(el, text)}`);

    if (envRe.test(text) && !el.closest(".terminal")) {
      const row = el.closest(".env-row");
      if (!row || !row.querySelector(".tag-confidential, .tag-config")) fail.push(`Env var without a confidential/config tag: ${label(el, text)}`);
    }
    if (el.scrollWidth > el.clientWidth + 1 && s.overflow !== "visible") warn.push(`Text is clipped: ${label(el, text)}`);
  }

  const rootBox = root.getBoundingClientRect();
  for (const el of root.querySelectorAll("*")) {
    const b = el.getBoundingClientRect();
    if (b.width && (b.right > rootBox.right + 1 || b.left < rootBox.left - 1)) {
      warn.push(`Element spills past the card edge: <${el.tagName.toLowerCase()} class="${el.className?.baseVal ?? el.className}">`);
      break;
    }
  }
  for (const img of root.querySelectorAll("img")) {
    if (/laptop/i.test(img.getAttribute("src") || "")) fail.push("The laptop memoji shows an Apple logo. Use memoji-smile instead.");
    if (!img.complete || !img.naturalWidth) fail.push(`Image did not load: ${img.getAttribute("src")}`);
  }
  if (rootBox.width > 1000) warn.push(`Card is ${rootBox.width}px wide. Keep it near 900px so it reads on a phone.`);
  if (rootBox.height / rootBox.width < 0.5) warn.push("Very wide and short. Vertical layouts read better on phones.");

  const alt = document.querySelector('meta[name="description"]')?.content?.trim() || "";
  if (!alt) fail.push('Missing alt text: add <meta name="description" content="..."> to the HTML.');
  else if (alt.length < 120) warn.push("Alt text is short. Describe every step, not just the topic.");

  const latinaUsed = document.fonts.check('700 24px "Latina Essential"') &&
    [...document.fonts].some((f) => f.family.replace(/"/g, "") === "Latina Essential" && f.status === "loaded");

  return { fail: [...new Set(fail)], warn: [...new Set(warn)], width: Math.round(rootBox.width), height: Math.round(rootBox.height), minFont, latinaUsed, alt };
}
