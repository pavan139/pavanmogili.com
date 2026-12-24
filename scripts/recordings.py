#!/usr/bin/env python3
"""Packs the recordings that the page's sounds are made of.

They come from Button Sounds by Josh Comeau (https://github.com/joshwcomeau/button-sounds, MIT
License): keys, switches, latches and locks, each pressed and let go several times in front of a
microphone. This cuts out the takes that are needed, trims them, and packs them with a byte to a
sample. src/wall/takes.ts unpacks them and says what each is used for.

The license asks for its text to go along with every copy: see public/sounds.txt.

    npm pack button-sounds@1.0.2         (fetches button-sounds-1.0.2.tgz)
    pip install numpy                    (and ffmpeg has to be there)
    python scripts/recordings.py button-sounds-1.0.2.tgz

It writes src/generated/recordings.bin and src/generated/recordings.json.
"""

import json
import subprocess
import sys
import tarfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "src/generated/recordings.json"  # the sound itself goes beside it, in recordings.bin

FULL = 48_000
RATE = 24_000
CURVE = 5.5
# In each file one press follows the other: the first after a second, the next a second later, and
# every key comes up again 200 ms after it went down.
PRESS, RELEASE = 0.0, 0.2
LONG = {"down": 0.19, "up": 0.6}

# What is used: a file, whether the key goes down or comes up, and which of its takes. (Left out are
# those that stand out from the others: a second blow, a scratch, a hand on the table.)
WANTED: dict[str, tuple[int, ...]] = {
    # keyboards, from the lightest touch to the heaviest key
    "uhk-soft:down": (1, 2, 3, 4),
    "uhk-soft:up": (2, 3, 4, 5),
    "uhk-medium:down": (1, 2, 5, 6),
    "uhk-medium:up": (1, 2, 4, 5),
    "uhk-space:down": (1, 2, 3, 4),
    "hi75-soft:up": (1, 2, 4, 5),
    "hi75-hard:up": (1, 2, 3, 4),
    "hi75-space:up": (1, 2, 3, 4),
    "halo-space:up": (1, 2, 5, 6),
    "asus-kbd-soft:up": (1, 3, 4, 6),
    "asus-kbd-medium:down": (1, 2, 3, 5),
    "asus-kbd-hard:down": (1, 2, 3, 4),
    "asus-kbd-space:up": (1, 2, 4, 6),
    # knobs, buttons and switches
    "hi75-knob:down": (1, 2, 5, 6),
    "ergo-mx:down": (1, 2, 3, 5),
    "synth-off:down": (1, 3, 4, 5),
    "heated-blanket:up": (1, 2, 4, 5),
    "led-blacklight:down": (1, 2, 3, 4),
    "raddy-low:up": (1, 2, 3, 4),
    "raddy-medium:down": (1, 2, 4, 5),
    "raddy-high:down": (1, 2, 3, 4),
    "sd-clicky:down": (1, 2, 3, 4),
    "sd-resonant:up": (1, 2, 4, 5),
    "treadmill-flinty:down": (1, 2, 3, 4),
    "treadmill-pitched:up": (1, 2, 3, 4),
    "guitar-toggle-off:up": (1, 2, 4, 5),
    "treadmill-sharp:up": (1, 2, 3, 4),
    # what latches, locks and gives way
    "camera-latch:down": (1, 2, 3, 4),
    "lock-closed:down": (1, 2, 3, 4),
    "popper-empty:up": (1, 2, 3, 4),
    # and two blunt ones that go under the others
    "low-thumps:down": (1, 2, 3, 5),
    "low-thumps:up": (1, 2, 3, 6),
}


def decode(mp3: bytes) -> np.ndarray:
    cmd = ["ffmpeg", "-v", "error", "-i", "pipe:0", "-ac", "1", "-ar", str(FULL), "-f", "f32le", "pipe:1"]
    raw = subprocess.run(cmd, input=mp3, stdout=subprocess.PIPE, check=True).stdout
    return np.frombuffer(raw, dtype="<f4").astype(np.float64)


def cut(x: np.ndarray, part: str, take: int) -> np.ndarray:
    """One press or release, from just before it is heard until it has died away."""
    start = int((take + (PRESS if part == "down" else RELEASE)) * FULL)
    y = x[start : start + int(LONG[part] * FULL)]
    # (nothing below 70 Hz: that is the table it stood on)
    n = 1 << int(np.ceil(np.log2(len(y) * 2)))
    f = np.fft.rfftfreq(n, 1 / FULL)
    # (and nothing above 11 kHz, which half of the rate could not hold)
    keep = (f / 70) ** 4 / (1 + (f / 70) ** 4) / np.sqrt(1 + (f / 10_400) ** 24)
    y = np.fft.irfft(np.fft.rfft(y, n) * keep, n)[: len(y)]
    loud = np.sqrt(np.convolve(y * y, np.ones(96) / 96, "same"))
    top = loud.max()
    first = int(np.argmax(np.abs(y) > np.abs(y).max() * 0.02))
    last = int(np.nonzero(loud > top * 10 ** (-42 / 20))[0][-1])
    a = max(0, first - 48)
    b = min(len(y), last + 240)
    y = y[a:b:2].copy()
    # (it begins and ends in silence)
    head, tail = min(24, len(y) // 8), min(240, len(y) // 4)
    y[:head] *= np.sin(np.linspace(0, np.pi / 2, head)) ** 2
    y[-tail:] *= np.cos(np.linspace(0, np.pi / 2, tail)) ** 2
    return y * 0.9 / np.abs(y).max()


def pack(y: np.ndarray) -> np.ndarray:
    """One byte for each sample, with finer steps where it is soft (src/wall/takes.ts undoes it)."""
    return np.round(np.sign(y) * np.log1p(np.abs(y) * (np.exp(CURVE) - 1)) / CURVE * 127).astype(np.int8)


def main() -> None:
    files: dict[str, np.ndarray] = {}
    data = bytearray()
    index: dict[str, list[int]] = {}
    with tarfile.open(sys.argv[1]) as tar:
        for name, takes in WANTED.items():
            file, part = name.split(":")
            if file not in files:
                files[file] = decode(tar.extractfile(f"package/assets/{file}.mp3").read())
            packed = [pack(cut(files[file], part, take)).tobytes() for take in takes]
            # (they lie one after the other in the file: how many bytes each has is enough)
            index[name] = [len(p) for p in packed]
            data += b"".join(packed)
            print(f"{name:22s} " + ", ".join(f"{len(p) / RATE * 1000:.0f} ms" for p in packed))
    OUT.with_suffix(".bin").write_bytes(bytes(data))
    OUT.write_text(json.dumps(index, separators=(",", ":")) + "\n")
    print(f"{len(data) / 1024:.1f} KB")


if __name__ == "__main__":
    main()
