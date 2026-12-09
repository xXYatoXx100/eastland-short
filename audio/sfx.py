# Every sound effect and ambience bed of "The Ship That Rolled at the Dock" as a cue list timed to the picture
# (timeline.py). Levels follow the standing mix rule: each EVENT is placed 6 dB under the voice stem (its
# "naive" level is the event's max momentary loudness relative to the voice); ambience BEDS are set by integrated
# loudness and are not reduced. Distance to the camera adds gain, a low-pass and reverb. Cues land 0-3 frames
# before the word they illustrate.
import os
import numpy as np
from dsp import (SR, ns, tt, rng, dbg, lp, hp, bp, peq, shelf, pan, st, place, fades, widen, make_ir, convolve_st,
                 momentary_max, integrated, colored, smooth_noise, modal)
import sfx_gen as G
import timeline as T

N = ns(T.DUR)
SFX_DB = -6.0
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class Cue:
    def __init__(self, t, name, desc, gen, naive, kind="event", p=0.0, extra=0.0, lpf=None, send=0.12, group=None, cut=None):
        self.t, self.name, self.desc, self.gen, self.naive = t, name, desc, gen, naive
        self.kind, self.p, self.extra, self.lpf, self.send, self.cut = kind, p, extra, lpf, send, cut
        self.group = group or name
        self.applied = naive + (SFX_DB if kind == "event" else 0.0) + extra
        self.measured = None


# ---------------------------------------------------------------- local generators
def _mix(*xs):
    """sum sounds of mixed shapes (mono/stereo, different lengths) into one stereo buffer"""
    ys = [np.asarray(x, float) for x in xs]
    ys = [np.stack([y, y]) if y.ndim == 1 else y for y in ys]
    n = max(y.shape[1] for y in ys)
    out = np.zeros((2, n))
    for y in ys:
        out[:, : y.shape[1]] += y
    return out


def _mono(x):
    x = np.asarray(x, float)
    return x.mean(0) if x.ndim == 2 else x


def groan(dur, r, rate0=26, rate1=54, amp=1.0):
    return G.hull_groan(dur, r, rate0, rate1, amp)


def creak(dur, r, rate0=110, rate1=190, amp=1.0):
    return G.wood_creak(dur, r, rate0, rate1, amp)


def rope_hit(r, big=1.0):
    return _mix(G.rope_strain(r, big), np.pad(G.rivet_hammer(r, 0.7 * big), (0, ns(0.04))))


def steps_pair(r, hard=1.0, gap=0.16):
    a = G.boot(r, hard)
    b = G.boot(rng(int(r.integers(1 << 30))), hard)
    return _mix(a, np.pad(b, (ns(gap), 0)))


def crowd(dur, r, voices=4, amp=1.0):
    return _mono(G.crowd_murmur(dur, r, voices, amp))


def cues(words_path=None):
    C = []
    R = rng(1831)
    rr = lambda: rng(int(R.integers(1 << 30)))
    add = C.append
    DUR = T.DUR

    path = words_path or os.path.join(ROOT, "voice", "words.json")
    W = {}
    for w in T.words(path):
        W.setdefault(w["word"].strip().lower().strip(".,:;!?"), []).append(float(w["start"]))

    def at(word, frames=2, nth=0):
        """screen time `frames` frames before the nth occurrence of a spoken word"""
        key = word.strip().lower().strip(".,:;!?")
        ts = W.get(key)
        if not ts:
            return 0.0
        return max(0.0, ts[min(nth, len(ts) - 1)] - frames / T.FPS)

    def far(t, cap=-10.0):
        g, lpf, send = T.dist_fx(T.ship_dist(t))
        return dict(extra=max(g, cap), lpf=lpf, send=send)

    # ---------------------------------------------------------------- ambience beds
    def bed_river(dur, seed=1, gulls=0.10):
        def g():
            r = rng(seed)
            x = G.water_lap(dur, r, 1.0)
            w = G.breeze(dur, r, 0.7, 0.15, 780)
            x = _mix(x, w)
            if gulls:
                x = _mix(x, pan(G.gull_cry(dur, r, gulls, ) * 0.5, 0.55))
                x = _mix(x, pan(G.gull_cry(dur, rng(seed + 9), gulls * 0.7) * 0.4, -0.6))
            return fades(x, 0.6, 1.0), 0.0
        return g

    def bed_crowd(dur, seed=15):
        def g():
            r = rng(seed)
            x = G.crowd_murmur(dur, r, 5, 0.9)
            x = _mix(x, G.deck_steps(r, 26, 2.4, spread=0.2) * 0.10)
            return fades(x, 0.8, 1.0), 0.0
        return g

    def bed_after(dur, seed=40):
        def g():
            r = rng(seed)
            x = G.water_bed(dur, r, 1.0, 0.9)
            x = _mix(x, G.breeze(dur, r, 0.5, 0.12, 900))
            x = _mix(x, pan(G.gull_cry(dur, r, 0.13) * 0.5, 0.4))
            return fades(x, 1.0, 1.2), 0.0
        return g

    add(Cue(0.0, "amb_river", "Chicago River: gentle lap, current, gulls and the far city hum (all shots)",
            bed_river(DUR, 1), -30, "bed", send=0.0))
    add(Cue(15.0, "amb_crowd", "the picnic and the boarding queue: talk and feet on the gangplanks (shots 4-6)",
            bed_crowd(23.4, 15), -29, "bed", send=0.0))
    add(Cue(40.5, "amb_after", "water against the hull, gulls and distant voices after the capsize",
            bed_after(DUR - 40.5, 40), -28, "bed", send=0.0))

    # ---------------------------------------------------------------- 1 hook: she is already rolling
    add(Cue(0.0, "hook_groan", "the hull groans close and huge in the flash-forward (shot 1)",
            lambda: (groan(2.2, rng(101), 24, 58, 1.3), 0.0), -11, lpf=8000, send=0.12, group="hook"))
    add(Cue(0.30, "hook_water", "water slapping the wharf beside her (shot 1)",
            lambda: (_mono(G.water_lap(2.0, rng(102), 1.0)), 0.0), -16, p=0.2, send=0.16, group="hook"))
    add(Cue(1.70, "hook_creak", "a deck beam complains as she leans (shot 1)",
            lambda: (creak(1.3, rng(103), 90, 170, 1.2), 0.0), -14, p=-0.15, send=0.16, group="hook"))
    add(Cue(3.30, "hook_gull", "a gull across the river (shot 1)",
            lambda: (G.gull_cry(2.6, rng(104), 0.7) * 0.6, 0.0), -20, p=0.4, send=0.2, group="hook"))
    add(Cue(6.60, "hook_final", "the last long groan before the white flash (shot 1)",
            lambda: (groan(1.1, rng(105), 30, 92, 1.5), 0.0), -12, send=0.14, group="hook"))
    add(Cue(T.FLASH, "flash_cut", "the white flash cuts everything (end of the hook)",
            lambda: (np.zeros(ns(0.05)), 0.0), -40, group="flash"))

    # ---------------------------------------------------------------- 2-3 picnic, Speed Queen
    add(Cue(at("company", 2), "picnic_talk", "picnic voices on the wharf (shot 2)",
            lambda: (crowd(3.4, rng(106), 4, 0.9), 0.0), -18, p=-0.2, send=0.22))
    add(Cue(at("River.", 2), "picnic_lap", "the river under the picnic (shot 2)",
            lambda: (_mono(G.water_lap(2.2, rng(107), 1.0)), 0.0), -20, p=0.25, send=0.22))
    add(Cue(at("Eastland", 2), "boat_whistle", "the Eastland's steam whistle as she is named (shot 3)",
            lambda: (G.boat_whistle(2.8, rng(108), 320.0), 0.0), -14, p=0.1, send=0.24, group="whistle"))
    add(Cue(at("fastest", 2), "queen_gull", "gulls over the Speed Queen of the Great Lakes (shot 3)",
            lambda: (G.gull_cry(2.8, rng(109), 0.8) * 0.7, 0.0), -20, p=-0.35, send=0.24))

    # ---------------------------------------------------------------- 4 2,500 aboard
    add(Cue(at("By", 2), "board_feet", "feet on the gangplank as boarding starts (shot 4)",
            lambda: (steps_pair(rng(110), 0.8, 0.14), 0.0), -16, p=-0.2, send=0.2, group="board"))
    add(Cue(at("2,500", 2), "board_murmur", "the crowd on the open upper decks (shot 4)",
            lambda: (crowd(3.2, rng(111), 5, 1.0), 0.0), -16, p=0.15, send=0.22, group="board"))
    add(Cue(at("standing", 2), "deck_creak", "the deck creaks under the standing crowd (shot 4)",
            lambda: (creak(1.6, rng(112), 105, 185, 1.0), 0.0), -17, send=0.2, group="board"))
    add(Cue(at("decks.", 2), "deck_groan", "a low groan from the loaded hull (shot 4)",
            lambda: (groan(1.7, rng(113), 28, 50, 0.9), 0.0), -17, send=0.2, group="board"))

    # ---------------------------------------------------------------- 5 lifeboats and concrete up top
    for k, word in enumerate(("After", "extra", "concrete", "added", "up", "Nobody", "checked", "weight")):
        t = at(word, 2)
        add(Cue(t, "rivet", f"rivet and rope hammering as weight is added up top ({k + 1}/8)",
                (lambda rr_=rr(): (rope_hit(rr_, 1.0), 0.0)), -15 + 0.4 * k,
                p=-0.25 + 0.08 * k, send=0.2, group="rivets", **far(t, -8.0)))
    add(Cue(at("balance.", 2), "top_creak", "the added weight settles on the upper deck (shot 5)",
            lambda: (creak(1.4, rng(114), 120, 230, 1.1), 0.0), -16, p=0.2, send=0.2))

    # ---------------------------------------------------------------- 6 list, ballast, list the other way
    add(Cue(T.LIST_1_T - 2 / T.FPS, "list_one", "timber creak as the Eastland lists to one side (shot 6)",
            lambda: (creak(1.8, rng(115), 88, 200, 1.35), 0.0), -13, p=-0.2, send=0.18, group="list"))
    add(Cue(32.1, "list_one_groan", "the hull answers the first list (shot 6)",
            lambda: (groan(1.8, rng(116), 28, 60, 1.1), 0.0), -15, send=0.2, group="list"))
    add(Cue(T.BALLAST_T - 3 / T.FPS, "ballast_pump", "the crew pumps water into the ballast tanks (shot 6)",
            lambda: (_mix(G.push_thump(rng(117)), np.pad(G.bubbles(0.8, rng(118), 18.0) * 0.35, (0, ns(0.05)))), 0.0),
            -15, p=0.25, lpf=5200, send=0.18, group="ballast"))
    add(Cue(T.BALLAST_T - 2 / T.FPS, "ballast_rush", "ballast water rushing into the tanks (shot 6)",
            lambda: (_mix(G.water_bed(1.8, rng(119), 0.8, 2.5) * 0.75, G.bubbles(1.6, rng(120), 26.0) * 0.3), 0.0),
            -16, p=-0.1, send=0.2, group="ballast"))
    add(Cue(at("straighten", 2), "straighten_groan", "a groan as she is straightened (shot 6)",
            lambda: (groan(1.2, rng(121), 34, 76, 1.0), 0.0), -16, send=0.2, group="list"))
    add(Cue(T.LIST_2_T - 2 / T.FPS, "list_two", "a second, heavier groan as she lists the other way (shot 6)",
            lambda: (groan(2.0, rng(122), 30, 86, 1.4), 0.0), -12, p=0.1, send=0.16, group="list"))
    add(Cue(at("way.", 2), "list_two_creak", "planking screams as the list takes hold (shot 6)",
            lambda: (creak(1.4, rng(123), 110, 260, 1.4), 0.0), -13, p=-0.2, send=0.16, group="list"))
    add(Cue(at("At", 2), "pre_capsize", "the last strain before she goes over (shot 6-7)",
            lambda: (G.rope_strain(rng(124), 1.2, 0.8), 0.0), -12, send=0.14, group="list"))

    # ---------------------------------------------------------------- 7 the capsize
    add(Cue(T.CAPSIZE_T - 2 / T.FPS, "capsize_groan", "THE CAPSIZE: the whole hull groans and rolls (shot 7)",
            lambda: (groan(2.6, rng(125), 22, 120, 1.8), 0.0), -9, send=0.12, group="capsize", **far(T.CAPSIZE_T, -8.0)))
    add(Cue(at("rolled", 2), "roll_creak", "deck and rails tearing as she rolls onto her side (shot 7)",
            lambda: (_mix(G.timber_scrape(rng(126), 1.5), G.wood_crack(rng(127)) * 0.7), 0.0), -10,
            send=0.14, group="capsize"))
    add(Cue(at("over", 2), "roll_groan", "the deep boom of the hull going over (shot 7)",
            lambda: (groan(2.0, rng(128), 26, 68, 1.6), 0.0), -10, send=0.14, group="capsize"))
    add(Cue(T.RIPPLE_T - 2 / T.FPS, "splash", "the splash as she hits the river (shot 7)",
            lambda: (G.splash(rng(129), 1.1), 0.0), -9, p=0.1, send=0.16, group="splash"))
    add(Cue(at("feet", 2), "water_surge", "a surge of water up to the wharf (shot 7)",
            lambda: (_mono(G.water_bed(2.2, rng(130), 1.2, 3.0)), 0.0), -13, p=-0.15, send=0.2, group="splash"))
    add(Cue(at("wharf.", 2), "hull_settle", "the hull settles on her side, twenty feet from the wharf (shot 7)",
            lambda: (groan(2.4, rng(131), 20, 46, 1.2), 0.0), -12, send=0.2, group="capsize"))
    for k, t in enumerate((40.9, 41.7, 42.6, 43.4)):
        add(Cue(t, "shouts", f"shouts from the wharf and the rescue boats ({k + 1}/4)",
                (lambda rr_=rr(): (_mix(G.whoa(rr_) * 0.7, G.oof(rr_, "ugh") * 0.5), 0.0)), -15,
                p=-0.35 + 0.22 * k, lpf=9000, send=0.2, group="voices"))

    # ---------------------------------------------------------------- 8-9 deadpan double
    add(Cue(T.DEADPAN_T - 3 / T.FPS, "deadpan_hush", "the hush under 'Luckily' - just river and empty air (shot 8)",
            lambda: (G.breeze(2.4, rng(132), 0.35, 0.1, 600) * 0.3, 0.0), -24, send=0.1))
    add(Cue(at("Unluckily,", 2), "unlucky_thud", "a small, flat thud under 'Unluckily' (shot 9)",
            lambda: (G.push_thump(rng(133)) * 0.6, 0.0), -19, p=0.25, lpf=3000))
    add(Cue(at("844", 2), "somber_talk", "low voices at the wharf edge (shot 9)",
            lambda: (crowd(2.4, rng(134), 3, 0.7), 0.0), -19, p=-0.2, send=0.22))
    add(Cue(at("died.", 3), "final_sigh", "the river and a last small groan (shot 9)",
            lambda: (groan(1.4, rng(135), 20, 34, 0.7), 0.0), -22, send=0.24))

    # ---------------------------------------------------------------- 10-12 the bookshelf analogy
    add(Cue(T.ANALOG_T - 2 / T.FPS, "bowl_water", "a little water moving in a wide bowl (shot 10)",
            lambda: (_mono(G.water_lap(2.4, rng(136), 0.8)), 0.0), -20, p=-0.2, send=0.2))
    add(Cue(at("low,", 2), "bowl_settle", "the bowl settles, weight low (shot 10)",
            lambda: (G.push_thump(rng(137)) * 0.5, 0.0), -23, p=0.3, lpf=2600))
    add(Cue(at("Stack", 2), "stack_thud", "a soft thud as weight is stacked high (shot 11)",
            lambda: (G.hammer_hit(rng(138), 0.4), 0.0), -19, p=0.2, lpf=4000))
    add(Cue(at("Lifeboats,", 2), "lifeboat_clank", "a lifeboat clank as it is named (shot 11)",
            lambda: (G.clink(rng(139), 720.0, 0.5, 1.3), 0.0), -18, p=-0.25, send=0.18))
    add(Cue(at("concrete,", 2), "concrete_thud", "concrete set on the top shelf (shot 11)",
            lambda: (G.push_thump(rng(140)) * 0.8, 0.0), -19, p=0.3))
    add(Cue(at("crowd", 2), "crowd_shift", "a crowd shifting onto the top shelf (shot 11)",
            lambda: (crowd(2.0, rng(141), 3, 0.6), 0.0), -20, p=-0.1, send=0.2))
    add(Cue(at("bookshelf", 2), "shelf_creak", "the loaded bookshelf gives a small creak (shot 11)",
            lambda: (creak(1.5, rng(142), 100, 180, 0.9), 0.0), -18, p=0.1, send=0.18))
    add(Cue(at("years.", 2), "shelf_hold", "it can stand for years: a steady, harmless tick (shot 11)",
            lambda: (G.paper_rustle(rng(143), 0.7) * 0.4, 0.0), -24, p=0.3))
    add(Cue(T.COLLAPSE_T - 2 / T.FPS, "lean_creak", "the bookshelf leans as a few people lean (shot 12)",
            lambda: (creak(1.8, rng(144), 70, 150, 1.2), 0.0), -15, p=-0.15, send=0.16))
    add(Cue(at("side,", 2), "lean_creak_two", "a second creak, lower and slower (shot 12)",
            lambda: (creak(1.5, rng(145), 60, 130, 1.3), 0.0), -14, p=0.2, send=0.16))
    add(Cue(T.TIP_T - 3 / T.FPS, "tip_crash", "the bookshelf tips: timber, books and a heavy thud (shot 12)",
            lambda: (_mix(G.wood_crack(rng(146)) * 0.9, G.rattle(1.2, rng(147), 30.0, heavy=True) * 0.5), 0.0),
            -11, p=0.1, send=0.14, group="tip"))
    add(Cue(at("goes.", 2), "tip_settle", "the bookshelf settles on the floor (shot 12)",
            lambda: (groan(1.2, rng(148), 22, 40, 0.8), 0.0), -18, send=0.2, group="tip"))

    # ---------------------------------------------------------------- 13-14 the rules
    add(Cue(T.RULES_T - 2 / T.FPS, "paper_one", "a page turns as stability is calculated (shot 13)",
            lambda: (G.paper_rustle(rng(149), 0.6), 0.0), -18, p=0.2, send=0.12, group="paper"))
    add(Cue(at("stability", 2), "paper_two", "a form unrolled on the desk (shot 13)",
            lambda: (G.paper_rustle(rng(150), 0.8), 0.0), -19, p=-0.2, send=0.12, group="paper"))
    add(Cue(at("calculated", 2), "pen_one", "a pen moving across the paper (shot 13)",
            lambda: (G.pen_scratch(rng(151)), 0.0), -20, p=0.15, send=0.1, group="paper"))
    add(Cue(at("Inspectors", 2), "inspector_feet", "inspectors' feet on the wharf (shot 14)",
            lambda: (steps_pair(rng(152), 0.6, 0.2), 0.0), -18, p=-0.3, send=0.2))
    add(Cue(at("checked", 2), "paper_three", "numbers checked on the sheet (shot 14)",
            lambda: (G.paper_rustle(rng(153), 0.5), 0.0), -19, p=0.25, send=0.12, group="paper"))
    add(Cue(at("numbers,", 2), "pen_two", "the pen again (shot 14)",
            lambda: (G.pen_scratch(rng(154)), 0.0), -20, p=-0.15, send=0.1, group="paper"))
    for k, word in enumerate(("lifeboat", "drills", "part")):
        t = at(word, 2)
        add(Cue(t, "drill_hammer", f"a hammer on the new lifeboat fittings ({k + 1}/3)",
                (lambda rr_=rr(): (G.hammer_hit(rr_, 0.6), 0.0)), -17, p=0.3 - 0.3 * k,
                send=0.18, group="drills", **far(t, -8.0)))
    add(Cue(at("voyage.", 2), "paper_four", "the form closed at the end of the voyage rule (shot 14)",
            lambda: (G.paper_rustle(rng(155), 0.7), 0.0), -19, p=-0.2, send=0.12, group="paper"))

    # ---------------------------------------------------------------- 15 the raising
    for k, word in enumerate(("raised", "Navy", "USS")):
        t = at(word, 2)
        add(Cue(t, "crane", f"a dock crane takes the strain as she is raised ({k + 1}/3)",
                (lambda rr_=rr(): (G.crane_clank(rr_, 1.0), 0.0)), -14 + 0.5 * k,
                p=-0.2 + 0.2 * k, send=0.2, group="crane", **far(t, -8.0)))
    add(Cue(at("sold", 2), "crane_strain", "cable strain and a long hull groan (shot 15)",
            lambda: (_mix(G.rope_strain(rng(156), 1.2, 1.0), groan(1.8, rng(157), 24, 50, 0.8)), 0.0),
            -14, send=0.2, group="crane"))
    add(Cue(at("gunboat", 2), "chain_rattle", "chain runs out as the hull clears the water (shot 15)",
            lambda: (G.rattle(1.2, rng(158), 48.0, heavy=True) * 0.7, 0.0), -15, p=0.25, send=0.2, group="crane"))
    add(Cue(at("Wilmette.", 2), "raise_groan", "the raised hull's last groan (shot 15)",
            lambda: (groan(2.0, rng(159), 20, 44, 1.0), 0.0), -15, send=0.22, group="crane"))

    # ---------------------------------------------------------------- 16-17 the gunboat and the coda
    add(Cue(at("She", 1, nth=1), "far_whistle", "a distant boat whistle in the golden light (shot 16)",
            lambda: (G.boat_whistle(2.6, rng(160), 285.0) * 0.8, 0.0), -17, p=0.3, send=0.26, group="whistle"))
    add(Cue(at("30", 2), "far_whistle_two", "a second whistle, farther off (shot 16)",
            lambda: (G.boat_whistle(2.2, rng(161), 300.0) * 0.7, 0.0), -19, p=-0.35, send=0.26, group="whistle"))
    for k, word in enumerate(("sailors", "never", "again.")):
        t = at(word, 2)
        add(Cue(t, "gull_coda", f"gulls over the river in the last light ({k + 1}/3)",
                (lambda rr_=rr(): (G.gull_cry(2.6, rr_, 0.8) * 0.8, 0.0)), -19 + 0.5 * k,
                p=-0.4 + 0.35 * k, send=0.26, group="gulls"))
    add(Cue(at("again.", 0), "last_water", "one last lap of water at the wharf (shot 17)",
            lambda: (_mono(G.water_lap(1.6, rng(162), 0.8)), 0.0), -19, p=0.1, send=0.24))

    return C


# ================================================================ render
def render(v_ref, on_event=None):
    """v_ref = integrated loudness of the voice stem (stereo). Returns (stereo stem, cue list with measured levels)."""
    C = cues()
    out = np.zeros((2, N))
    send = np.zeros(N)
    for c in C:
        x, anchor = c.gen()
        x = np.asarray(x, float)
        x = pan(x, c.p) if x.ndim == 1 else x
        if c.cut is not None:
            k = ns(c.cut - (c.t - anchor))
            if 0 < k < x.shape[1]:
                x = fades(x[:, :k], 0.0, 0.02)
        tgt = v_ref + c.applied
        cur = momentary_max(x) if c.kind == "event" else integrated(x)
        if np.isfinite(cur):
            x = x * dbg(tgt - cur)
        if c.lpf:
            x = lp(x, c.lpf, 1)
        c.measured = momentary_max(x) - v_ref if c.kind == "event" else integrated(x) - v_ref
        t0 = c.t - anchor
        place(out, x, t0)
        if on_event:
            on_event(c, x, t0)
        if c.send > 0:
            G._place_mono(send, c.send * x.mean(0), t0)
    valley = make_ir(1.4, 77, pre=0.01, hf=1.6, early=[(0.09, 0.45, -0.5), (0.14, 0.3, 0.6), (0.23, 0.2, -0.2)])
    out += 0.55 * convolve_st(send, valley)
    out = hp(out, 25, 2)
    end = ns(T.DUR - 0.12)
    out[:, end:] *= np.linspace(1, 0, N - end)[None, :] ** 2
    return out, C
