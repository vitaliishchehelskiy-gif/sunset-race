import { CFG } from './config';
import { U } from './shading';
import type { Frame, Track } from './track';

/** The creeping night: its position along the track and the light it leaves behind. */
export class Sunset {
  s = 0;
  time = 0;
  over = false;
  /** Darkness after the night has caught the rider, 0..1. */
  night = 0;
  private f: Frame = { x: 0, y: 0, z: 0, heading: 0, pitch: 0 };

  constructor(private track: Track) {}

  reset() {
    this.s = -CFG.sunset.startLead;
    this.time = 0;
    this.over = false;
    this.night = 0;
  }

  push(m: number) { if (!this.over) this.s -= m; }

  lead(playerS: number) { return Math.max(0, playerS - this.s); }

  /** Returns true on the step the night catches the player. */
  update(dt: number, playerS: number) {
    const C = CFG.sunset;
    if (this.over) {
      this.s = Math.min(this.s + 260 * dt, playerS + 480);
      this.night = Math.min(1, this.night + dt * 1.5);
      return false;
    }
    this.time += dt;
    this.s = Math.max(this.s + (C.base + C.growth * this.time) * dt, playerS - C.maxLead);
    if (this.s >= playerS) return (this.over = true);
    return false;
  }

  apply(playerS: number) {
    U.uShadowZ.value = this.track.frame(this.s, this.f).z;
    U.uDusk.value = 1 - Math.min(1, this.lead(playerS) / CFG.sunset.maxLead) * 0.6;
    // The sun sinks during the run.
    const elev = 0.24 - Math.min(1, this.time / 130) * 0.17;
    const az = 0.3;
    U.uSun.value.set(Math.sin(az) * Math.cos(elev), Math.sin(elev), -Math.cos(az) * Math.cos(elev));
  }
}
