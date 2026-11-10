"""Render the game's spoken lines with the Kokoro neural voice model and pack them for the game.

    node tools/voice/lines.mjs > lines.json
    python tools/voice/render.py --model kokoro-v1.0.onnx --voices voices-v1.0.bin --lines lines.json \
        --work voice-work --pack src/assets/voice.pack --index src/assets/voice.json

Needs `pip install kokoro-onnx` and ffmpeg on the PATH. The model files come from the kokoro-onnx releases page
(github.com/thewh1teagle/kokoro-onnx, tag model-files-v1.0). Clips already in --work are reused; pass --force
to render everything again.
"""
import argparse
import json
import os
import subprocess
import sys

import numpy as np

# who speaks with which voice: (voice, language, speed)
CAST = {
    "ECHO": ("am_michael", "en-us", 1.0),
    "VEY": ("bf_emma", "en-gb", 0.88),
    "NARRATOR": ("bm_george", "en-gb", 0.93),
    "ARCHIVE": ("bf_emma", "en-gb", 0.94),   # Vey again, years earlier, dictating her logs
    "TOMAS": ("am_michael", "en-us", 0.9),   # the man ECHO was taught to sound like
}
TARGET_RMS = 10 ** (-21 / 20)   # speech level of every clip
PEAK = 10 ** (-1.5 / 20)


def tidy(x, sr):
    """Trim the silence around a take, bring it to a common level and soften the edges."""
    x = np.asarray(x, dtype=np.float32).reshape(-1)
    loud = np.flatnonzero(np.abs(x) > 10 ** (-42 / 20))
    if loud.size:
        a = max(0, loud[0] - int(0.03 * sr))
        b = min(x.size, loud[-1] + int(0.14 * sr))
        x = x[a:b]
    frame = int(0.02 * sr)
    n = x.size // frame
    if n:
        rms = np.sqrt((x[: n * frame].reshape(n, frame) ** 2).mean(axis=1))
        voiced = rms[rms > rms.max() * 0.1]
        if voiced.size:
            x = x * (TARGET_RMS / np.sqrt((voiced ** 2).mean()))
    over = np.abs(x) > PEAK * 0.7
    if np.any(np.abs(x) > PEAK):  # rare: round off the loudest peaks instead of clipping them
        knee = PEAK * 0.7
        x = np.where(over, np.sign(x) * (knee + (PEAK - knee) * np.tanh((np.abs(x) - knee) / (PEAK - knee))), x)
    fi, fo = int(0.004 * sr), int(0.03 * sr)
    if x.size > fi + fo:
        x[:fi] *= np.linspace(0, 1, fi, dtype=np.float32)
        x[-fo:] *= np.linspace(1, 0, fo, dtype=np.float32)
    return x.astype(np.float32)


def encode(x, sr, path, bitrate):
    pcm = (np.clip(x, -1, 1) * 32767).astype("<i2").tobytes()
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "s16le", "-ar", str(sr), "-ac", "1", "-i", "pipe:0",
           "-c:a", "libmp3lame", "-b:a", bitrate, "-ar", str(sr), "-ac", "1", path]
    subprocess.run(cmd, input=pcm, check=True)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--model", required=True)
    ap.add_argument("--voices", required=True)
    ap.add_argument("--lines", required=True)
    ap.add_argument("--work", required=True, help="folder for the individual clips")
    ap.add_argument("--pack", required=True)
    ap.add_argument("--index", required=True)
    ap.add_argument("--bitrate", default="48k")
    ap.add_argument("--only", default="", help="comma separated speakers to render (default: all)")
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()

    from kokoro_onnx import Kokoro

    with open(args.lines, encoding="utf-8-sig") as f:
        lines = json.load(f)
    os.makedirs(args.work, exist_ok=True)
    meta_path = os.path.join(args.work, "clips.json")
    meta = {}
    if os.path.exists(meta_path) and not args.force:
        with open(meta_path, encoding="utf-8") as f:
            meta = json.load(f)
    only = {s.strip().upper() for s in args.only.split(",") if s.strip()}

    kokoro = None
    for i, line in enumerate(lines):
        voice, lang, speed = CAST[line["who"]]
        key = f"{voice}|{lang}|{speed}|{line['say']}"
        path = os.path.join(args.work, line["id"] + ".mp3")
        have = meta.get(line["id"])
        if have and have["key"] == key and os.path.exists(path):
            continue
        if only and line["who"] not in only:
            continue
        if kokoro is None:
            kokoro = Kokoro(args.model, args.voices)
        samples, sr = kokoro.create(line["say"], voice=voice, speed=speed, lang=lang)
        x = tidy(samples, sr)
        encode(x, sr, path, args.bitrate)
        meta[line["id"]] = {"key": key, "dur": round(x.size / sr, 2), "who": line["who"]}
        print(f"[{i + 1}/{len(lines)}] {line['who']:8s} {x.size / sr:5.1f}s  {line['say'][:70]}", flush=True)
        with open(meta_path, "w", encoding="utf-8") as f:
            json.dump(meta, f)

    # pack: clips back to back, plus an index of [offset, bytes, seconds] per line id
    index, blob, missing = {}, bytearray(), 0
    for line in lines:
        path = os.path.join(args.work, line["id"] + ".mp3")
        if line["id"] not in meta or not os.path.exists(path):
            missing += 1
            continue
        with open(path, "rb") as f:
            data = f.read()
        index[line["id"]] = [len(blob), len(data), meta[line["id"]]["dur"]]
        blob += data
    with open(args.pack, "wb") as f:
        f.write(blob)
    with open(args.index, "w", encoding="utf-8", newline="\n") as f:
        json.dump({"v": 1, "cast": {k: v[0] for k, v in CAST.items()}, "clips": index}, f, separators=(",", ":"))
        f.write("\n")
    total = sum(v[2] for v in index.values())
    print(f"packed {len(index)} lines, {total:.0f}s of speech, {len(blob) / 1e6:.2f} MB" + (f" ({missing} lines not rendered)" if missing else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
