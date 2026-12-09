# Procedural sound effects for "The Ship That Rolled at the Dock" (own numpy synthesis): stick-slip wood creak
# and iron hull groan, rivet and rope hammering, boots on the gangplank, a formant crowd murmur, river water and
# splash, gulls, a steam boat whistle, crane clanks, paper rustle, plus the small metal and wood noise kit the
# beds are built from. No samples, no third-party audio code.
import numpy as np
from scipy import signal
from dsp import (SR, TAU, ns, tt, rng, lp, hp, bp, reson, resbank, peq, colored, smooth_noise, ramp, fades, shape,
                 phase, modal, impulse_train, pan, st, widen)


def _place_mono(buf, x, t):
    i = ns(t)
    a, b = max(0, i), min(len(buf), i + len(x))
    if b > a:
        buf[a:b] += x[a - i: b - i]


# ================================================================ creak engine (stick-slip friction)
def stick_slip(dur, rate, r, jitter=0.12, amp=None, accel_noise=0.0):
    """impulse train whose instantaneous rate follows `rate` (array or float, Hz); returns (impulses, times)"""
    n = ns(dur)
    rt = np.full(n, rate, float) if np.isscalar(rate) else np.interp(np.arange(n), np.linspace(0, n - 1, len(rate)), rate)
    x = np.zeros(n)
    t = r.uniform(0, 1.0 / max(rt[0], 1))
    while t < dur:
        k = ns(t)
        if k >= n:
            break
        a = 1.0 if amp is None else amp[min(k, len(amp) - 1)]
        x[k] += a * r.uniform(0.55, 1.0)
        t += (1.0 / max(rt[k], 1.0)) * (1 + r.normal(0, jitter))
    return x


WOOD = [(230, 9, 1.0), (520, 12, 0.8), (940, 14, 0.55), (1650, 16, 0.35), (2800, 18, 0.18)]
HULL = [(70, 8, 1.0), (140, 10, 0.85), (260, 12, 0.65), (430, 13, 0.45), (720, 15, 0.25), (1200, 17, 0.12)]
TIMBER = [(95, 7, 1.0), (180, 9, 0.9), (330, 11, 0.7), (560, 12, 0.5), (930, 14, 0.3), (1500, 15, 0.15)]
CHAIN = [(190, 28, 0.9), (430, 34, 1.0), (760, 38, 0.8), (1180, 42, 0.6), (1720, 45, 0.45), (2500, 50, 0.3), (3400, 55, 0.18)]
ROPE = [(320, 22, 1.0), (680, 26, 0.8), (1150, 30, 0.55), (1900, 34, 0.35), (2700, 38, 0.2)]
SMALLMETAL = [(1850, 40, 1.0), (3100, 45, 0.8), (4600, 50, 0.6), (6900, 55, 0.35)]


def creak(dur, r, rate0=110, rate1=180, modes=WOOD, shape_pts=None, rough=0.12, noise=0.05, scale=1.0):
    """wooden/metal creak: friction impulses exciting a resonator bank; rate glides rate0 -> rate1"""
    n = ns(dur)
    u = np.linspace(0, 1, 64)
    rate = rate0 + (rate1 - rate0) * u + 0.15 * (rate0 + rate1) / 2 * np.sin(np.pi * u) * r.uniform(-1, 1)
    env_pts = shape_pts or [(0, 0), (0.15, 1), (0.7, 0.85), (1.0, 0)]
    env = np.interp(np.linspace(0, 1, n), [p[0] for p in env_pts], [p[1] for p in env_pts])
    x = stick_slip(dur, rate, r, rough, env)
    md = [(f * scale * r.uniform(0.94, 1.06), q, g) for f, q, g in modes]
    y = resbank(x, md)
    y += noise * bp(r.standard_normal(n), 400, 4000, 1) * env
    return fades(y, 0.004, 0.03)


def wood_creak(dur, r, rate0=110, rate1=190, scale=1.0, rough=0.16):
    """a deck beam or a bookshelf complaining under a shifting load"""
    return creak(dur, r, rate0, rate1, WOOD, rough=rough, noise=0.08, scale=scale)


def hull_groan(dur, r, rate0=26, rate1=54, intensity=1.0):
    """the whole iron hull: slow stick-slip through low modes plus a rising sinusoidal moan"""
    n = ns(dur)
    t = np.arange(n) / SR
    env = np.interp(np.linspace(0, 1, n), [0, 0.18, 0.7, 1], [0, 1, 0.8, 0])
    rate = np.linspace(rate0, rate1, 64) * (1 + 0.08 * np.sin(np.linspace(0, 7, 64)))
    x = stick_slip(dur, rate, r, 0.18, env)
    y = resbank(x, [(f * r.uniform(0.96, 1.04), q, g) for f, q, g in HULL])
    mf = np.linspace(42, 68, n) * (1 + 0.02 * smooth_noise(n, r, 1.2))
    ph = phase(mf)
    moan = sum(np.sin(k * ph) / k for k in range(1, 12))
    moan = bp(moan, 120, 700, 2) * env * 0.45
    return fades((y + moan) * intensity, 0.03, 0.08)


def clink(r, f0=None, dur=0.12, bright=1.0):
    """one small metal-on-metal clink (chain link, buckle, tool)"""
    f0 = f0 or np.exp(r.uniform(np.log(1800), np.log(5200)))
    modes = [(f0, 1.0, r.uniform(0.012, 0.03)), (f0 * r.uniform(2.3, 2.9), 0.5 * bright, 0.01),
             (f0 * r.uniform(3.9, 5.1), 0.25 * bright, 0.006)]
    y = modal(dur, modes, r)
    t = tt(dur)
    y += hp(r.standard_normal(len(t)), 3000) * np.exp(-t / 0.0008) * 0.4
    return y


def rattle(dur, r, density=30.0, env=None, heavy=False):
    """chain / kit rattle: a cloud of clinks"""
    n = ns(dur)
    y = np.zeros(n)
    cnt = int(density * dur) + 1
    times = np.sort(r.uniform(0, dur, cnt))
    for tm in times:
        k = ns(tm)
        a = 1.0 if env is None else env[min(k, n - 1)]
        if a < 0.02:
            continue
        c = clink(r, np.exp(r.uniform(np.log(700 if heavy else 1600), np.log(2600 if heavy else 5500))), 0.1)
        _place_mono(y, c * a * r.uniform(0.4, 1.0), tm)
    return y


# ================================================================ boots on the gangplank
def boot(r, hard=1.0):
    """one heel on a wooden gangplank / deck"""
    dur = 0.22
    t = tt(dur)
    f = r.uniform(78, 118)
    thump = np.exp(-t / r.uniform(0.028, 0.045)) * np.sin(phase(f * (1 + 0.18 * np.exp(-t / 0.012))))
    plank = modal(dur, [(r.uniform(170, 260), 0.6, r.uniform(0.018, 0.035)),
                        (r.uniform(380, 620), 0.45, r.uniform(0.012, 0.025)),
                        (r.uniform(800, 1300), 0.25, 0.01)], r)
    nz = r.standard_normal(len(t))
    slap = bp(nz, 500, 3500, 1) * np.exp(-t / 0.006) * 0.5
    click = hp(nz, 3500) * np.exp(-t / 0.0012) * 0.22 * hard
    return thump + plank + slap + click


def deck_steps(r, count=8, rate=2.6, gap=0.0, spread=0.0):
    """a short run of feet crossing a plank, with a little stereo spread"""
    dur = ns(count / rate + 0.4)
    out = np.zeros((2, dur))
    tm = gap
    for k in range(count):
        x = boot(r, r.uniform(0.6, 1.0))
        seg = pan(x, np.clip(r.normal(0, 0.25 if not spread else spread), -1, 1))
        i = ns(tm)
        m = min(seg.shape[1], dur - i)
        if m > 0:
            out[:, i:i + m] += seg[:, :m]
        tm += (1.0 / rate) * r.uniform(0.85, 1.15)
    return out


# ================================================================ rivets, rope, crane, paper
def rope_strain(r, a=1.0, dur=0.5):
    """a rope or a cable taking the strain: high stick-slip through rope modes and a small snap"""
    c = creak(dur, r, r.uniform(160, 240) * (0.9 + 0.2 * a), r.uniform(300, 480), ROPE,
              [(0, 0), (0.2, 1), (0.7, 0.7), (1, 0)], rough=0.09, noise=0.02)
    tick = clink(r, r.uniform(2200, 3400), 0.08) * 0.4
    _place_mono(c, tick, 0.0)
    return c


def rivet_hammer(r, big=1.0):
    """a riveter's hammer: steel tink, wooden thock, impact and a scatter of small metal noise"""
    dur = 0.7
    t = tt(dur)
    tink = modal(dur, [(1850, 1.0, 0.05), (3100, 0.6, 0.035), (4600, 0.4, 0.02)], r)
    thock = modal(dur, [(170, 1.0, 0.07), (340, 0.7, 0.05), (650, 0.4, 0.03)], r, glide=0.02)
    nz = r.standard_normal(len(t))
    hit = bp(nz, 500, 6000, 1) * np.exp(-t / 0.003) * 1.2
    y = tink * 0.7 + thock + hit
    ratt = rattle(0.4, r, 50, np.exp(-np.linspace(0, 1, ns(0.4)) * 3), heavy=False) * 0.2
    _place_mono(y, ratt, 0.01)
    return fades(y * big, 0.0, 0.12)


def push_thump(r):
    """a soft pushed weight: low thump, a little cloth and a scatter of small fittings"""
    d = 0.3
    t = tt(d)
    th = lp(r.standard_normal(len(t)), 350, 2) * np.exp(-t / 0.035) * 1.5
    cloth = bp(r.standard_normal(len(t)), 900, 4500, 1) * np.exp(-t / 0.05) * 0.25
    jing = rattle(0.25, r, 30, np.exp(-np.linspace(0, 1, ns(0.25)) * 3), heavy=False) * 0.25
    y = th + cloth
    _place_mono(y, jing, 0.02)
    return y


def hammer_hit(r, big=1.0):
    """an inspector's hammer: steel on the nail head plus a wooden thock and a post thump"""
    dur = 0.9
    t = tt(dur)
    tink = modal(dur, [(3150, 0.6, 0.05), (5070, 0.45, 0.03), (7900, 0.25, 0.015)], r)
    sign = modal(dur, [(165, 1.0, 0.09), (345, 0.8, 0.07), (610, 0.55, 0.05),
                       (990, 0.35, 0.03), (1520, 0.2, 0.02)], r, glide=0.03)
    nz = r.standard_normal(len(t))
    hit = bp(nz, 400, 6000, 1) * np.exp(-t / 0.004) * 1.2
    post = np.exp(-t / 0.08) * np.sin(phase(82 * (1 + 0.3 * np.exp(-t / 0.01)))) * 1.3
    return fades((tink * 0.8 + sign * 1.2 + hit + post) * big, 0.0, 0.1)


def crane_clank(r, big=1.0):
    """a dock crane taking the strain: two iron clanks, chain rattle and a short hydraulic hiss"""
    dur = 1.1
    y = np.zeros(ns(dur))
    for tm, f in ((0.0, 420.0), (0.22, 610.0)):
        c = modal(0.6, [(f, 1.0, 0.12), (f * 1.93, 0.6, 0.07), (f * 3.11, 0.35, 0.04),
                        (f * 5.2, 0.18, 0.025)], r)
        c += hp(r.standard_normal(ns(0.6)), 2000) * np.exp(-tt(0.6) / 0.003) * 0.3
        _place_mono(y, c * big, tm)
    ratt = rattle(0.9, r, 36, np.exp(-np.linspace(0, 1, ns(0.9)) * 2.5), heavy=True) * 0.35
    _place_mono(y, ratt, 0.1)
    hiss = bp(r.standard_normal(ns(0.8)), 2500, 9000, 1) * np.exp(-tt(0.8) / 0.25) * 0.06
    _place_mono(y, hiss, 0.1)
    return fades(y, 0.0, 0.15)


def paper_rustle(r, dur=0.5):
    """a page turned, a form unrolled: crinkly high-passed noise bursts"""
    n = ns(dur)
    t = np.arange(n) / SR
    nz = r.standard_normal(n)
    env = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 1.5 * (0.55 + 0.45 * smooth_noise(n, r, 14.0))
    y = hp(nz, 1800) * env
    y += bp(nz, 3000, 9000, 1) * np.clip(np.abs(np.gradient(env)) * SR * 0.004, 0, 1) * 0.5
    return fades(y * 0.6, 0.002, 0.02)


def pen_scratch(r):
    return paper_rustle(r, 0.36)


def whoosh(dur, r, peak=0.3, f_lo=350, f_hi=2200, width=0.8, tail=0.25, air=0.15):
    """noise whoosh: band centre and level rise to `peak` then fall"""
    n = ns(dur)
    nz = colored(n, r, 0.6)
    t = np.arange(n) / SR
    env = np.where(t < peak, (t / peak) ** 2.2, np.exp(-(t - peak) / tail))
    fc = lambda T: f_lo + (f_hi - f_lo) * np.interp(T, t, np.where(t < peak, t / peak, np.exp(-(t - peak) / (tail * 1.3))))
    y = shape(nz, lambda T, F: np.exp(-0.5 * (np.log2(np.maximum(F[:, None], 20) / fc(T)[None, :]) / width) ** 2), 1024, 256)
    y = y * env + air * hp(nz, 4000) * env ** 2
    return fades(y, 0.005, 0.04)


def chain_whip(r):
    """a cable whipping across the deck: swish, rattle and a heavy clank as it flops"""
    y = whoosh(0.75, r, peak=0.07, f_lo=500, f_hi=2600, width=0.7, tail=0.18, air=0.3)
    ratt = rattle(0.6, r, 90, np.exp(-np.linspace(0, 1, ns(0.6)) * 2.2), heavy=True) * 0.5
    _place_mono(y, ratt, 0.02)
    clank = modal(0.5, [(310, 0.8, 0.09), (690, 0.6, 0.06), (1130, 0.4, 0.04), (1870, 0.25, 0.03)], r)
    clank += lp(r.standard_normal(ns(0.5)), 500) * np.exp(-tt(0.5) / 0.03) * 0.8
    _place_mono(y, np.concatenate([clank, np.zeros(ns(0.3))]) * 0.7, 0.6)
    return y


# ================================================================ timber + water
def timber_scrape(r, dur=0.9):
    """hull planking scraping along the wharf as she rolls: low creak plus splintery crackle"""
    n = ns(dur)
    t = np.arange(n) / SR
    c = creak(dur, r, 28, 75, TIMBER, [(0, 0), (0.3, 0.8), (0.85, 1), (1, 0.3)], rough=0.25, noise=0.08)
    dens = 10 + 120 * (t / dur) ** 2
    cr = np.zeros(n)
    tm = 0.05
    while tm < dur:
        k = ns(tm)
        crk = modal(0.06, [(r.uniform(600, 1800), 1, 0.006), (r.uniform(2000, 5000), 0.6, 0.003)], r)
        crk += hp(r.standard_normal(ns(0.06)), 1500) * np.exp(-tt(0.06) / 0.002)
        _place_mono(cr, crk * r.uniform(0.2, 1.0) * (t[min(k, n - 1)] / dur), tm)
        tm += r.exponential(1.0 / dens[min(k, n - 1)])
    return c + 0.5 * cr


def wood_crack(r):
    """timber slamming down: splintering crack burst and heavy low boom"""
    dur = 1.2
    n = ns(dur)
    t = np.arange(n) / SR
    y = np.zeros(n)
    for i in range(9):
        tm = (abs(r.normal(0, 0.03)) if i else 0.0) + i * 0.006
        md = [(r.uniform(500, 1400), 1.0, 0.012), (r.uniform(1500, 3500), 0.7, 0.006),
              (r.uniform(3500, 7000), 0.4, 0.003)]
        k = modal(0.15, md, r) + hp(r.standard_normal(ns(0.15)), 1200) * np.exp(-tt(0.15) / 0.003)
        _place_mono(y, k * (1.0 if i == 0 else r.uniform(0.3, 0.8)), tm)
    boom = np.exp(-t / 0.32) * np.sin(phase(52 * (1 + 0.4 * np.exp(-t / 0.03)))) * 3.0
    boom += resbank(lp(r.standard_normal(n), 900) * np.exp(-t / 0.05), [(f, q, g) for f, q, g in TIMBER[:4]]) * 0.5
    return y + boom


def bubbles(dur, r, rate, f_lo=300, f_hi=2500, tau=(0.008, 0.035), env=None, rise=(4, 12)):
    """Minnaert-style bubble plinks: damped sines gliding up"""
    n = ns(dur)
    y = np.zeros(n)
    tm = 0.0
    while tm < dur:
        k = ns(tm)
        a = 1.0 if env is None else env[min(k, n - 1)]
        rr = rate if np.isscalar(rate) else rate[min(k, n - 1)]
        if a > 0.01:
            f0 = np.exp(r.uniform(np.log(f_lo), np.log(f_hi)))
            ta = r.uniform(*tau)
            L = min(int(ta * 6 * SR), n - k)
            if L > 8:
                tl = np.arange(L) / SR
                b = np.exp(-tl / ta) * np.sin(phase(f0 * (1 + r.uniform(*rise) * tl)))
                y[k:k + L] += b * a * r.uniform(0.2, 1.0) * (600 / f0) ** 0.3
        tm += r.exponential(1.0 / max(rr, 0.1))
    return y


def splash(r, big=1.0):
    """the hull hitting the river: thump, water slap, body, bubble cloud and spray"""
    dur = 2.6
    n = ns(dur)
    t = np.arange(n) / SR
    nz = r.standard_normal(n)
    thump = np.exp(-t / 0.2) * np.sin(phase(58 * (1 + 0.5 * np.exp(-t / 0.025)))) * 2.0
    slap = bp(nz, 250, 7000, 1) * np.exp(-t / 0.035) * 1.6
    body_env = (1 - np.exp(-t / 0.02)) * (0.6 * np.exp(-t / 0.18) + 0.4 * np.exp(-t / 0.7))
    body = shape(colored(n, r, 0.4),
                 lambda T, F: (np.exp(-0.5 * (np.log2(np.maximum(F[:, None], 20) / (900 + 1800 * np.exp(-T[None, :] / 0.4))) / 1.4) ** 2)), 1024, 256)
    body *= body_env * 1.4
    bub = bubbles(dur, r, 900 * np.exp(-t / 0.5) + 20, 250, 2600, (0.006, 0.03), np.exp(-t / 0.8)) * 1.1
    spray_env = np.clip((t - 0.25) / 0.2, 0, 1) * np.exp(-np.maximum(t - 0.45, 0) / 0.55)
    spray = bubbles(dur, r, 500 * spray_env + 5, 1200, 5000, (0.003, 0.012), spray_env, rise=(8, 25)) * 0.6
    spray += hp(nz, 3000) * spray_env * 0.06
    return fades((thump + slap + body + bub + spray) * big, 0.0, 0.3)


splash_big = splash  # back-compatible name


def water_lap(dur, r, close=1.0):
    """the Chicago River against the hull and the wharf: slow flow, lapping waves, a few drips (stereo)"""
    n = ns(dur)
    t = np.arange(n) / SR
    out = np.zeros((2, n))
    for ch in range(2):
        g = 0.55 + 0.45 * smooth_noise(n, r, 0.45)
        out[ch] = bp(colored(n, r, 0.8), 180, 2200, 1) * g * 0.35
    tm = 0.3
    while tm < dur - 0.6:
        L = 0.6
        Ls = ns(L)
        tl = np.arange(Ls) / SR
        wave = shape(r.standard_normal(Ls),
                     lambda T, F: np.exp(-0.5 * (np.log2(np.maximum(F[:, None], 20) / 650) / 1.3) ** 2), 512, 128)
        wave *= np.sin(np.pi * tl / L) ** 2 * 0.7
        wave += bubbles(L, r, 90, 300, 1800, (0.006, 0.022), np.sin(np.pi * tl / L) ** 2) * 0.5
        seg = pan(wave, r.uniform(-0.7, 0.7))
        k = ns(tm)
        m = min(seg.shape[1], n - k)
        if m > 0:
            out[:, k:k + m] += seg[:, :m] * close
        tm += r.uniform(1.3, 2.6)
    drips = bubbles(dur, r, 3.0 * close, 1500, 4200, (0.004, 0.012), rise=(10, 30)) * 0.6
    out += widen(drips, r, 7, 1.0)
    return out


def water_bed(dur, r, close=1.0, slosh_rate=0.8):
    """heavier water after the capsize: flow, bubbles, sloshes and drips (stereo)"""
    n = ns(dur)
    out = np.zeros((2, n))
    for ch in range(2):
        lap = 0.65 + 0.35 * smooth_noise(n, r, 0.5)
        flow = bp(colored(n, r, 0.8), 180, 2600, 1) * lap * 0.5
        bab = bubbles(dur, r, 70 * close + 15, 350, 2400, (0.006, 0.025)) * 0.9 * close
        rum = lp(colored(n, r, 2.0), 160, 2) * 0.35
        out[ch] = flow + bab + rum
    tm = r.uniform(0.2, 0.8)
    while tm < dur - 0.5:
        sl = shape(r.standard_normal(ns(0.5)),
                   lambda T, F: np.exp(-0.5 * (np.log2(np.maximum(F[:, None], 20) / 700) / 1.2) ** 2), 512, 128)
        sl *= np.exp(-tt(0.5) / 0.12) * (1 - np.exp(-tt(0.5) / 0.03)) * 0.9 * close
        sl += bubbles(0.5, r, 120, 300, 1500, (0.006, 0.02), np.exp(-tt(0.5) / 0.15)) * 0.7 * close
        seg = pan(sl, r.uniform(-0.7, 0.7))
        k = ns(tm)
        out[:, k:k + seg.shape[1]] += seg[:, : n - k]
        tm += r.exponential(1 / slosh_rate) + 0.3
    drips = bubbles(dur, r, 3.5 * close, 1500, 4200, (0.004, 0.012), rise=(10, 30)) * 0.9
    out += widen(drips, r, 7, 1.0)
    return out


# ================================================================ formant voices
VOW = {"a": (730, 1090, 2440, 3400), "o": (570, 840, 2410, 3400), "u": (300, 870, 2240, 3300), "U": (440, 1020, 2240, 3300),
       "A": (640, 1190, 2390, 3400), "e": (530, 1840, 2480, 3500), "i": (270, 2290, 3010, 3600), "ae": (660, 1720, 2410, 3400),
       "er": (490, 1350, 1690, 3300), "E": (580, 1700, 2500, 3500), "ei": (400, 2000, 2550, 3500)}
BWS = np.array([85.0, 110.0, 160.0, 220.0])


def vox(f0, forms, amp, r, scale=1.0, tilt=1.15, breath=0.12, fmax=5500.0, jitter=0.012):
    """additive source-filter voice: f0 (n,), forms (n, 4) formant tracks, amp (n,) -> mono"""
    n = len(f0)
    jit = 1 + jitter * smooth_noise(n, r, 18.0)
    ph = phase(f0 * jit)
    y = np.zeros(n)
    K = int(fmax / max(f0.min(), 60))
    Fm = forms * scale
    for k in range(1, K + 1):
        fk = k * f0
        H = np.ones(n)
        for i in range(4):
            Fi = Fm[:, i]
            H *= Fi ** 2 / np.sqrt((Fi ** 2 - fk ** 2) ** 2 + (fk * BWS[i] * (1 + 0.3 * (scale - 1))) ** 2)
        y += H * k ** (-tilt) * np.sin(k * ph + r.uniform(0, TAU)) * (fk < fmax)
    asp = peq(bp(r.standard_normal(n), 500, 5000, 1), float(np.mean(Fm[:, 1])), 8, 1.5)
    y = y / (np.std(y) + 1e-9) + breath * asp / (np.std(asp) + 1e-9)
    return y * amp


def _track(n, pts, t_rel):
    """pts = [(time_s, value)] -> per-sample curve"""
    return np.interp(t_rel, [p[0] for p in pts], [p[1] for p in pts])


def vowel_track(n, segs):
    """segs = [(time_s, vowel)] -> (n, 4) formant tracks with smooth transitions"""
    t = np.arange(n) / SR
    out = np.zeros((n, 4))
    for i in range(4):
        out[:, i] = np.interp(t, [s[0] for s in segs], [VOW[s[1]][i] for s in segs])
    return out


def babble(dur, r, base, scale, rate=4.2, active=0.75, fmax=3600):
    """one person talking at a distance: random syllables, consonant puffs and pauses"""
    n = ns(dur)
    t = np.arange(n) / SR
    segs, fp, ap = [], [], []
    tm = r.uniform(0, 0.4)
    vs = list(VOW)
    while tm < dur:
        if r.uniform() > active:
            tm += r.uniform(0.25, 0.8)
            ap += [(tm - 0.01, 0.0)]
            continue
        L = r.uniform(0.6, 1.4) / rate
        v = vs[r.integers(len(vs))]
        segs.append((tm + L * 0.5, v))
        fp += [(tm, r.uniform(0.9, 1.2)), (tm + L, r.uniform(0.8, 1.1))]
        ap += [(tm, 0.05), (tm + L * 0.25, r.uniform(0.6, 1.0)), (tm + L * 0.8, r.uniform(0.4, 0.8)), (tm + L, 0.05)]
        tm += L
    if len(segs) < 2:
        return np.zeros(n)
    forms = vowel_track(n, [(0, segs[0][1])] + segs)
    f0 = base * _track(n, [(0, 1.0)] + sorted(fp), t) * (1 - 0.08 * t / dur)
    amp = _track(n, [(0, 0.0)] + sorted(ap) + [(dur, 0.0)], t)
    y = vox(f0, forms, amp, r, scale, tilt=1.25, breath=0.2, fmax=fmax)
    cons = hp(r.standard_normal(n), 2500) * np.clip(np.abs(np.gradient(amp)) * SR * 0.02, 0, 1) * 0.3
    return y + cons


def crowd_murmur(dur, r, voices=4, level=1.0):
    """a picnic crowd / boarding queue: several distant talkers spread across the stereo field"""
    out = np.zeros((2, ns(dur)))
    for v in range(voices):
        rv = rng(int(r.integers(1 << 30)) + v * 17)
        x = babble(dur, rv, rv.uniform(90, 150), rv.uniform(0.8, 1.2), rv.uniform(3.2, 4.6), 0.72)
        out += pan(x, rv.uniform(-0.8, 0.8))
    return out * (0.85 * level / max(voices, 1))


def oof(r, kind="oof", base=None, scale=None):
    """one person's impact grunt: 'oof', 'ugh', 'oh', 'ow'"""
    base = base or r.uniform(95, 150)
    scale = scale or r.uniform(0.95, 1.1)
    if kind == "oof":
        d = r.uniform(0.2, 0.26)
        segs, fpts = [(0, "U"), (d, "u")], [(0, 1.3), (0.05, 1.2), (d, 0.82)]
    elif kind == "ugh":
        d = r.uniform(0.18, 0.24)
        segs, fpts = [(0, "A"), (d, "er")], [(0, 1.25), (d * 0.6, 1.05), (d, 0.7)]
    elif kind == "oh":
        d = r.uniform(0.22, 0.3)
        segs, fpts = [(0, "o"), (d, "U")], [(0, 1.4), (0.06, 1.45), (d, 0.9)]
    else:
        d = r.uniform(0.28, 0.36)
        segs, fpts = [(0, "a"), (d * 0.45, "a"), (d, "u")], [(0, 1.2), (d * 0.3, 1.5), (d, 0.85)]
    tail = 0.12 if kind == "oof" else 0.04
    n = ns(d + tail)
    t = np.arange(n) / SR
    f0 = base * _track(n, fpts, t)
    forms = vowel_track(n, segs)
    amp = np.clip(t / 0.012, 0, 1) * np.where(t < d, 1 - 0.35 * t / d, np.clip(1 - (t - d) / 0.025, 0, 1) * 0.65)
    y = vox(f0, forms, amp, r, scale, tilt=1.05, breath=0.35)
    push = bp(r.standard_normal(n), 300, 3000, 1) * np.exp(-t / 0.03) * 0.5
    y += push
    if kind == "oof":
        fr = hp(r.standard_normal(n), 1300) * np.clip((t - d + 0.03) / 0.03, 0, 1) * np.exp(-np.maximum(t - d, 0) / 0.05) * 0.35
        y += peq(fr, 4000, 6, 1.0)
    return fades(y, 0.002, 0.02)


def whoa(r, base=None, dur=None):
    """a shout from the wharf as the ship goes over"""
    base = base or r.uniform(105, 165)
    d = dur or r.uniform(0.38, 0.55)
    n = ns(d)
    t = np.arange(n) / SR
    f0 = base * _track(n, [(0, 1.0), (d * 0.4, 1.35), (d, 1.1)], t)
    forms = vowel_track(n, [(0, "u"), (0.07, "o"), (d * 0.6, "a"), (d, "A")])
    amp = np.clip(t / 0.05, 0, 1) * np.clip((d - t) / 0.08, 0, 1)
    return vox(f0, forms, amp, r, r.uniform(0.95, 1.1), tilt=1.0, breath=0.25)


def applause(dur, r, people=24, env=None):
    n = ns(dur)
    out = np.zeros((2, n))
    for p in range(people):
        rate = r.uniform(3.6, 5.6)
        fc = r.uniform(900, 2600)
        cup = r.uniform(0.0, 0.6)
        tm = r.uniform(0, 1 / rate)
        y = np.zeros(n)
        while tm < dur:
            k = ns(tm)
            L = ns(0.05)
            if k + L >= n:
                break
            tl = np.arange(L) / SR
            c = reson(r.standard_normal(L), fc * r.uniform(0.9, 1.1), 1.4) * np.exp(-tl / r.uniform(0.005, 0.009))
            c += cup * reson(r.standard_normal(L), r.uniform(400, 700), 4) * np.exp(-tl / 0.012)
            y[k:k + L] += c * r.uniform(0.6, 1.0)
            tm += (1 / rate) * r.uniform(0.9, 1.1)
        out += pan(y, r.uniform(-0.9, 0.9))
    if env is not None:
        out *= env[None, :]
    return out


# ================================================================ river birds, steam whistle, nature
def gull_cry(dur, r, density=0.5):
    """a few gulls over the river: descending mewing cries with a little harmonic edge"""
    n = ns(dur)
    y = np.zeros(n)
    tm = r.uniform(0.15, 1.2)
    while tm < dur - 1.0:
        for j in range(r.integers(1, 4)):
            off = tm + j * r.uniform(0.18, 0.35)
            L = r.uniform(0.22, 0.42)
            k = ns(off)
            if k >= n:
                break
            Ls = min(ns(L), n - k)
            tl = np.arange(Ls) / SR
            f0 = r.uniform(900, 1500)
            f = f0 * (1.35 - 0.55 * tl / L + 0.12 * np.sin(np.pi * tl / L * 3))
            env = np.sin(np.pi * tl / L) ** 1.3
            cry = (np.sin(phase(f)) + 0.35 * np.sin(2 * phase(f)) + 0.12 * np.sin(3 * phase(f))) * env
            cry += hp(r.standard_normal(Ls), 3000) * env * 0.08
            _place_mono(y, cry * r.uniform(0.4, 1.0), off)
        tm += r.exponential(1 / max(density, 0.01)) + 1.5
    return y


def boat_whistle(dur, r, f0=300.0):
    """a small steam whistle on the river: two reedy tones a minor third apart, breath and a slow tail"""
    n = ns(dur)
    t = np.arange(n) / SR
    env = np.clip(t / 0.09, 0, 1) * np.clip((dur - t) / 0.35, 0, 1)
    f = f0 * 2 ** (6 * smooth_noise(n, r, 1.5) / 1200)
    ph = phase(f)
    y = np.sin(ph) + 0.5 * np.sin(2 * ph + 0.3) + 0.28 * np.sin(3 * ph + 0.7) + 0.14 * np.sin(4 * ph) + 0.08 * np.sin(5 * ph)
    ph2 = phase(f * 1.19)
    y2 = np.sin(ph2) + 0.4 * np.sin(2 * ph2)
    air = bp(r.standard_normal(n), f0 * 0.8, f0 * 4, 1) * 0.12
    return fades((y + 0.55 * y2 + air) * env * 0.8, 0.005, 0.05)


def breeze(dur, r, level=1.0, gust=0.18, bright=900):
    n = ns(dur)
    out = np.zeros((2, n))
    g = 0.6 + 0.4 * smooth_noise(n, r, gust)
    for ch in range(2):
        w = lp(colored(n, r, 1.0), bright, 2) * g
        w += 0.25 * bp(colored(n, r, 0.5), 1200, 4000, 1) * g ** 2
        out[ch] = w * level
    return out


def flag_flutter(dur, r):
    n = ns(dur)
    t = np.arange(n) / SR
    rate = 5.5 + 1.5 * smooth_noise(n, r, 0.3)
    m = 0.5 + 0.5 * np.sin(phase(rate))
    return bp(r.standard_normal(n), 300, 3000, 1) * m ** 3 * (0.5 + 0.5 * smooth_noise(n, r, 0.2))


def stroll_step(r, scuff=0.5):
    d = 0.3
    t = tt(d)
    heel = np.exp(-t / 0.03) * np.sin(phase(r.uniform(90, 130) * (1 + 0.15 * np.exp(-t / 0.01))))
    plank = modal(d, [(r.uniform(180, 280), 0.5, 0.025), (r.uniform(420, 700), 0.35, 0.015)], r)
    nz = r.standard_normal(len(t))
    tap = bp(nz, 700, 4000, 1) * np.exp(-t / 0.005) * 0.4
    sc = bp(nz, 400, 3000, 1) * np.clip(t / 0.02, 0, 1) * np.exp(-t / 0.07) * 0.25 * scuff
    return heel * 0.7 + plank + tap + sc
