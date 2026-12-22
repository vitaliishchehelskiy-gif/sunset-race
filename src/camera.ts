import * as THREE from 'three';
import { CFG } from './config';
import { Cockpit, FP_LAYER } from './cockpit';
import type { Player } from './player';
import { clamp, lerp, smooth } from './rng';
import type { Frame, Track } from './track';
import { FALLS, FRONT, ROLL, SLIDE, SPIN, SUPERMAN, TABLE, sampleFall, type Fall } from './tricks';

const C = CFG.camera, DEG = Math.PI / 180;

/** Rider's eyes: glued to the bike, softened by springs, rotating fully in flips. */
export class RiderCamera {
  readonly cam = new THREE.PerspectiveCamera(72, 1, 0.08, 1700);
  readonly rear = new THREE.PerspectiveCamera(46, 1.82, 0.5, 1700);
  readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private f: Frame = { x: 0, y: 0, z: 0, heading: 0, pitch: 0 };
  private g: Frame = { x: 0, y: 0, z: 0, heading: 0, pitch: 0 };
  private lean = 0; private yaw = 0; private nose = 0; private steer = 0;
  private dip = 0; private dipV = 0; private tuck = 0;
  private fov = 72; private wheel = 0; private crank = 0;
  /** Where the head is turned, on top of the body: up and left are positive. */
  private gaze = 0; private glance = 0;
  private hit: Fall | null = null; private fallT = 0; private struck = 0;
  private key = new Array<number>(13).fill(0);
  private q = new THREE.Quaternion(); private bikeQ = new THREE.Quaternion(); private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private at = new THREE.Vector3(); private to = new THREE.Vector3();
  /** Called when the body hits the ground during a fall. */
  onImpact: (power: number) => void = () => {};
  private up = new THREE.Vector3();

  constructor(private track: Track, readonly cockpit: Cockpit) {
    this.cam.rotation.order = this.rear.rotation.order = 'YXZ';
    this.cam.layers.enable(FP_LAYER);
    this.cam.add(cockpit.root);
  }

  reset() {
    this.lean = this.yaw = this.nose = this.steer = this.dip = this.dipV = this.tuck = this.gaze = this.glance = 0;
    this.hit = null;
  }

  kick(v: number) { this.dipV -= v; }
  fall(f: Fall) {
    // Reduced motion: always the calm slide, no somersaults.
    this.hit = this.calm ? { ...f, kind: SLIDE, pitch: 0, yaw: 0, roll: 0 } : f;
    this.fallT = this.struck = 0;
    this.dip = this.dipV = 0;
  }
  get falling() { return this.hit ? this.hit.kind : -1; }
  get fallTime() { return this.fallT; }

  private baseFov(aspect: number) {
    const v = (h: number) => (2 * Math.atan(Math.tan((h * DEG) / 2) / aspect)) / DEG;
    return clamp(Math.max(v(C.minH), Math.min(C.comfortV, v(C.wideH))), C.minV, C.maxV);
  }

  update(p: Player, alpha: number, dt: number, time: number) {
    const s = lerp(p.prevS, p.s, alpha), l = lerp(p.prevLateral, p.lateral, alpha), y = lerp(p.prevY, p.y, alpha);
    const rot = lerp(p.prevRot, p.rot, alpha), f = this.track.frame(s, this.f), g = this.track.frame(s + 10, this.g);
    const k = (r: number) => 1 - Math.exp(-r * dt);
    const v = p.speed / CFG.speed.max;

    // On a side road the view follows that road, not the centre line.
    const bend = this.track.bend(s, l), way = f.heading + bend, curve = g.heading + this.track.bend(s + 10, l) - way;
    this.steer += (clamp(p.latV / 11, -1, 1) * 0.5 + curve * 0.8 - this.steer) * k(12);
    this.lean += (clamp(p.latV / 11, -1, 1) * 0.3 + curve * 0.7 - this.lean) * k(7);
    this.yaw += (Math.atan2(p.latV, p.speed + 8) * 0.55 + curve * 0.5 - this.yaw) * k(8);
    const onRamp = !p.airborne && p.y > 0.02;
    this.nose += ((p.airborne ? clamp(p.vy / 9, -1, 1) * 0.13 : onRamp ? 0.24 : 0) - this.nose) * k(onRamp ? 14 : 6);
    this.tuck += ((p.airborne ? 1 : 0) - this.tuck) * k(9);
    // Suspension spring.
    this.dipV += (-this.dip * 190 - this.dipV * 17) * dt;
    this.dip = clamp(this.dip + this.dipV * dt, -0.42, 0.3);
    this.wheel += (p.speed * dt) / 0.36;
    // Feet push while the ground is under the wheels, then rest on level pedals.
    if (!p.airborne && p.y < 0.02 && !this.hit && p.speed > 1 && p.speed < CFG.speed.cruise + 1.5) this.crank += dt * (4 + p.speed * 0.2);
    else this.crank += (Math.ceil(this.crank / Math.PI - 0.05) * Math.PI - this.crank) * k(9);

    const rough = this.calm || p.airborne ? 0 : v * v;
    const bx = (Math.sin(time * 41) + Math.sin(time * 67.3)) * 0.0035 * rough;
    const by = (Math.sin(time * 53) + Math.sin(time * 31.7)) * 0.0065 * rough;

    const pitch = lerp(f.pitch, g.pitch, 0.6);
    const turn = rot * DEG, side = p.turnSide;
    const flip = p.turn === FRONT ? -turn : p.turn < FRONT ? turn : 0, spin = p.turn === SPIN ? -side * turn : 0, roll = p.turn === ROLL ? -side * turn : 0;
    const poseW = p.pose >= 0 ? smooth(0, 0.3, p.poseT) * (1 - smooth(0.68, 1, p.poseT)) : 0;
    const stretch = p.pose === SUPERMAN ? poseW : 0, table = p.pose === TABLE ? poseW : 0;
    const look = -pitch * Math.cos(spin) + (C.tilt * DEG) * (1 - this.tuck * 0.3) + this.nose - stretch * 0.2;
    const heading = way + this.yaw;

    // The eye orbits the bike's centre of mass while it turns.
    const a = flip + this.nose * 0.3 - f.pitch * 0.35, arm = C.eye - C.pivot + stretch * 0.3;
    const back = Math.sin(a) * arm + stretch * 0.4, rise = Math.cos(a) * Math.cos(roll) * arm, out = l + this.lean * 0.35 - Math.sin(roll) * arm;
    const c = this.cam;
    c.position.set(
      f.x + Math.cos(f.heading) * out - Math.sin(heading) * back,
      f.y + y + C.pivot + rise + this.dip + by,
      f.z + Math.sin(f.heading) * out + Math.cos(heading) * back,
    );
    c.rotation.set(look + flip + this.dip * 0.12 + by * 0.6, -heading + spin, -this.lean * 0.62 + bx + roll + table * p.poseSide * 0.2);

    const aspect = innerWidth / Math.max(1, innerHeight);
    const want = Math.min(C.maxV, this.baseFov(aspect) + (p.flow - 1) * C.flowFov + (this.calm ? 0 : Math.max(0, p.speed - 25) * 0.55));
    this.fov += (want - this.fov) * k(5);
    if (Math.abs(c.fov - this.fov) > 0.01 || c.aspect !== aspect) {
      c.fov = this.fov;
      c.aspect = aspect;
      c.updateProjectionMatrix();
      this.cockpit.fit(this.fov, aspect);
    }
    if (this.hit && (this.fallT += dt) >= CFG.crash.controlTime) this.hit = null;
    this.cockpit.update({
      steer: this.steer, lean: this.lean, bob: this.dip * 0.22 - by * 1.6, wheel: this.wheel, crank: this.crank, tuck: this.tuck,
      pose: p.pose, poseT: p.poseT, side: p.poseSide, turns: p.poseTurns, fall: this.falling, fallT: this.fallT,
    }, dt, -this.gaze);
    if (this.hit) this.tumble(this.hit, way);
    this.turnHead(p, turn, side, k(17));

    this.up.set(0, 0.25, 0);
    this.rear.position.copy(c.position).add(this.up);
    this.rear.rotation.set(f.pitch * 0.9 - 0.02, Math.PI - way, 0);
  }

  /** The head looks at what the hands and feet are doing, or for the landing; the bike stays where it is. */
  private turnHead(p: Player, turn: number, side: number, ease: number) {
    const m = this.cockpit.move, spin = p.airborne && p.pose < 0 ? Math.abs(Math.sin(turn / 2)) : 0, much = this.calm ? 0.35 : 1;
    const up = m.pitch + spin * (p.turn === FRONT ? -0.42 : p.turn === SPIN ? -0.12 : p.turn === ROLL ? -0.3 : 0.2), left = m.yaw - (p.turn === SPIN ? side * spin * 0.5 : p.turn === ROLL ? side * spin * 0.2 : 0);
    this.gaze += ((this.hit ? 0 : up) * much - this.gaze) * ease;
    this.glance += ((this.hit ? 0 : left) * much - this.glance) * ease;
    if (this.cockpit.show || Math.abs(this.gaze) + Math.abs(this.glance) < 1e-4) return;
    this.q.setFromEuler(this.e.set(this.gaze, this.glance, 0));
    this.cam.quaternion.multiply(this.q);
    this.cockpit.root.quaternion.copy(this.q.invert());
  }

  /** Throw the rider and the bike along their own keyframed paths, both in world space. */
  private tumble(h: Fall, heading: number) {
    const K = sampleFall(h.kind, this.fallT, this.key), c = this.cam, s = h.side, t = this.fallT, imp = FALLS[h.kind].impacts;
    while (this.struck < imp.length && t >= imp[this.struck][0]) this.onImpact(imp[this.struck++][1]);
    const bike = this.cockpit.bike, sin = Math.sin(heading), cos = Math.cos(heading);
    // Bike first: from the hands into the world.
    this.at.set(K[7] * s, K[8], K[9]).add(bike.position).applyQuaternion(c.quaternion).add(c.position);
    this.bikeQ.copy(c.quaternion).multiply(this.q.setFromEuler(this.e.set(K[10] * DEG, K[11] * DEG * s, -K[12] * DEG * s)));

    const carry = Math.exp(-t * 9), rub = K[4] > 0.9 && t < 1 ? 0.014 * (1 - t) : 0, drop = h.height * Math.exp(-t * 7);
    this.at.y += drop;
    this.to.set(cos * K[6] * s + sin * K[5], drop - K[4] + Math.sin(t * 71) * rub, sin * K[6] * s - cos * K[5]);
    c.position.add(this.to);
    c.rotation.x += (K[1] + h.pitch * carry) * DEG + Math.sin(t * 57) * rub;
    c.rotation.y += (-K[3] * s + h.yaw * carry) * DEG;
    c.rotation.z += (-K[2] * s + h.roll * carry) * DEG + Math.sin(t * 47 + 1) * rub;

    this.q.copy(c.quaternion).invert();
    bike.position.copy(this.at).sub(c.position).applyQuaternion(this.q);
    bike.quaternion.copy(this.q.multiply(this.bikeQ));
  }

  snap() { this.fov = this.baseFov(innerWidth / Math.max(1, innerHeight)); }
}
