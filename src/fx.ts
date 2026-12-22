import * as THREE from 'three';
import { CFG } from './config';
import { FP_LAYER } from './cockpit';
import type { Player } from './player';
import { GLSL, U } from './shading';
import type { Frame, Track } from './track';

const N = 150, MOTES = 260, DROPS = 1300;

/** Dust, floating motes, bike blob shadow and the full-screen feedback layer. */
export class Fx {
  readonly group = new THREE.Group();
  private pos = new Float32Array(N * 3);
  private vel = new Float32Array(N * 3);
  private life = new Float32Array(N * 2); // life 0..1, size
  private geo = new THREE.BufferGeometry();
  private head = 0;
  private f: Frame = { x: 0, y: 0, z: 0, heading: 0, pitch: 0 };
  private dustColor = { value: new THREE.Color() };
  private moteColor = { value: new THREE.Color() };
  private px = { value: 600 };
  private snow = { value: 0 };
  private fall = { value: 0.25 }; private leafy = { value: 0 }; private ember = { value: 0 };
  private o = { uCold: { value: 0 }, uFlash: { value: 0 }, uHurt: { value: 0 }, uSpeed: { value: 0 }, uDirt: { value: 0 }, uSeed: { value: 0 }, uAspect: { value: 1 }, uTime: U.uTime };
  private blob: THREE.Mesh;
  private streaks: THREE.LineSegments;
  private wet = { uAmount: { value: 0 }, uCold: { value: 0 }, uMove: { value: new THREE.Vector3() } };
  private was = new THREE.Vector3();
  private pal = {
    dust: ['#a98158', '#d0966a', '#e6ecfa', '#a27a52', '#6a5f62', '#b08c74', '#e2c795'].map((c) => new THREE.Color(c)),
    mote: ['#ffdc98', '#ffc08a', '#ffffff', '#ff9a35', '#ff7a30', '#ffb4cf', '#ffe9a8'].map((c) => new THREE.Color(c)),
  };

  constructor(private track: Track, private calm: boolean) {
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('life', new THREE.BufferAttribute(this.life, 2).setUsage(THREE.DynamicDrawUsage));
    const dust = new THREE.Points(this.geo, new THREE.ShaderMaterial({
      uniforms: { ...U, uColor: this.dustColor, uPx: this.px }, transparent: true, depthWrite: false,
      vertexShader: `attribute vec2 life; varying float vL, vN; varying vec3 vWP; uniform float uPx;
        void main(){ vL = life.x; vWP = position; vec4 v = viewMatrix * vec4(position, 1.); vN = smoothstep(.5, 2.2, -v.z);
        gl_Position = projectionMatrix * v; gl_PointSize = life.x <= 0. ? 0. : min(uPx * life.y * (1.6 - life.x) / max(-v.z, .3), 220.); }`,
      fragmentShader: `varying float vL, vN; varying vec3 vWP; uniform vec3 uColor; ${GLSL}
        void main(){ float r = length(gl_PointCoord - .5) * 2.; float a = smoothstep(1., .1, r + (texture2D(uNoise, gl_PointCoord * .35 + vL * .1).r - .5) * .7) * vL * vN * .42; if (a < .005) discard;
        gl_FragColor = vec4(worldGrade(uColor * .85, vWP), a);
        #include <colorspace_fragment>
        }`,
    }));
    dust.frustumCulled = false;

    // Motes wrap around the camera entirely on the GPU.
    const m = new Float32Array(MOTES * 3);
    for (let i = 0; i < m.length; i++) m[i] = Math.random();
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(m, 3));
    const motes = new THREE.Points(mg, new THREE.ShaderMaterial({
      uniforms: { ...U, uColor: this.moteColor, uPx: this.px, uSnow: this.snow, uFall: this.fall, uLeaf: this.leafy, uEmber: this.ember }, transparent: true, depthWrite: false,
      vertexShader: `varying float vA, vR; varying vec3 vWP; uniform float uPx, uTime, uSnow, uFall, uLeaf;
        void main(){ vec3 box = vec3(26., 13., 40.);
        vec3 drift = vec3(sin(uTime * .7 + position.y * 20.) * .6, -uTime * uFall * (.7 + position.x * .6), 0.);
        drift.xz += uLeaf * vec2(sin(uTime * 1.6 + position.z * 30.), cos(uTime * 1.3 + position.x * 30.)) * .9; vR = uTime * (2. + position.y * 4.) + position.x * 40.;
        vec3 w = cameraPosition + mod(position * box + drift - cameraPosition, box) - box * .5; vWP = w;
        vec4 v = viewMatrix * vec4(w, 1.); float d = length(v.xyz);
        vA = smoothstep(19., 9., d) * smoothstep(.6, 2., d);
        gl_Position = projectionMatrix * v; gl_PointSize = uPx * (.045 + .025 * uSnow + .13 * uLeaf) * (.6 + position.x) / max(-v.z, .5); }`,
      fragmentShader: `varying float vA, vR; varying vec3 vWP; uniform vec3 uColor; uniform float uLeaf, uEmber; ${GLSL}
        void main(){ vec2 p = gl_PointCoord - .5; p = mat2(cos(vR), -sin(vR), sin(vR), cos(vR)) * p; p.y *= 1. + uLeaf * (1.2 + sin(vR * 1.7));
        float a = smoothstep(.5, mix(.1, .4, uLeaf), length(p)) * vA * mix(.7, 1., uLeaf);
        gl_FragColor = vec4(worldGrade(uColor * (.9 + uEmber * 5.), vWP), a);
        #include <colorspace_fragment>
        }`,
    }));
    motes.frustumCulled = false;

    // Falling rain or driving snow, drawn as streaks along the speed relative to the rider.
    const drops = new Float32Array(DROPS * 6), end = new Float32Array(DROPS * 2);
    for (let i = 0; i < DROPS; i++) {
      const a = [Math.random(), Math.random(), Math.random()];
      drops.set([...a, ...a], i * 6);
      end[i * 2 + 1] = 1;
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(drops, 3));
    rg.setAttribute('end', new THREE.BufferAttribute(end, 1));
    this.streaks = new THREE.LineSegments(rg, new THREE.ShaderMaterial({
      uniforms: { ...U, ...this.wet }, transparent: true, depthWrite: false,
      vertexShader: `attribute float end; varying float vA; varying vec3 vWP; uniform float uTime, uCold; uniform vec3 uMove;
        void main(){ vec3 box = vec3(24., 14., 34.);
        vec3 vel = mix(vec3(2.2, -15., 0.), vec3(7. + sin(uTime * .8 + position.y * 9.) * 2., -3.2, 1.5), uCold) * (.8 + position.x * .4);
        vec3 w = cameraPosition + mod(position * box + vel * uTime - cameraPosition, box) - box * .5;
        w += (vel - uMove) * end * mix(.016, .012, uCold); vWP = w;
        vec4 v = viewMatrix * vec4(w, 1.); float d = length(v.xyz);
        vA = smoothstep(17., 8., d) * smoothstep(.7, 2.2, d) * mix(.35 + .65 * end, 1., uCold);
        gl_Position = projectionMatrix * v; }`,
      fragmentShader: `varying float vA; varying vec3 vWP; uniform float uAmount, uCold; ${GLSL}
        void main(){ vec3 c = mix(hazeColor(normalize(vWP - cameraPosition)) * 1.5 + .12, vec3(1.) * mix(.95, .2, uNight), uCold);
        gl_FragColor = vec4(c, vA * uAmount * mix(.42, .8, uCold));
        #include <colorspace_fragment>
        }`,
    }));
    this.streaks.frustumCulled = false;
    this.streaks.visible = false;

    this.blob = new THREE.Mesh(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 vP; void main(){ gl_FragColor = vec4(.04, .02, .08, .5 * smoothstep(1., .25, length(vP))); }',
    }));
    this.blob.rotation.order = 'YXZ';

    const screen = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: this.o, transparent: true, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `varying vec2 vP; uniform float uDirt, uSeed, uCold, uFlash, uHurt, uSpeed, uTime, uAspect;
        float h(float n){ return fract(sin(n * 91.7) * 4375.5); }
        void main(){
          float r = length(vP);
          vec4 c = vec4(0.);
          vec2 q = vec2(vP.x * uAspect, vP.y - .12); float an = atan(q.y, q.x) * 26.; float id = floor(an);
          float t = fract(h(id) + uTime * (1.6 + h(id + 3.)));
          float len = smoothstep(.0, .12, abs(length(q) - .55 - t * 1.6) );
          float line = (1. - len) * smoothstep(.13, .0, abs(fract(an) - .5)) * step(.62, h(id + floor(uTime * 2.)));
          c = mix(c, vec4(1., .93, .8, 1.), line * uSpeed * .3 * smoothstep(.5, 1.1, r));
          // Mud thrown on the glasses, drying and falling off.
          if (uDirt > .01) for (int i = 0; i < 12; i++) {
            float n = float(i) + uSeed; vec2 at = (vec2(h(n), h(n + 40.)) * 2. - 1.) * vec2(uAspect, 1.);
            at += normalize(at + .001) * .25; vec2 e = vec2(vP.x * uAspect, vP.y) - at; float a = atan(e.y, e.x);
            float rad = (.03 + .11 * pow(h(n + 9.), 3.)) * (1. + .2 * sin(a * 2. + n) + .13 * sin(a * 3. + n * 2.) + .06 * sin(a * 5. + n * 3.));
            float m = smoothstep(rad, rad * .55, length(e)) * smoothstep(h(n + 5.) * .7, h(n + 5.) * .7 + .25, uDirt);
            c = mix(c, vec4(.11, .07, .045, 1.), m * .72);
          }
          float cold = uCold * smoothstep(.35, 1.2, r + sin(uTime * 3.) * .04);
          c = mix(c, vec4(.05, .10, .38, 1.), cold * .85);
          c = mix(c, vec4(.75, .06, .03, 1.), uHurt * smoothstep(.3, 1.4, r) * .7);
          c = mix(c, vec4(1., .84, .5, 1.), uFlash * (.18 + .5 * smoothstep(.2, 1.4, r)));
          gl_FragColor = c;
          #include <colorspace_fragment>
        }`,
    }));
    screen.frustumCulled = false;
    screen.renderOrder = 1000;
    screen.layers.set(FP_LAYER);
    this.group.add(this.blob, dust, motes, this.streaks, screen);
  }

  reset() {
    this.life.fill(0);
    this.o.uDirt.value = 0;
    this.o.uFlash.value = this.o.uHurt.value = this.o.uCold.value = this.o.uSpeed.value = 0;
  }

  resize(heightPx: number, aspect: number) { this.px.value = heightPx; this.o.uAspect.value = aspect; }
  flash(v = 1) { this.o.uFlash.value = v; }
  spark() { this.o.uFlash.value = Math.max(this.o.uFlash.value, 0.16); }
  get speed() { return this.o.uSpeed.value; }
  hurt() { this.o.uHurt.value = 1; }

  /** Dirt on the glasses. */
  dirt(v: number) { if (this.o.uDirt.value < 0.05) this.o.uSeed.value = Math.floor(Math.random() * 500); this.o.uDirt.value = Math.max(this.o.uDirt.value, v); }

  private spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number) {
    const i = this.head;
    this.head = (i + 1) % N;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i * 2] = 1; this.life[i * 2 + 1] = size;
  }

  /** Rain around the camera: amount 0..1, `cold` makes it snow. */
  rain(amount: number, cold: number, cam: THREE.Vector3, dt: number) {
    this.streaks.visible = amount > 0.01;
    this.wet.uAmount.value = amount;
    this.wet.uCold.value = cold;
    if (dt > 0) this.wet.uMove.value.lerp(this.was.sub(cam).multiplyScalar(-1 / dt).clampLength(0, 45), Math.min(1, dt * 8));
    this.was.copy(cam);
  }

  burst(p: { s: number; lateral: number; speed: number }, n: number, power: number) {
    const f = this.track.frame(p.s + 1, this.f), sx = Math.sin(f.heading), cz = -Math.cos(f.heading);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, r = power * (0.4 + Math.random());
      this.spawn(f.x + Math.cos(f.heading) * p.lateral, f.y + 0.1, f.z + Math.sin(f.heading) * p.lateral,
        Math.cos(a) * r + sx * p.speed * 0.85, 1 + Math.random() * 2, Math.sin(a) * r + cz * p.speed * 0.85, 0.3 + Math.random() * 0.4);
    }
  }

  private emit = 0;

  update(p: Player, dt: number, lead: number, over: boolean) {
    const f = this.track.frame(p.s + 0.7, this.f), w = this.track.weights;
    const rx = Math.cos(f.heading), rz = Math.sin(f.heading), fx = Math.sin(f.heading), fz = -Math.cos(f.heading);
    const x = f.x + rx * p.lateral, z = f.z + rz * p.lateral;
    if (!p.airborne && p.speed > 6) {
      this.emit += dt * (14 + Math.abs(p.latV) * 9);
      while (this.emit > 1) {
        this.emit--;
        const side = Math.random() - 0.5 - p.latV * 0.05;
        this.spawn(x, f.y + 0.06, z, rx * side * 5 + fx * p.speed * 0.45, 0.8 + Math.random() * 1.4, rz * side * 5 + fz * p.speed * 0.45, 0.14 + Math.random() * 0.2);
      }
    }
    for (let i = 0; i < N; i++) {
      if (this.life[i * 2] <= 0) continue;
      this.life[i * 2] -= dt * 1.5;
      const drag = 1 - 1.6 * dt;
      for (let k = 0; k < 3; k++) {
        this.vel[i * 3 + k] *= drag;
        this.pos[i * 3 + k] += this.vel[i * 3 + k] * dt;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.life.needsUpdate = true;

    this.dustColor.value.setRGB(0, 0, 0);
    this.moteColor.value.setRGB(0, 0, 0);
    for (let b = 0; b < w.length; b++) {
      add(this.dustColor.value, this.pal.dust[b], w[b]);
      add(this.moteColor.value, this.pal.mote[b], w[b]);
    }
    this.snow.value = w[2];
    this.leafy.value = w[3] + w[5];
    this.ember.value = w[4];
    this.fall.value = 0.25 * (w[0] + w[1]) + 1.7 * w[2] + 0.9 * w[3] - 0.8 * w[4] + 0.75 * w[5] + 0.2 * w[6];

    this.blob.visible = !this.track.overGap(p.s);
    this.blob.position.set(x, f.y + 0.04, z);
    this.blob.rotation.set(-f.pitch, -f.heading, 0);
    const k = 1 / (1 + p.y * 0.25);
    this.blob.scale.set(0.42 * k, 1, 0.95 * k);

    const ease = 1 - Math.exp(-5 * dt), o = this.o;
    const cold = over ? 0.5 : Math.sqrt(Math.max(0, 1 - lead / CFG.sunset.danger));
    o.uCold.value += (cold - o.uCold.value) * ease;
    const sp = this.calm || over ? 0 : Math.max(0, (p.speed - 24) / 11);
    o.uSpeed.value += (sp - o.uSpeed.value) * ease;
    o.uFlash.value *= Math.exp(-6 * dt);
    o.uHurt.value *= Math.exp(-2.4 * dt);
    o.uDirt.value = Math.max(0, o.uDirt.value - dt * 0.32);
  }
}

function add(c: THREE.Color, d: THREE.Color, w: number) {
  c.r += d.r * w; c.g += d.g * w; c.b += d.b * w;
}
