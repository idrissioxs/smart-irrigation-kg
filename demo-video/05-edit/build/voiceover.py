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
MAX_TEMPO = 1.35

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
    for i, (start, _end, text) in enumerate(groups):
        part = PARTS / f"{VOICE}-{i + 1:02d}.mp3"
        if not (part.exists() and part.stat().st_size > 0):  # reuse parts from an earlier run
            asyncio.run(synth(text, part))
        window = (groups[i + 1][0] if i + 1 < len(groups) else TOTAL) - start - 0.1
        length = duration(part)
        tempo = min(MAX_TEMPO, max(1.0, length / window))
        print(f"part {i + 1:02d} start={start:6.2f}s len={length:5.2f}s window={window:5.2f}s tempo={tempo:.2f}")
        inputs += ["-i", str(part)]
        delay = int(start * 1000)
        chains.append(f"[{i}:a]aresample=48000,atempo={tempo:.3f},adelay={delay}|{delay}[a{i}]")
    mix = "".join(f"[a{i}]" for i in range(len(groups)))
    fc = ";".join(chains) + f";{mix}amix=inputs={len(groups)}:normalize=0,apad,atrim=0:{TOTAL}," \
        "loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[out]"
    subprocess.run(["ffmpeg", "-hide_banner", "-v", "error", "-y", *inputs, "-filter_complex", fc,
                    "-map", "[out]", "-ac", "2", "-ar", "48000", str(WAV)], check=True)
    subprocess.run(["ffmpeg", "-hide_banner", "-v", "error", "-y", "-i", str(VIDEO_IN), "-i", str(WAV),
                    "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
                    "-t", str(TOTAL), "-movflags", "+faststart", str(VIDEO_OUT)], check=True)
    print(f"groups={len(groups)} wav={WAV} video={VIDEO_OUT}")


if __name__ == "__main__":
    main()
