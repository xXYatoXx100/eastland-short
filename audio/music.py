# Original score for "The Ship That Rolled at the Dock" - a light 1915 ragtime/march with a gentle ironic tilt:
# oom-pah brass, a syncopated parlour-piano motif, glock and fife filigree, field snare, timpani and a warm pad.
# No lyrics, no sampled tunes. In F major at 120 bpm (one pulse Q = 0.5 s), with a few chromatic winks where the
# "safety" features are named. Sections follow the picture 1:1 (shot boundaries in timeline.py):
#   hook | picnic | boarders | lifeboats | list | capsize | deadpan | bowl | bookshelf | rules | raising |
#   gunboat | coda. The band ducks under the voice in mix.py and ends exactly at 86.567 s.
import numpy as np
from dsp import SR, ns, rng, pan, place, fades, dbg, make_ir, convolve_st, integrated, lp, hp
import instruments as I
import timeline as T

N = ns(T.DUR)
Q = 0.5                          # one pulse (120 bpm)
F = I.m2f

# F major material (midi): F2 41, Bb2 46, C3 48, G2 43, D3 50, F3 53, A3 57, C4 60, Db4 61, D4 62, F4 65, A4 69, C5 72, D5 74
FCH = (53, 57, 60, 65)           # F A C F
BB = (46, 53, 58, 62)            # Bb D F A  (Bb major, with the sixth for the wobble)
CCH = (48, 55, 60, 64)           # C E G E
GCH = (43, 50, 55, 59)           # G B D B
DM = (50, 53, 57)                # D minor: the small shadow under the joke

FR = T.fr
SECTIONS = [
    ("hook", FR(0), FR(250)),          # 0.000 - 8.333  the ship already rolling
    ("picnic", FR(250), FR(453)),      # 8.333 - 15.100  the Chicago River, the Speed Queen
    ("boarders", FR(453), FR(668)),    # 15.100 - 22.267 2,500 aboard
    ("lifeboats", FR(668), FR(888)),   # 22.267 - 29.600 extra lifeboats and concrete up top
    ("list", FR(888), FR(1148)),       # 29.600 - 38.267 list, ballast, list the other way
    ("capsize", FR(1148), FR(1427)),   # 38.267 - 47.567 she rolls over
    ("deadpan", FR(1427), FR(1566)),   # 47.567 - 52.200 luckily / unluckily
    ("bowl", FR(1566), FR(1680)),      # 52.200 - 56.000 the wide bowl, weight low
    ("bookshelf", FR(1680), FR(2088)), # 56.000 - 69.600 the loaded shelf, the lean, the tip
    ("rules", FR(2088), FR(2336)),     # 69.600 - 77.867 stability calculated, drills
    ("raising", FR(2336), FR(2435)),   # 77.867 - 81.167 the cranes take the strain
    ("gunboat", FR(2435), FR(2510)),   # 81.167 - 83.667 USS Wilmette
    ("coda", FR(2510), T.DUR),         # 83.667 - 86.567 never carried passengers again
]


class Band:
    def __init__(self):
        self.tr = {}
        self.send = {}
        self.cues = []

    def track(self, name, send):
        if name not in self.tr:
            self.tr[name] = np.zeros((2, N))
            self.send[name] = send
        return self.tr[name]

    def add(self, name, x, t, p=0.0, g=1.0, send=0.15):
        buf = self.track(name, send)
        place(buf, pan(x, p) if np.ndim(x) == 1 else x, t, g)


R = rng(1831)


def _r():
    return rng(int(R.integers(1 << 30)))


# ---------------------------------------------------------------- voices
def drone(b, t0, dur, notes, vel=0.4, att=0.8, rel=1.2, p=0.0):
    """a sustained pad chord, the polite room tone of the piece"""
    b.add("pad", I.pad([F(m) for m in notes], dur, vel, _r(), att=att, rel=rel, warm=900.0, detune=5.0), t0, p)


def bass(b, ts, m, vel, dur=0.5, p=-0.12):
    vals = vel if isinstance(vel, (list, tuple)) else [vel] * len(ts)
    notes = list(m) if isinstance(m, (list, tuple)) else None
    for i, (t, v) in enumerate(zip(ts, vals)):
        mm = notes[i % len(notes)] if notes else m
        b.add("bass", I.brass(F(mm), dur, v, _r(), "tuba", scoop=-26.0), t, p)


def oompah(b, t0, t1, root, chord, vel=0.5, step=Q, p=0.0):
    """the march's oom-pah: tuba on the strong beat, horn chord on the weak one"""
    t, k = t0, 0
    while t < t1 - 1e-6:
        if k % 2 == 0:
            b.add("bass", I.brass(F(root), step * 0.85, vel * 0.85, _r(), "tuba", scoop=-24.0), t, -0.12)
        else:
            for j, m in enumerate(chord):
                b.add("horn", I.brass(F(m), step * 0.7, vel * 0.34, _r(), "horn", scoop=-10.0), t + 0.004 * j, p - 0.18 + 0.12 * j)
        t += step
        k += 1


def stab(b, t, notes, vel=0.6, dur=0.42, kind="horn", p=0.0, fall=0.0):
    for k, m in enumerate(notes):
        b.add("stab", I.brass(F(m), dur, vel, _r(), kind, scoop=-10.0, fall=fall), t + 0.006 * k, p + 0.28 - 0.12 * k)


def rag(b, notes, vel=0.3, p=0.0):
    """syncopated parlour piano: notes = [(time, midi, relative velocity)]"""
    for t, m, v in notes:
        if t < 0 or t > T.DUR - 0.05:
            continue
        b.add("piano", I.piano(F(m), vel * v, _r(), dur=0.6, bright=0.55), t, p)


def motif(t0, step=Q / 2, shift=0):
    """the wry little seven-note figure that keeps coming back"""
    return [(t0 + i * step, m + shift, v) for i, (m, v) in enumerate(
        [(65, 0.9), (69, 0.45), (72, 0.7), (69, 0.4), (65, 0.8), (62, 0.45), (60, 0.6)])]


def snare_fig(b, ts, vel, p=0.05):
    for i, t in enumerate(ts):
        if t > T.DUR - 0.05:
            continue
        b.add("snare", I.snare(vel * (0.82 + 0.2 * (i % 2)), _r()), t, p)


def roll_to(b, t0, t1, v0, v1, accent=0.0):
    for t, v in I.snare_roll(t0, t1, v0, v1, _r()):
        b.add("snare", I.snare(v, _r(), dur=0.13, buzz=True), t, 0.05)
    if accent:
        b.add("snare", I.snare(accent, _r()), t1, 0.05)


def glock_fig(b, ts, notes, vel=0.3, p=0.2):
    for i, t in enumerate(ts):
        b.add("glock", I.glock(F(notes[i % len(notes)]), vel, _r(), dur=1.4), t, p)


def fife_tune(b, notes, vel=0.5):
    for t, d, m, v in notes:
        b.add("fife", I.fife(F(m), d, vel * v, _r()), t, 0.15)


def cym(b, t, vel=0.5, dur=2.2, p=0.15):
    b.add("cymbal", I.cymbal(vel, _r(), dur=dur), t, p)


# ---------------------------------------------------------------- the score
def build():
    b = Band()
    for name, send in [("pad", 0.30), ("bass", 0.10), ("horn", 0.16), ("stab", 0.16), ("piano", 0.16),
                       ("snare", 0.12), ("cymbal", 0.16), ("musicbox", 0.26), ("glock", 0.22), ("fife", 0.18),
                       ("pluck", 0.18), ("triangle", 0.25), ("brush", 0.12), ("timpani", 0.18), ("vibes", 0.22)]:
        b.track(name, send)

    # ---- 1 hook 0-8.33: a brisk, slightly too cheerful march under the ship already going over
    drone(b, 0.0, 8.8, (41, 48), 0.26, att=0.9, rel=1.1)
    oompah(b, 0.0, 8.3, 41, FCH[:3], vel=0.52)
    rag(b, motif(0.25), 0.28)
    snare_fig(b, [0.25 + k * Q for k in range(16)], 0.22)
    cym(b, 6.9, 0.45, 1.8)
    stab(b, 7.0, FCH, 0.85, 0.5, "stab")
    b.cues.append((0.0, "hook: jaunty oom-pah under the flash-forward; stabs on the white flash at 7.0 s"))

    # ---- 2 picnic 8.33-15.10: bright fife and glock, the picnic on the Chicago River
    drone(b, 8.4, 6.6, (46, 53, 60), 0.30)
    oompah(b, 8.4, 15.0, 46, BB[:3], vel=0.50)
    rag(b, [(8.6 + i * Q / 2, m, v) for i, (m, v) in enumerate([(m, v) for _, m, v in motif(0)] + [(65, 0.5), (69, 0.6)])], 0.27)
    fife_tune(b, [(9.0, 0.42, 72, 0.55), (9.6, 0.38, 74, 0.45), (10.3, 0.5, 72, 0.5), (11.1, 0.42, 69, 0.45)])
    glock_fig(b, [12.7, 13.2, 13.7, 14.2], (72, 74, 77, 74), 0.26)
    snare_fig(b, [8.65 + k * Q for k in range(12)], 0.24)
    b.cues.append((8.33, "picnic: fife and glock over a Bb-major oom-pah"))

    # ---- 3 boarders 15.10-22.27: the crowd comes aboard, brushes and a busier piano
    drone(b, 15.2, 7.0, (48, 55, 60), 0.30)
    oompah(b, 15.2, 22.2, 48, CCH[:3], vel=0.55)
    rag(b, motif(15.4, Q / 2) + [(19.0 + i * Q / 2, m, v * 0.8) for i, (_, m, v) in enumerate(motif(0))], 0.29)
    for t in (16.2, 18.2, 20.2):
        b.add("brush", I.brush(0.45, _r(), dur=0.5, swish=True), t, -0.2)
    snare_fig(b, [15.45 + k * Q for k in range(13)], 0.25)
    roll_to(b, 21.3, 22.2, 0.12, 0.34)
    b.cues.append((15.10, "boarders: the oom-pah thickens, brushes and a snare roll as 2,500 come aboard"))

    # ---- 4 lifeboats 22.27-29.60: bright, clanking syncopation - the irony of "safety" weight up top
    drone(b, 22.4, 7.1, (41, 48), 0.26)
    oompah(b, 22.4, 29.5, 41, FCH[:3], vel=0.52)
    rag(b, [(t, m + 12, v * 0.7) for t, m, v in motif(22.6, Q / 2)], 0.32)
    glock_fig(b, [23.5 + k * (Q / 2) for k in range(12)], (77, 72, 74, 69), 0.24)
    for t in (23.5, 25.5, 27.6):
        b.add("triangle", I.triangle(0.22, _r(), dur=1.6), t, 0.25)
    snare_fig(b, [22.65 + k * Q for k in range(14)], 0.24)
    b.cues.append((22.27, "lifeboats: high ragtime and glock 16ths for the extra weight added up top"))

    # ---- 5 list 29.60-38.27: the music leans - a chromatic bass and a chord with the wrong note in it
    drone(b, 29.7, 8.5, (41, 47, 53), 0.30)
    oompah(b, 29.7, 38.2, 41, (53, 57, 62), vel=0.50)
    bass(b, [31.24, 34.32, 36.78, 38.0], (41, 42, 41, 40), (0.5, 0.55, 0.6, 0.65), dur=1.2)
    rag(b, [(t, m + (1 if i % 3 == 2 else 0), v) for i, (t, m, v) in enumerate(motif(29.9, Q / 2))], 0.27)
    snare_fig(b, [31.0 + k * Q for k in range(14)], 0.20)
    b.cues.append((29.60, "list: the bass and a chromatic sixth lean with her; the beat never corrects itself"))

    # ---- 6 capsize 38.27-47.57: a crash at 39.0, a falling brass line, then a limping reprise
    drone(b, 38.4, 9.0, (41, 48, 53), 0.40, att=0.4, rel=1.2)
    bass(b, [38.3, 39.0, 40.2], 41, (0.7, 1.0, 0.8), dur=1.8)
    for t, v, d in ((39.0, 0.85, 3.2), (40.2, 0.55, 2.6)):
        b.add("timpani", I.timpani(F(41), v, _r(), dur=d), t, -0.1)
    cym(b, 39.0, 0.8, 3.0)
    for k, m in enumerate((65, 62, 58, 53)):
        b.add("stab", I.brass(F(m), 1.0, 0.6, _r(), "horn", scoop=-8.0, fall=-45.0), 39.5 + 0.42 * k, 0.1)
    roll_to(b, 40.0, 40.6, 0.18, 0.55)
    rag(b, [(41.2 + i * Q, m, v * 0.6) for i, (_, m, v) in enumerate(motif(0)[:5])], 0.22)
    oompah(b, 41.4, 47.4, 41, DM, vel=0.38)
    snare_fig(b, [41.5 + k * Q * 1.5 for k in range(7)], 0.22)
    b.cues.append((38.27, "capsize: crash and falling horns at 39.0 s, splash roll at 40.2 s, then a limping oom-pah"))

    # ---- 7 deadpan 47.57-52.20: almost nothing - a music box and one tiny, straight-faced oom-pah
    drone(b, 47.7, 4.3, (46, 53), 0.22, att=0.5, rel=0.8)
    for t, m in ((47.7, 72), (48.2, 69), (49.3, 65), (51.2, 62)):
        b.add("musicbox", I.musicbox(F(m), 0.24, _r(), dur=1.6), t, 0.1)
    oompah(b, 47.7, 48.7, 46, BB[:3], vel=0.26)
    b.add("triangle", I.triangle(0.22, _r(), dur=2.4), 51.2, -0.2)
    b.cues.append((47.57, "deadpan: a near-silent music box under 'Luckily / Unluckily'"))

    # ---- 8 bowl 52.20-56.00: a gentle arpeggio, weight low, no drums
    drone(b, 52.3, 3.6, (53, 60), 0.26, att=0.7, rel=1.0)
    for k, m in enumerate((53, 57, 60, 65, 60, 57, 53)):
        b.add("pluck", I.pluck(F(m), 0.28, _r(), dur=1.2, bright=0.4), 52.4 + k * Q / 2, -0.15 + 0.05 * k)
    b.add("musicbox", I.musicbox(F(72), 0.20, _r(), dur=2.0), 54.2, 0.15)
    b.cues.append((52.20, "bowl: a soft plucked arpeggio, the weight sitting low"))

    # ---- 9 bookshelf 56.00-69.60: the march returns, steady for years, then the lean and the tip at 68.1
    drone(b, 56.1, 13.3, (41, 48), 0.30, att=0.8, rel=1.4)
    oompah(b, 56.1, 66.5, 41, FCH[:3], vel=0.50)
    for k in range(3):
        rag(b, motif(56.3 + k * 4.0, Q / 2), 0.29)
    snare_fig(b, [56.35 + k * Q for k in range(20)], 0.22)
    drone(b, 65.6, 3.4, (42, 49, 56), 0.34, att=0.5, rel=1.0)
    roll_to(b, 66.6, 68.08, 0.20, 0.80, accent=0.9)
    cym(b, 68.1, 0.7, 2.6)
    stab(b, 68.1, (41, 42, 49), 0.85, 1.1, "stab", fall=-30.0)
    b.add("timpani", I.timpani(F(41), 0.8, _r(), dur=2.6), 68.1, -0.1)
    b.cues.append((56.00, "bookshelf: a steady ragtime march; the snare roll leans from 66.6 s and stops dead at 68.1 s"))

    # ---- 10 rules 69.60-77.87: brisk and official, with a little pompous snare
    drone(b, 69.8, 4.2, (46, 53, 60), 0.32)
    drone(b, 73.6, 4.0, (48, 55, 60), 0.32)
    oompah(b, 69.8, 73.5, 46, BB[:3], vel=0.52)
    oompah(b, 73.6, 77.7, 48, CCH[:3], vel=0.54)
    rag(b, [(70.0 + i * Q / 2, m, v * 0.85) for i, (t, m, v) in enumerate(motif(0))], 0.27)
    for t in (73.4, 76.9):
        roll_to(b, t, t + 0.45, 0.18, 0.5)
    for t, ch in ((70.0, BB[:3]), (73.6, CCH[:3]), (76.9, FCH[:3])):
        stab(b, t, ch, 0.42, 0.7)
    glock_fig(b, [71.2, 72.0, 74.9, 75.7], (74, 72, 69, 72), 0.22)
    b.cues.append((69.60, "rules: a brisk official march with snare rolls and inked glock figures"))

    # ---- 11 raising 77.87-81.17: a slow, dignified lift, brass swelling with the crane
    drone(b, 78.0, 3.4, (41, 48, 55), 0.42, att=0.9, rel=1.3)
    bass(b, [78.2, 79.3, 80.4], 41, (0.6, 0.65, 0.7), dur=1.6)
    stab(b, 78.2, FCH, 0.55, 2.0, "horn")
    b.add("timpani", I.timpani(F(41), 0.55, _r(), dur=2.4), 78.2, -0.1)
    cym(b, 78.5, 0.35, 2.4)
    b.cues.append((77.87, "raising: a slow brass swell for the cranes taking the strain at 78.3 s"))

    # ---- 12 gunboat 81.17-83.67: a small naval march, fife leading
    drone(b, 81.3, 2.3, (48, 55, 60), 0.30)
    oompah(b, 81.3, 83.6, 48, CCH[:3], vel=0.46)
    fife_tune(b, [(81.5, 0.38, 72, 0.55), (82.0, 0.38, 74, 0.5), (82.5, 0.5, 76, 0.55), (83.1, 0.42, 72, 0.5)])
    snare_fig(b, [81.45 + k * Q for k in range(5)], 0.24)
    cym(b, 83.2, 0.3, 1.6)
    b.cues.append((81.17, "gunboat: fife-led naval march for the USS Wilmette"))

    # ---- 13 coda 83.67-86.57: the motif comes back small on the music box and stops with the last word
    drone(b, 83.8, 2.6, (41, 48), 0.24, att=0.6, rel=1.8)
    for t, m, v in ((83.9, 65, 0.8), (84.4, 69, 0.45), (84.9, 72, 0.7), (85.4, 69, 0.4)):
        b.add("musicbox", I.musicbox(F(m), 0.26 * v, _r(), dur=1.8), t, 0.05)
    stab(b, 85.6, FCH[:3], 0.40, 1.4, "soft")
    b.add("triangle", I.triangle(0.20, _r(), dur=2.0), 85.6, -0.15)
    b.cues.append((83.67, "coda: the little motif returns on the music box; a soft F-major chord on the last word"))

    a = ns(T.DUR - 2.4)                                                 # everything decays before the cut
    end = np.ones(N)
    end[a:] = np.linspace(1, 0, N - a) ** 1.5
    for k in b.tr:
        b.tr[k] *= end[None, :]
    return b


TARGET = {  # relative balance inside the band (LU, measured on each track's own active span)
    "pad": -2.0, "bass": -3.0, "horn": -3.5, "stab": -3.5, "piano": -3.0, "snare": -6.0, "cymbal": -12.0,
    "musicbox": -3.0, "glock": -6.0, "fife": -7.0, "pluck": -5.0, "triangle": -15.0, "brush": -14.0,
    "timpani": -5.0, "vibes": -5.0,
}


def render(b, ref=-20.0):
    hall = make_ir(1.9, 9, pre=0.020, hf=1.4)                            # a small bright riverfront hall
    room = make_ir(0.8, 8, pre=0.008, hf=1.9, early=[(0.10, 0.5, -0.4), (0.17, 0.35, 0.5)])
    dry = np.zeros((2, N))
    wet_hall = np.zeros((2, N))
    wet_room = np.zeros((2, N))
    levels = {}
    for k, x in b.tr.items():
        if not np.any(x):
            continue
        L = integrated(x)
        g = dbg(ref + TARGET.get(k, -6) - L)
        levels[k] = (round(L, 1), round(ref + TARGET.get(k, -6), 1))
        x = x * g
        b.tr[k] = x
        dry += x
        wet_hall += b.send[k] * x
        wet_room += 0.4 * b.send[k] * x
    out = dry + 0.65 * convolve_st(wet_hall.mean(0), hall) + 0.55 * convolve_st(wet_room.mean(0), room)
    out = hp(out, 30, 2)
    return out, levels
