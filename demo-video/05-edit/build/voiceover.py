"""Voice-over for the Demo Video: edge-tts (ru-RU-DmitryNeural) from the SRT, placed on its timecodes.

Run from demo-video/ with PYTHONIOENCODING=utf-8:
  tools/tts/.venv/Scripts/python.exe 05-edit/build/voiceover.py [voice]
Writes 05-edit/audio/parts/*.mp3, 05-edit/audio/voiceover.wav and
output/smart-irrigation-kg-demo-voice.mp4 (the original MP4 is not touched).
Prints only ASCII.
"""
import asyncio
import re
import subprocess
import sys
from pathlib import Path

import edge_tts

SRT = Path("output/smart-irrigation-kg-demo.srt")
VIDEO_IN = Path("output/smart-irrigation-kg-demo.mp4")
VIDEO_OUT = Path("output/smart-irrigation-kg-demo-voice.mp4")
PARTS = Path("05-edit/audio/parts")
WAV = Path("05-edit/audio/voiceover.wav")
VOICE = sys.argv[1] if len(sys.argv) > 1 else "ru-RU-DmitryNeural"  # e.g. ru-RU-SvetlanaNeural
TOTAL = 80.0
BASE_TEMPO = 1.10   # Dmitry reads slower than the script's 140 wpm
MAX_TEMPO = 1.40
GAP = 0.12          # pause between phrases, s
FADE_AT = 79.3      # the end card starts fading to black here (04-motion S20)

# Spoken forms for the TTS only; the burned-in subtitles keep the original spelling.
SAY = {
    "FAO-56": "ФАО пятьдесят шесть",
    "ESP32": "И-Эс-Пи тридцать два",
    "LoRaWAN": "ЛораВАН",
    "API": "эй-пи-ай",
}


def ts(s):
    h, m, rest = s.split(":")
    sec, ms = rest.split(",")
    return int(h) * 3600 + int(m) * 60 + int(sec) + int(ms) / 1000


def read_cues():
    blocks = re.split(r"\n\s*\n", SRT.read_text(encoding="utf-8").strip())
    cues = []
    for b in blocks:
        lines = b.strip().splitlines()
        a, z = [ts(x.strip()) for x in lines[1].split("-->")]
        cues.append((a, z, " ".join(l.strip() for l in lines[2:])))
    return cues


def group_sentences(cues):
    """Merge back-to-back cues that continue one sentence, so the TTS keeps natural prosody."""
    groups = []
    for a, z, text in cues:
        if groups and abs(a - groups[-1][1]) < 0.05 and not re.search(r"[.!?…]»?$", groups[-1][2]):
            pa, _, pt = groups[-1]
            groups[-1] = (pa, z, pt + " " + text)
        else:
            groups.append((a, z, text))
    return groups


def duration(path):
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
        capture_output=True, text=True, check=True)
    return float(out.stdout.strip())


async def synth(text, path):
    for k, v in SAY.items():
        text = text.replace(k, v)
    await edge_tts.Communicate(text, VOICE).save(str(path))


def main():
    PARTS.mkdir(parents=True, exist_ok=True)
    groups = group_sentences(read_cues())
    inputs, chains = [], []
    cursor = 0.0  # end of the previous phrase: phrases never overlap
    for i, (start, _end, text) in enumerate(groups):
        part = PARTS / f"{VOICE}-{i + 1:02d}.mp3"
        if not (part.exists() and part.stat().st_size > 0):  # reuse parts from an earlier run
            asyncio.run(synth(text, part))
        window = (groups[i + 1][0] if i + 1 < len(groups) else FADE_AT - 0.4) - start - GAP
        length = duration(part)
        tempo = min(MAX_TEMPO, max(BASE_TEMPO, length / window))
        at = max(start, cursor + GAP)
        cursor = at + length / tempo
        print(f"part {i + 1:02d} srt={start:6.2f}s at={at:6.2f}s drift={at - start:4.2f}s "
              f"len={length:5.2f}s tempo={tempo:.2f} end={cursor:6.2f}s")
        inputs += ["-i", str(part)]
        delay = int(at * 1000)
        chains.append(f"[{i}:a]aresample=48000,atempo={tempo:.3f},adelay={delay}|{delay}[a{i}]")
    # If speech runs past the start of the final fade, hold the end card longer, then fade.
    hold = max(0.0, cursor + 0.6 - FADE_AT)
    total = TOTAL + hold
    mix = "".join(f"[a{i}]" for i in range(len(groups)))
    fc = ";".join(chains) + f";{mix}amix=inputs={len(groups)}:normalize=0,apad,atrim=0:{total:.3f}," \
        "loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[out]"
    subprocess.run(["ffmpeg", "-hide_banner", "-v", "error", "-y", *inputs, "-filter_complex", fc,
                    "-map", "[out]", "-ac", "2", "-ar", "48000", str(WAV)], check=True)
    if hold > 0:
        vf = (f"[0:v]trim=0:{FADE_AT},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration={hold:.3f}[a];"
              f"[0:v]trim={FADE_AT}:{TOTAL},setpts=PTS-STARTPTS[b];[a][b]concat=n=2:v=1:a=0[v]")
        video = ["-filter_complex", vf, "-map", "[v]", "-c:v", "libx264", "-preset", "medium", "-crf", "16",
                 "-pix_fmt", "yuv420p", "-r", "30"]
    else:
        video = ["-map", "0:v", "-c:v", "copy"]
    subprocess.run(["ffmpeg", "-hide_banner", "-v", "error", "-y", "-i", str(VIDEO_IN), "-i", str(WAV),
                    *video, "-map", "1:a", "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
                    "-t", f"{total:.3f}", "-movflags", "+faststart", str(VIDEO_OUT)], check=True)
    print(f"groups={len(groups)} speech_end={cursor:.2f}s hold={hold:.2f}s total={total:.2f}s video={VIDEO_OUT}")


if __name__ == "__main__":
    main()
