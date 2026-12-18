// Screen captures for the Smart Irrigation KG demo video (REC-1, REC-2, REC-3 from 03-storyboard/storyboard.md, section 4).
// Frame-by-frame capture: every frame is a real page.screenshot() of the running app at deviceScaleFactor 2 (3840x2160),
// each frame gets a duration (real time while holding, fixed for stepwise actions), then ffmpeg encodes CFR 30 fps.
//
// Usage:  node demo-video/05-edit/build/record.js            (app must run: web :3000, API :8000; Edge installed)
// Output: demo-video/05-edit/captures/{S01.png,S03..S14.mp4,S17.mp4,S18.mp4,S18_ref.png,M01.png,*_redact.json,*_events.json}
//
// Only demo-scenario UI actions are performed (demo button, menu, buttons, slider, selects, suggestion chips). No typing.
// Redaction: before each frame a blur overlay (backdrop-filter, 9 CSS px = 18 device px) is placed over
//   - the block "Оценка на N дней … (−X %)" (Recommendation.tsx, dashed border),
//   - the dashboard tile "Против текущей практики" (−28 %),
//   - the line "X-Device-Key: sk_dev_..." in the IoT docs (/sensors).
// The same rects (CSS px, 1920x1080 viewport space) are logged every 100 ms of video time to <id>_redact.json.
const path = require("path");
const fs = require("fs");
const { execFileSync } = require("child_process");
const { chromium } = require(path.resolve(__dirname, "../../tools/node_modules/playwright"));

const BASE = process.env.APP_URL || "http://localhost:3000";
const ROOT = path.resolve(__dirname, "..");
const CAP = path.join(ROOT, "captures");
const TMP = process.env.FRAMES_DIR || path.join(require("os").tmpdir(), "sikg-frames");
const FPS = 30;
const ONLY = process.env.ONLY ? process.env.ONLY.split(",") : null; // debug: limit segments
fs.mkdirSync(CAP, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => performance.now() / 1000;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function settle(page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForFunction(() => !document.querySelector(".animate-spin"), null, { timeout: 15000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready).catch(() => {});
}
async function go(page, url) {
  await page.goto(BASE + url);
  await settle(page);
}
async function nav(page, href) {
  const a = page.locator(`aside a[href="${href}"]`).first();
  if (await a.count()) {
    await a.click();
    await page.waitForURL(`**${href}`, { timeout: 15000 }).catch(() => {});
    await settle(page);
  } else await go(page, href);
}
async function resetDemo(page) {
  await nav(page, "/settings");
  await page.getByRole("button", { name: "Сбросить демо" }).click();
  await page.getByRole("button", { name: "Сбросить", exact: true }).click();
  await page.waitForURL("**/dashboard", { timeout: 30000 });
  await settle(page);
}
async function fieldIds(page) {
  const fields = await (await page.request.get(BASE + "/api/fields")).json();
  const by = (s) => fields.find((f) => f.name.startsWith(s));
  return { sokuluk: by("Сокулук"), suzak: by("Сузак") };
}

// ---- masks: computed in the page right before every screenshot ----
async function applyMasks(page) {
  return page.evaluate(() => {
    document.querySelectorAll("[data-sikg-mask]").forEach((e) => e.remove());
    const out = [];
    const vis = (r) => r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    const add = (kind, r, pad = 4) => {
      const box = { x: r.left - pad, y: r.top - pad, w: r.width + 2 * pad, h: r.height + 2 * pad };
      out.push({ kind, x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h), in_view: vis(r) });
      const d = document.createElement("div");
      d.setAttribute("data-sikg-mask", kind);
      Object.assign(d.style, { position: "fixed", left: box.x + "px", top: box.y + "px", width: box.w + "px", height: box.h + "px",
        backdropFilter: "blur(9px)", webkitBackdropFilter: "blur(9px)", background: "rgba(245,245,244,0.25)",
        borderRadius: "12px", zIndex: 2147483647, pointerEvents: "none" });
      document.body.appendChild(d);
    };
    // 1) "Оценка на N дней" dashed block
    document.querySelectorAll("div.border-dashed").forEach((el) => {
      if (/Оценка на \d+ дн/.test(el.innerText)) add("savings_estimate", el.getBoundingClientRect(), 3);
    });
    // 2) dashboard tile "Против текущей практики"
    const all = Array.from(document.querySelectorAll("body *")).filter((e) => e.childElementCount === 0 && e.textContent.trim() === "Против текущей практики");
    for (const lab of all) {
      let el = lab;
      for (let i = 0; i < 6 && el.parentElement; i++) {
        el = el.parentElement;
        if (/[−-]\s?\d+\s?%|—/.test(el.innerText) && el.getBoundingClientRect().height > 60) break;
      }
      add("vs_current_practice_tile", el.getBoundingClientRect(), 2);
    }
    // 3) "X-Device-Key: sk_dev_..." line inside <pre>
    document.querySelectorAll("pre").forEach((pre) => {
      const tn = Array.from(pre.childNodes).find((n) => n.nodeType === 3 && n.textContent.includes("X-Device-Key"));
      if (!tn) return;
      const i = tn.textContent.indexOf("X-Device-Key");
      const j = tn.textContent.indexOf("\n", i);
      const rg = document.createRange();
      rg.setStart(tn, i);
      rg.setEnd(tn, j < 0 ? tn.textContent.length : j);
      add("x_device_key_line", rg.getBoundingClientRect(), 4);
    });
    return { scrollY: Math.round(scrollY), rects: out };
  });
}

class Rec {
  constructor(page, id) {
    this.page = page;
    this.id = id;
    this.dir = path.join(TMP, id);
    fs.rmSync(this.dir, { recursive: true, force: true });
    fs.mkdirSync(this.dir, { recursive: true });
    this.frames = []; // {file, dur, masks, scrollY}
    this.events = [];
  }
  get t() { return this.frames.reduce((s, f) => s + f.dur, 0); }
  async shot() {
    const m = await applyMasks(this.page);
    const file = path.join(this.dir, String(this.frames.length).padStart(5, "0") + ".png");
    await this.page.screenshot({ path: file, caret: "hide" });
    const f = { file, dur: 1 / FPS, masks: m.rects, scrollY: m.scrollY };
    this.frames.push(f);
    return f;
  }
  async snap(dur) { const f = await this.shot(); f.dur = Math.max(dur, 1 / FPS); }
  // real-time hold: keep shooting for `sec` seconds; each frame lasts until the next one
  async hold(sec) {
    const t0 = now();
    let prev = null, ps = 0;
    while (now() - t0 < sec - 0.05) {
      const s = now();
      const f = await this.shot();
      if (prev) prev.dur = Math.max(s - ps, 1 / FPS);
      prev = f; ps = s;
    }
    if (prev) prev.dur = Math.max(t0 + sec - ps, 1 / FPS);
  }
  async event(type, label, locator, extra = {}) {
    const b = locator ? await locator.boundingBox().catch(() => null) : null;
    this.events.push({ t: +this.t.toFixed(3), type, label, ...(b ? { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2), bbox: [b.x, b.y, b.width, b.height].map(Math.round) } : {}), ...extra });
  }
  // click: log event, click, show 0.3 s of the immediate reaction, then (unrecorded) wait for the app to settle
  async click(locator, label, { react = 0.3 } = {}) {
    await locator.scrollIntoViewIfNeeded().catch(() => {});
    await this.event("click", label, locator);
    await locator.click();
    await sleep(120);
    await this.snap(react);
    await settle(this.page);
    await sleep(400);
  }
  finish() {
    const list = path.join(this.dir, "list.txt");
    const lines = [];
    for (const f of this.frames) lines.push(`file '${f.file.replace(/\\/g, "/")}'`, `duration ${f.dur.toFixed(4)}`);
    lines.push(`file '${this.frames[this.frames.length - 1].file.replace(/\\/g, "/")}'`);
    fs.writeFileSync(list, lines.join("\n"));
    const out = path.join(CAP, `${this.id}.mp4`);
    execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", list,
      "-vf", `fps=${FPS},format=yuv420p`, "-c:v", "libx264", "-preset", "slow", "-crf", "12", "-tune", "stillimage",
      "-t", this.t.toFixed(4), "-movflags", "+faststart", "-an", out]);
    // events + redact logs
    const dur = this.t;
    fs.writeFileSync(path.join(CAP, `${this.id}_events.json`), JSON.stringify({ id: this.id, duration_s: +dur.toFixed(3), coord_space: "CSS px of the 1920x1080 viewport (multiply by 2 for capture pixels)", events: this.events }, null, 2));
    if (this.redact) {
      const samples = [];
      let acc = 0, k = 0;
      for (let t = 0; t < dur + 1e-6; t = +(t + 0.1).toFixed(1)) {
        while (k < this.frames.length - 1 && acc + this.frames[k].dur <= t) { acc += this.frames[k].dur; k++; }
        const f = this.frames[k];
        samples.push({ t, scrollY: f.scrollY, rects: f.masks.filter((r) => this.redact.includes(r.kind)) });
      }
      fs.writeFileSync(path.join(CAP, `${this.id}_redact.json`), JSON.stringify({
        id: this.id, duration_s: +dur.toFixed(3), sample_step_s: 0.1,
        coord_space: "CSS px of the 1920x1080 viewport, relative to the visible viewport (multiply by 2 for the 3840x2160 capture). x,y,w,h include padding",
        baked_in: "A blur overlay (backdrop-filter blur 9 CSS px) is already rendered over every rect in every frame of the mp4. Apply an extra blur_16 in the edit only as a safety net.",
        targets: this.redact, samples }, null, 2));
    }
    log(`${this.id}: ${this.frames.length} frames, ${dur.toFixed(2)} s`);
    return dur;
  }
}

async function segment(page, id, fn, redact) {
  if (ONLY && !ONLY.includes(id)) return null;
  const r = new Rec(page, id);
  if (redact) r.redact = redact;
  await fn(r);
  return r.finish();
}

const decisionTitle = (page) => page.evaluate(() => {
  const t = document.body.innerText;
  const m = t.match(/(Отложить: ожидается дождь|Полить сейчас|Полив не нужен|Отложить[^\n]*)/);
  return m ? m[1] : null;
});

(async () => {
  const report = { started: new Date().toISOString(), notes: [] };
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  const desk = { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2, locale: "ru-RU", timezoneId: "Asia/Bishkek", colorScheme: "light" };

  // ---------- REC-1: landing, no login ----------
  {
    const ctx = await browser.newContext(desk);
    const p = await ctx.newPage();
    if (!ONLY || ONLY.includes("S01")) {
      await go(p, "/");
      await sleep(1500);
      await applyMasks(p);
      await p.screenshot({ path: path.join(CAP, "S01.png"), caret: "hide" });
      log("S01.png");
    }
    await ctx.close();
  }

  // ---------- REC-2: desktop session ----------
  const ctx = await browser.newContext(desk);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => log("PAGEERROR", e.message));
  await go(page, "/");
  await page.getByRole("button", { name: "Открыть демо" }).first().click();
  await page.waitForURL("**/dashboard", { timeout: 30000 });
  await settle(page);
  // settings: make sure "Демо-погода" is selected, then reset demo
  await nav(page, "/settings");
  const demoW = page.getByRole("button", { name: /Демо-погода/ });
  const selected = await demoW.evaluate((b) => b.className.includes("border-brand-500")).catch(() => false);
  if (!selected) { await demoW.click(); await sleep(1200); report.notes.push("Демо-погода была не выбрана — выбрана перед записью"); }
  await resetDemo(page);
  const T0 = now();
  log("RESET done, T0");
  let ids = await fieldIds(page);

  // step 1: S07 weather Suzak, S08 field Suzak (check postponed-by-rain decision)
  let suzakOk = false;
  for (let attempt = 1; attempt <= 2 && !suzakOk; attempt++) {
    await nav(page, "/weather");
    await page.getByLabel("Поле").selectOption(String(ids.suzak.id));
    await settle(page); await sleep(1200);
    await segment(page, "S07", (r) => r.hold(4));
    await nav(page, "/dashboard");
    await page.getByText("Сузак — лук").first().click();
    await page.waitForURL("**/fields/**", { timeout: 15000 });
    await settle(page); await sleep(1200);
    const title = await decisionTitle(page);
    log("Suzak decision:", title, `T0+${(now() - T0).toFixed(0)}s`);
    if (title && title.startsWith("Отложить: ожидается дождь")) {
      suzakOk = true;
      await segment(page, "S08", (r) => r.hold(5), ["savings_estimate"]);
    } else {
      report.notes.push(`Попытка ${attempt}: заголовок Сузака «${title}» — повторный сброс`);
      await resetDemo(page); ids = await fieldIds(page);
    }
  }
  report.suzak_ok = suzakOk;

  // step 2: S03 dashboard
  await nav(page, "/dashboard");
  await page.mouse.move(1900, 1070);
  await sleep(1500);
  await segment(page, "S03", (r) => r.hold(8), ["vs_current_practice_tile"]);

  // step 3: S04 field Sokuluk, S05 click "Почему так?", S06 steps
  await page.getByText("Сокулук — картофель").first().click();
  await page.waitForURL("**/fields/**", { timeout: 15000 });
  await settle(page); await sleep(1500);
  report.sokuluk_title_S04 = await decisionTitle(page);
  log("Sokuluk decision:", report.sokuluk_title_S04, `T0+${(now() - T0).toFixed(0)}s`);
  await segment(page, "S04", (r) => r.hold(6), ["savings_estimate"]);
  const why = page.getByRole("button", { name: "Почему так?" });
  await segment(page, "S05", async (r) => {
    await r.hold(0.8);
    await r.event("click", "Почему так?", why);
    await why.click();
    await sleep(100);
    await r.hold(1.5);
  }, ["savings_estimate"]);
  await segment(page, "S06", async (r) => {
    // instant (off-screen) scroll so that the heading sits at y = 620 like 01-product/screenshots/05b (storyboard S06 crop)
    await page.getByText("Расчёт по шагам (FAO-56)").evaluate((e) => window.scrollBy({ top: e.getBoundingClientRect().top - 620, behavior: "instant" }));
    await sleep(150);
    await r.hold(4);
  }, ["savings_estimate"]);

  // step 4: S14 assistant
  await nav(page, "/assistant");
  await segment(page, "S14", async (r) => {
    await r.hold(0.6);
    await r.click(page.getByRole("button", { name: "Очистить" }), "Очистить");
    await r.event("select", "Контекст поля = Сокулук — картофель", page.getByLabel("Контекст поля"));
    await page.getByLabel("Контекст поля").selectOption(String(ids.sokuluk.id));
    await sleep(300);
    await r.snap(0.6);
    const q = page.getByRole("button", { name: "Почему такая рекомендация?" });
    await r.event("click", "Почему такая рекомендация?", q);
    await q.click();
    await sleep(100);
    await r.snap(0.6); // "Анализирую данные…"
    await page.waitForFunction(() => !document.body.innerText.includes("Анализирую данные…"), null, { timeout: 30000 }).catch(() => {});
    await sleep(500);
    await r.hold(5);
  });

  // step 5: S09 / S10 simulator on Sokuluk
  await nav(page, "/dashboard");
  await page.getByText("Сокулук — картофель").first().click();
  await page.waitForURL("**/fields/**", { timeout: 15000 });
  await settle(page);
  const slider = page.locator(`#m-${ids.sokuluk.id}`);
  const recalc = page.getByRole("button", { name: "Записать показание и пересчитать" });
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(1000);
  const sweep = async (r, from, to) => {
    await r.event("drag", `Задать влажность почвы ${from} → ${to}`, slider, { from, to });
    const step = from < to ? 0.5 : -0.5;
    let v = Math.round(from * 2) / 2;
    if (v === from) v += step;
    for (; step > 0 ? v <= to : v >= to; v += step) {
      await slider.fill(String(v));
      await r.snap(1 / FPS);
    }
    await r.snap(0.4);
  };
  const startMoist = await slider.inputValue().then(Number).catch(() => 15.2);
  report.slider_start = startMoist;
  await segment(page, "S09", async (r) => {
    await r.hold(2.5);
    await sweep(r, startMoist, 29);
    await r.click(recalc, "Записать показание и пересчитать");
    await page.evaluate(() => window.scrollTo(0, 0));
    report.S09_title = await decisionTitle(page);
    await r.hold(4);
  }, ["savings_estimate"]);
  await segment(page, "S10", async (r) => {
    await r.hold(0.3);
    await sweep(r, 29, 15);
    await r.click(recalc, "Записать показание и пересчитать");
    await page.evaluate(() => window.scrollTo(0, 0));
    report.S10_title = await decisionTitle(page);
    await r.hold(4);
  }, ["savings_estimate"]);

  // step 6: S11 irrigation + flow anomaly
  await segment(page, "S11", async (r) => {
    await r.hold(0.5);
    await r.click(page.getByRole("button", { name: "Старт полив" }), "Старт полив");
    await r.hold(2);
    await r.click(page.getByRole("button", { name: "Аномалия расхода" }), "Аномалия расхода");
    await r.hold(2);
    for (let i = 0; i < 3; i++) {
      await r.click(page.getByRole("button", { name: "Шаг симуляции" }), "Шаг симуляции");
      await r.hold(2.5);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(300);
    await r.hold(3);
  }, ["savings_estimate"]);

  // step 7: S12 / S13 water loss
  await nav(page, "/water-loss");
  await sleep(1000);
  await segment(page, "S12", (r) => r.hold(5));
  await segment(page, "S13", async (r) => {
    await r.hold(0.5);
    const ack = page.getByRole("button", { name: "Принять в работу" }).first();
    if (await ack.count()) await r.click(ack, "Принять в работу");
    else report.notes.push("S13: кнопки «Принять в работу» нет");
    await r.hold(3);
  });

  // step 8: S17 / S18 sensors
  await nav(page, "/sensors");
  await page.getByLabel("Поле").selectOption(String(ids.sokuluk.id));
  await settle(page); await sleep(1200);
  await segment(page, "S17", (r) => r.hold(2), ["x_device_key_line"]);
  await segment(page, "S18", async (r) => {
    await r.hold(0.3);
    // smooth scroll to page end in 0.8 s, frame by frame (24 frames, ease-in-out)
    const y0 = await page.evaluate(() => scrollY);
    const y1 = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    await r.event("scroll", "плавная прокрутка до конца", null, { from_y: y0, to_y: y1, dur: 0.8 });
    const n = Math.round(0.8 * FPS);
    for (let i = 1; i <= n; i++) {
      const p = i / n, e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), Math.round(y0 + (y1 - y0) * e));
      await r.snap(1 / FPS);
    }
    await applyMasks(page);
    await page.screenshot({ path: path.join(CAP, "S18_ref.png"), caret: "hide" });
    const post = page.getByText("POST /api/iot/readings", { exact: false }).first();
    await r.event("ref", "S18_ref.png (после прокрутки); bbox = блок <pre> с POST /api/iot/readings", page.locator("pre").filter({ hasText: "POST /api/iot/readings" }).first());
    const ioCard = page.getByText("Подключение реального датчика").first();
    await r.event("ref", "заголовок «Подключение реального датчика»", ioCard);
    // exact bbox of the "POST /api/iot/readings" line
    report.S18_post_line = await page.evaluate(() => {
      const pre = Array.from(document.querySelectorAll("pre")).find((p) => p.textContent.includes("POST /api/iot/readings"));
      const tn = Array.from(pre.childNodes).find((n) => n.nodeType === 3);
      const i = tn.textContent.indexOf("POST /api/iot/readings");
      const rg = document.createRange(); rg.setStart(tn, i); rg.setEnd(tn, i + "POST /api/iot/readings".length);
      const b = rg.getBoundingClientRect();
      return [b.left, b.top, b.width, b.height].map(Math.round);
    });
    void post;
    await r.hold(6);
  }, ["x_device_key_line"]);

  // step 9: reset demo
  await resetDemo(page);
  await sleep(1500);
  const state = await ctx.storageState();
  await ctx.close();

  // ---------- REC-3: mobile still ----------
  if (!ONLY || ONLY.includes("M01")) {
    const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ru-RU", timezoneId: "Asia/Bishkek", storageState: state });
    const mp = await m.newPage();
    const f2 = await (await mp.request.get(BASE + "/api/fields")).json();
    const sok = f2.find((f) => f.name.startsWith("Сокулук"));
    await go(mp, `/fields/${sok.id}`);
    await mp.evaluate(() => window.scrollTo(0, 0));
    await sleep(2500);
    const mm = await applyMasks(mp);
    report.M01_masks = mm.rects;
    report.M01_title = await decisionTitle(mp);
    await mp.screenshot({ path: path.join(CAP, "M01.png"), caret: "hide" });
    log("M01.png");
    await m.close();
  }
  await browser.close();
  report.finished = new Date().toISOString();
  fs.writeFileSync(path.join(CAP, "_record_report.json"), JSON.stringify(report, null, 2));
  log("done", JSON.stringify(report));
})().catch((e) => { console.error(e); process.exit(1); });
