import { CFG } from './config';
import { hash2, smooth } from './rng';
import { U } from './shading';

export const CLEAR = 0, RAIN = 1, FOG = 2, STORM = 3, NIGHT = 4;
const W = CFG.weather, BLOCK = CFG.track.biomeLength;

/** Every biome block brings its own weather; the seed decides, so a daily track looks the same for everyone. */
export class Weather {
  /** All 0..1. */
  rain = 0; fog = 0; storm = 0; dark = 0; cover = 0;
  /** Thunder follows the flash after this many seconds. */
  onBolt: (delay: number) => void = () => {};
  private seed = 0; private next = 0; private flash = 9;

  reset(seed: number) { this.seed = seed & 0xffff; this.next = 1.5; this.flash = 9; }

  private raw(k: number) {
    if (k < 1) return CLEAR;
    const r = hash2(k * 7 + 3, this.seed);
    return k > 1 && r < W.clear ? CLEAR : 1 + Math.floor(hash2(k * 5 + 1, this.seed + 77) * 4);
  }
  at(s: number) {
    const k = Math.floor(Math.max(0, s) / BLOCK), a = this.raw(k);
    return a && a === this.raw(k - 1) ? 1 + (a % 4) : a;
  }

  /** `cold` turns rain into snow, `calm` keeps the sky from flashing. */
  update(s: number, dt: number, cold: number, calm: boolean) {
    const x = Math.max(0, s) % BLOCK, t = smooth(BLOCK - W.blend, BLOCK, x), a = this.at(s), b = this.at(s + W.blend + 1);
    const is = (k: number) => (a === k ? 1 - t : 0) + (b === k ? t : 0);
    this.storm = is(STORM);
    this.rain = Math.min(1, is(RAIN) * 0.8 + this.storm);
    this.fog = is(FOG);
    this.dark = Math.min(1, is(NIGHT) + this.storm * 0.42);
    this.cover = Math.min(1, is(RAIN) * 0.8 + this.fog * 0.9 + this.storm);
    if (this.storm > 0.6 && (this.next -= dt) < 0) {
      this.next = 3 + Math.random() * 5;
      this.flash = 0;
      U.uBoltAt.value = (Math.random() - 0.5) * 1.5;
      this.onBolt(0.4 + Math.random() * 1.2);
    }
    this.flash += dt;
    const f = this.flash;
    U.uBolt.value = calm ? 0 : f < 0.07 ? 1 : f < 0.12 ? 0.25 : Math.exp(-(f - 0.12) * 9) * 0.8;
    if (f > 1) U.uBolt.value = 0;
    U.uCover.value = this.cover;
    U.uRain.value = this.rain * (1 - cold);
  }
}
