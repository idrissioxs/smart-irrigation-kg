#!/usr/bin/env bash
# Final assembly of the Smart Irrigation KG Demo Video (no voice-over).
# Run from demo-video/:  bash 05-edit/build/build.sh
# Needs rendered shots in 05-edit/build/shots/ :
#   node 04-motion/overlays/_build/render_shots.js --out 05-edit/build/shots --preset medium --crf 16
set -euo pipefail
cd "$(dirname "$0")/../.."           # -> demo-video/
S=05-edit/build/shots
G=05-edit/build/groups
OUT=output/smart-irrigation-kg-demo.mp4
mkdir -p "$G" output

enc=(-c:v libx264 -preset medium -crf 16 -pix_fmt yuv420p -r 30
     -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv)

# 1) groups: shots inside a group are joined back-to-back (concat filter, re-encode)
group() {  # name shot...
  local name=$1; shift
  local inputs=() fc="" i=0
  for id in "$@"; do inputs+=(-i "$S/$id.mp4"); fc+="[$i:v]"; i=$((i+1)); done
  fc+="concat=n=$i:v=1:a=0,settb=1/30,fps=30[v]"
  ffmpeg -hide_banner -v error -y "${inputs[@]}" -filter_complex "$fc" -map "[v]" -an "${enc[@]}" "$G/$name.mp4"
}
group A S01 S02
group B S03B1 S03B2 S04 S05 S06 S07 S08 S09 S10 S11 S12 S13 S14
group C S15B S16
group D S17 S18
group E S19
group F S20

# 2) groups joined with xfade (offsets = absolute time, total 80.0 s; see 04-motion/motion-spec.md)
# 3) burned-in subtitles from the approved script + silent AAC track for player compatibility
SUBSTYLE="FontName=Segoe UI,FontSize=15,PrimaryColour=&H00FFFFFF,OutlineColour=&H80000000,BackColour=&H99000000,BorderStyle=4,Outline=0,Shadow=0,MarginV=22"
ffmpeg -hide_banner -v error -y \
  -i "$G/A.mp4" -i "$G/B.mp4" -i "$G/C.mp4" -i "$G/D.mp4" -i "$G/E.mp4" -i "$G/F.mp4" \
  -f lavfi -t 80 -i "anullsrc=r=48000:cl=stereo" \
  -filter_complex "\
[0:v][1:v]xfade=transition=fade:duration=0.4:offset=12.5[x1];\
[x1][2:v]xfade=transition=slideleft:duration=0.5:offset=61.0[x2];\
[x2][3:v]xfade=transition=slideleft:duration=0.5:offset=64.5[x3];\
[x3][4:v]xfade=transition=fade:duration=0.4:offset=72.0[x4];\
[x4][5:v]xfade=transition=fade:duration=0.4:offset=75.2[x5];\
[x5]subtitles=02-script/subtitles.srt:charenc=UTF-8:force_style='$SUBSTYLE',format=yuv420p[v]" \
  -map "[v]" -map 6:a -t 80 "${enc[@]}" -c:a aac -b:a 192k -ar 48000 -movflags +faststart "$OUT"

cp 02-script/subtitles.srt output/smart-irrigation-kg-demo.srt
ffprobe -v error -show_entries format=duration:stream=codec_name,width,height,r_frame_rate -of compact "$OUT"
