// Motion plan for Smart Irrigation KG demo video (motion-designer).
// Geometry (zoom / highlight / clicks / redact) is read from 03-storyboard/shots.json;
// this file only adds design decisions: easing timing, caption texts (verbatim from
// script.md "Текст на экране" / shots.json), caption anchors, ring lifetimes.
// Times here are SHOT-LOCAL seconds (0 = shot start in the 80.0 s timeline).
//
// Caption anchor: {l|r: px from left/right edge, t|b: px from top/bottom edge} in the
// 1920x1080 output frame. Subtitles (video-editor) live in y >= 900, so b >= 212.

const FADE = 0.25;      // caption / ring fade in/out
const TAIL = { fade: 0.4, slide: 0.5 }; // extra seconds rendered after shot end for xfade

// Text values that MUST be re-checked against the capture frame (script rule 3, B6/B13).
// After capture: edit here and re-run `node build.js` (see motion-spec.md).
const FRAME_VALUES = {
  S04_numbers: "~9 800 м³ · старт в 05:00 · ~24,5 ч",   // B6, from 04-field-sokuluk-water-now.png
  S07_rain: "Дождь 9 мм · демо-погода",                  // B10
  S12_conf: "Уверенность: средняя",                        // B13, level from frame
};

const PLAN = {
  S01: {
    cam: { t0: 0.2, d: 3.2, ease: "smoother" },
    fadeFromBlack: 0.5,
    // top-right corner of the final crop is empty dark background (right of the "AgriTech" badge, above line 1)
    caps: [{ id: "title", file: "title.png", t0: 2.2, t1: 4.0, pos: { r: 56, t: 34 }, out: true }],
  },
  S02: {
    cam: { t0: 0.0, d: 1.5, ease: "smoother" },
    rings: { 0: { t1: 4.4 }, 1: { t1: 8.5 } },
    // script scene 2: only the card TITLES are highlighted (verbatim UI text) -> rings only, no extra captions
    caps: [],
  },
  S03B1: {
    src: [[0.3, 4.1]], log: "S03",
    hl: { 0: [417, 100, 98, 22] }, // "5 полей · 45 га" part of the line (capture)
    cam: { t0: 1.5, d: 2.3, ease: "smoother" },
    caps: [{ id: "c1", chip: { title: "FAO-56", body: "5 демо-полей · 45 га" }, t0: 0.3, t1: 3.8, pos: { r: 48, t: 104 }, out: false }],
    plate: { t0: 1.5, fadeIn: true, fadeOut: false },
    badge: { fadeIn: true, fadeOut: false },
  },
  S03B2: {
    src: [[4.1, 7.8]], log: "S03",
    cam: { t0: 0.2, d: 2.2, ease: "smoother" },
    caps: [{ id: "c1", reuse: "S03B1_c1", t0: 0.0, t1: 3.7, pos: { r: 48, t: 104 }, in: false }],
    plate: { t0: 0, fadeIn: false, fadeOut: true },
  },
  S04: {
    src: [[0.15, 6.15]],
    cam: { t0: 0.0, d: 2.0, ease: "smoother" },
    rings: { 0: { t1: 2.6 }, 1: { t1: 6.0 }, 2: { t1: 6.0 } },
    caps: [
      { id: "c1", chip: { title: "симуляция датчика" }, t0: 0.4, t1: 2.6, pos: { r: 64, t: 108 } },
      { id: "c2", chip: { kicker: "сколько · когда · как долго", title: "Полить сейчас", body: FRAME_VALUES.S04_numbers, foot: "симуляция датчика · демо-погода" }, t0: 2.6, t1: 6.0, pos: { r: 64, t: 108 } },
    ],
  },
  S05: {
    src: [[0.15, 1.65]],          // click logged at 0.8 s -> lands at local 0.5
    cam: { static: true },
    caps: [{ id: "c1", chip: { title: "Почему так?" }, t0: 0.1, t1: 1.5, pos: { r: 64, t: 108 }, out: false }],
    plate: { t0: 0, fadeIn: true, fadeOut: false, pos: { l: 64, t: 206 } },
  },
  S06: {
    src: [[0.2, 4.2]],
    camFrom: [400, 488, 1067, 600], // capture S06: row "Температура (датчик)" ends at y 482 (label pill 456-474) -> top 488
    camTo: [420, 490, 1031, 580],
    cam: { t0: 0.0, d: 4.0, ease: "easeOut" },
    rings: { 0: { t1: 2.1 }, 1: { t1: 4.0 } },
    caps: [
      { id: "c1", chip: { kicker: "Почему так?", title: "у каждого числа —\nисточник" }, t0: 0.8, t1: 2.1, pos: { r: 48, t: 430 }, narrow: true },
      { id: "c2", chip: { kicker: "Почему так?", title: "Kc · ET0 · TAW/RAW ·\nКПД полива" }, t0: 2.1, t1: 4.0, pos: { r: 48, t: 430 }, narrow: true },
    ],
    plate: { t0: 0, fadeIn: false, fadeOut: true, narrow: true, pos: { r: 48, t: 300 } },
  },
  S07: {
    src: [[0.6, 3.9]],
    cam: { t0: 0.0, d: 2.0, ease: "smoother" },
    rings: { 0: { t1: 1.1 }, 1: { t1: 3.3 } },
    caps: [{ id: "c1", chip: { title: FRAME_VALUES.S07_rain }, t0: 1.1, t1: 3.3, pos: { l: 64, b: 212 } }],
  },
  S08: {
    src: [[0.8, 5.0]],
    cam: { t0: 0.0, d: 1.5, ease: "smoother" },
    rings: { 0: { t1: 4.2 }, 1: { t1: 4.2 } },
    caps: [{ id: "c1", chip: { title: "Отложить: ожидается дождь", foot: "демо-погода" }, t0: 0.3, t1: 4.2, pos: { r: 64, t: 108 } }],
  },
  S09: {
    src: [[0.2, 4.9]],            // capture: drag 2.5-3.35, decision flips at ~3.9 -> local 3.7
    cam: { static: true },
    rings: { 0: { t1: 3.7 }, 1: { t1: 4.7 } },
    drags: [{ t0: 2.3, d: 0.85, from: [1383, 447], to: [1582, 447] }], // capture: slider 14.5 -> 29 (range 5-40 %) at 2.5-3.35 s
    clicksSkip: [0], // first entry of shots.json clicks is the drag (rendered as drag)
    caps: [
      { id: "c1", chip: { title: "Симулятор датчиков" }, t0: 2.3, t1: 3.7, pos: { l: 64, b: 212 } },
      { id: "c2", chip: { title: "29 % → Полив не нужен", foot: "симуляция" }, t0: 3.7, t1: 4.7, pos: { l: 64, b: 212 } },
    ],
    redactFallback: [
      { box: [441, 637, 745, 75], t0: 0, t1: 3.7 },
      { box: [441, 507, 745, 76], t0: 3.1, t1: 99 },
    ],
  },
  S10: {
    src: [[0.3, 2.6]],            // capture: drag 0.3-1.2, flip at 1.6 -> local 1.3
    cam: { static: true },
    drags: [{ t0: 0.0, d: 0.9, from: [1582, 447], to: [1390, 447] }], // capture: slider 29 -> 15 at 0.3-1.2 s
    clicksSkip: [0],
    caps: [{ id: "c1", chip: { title: "15 % → Полить сейчас", foot: "симуляция" }, t0: 1.3, t1: 2.3, pos: { l: 64, b: 212 } }],
    redactFallback: [
      { box: [441, 507, 745, 76], t0: 0, t1: 1.3 },
      { box: [441, 637, 745, 75], t0: 0.7, t1: 99 },
    ],
  },
  S11: {
    src: [[2.4, 3.0], [14.7, 16.5]], // click "Аномалия расхода" (0.6 s) -> cut -> final state after 3 steps (1.8 s)
    cam: { static: true },
    rings: { 0: { t1: 2.4 }, 1: { t1: 2.4 } },
    caps: [{ id: "c1", chip: { title: "Симулированные данные" }, t0: 1.0, t1: 2.4, pos: { l: 64, b: 212 } }],
  },
  S12: {
    src: [[0.1, 5.1]],
    cam: { t0: 0.0, d: 3.0, ease: "smoother" },
    rings: { 0: { t1: 1.8 }, 1: { t1: 5.0 }, 2: { t1: 5.0 } },
    caps: [
      { id: "c1", chip: { title: "Возможные потери —\nне доказанная утечка" }, t0: 0.3, t1: 5.0, pos: { l: 64, b: 212 } },
      { id: "c2", chip: { title: FRAME_VALUES.S12_conf }, t0: 1.8, t1: 5.0, pos: { r: 64, b: 212 } },
    ],
  },
  S13: {
    src: [[0.0, 2.6]],
    cam: { static: true },
    rings: { 0: { t1: 1.0 }, 1: { t1: 2.6 } },
    caps: [{ id: "c1", chip: { title: "Принять в работу" }, t0: 0.1, t1: 2.6, pos: { l: 64, b: 212 } }],
  },
  S14: {
    src: [[0.95, 6.45]],          // suggestion click logged at 1.5 s -> local 0.4
    cam: { t0: 0.8, d: 2.0, ease: "smoother" },
    rings: { 0: { t1: 1.0 }, 1: { t1: 3.3 }, 2: { t1: 5.0 } },
    caps: [{ id: "c1", chip: { kicker: "AI-ассистент", title: "встроенная логика,\nбез языковой модели" }, t0: 0.3, t1: 5.0, pos: { r: 64, b: 212 } }], // right: keeps the "встроенная логика" ring free and covers the "Принципы" column
  },
  S15B: {
    phone: true,
    cam: { static: true },
    caps: [{ id: "c1", chip: { title: "Веб-приложение · телефон" }, t0: 0.2, t1: 1.5, pos: { l: 64, b: 212 }, out: false }],
  },
  S16: {
    phone: true,
    cam: { t0: 0.0, d: 0.8, ease: "smoother" },
    rings: { 0: { t1: 2.0 } },
    caps: [{ id: "c1", reuse: "S15B_c1", t0: 0.0, t1: 2.0, pos: { l: 64, b: 212 }, in: false }],
  },
  S17: {
    src: [[0.2, 1.5]],
    cam: { static: true },
    rings: { 0: { t1: 1.3 } },
    caps: [],
  },
  S18: {
    src: [[0.3, 6.9]],            // in-capture smooth scroll 0.3-1.1 s (237 px) -> local 0-0.8
    camTo: [1045, 716, 640, 360],  // recalculated on S18_ref.png (storyboard estimate was 1041,650)
    hl: { 0: [1084, 748, 252, 52], 1: [1069, 866, 142, 21] }, // header+ESP32 line, POST line (S18_ref.png)
    cam: { t0: 0.8, d: 1.2, ease: "smoother" },
    rings: { 0: { t1: 2.4 }, 1: { t1: 6.2 } },
    caps: [
      { id: "c1", chip: { title: "ESP32 / LoRaWAN-шлюз → HTTPS" }, t0: 1.0, t1: 2.4, pos: { r: 48, t: 104 } },
      { id: "c2", chip: { title: "POST /api/iot/readings", mono: true, body: "Открытый API · реальные устройства\nещё не проверялись" }, t0: 2.4, t1: 6.2, pos: { r: 48, t: 104 } },
      { id: "c3", chip: { title: "Без датчиков — по погоде\nи журналу поливов" }, t0: 3.8, t1: 6.2, pos: { r: 48, t: 104 }, stackBelow: "c2" },
      { id: "c4", chip: { foot: "Next.js · FastAPI · OpenStreetMap" }, t0: 3.8, t1: 6.2, pos: { r: 48, t: 104 }, stackBelow: "c3" },
    ],
    plate: { t0: 0.2, fadeIn: true, fadeOut: true },
    badge: { fadeIn: false, fadeOut: true },
    redactFallback: [ // used only if 05-edit/captures/S18_redact.json is missing
      { box: [1061, 880, 300, 200], t0: 0, t1: 0.95 },
      { box: [1061, 880, 300, 30], t0: 0, t1: 99 },
    ],
  },
  S19: {
    cam: { t0: 0.0, d: 3.2, ease: "linear" },
    dim: { to: 0.6 },
    blur: { t0: 1.0, d: 1.0, sigma: 14 },
    layers: [
      { file: "end_title.png", t0: 1.3 },
      { file: "end_slogan.png", t0: 1.6 },
    ],
  },
  S20: {
    title: true,
    layers: [
      { file: "end_title.png", t0: -1 },
      { file: "end_slogan.png", t0: -1 },
      { file: "end_chip.png", t0: 0.6 },
    ],
    fadeToBlack: 0.7,
  },
};

// Redaction: "−X %", "−28 %" and X-Device-Key are already blurred inside the captures by video-editor
// (record.js, backdrop blur). Set true to add a second blur_16 from <id>_redact.json as a safety net.
const REDACT_SAFETY = false;

module.exports = { PLAN, FADE, TAIL, FRAME_VALUES, REDACT_SAFETY };
