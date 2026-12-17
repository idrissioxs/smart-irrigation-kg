// Shared geometry: shots.json + plan -> camera rect at time t (CSS px of the 1920x1080 frame).
const fs = require("fs");
const path = require("path");
const { PLAN, TAIL } = require("./plan");

const DV = path.resolve(__dirname, "../../.."); // demo-video/
const shots = JSON.parse(fs.readFileSync(path.join(DV, "03-storyboard/shots.json"), "utf8"));
const byId = Object.fromEntries(shots.map((s) => [s.id, s]));

const EASE = {
  smoother: (p) => p * p * p * (p * (6 * p - 15) + 10),
  easeOut: (p) => 1 - Math.pow(1 - p, 3),
  linear: (p) => p,
};
const EASE_EXPR = {
  smoother: (P) => `${P}*${P}*${P}*(${P}*(6*${P}-15)+10)`,
  easeOut: (P) => `(1-pow(1-${P},3))`,
  linear: (P) => `${P}`,
};

function camRects(id) {
  const s = byId[id];
  const p = PLAN[id];
  if (!s.zoom) return null;
  const from = p.camFrom || s.zoom.from;
  const to = p.camTo || s.zoom.to;
  return { from, to };
}

function dur(id) {
  const s = byId[id];
  return +(s.end - s.start).toFixed(3);
}
function tail(id) {
  const t = byId[id].transition_out || "cut";
  if (t === "fade") return TAIL.fade;
  if (t === "slide") return TAIL.slide;
  return 0;
}

function camAt(id, t) {
  const r = camRects(id);
  if (!r) return [0, 0, 1920, 1080];
  const c = PLAN[id].cam;
  if (c.static) return r.to;
  const P = Math.min(1, Math.max(0, (t - c.t0) / c.d));
  const e = EASE[c.ease](P);
  const [x0, y0, w0] = r.from;
  const [x1, y1, w1] = r.to;
  let w, k;
  if (Math.abs(w1 - w0) < 1e-6) {
    w = w0;
    k = e;
  } else {
    w = w0 * Math.exp(e * Math.log(w1 / w0));
    k = (w - w0) / (w1 - w0);
  }
  return [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, w, (w * 9) / 16];
}

// map a CSS point to output pixel at time t
function toOut(id, t, x, y) {
  const [cx, cy, cw] = camAt(id, t);
  const s = 1920 / cw;
  return [(x - cx) * s, (y - cy) * s];
}

// highlights from shots.json with per-shot geometry overrides measured on the captures (PLAN.hl)
function highlights(id) {
  const ov = (PLAN[id] && PLAN[id].hl) || {};
  return (byId[id].highlight || []).map((h, i) => (ov[i] ? { ...h, x: ov[i][0], y: ov[i][1], w: ov[i][2], h: ov[i][3], measured: true } : h));
}

module.exports = { DV, shots, byId, camRects, camAt, toOut, dur, tail, EASE_EXPR, highlights };
