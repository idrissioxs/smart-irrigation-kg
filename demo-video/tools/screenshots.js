// Real screenshots of the running Smart Irrigation KG app (no mocks).
// Usage (from demo-video/tools):  node screenshots.js
// Requires: app running (web :3000, API :8000), Microsoft Edge installed (channel 'msedge').
// Only UI actions of the public demo account are used: "Открыть демо", buttons, sliders, selects, suggestion chips.
// No text is typed anywhere. At the end the demo data is reset again so the app is left in a clean state.
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const BASE = process.env.APP_URL || "http://localhost:3000";
const OUT = path.resolve(__dirname, "../01-product/screenshots");
const TXT = path.resolve(__dirname, "../01-product/runtime/ui-text");
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(TXT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function shot(page, name, opts = {}) {
  await sleep(opts.wait ?? 1500);
  const file = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: file, fullPage: !!opts.fullPage });
  const text = await page.locator("body").innerText().catch(() => "");
  fs.writeFileSync(path.join(TXT, `${name}.txt`), text, "utf8");
  console.log("saved", name);
}

async function settle(page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  // wait until spinners are gone
  await page.waitForFunction(() => !document.querySelector(".animate-spin"), null, { timeout: 15000 }).catch(() => {});
}

async function go(page, url) {
  await page.goto(BASE + url);
  await settle(page);
}

async function resetDemo(page) {
  await go(page, "/settings");
  await page.getByRole("button", { name: "Сбросить демо" }).click();
  await page.getByRole("button", { name: "Сбросить", exact: true }).click();
  await page.waitForURL("**/dashboard", { timeout: 30000 });
  await settle(page);
}

(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, locale: "ru-RU", timezoneId: "Asia/Bishkek" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("PAGEERROR", e.message));

  // 01 landing
  await go(page, "/");
  await shot(page, "01-landing-hero");

  // login with the public demo button
  await page.getByRole("button", { name: "Открыть демо" }).first().click();
  await page.waitForURL("**/dashboard", { timeout: 30000 });
  await settle(page);

  // settings + reset demo data before shooting
  await go(page, "/settings");
  await shot(page, "02-settings-reset-demo");
  await resetDemo(page);
  await sleep(2500);

  // 03 dashboard
  await settle(page);
  await shot(page, "03-dashboard-overview", { wait: 3000 });
  await shot(page, "03b-dashboard-full", { fullPage: true, wait: 500 });

  const fields = await (await page.request.get(BASE + "/api/fields")).json();
  const byName = (s) => fields.find((f) => f.name.startsWith(s));
  const sokuluk = byName("Сокулук");
  const suzak = byName("Сузак");
  const talas = byName("Талас");
  fs.writeFileSync(path.join(TXT, "_fields.json"), JSON.stringify(fields, null, 2), "utf8");

  // 04 field Sokuluk: recommendation card
  await go(page, `/fields/${sokuluk.id}`);
  await shot(page, "04-field-sokuluk-water-now", { wait: 2500 });

  // 05 "Почему так?"
  await page.getByRole("button", { name: "Почему так?" }).click();
  await sleep(500);
  await page.getByText("Исходные данные", { exact: true }).scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -120));
  await shot(page, "05-field-sokuluk-why-inputs");
  await page.getByText("Расчёт по шагам (FAO-56)").scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -80));
  await shot(page, "05b-field-sokuluk-why-steps");
  await shot(page, "05c-field-sokuluk-why-full", { fullPage: true, wait: 300 });

  // 06 weather (Сузак: rain forecast) and Sokuluk default
  await go(page, `/weather?field=${suzak.id}`);
  await shot(page, "06-weather-suzak-forecast", { wait: 2500 });
  await go(page, `/weather?field=${sokuluk.id}`);
  await shot(page, "06b-weather-sokuluk-forecast", { wait: 2500 });

  // 07 Suzak postponed by rain
  await go(page, `/fields/${suzak.id}`);
  await shot(page, "07-field-suzak-postpone-rain", { wait: 2500 });

  // 08 irrigation plan (all fields)
  await go(page, "/irrigation");
  await shot(page, "08-irrigation-plan-all-fields", { wait: 2500 });

  // 09-10 simulator on Sokuluk: 29 % -> not needed, 15 % -> water now
  await go(page, `/fields/${sokuluk.id}`);
  const slider = page.locator(`#m-${sokuluk.id}`);
  await slider.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, "09a-simulator-sokuluk-before", { wait: 1500 });
  await slider.fill("29");
  await page.getByRole("button", { name: "Записать показание и пересчитать" }).click();
  await sleep(2500);
  await settle(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, "09b-simulator-sokuluk-29-not-needed", { wait: 1500 });
  await slider.fill("15");
  await page.getByRole("button", { name: "Записать показание и пересчитать" }).click();
  await sleep(2500);
  await settle(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, "09c-simulator-sokuluk-15-water-now", { wait: 1500 });

  // 10 anomaly: start irrigation -> inject leak -> 3 ticks
  await page.getByRole("button", { name: "Старт полив" }).click();
  await sleep(2000);
  await page.getByRole("button", { name: "Аномалия расхода" }).click();
  await sleep(2000);
  for (let i = 0; i < 3; i++) {
    await page.getByRole("button", { name: "Шаг симуляции" }).click();
    await sleep(2500);
  }
  await settle(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, "10a-field-sokuluk-irrigating-anomaly", { wait: 2000 });

  await go(page, "/water-loss");
  await shot(page, "10b-water-loss-alert-open", { wait: 2500 });
  const ack = page.getByRole("button", { name: "Принять в работу" }).first();
  if (await ack.count()) {
    await ack.click();
    await sleep(2000);
    await shot(page, "10c-water-loss-acknowledged", { wait: 1000 });
  } else console.log("WARN no anomaly to acknowledge");

  // 11 analytics
  await go(page, "/analytics");
  await shot(page, "11-analytics-usage-30d", { wait: 3000 });
  await shot(page, "11b-analytics-full", { fullPage: true, wait: 500 });

  // 12 assistant via suggestion chips (no typing)
  await go(page, "/assistant");
  const clear = page.getByRole("button", { name: "Очистить" });
  await clear.click();
  await sleep(800);
  for (const q of ["Нужно ли сейчас поливать?", "Есть ли аномалии расхода воды?"]) {
    await page.getByRole("button", { name: q }).click();
    await page.waitForFunction(() => !document.body.innerText.includes("Анализирую данные…"), null, { timeout: 30000 }).catch(() => {});
    await sleep(1500);
  }
  await shot(page, "12a-assistant-irrigate-and-anomalies", { wait: 1500 });
  await page.getByRole("button", { name: "Какой план полива на неделю?" }).click();
  await page.waitForFunction(() => !document.body.innerText.includes("Анализирую данные…"), null, { timeout: 30000 }).catch(() => {});
  await shot(page, "12b-assistant-weekly-plan", { wait: 2000 });
  await page.getByRole("button", { name: "Очистить" }).click();
  await sleep(800);
  await page.getByLabel("Контекст поля").selectOption(String(sokuluk.id));
  await page.getByRole("button", { name: "Почему такая рекомендация?" }).click();
  await page.waitForFunction(() => !document.body.innerText.includes("Анализирую данные…"), null, { timeout: 30000 }).catch(() => {});
  await shot(page, "12c-assistant-why-sokuluk", { wait: 2000 });

  // 13 sensors
  await go(page, "/sensors");
  await shot(page, "13a-sensors-all", { wait: 2500 });
  await page.getByLabel("Поле").selectOption(String(sokuluk.id));
  await settle(page);
  await shot(page, "13b-sensors-sokuluk-simulator-iot", { wait: 2500 });

  // 14 fields list + map, notifications
  await go(page, "/fields");
  await shot(page, "14a-fields-list", { wait: 1500 });
  await page.getByRole("tab", { name: "Карта" }).click();
  await shot(page, "14b-fields-map", { wait: 3500 });
  await go(page, "/notifications");
  await shot(page, "15-notifications", { wait: 1500 });

  // 16 Talas (leak warning in demo seed)
  await go(page, `/fields/${talas.id}`);
  await shot(page, "16-field-talas", { wait: 2500 });

  // back to clean state, then mobile shots
  await resetDemo(page);
  await sleep(2000);
  const state = await ctx.storageState();
  await ctx.close();

  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ru-RU", timezoneId: "Asia/Bishkek", storageState: state });
  const mp = await m.newPage();
  await go(mp, "/dashboard");
  await shot(mp, "17a-mobile-dashboard", { wait: 3000 });
  const fields2 = await (await mp.request.get(BASE + "/api/fields")).json();
  const sok2 = fields2.find((f) => f.name.startsWith("Сокулук"));
  await go(mp, `/fields/${sok2.id}`);
  await shot(mp, "17b-mobile-field-sokuluk", { wait: 2500 });
  await mp.getByText("Полить сейчас").first().scrollIntoViewIfNeeded().catch(() => {});
  await mp.evaluate(() => window.scrollBy(0, -60));
  await shot(mp, "17c-mobile-field-sokuluk-card", { wait: 1000 });
  await go(mp, "/dashboard");
  await mp.getByRole("button", { name: "Меню" }).click();
  await shot(mp, "17d-mobile-menu", { wait: 1000 });

  await browser.close();
  console.log("done");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
