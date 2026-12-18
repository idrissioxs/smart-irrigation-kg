// Applies 04-motion/filters/<ID>.txt to the shot source and writes one clip per shot.
// Usage (cwd does not matter; ffmpeg is run with cwd = demo-video/ because filters use relative movie= paths):
//   node demo-video/04-motion/overlays/_build/render_shots.js --out <dir> [--crf 16] [--preset slow] [ID ...]
// Without IDs renders all 21 shots. Prints the exact ffmpeg command for each shot.
const fs = require("fs");
const path = require("path");
const cp = require("child_process");
const DV = path.resolve(__dirname, "../../..");
const list = JSON.parse(fs.readFileSync(path.join(DV, "04-motion/filters/shots_render.json"), "utf8"));

const args = process.argv.slice(2);
const opt = { out: null, crf: "16", preset: "medium" };
const ids = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--out") opt.out = path.resolve(args[++i]);
  else if (args[i] === "--crf") opt.crf = args[++i];
  else if (args[i] === "--preset") opt.preset = args[++i];
  else ids.push(args[i]);
}
if (!opt.out) { console.error("--out <dir> is required"); process.exit(2); }
fs.mkdirSync(opt.out, { recursive: true });

for (const s of list) {
  if (ids.length && !ids.includes(s.id)) continue;
  const input = s.input_kind === "still"
    ? ["-loop", "1", "-framerate", "30", "-t", String(s.render_length), "-i", s.input]
    : ["-i", s.input];
  const out = path.join(opt.out, `${s.id}.mp4`);
  const a = ["-hide_banner", "-v", "error", "-y", ...input, "-/filter_complex", `04-motion/filters/${s.id}.txt`,
    "-map", "[v]", "-an", "-c:v", "libx264", "-preset", opt.preset, "-crf", opt.crf, "-pix_fmt", "yuv420p",
    "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv", out];
  console.log(`[${s.id}] ffmpeg ${a.map((x) => (/[\s\[\]]/.test(x) ? `"${x}"` : x)).join(" ")}`);
  const t0 = Date.now();
  try {
    cp.execFileSync("ffmpeg", a, { cwd: DV, stdio: "inherit" });
    console.log(`[${s.id}] done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  } catch (e) {
    console.log(`[${s.id}] FAILED`);
    process.exitCode = 1;
  }
}
