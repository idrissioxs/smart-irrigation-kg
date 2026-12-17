// Renders all transparent overlays (PNG) for the demo video with headless Edge (Playwright
// from demo-video/tools, no new dependencies). Output: demo-video/04-motion/overlays/.
// Usage (from anywhere):  node demo-video/04-motion/overlays/_build/render_overlays.js
const fs = require("fs");
const path = require("path");
const cp = require("child_process");
const { chromium } = require(path.resolve(__dirname, "../../../tools/node_modules/playwright"));
const { PLAN } = require("./plan");
const { byId, camAt, highlights } = require("./geom");

const OV = path.resolve(__dirname, "..");
const TMP = path.join(__dirname, "_tmp");
fs.mkdirSync(TMP, { recursive: true });

// ---- style ---------------------------------------------------------------
const ACCENT = "#14B8A6";       // teal 500: the single accent ("water and field")
const ACCENT_LIGHT = "#5EEAD4"; // teal 300: accent on dark backgrounds
const INK = "rgba(7, 27, 21, 0.88)"; // dark brand-green plate
const FONT = `"Segoe UI", "Segoe UI Variable Text", Arial, sans-serif`;
const MONO = `"Cascadia Mono", Consolas, "Courier New", monospace`;

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");

const BASE_CSS = `
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { background: transparent; font-family: ${FONT}; -webkit-font-smoothing: antialiased; }
#wrap { display: inline-block; padding: 28px 34px 40px 34px; }
.chip { position: relative; display: inline-block; background: ${INK}; color: #fff; border-radius: 16px;
  padding: 16px 26px 17px 32px; box-shadow: 0 10px 28px rgba(0,0,0,.30), 0 0 0 1px rgba(94,234,212,.18) inset; }
.chip::before { content: ""; position: absolute; left: 0; top: 14px; bottom: 14px; width: 6px; border-radius: 0 4px 4px 0; background: ${ACCENT}; }
.kicker { font-size: 18px; font-weight: 700; letter-spacing: .10em; text-transform: uppercase; color: ${ACCENT_LIGHT}; margin-bottom: 4px; }
.title { font-size: 36px; font-weight: 600; line-height: 1.18; letter-spacing: -.005em; }
.title.mono { font-family: ${MONO}; font-size: 33px; font-weight: 600; color: ${ACCENT_LIGHT}; }
.body { font-size: 26px; font-weight: 400; line-height: 1.25; color: #E3F2EE; margin-top: 6px; }
.foot { font-size: 20px; font-weight: 400; color: #A7CFC4; margin-top: 7px; }
.chip.small { padding: 10px 20px 11px 26px; border-radius: 12px; }
.chip.small .foot { margin-top: 0; font-size: 21px; }
.narrow .title { font-size: 31px; } .narrow .body { font-size: 23px; }
.pill { display: inline-flex; align-items: center; gap: 12px; background: ${INK}; color: #fff; border-radius: 999px;
  padding: 11px 22px 12px 18px; font-size: 22px; font-weight: 600; box-shadow: 0 6px 20px rgba(0,0,0,.28), 0 0 0 1px rgba(94,234,212,.22) inset; }
.pill .dot { width: 12px; height: 12px; border-radius: 50%; background: ${ACCENT}; box-shadow: 0 0 0 4px rgba(20,184,166,.28); flex: none; }
.pill.plate { font-weight: 500; font-size: 21px; }
.pill.plate.narrow { border-radius: 18px; align-items: flex-start; max-width: 430px; line-height: 1.28; padding: 12px 20px 13px 18px; }
.pill.plate.narrow .dot { margin-top: 8px; }
`;

let page;
async function renderHtml(file, html, opts = {}) {
  const vw = opts.w || 1920, vh = opts.h || 1080;
  await page.setViewportSize({ width: vw, height: vh });
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${BASE_CSS}${opts.css || ""}</style></head><body>${html}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  const out = path.join(opts.dir || OV, file);
  if (opts.full) {
    await page.screenshot({ path: out, omitBackground: !opts.opaque, clip: { x: 0, y: 0, width: vw, height: vh } });
    return { file, w: vw, h: vh };
  }
  const el = page.locator("#wrap");
  const bb = await el.boundingBox();
  await el.screenshot({ path: out, omitBackground: true });
  return { file, w: Math.round(bb.width), h: Math.round(bb.height), pad: { l: 34, t: 28, r: 34, b: 40 } };
}

function chipHtml(c, narrow) {
  const small = !c.title && !c.kicker && !c.body && c.foot;
  let h = `<div id="wrap"><div class="chip${small ? " small" : ""}${narrow ? " narrow" : ""}">`;
  if (c.kicker) h += `<div class="kicker">${esc(c.kicker)}</div>`;
  if (c.title) h += `<div class="title${c.mono ? " mono" : ""}">${esc(c.title)}</div>`;
  if (c.body) h += `<div class="body">${esc(c.body)}</div>`;
  if (c.foot) h += `<div class="foot">${esc(c.foot)}</div>`;
  return h + `</div></div>`;
}

// ring around a real UI element, drawn in SOURCE space (3840x2160 = CSS x2) so it tracks the camera.
async function renderRing(file, srcW, srcH, k, style) {
  const stroke = 4 * k, radius = 12 * k, glow = 18 * k, m = Math.ceil(glow * 1.6);
  const W = Math.ceil(srcW + 2 * m), H = Math.ceil(srcH + 2 * m);
  const html = `<div style="position:absolute;left:${m}px;top:${m}px;width:${srcW}px;height:${srcH}px;border:${stroke}px solid ${ACCENT};
    border-radius:${radius}px;box-shadow:0 0 ${glow}px ${glow * 0.25}px rgba(20,184,166,.55), inset 0 0 ${glow * 0.6}px rgba(20,184,166,.20);
    ${style === "title_only" ? "" : ""}"></div>`;
  await page.setViewportSize({ width: W, height: H });
  await page.setContent(`<!doctype html><html><head><style>html,body{background:transparent;margin:0}</style></head><body>${html}</body></html>`);
  await page.screenshot({ path: path.join(OV, file), omitBackground: true, clip: { x: 0, y: 0, width: W, height: H } });
  return { file, w: W, h: H, m };
}

(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  const ctx = await browser.newContext({ deviceScaleFactor: 1 });
  page = await ctx.newPage();
  const manifest = { caps: {}, rings: {}, misc: {} };

  // ---- persistent plates -------------------------------------------------
  manifest.misc.badge = await renderHtml("badge.png", `<div id="wrap"><div class="pill"><span class="dot"></span>Демо-данные · симуляция датчиков</div></div>`);
  manifest.misc.banner_plate = await renderHtml("banner_plate.png", `<div id="wrap"><div class="pill plate"><span class="dot"></span>Демо-режим: датчики симулированы, погода — синтетическая летняя.</div></div>`);
  manifest.misc.banner_plate_narrow = await renderHtml("banner_plate_narrow.png", `<div id="wrap"><div class="pill plate narrow"><span class="dot"></span><span>Демо-режим: датчики симулированы, погода — синтетическая летняя.</span></div></div>`);

  // ---- S01 title ---------------------------------------------------------
  manifest.misc.title = await renderHtml("title.png", `<div id="wrap"><div style="color:#fff;font-weight:700;font-size:54px;line-height:1.1;text-align:right;letter-spacing:-.01em;text-shadow:0 4px 24px rgba(0,0,0,.45)">
    Когда поливать?<br><span style="color:${ACCENT_LIGHT}">Сколько воды?</span></div>
    <div style="margin:14px 0 0 auto;width:110px;height:6px;border-radius:3px;background:${ACCENT}"></div></div>`);

  // ---- end card (S19/S20) layers: full-frame 1920x1080 transparent ---------
  const endCss = `.c{position:absolute;left:0;right:0;text-align:center;color:#fff}`;
  const endTitle = `<div class="c" style="top:356px;font-size:112px;font-weight:700;letter-spacing:-.015em;text-shadow:0 6px 30px rgba(0,0,0,.35)">Smart Irrigation KG</div>`;
  const endSlogan = `<div class="c" style="top:516px;font-size:52px;font-weight:500;color:#EAF6F2;text-shadow:0 4px 20px rgba(0,0,0,.35)">Каждая капля воды — <span style="color:${ACCENT_LIGHT};font-weight:600">точно в корни</span></div>`;
  const endChip = `<div class="c" style="top:640px"><span style="display:inline-block;padding:12px 30px 14px;border-radius:999px;border:2px solid ${ACCENT};color:#DFF7F1;font-size:30px;font-weight:600;background:rgba(20,184,166,.10)">Рабочий MVP · проверен локально</span></div>`;
  const endBg = `<div style="position:absolute;inset:0;background:radial-gradient(1200px 700px at 30% 20%, #1f613e 0%, rgba(31,97,62,0) 60%),
      radial-gradient(900px 600px at 85% 90%, rgba(20,184,166,.28) 0%, rgba(20,184,166,0) 60%), linear-gradient(160deg,#0f2f21 0%,#0b2318 55%,#071a12 100%)"></div>
    <div style="position:absolute;left:50%;top:612px;width:160px;height:4px;margin-left:-80px;border-radius:2px;background:${ACCENT};opacity:.9"></div>`;
  manifest.misc.end_bg = await renderHtml("end_bg.png", endBg, { full: true, opaque: true, css: endCss });
  manifest.misc.end_title = await renderHtml("end_title.png", endTitle, { full: true, css: endCss });
  manifest.misc.end_slogan = await renderHtml("end_slogan.png", endSlogan, { full: true, css: endCss });
  manifest.misc.end_chip = await renderHtml("end_chip.png", endChip, { full: true, css: endCss });
  manifest.misc.end = await renderHtml("end.png", endBg + endTitle + endSlogan + endChip, { full: true, opaque: true, css: endCss });

  // ---- phone frame for S15B/S16 (source space 3840x2160) ------------------
  // screen 416x900 at (752,90) in the 1920x1080 frame -> x2 = 832x1800 at (1504,180)
  const phBg = `<div style="position:absolute;inset:0;background:radial-gradient(1500px 1100px at 50% 45%, #1f613e 0%, rgba(31,97,62,0) 70%),
      radial-gradient(1200px 800px at 90% 100%, rgba(20,184,166,.22) 0%, rgba(20,184,166,0) 60%), linear-gradient(160deg,#0f2f21 0%,#0b2318 60%,#071a12 100%)"></div>`;
  manifest.misc.phone_bg = await renderHtml("phone_bg.png", phBg, { full: true, opaque: true, w: 3840, h: 2160 });
  const B = 30; // bezel thickness (source px)
  /* bezel: SVG with a rounded hole for the screen */
  const phBezelUnused = `<div style="position:absolute;left:${1504 - B}px;top:${180 - B}px;width:${832 + 2 * B}px;height:${1800 + 2 * B}px;border-radius:${64 + B}px;
      border:${B}px solid #0a1310;box-shadow:0 0 0 3px rgba(94,234,212,.35), 0 40px 120px rgba(0,0,0,.55);"></div>
    <div style="position:absolute;left:${1504 - 2}px;top:${180 - 2}px;width:${832 + 4}px;height:${1800 + 4}px;border-radius:66px;box-shadow:0 0 0 60px #0a1310;clip-path:inset(0 round 66px);"></div>`;
  // second div paints the rounded screen corners with bezel colour (clip keeps the hole transparent)
  manifest.misc.phone_bezel = await renderHtml("phone_bezel.png",
    `<svg width="3840" height="2160" style="position:absolute;left:0;top:0">
      <defs><mask id="hole"><rect width="3840" height="2160" fill="white"/><rect x="1504" y="180" width="832" height="1800" rx="60" fill="black"/></mask></defs>
      <rect x="${1504 - B}" y="${180 - B}" width="${832 + 2 * B}" height="${1800 + 2 * B}" rx="${60 + B}" fill="#0a1310" mask="url(#hole)"/>
      <rect x="${1504 - B - 1.5}" y="${180 - B - 1.5}" width="${832 + 2 * B + 3}" height="${1800 + 2 * B + 3}" rx="${60 + B + 1.5}" fill="none" stroke="rgba(94,234,212,.45)" stroke-width="3"/>
      <rect x="${1920 - 70}" y="${180 + 22}" width="140" height="10" rx="5" fill="#1a2420" />
    </svg>`, { full: true, w: 3840, h: 2160 });
  void phBezelUnused;

  // ---- click ripple (output space) -> click.mov (PNG codec, RGBA), drag dot --------------------
  const NF = 18, S = 150;
  for (let i = 0; i < NF; i++) {
    const p = i / (NF - 1);
    const r = 14 + 52 * (1 - Math.pow(1 - p, 2));
    const ra = (1 - p) * 0.95;
    const da = p < 0.45 ? 0.95 : Math.max(0, 0.95 * (1 - (p - 0.45) / 0.55));
    const dr = 15 - 4 * p;
    const html = `<svg width="${S}" height="${S}"><circle cx="${S / 2}" cy="${S / 2}" r="${r}" fill="none" stroke="${ACCENT}" stroke-opacity="${ra}" stroke-width="5"/>
      <circle cx="${S / 2}" cy="${S / 2}" r="${dr + 5}" fill="#ffffff" fill-opacity="${da * 0.9}"/>
      <circle cx="${S / 2}" cy="${S / 2}" r="${dr}" fill="${ACCENT}" fill-opacity="${da}"/></svg>`;
    await renderHtml(`click_${String(i).padStart(2, "0")}.png`, html, { full: true, w: S, h: S, dir: TMP });
  }
  cp.execFileSync("ffmpeg", ["-v", "error", "-y", "-framerate", "30", "-i", path.join(TMP, "click_%02d.png"), "-c:v", "png", "-pix_fmt", "rgba", path.join(OV, "click.mov")]);
  manifest.misc.click = { file: "click.mov", w: S, h: S, frames: NF };
  manifest.misc.drag_dot = await renderHtml("drag_dot.png", `<svg width="${S}" height="${S}"><circle cx="${S / 2}" cy="${S / 2}" r="26" fill="${ACCENT}" fill-opacity=".22"/>
    <circle cx="${S / 2}" cy="${S / 2}" r="16" fill="#fff" fill-opacity=".9"/><circle cx="${S / 2}" cy="${S / 2}" r="11" fill="${ACCENT}"/></svg>`, { full: true, w: S, h: S });

  // ---- captions + rings per shot -------------------------------------------
  for (const [id, p] of Object.entries(PLAN)) {
    for (const c of p.caps || []) {
      if (!c.chip) continue;
      manifest.caps[`${id}_${c.id}`] = await renderHtml(`cap_${id}_${c.id}.png`, chipHtml(c.chip, c.narrow));
    }
    const s = byId[id];
    const hls = highlights(id);
    for (let i = 0; i < hls.length; i++) {
      const h = hls[i];
      const tl = h.t - s.start;
      const c = p.cam || {};
      const tRef = c.static ? 0 : Math.max(tl, (c.t0 || 0) + (c.d || 0));
      const cw = camAt(id, tRef)[2];
      const k = (2 * cw) / 1920; // source px per output px
      const padOut = h.style === "title_only" ? 7 : 9;
      const pad = padOut * k;
      const rx = h.x * 2 - pad, ry = h.y * 2 - pad, rw = h.w * 2 + 2 * pad, rh = h.h * 2 + 2 * pad;
      const r = await renderRing(`hl_${id}_${i + 1}.png`, rw, rh, k, h.style);
      manifest.rings[`${id}_${i + 1}`] = { ...r, x: Math.round(rx - r.m), y: Math.round(ry - r.m), t0: +tl.toFixed(3) };
    }
  }
  fs.writeFileSync(path.join(__dirname, "manifest.json"), JSON.stringify(manifest, null, 2));
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  console.log("overlays:", fs.readdirSync(OV).filter((f) => /\.(png|mov)$/.test(f)).length);
})().catch((e) => { console.error(e); process.exit(1); });
