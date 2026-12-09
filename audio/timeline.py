# Picture timeline mirrored (read-only) from src/videos/eastland/story.ts so every sound lands on the frame:
# 17 shots, 2597 frames at 30 fps = 86.567 s (the last word ends at 86.2 s). Story time tau = screen time t:
# the list at 31.24 s, the ballast at 34.32 s, the second list at 36.78 s, the capsize from 39.0 s, the
# splash at 40.2 s, the deadpan, the bookshelf analogy, the rules, the raising and the coda all sit at their
# spoken screen times. A white flash closes the hook at frame 210 (7.0 s).
import math
import numpy as np

FPS = 30
TOTAL = 2597
DUR = TOTAL / FPS
fr = lambda f: f / FPS

FLASH_AT = 210
FLASH = fr(FLASH_AT)              # 7.0 s, the white flash at the end of shot 1

# story physics (tau == screen time t)
LIST_1_T = 31.24                  # "the Eastland listed to one side"
BALLAST_T = 34.32                 # "pumped water into the ballast tanks"
LIST_2_T = 36.78                  # "then she listed the other way"
CAPSIZE_T = 39.0                  # "At 7.30, she rolled over"
RIPPLE_T = 40.2                   # "into twenty feet of water" - the splash
COLLAPSE_T = 66.6                 # "a few people lean to one side"
TIP_T = 68.1                      # "and over it goes" - the bookshelf tips
RAISE_T = 78.3                    # "She was raised"
DEADPAN_T = 44.54                 # "Luckily, the Eastland never left the dock"
ANALOG_T = 52.28                  # "A boat stays upright ..."
RULES_T = 69.74                   # "After that, stability was calculated"
ENDING_T = 85.6                   # "never carried passengers again."

# id: (first frame, end frame, light, crowd) - exactly the a/b frames of SHOTS in story.ts
SHOTS = {
    1: (0, 250, "day", "picnic"), 2: (250, 377, "day", "picnic"), 3: (377, 453, "day", "none"),
    4: (453, 668, "day", "boarders"), 5: (668, 888, "day", "workers"), 6: (888, 1148, "day", "boarders"),
    7: (1148, 1334, "day", "runners"), 8: (1334, 1427, "day", "none"), 9: (1427, 1566, "day", "rescue"),
    10: (1566, 1680, "day", "none"), 11: (1680, 1920, "day", "none"), 12: (1920, 2088, "day", "none"),
    13: (2088, 2220, "day", "officials"), 14: (2220, 2336, "day", "officials"),
    15: (2336, 2435, "golden", "none"), 16: (2435, 2510, "golden", "none"),
    17: (2510, TOTAL, "golden", "strollers"),
}
XFADE = {2: 6, 3: 6, 4: 8, 5: 8, 6: 8, 8: 6, 9: 6, 11: 8, 12: 8, 14: 6, 16: 8, 17: 8}


def shot_t(i):
    a, b = SHOTS[i][:2]
    return fr(a), fr(b)


def shot_at(t):
    f = t * FPS
    for i, (a, b, *_r) in SHOTS.items():
        if a <= f < b:
            return i
    return 17


def tau_of(shot, t):
    """story time is screen time in this film - the events are timed straight to words.json"""
    return float(t)


# camera-to-subject distance (m) at each shot's first and last framing, read off the camera keys in story.ts.
# Shots 10-12 are the bookshelf at (-200, 0, 0); shots 13-14 are the desk and the lifeboat drill.
DIST = {1: (22.0, 14.0), 2: (22.0, 13.0), 3: (47.0, 30.0), 4: (11.0, 8.0), 5: (13.0, 10.0),
        6: (16.0, 15.0), 7: (24.0, 15.0), 8: (15.0, 12.0), 9: (17.0, 9.0), 10: (13.0, 7.0),
        11: (13.0, 7.0), 12: (12.0, 6.0), 13: (9.0, 9.0), 14: (9.0, 18.0), 15: (23.0, 17.0),
        16: (43.0, 25.0), 17: (14.0, 6.0)}


def ship_dist(t):
    """distance (m) from the camera to the subject (hull, bookshelf, desk or crane) at screen time t"""
    s = shot_at(t)
    a, b = shot_t(s)
    d0, d1 = DIST.get(s, (20.0, 20.0))
    u = float(np.clip((t - a) / max(b - a, 1e-6), 0, 1))
    return d0 + (d1 - d0) * u


def dist_fx(d):
    """distance -> (gain dB, low-pass Hz, reverb send), the same shape the old column cues used"""
    d = max(d, 3.5)
    g = -14.0 * math.log10(d / 3.5)
    lpf = float(np.clip(17000 * (3.5 / d) ** 0.55, 1500, 17000))
    send = 0.06 + 0.45 * float(np.clip(math.log(d / 3.5) / math.log(25), 0, 1))
    return g, lpf, send


def hh(i, s=0):
    """same hash as cast.ts (IEEE doubles, so it reproduces the JS values)"""
    v = math.sin(i * 127.1 + s * 311.7) * 43758.5453
    return v - math.floor(v)


def easeout(u):
    u = min(1.0, max(0.0, u))
    return 1 - (1 - u) ** 4


def board_steps():
    """feet on the gangplanks and the open decks while people board (shots 4 and 6)"""
    out = []
    for s in (4, 6):
        a, b = shot_t(s)
        t = a + 0.1
        k = 0
        while t < b - 0.2:
            out.append((t, s, k))
            k += 1
            t += 0.34 + 0.12 * hh(s * 17 + k)
    return out


run_steps = board_steps  # back-compatible name for callers that still use it


def words(path):
    import json
    return json.load(open(path, encoding="utf-8"))
