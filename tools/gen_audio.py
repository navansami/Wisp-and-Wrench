"""Procedural soundtrack + sound effects for Wisp & Wrench.

Music loops are rendered with circular reverb so they wrap seamlessly.
Outputs: game/assets/audio/music/*.ogg, game/assets/audio/sfx/*.wav|ogg
"""
import os

import numpy as np
import soundfile as sf
from scipy.signal import butter, lfilter, sosfilt

SR = 44100
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MUSIC = os.path.join(ROOT, "game", "assets", "audio", "music")
SFX = os.path.join(ROOT, "game", "assets", "audio", "sfx")
rng = np.random.default_rng(7)


def t_(d):
    return np.arange(int(d * SR)) / SR


def midi(n):
    return 440.0 * 2 ** ((n - 69) / 12)


def lp(x, hz, order=2):
    sos = butter(order, hz / (SR / 2), "low", output="sos")
    return sosfilt(sos, x, axis=0)


def hp(x, hz, order=2):
    sos = butter(order, hz / (SR / 2), "high", output="sos")
    return sosfilt(sos, x, axis=0)


def bp(x, lo, hi, order=2):
    sos = butter(order, [lo / (SR / 2), hi / (SR / 2)], "band", output="sos")
    return sosfilt(sos, x, axis=0)


def env(n, a, r, sustain=True):
    e = np.ones(n)
    na, nr = int(a * SR), int(r * SR)
    na = min(na, n)
    e[:na] = np.linspace(0, 1, na) if na else 1
    if nr:
        nr = min(nr, n)
        e[-nr:] *= np.linspace(1, 0, nr) ** 2
    return e


def expdecay(n, tau):
    return np.exp(-np.arange(n) / (tau * SR))


# ----------------------------------------------------------------- instruments

def pad(freqs, dur, bright=1800, detune=0.004):
    tt = t_(dur)
    out = np.zeros(len(tt))
    for f in freqs:
        for d in (-detune, 0, detune):
            ff = f * (1 + d)
            ph = rng.uniform(0, 2 * np.pi)
            for h in range(1, 10):
                out += np.sin(2 * np.pi * ff * h * tt + ph * h) / h ** 1.25
    out = lp(out, bright)
    out *= env(len(tt), dur * 0.35, dur * 0.4)
    return out / (len(freqs) * 3 * 2.2)


def pluck(f, dur=2.5, damp=0.996, bright=0.5):
    n = int(dur * SR)
    p = max(int(SR / f), 2)
    buf = rng.uniform(-1, 1, p) * bright + np.sin(np.linspace(0, 2 * np.pi, p)) * (1 - bright)
    out = np.zeros(n)
    for i in range(n):
        out[i] = buf[i % p]
        buf[i % p] = damp * 0.5 * (buf[i % p] + buf[(i + 1) % p])
    return lp(out, 5000) * env(n, 0.002, 0.3)


def bell(f, dur=4.0, amp=1.0):
    tt = t_(dur)
    partials = [(1, 1, 1.0), (2.0, 0.5, 0.6), (2.76, 0.35, 0.4), (5.4, 0.2, 0.25), (8.93, 0.1, 0.15)]
    out = np.zeros(len(tt))
    for ratio, a, tau in partials:
        out += a * np.sin(2 * np.pi * f * ratio * tt) * np.exp(-tt / (tau * dur * 0.5))
    return out * env(len(tt), 0.003, 0.05) * amp * 0.35


def celesta(f, dur=2.0):
    tt = t_(dur)
    out = np.sin(2 * np.pi * f * tt) + 0.3 * np.sin(2 * np.pi * f * 4 * tt) * np.exp(-tt * 9)
    return out * np.exp(-tt * 2.2) * env(len(tt), 0.002, 0.05) * 0.4


def sub(f, dur):
    tt = t_(dur)
    return np.sin(2 * np.pi * f * tt) * env(len(tt), 0.4, 0.8) * 0.35


def place(track, sig, at):
    i = int(at * SR) % len(track)
    n = len(sig)
    end = i + n
    if end <= len(track):
        track[i:end] += sig
    else:  # wrap for seamless loops
        k = len(track) - i
        track[i:] += sig[:k]
        track[: n - k] += sig[k:]


def circ_reverb(x, seconds=3.2, wet=0.35, tone=4500):
    n = len(x)
    ir_n = int(seconds * SR)
    ir = rng.standard_normal(ir_n) * np.exp(-np.arange(ir_n) / (seconds * SR / 6.5))
    ir = lp(ir, tone)
    ir /= np.sqrt(np.sum(ir ** 2))
    h = np.zeros(n)
    h[:ir_n] = ir
    y = np.real(np.fft.ifft(np.fft.fft(x) * np.fft.fft(h)))
    return x * (1 - wet) + y * wet * 1.6


def write_ogg(path, data):
    """libsndfile's vorbis encoder crashes on big single writes; stream in blocks."""
    data = np.asarray(data, dtype=np.float32)
    ch = 1 if data.ndim == 1 else data.shape[1]
    with sf.SoundFile(path, "w", SR, ch, format="OGG", subtype="VORBIS") as f:
        for i in range(0, len(data), 4096):
            f.write(data[i:i + 4096])


def master(x, peak=0.85):
    x = x - np.mean(x)
    x = np.tanh(x / (np.max(np.abs(x)) + 1e-9) * 1.25)
    return x / np.max(np.abs(x)) * peak


def stereo(l, r):
    return np.stack([l, r], axis=1)


def wide(x, delay_ms=11):
    d = int(delay_ms / 1000 * SR)
    return stereo(x, np.roll(x, d))


# ----------------------------------------------------------------- music

def compose(name, bpm, bars, chords, scale, root, density, mood):
    beat = 60 / bpm
    bar = beat * 4
    dur = bar * bars
    n = int(dur * SR)
    L = np.zeros(n)
    R = np.zeros(n)
    for b in range(bars):
        ch = chords[b % len(chords)]
        freqs = [midi(root + c) for c in ch]
        p = pad(freqs, bar * 1.6, bright=1400 if mood == "dormant" else 2400)
        place(L, p * 0.9, b * bar)
        place(R, p * 0.9, b * bar + 0.013)
        place(L, sub(midi(root + ch[0] - 12), bar * 1.1), b * bar)
        place(R, sub(midi(root + ch[0] - 12), bar * 1.1), b * bar)
        # melody / arpeggio
        steps = 8
        for s in range(steps):
            if rng.random() > density:
                continue
            deg = rng.choice(scale)
            octave = 12 if rng.random() < 0.7 else 24
            f = midi(root + deg + octave)
            at = b * bar + s * beat / 2 + rng.uniform(-0.01, 0.01)
            if mood == "dormant":
                sig = bell(f, 3.5, 0.5)
            elif mood == "wisp":
                sig = celesta(f, 2.2)
            else:
                sig = pluck(f, 2.4, bright=0.35) * 0.55
            pan = rng.uniform(0.25, 0.75)
            place(L, sig * (1 - pan) * 1.4, at)
            place(R, sig * pan * 1.4, at)
        if mood in ("living", "finale") and b % 2 == 1:
            # gentle bell answer
            f = midi(root + ch[-1] + 24)
            place(L, bell(f, 4.0, 0.5), b * bar + beat * 3)
            place(R, bell(f, 4.0, 0.5), b * bar + beat * 3 + 0.02)
    L = circ_reverb(L, 3.6, 0.45)
    R = circ_reverb(R, 3.9, 0.45)
    out = master(stereo(L, R))
    os.makedirs(MUSIC, exist_ok=True)
    write_ogg(os.path.join(MUSIC, name + ".ogg"), out)
    print("music", name, round(dur, 1), "s")


def make_music():
    minor = [0, 2, 3, 5, 7, 10]
    major = [0, 2, 4, 7, 9, 11]
    compose("dormant", 64, 16, [[0, 3, 7, 10], [-4, 0, 3, 7], [-9, -5, 0, 3], [-2, 2, 5, 9]], minor, 50, 0.22, "dormant")
    compose("living", 80, 16, [[0, 4, 7, 11], [5, 9, 12, 16], [-3, 0, 4, 7], [7, 11, 14, 17]], major, 50, 0.5, "living")
    compose("wisp_theme", 72, 8, [[0, 4, 7, 14], [-3, 0, 4, 11], [5, 9, 12, 16], [7, 11, 14, 19]], major, 62, 0.65, "wisp")
    compose("finale", 70, 12, [[0, 4, 7, 14], [5, 9, 12, 19], [-3, 4, 7, 12], [7, 11, 14, 18], [2, 5, 9, 14], [7, 11, 14, 19]], major, 50, 0.55, "finale")


def make_ambience():
    os.makedirs(MUSIC, exist_ok=True)
    d = 24.0
    n = int(d * SR)
    noise = rng.standard_normal(n)
    w = lp(noise, 500, 2) * 2.0
    lfo = 0.6 + 0.4 * np.sin(2 * np.pi * t_(d) / d * 3) * np.sin(2 * np.pi * t_(d) / d * 2 + 1)
    w *= lfo
    # sparse birds / chimes
    for _ in range(9):
        at = rng.uniform(0, d)
        f = rng.uniform(2200, 3600)
        tt = t_(0.18)
        chirp = np.sin(2 * np.pi * (f + 1800 * tt) * tt) * np.exp(-tt * 25) * 0.12
        place(w, chirp, at)
    w = circ_reverb(w, 2.0, 0.3)
    write_ogg(os.path.join(MUSIC, "wind.ogg"), master(wide(w), 0.5))
    # fountain water loop
    d = 8.0
    n = int(d * SR)
    water = bp(rng.standard_normal(n), 400, 5000) * 0.4
    for _ in range(220):
        at = rng.uniform(0, d)
        f = rng.uniform(500, 1800)
        tt = t_(0.05)
        place(water, np.sin(2 * np.pi * f * (1 + 6 * tt) * tt) * np.exp(-tt * 70) * 0.5, at)
    water = circ_reverb(water, 1.0, 0.25)
    write_ogg(os.path.join(SFX, "water.ogg"), master(wide(water, 7), 0.6))


# ----------------------------------------------------------------- sfx

def save(name, x, peak=0.9):
    x = np.asarray(x, dtype=np.float64)
    x = x / (np.max(np.abs(x)) + 1e-9) * peak
    sf.write(os.path.join(SFX, name + ".wav"), x.astype(np.float32), SR, subtype="PCM_16")


def sweep(f0, f1, d, shape="sin"):
    tt = t_(d)
    f = f0 * (f1 / f0) ** (tt / d)
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) if shape == "sin" else np.sign(np.sin(ph))


def noise(d):
    return rng.standard_normal(int(d * SR))


def thump(d=0.25, f=90):
    tt = t_(d)
    return np.sin(2 * np.pi * f * tt * (1 - tt)) * np.exp(-tt * 22) + lp(noise(d), 700) * np.exp(-tt * 40) * 0.6


def clank(f=900, d=0.5):
    tt = t_(d)
    out = sum(np.sin(2 * np.pi * f * r * tt) * np.exp(-tt * (8 + r * 3)) for r in (1, 1.53, 2.41, 3.7))
    return out + hp(noise(d), 2000) * np.exp(-tt * 60) * 0.8


def make_sfx():
    os.makedirs(SFX, exist_ok=True)
    tt = lambda d: t_(d)  # noqa: E731
    save("jump", sweep(220, 520, 0.16) * np.exp(-tt(0.16) * 10) * 0.6 + hp(noise(0.16), 3000) * np.exp(-tt(0.16) * 30) * 0.3, 0.6)
    save("land", thump(0.22, 80), 0.7)
    save("step", np.concatenate([thump(0.08, 140) * 0.6 + clank(1800, 0.08) * 0.15]), 0.5)
    save("grab", clank(600, 0.25) * 0.6 + thump(0.25, 100), 0.7)
    s = bp(noise(0.35), 150, 900) * env(int(0.35 * SR), 0.05, 0.15)
    save("scrape", s, 0.6)
    pk = sum(celesta(midi(n), 1.2) for n in (79, 83, 86))
    save("pickup", pk + bell(midi(91), 1.2, 0.5), 0.8)
    rep = np.zeros(int(1.6 * SR))
    for i in range(7):
        place(rep, clank(700 + 120 * i, 0.3) * 0.5, i * 0.09)
    place(rep, sum(bell(midi(n), 1.5) for n in (74, 78, 81, 86)), 0.6)
    save("repair", rep, 0.85)
    save("clunk", clank(300, 0.4) + thump(0.4, 70), 0.7)
    save("ratchet", clank(1500, 0.07), 0.5)
    save("chime", celesta(midi(88), 1.4) + celesta(midi(95), 1.4) * 0.6, 0.6)
    w = bp(noise(0.5), 600, 3500) * np.sin(np.linspace(0, np.pi, int(0.5 * SR))) ** 2
    save("whoosh", w + sweep(600, 1400, 0.5) * 0.08, 0.5)
    save("tug", sweep(500, 300, 0.25) * np.exp(-tt(0.25) * 6) * 0.6, 0.5)
    cd = bp(noise(1.2), 800, 4000) * np.sin(np.linspace(0, np.pi, int(1.2 * SR))) + sweep(400, 1600, 1.2) * 0.15
    save("conduit", cd, 0.6)
    on = sweep(200, 900, 0.6) * np.exp(-tt(0.6) * 2) * 0.4 + bell(midi(81), 0.6, 0.8) + bell(midi(88), 0.6, 0.5)
    save("power_on", on, 0.75)
    save("power_off", sweep(800, 200, 0.5) * np.exp(-tt(0.5) * 5) * 0.4, 0.5)
    save("glyph_on", bell(midi(93), 1.0, 0.6) + bell(midi(100), 1.0, 0.3), 0.5)
    rb = lp(noise(2.8), 160) * env(int(2.8 * SR), 0.3, 1.2) * 3 + thump(2.8, 45) * 0.5
    save("rumble", rb, 0.8)
    save("lever", clank(500, 0.6) + thump(0.6, 90) + clank(1100, 0.6) * 0.4, 0.8)
    save("lever_fail", clank(400, 0.4) * 0.6 + hp(noise(0.4), 3000) * np.exp(-tt(0.4) * 15) * 0.4, 0.6)
    save("plank", thump(0.35, 110) + clank(700, 0.35) * 0.35, 0.7)
    mc = np.zeros(int(3.5 * SR))
    for i in range(28):
        place(mc, clank(rng.uniform(500, 1400), 0.12) * 0.35, i * 0.12)
    mc += lp(noise(3.5), 200) * env(len(mc), 0.4, 1.0) * 1.5
    save("machine", mc, 0.7)
    ch = np.zeros(int(3.0 * SR))
    for i in range(36):
        place(ch, clank(rng.uniform(2000, 3200), 0.06) * 0.3, i * 0.08)
    save("chain", ch, 0.5)
    vv = np.zeros(int(1.4 * SR))
    for i in range(10):
        place(vv, clank(900 - i * 30, 0.15) * 0.4, i * 0.1)
    place(vv, thump(0.4, 70), 1.0)
    save("valve", vv, 0.75)
    ws = bp(noise(2.5), 300, 4000) * env(int(2.5 * SR), 0.6, 1.0) + lp(noise(2.5), 300) * env(int(2.5 * SR), 0.1, 1.5)
    save("water_start", ws, 0.7)
    save("bloom", celesta(midi(rng.choice([84, 86, 88, 91])), 1.0), 0.35)
    rs = np.zeros(int(6.0 * SR))
    swell = pad([midi(n) for n in (62, 66, 69, 74, 78)], 6.0, 3000)
    rs += swell * 2
    for i, n in enumerate([74, 78, 81, 86, 90, 93]):
        place(rs, bell(midi(n), 3.0, 0.7), 0.4 + i * 0.28)
    save("restore", circ_reverb(rs, 2.5, 0.4), 0.85)
    bc = np.zeros(int(7.0 * SR))
    bc += pad([midi(n) for n in (50, 57, 62, 66, 69, 74)], 7.0, 3500) * 3
    bc += sweep(100, 2400, 7.0) * env(len(bc), 3.0, 2.0) * 0.08
    for i, n in enumerate([62, 69, 74, 78, 81, 86, 93]):
        place(bc, bell(midi(n), 4.0, 0.8), 1.5 + i * 0.35)
    save("beacon", circ_reverb(bc, 3.0, 0.45), 0.9)
    bt = np.zeros(int(1.2 * SR))
    for i, n in enumerate([69, 76, 81]):
        place(bt, np.sign(np.sin(2 * np.pi * midi(n) * t_(0.09))) * np.exp(-t_(0.09) * 20) * 0.25, i * 0.13)
    place(bt, sweep(120, 600, 0.8) * env(int(0.8 * SR), 0.3, 0.3) * 0.3, 0.35)
    save("boot", lp(bt, 3500), 0.6)
    save("lamp", bell(midi(76), 1.2, 0.4) + hp(noise(1.2), 4000) * np.exp(-tt(1.2) * 30) * 0.2, 0.4)
    save("tick", clank(2500, 0.05), 0.3)


if __name__ == "__main__":
    make_sfx()
    make_ambience()
    make_music()
