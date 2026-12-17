#!/usr/bin/env bash
# QC of screen captures: ffprobe summary + one contact sheet (6 evenly spaced frames, 1920 px wide) per clip.
# Usage: bash demo-video/05-edit/build/qc_captures.sh [out_dir]
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
CAP="$HERE/../captures"
OUT="${1:-$HERE/qc}"
mkdir -p "$OUT"
printf "%-6s %-10s %-8s %-6s %-8s\n" id size fps frames dur_s
for f in "$CAP"/S*.mp4; do
  id="$(basename "$f" .mp4)"
  read -r w h r n < <(ffprobe -v error -select_streams v:0 -show_entries stream=width,height,r_frame_rate,nb_frames -of csv=p=0 "$f" | tr -d '\r' | tr ',' ' ')
  d="$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f" | tr -d '\r')"
  printf "%-6s %-10s %-8s %-6s %-8s\n" "$id" "${w}x${h}" "$r" "$n" "$d"
  step=$(( n / 6 > 0 ? n / 6 : 1 ))
  ffmpeg -v error -y -i "$f" -vf "select='not(mod(n\,$step))',scale=960:-1,tile=2x3" -frames:v 1 "$OUT/${id}_sheet.png"
  ffmpeg -v error -y -sseof -0.1 -i "$f" -frames:v 1 -vf scale=1920:-1 "$OUT/${id}_last.png"
done
for p in "$CAP"/*.png; do
  printf "%-12s %s\n" "$(basename "$p")" "$(ffprobe -v error -show_entries stream=width,height -of csv=p=0 "$p")"
done
