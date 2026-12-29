"""Generate the optional Class Island reminder chimes (44.1 kHz mono 16-bit WAV).

Run from the project root:  python scripts/generate-sounds.py
The default `class-chime.wav` is produced by scripts/generate-chime.js; this script
adds three alternative timbres used by the 4.0 sound picker.
"""
from pathlib import Path
import math
import wave

import numpy as np

SR = 44100
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "sounds"


def midi(note):
    return 440.0 * 2 ** ((note - 69) / 12)


def env(n, attack=0.008, decay=6.0):
    x = np.arange(n) / SR
    return (1 - np.exp(-x / max(attack, 1e-4))) * np.exp(-x * decay)


def partial(freq, n, gain=1.0, detune=0.0, kind="sine"):
    x = np.arange(n) / SR
    f = freq * (1 + detune)
    if kind == "bell":
        return gain * (
            np.sin(2 * np.pi * f * x)
            + 0.42 * np.sin(2 * np.pi * f * 2.76 * x) * np.exp(-x * 3)
            + 0.18 * np.sin(2 * np.pi * f * 5.4 * x) * np.exp(-x * 6)
        )
    if kind == "marimba":
        return gain * (
            np.sin(2 * np.pi * f * x)
            + 0.24 * np.sin(2 * np.pi * f * 4 * x) * np.exp(-x * 12)
        )
    if kind == "glass":
        return gain * (
            np.sin(2 * np.pi * f * x)
            + 0.3 * np.sin(2 * np.pi * f * 2 * x + 0.4)
            + 0.16 * np.sin(2 * np.pi * f * 3 * x + 1.1) * np.exp(-x * 4)
        )
    return gain * np.sin(2 * np.pi * f * x)


def render(duration, notes):
    """notes: list of (start, midi_note, gain, decay, kind, detune)"""
    n_total = int(duration * SR)
    buf = np.zeros(n_total)
    for start, note, gain, decay, kind, detune in notes:
        length = int(min(duration - start, max(0.25, decay * 0.55)))
        if length <= 0:
            continue
        n = int(length * SR)
        voice = partial(midi(note), n, gain, detune, kind) * env(n, 0.004, 1 / max(decay, 0.05))
        i0 = int(start * SR)
        end = min(n_total, i0 + n)
        buf[i0:end] += voice[: end - i0]
    return buf


def soft_limit(signal, drive=1.25):
    return np.tanh(signal * drive) / np.tanh(drive)


def write_wav(name, signal, peak_target=0.86):
    peak = float(np.max(np.abs(signal))) or 1.0
    signal = signal / peak * peak_target
    # short fade-in/out to avoid clicks
    fade_in = int(0.004 * SR)
    fade_out = int(0.09 * SR)
    signal[:fade_in] *= np.linspace(0, 1, fade_in)
    signal[-fade_out:] *= np.linspace(1, 0, fade_out)
    pcm = np.int16(np.clip(signal, -1, 1) * 32767)
    path = OUT / name
    OUT.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(SR)
        handle.writeframes(pcm.tobytes())
    print("wrote", path.name, f"{len(signal) / SR:.2f}s")


def build_glass():
    # Airy high bell arpeggio: E6 - G#6 - B6 with a soft octave halo.
    notes = [
        (0.00, 88, 1.0, 0.55, "bell", -0.002),
        (0.11, 92, 0.85, 0.5, "bell", 0.002),
        (0.22, 95, 0.75, 0.45, "bell", 0.0),
        (0.22, 76, 0.25, 0.9, "glass", 0.003),
        (0.36, 88, 0.5, 0.4, "bell", 0.003),
    ]
    return soft_limit(render(1.6, notes), 1.1)


def build_marimba():
    # Warm wooden cascade: C5 - E5 - G5 - C6 with a mallet click.
    notes = [
        (0.00, 72, 1.0, 0.24, "marimba", 0.0),
        (0.10, 76, 0.88, 0.25, "marimba", 0.002),
        (0.20, 79, 0.84, 0.27, "marimba", 0.0),
        (0.32, 84, 0.9, 0.32, "marimba", 0.002),
        (0.32, 72, 0.3, 0.5, "sine", 0.0),
    ]
    body = render(1.5, notes)
    click = np.random.default_rng(4).standard_normal(len(body)) * 0.012
    click *= np.exp(-np.arange(len(body)) / (0.01 * SR))
    return soft_limit(body + click, 1.2)


def build_aurora():
    # Soft synth arpeggio with a dreamy fifth drone: A4 - C#5 - E5 - A5.
    notes = [
        (0.00, 69, 1.0, 0.42, "glass", -0.002),
        (0.14, 73, 0.9, 0.42, "glass", 0.002),
        (0.28, 76, 0.88, 0.46, "glass", 0.0),
        (0.42, 81, 0.95, 0.6, "glass", 0.003),
        (0.00, 57, 0.35, 0.95, "sine", 0.0),
        (0.14, 64, 0.28, 0.85, "sine", 0.001),
        (0.28, 69, 0.24, 0.8, "sine", 0.0),
    ]
    return soft_limit(render(1.9, notes), 1.15)


if __name__ == "__main__":
    write_wav("glass.wav", build_glass())
    write_wav("marimba.wav", build_marimba())
    write_wav("aurora.wav", build_aurora())
