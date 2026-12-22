import { CFG } from './config';
import { rampProfile } from './models';
import { clamp } from './rng';
import type { Input } from './input';
import type { Near, Track } from './track';
import { BACK, BACKSLAM, BELLY, Deck, DOUBLES, FRONT, OVER, POSES, ROLL, SLIDE, SPIN, TUMBLE, WHIRL, type Fall, type Landed } from './tricks';

export interface PlayerEvents {
  jump(mega: boolean): void;
  orb(points: number): void;
  trick(id: number): void;
  land(clean: boolean, tricks: Landed[], points: number): void;
  nearMiss(side: number, points: number): void;
  crash(fall: Fall): void;
  flow(level: number): void;
}

const S = CFG.speed, F = CFG.flip, K = CFG.tricks;

export class Player {
  s = 0; lateral = 0; y = 0; rot = 0;
  prevS = 0; prevLateral = 0; prevY = 0; prevRot = 0;
  speed = 0; latV = 0; vy = 0; target = 0;
  airborne = false; airTime = 0;
  crashTimer = 0; invulnerable = 0;
  boostHold = 0; boostLeft = 0;
  flow = 1; combo = 0; flowTimer = 0;
  /** Current turn: trick id, side and how far the pose has got (0..1). */
  turn = BACK; turnSide = 1; pose = -1; poseT = 0; poseSide = 1; poseTurns = 1;
  tricks = 0; stunts = 0; orbs = 0; time = 0;
  frozen = false;
  /** Tyre grip, lower on wet ground. */
  grip = 1;
  private wasSteering = false;
  private turning = false; private sideways = SPIN;
  private done: Landed[] = [];
  private turns = new Deck([BACK, FRONT, SPIN, ROLL]);
  private poses = new Deck(POSES);
  private bumped = 0; private lastFall = -1;
  private lim = { min: 0, max: 0 };
  private near: Near[] = [];
  private collect = (g: (typeof this.near)[0]) => { this.near.push(g); };

  constructor(private track: Track, private input: Input, private ev: PlayerEvents) {}

  reset() {
    this.s = this.lateral = this.y = this.rot = 0;
    this.speed = S.start;
    this.latV = this.vy = this.target = this.airTime = 0;
    this.airborne = this.frozen = false;
    this.crashTimer = this.invulnerable = this.boostHold = this.boostLeft = 0;
    this.pose = this.lastFall = -1;
    this.poseT = this.bumped = this.turn = 0;
    this.turning = false;
    this.done.length = 0;
    this.turns.reset();
    this.poses.reset();
    this.flow = 1;
    this.combo = this.flowTimer = this.tricks = this.stunts = this.orbs = this.time = 0;
    this.snapshot();
  }

  get score() { return Math.floor(this.s) + this.tricks; }

  private snapshot() {
    this.prevS = this.s; this.prevLateral = this.lateral; this.prevY = this.y; this.prevRot = this.rot;
  }

  /** Signed deviation from upright, degrees in -180..180. */
  get tilt() { return this.rot - Math.round(this.rot / 360) * 360; }

  update(dt: number) {
    this.snapshot();
    this.time += dt;
    this.crashTimer = Math.max(0, this.crashTimer - dt);
    this.invulnerable = Math.max(0, this.invulnerable - dt);
    this.updateSpeed(dt);
    this.updateSteer(dt);
    // Along a side road the same speed covers less of the centre line.
    this.s += this.speed * dt * Math.cos(this.track.bend(this.s, this.lateral));
    const d = this.track.follow(this.prevS, this.s, this.lateral);
    this.lateral += d;
    this.target += d;

    this.near.length = 0;
    this.track.forEachNear(this.s, this.collect);
    if (this.airborne) this.updateAir(dt);
    else this.updateRamps();
    this.updateObstacles();
    this.updateOrbs();

    if (this.flow > 1 || this.combo > 0) {
      this.flowTimer -= dt;
      if (this.flowTimer <= 0) this.resetFlow();
    }
  }

  private updateSpeed(dt: number) {
    if (this.frozen) { if (!this.airborne) this.speed = Math.max(0, this.speed - 24 * dt); return; }
    if (this.crashTimer > 0) {
      // Solid things stop the rider for a moment before the body tumbles on.
      this.bumped = Math.max(0, this.bumped - dt);
      this.speed = this.bumped > 0 ? 2 : S.crash;
      return;
    }
    if (this.boostLeft > 0) {
      const d = Math.min(this.boostLeft, (CFG.landing.boost / CFG.landing.boostRamp) * dt);
      this.boostLeft -= d;
      this.speed += d;
    }
    const cruise = S.cruise + this.track.steep(this.s, this.lateral);
    if (this.speed < cruise) this.speed = Math.min(cruise, this.speed + S.accel * dt);
    else if (this.boostHold > 0) this.boostHold -= dt;
    else this.speed = Math.max(cruise, this.speed - S.decay * dt);
    this.speed = Math.min(this.speed, S.max);
  }

  private updateSteer(dt: number) {
    this.track.limits(this.s, this.lateral, this.lim);
    const C = CFG.steer, { min, max: far } = this.lim;
    const drag = this.input.takeDrag();
    const locked = this.crashTimer > 0 || this.frozen;
    const axis = this.input.axis;
    if (this.frozen || (locked && this.bumped <= 0)) this.target = this.lateral;
    else if (locked) { /* sliding off the thing that was hit */ }
    else {
      this.target += drag * CFG.track.width;
      if (axis !== 0) {
        if (!this.wasSteering) this.target = this.lateral;
        this.target += axis * C.keySpeed * dt;
        this.target = clamp(this.target, this.lateral - 1.4, this.lateral + 1.4);
      } else if (this.wasSteering) this.target = this.lateral + this.latV * 0.06;
    }
    this.wasSteering = axis !== 0;
    this.target = clamp(this.target, min, far);
    const max = C.maxLateral * (this.airborne ? C.airFactor : 1);
    const want = clamp((this.target - this.lateral) * 9, -max, max);
    this.latV += (want - this.latV) * (1 - Math.exp(-C.response * (this.airborne ? 1 : this.grip) * dt));
    this.lateral = clamp(this.lateral + this.latV * dt, min, far);
  }

  private updateRamps() {
    let y = 0;
    for (const g of this.near) for (let i = 0; i < g.nRamps; i++) {
      const r = g.ramps[i], J = r.mega ? CFG.mega : CFG.jump;
      const t = (this.s - r.s) / J.rampLength, before = (this.prevS - r.s) / J.rampLength;
      if (Math.abs(this.lateral - r.l) > r.half || (this.crashTimer > 0 && !r.gap)) continue;
      if (t >= 0 && t < 1) y = rampProfile(t) * J.rampHeight;
      else if (before < 1 && before >= 0 && t >= 1) {
        this.airborne = true;
        this.airTime = 0;
        this.vy = J.velocity;
        // The run-in to a chasm is steep enough to clear it from any speed.
        if (r.gap) { this.speed = Math.max(this.speed, CFG.places.gapSpeed); this.crashTimer = 0; }
        this.y = J.rampHeight;
        this.rot = 0;
        this.turning = false;
        this.pose = -1;
        this.done.length = 0;
        this.input.takeoff();
        this.ev.jump(r.mega);
        return;
      }
    }
    this.y = y;
  }

  private updateAir(dt: number) {
    this.airTime += dt;
    this.vy -= CFG.jump.gravity * dt;
    this.y += this.vy * dt;
    if (this.input.flip && !this.frozen) {
      if (!this.turning && Math.abs(this.tilt) < 10) this.startTurn();
      this.turning = true;
      this.rot += F.rate * dt;
    } else {
      this.turning = false;
      const d = this.tilt, step = F.level * dt;
      this.rot -= clamp(d, -step, step);
    }
    this.updatePose(dt);
    if (this.y > 0) return;
    this.y = 0;
    this.airborne = false;
    this.input.land();
    const dev = Math.abs(this.tilt);
    if (this.frozen) { this.rot = this.prevRot = 0; this.pose = -1; return; }
    if (dev > F.crashDeg) {
      const t = this.turn, s = this.turnSide;
      this.crash(t === BACK ? [BACKSLAM, TUMBLE] : t === FRONT ? [OVER, BELLY] : t === SPIN ? [WHIRL, SLIDE] : [TUMBLE, SLIDE], t < SPIN ? 0 : t === SPIN ? s : s * Math.sign(this.tilt));
      return;
    }
    this.bank();
    const late = this.pose >= 0 && this.poseT < K.poseDone;
    if (this.pose >= 0 && !late) this.posed();
    this.pose = -1;
    this.rot = this.prevRot = 0;
    const clean = dev <= F.cleanDeg && !late;
    let points = 0;
    this.done.forEach((d, k) => {
      for (let i = 0; i < d.n; i++) {
        points += this.addTrick(K.points[d.id] + (i ? F.multiBonus : k ? K.comboBonus : 0));
        this.stunts++;
      }
    });
    if (clean) {
      this.boostLeft = CFG.landing.boost;
      this.boostHold = CFG.landing.boostTime;
      this.flowTimer = CFG.flow.timeout;
    }
    this.ev.land(clean, this.done, points);
  }

  /** Remember finished turns before another kind begins. */
  private bank() {
    const n = Math.round(this.rot / 360);
    if (n < 1) return;
    const same = this.done.find((d) => d.id === this.turn);
    if (same) same.n += n; else this.done.push({ id: this.turn, n });
    this.rot -= n * 360;
    this.prevRot -= n * 360;
  }

  private startTurn() {
    this.bank();
    const d = this.input.dir;
    if (Math.abs(d) === 3) {
      this.turn = this.sideways;
      this.sideways = this.sideways === SPIN ? ROLL : SPIN;
      this.turnSide = Math.sign(d);
    } else {
      // The very first plain hold is the classic backflip, then every hold brings another turn.
      this.turn = d === 1 ? BACK : d === 2 ? FRONT : this.stunts === 0 ? BACK : this.turns.draw();
      this.turnSide = this.latV < -0.5 ? -1 : this.latV > 0.5 ? 1 : Math.random() < 0.5 ? -1 : 1;
    }
    this.ev.trick(this.turn);
  }

  /** Time left in the air. */
  private get left() { const g = CFG.jump.gravity; return (this.vy + Math.sqrt(Math.max(0, this.vy * this.vy + 2 * g * this.y))) / g; }

  private posed() {
    const same = this.done.find((d) => d.id === this.pose);
    if (same) same.n += this.poseTurns; else this.done.push({ id: this.pose, n: this.poseTurns });
  }

  private updatePose(dt: number) {
    if (this.pose >= 0 && (this.poseT += dt / (K.time[this.pose] * (this.poseTurns > 1 ? K.double : 1))) >= 1) {
      this.posed();
      this.pose = -1;
    }
    if (!this.input.takeTap() || this.frozen || this.pose >= 0) return;
    const left = this.left;
    this.pose = this.poses.draw((id) => K.time[id] * (K.poseDone + 0.05) < left);
    this.poseTurns = DOUBLES.has(this.pose) && K.time[this.pose] * K.double < left ? 2 : 1;
    this.poseSide = Math.random() < 0.5 ? -1 : 1;
    this.poseT = 0;
    this.ev.trick(this.pose);
  }

  private updateObstacles() {
    const hw = CFG.bike.halfWidth, hl = CFG.bike.halfLength;
    for (const g of this.near) for (let i = 0; i < g.nObs; i++) {
      const o = g.obstacles[i];
      if (o.done) continue;
      const ds = o.s - this.s;
      if (ds > o.rs + hl + 0.6) continue;
      if (ds < -(o.rs + hl)) {
        o.done = true;
        if (!o.hit && o.best < CFG.nearMiss.gap && this.crashTimer <= 0 && !this.frozen) {
          const points = this.addTrick(CFG.nearMiss.points);
          this.speed = Math.min(S.max, this.speed + CFG.nearMiss.boost);
          this.ev.nearMiss(Math.sign(o.l - this.lateral) || 1, points);
        }
        continue;
      }
      if (this.y > o.h || Math.abs(ds) > o.rs + hl) continue;
      const gap = Math.abs(o.l - this.lateral) - o.rl - hw;
      if (gap < 0) {
        o.hit = true;
        if (this.invulnerable <= 0 && !this.frozen) this.hit(o.l, o.rl + hw, o.h, gap);
      } else if (gap < o.best) o.best = gap;
    }
  }

  private updateOrbs() {
    if (this.frozen) return;
    const O = CFG.orb;
    for (const g of this.near) for (let i = 0; i < g.nOrbs; i++) {
      const o = g.orbs[i];
      if (o.taken || Math.abs(o.s - this.s) > 1.1 || Math.abs(o.l - this.lateral) > O.radius || Math.abs(o.y - 0.8 - this.y) > 1.7) continue;
      o.taken = true;
      this.orbs++;
      const points = O.points * this.flow;
      this.tricks += points;
      this.flowTimer = Math.max(this.flowTimer, 1.5);
      this.ev.orb(points);
    }
  }

  private addTrick(base: number) {
    const points = base * this.flow;
    this.tricks += points;
    this.flowTimer = CFG.flow.timeout;
    if (++this.combo >= CFG.flow.perLevel) {
      this.combo = 0;
      if (this.flow < CFG.flow.max) this.ev.flow(++this.flow);
    }
    return points;
  }

  private resetFlow() {
    const had = this.flow > 1;
    this.flow = 1;
    this.combo = 0;
    this.flowTimer = 0;
    if (had) this.ev.flow(1);
  }

  /** Choose a fall that fits what was hit and get the bike out of it. */
  private hit(l: number, half: number, h: number, gap: number) {
    const side = Math.sign(this.lateral - l) || 1, low = h < 1;
    this.crash(gap > -0.35 && !low ? [SLIDE, WHIRL, TUMBLE] : low ? [OVER, BELLY, TUMBLE] : [BACKSLAM, OVER, TUMBLE], side);
    const { min, max } = this.lim, out = l + side * (half + 0.3), other = l - side * (half + 0.3);
    const to = out >= min && out <= max ? out : other;
    if (!low && to >= min && to <= max && Math.abs(to - this.lateral) < 2.6) {
      this.target = to;
      this.bumped = CFG.crash.bump;
    }
  }

  private crash(kinds: number[], side: number) {
    const fresh = kinds.filter((k) => k !== this.lastFall), kind = (this.lastFall = fresh[Math.floor(Math.random() * fresh.length)]);
    const t = this.tilt, turn = this.airborne || this.rot ? this.turn : BACK;
    const fall: Fall = {
      kind, side: side || (Math.random() < 0.5 ? -1 : 1), height: this.prevY,
      pitch: turn === BACK ? t : turn === FRONT ? -t : 0,
      yaw: turn === SPIN ? -t * this.turnSide : 0,
      roll: turn === ROLL ? -t * this.turnSide : 0,
    };
    this.bumped = 0;
    this.pose = -1;
    this.speed = S.crash;
    this.crashTimer = CFG.crash.controlTime;
    this.invulnerable = CFG.crash.invulnerable;
    this.boostHold = this.boostLeft = 0;
    this.airborne = false;
    this.y = 0;
    this.rot = this.prevRot = 0;
    this.input.land();
    this.resetFlow();
    this.ev.crash(fall);
  }
}
