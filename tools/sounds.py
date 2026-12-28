"""Builds playgama/sounds/*.mp3 from CC0 recordings. Playgama does not accept sound synthesised in code.

usage: sounds.py <packs> <reference> <out>
  packs      folder with the unpacked npm packages game-sound-effects@0.2.6, media-cut-workbench-sounds-sfx@0.1.0
             and @minicut/music-samples-1 and -2@1.0.0 (all sounds CC0 1.0)
  reference  raw float32 renders of every recipe in src/foley.ts, <name>.f32: the recordings take over their loudness
"""
import subprocess, sys, glob, os, re
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve

PACKS, REF, OUT = sys.argv[1:4]
SR = 44100
PAD = 0.1          # wrapped material around every loop, hides the silence MP3 adds; same as in src/samples.ts
rng = np.random.default_rng(7)
os.makedirs(OUT, exist_ok=True)

files = {}
for f in glob.glob(PACKS + '/**/*', recursive=True):
    if f.endswith(('.mp3', '.wav')): files[os.path.basename(f).rsplit('.', 1)[0]] = f

def read(name, channels=1):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', files[name], '-f', 'f32le', '-ac', str(channels), '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    d = np.frombuffer(raw, np.float32).astype(np.float64)
    return d if channels == 1 else d.reshape(-1, channels)
def ref(name): return np.fromfile(f'{REF}/{name}.f32', np.float32).astype(np.float64)
def rms(d): return np.sqrt(np.mean(d ** 2) + 1e-15)
def window(d, sec=0.05):
    """Loudest short stretch: how strong a blow feels."""
    n = int(sec * SR)
    if len(d) < n: d = np.pad(d, (0, n - len(d)))
    return np.sqrt(np.max(np.convolve(d ** 2, np.ones(n) / n, 'valid')) + 1e-15)
def trim(d, db=-38):
    on = np.nonzero(np.abs(d) > np.max(np.abs(d)) * 10 ** (db / 20))[0]
    return d[max(0, on[0] - 60):on[-1] + 1]
def band(d, lo=None, hi=None):
    if lo: d = sosfilt(butter(2, lo, 'hp', fs=SR, output='sos'), d, axis=0)
    if hi: d = sosfilt(butter(2, hi, 'lp', fs=SR, output='sos'), d, axis=0)
    return d
def speed(d, r): return np.interp(np.arange(0, len(d) - 1, r), np.arange(len(d)), d)
def fade(d, sec):
    n = min(len(d), int(sec * SR)); d = d.copy(); d[-n:] *= np.linspace(1, 0, n); return d

def match(d, target, most=14):
    """Move the colour of a recording towards the target, half an octave at a time."""
    def levels(x):
        f = np.fft.rfftfreq(len(x), 1 / SR); p = np.abs(np.fft.rfft(x)) ** 2 / len(x) ** 2
        return np.array([10 * np.log10(p[(f >= c / 1.19) & (f < c * 1.19)].sum() + 1e-15) for c in CENTRES])
    diff = levels(target) - levels(d)
    diff = np.clip(diff - np.median(diff), -most, most)
    f = np.fft.rfftfreq(len(d), 1 / SR)
    g = np.interp(np.log2(np.maximum(f, 20)), np.log2(CENTRES), diff)
    return np.fft.irfft(np.fft.rfft(d) * 10 ** (g / 20), len(d))
CENTRES = 50 * 2 ** (np.arange(17) / 2)

def encode(name, d, rate):
    ch = 1 if d.ndim == 1 else 2
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-i', '-', '-map_metadata', '-1', '-b:a', rate, f'{OUT}/{name}.mp3'], input=np.clip(d, -1, 1).astype(np.float32).tobytes(), check=True)
def loop(name, d, level, rate='80k'):
    n = int(PAD * SR); d = np.tanh(d * level / rms(d))
    encode(name, np.concatenate([d[-n:], d, d[:n]]), rate)
def shot(name, d, like=None, peak=0.98, rate='80k'):
    if like is not None: d = d * window(like) / window(d)
    m = np.max(np.abs(d))
    if m > peak: d = np.tanh(d / m * 1.6) / np.tanh(1.6) * peak   # squeeze the peaks, keep the weight
    encode(name, d, rate)

def wrap(d, sec):
    """Cut a recording to an endless loop."""
    n, o = int(sec * SR), int(0.4 * SR)
    while len(d) < n + o:
        t = np.linspace(0, 1, o); a = d.copy()
        d = np.concatenate([a[:-o], a[-o:] * np.sqrt(1 - t) + a[:o] * np.sqrt(t), a[o:]])
    at = rng.integers(0, len(d) - n - o + 1); d = d[at:at + n + o]; t = np.linspace(0, 1, o)
    r = d[:n].copy(); r[:o] = d[:o] * np.sqrt(t) + d[n:] * np.sqrt(1 - t)
    return r
def roll(names, density, sec=6, longest=0.25, rates=(0.8, 1.25), spread=6):
    """Many small recorded pieces of ground one over another: a wheel that never stops."""
    src = [trim(read(n)) for n in names]; n = int(sec * SR); out = np.zeros(n)
    for i in range(int(density * sec)):
        d = speed(src[rng.integers(len(src))], rng.uniform(*rates)); m = int(min(len(d), longest * SR * rng.uniform(0.5, 1)))
        a = rng.integers(0, len(d) - m + 1); g = d[a:a + m] * np.hanning(m) ** 0.5
        g *= 10 ** (rng.normal(0, spread) / 20) / (rms(g) + 1e-4)
        at = int((i + rng.uniform(0, 1)) / density * SR); np.add.at(out, (at + np.arange(m)) % n, g)
    return out
def hits(names, times, sec, rates=(0.9, 1.1)):
    src = [trim(read(n)) for n in names]; n = int(sec * SR); out = np.zeros(n)
    for t, a in times:
        d = speed(src[rng.integers(len(src))], rng.uniform(*rates)); d = d / np.max(np.abs(d)) * a
        np.add.at(out, (int(t * SR) + np.arange(len(d))) % n, d)
    return out
def stack(*parts):
    """(recording, seconds, gain, speed) one after another."""
    ps = [(int(t * SR), g * (lambda d: d / np.max(np.abs(d)))(speed(trim(read(n)), r))) for n, t, g, r in parts]
    out = np.zeros(max(a + len(d) for a, d in ps))
    for a, d in ps: out[a:a + len(d)] += d
    return fade(out, 0.04)

# ---- loops: air, water, ground ----
loop('wind', match(wrap(read('wind-4'), 6), ref('wind'), 9), 0.11)
loop('windB', match(wrap(read('wind-1'), 6), ref('windB'), 9), 0.11)
loop('rain', match(wrap(read('rain-1'), 6), ref('rain'), 8), 0.11, '96k')
soil = ['footstep_grass_00%d' % i for i in range(5)] + ['dig-1']
gravel = ['impactMining_00%d' % i for i in range(5)] + ['footstep_concrete_00%d' % i for i in range(5)] + ['dig-1']
snow = ['footstep_snow_00%d' % i for i in range(5)]
leaves = ['leaves-%d' % i for i in range(1, 6)]
loop('dirt', match(roll(soil + ['footstep_concrete_000'], 34), ref('dirt')), 0.11)
loop('sand', match(roll(['dig-1'] + snow, 60, longest=0.35, spread=3), ref('sand')), 0.11)
loop('snow', match(roll(snow, 26), ref('snow')), 0.11)
loop('leaves', match(roll(leaves, 24, longest=0.4), ref('leaves')), 0.11)
loop('ash', match(roll(gravel, 44), ref('ash')), 0.11)
loop('scrape', match(roll(['dig-1', 'tire_skid-2', 'tire_skid-3'] + gravel, 50, longest=0.35, rates=(0.6, 0.9), spread=3), ref('scrape')), 0.11)
t, boards = 0.0, []
while t < 5.93: boards.append((t, rng.uniform(0.35, 1))); t += rng.uniform(0.062, 0.09)
loop('planks', match(hits(['impactPlank_medium_00%d' % i for i in range(5)] + ['footstep_wood_00%d' % i for i in range(5)], boards, 6), ref('planks')), 0.12)
ticks = [((i + rng.uniform(0, 0.06)) / 34, rng.uniform(0.6, 1)) for i in range(204)]
click = trim(read('metalClick')); files['tick'] = None
_read = read
def read(name, channels=1): return click[:int(0.02 * SR)] * np.exp(-np.arange(min(len(click), int(0.02 * SR))) / 160) if name == 'tick' else _read(name, channels)
hub = band(hits(['tick'], ticks, 6, (0.95, 1.05)), 500)
loop('ratchet', hub, rms(ref('ratchet')))

# ---- blows ----
for i, k in enumerate(['land', 'land2', 'land3']):
    shot(k, match(stack((f'ground_slam-{i + 1}', 0, 1, 1), (f'impactSoft_heavy_00{i}', 0.004, 0.8, 0.9), (f'footstep_grass_00{i}', 0.03, 0.5, 0.8)), ref(k), 6), ref(k))
for i, k in enumerate(['body', 'body2', 'body3']):
    shot(k, match(stack((f'impactPunch_heavy_00{i}', 0, 1, 0.8), (f'impactSoft_medium_00{i}', 0.06, 0.7, 0.85), (f'impactPunch_medium_00{i}', 0.13, 0.55, 0.8), ('clothBelt', 0.05, 0.4, 1)), ref(k), 6), ref(k))
for i, k in enumerate(['jolt', 'jolt2', 'jolt3']):
    shot(k, stack((f'impactSoft_medium_00{i + 1}', 0, 1, 1), (f'impactGeneric_light_00{i}', 0.012, 0.35, 0.8)), ref(k))
for i, k in enumerate(['stone', 'stone2', 'stone3']):
    shot(k, fade(trim(read(f'impactMining_00{i + 1}'))[:int(0.16 * SR)], 0.08), ref(k))
shot('knock', stack(('impactWood_medium_000', 0, 1, 0.9)), ref('knock'))
shot('clang', stack(('clang-1', 0, 0.7, 1), ('chain-1', 0.02, 0.9, 1), ('impactMetal_medium_001', 0.11, 0.5, 0.9))[:int(1.4 * SR)], ref('clang'))
shot('clang2', stack(('clang-3', 0, 0.7, 1), ('chain-3', 0.03, 0.9, 1), ('impactMetal_light_002', 0.16, 0.5, 0.9))[:int(1.2 * SR)], ref('clang2'))
shot('rattle', stack(('chain-2', 0, 1, 1.1), ('impactPlank_medium_002', 0, 0.3, 1.2)), ref('rattle'))
shot('debris', stack(*[(f'impactGeneric_light_00{i % 5}' if i % 2 else f'impactMining_00{i % 5}', 0.01 + (i / 22) ** 1.4 * 0.95, (1.05 - i / 22) * rng.uniform(0.3, 1), rng.uniform(1.4, 2.4)) for i in range(22)]), ref('debris'))
shot('cloth', stack(('cloth1', 0, 1, 1), ('cloth3', 0.22, 0.8, 1.05), ('cloth4', 0.4, 0.5, 1)), ref('cloth'))
shot('kick', fade(trim(band(read('bdrum_mp_1'), None, 260))[:int(0.6 * SR)], 0.3), ref('kick'))
shot('thunder', trim(read('thunder-1'), -50), ref('thunder'))
shot('splash', stack(('splash-3', 0, 1, 1), ('splash-1', 0, 0.8, 0.8)), None, 0.7)
for i, k in enumerate(['bird', 'bird2', 'bird3']):
    d = trim(band(read(f'bird-{[3, 4, 5][i]}'), 1200)); shot(k, fade(d / np.max(np.abs(d)) * 0.5, 0.3))
# Material for whooshes and sprays: water falling, evened out to the same power in every octave.
encode('air', np.tanh((lambda d: d * 0.2 / rms(d))(match(wrap(read('water_flow-2'), 4.4), ref('air'), 24))), '96k')
# Rooms are not sounds of their own: decaying noise that a convolver spreads the recordings with.
for k in ['echoL', 'echoR', 'caveL', 'caveR']: encode(k, ref(k), '80k')

# ---- instruments ----
def pitch(d):
    d = d[int(0.15 * SR):int(0.15 * SR) + 65536]; n = 1 << 18
    p = np.abs(np.fft.rfft(d * np.hanning(len(d)), n)); f = np.fft.rfftfreq(n, 1 / SR); best, at = -1, 0
    for m in np.arange(21, 109, 0.05):
        h = 440 * 2 ** ((m - 69) / 12) * np.arange(1, 9); h = h[h < 9000]
        q = h * 2 ** (0.5 / 12) * 0.5 * 1.0
        s = sum(np.log(p[int(x / SR * n)] + 1e-3) for x in h) / len(h) - sum(np.log(p[int((x - h[0] / 2) / SR * n)] + 1e-3) for x in h) / len(h)
        if s > best: best, at = s, m
    return at
piano = {}
for i in range(0, 46, 2):
    k = 'Player_dyn2_rr1_%03d' % i
    if k in files and files[k]: piano[k] = trim(read(k), -45)
names = sorted(piano)
found = [pitch(piano[k]) for k in names]
print('piano', [round(x, 1) for x in found])
# The set climbs evenly, so a straight line removes octave mistakes of the detector.
idx = np.arange(len(names)); step = np.median(np.diff(found)); base = np.median(np.array(found) - idx * round(step))
print('step', step, 'base', base)
notes = {round(base + i * round(step)): k for i, k in enumerate(names)}
off = {m: found[names.index(k)] - m for m, k in notes.items()}
def key(m, sec=3.0):
    near = min(notes, key=lambda x: (abs(x - m), x)); tune = off[near] if abs(off[near]) < 0.6 else 0
    d = speed(piano[notes[near]][:int(sec * 2.2 * SR)], 2 ** ((m - near - tune) / 12))[:int(sec * SR)]
    return fade(d / np.max(np.abs(d)) * 0.7, sec * 0.45)
for m in [45, 53, 57, 69, 72, 76, 79]: encode(f's{m}', key(m, 2.6), '80k')

NAMES = dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11)
def bowed(pattern):
    """MIDI note of every sample; the library counts octaves one below the usual."""
    r = {}
    for k in files:
        m = re.fullmatch(pattern, k)
        if m: r[NAMES[m[1][0]] + ('#' in m[1]) + 12 * (int(m[2]) + 2)] = k
    return r
cello, violin = bowed(r'susvib_([A-G]#?)(\d)_v1_1'), bowed(r'VlnEns_susVib_([A-G]#?)(\d)_v1')
for n, s in (('cello', cello), ('violin', violin)):
    print(n, [(m, round(pitch(trim(read(k))), 1)) for m, k in sorted(s.items())])
def held(m, sec, bank):
    near = min(bank, key=lambda x: abs(x - m)); d = speed(trim(read(bank[near])), 2 ** ((m - near) / 12))
    d = d[int(0.12 * SR):]; o = int(0.5 * SR); d = d[:-int(0.35 * SR)] if len(d) > 2 * SR else d
    n = int(sec * SR); out = d
    while len(out) < n:
        t = np.linspace(0, 1, o); out = np.concatenate([out[:-o], out[-o:] * np.sqrt(1 - t) + d[o:2 * o] * np.sqrt(t), d[2 * o:]])
    return out[:n] / rms(out[:n])
hum = held(31, 6.4, cello) + 0.7 * held(38, 6.4, cello)
loop('hum', band(wrap(hum, 6), None, 170), 0.3)

# ---- the band: the score of src/audio.ts played on a real piano, strings and drums ----
CHORDS = [[45, 57, 60, 64, 67], [41, 57, 60, 64, 69], [48, 55, 60, 64, 67], [43, 55, 59, 62, 69], [50, 57, 60, 65, 69], [45, 57, 60, 64, 71], [41, 57, 60, 65, 67], [43, 55, 60, 62, 67]]
ARP = [0, -1, 2, 1, -1, 3, -1, 2, 1, -1, 3, -1, 2, -1, 1, -1]
TUNE = [[0, 76], [6, 74], [10, 72], [16, 69], [28, 72], [32, 79], [38, 76], [44, 74], [48, 74], [58, 71], [64, 72], [70, 74], [76, 77], [80, 76], [92, 72], [96, 69], [102, 72], [108, 77], [112, 74]]
EIGHTH = 60 / 92 / 2; LEN = round(128 * EIGHTH * SR)
stems = [np.zeros((LEN, 2)) for _ in range(5)]
def put(stem, t, d, vol, pan):
    a = (pan + 1) * np.pi / 4; i = (round(t * SR) + np.arange(len(d))) % LEN
    np.add.at(stems[stem][:, 0], i, d * vol * np.cos(a)); np.add.at(stems[stem][:, 1], i, d * vol * np.sin(a))
cache = {}
def note(m, sec):
    if (m, sec) not in cache: cache[m, sec] = key(m, sec)
    return cache[m, sec]
drum = fade(trim(band(read('bdrum_mp_2'), 32, 400))[:int(0.7 * SR)], 0.4); drum *= 0.95 / np.max(np.abs(drum))
shake = fade(trim(band(read('tambourine-1'), 2500, 9000))[:int(0.11 * SR)], 0.08); shake /= np.max(np.abs(shake))
brush = fade(trim(band(read('footstep_snow_002'), 500, 5000))[:int(0.24 * SR)], 0.15); brush /= np.max(np.abs(brush))
bar = EIGHTH * 16
for b in range(128):
    ch, i, t = CHORDS[b // 16], b % 16, b * EIGHTH
    late, touch = t + (b % 2) * 0.022 + rng.uniform(0, 0.012), rng.uniform(0.85, 1.15)
    if i == 0:
        for k in range(1, 5): put(0, late + k * 0.028, note(ch[k], 4), 0.11, k * 0.12 - 0.3)
        n = int((bar + 1.6) * SR); env = np.interp(np.arange(n) / SR, [0, 1.4, bar - 0.2, bar + 1.6], [0, 1, 1, 0])
        for k, m in enumerate(ch[1:]): put(0, t, band(held(m, bar + 1.6, violin if m >= 60 else cello), None, 2400) * env, 0.02, [-0.5, -0.15, 0.2, 0.5][k])
    if i in (0, 7, 10): put(0, late, note(ch[0], 3), 0.17 if i else 0.26, 0)
    if i in (0, 8, 11): put(1, t, drum, 0.2 if i == 11 else 0.38, 0)
    put(1, late, shake, 0.06 if i % 2 else 0.03, 0.25)
    if ARP[i] >= 0: put(2, late, note(ch[1 + ARP[i]] + 12, 2.6), 0.12 * touch, -0.3)
    if i % 8 == 4: put(3, t, brush, 0.16, 0.08)
    for at, m in TUNE:
        if at == b:
            put(4, late, note(m, 3), 0.16 * touch, 0.3)
            n = int(1.9 * SR); put(4, late, band(held(m, 1.9, violin), None, 3000) * np.interp(np.arange(n) / SR, [0, 0.35, 0.9, 1.9], [0, 1, 0.8, 0]), 0.012, 0.15)
print('stem peak', [round(float(np.max(np.abs(s))), 3) for s in stems], 'rms', [round(float(rms(s)), 4) for s in stems])
n = int(PAD * SR)
for i, s in enumerate(stems):
    s = s * 1.6      # STEM_LEVEL in src/audio.ts sets the final loudness
    encode(f'm{i}', np.concatenate([s[-n:], s, s[:n]]), '96k')
print(sum(os.path.getsize(f) for f in glob.glob(OUT + '/*.mp3')) // 1024, 'KB', len(os.listdir(OUT)), 'files')
