// Generates demo-video/04-motion/filters/Sxx.txt (FFmpeg filter_complex scripts) + filters/shots_render.json.
// Usage: node demo-video/04-motion/overlays/_build/make_filters.js
// Contract of every filter: input [0:v] = shot source (capture clip or still), output [v] =
// 1920x1080, 30 fps, yuv420p (bt709, tv range), length = shot duration + tail (tail > 0 only before xfade).
// Overlays are loaded with movie= using paths RELATIVE TO demo-video/ -> run ffmpeg with cwd = demo-video/.
const fs = require("fs");
const path = require("path");
const { PLAN, FADE, REDACT_SAFETY } = require("./plan");
const { DV, byId, shots, camRects, toOut, dur, tail, EASE_EXPR, highlights } = require("./geom");

const OVR = "04-motion/overlays"; // relative to demo-video/
const FL = path.join(DV, "04-motion/filters");
fs.mkdirSync(FL, { recursive: true });
const man = JSON.parse(fs.readFileSync(path.join(__dirname, "manifest.json"), "utf8"));
const f3 = (v) => (+v).toFixed(3).replace(/\.?0+$/, "") || "0";
const SRC_W = 3840, SRC_H = 2160;

// ---- camera expressions (source px = CSS px x 2) -----------------------------------------
function camExpr(id) {
  const r = camRects(id);
  const c = PLAN[id].cam;
  if (c.static || !r) {
    const [x, y, w] = r ? r.to : [0, 0, 1920];
    return { x: f3(2 * x), y: f3(2 * y), w: f3(2 * w), h: f3((2 * w * 9) / 16) };
  }
  const [x0, y0, w0] = r.from;
  const [x1, y1, w1] = r.to;
  const pre = `st(0,clip((t-${f3(c.t0)})/${f3(c.d)},0,1));st(1,${EASE_EXPR[c.ease]("ld(0)")});`;
  let W, K;
  if (Math.abs(w1 - w0) < 1e-6) {
    W = `${f3(w0)}`;
    K = `ld(1)`;
  } else {
    W = `(${f3(w0)}*exp(ld(1)*${(Math.log(w1 / w0)).toFixed(6)}))`;
    K = `((${W}-${f3(w0)})/(${f3(w1 - w0)}))`;
  }
  return {
    x: `${pre}2*(${f3(x0)}+(${f3(x1 - x0)})*${K})`,
    y: `${pre}2*(${f3(y0)}+(${f3(y1 - y0)})*${K})`,
    w: `${pre}2*${W}`,
    h: `${pre}2*${W}*9/16`,
  };
}

// ---- redaction boxes: capture log > plan fallback > shots.json static ------------------------
// Log format written by video-editor (05-edit/build/record.js):
//   { samples: [ { t, scrollY, rects: [ {kind, x, y, w, h, in_view} ] } ] }  (CSS px, capture time)
// Also accepted: [ {t, x, y, width, height} ] or { samples:[...], t_offset }.
// Capture time -> shot-local time through PLAN[id].src segments (the same cuts the filter applies).
function mapCapT(id, t) {
  const segs = PLAN[id].src;
  if (!segs) return t;
  let acc = 0;
  for (const [a, b] of segs) {
    if (t >= a - 0.051 && t <= b + 0.051) return acc + (t - a);
    acc += b - a;
  }
  return null;
}
function readLog(id) {
  const f = path.join(DV, "05-edit/captures", `${PLAN[id].log || id}_redact.json`);
  if (!fs.existsSync(f)) return null;
  const j = JSON.parse(fs.readFileSync(f, "utf8"));
  const samples = Array.isArray(j) ? j : j.samples || [];
  const off = (!Array.isArray(j) && j.t_offset) || 0;
  const byKind = {};
  for (const sm of samples) {
    const lt = mapCapT(id, sm.t - off);
    if (lt === null) continue;
    const rects = sm.rects || [{ kind: "box", x: sm.x, y: sm.y, w: sm.width ?? sm.w, h: sm.height ?? sm.h }];
    for (const r of rects) {
      if (r.x === undefined) continue;
      if (r.y >= 1080 || r.y + r.h <= 0) continue; // fully outside the viewport
      (byKind[r.kind] = byKind[r.kind] || []).push({ t: lt, x: r.x, y: r.y, w: r.w, h: r.h });
    }
  }
  const out = [];
  for (const list of Object.values(byKind)) {
    list.sort((a, b) => a.t - b.t);
    const groups = [];
    for (const r of list) {
      const g = groups[groups.length - 1];
      if (g && Math.abs(g.x - r.x) <= 3 && Math.abs(g.y - r.y) <= 3 && Math.abs(g.w - r.w) <= 3 && Math.abs(g.h - r.h) <= 3 && r.t - g.t1 < 0.25) {
        g.t1 = r.t;
      } else groups.push({ ...r, t0: r.t, t1: r.t });
    }
    groups.forEach((g, i) => out.push({
      box: [g.x, g.y, g.w, g.h],
      t0: i === 0 && g.t0 < 0.15 ? 0 : g.t0 - 0.1,   // overlap neighbours by one sample period
      t1: i === groups.length - 1 ? 99 : g.t1 + 0.1,
    }));
  }
  return out;
}

function redactions(id) {
  const log = readLog(id);
  if (log) return { boxes: log, from: "log" };
  if (PLAN[id].redactFallback) return { boxes: PLAN[id].redactFallback, from: "fallback" };
  const boxes = [];
  for (const r of byId[id].redact || []) {
    if (r.method === "blur_16" && Array.isArray(r.bbox_ref)) boxes.push({ box: r.bbox_ref, t0: 0, t1: 99 });
  }
  return { boxes, from: boxes.length ? "static" : "none" };
}

// ---- helpers --------------------------------------------------------------------------------
function stillStream(file, LEN, label, extra = "") {
  const nf = Math.ceil(LEN * 30) + 2;
  return `movie=${OVR}/${file},loop=loop=${nf}:size=1:start=0,setpts=N/30/TB,format=rgba${extra}[${label}]`;
}
function fadeAlpha(tin, tout, din = FADE, dout = 0.2) {
  let s = "";
  if (tin !== null) s += `,fade=t=in:st=${f3(Math.max(0, tin))}:d=${f3(din)}:alpha=1`;
  if (tout !== null) s += `,fade=t=out:st=${f3(tout)}:d=${f3(dout)}:alpha=1`;
  return s;
}

function capXY(meta, pos) {
  const p = meta.pad;
  const x = pos.l !== undefined ? pos.l - p.l : 1920 - pos.r - (meta.w - p.r);
  const y = pos.t !== undefined ? pos.t - p.t : 1080 - pos.b - (meta.h - p.b);
  return [Math.round(x), Math.round(y)];
}

function build(id) {
  const s = byId[id];
  const p = PLAN[id];
  const D = dur(id), T = tail(id), LEN = +(D + T).toFixed(3);
  const L = [];
  let cur = "s0", n = 0;
  const next = () => `s${++n}`;
  const notes = [];

  // 1) source normalisation -> 3840x2160 gbrp (CSS px x 2)
  // capture segments (PLAN.src, capture seconds) -> shot-local timeline; stills/no src: take as is
  let src = "0:v";
  if (p.src && p.src.length) {
    const segs = p.src;
    if (segs.length === 1) {
      L.push(`[0:v]trim=start=${f3(segs[0][0])}:end=${f3(segs[0][1])},setpts=PTS-STARTPTS[cut]`);
    } else {
      L.push(`[0:v]split=${segs.length}${segs.map((_, i) => `[sg${i}i]`).join("")}`);
      segs.forEach(([a, b], i) => L.push(`[sg${i}i]trim=start=${f3(a)}:end=${f3(b)},setpts=PTS-STARTPTS[sg${i}]`));
      L.push(`${segs.map((_, i) => `[sg${i}]`).join("")}concat=n=${segs.length}:v=1:a=0[cut]`);
    }
    src = "cut";
  }
  const head = `[${src}]setpts=PTS-STARTPTS,fps=30,tpad=stop_mode=clone:stop_duration=${f3(LEN)},trim=duration=${f3(LEN)},setpts=PTS-STARTPTS`;
  if (p.title) {
    L.push(`${head},scale=1920:1080:flags=lanczos,format=gbrp,setsar=1[s0]`);
  } else if (p.phone) {
    L.push(`${head},scale=832:1800:flags=lanczos,format=gbrp,setsar=1[scr]`);
    L.push(stillStream("phone_bg.png", LEN, "pbg", ",format=gbrp,fps=30"));
    L.push(`[pbg][scr]overlay=x=1504:y=180:format=gbrp[pc]`);
    L.push(stillStream("phone_bezel.png", LEN, "pbz"));
    L.push(`[pc][pbz]overlay=x=0:y=0:format=gbrp[s0]`);
  } else {
    L.push(`${head},scale=${SRC_W}:${SRC_H}:flags=lanczos,format=gbrp,setsar=1[s0]`);
  }

  // 2) redaction blur (source space, before the camera, so it tracks zoom)
  const red = p.title || !REDACT_SAFETY ? { boxes: [], from: REDACT_SAFETY ? "none" : "baked-in capture" } : redactions(id);
  red.boxes.forEach((r, i) => {
    const PAD = r.pad ?? 4; // log rects already include padding
    let x = Math.max(0, Math.floor((r.box[0] - PAD) * 2));
    let y = Math.max(0, Math.floor((r.box[1] - PAD) * 2));
    let w = Math.min(SRC_W - x, Math.ceil((r.box[2] + 2 * PAD) * 2));
    let h = Math.min(SRC_H - y, Math.ceil((r.box[3] + 2 * PAD) * 2));
    w -= w % 2; h -= h % 2;
    const a = `${cur}a`, b = `${cur}b`, k = `rb${i}`, o = next();
    const t0 = Math.max(0, r.t0), t1 = Math.min(LEN + 1, r.t1);
    L.push(`[${cur}]split[${a}][${b}]`);
    L.push(`[${b}]crop=w=${w}:h=${h}:x=${x}:y=${y},gblur=sigma=32:steps=3,gblur=sigma=12[${k}]`);
    L.push(`[${a}][${k}]overlay=x=${x}:y=${y}:format=gbrp:enable='between(t,${f3(t0)},${f3(t1)})'[${o}]`);
    cur = o;
  });
  if (red.boxes.length) notes.push(`redact: ${red.from} (${red.boxes.length} box)`);

  // 3) highlight rings (source space)
  highlights(id).forEach((h, i) => {
    const key = `${id}_${i + 1}`;
    const m = man.rings[key];
    const ov = (p.rings || {})[i] || {};
    const t0 = m.t0, t1 = ov.t1 ?? D;
    const tout = t1 >= D - 0.01 ? D - 0.2 : t1;
    const lab = `hl${i}`, o = next();
    L.push(stillStream(m.file, LEN, lab, fadeAlpha(t0, tout)));
    L.push(`[${cur}][${lab}]overlay=x=${m.x}:y=${m.y}:format=gbrp:enable='between(t,${f3(t0)},${f3(tout + 0.2)})'[${o}]`);
    cur = o;
  });

  // 4) camera (sub-pixel crop + high quality resample on GPU via libplacebo)
  if (!p.title) {
    const c = camExpr(id);
    const o = next();
    L.push(`[${cur}]libplacebo=w=1920:h=1080:crop_x='${c.x}':crop_y='${c.y}':crop_w='${c.w}':crop_h='${c.h}':upscaler=ewa_lanczossharp:downscaler=ewa_lanczos:format=gbrp,setsar=1[${o}]`);
    cur = o;
  }

  // 5) S19: depth blur + dim (finale transition, not a UI change)
  if (p.blur) {
    const a = `${cur}a`, b = `${cur}b`, k = "dof", o = next();
    L.push(`[${cur}]split[${a}][${b}]`);
    L.push(`[${b}]gblur=sigma=${p.blur.sigma}:steps=3[${k}]`);
    L.push(`[${a}][${k}]blend=all_expr='A+(B-A)*clip((T-${f3(p.blur.t0)})/${f3(p.blur.d)},0,1)'[${o}]`);
    cur = o;
  }
  if (p.dim) {
    const o = next();
    L.push(`color=c=black:s=1920x1080:r=30:d=${f3(LEN)},format=rgba,colorchannelmixer=aa=${p.dim.to},fade=t=in:st=0:d=${f3(D)}:alpha=1[dim]`);
    L.push(`[${cur}][dim]overlay=x=0:y=0:format=gbrp[${o}]`);
    cur = o;
  }

  // 6) clicks + drags (output space)
  // clicks: real events from 05-edit/captures/<id>_events.json (capture time -> local via PLAN.src);
  // fallback: shots.json clicks. Only events that land inside the shot window are drawn.
  let clicks = null;
  const evf = path.join(DV, "05-edit/captures", `${p.log || id}_events.json`);
  if (p.src && fs.existsSync(evf)) {
    const ev = JSON.parse(fs.readFileSync(evf, "utf8")).events || [];
    clicks = ev.filter((e) => e.type === "click").map((e) => ({ t: mapCapT(id, e.t), x: e.x, y: e.y }))
      .filter((c) => c.t !== null && c.t >= 0 && c.t <= D - 0.2);
  }
  const skip = new Set(clicks ? [] : p.clicksSkip || []);
  (clicks || (s.clicks || []).map((c) => ({ ...c, t: +(c.t - s.start).toFixed(3) }))).forEach((c, i) => {
    if (skip.has(i)) return;
    const t = +c.t.toFixed(3);
    const [cx0, cy0] = [c.x, c.y];
    const [ox, oy] = toOut(id, t, cx0, cy0);
    const lab = `ck${i}`, o = next();
    L.push(`movie=${OVR}/click.mov,setpts=PTS-STARTPTS+${f3(t)}/TB,format=rgba[${lab}]`);
    L.push(`[${cur}][${lab}]overlay=x=${Math.round(ox - 75)}:y=${Math.round(oy - 75)}:format=gbrp:eof_action=pass[${o}]`);
    cur = o;
  });
  (p.drags || []).forEach((d, i) => {
    const [ax, ay] = toOut(id, d.t0, d.from[0], d.from[1]);
    const [bx, by] = toOut(id, d.t0 + d.d, d.to[0], d.to[1]);
    const P = `clip((t-${f3(d.t0)})/${f3(d.d)},0,1)`;
    const E = P; // linear: the real slider in the capture moves at constant speed
    const lab = `dr${i}`, o = next(), lc = `drc${i}`, o2 = next();
    L.push(stillStream("drag_dot.png", LEN, lab, fadeAlpha(d.t0 - 0.12, d.t0 + d.d + 0.05, 0.12, 0.2)));
    L.push(`[${cur}][${lab}]overlay=x='${f3(ax - 75)}+(${f3(bx - ax)})*${E}':y='${f3(ay - 75)}+(${f3(by - ay)})*${E}':format=gbrp:enable='between(t,${f3(Math.max(0, d.t0 - 0.12))},${f3(d.t0 + d.d + 0.25)})'[${o}]`);
    L.push(`movie=${OVR}/click.mov,setpts=PTS-STARTPTS+${f3(Math.max(0, d.t0 - 0.1))}/TB,format=rgba[${lc}]`);
    L.push(`[${o}][${lc}]overlay=x=${Math.round(ax - 75)}:y=${Math.round(ay - 75)}:format=gbrp:eof_action=pass[${o2}]`);
    cur = o2;
  });

  // 7) badge + banner plate (output space)
  if (s.badge) {
    const b = { fadeIn: false, fadeOut: false, ...(p.badge || {}) };
    const meta = man.misc.badge;
    const [x, y] = capXY(meta, { r: 40, t: 30 });
    const tout = b.fadeOut ? D - 0.3 : null;
    const o = next();
    L.push(stillStream("badge.png", LEN, "bdg", fadeAlpha(b.fadeIn ? 0 : null, tout, 0.3, 0.3)));
    L.push(`[${cur}][bdg]overlay=x=${x}:y=${y}:format=gbrp[${o}]`);
    cur = o;
  }
  if (p.plate) {
    const pl = p.plate;
    const meta = pl.narrow ? man.misc.banner_plate_narrow : man.misc.banner_plate;
    const [x, y] = capXY(meta, pl.pos || { l: 40, t: 30 });
    const tin = pl.fadeIn ? pl.t0 : null;
    const tout = pl.fadeOut ? D - 0.3 : null;
    const o = next();
    L.push(stillStream(meta.file, LEN, "plt", fadeAlpha(tin, tout, 0.3, 0.3)));
    L.push(`[${cur}][plt]overlay=x=${x}:y=${y}:format=gbrp:enable='gte(t,${f3(pl.t0)})'[${o}]`);
    cur = o;
  }

  // 8) captions (output space): fade + 14 px rise
  const placed = {};
  (p.caps || []).forEach((c, i) => {
    const key = c.reuse || `${id}_${c.id}`;
    const meta = c.file ? man.misc.title : man.caps[key];
    let [x, y] = capXY(meta, c.pos);
    if (c.stackAbove) {
      const ref = placed[c.stackAbove];
      const refVisTop = ref.y + ref.meta.pad.t;
      y = Math.round(refVisTop - 14 - (meta.h - meta.pad.b));
    }
    if (c.stackBelow) {
      const ref = placed[c.stackBelow];
      const refVisBottom = ref.y + ref.meta.h - ref.meta.pad.b;
      y = Math.round(refVisBottom + 12 - meta.pad.t);
      if (c.pos.r !== undefined) x = Math.round(1920 - c.pos.r - (meta.w - meta.pad.r));
    }
    placed[c.id] = { x, y, meta };
    const fin = c.in !== false;
    const fout = c.out !== false;
    const t1 = Math.min(c.t1, D);
    const tout = fout ? t1 - 0.2 : null;
    const lab = `cp${i}`, o = next();
    L.push(stillStream(meta.file, LEN, lab, fadeAlpha(fin ? c.t0 : null, tout, FADE, 0.2)));
    const yexpr = fin ? `'${y}+14*pow(1-clip((t-${f3(c.t0)})/0.35,0,1),2)'` : `${y}`;
    const end = fout ? t1 : LEN;
    L.push(`[${cur}][${lab}]overlay=x=${x}:y=${yexpr}:format=gbrp:enable='between(t,${f3(c.t0)},${f3(end)})'[${o}]`);
    cur = o;
  });

  // 9) full-frame title layers (S19 / S20)
  (p.layers || []).forEach((ly, i) => {
    const lab = `ly${i}`, o = next();
    const fin = ly.t0 >= 0;
    L.push(stillStream(ly.file, LEN, lab, fin ? fadeAlpha(ly.t0, null, 0.5) : ""));
    const yexpr = fin ? `'18*pow(1-clip((t-${f3(ly.t0)})/0.6,0,1),2)'` : "0";
    L.push(`[${cur}][${lab}]overlay=x=0:y=${yexpr}:format=gbrp${fin ? `:enable='gte(t,${f3(ly.t0)})'` : ""}[${o}]`);
    cur = o;
  });

  // 10) fades to/from black, colour conversion
  let tailf = "";
  if (p.fadeFromBlack) tailf += `fade=t=in:st=0:d=${f3(p.fadeFromBlack)},`;
  if (p.fadeToBlack) tailf += `fade=t=out:st=${f3(D - p.fadeToBlack)}:d=${f3(p.fadeToBlack)},`;
  L.push(`[${cur}]fps=30,trim=duration=${f3(LEN)},setpts=PTS-STARTPTS,${tailf}scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709[v]`);

  return { text: L.join(";\n") + "\n", LEN, D, T, notes, red };
}

const report = [];
for (const s of shots) {
  if (!PLAN[s.id]) throw new Error("no plan for " + s.id);
  const r = build(s.id);
  fs.writeFileSync(path.join(FL, `${s.id}.txt`), r.text);
  report.push({
    id: s.id, start: s.start, end: s.end, duration: r.D, tail: r.T, render_length: r.LEN,
    transition_out: s.transition_out || "cut",
    input: PLAN[s.id].title ? `${OVR}/end_bg.png` : `05-edit/${s.capture_file}`,
    capture_segments: PLAN[s.id].src || null,
    input_kind: PLAN[s.id].title ? "still" : s.capture_file && s.capture_file.endsWith(".png") ? "still" : "video",
    redact: r.red.from,
  });
}
fs.writeFileSync(path.join(FL, "shots_render.json"), JSON.stringify(report, null, 2));
console.log(report.map((r) => `${r.id} len=${r.render_length} redact=${r.redact}`).join("\n"));
