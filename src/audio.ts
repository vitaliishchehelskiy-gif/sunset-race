import { CFG } from './config';
import { RATE, RECIPES, renderJob, type Recipe } from './foley';
import { PLAYGAMA } from './platform';
import { clamp } from './rng';
import { LOOP_FROM, LOOP_LENGTH, SAMPLES, loadSamples } from './samples';
import { BARSPIN, BIKEFLIP, CLAP, CRANKFLIP, RUN, SUPERMAN, TAILWHIP, XUP } from './tricks';

// Bass note, then four voices. Eight bars, so the loop takes about 40 seconds to come round.
const CHORDS = [[45, 57, 60, 64, 67], [41, 57, 60, 64, 69], [48, 55, 60, 64, 67], [43, 55, 59, 62, 69], [50, 57, 60, 65, 69], [45, 57, 60, 64, 71], [41, 57, 60, 65, 67], [43, 55, 60, 62, 67]];
const ARP = [0, -1, 2, 1, -1, 3, -1, 2, 1, -1, 3, -1, 2, -1, 1, -1];
const TUNE = [[0, 76], [6, 74], [10, 72], [16, 69], [28, 72], [32, 79], [38, 76], [44, 74], [48, 74], [58, 71], [64, 72], [70, 74], [76, 77], [80, 76], [92, 72], [96, 69], [102, 72], [108, 77], [112, 74]];
const STRINGS = [...new Set([...CHORDS.flatMap((c) => [c[0], ...c.slice(1).flatMap((m) => [m, m + 12])]), ...TUNE.map((n) => n[1])])];
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const SURFACES: Recipe[] = ['dirt', 'sand', 'snow', 'leaves', 'ash'];
const EIGHTH = 60 / 92 / 2;
/** Brings the recorded band to the loudness of the synthesised one. */
const STEM_LEVEL = 1.35;
type Material = Recipe | 'hum' | 'splash' | 'bird' | 'bird2' | 'bird3' | 'm0' | 'm1' | 'm2' | 'm3' | 'm4';

export interface Scene {
  speed: number; airborne: boolean; flow: number; lead: number;
  /** Biome weights: forest, canyon, snow, autumn, volcano, sakura, tropics. */
  weights: number[];
  /** 1 boards, 2 vault. */
  place: number;
  ramp: boolean; skid: number; down: boolean;
  /** Falling rain and nearby waterfall, 0..1. */
  rain: number; fall: number;
}

interface Loop { src: AudioBufferSourceNode[]; gain: GainNode; filter: BiquadFilterNode }

/** Foley, ambience and a quiet band; music layers open up with the flow level. */
export class Sound {
  private ctx: BaseAudioContext | null = null;
  private master!: GainNode; private sfx!: GainNode; private music!: GainNode;
  private muffle!: BiquadFilterNode; private dip!: GainNode;
  private echo!: GainNode; private cave!: GainNode;
  private buf = {} as Record<Material, AudioBuffer>;
  private strings = new Map<number, AudioBuffer>();
  private jobs = new Set<string>(PLAYGAMA ? SAMPLES : [...Object.keys(RECIPES), ...STRINGS.map((m) => 's' + m)]);
  private device: AudioContext | null = null;
  private worker: Worker | null = null; private busy = false;
  private loops = {} as Record<'windL' | 'windR' | 'planks' | 'hub' | 'scrape' | 'lava' | Recipe, Loop>;
  private hum!: GainNode;
  private layers: GainNode[] = [];
  private next = 0; private beat = 0;
  private paused = false; private over = false; private offline = false;
  private muted = false; private allowed = true;
  private gust = 0; private gustTo = 0; private nextGust = 0;
  private nextBird = 0; private nextStone = 0; private nextJolt = 0; private nextPass = 0; private nextBeat = 0;
  private wasAir = false; private last = 0; private speed = 0; private airTime = 0; private wood = false; private soft = 0;

  /** Render the material in a worker, or in small slices where workers are not allowed. Playgama gets recordings instead. */
  load(progress: (v: number) => void = () => {}): Promise<void> | void {
    if (PLAYGAMA) return loadSamples((key, b) => { this.keep(key, b); progress(1 - this.jobs.size / SAMPLES.length); });
    try {
      const w = this.worker = new Worker(new URL('./foley.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<{ key: string; data: Float32Array }>) => {
        this.store(e.data.key, e.data.data);
        this.busy = false;
        this.pump();
      };
      w.onerror = () => { w.terminate(); this.worker = null; this.busy = false; this.pump(); };
    } catch { this.worker = null; }
    this.pump();
  }

  /** One job at a time, so a pause stops this work too. */
  private pump() {
    if (this.paused || this.busy) return;
    const [key] = this.jobs;
    if (!key) { this.worker?.terminate(); this.worker = null; return; }
    this.busy = true;
    if (this.worker) this.worker.postMessage(key);
    else setTimeout(() => { this.busy = false; if (!this.paused) this.prepare(); this.pump(); }, 60);
  }

  /** Compute one more buffer here; true when everything is ready. */
  prepare() {
    if (PLAYGAMA) return true;
    for (const k of this.jobs) { this.store(k, renderJob(k)); break; }
    return this.jobs.size === 0;
  }

  private store(key: string, d: Float32Array) {
    if (!this.jobs.has(key)) return;
    const b = new AudioBuffer({ length: d.length, sampleRate: RATE });
    b.getChannelData(0).set(d);
    this.keep(key, b);
  }
  private keep(key: string, b: AudioBuffer) {
    this.jobs.delete(key);
    if (/^s\d/.test(key)) this.strings.set(Number(key.slice(1)), b); else this.buf[key as Material] = b;
    if (!this.jobs.size && this.device && !this.ctx) this.build(this.device);
  }

  /** Must be called from a user gesture; the mix starts as soon as the material is there. */
  unlock() {
    const c = (this.device ??= new AudioContext({ latencyHint: 'balanced' }));
    if (!this.ctx && !this.jobs.size) this.build(c);
    this.power();
  }

  /** An offline context lets the mix be measured without speakers. */
  build(c: BaseAudioContext, offline = false) {
    while (!this.prepare()) { /* finish what is left */ }
    this.ctx = c;
    this.offline = offline;
    this.master = c.createGain();
    this.master.gain.value = this.volume;
    const comp = c.createDynamicsCompressor();
    // Only catches the hardest hits: anything lower would pump the wind up and down.
    comp.threshold.value = -7; comp.knee.value = 6; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.25;
    const soft = c.createBiquadFilter();
    soft.type = 'highshelf'; soft.frequency.value = 4500; soft.gain.value = -1.5;
    this.master.connect(soft).connect(comp).connect(c.destination);
    this.sfx = c.createGain();
    this.music = c.createGain();
    this.music.gain.value = 0.29;
    this.sfx.connect(this.master);
    // The band steps back and loses its highs when something big happens.
    this.muffle = c.createBiquadFilter();
    this.muffle.frequency.value = 12000;
    this.dip = c.createGain();
    this.music.connect(this.muffle).connect(this.dip).connect(this.master);
    this.echo = this.reverb('echoL', 'echoR', 0.2);
    this.cave = this.reverb('caveL', 'caveR', 0);
    const send = c.createGain();
    send.gain.value = 0.8;
    this.dip.connect(send).connect(this.echo);

    // A wide loop plays the same material twice from different places, so each ear hears its own stones.
    const loop = (key: Material, type: BiquadFilterType, f: number, q = 0.7, pan = 0, wide = 0): Loop => {
      const filter = c.createBiquadFilter(), gain = c.createGain(), buffer = this.buf[key];
      filter.type = type; filter.frequency.value = f; filter.Q.value = q;
      gain.gain.value = 0;
      const long = PLAYGAMA ? LOOP_LENGTH : buffer.duration, from = Math.random() * long;
      const src = (wide ? [-wide, wide] : [pan]).map((x, i) => {
        const b = c.createBufferSource(), p = c.createStereoPanner();
        b.buffer = buffer; b.loop = true;
        p.pan.value = x;
        b.connect(p).connect(filter);
        if (PLAYGAMA) { b.loopStart = LOOP_FROM; b.loopEnd = LOOP_FROM + long; }
        b.start(0, (PLAYGAMA ? LOOP_FROM : 0) + (from + i * long * 0.43) % long);
        return b;
      });
      filter.connect(gain).connect(this.sfx);
      return { src, gain, filter };
    };
    const L = this.loops;
    L.windL = loop('wind', 'lowpass', 600, 0.4, -0.75);
    L.windR = loop('windB', 'lowpass', 600, 0.4, 0.75);
    for (const k of SURFACES) L[k] = loop(k, 'lowpass', 3000, 0.4, 0, 0.6);
    L.planks = loop('planks', 'lowpass', 6000, 0.7, 0, 0.4);
    L.hub = loop('ratchet', 'highpass', 500);
    L.scrape = loop('scrape', 'lowpass', 5000, 0.7, 0, 0.6);
    L.rain = loop('rain', 'lowpass', 9000, 0.4, 0, 0.8);
    L.lava = loop('wind', 'lowpass', 90, 1.2);

    for (let i = 0; i < 5; i++) {
      const g = c.createGain();
      g.gain.value = i ? 0 : 1;
      g.connect(this.music);
      this.layers.push(g);
    }
    this.hum = c.createGain();
    this.hum.gain.value = 0;
    this.hum.connect(this.master);
    if (PLAYGAMA) this.stems();
    else for (const f of [49, 49.4, 73.5]) {
      const o = c.createOscillator(), lp = c.createBiquadFilter();
      o.type = 'triangle'; o.frequency.value = f;
      lp.frequency.value = 150;
      o.connect(lp).connect(this.hum);
      o.start();
    }
    this.next = c.currentTime + 0.1;
  }

  /** The recorded band: five endless takes, started together. The hum of the shadow is bowed strings. */
  private stems() {
    const c = this.ctx!, at = c.currentTime + 0.1;
    const run = (key: Material, len: number, vol: number, out: AudioNode) => {
      const b = c.createBufferSource(), g = c.createGain();
      b.buffer = this.buf[key]; b.loop = true;
      b.loopStart = LOOP_FROM; b.loopEnd = LOOP_FROM + len;
      g.gain.value = vol;
      b.connect(g).connect(out);
      b.start(at, LOOP_FROM);
    };
    this.layers.forEach((g, i) => run(`m${i}` as Material, EIGHTH * 128, STEM_LEVEL, g));
    run('hum', LOOP_LENGTH, 2.5, this.hum);
  }

  private reverb(l: Recipe, r: Recipe, wet: number) {
    const c = this.ctx!, k = this.buf[l].sampleRate / c.sampleRate, b = c.createBuffer(2, Math.floor(this.buf[l].length / k), c.sampleRate), conv = c.createConvolver(), input = c.createGain(), out = c.createGain();
    // A convolver only accepts the device's own sample rate.
    [l, r].forEach((n, ch) => {
      const from = this.buf[n].getChannelData(0), to = b.getChannelData(ch);
      for (let i = 0; i < to.length; i++) {
        const x = i * k, a = Math.floor(x);
        to[i] = from[a] + ((from[a + 1] ?? 0) - from[a]) * (x - a);
      }
    });
    conv.buffer = b;
    out.gain.value = wet;
    input.connect(conv).connect(out).connect(this.master);
    return Object.assign(input, { wet: out });
  }
  private wet(g: GainNode, v: number, t: number) { (g as GainNode & { wet: GainNode }).wet.gain.setTargetAtTime(v, t, 0.15); }

  private get volume() { return this.allowed && !this.muted ? 0.8 : 0; }
  /** The device runs only when neither a pause nor YouTube's mute forbids it. */
  private power() {
    const c = this.device;
    if (!c) return;
    if (this.paused || !this.allowed) void c.suspend();
    else if (c.state !== 'running') void c.resume();
  }
  private applyVolume() {
    if (this.ctx) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
  }
  setAllowed(v: boolean) { this.allowed = v; this.applyVolume(); this.power(); }
  get on() { return !this.muted; }
  toggleMute() { this.muted = !this.muted; this.applyVolume(); }
  pause(v: boolean) {
    this.paused = v;
    this.power();
    this.pump();
  }
  setOver(v: boolean) { this.over = v; }

  /** Time to schedule at, or -1 while silent. */
  private get now() { return this.ctx && (this.offline || this.ctx.state === 'running') ? this.ctx.currentTime : -1; }

  update(s: Scene) {
    const t = this.now;
    if (t < 0) return;
    const L = this.loops, v = clamp(s.speed / CFG.speed.max, 0, 1), air = s.airborne, w = s.weights;
    const set = (l: Loop, g: number, tau = 0.08) => l.gain.gain.setTargetAtTime(g, t, tau);
    const rate = (l: Loop, r: number) => l.src.forEach((b, i) => b.playbackRate.setTargetAtTime(r * (1 + i * 0.03), t, 0.08));

    // Wind comes in gusts and roars when the ground is gone.
    if (t > this.nextGust) { this.gustTo = Math.random(); this.nextGust = t + 0.35 + Math.random() * 1.1; }
    this.gust += (this.gustTo - this.gust) * 0.03;
    const cave = s.place === 2, blow = Math.pow(v, 1.7) * (air ? 0.46 : 0.3) * (0.8 + this.gust * 0.4) * (cave ? 0.6 : 1);
    set(L.windL, blow * (0.9 + this.gust * 0.2), 0.25);
    set(L.windR, blow * (1.1 - this.gust * 0.2), 0.25);
    for (const l of [L.windL, L.windR]) l.filter.frequency.setTargetAtTime(400 + v * 1800 + (air ? 700 : 0) + this.gust * 200, t, 0.3);

    // Tyres on whatever is under them, brighter while carving.
    const touch = air || s.down ? 0 : 1, carve = clamp(s.skid / 9, 0, 1), wood = s.place === 1 || s.ramp ? 1 : 0;
    SURFACES.forEach((k, i) => {
      set(L[k], touch * (1 - wood) * (w[i] + (i === 0 || i === 3 ? w[5] * 0.5 : i === 1 ? w[6] : 0)) * (0.14 + v * 0.38 + carve * 0.22), 0.05);
      L[k].filter.frequency.setTargetAtTime(2600 + v * 9500 + carve * 3000, t, 0.1);
      rate(L[k], 0.75 + v * 0.4);
    });
    this.speed = v;
    this.wood = wood > 0;
    this.soft = w[2] + w[3] * 0.5;
    // Kept through the touchdown, so the landing knows how high the jump was.
    if (air) this.airTime = this.wasAir ? this.airTime + Math.max(0, t - this.last) : 0;
    this.wasAir = air;
    this.last = t;
    if (touch && !this.over) this.road(t, s.speed, carve);
    set(L.planks, touch * wood * (0.15 + v * 0.5), 0.03);
    rate(L.planks, 0.6 + v * 0.7);
    // The freehub only ticks in the air, where the tyres fall silent.
    set(L.hub, air && !s.down ? 0.05 : 0, 0.12);
    rate(L.hub, 0.7 + v * 0.4);
    // Hard carving drags the tyre sideways.
    if (!s.down) set(L.scrape, touch * (1 - wood) * Math.max(0, carve - 0.3) * v * 0.4, 0.07);

    // The place around.
    set(L.lava, w[4] * 0.3, 0.5);
    // A waterfall is the same water, only closer, darker and louder.
    set(L.rain, s.rain * (cave ? 0.12 : 0.34) + s.fall * 0.9, 0.12);
    L.rain.filter.frequency.setTargetAtTime(9000 - s.fall * 4500 - (cave ? 4500 : 0), t, 0.1);
    this.wet(this.echo, cave ? 0.05 : 0.14 + w[1] * 0.12 - w[2] * 0.05, t);
    this.wet(this.cave, cave ? 0.5 : 0, t);
    if (t > this.nextBird) {
      this.nextBird = t + 4 + Math.random() * 7;
      if (Math.random() < w[0] + w[3] * 0.6 + w[5] + w[6] - s.rain && !cave && !this.over) this.bird(t);
    }

    const fear = clamp(1 - s.lead / CFG.sunset.danger, 0, 1);
    this.hum.gain.setTargetAtTime(this.over ? 0 : fear * 0.035, t, 0.4);
    // The shadow is close: a heartbeat, faster and faster.
    if (fear > 0.05 && !this.over && t > this.nextBeat) {
      this.nextBeat = t + 1.05 - fear * 0.5;
      this.play('kick', 0.07 + fear * 0.13, 0.72, 0, this.master, t);
      this.play('kick', 0.05 + fear * 0.09, 0.64, 0, this.master, t + 0.17);
    }
    for (let i = 1; i < 5; i++) this.layers[i].gain.setTargetAtTime(!this.over && s.flow > i - 0.5 ? 1 : 0, t, 0.8);
    this.layers[0].gain.setTargetAtTime(this.over ? 0.6 : 1, t, 0.3);
    if (this.next < t) this.next = t + 0.05;
    while (this.next < t + 0.18) {
      if (!PLAYGAMA) this.schedule(this.next, this.beat++);
      this.next += EIGHTH;
    }
  }

  /** What the wheels run over: single stones, ruts, things standing by the road. Counted in metres, not seconds. */
  private road(t: number, speed: number, carve: number) {
    const v = this.speed, gap = (m0: number, m1: number) => (m0 + Math.random() * (m1 - m0)) / Math.max(3, speed), pick = (k: 'stone' | 'jolt') => [k, `${k}2`, `${k}3`][Math.floor(Math.random() * 3)] as Recipe;
    if (t > this.nextStone) {
      this.nextStone = t + gap(1, 6 - carve * 3.5);
      const big = Math.pow(Math.random(), 4);
      if (!this.wood) this.play(pick('stone'), (0.05 + big * 0.24) * (0.35 + v) * (1 - this.soft * 0.75), 1.5 - big * 0.8 + Math.random() * 0.3, Math.random() * 1.4 - 0.7);
    }
    if (t > this.nextJolt) {
      this.nextJolt = t + gap(5, 22);
      // The rear wheel meets the same rut one wheelbase later.
      const a = (0.06 + Math.pow(Math.random(), 2) * 0.17) * (0.3 + v), k = pick('jolt'), r = 0.85 + Math.random() * 0.4, rear = t + 1.15 / Math.max(3, speed);
      this.play(k, a, r, -0.1);
      this.play(k, a * 0.8, r * 0.92, 0.1, this.sfx, rear);
      if (a > 0.14) this.play('rattle', a * 0.4, 0.9 + Math.random() * 0.4, 0.15, this.sfx, rear + 0.01);
    }
    if (t > this.nextPass) {
      this.nextPass = t + gap(14, 45);
      if (v > 0.45) this.pass(t, Math.random() < 0.5 ? -1 : 1, 0.16 * v * v);
    }
  }

  /** Air pushed by something the rider flies past: rises, drops in pitch and stays behind. */
  private pass(t: number, side: number, vol: number) {
    const len = 0.5 - this.speed * 0.2;
    this.hiss(t, 900, len, vol, this.sfx, side * 0.2, 300, len * 0.35, side);
    this.hiss(t, 2600, len * 0.7, vol * 0.4, this.sfx, side * 0.35, 900, len * 0.3, side);
  }

  /** Push the band back for a moment; `hz` closes its highs like ears after a blow. */
  private hush(t: number, depth: number, hz: number, hold: number, back: number) {
    this.dip.gain.setTargetAtTime(depth, t, 0.012);
    this.dip.gain.setTargetAtTime(1, t + hold, back);
    this.muffle.frequency.setTargetAtTime(hz, t, 0.015);
    this.muffle.frequency.setTargetAtTime(12000, t + hold, back * 1.4);
  }

  // ---- music: pad, electric piano, soft drums -------------------------------

  private schedule(t: number, b: number) {
    const ch = CHORDS[Math.floor(b / 16) % 8], i = b % 16, L = this.layers, late = t + (b % 2) * 0.022 + Math.random() * 0.012, touch = 0.85 + Math.random() * 0.3;
    if (i === 0) {
      this.pad(ch, t);
      for (let k = 1; k < 5; k++) this.pluck(ch[k], late + k * 0.028, 0.1, L[0], k * 0.12 - 0.3);
    }
    if (i === 0 || i === 7 || i === 10) this.pluck(ch[0], late, i ? 0.17 : 0.26, L[0], 0);
    // Layer 1: kick and shaker, 2: broken chords, 3: brush, 4: the tune.
    if (i === 0 || i === 8 || i === 11) this.play('kick', i === 11 ? 0.2 : 0.38, 1, 0, L[1], t);
    this.hiss(late, 3600, 0.07, i % 2 ? 0.03 : 0.014, L[1], 0.25, 3600, 0.02);
    if (ARP[i] >= 0) this.pluck(ch[1 + ARP[i]] + 12, late, 0.11 * touch, L[2], -0.3);
    if (i % 8 === 4) this.hiss(t, 1300, 0.17, 0.12, L[3], 0.08, 1000, 0.006);
    for (const [at, m] of TUNE) if (at === b % 128) this.pluck(m, late, 0.15 * touch, L[4], 0.3);
  }

  /** Warm held chord; every bar melts into the next. */
  private pad(ch: number[], t: number) {
    if (PLAYGAMA) return;
    const c = this.ctx!, lp = c.createBiquadFilter(), g = c.createGain(), bar = EIGHTH * 16;
    lp.frequency.setValueAtTime(380, t);
    lp.frequency.linearRampToValueAtTime(720, t + bar * 0.6);
    lp.frequency.linearRampToValueAtTime(420, t + bar + 1.6);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05, t + 1.4);
    g.gain.setValueAtTime(0.05, t + bar - 0.2);
    g.gain.linearRampToValueAtTime(0, t + bar + 1.6);
    lp.connect(g).connect(this.layers[0]);
    ch.slice(1).forEach((m, k) => {
      for (const d of [-5, 5]) {
        const o = c.createOscillator();
        o.type = k % 2 ? 'triangle' : 'sawtooth';
        o.frequency.value = hz(m); o.detune.value = d + k;
        o.connect(lp);
        o.start(t); o.stop(t + bar + 1.7);
      }
    });
  }

  private pluck(m: number, t: number, vol: number, out: AudioNode, pan: number, rate = 1) {
    const b = this.strings.get(m);
    if (b) this.voice(b, t, vol, rate * (1 + (Math.random() - 0.5) * 0.002), pan, out);
  }

  // ---- one-shots ------------------------------------------------------------

  private voice(b: AudioBuffer, t: number, vol: number, rate: number, pan: number, out: AudioNode, wet = false) {
    const c = this.ctx!, s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner();
    s.buffer = b;
    s.playbackRate.value = rate;
    g.gain.value = vol;
    p.pan.value = pan;
    s.connect(g).connect(p).connect(out);
    if (wet) { p.connect(this.echo); p.connect(this.cave); }
    s.start(t);
  }
  /** Foley sample with an echo from the surroundings. */
  private play(k: Material, vol: number, rate = 1, pan = 0, out: AudioNode = this.sfx, at = this.now) {
    // Heavy hits come in three takes, so no two in a row are the same.
    if (k === 'land' || k === 'body') k = ([k, `${k}2`, `${k}3`] as Recipe[])[Math.floor(Math.random() * 3)];
    this.voice(this.buf[k], at, vol, rate, pan, out, out === this.sfx);
  }

  /** Filtered air: brushes, whooshes, sprays. */
  private hiss(t: number, freq: number, len: number, vol: number, out: AudioNode, pan = 0, to = freq, attack = 0.002, panTo = pan) {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner();
    s.buffer = this.buf.air;
    f.type = 'bandpass'; f.Q.value = 0.8;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    p.pan.setValueAtTime(pan, t);
    p.pan.linearRampToValueAtTime(panTo, t + len);
    s.connect(f).connect(g).connect(p).connect(out);
    s.start(t, Math.random() * 1.5); s.stop(t + len + 0.02);
  }

  private tone(t: number, f0: number, f1: number, len: number, vol: number, pan = 0) {
    if (PLAYGAMA) return;
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner();
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + len * 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    p.pan.value = pan;
    o.connect(g).connect(p);
    p.connect(this.sfx); p.connect(this.echo);
    o.start(t); o.stop(t + len + 0.02);
  }

  /** Far away, more echo than bird. */
  private bird(t: number) {
    if (PLAYGAMA) {
      this.play((['bird', 'bird2', 'bird3'] as const)[Math.floor(Math.random() * 3)], 0.02 + Math.random() * 0.03, 0.9 + Math.random() * 0.2, Math.random() * 1.6 - 0.8);
      return;
    }
    const pan = Math.random() * 1.6 - 0.8, f = 2300 + Math.random() * 1300, n = 2 + Math.floor(Math.random() * 3), vol = 0.004 + Math.random() * 0.006, up = Math.random() < 0.5 ? 1.16 : 0.86;
    let at = t;
    for (let i = 0; i < n; i++) {
      const len = 0.08 + Math.random() * 0.09;
      this.tone(at, f * (1 + (i % 2) * 0.09), f * up, len, vol, pan);
      at += len + 0.04 + Math.random() * 0.07;
    }
  }

  /** Something solid passes close to the ear and is gone behind. */
  whoosh(side: number) {
    const t = this.now;
    if (t < 0) return;
    this.pass(t, side, 0.75);
  }
  jump() {
    if (this.now < 0) return;
    // Lip of the ramp, fork springing out, jacket filling with air.
    this.play(this.wood ? 'knock' : 'jolt', 0.6, 0.9);
    this.play('rattle', 0.12, 0.9);
    // Fork springs out, the band holds its breath until the wheels are down.
    this.hiss(this.now, 1100, 0.16, 0.12, this.sfx, 0, 2200, 0.05);
    this.hush(this.now, 0.6, 2200, 0.35, 0.5);
    this.play('cloth', 0.3, 1);
  }
  trick(id: number) {
    const t = this.now;
    if (t < 0) return;
    this.play('cloth', 0.45, id === SUPERMAN ? 0.75 : 1 + Math.random() * 0.25);
    this.hiss(t, 260, 0.6, 0.4, this.sfx, -0.3, 520, 0.25, 0.3);
    if (id === BARSPIN || id === XUP) this.play('knock', 0.3, 1.5, 0, this.sfx, t + 0.5);
    // The bike whirls round, then hits the palms and the soles.
    if (id === TAILWHIP || id === BIKEFLIP) {
      this.hiss(t + 0.1, 380, 0.5, 0.45, this.sfx, 0.3, 900, 0.22, -0.3);
      this.play('knock', 0.4, 1.1, -0.1, this.sfx, t + 0.62);
      this.play('knock', 0.32, 1.35, 0.1, this.sfx, t + 0.68);
    }
    if (id === CRANKFLIP) for (let i = 0; i < 9; i++) this.play('knock', 0.1, 2.4 + i * 0.05, 0.1, this.sfx, t + 0.12 + i * 0.045);
    if (id === RUN) for (let i = 0; i < 6; i++) this.play('cloth', 0.22, 1.3 + (i % 2) * 0.2, i % 2 ? 0.2 : -0.2, this.sfx, t + 0.06 + i * 0.11);
    if (id === CLAP) for (const d of [0.155, 0.295, 0.435]) this.hiss(t + d, 850, 0.07, 0.7, this.sfx, 0, 600);
  }
  private chain = 0; private lastOrb = -9;
  orb() {
    const t = this.now;
    if (t < 0) return;
    this.chain = t - this.lastOrb < 0.9 ? Math.min(this.chain + 1, 9) : 0;
    this.lastOrb = t;
    this.voice(this.strings.get(72)!, t, 0.13, Math.pow(2, [0, 2, 4, 7, 9, 12, 14, 16, 19, 21][this.chain] / 12), 0, this.sfx, true);
  }
  gate() {
    const t = this.now;
    if (t < 0) return;
    this.hiss(t, 240, 1.6, 0.2, this.sfx, -0.4, 600, 0.7, 0.4);
    CHORDS[0].slice(1).forEach((m, i) => this.pluck(m + 12, t + i * 0.11, 0.16, this.music, i * 0.3 - 0.3));
  }
  land(clean: boolean) {
    const t = this.now;
    if (t < 0) return;
    const h = clamp(this.airTime / 1.5, 0.25, 1), p = (clean ? 0.72 : 0.9) * (0.55 + h * 0.6), rear = t + 0.045 + Math.random() * 0.03;
    this.play('land', p, 1.1 - h * 0.2 + Math.random() * 0.08, -0.08);
    this.play('jolt', p * 0.6, 0.85, 0.1, this.sfx, rear);
    this.play('kick', p * 0.45, 0.9);
    if (this.wood) this.play('knock', p, 0.8);
    this.play('rattle', (clean ? 0.12 : 0.28) * (0.5 + h), 0.8 + Math.random() * 0.2, 0.12, this.sfx, rear);
    // Fork oil on the way down, then whatever the wheels threw up.
    this.hiss(t + 0.01, 1900, 0.17, 0.13 * h, this.sfx, 0, 800, 0.03);
    if (!this.wood) {
      this.play('debris', (clean ? 0.16 : 0.34) * (0.4 + h) * (1 - this.soft * 0.7), 1, -0.4);
      this.play('debris', (clean ? 0.12 : 0.28) * (0.4 + h) * (1 - this.soft * 0.7), 0.85, 0.45, this.sfx, t + 0.03);
      if (this.soft > 0.2) this.hiss(t, 1500, 0.45, 0.3 * h * this.soft, this.sfx, 0, 700, 0.03);
    }
    this.hush(t, clean ? 0.55 : 0.4, 3000, 0.09, 0.2);
  }
  /** First contact; the body hits follow through thud(). */
  crash(scrape: number) {
    const t = this.now;
    if (t < 0) return;
    const side = Math.random() * 0.6 - 0.3;
    this.play('body', 0.85, 1.1);
    this.play(Math.random() < 0.5 ? 'clang' : 'clang2', 0.45, 0.85 + Math.random() * 0.25, side);
    this.play('clang2', 0.22, 0.95, -side, this.sfx, t + 0.35 + Math.random() * 0.25);
    this.play('kick', 0.5, 0.75);
    this.play('debris', 0.4, 0.9, -0.5);
    this.play('debris', 0.32, 0.75, 0.5, this.sfx, t + 0.05);
    this.hush(t, 0.3, 380, 0.9, 0.7);
    const g = this.loops.scrape.gain.gain;
    g.setTargetAtTime(0.55 * scrape, t + 0.2, 0.05);
    this.loops.scrape.filter.frequency.setTargetAtTime(3000 + scrape * 4000, t, 0.05);
  }
  thud(power: number) {
    if (this.now < 0) return;
    this.play('body', 0.3 + power * 0.5, 1.1 - power * 0.2, Math.random() * 0.4 - 0.2);
    this.play('kick', 0.35 * power, 0.7);
    this.play('cloth', 0.3 * power, 1.5);
    this.play('debris', 0.28 * power, 1);
  }
  thunder(delay: number) {
    const t = this.now;
    if (t < 0) return;
    const near = clamp(1.4 - delay, 0.3, 1);
    this.play('thunder', 0.35 + near * 0.45, 0.8 + Math.random() * 0.35, Math.random() * 0.8 - 0.4, this.sfx, t + delay);
  }
  /** A button under the finger. */
  click() { if (this.now >= 0) this.play('knock', 0.1, 2); }
  /** Coins and quests. */
  prize() {
    const t = this.now;
    if (t < 0) return;
    [72, 76, 79].forEach((m, i) => { const b = this.strings.get(m); if (b) this.voice(b, t + i * 0.09, 0.17, 1, i * 0.2 - 0.2, this.sfx, true); });
  }
  /** A boulder slams into the road ahead. */
  boulder(near: number, pan: number) {
    if (this.now < 0) return;
    this.play('land', 0.75 * near, 0.62, pan);
    this.play('kick', 0.5 * near, 0.6, pan);
    this.play('debris', 0.5 * near, 0.7, pan);
  }
  splash() {
    const t = this.now;
    if (t < 0) return;
    if (PLAYGAMA) this.play('splash', 0.7);
    this.hiss(t, 1400, 0.8, 0.8, this.sfx, 0, 500, 0.02);
    this.hiss(t, 3800, 0.5, 0.4, this.sfx, 0.3, 1500, 0.02, -0.3);
  }
  end() {
    const t = this.now;
    if (t < 0) return;
    this.hiss(t, 500, 2.4, 0.3, this.sfx, 0, 110, 0.5);
    [57, 53, 45].forEach((m, i) => this.pluck(m, t + i * 0.22, 0.3, this.music, 0));
  }
}
