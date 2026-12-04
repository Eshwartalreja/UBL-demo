"""The voice agent's speech check (same as the Whisper fallback's engine, tuned on the
real speakers and mic): a phrase counts only if it holds voiced (pitch) speech
at a speaking level. Faint echo, blips, sighs, taps and fans are not sent.
Used when a request asks for gate=voice. Needs numpy."""
import numpy as np


def voiced_seconds(audio):
    n = len(audio) // 480
    if not n:
        return 0.0
    frames = audio[:n * 480].reshape(n, 480)
    rms = np.sqrt(np.mean(frames ** 2, axis=1))
    voiced = 0
    for f in frames[rms > 0.015]:
        f = f - f.mean()
        energy = np.dot(f, f)
        if energy <= 0:
            continue
        ac = np.array([np.dot(f[:-lag], f[lag:]) for lag in range(40, 201, 2)]) / energy   # 400..80 Hz
        voiced += ac.max() > 0.45
    return voiced * 0.03


def has_speech(pcm_bytes, min_seconds=0.12):
    """In live tests a faint blip (0.12 s, peak 0.05) became "Yeah." and a sigh
    (0.21 s, peak 0.06) became "Pfff, ha."; both fail this check."""
    audio = np.frombuffer(pcm_bytes, '<i2').astype(np.float32) / 32768
    voiced = voiced_seconds(audio)
    n = len(audio) // 480
    peak = float(np.sqrt(np.max(np.mean(audio[:n * 480].reshape(n, 480) ** 2, axis=1)))) if n else 0.0
    return (voiced >= min_seconds and peak >= 0.08) or (voiced >= 0.4 and peak >= 0.04)
