import * as THREE from 'three';
import { Sound } from './audio';
import { RiderCamera } from './camera';
import { Cockpit } from './cockpit';
import { CFG } from './config';
import { Fx } from './fx';
import { Input } from './input';
import { platform } from './platform';
import { Progress, today } from './progress';
import { Post } from './post';
import { Player } from './player';
import { U, setLite } from './shading';
import { Sky } from './sky';
import { Sunset } from './sunset';
import { TUNNEL, Track, WATERFALL } from './track';
import { BACK, FALLS, ROLL } from './tricks';
import { Ui } from './ui';
import { Weather } from './weather';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const renderer = (() => {
  try { return new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); } catch (e) {
    document.body.classList.add('nogl');
    // Take the spinner of YouTube away, or the message stays hidden behind it.
    platform.firstFrame();
    throw e;
  }
})();
renderer.info.autoReset = false;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
const scene = new THREE.Scene();
const sunLight = new THREE.DirectionalLight('#ffb987', 5.6);
const hemi = new THREE.HemisphereLight('#b4b2c4', '#7a6250', 1.7);
const R = CFG.render.shadowRange;
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(CFG.render.shadowMap, CFG.render.shadowMap);
Object.assign(sunLight.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 260 });
sunLight.shadow.bias = -0.0006;
sunLight.shadow.normalBias = 0.06;
const post = new Post(renderer);
scene.add(sunLight, sunLight.target, hemi);

const ui = new Ui(), sound = new Sound(), input = new Input(canvas);
const sunset0 = new THREE.Vector3(Math.sin(0.3), 0, -Math.cos(0.3));
const track = new Track(sunset0), sunset = new Sunset(track), sky = new Sky(), cockpit = new Cockpit();
const rider = new RiderCamera(track, cockpit), fx = new Fx(track, rider.calm);
scene.add(track.group, sky.group, rider.cam, fx.group);
const weather = new Weather(), progress = new Progress();
// The headlamp hangs on the bar and turns with the rider.
const lamp = new THREE.SpotLight('#ffeccc', 0, 95, 0.5, 0.75, 1.15);
lamp.position.set(0, -0.35, -0.95);
lamp.target.position.set(0, -2.5, -20);
cockpit.root.add(lamp, lamp.target);
const DAY = new THREE.Color('#ffb987'), MOON = new THREE.Color('#7f9cf0'), HEMI = new THREE.Color('#b4b2c4'), BOLT = new THREE.Color('#cfdcff');

// Biome moods.
const HORIZON = ['#f0b48c', '#f2a57e', '#f0bfae', '#f2bd8a', '#d9714c', '#f4b0b4', '#ffc08c'].map((c) => new THREE.Color(c));
const ZENITH = ['#3b4c8a', '#46498c', '#4a68ac', '#44549a', '#33284c', '#5b4a94', '#2c6a9c'].map((c) => new THREE.Color(c));
const HAZE = [400, 420, 300, 370, 290, 390, 440];
const FWD = new THREE.Vector3(), AIM = new THREE.Vector3(), LX = new THREE.Vector3(), LY = new THREE.Vector3(), LD = new THREE.Vector3();

/** The rider's own pause and the slow start after it. */
let held = false, pace = 1;
/** 0: nothing drawn yet, 1: loading screen, 2: loading screen taken away, 3: playable. */
let stage = 0, booted = false;

// Nothing reacts while the platform holds the game or the loading screen is up. Releases pass: they only let go.
for (const type of ['pointerdown', 'pointermove', 'mousedown', 'touchstart', 'click', 'keydown', 'wheel'])
  addEventListener(type, (e) => { if (halted || stage < 2) e.stopImmediatePropagation(); }, { capture: true, passive: true });

let zone = -1;
let daily = false, garage = false, menu = false, crashedAt = 0, splash = 0;
let lesson = 0, jumps = 0, overTime = 0, shown = false, paused = false, halted = false, seed = 0;

const player = new Player(track, input, {
  jump(mega) { jumps++; if (mega) progress.add('mega'); sound.jump(); if (mega) ui.mega(); },
  orb() { sunset.push(CFG.orb.push); sound.orb(); fx.spark(); progress.add('orbs'); },
  trick(id) {
    sound.trick(id);
    // Hold, tap, swipe: each lesson ends once it has been tried.
    if (lesson === (id > ROLL ? 1 : Math.abs(input.dir) ? 2 : 0)) lesson++;
  },
  land(clean, tricks, points) {
    rider.kick(clean ? 2.6 : 3.6);
    fx.burst(player, 22, 3.5);
    sound.land(clean);
    if (tricks.length) {
      let n = 0;
      for (const d of tricks) { n += d.n; if (d.id === BACK) progress.add('back', d.n); }
      progress.add('tricks', n);
      if (n > 1) progress.add('combo');
      ui.tricks(tricks, points);
    }
    if (clean) { fx.flash(tricks.length ? 0.7 : 0.4); if (!tricks.length) ui.clean(); }
  },
  nearMiss(side, points) { sound.whoosh(side); ui.near(points); progress.add('near'); },
  crash(fall) {
    crashedAt = player.s;
    rider.fall(fall);
    fx.hurt();
    fx.burst(player, 26, 4);
    sound.crash(FALLS[rider.falling].scrape);
    ui.crash();
  },
  flow(level) { progress.peak('flow', level); },
});

rider.onImpact = (power) => {
  fx.burst(player, 14 + power * 22, 2.5 + power * 2.5);
  if (power > 0.6 && track.weights[2] < 0.5) fx.dirt(power);
  sound.thud(power);
};

track.onFall = (s, l) => {
  const d = Math.max(0, s - player.s), near = 1 / (1 + d * 0.035);
  fx.burst({ s: s - 1, lateral: l, speed: 0 }, 20, 3);
  sound.boulder(near, Math.max(-0.7, Math.min(0.7, l * 0.2)));
  rider.kick(1.3 * near);
};
weather.onBolt = (delay) => { if (!sunset.over) sound.thunder(delay); };
progress.onDone = (_, reward) => { ui.questDone(progress, reward); sound.prize(); };

function dress() { cockpit.dress(progress.use); }

function openGarage() {
  restart();
  garage = true;
  cockpit.show = 'bike';
  player.speed = 0;
  sound.setOver(true);
  ui.garage(progress, (slot) => { cockpit.show = slot; }, (slot, i) => {
    const ok = progress.pick(slot, i);
    if (ok) dress();
    return ok;
  });
}
/** The menu lies over a bike waiting at the start line. */
function openMenu() {
  daily = false;
  restart();
  menu = true;
  player.speed = 0;
  sound.setOver(true);
  showMenu();
}
function showMenu() { ui.menu(progress, sound.on); }
function ride() {
  (document.activeElement as HTMLElement | null)?.blur();
  leave(() => { restart(); platform.started(); });
}
/** Leaving the result is the only break an advertisement may take. */
function leave(next: () => void) { if (shown && !garage && !menu) platform.interlude(next); else next(); }

/** The rider's own pause; the platform can pause the game on top of it. */
function hold(v: boolean) {
  if (v && (menu || garage || sunset.over)) return;
  held = v;
  platform.held(v);
  ui.pause(v);
  syncPause();
  // Time starts slowly, so nobody crashes right after a pause.
  if (!v) pace = 0.1;
}

function restart() {
  if (held) hold(false);
  pace = 1;
  garage = menu = false;
  cockpit.show = null;
  progress.renew();
  crashedAt = splash = 0;
  const fixed = new URLSearchParams(location.search).get('seed');
  seed = fixed ? Number(fixed) >>> 0 : daily ? Math.imul(today(), 2654435761) >>> 0 : (Math.random() * 2 ** 32) >>> 0;
  track.reset(seed);
  weather.reset(seed);
  player.reset();
  sunset.reset();
  rider.reset();
  fx.reset();
  ui.hideResult();
  sound.setOver(false);
  overTime = jumps = 0;
  shown = false;
  // The first block announces itself only on a daily track.
  zone = daily ? -1 : 0;
  ui.quests(progress, 6);
}

function finish() {
  player.frozen = true;
  sound.setOver(true);
  sound.end();
}

function showResult() {
  shown = true;
  const score = player.score, record = progress.finish(score, player.s, daily);
  // YouTube must show the same record as the save, also after a score that got lost on the way.
  void platform.sendScore(progress.best);
  platform.completed();
  ui.showResult(score, progress, Math.floor(player.s), player.stunts, record, daily, rider.calm);
}

input.onGesture = () => sound.unlock();
document.body.classList.toggle('no-mute', !platform.ownMute);
input.onMute = () => {
  if (!platform.ownMute) return;
  sound.toggleMute();
  ui.sound(sound.on);
};
// Buttons do not reach the canvas, so they wake the sound themselves.
addEventListener('click', (e) => { sound.unlock(); if (e.target instanceof Element && e.target.closest('button')) sound.click(); });
input.onPause = () => hold(!held);
// Esc closes whatever lies over the ride.
input.onEscape = () => { if (!platform.ownEscape) return; if (held) hold(false); else if (garage || shown && overTime > 0.9) openMenu(); };
input.onStick = (on, x, y, lean) => ui.stick(on, x, y, lean);
input.onTap = (key) => { if (held) { if (key) hold(false); } else if (menu ? key : shown && !garage && overTime > 0.9) ride(); };
document.getElementById('b-garage')!.onclick = openGarage;
document.getElementById('b-daily')!.onclick = () => { daily = !daily; ride(); };
document.getElementById('g-ride')!.onclick = ride;
document.getElementById('b-menu')!.onclick = () => leave(openMenu);
document.getElementById('g-menu')!.onclick = openMenu;
// The button used on the move never takes the focus: Space must stay a trick.
document.getElementById('b-pause')!.onmousedown = (e) => e.preventDefault();
document.getElementById('b-pause')!.onclick = () => hold(true);
document.getElementById('p-go')!.onclick = () => hold(false);
document.getElementById('p-again')!.onclick = ride;
document.getElementById('p-menu')!.onclick = openMenu;
document.getElementById('p-sound')!.onclick = () => input.onMute();
document.getElementById('b-again')!.onclick = ride;
document.getElementById('m-ride')!.onclick = ride;
document.getElementById('m-daily')!.onclick = () => { daily = true; ride(); };
document.getElementById('m-garage')!.onclick = openGarage;
document.getElementById('m-sound')!.onclick = () => input.onMute();

function step() {
  const dt = CFG.step;
  input.update(dt);
  track.stepMovers(dt, player.s, player.speed);
  player.update(dt);
  if (!sunset.over) {
    progress.peak('dist', player.s);
    progress.peak('clean', player.s - crashedAt);
    if (track.risked(player.prevS, player.s, player.lateral)) progress.add('risky');
    const fall = track.waterAt(player.s);
    if (player.prevS < fall && player.s >= fall) { splash = 1; sound.splash(); fx.flash(0.25); }
  }
  if (sunset.update(dt, player.s)) finish();
  if (sunset.over) {
    overTime += dt;
    if (!shown && overTime > 0.5) showResult();
  }
}

function present(alpha: number, dt: number) {
  U.uTime.value += dt;
  track.update(player.s);
  sunset.apply(player.s);
  const w = track.weights;
  U.uHorizon.value.setRGB(0, 0, 0);
  U.uZenith.value.setRGB(0, 0, 0);
  U.uHaze.value = 0;
  for (let i = 0; i < w.length; i++) {
    U.uHaze.value += HAZE[i] * w[i];
    const h = HORIZON[i], z = ZENITH[i], a = U.uHorizon.value, b = U.uZenith.value;
    a.r += h.r * w[i]; a.g += h.g * w[i]; a.b += h.b * w[i];
    b.r += z.r * w[i]; b.g += z.g * w[i]; b.b += z.b * w[i];
  }
  weather.update(player.s, dt, w[2], rider.calm);
  climate(w[2]);
  rider.update(player, alpha, dt, U.uTime.value);
  const cam = rider.cam, lead = sunset.lead(player.s);
  if (frame % 6 === 0) cockpit.display(player.speed, player.s);
  sky.follow(cam.position);
  aimShadow(cam);
  track.animate(player.s, U.uTime.value);
  const z = Math.floor(player.s / CFG.track.biomeLength);
  if (z !== zone) {
    zone = z;
    if (!garage && !menu) ui.biome(track.biomeAt(player.s), weather.at(player.s), daily && z === 0);
    if (z) sound.gate();
  }
  fx.update(player, dt, lead, sunset.over);
  splash = Math.max(0, splash - dt * 0.4);
  post.drops.value = garage ? 0 : Math.max(splash, weather.rain * (1 - w[2]) * (track.placeAt(player.s) === TUNNEL ? 0.25 : 0.7));
  fx.rain(track.placeAt(player.s) === TUNNEL ? 0 : weather.rain, w[2], cam.position, dt);
  const at = track.placeAt(player.s), place = at === WATERFALL ? TUNNEL : at <= TUNNEL ? at : 0;
  sound.update({
    speed: player.speed, airborne: player.airborne, flow: player.flow, lead, weights: w, place, rain: weather.rain * (1 - w[2]) * (garage ? 0 : 1),
    fall: Math.max(0, 1 - Math.abs(track.waterAt(player.s) - player.s) / 45) ** 2,
    ramp: !player.airborne && player.y > 0.02, skid: Math.abs(player.latV), down: player.crashTimer > 0.35,
  });
  ui.tick(dt);
  ui.update(player.score, player.flow, player.combo, player.speed, lead);
  ui.hints(!garage && !menu && !sunset.over && !player.airborne && player.time < 1.9, !sunset.over && player.airborne && lesson < 3 && jumps <= 9 && !input.flip && player.pose < 0 ? lesson : -1);
  renderFrame();
}

/** Light, haze and grip for the current weather. */
function climate(cold: number) {
  const { rain, fog, storm, dark, cover } = weather, H = CFG.weather.haze, flash = U.uBolt.value;
  U.uNight.value = Math.max(sunset.night, dark * 0.93);
  U.uHaze.value *= 1 - Math.max(fog * (1 - H.fog), rain * (1 - (storm > 0.5 ? H.storm : H.rain)), (dark - storm * 0.42) * (1 - H.night));
  sunLight.color.copy(DAY).lerp(MOON, dark);
  sunLight.intensity = 5.6 * (1 - cover * 0.8) * (1 - dark * 0.86);
  hemi.color.copy(HEMI).lerp(BOLT, flash);
  hemi.intensity = 1.7 * (1 + cover * 0.35) * (1 - dark * 0.62) + flash * 4;
  lamp.intensity = Math.max(dark, fog * 0.3) * 90;
  cockpit.dim(1 - Math.max(dark * 0.8, cover * 0.4));
  player.grip = 1 - rain * (1 - cold * 0.5) * (1 - CFG.weather.grip);
}

/** Fit the shadow box ahead of the rider and snap it to texels to stop shimmering. */
function aimShadow(cam: THREE.PerspectiveCamera) {
  const h = -cam.rotation.y;
  FWD.set(Math.sin(h), -0.33, -Math.cos(h));
  AIM.copy(cam.position).addScaledVector(FWD, R * 0.72);
  // Light comes in a bit higher than the visible disc, so facets read better.
  LD.copy(U.uSun.value);
  LD.y += 0.27;
  LD.normalize();
  LX.set(0, 1, 0).cross(LD).normalize();
  LY.crossVectors(LD, LX);
  const texel = (2 * R) / sunLight.shadow.mapSize.x, x = AIM.dot(LX), y = AIM.dot(LY);
  AIM.addScaledVector(LX, Math.round(x / texel) * texel - x).addScaledVector(LY, Math.round(y / texel) * texel - y);
  sunLight.target.position.copy(AIM);
  sunLight.position.copy(AIM).addScaledVector(LD, 130);
}

const touch = platform.touch ?? matchMedia('(pointer: coarse)').matches;
document.body.classList.toggle('touch', touch);
// Laptops with a touch screen get the joystick at the first touch.
addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && platform.touch === undefined) document.body.classList.add('touch'); }, true);
/** A first guess from the hardware; adapt() corrects it while riding. */
function guessTier() {
  const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  if (/swiftshader|llvmpipe|softpipe|basic render|mali-(4|t)|adreno \(tm\) [2-5]\d\d|powervr (sgx|rogue ge)/i.test(gpu)) return 0;
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  if (touch) return memory <= 2 || navigator.hardwareConcurrency <= 4 && memory <= 3 ? 0 : 1;
  return memory <= 4 || /intel(?!.*arc)|radeon\(tm\) (vega \d+ )?graphics/i.test(gpu) ? 2 : 3;
}
/** 3: everything, 2: no contact shadows, 1: smaller shadows and buffers, 0: no shadows, no glow, simpler ground. */
let tier = guessTier();
function applyTier() {
  const real = tier > 0;
  renderer.shadowMap.enabled = real;
  sunLight.castShadow = real;
  U.uRealShadows.value = real ? 1 : 0;
  sunLight.shadow.mapSize.setScalar(tier >= 2 ? CFG.render.shadowMap : CFG.render.shadowMap / 2);
  sunLight.shadow.map?.dispose();
  sunLight.shadow.map = null;
  track.setDetail(real, tier ? 1 : 0.5);
  setLite(!real);
  post.effects = real;
  post.corners = tier === 3;
  mirrorEvery = tier >= 2 ? 2 : tier ? 4 : 6;
  resize();
  post.warm(scene, rider.cam);
}

let frame = 0, scale = 1, slow = 0, fast = 0, mirrorEvery = 2;

function renderFrame() {
  renderer.info.reset();
  if (frame++ % mirrorEvery === 0) {
    renderer.setRenderTarget(cockpit.mirrorTarget);
    renderer.render(scene, rider.rear);
    renderer.setRenderTarget(null);
  }
  // Shadows and the mirror take turns, so no frame pays for both.
  if (frame % 2 === 0 || paused) renderer.shadowMap.needsUpdate = true;
  post.render(scene, rider.cam, fx.speed);
}

function resize() {
  const dpr = Math.min(devicePixelRatio || 1, CFG.render.maxDpr, Math.sqrt(CFG.render.pixels[tier] / Math.max(1, innerWidth * innerHeight))) * scale;
  renderer.setPixelRatio(dpr);
  renderer.setSize(innerWidth, innerHeight, false);
  post.resize(innerWidth * dpr, innerHeight * dpr, tier >= 2 && dpr < 1.5 ? 4 : tier ? 2 : 0);
  fx.resize(innerHeight * dpr, innerWidth / Math.max(1, innerHeight));
}
/** What has to be redone once YouTube lets the game go on. */
let resized = false, lost = false;
addEventListener('resize', () => {
  if (halted) { resized = true; return; }
  resize();
  if (paused) present(1, 0);
});

/** Average frame time, its value at the last step down, and how many steps in a row changed nothing. */
let mean = 0, before = 0, useless = 0;

/** Drop resolution on slow devices, give it back when there is headroom. */
function adapt(dt: number) {
  mean += (dt - mean) * 0.05;
  if (dt > CFG.render.slowFrame) { slow++; fast = 0; } else { fast++; slow = Math.max(0, slow - 0.25); }
  if (slow > 40 && (tier > 0 || scale > CFG.render.minScale)) {
    useless = before && mean > before * 0.95 ? useless + 1 : 0;
    before = mean;
    // Battery savers lock the screen at 30 frames: a blurrier picture would not make it faster.
    if (tier === 0 && useless > 2 && Math.abs(mean - 1 / 30) < 0.002) { slow = -1e9; return; }
  }
  if (slow > 40 && tier > 0) {
    tier--;
    slow = 0;
    applyTier();
  } else if (slow > 40 && scale > CFG.render.minScale) {
    scale = Math.max(CFG.render.minScale, scale - 0.15);
    mirrorEvery = Math.max(mirrorEvery, 4);
    slow = 0;
    resize();
  } else if (fast > 1500 && scale < 1) {
    scale = Math.min(1, scale + 0.1);
    fast = 0;
    resize();
  }
}

const heard = sound.load((v) => { if (stage < 2) platform.progress(0.3 + v * 0.65); });

let last = 0, acc = 0, raf = 0;

function loop(now: number) {
  raf = requestAnimationFrame(loop);
  if (paused) { last = now; return; }
  // Phones with 120 Hz screens draw every other frame: cooler and easier on the battery.
  if (touch && now - last < 10) return;
  const raw = Math.max(0, (now - last) / 1000), dt = Math.min(raw, 0.1);
  last = now;
  if (raw < 0.5) adapt(raw);
  pace = Math.min(1, pace + dt * 0.8);
  acc += dt * pace;
  while (acc >= CFG.step) { if (!garage && !menu) step(); acc -= CFG.step; }
  present(acc / CFG.step, dt);
  // The game is announced one frame after the loading screen has gone.
  if (stage === 0) { stage = 1; platform.firstFrame(); }
  else if (stage === 1 && booted) { stage = 2; document.body.classList.add('ready'); }
  else if (stage === 2) { stage = 3; platform.ready(); }
}

function syncPause() {
  paused = held || halted;
  input.release();
  sound.pause(paused);
}

/** The platform's pause: no frames, sound, animations or input until it ends. */
function halt(v: boolean) {
  if (v === halted) return;
  if (v) progress.flush();
  halted = v;
  document.body.classList.toggle('frozen', v);
  syncPause();
  cancelAnimationFrame(raf);
  if (v) return;
  if (lost) restore(); else if (resized) resize();
  if (held && (lost || resized)) present(1, 0);
  lost = resized = false;
  last = performance.now();
  raf = requestAnimationFrame(loop);
}

/** Phones may take the GPU away in the background; what was drawn into textures has to be drawn again. */
function restore() {
  applyTier();
  cockpit.light(renderer, sky.group);
}

platform.onPause(() => halt(true), () => halt(false));
sound.setAllowed(platform.audioEnabled());
platform.onAudio((v) => sound.setAllowed(v));
const spoken = platform.language().then((l) => { ui.language(l); if (menu) showMenu(); });
const restored = progress.load().then(() => {
  // Development only: ?coins=5000 fills the wallet.
  if (import.meta.env.DEV) progress.topUp(Number(new URLSearchParams(location.search).get('coins')));
  dress();
  if (menu) showMenu();
  else if (!garage && !shown) ui.quests(progress, 6);
});
// The save and the language come before the menu; a silent platform does not keep the player waiting for ever.
void Promise.race([Promise.allSettled([spoken, restored, heard]), new Promise((done) => setTimeout(done, 5000))]).then(() => { booted = true; });

ui.language('en');
openMenu();
applyTier();
rider.snap();
cockpit.light(renderer, sky.group);
canvas.addEventListener('webglcontextrestored', () => { if (halted) lost = true; else restore(); });
if (!halted) raf = requestAnimationFrame((t) => { last = t; loop(t); });

if (import.meta.env.DEV) {
  Object.assign(window, { __game: { hold, progress, weather, openMenu, openGarage, ride, player, sound, Sound, cockpit, fx, ui, sunset, track, input, rider, renderer, scene, U, step, present, restart, halt, get seed() { return seed; }, adapt, get scale() { return scale; }, get tier() { return tier; }, setTier(t: number) { tier = t; applyTier(); }, post, sunLight, hemi } });
}
