import * as THREE from 'three';
import { noise2, smooth } from './rng';
import { GLSL, U } from './shading';

/** Gradient sky with sun, streak clouds and stars, plus a sculpted mountain range. */
export class Sky {
  readonly group = new THREE.Group();

  constructor() {
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(1500, 40, 24),
      new THREE.ShaderMaterial({
        uniforms: U, side: THREE.BackSide, depthWrite: false, depthTest: false,
        vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `varying vec3 vDir; ${GLSL}
          void main(){
            vec3 d = normalize(vDir);
            vec3 haze = hazeColor(d);
            float up = max(d.y, 0.);
            vec3 pink = mix(vec3(.80, .25, .22), vec3(.45, .19, .33), smoothstep(-.6, .7, d.z));
            vec3 c = mix(haze, pink, smoothstep(0., .22, up) * .75 * (1. - uNight));
            c = mix(c, uZenith * (1. - uNight * .85), smoothstep(.06, .62, up));
            c = mix(c, NIGHT * 1.6, uDusk * smoothstep(-.1, .9, d.z) * .8 * smoothstep(-.05, .2, up));
            float m = max(dot(d, uSun), 0.), day = (1. - uNight) * (1. - uCover);
            c += vec3(1., .42, .12) * (pow(m, 9.) * .2 + pow(m, 90.) * .8) * day;
            // Clouds: layered fbm, thin edges lit from below near the sun.
            vec2 cp = d.xz / (up + .16) * .085 + uTime * .0006;
            float n = texture2D(uNoise, cp * vec2(.7, 1.6)).r * .62 + texture2D(uNoise, cp * vec2(2.1, 4.2) + .3).r * .26 + texture2D(uNoise, cp * vec2(6., 10.) + .7).r * .12;
            float n2 = texture2D(uNoise, (cp + uSun.xz * .012) * vec2(.7, 1.6)).r * .62 + texture2D(uNoise, (cp + uSun.xz * .012) * vec2(2.1, 4.2) + .3).r * .38;
            float cl = smoothstep(.47, .72, n) * smoothstep(.02, .14, up) * (1. - smoothstep(.6, .98, up));
            float edge = clamp((n - n2) * 5. + .55, 0., 1.);
            vec3 lit = mix(vec3(.26, .17, .30), mix(vec3(.85, .42, .38), vec3(2.3, .95, .34), pow(m, 3.)), edge);
            c = mix(c, mix(lit, NIGHT * 2.5, max(uNight, uDusk * smoothstep(0., .9, d.z))), cl * .85);
            c += vec3(16., 9.5, 4.) * smoothstep(.99925, .99955, m) * day * (1. - cl * .8);
            vec2 sg = vec2(atan(d.x, d.z) * 60., d.y * 70.);
            float star = step(.985, fract(sin(dot(floor(sg), vec2(12.99, 78.23))) * 43758.5)) * smoothstep(.35, .0, length(fract(sg) - .5));
            c += star * (uNight + uDusk * .5 * smoothstep(.2, .9, d.z)) * smoothstep(.08, .3, up) * (1. - cl);
            // Bad weather closes the sky with heavy moving clouds.
            float heavy = texture2D(uNoise, cp * vec2(.5, .9) + uTime * .002).r * .7 + texture2D(uNoise, cp * vec2(1.7, 2.6) + uTime * .003).r * .4;
            c = mix(c, haze * mix(1., .35 + heavy, smoothstep(.02, .3, up)), uCover * .93);
            // The moon looks out when an evening turns dark on its own.
            float mo = dot(d, normalize(vec3(-.3, .36, -.88))), bright = uNight * (1. - uCover) * (1. - cl * .7);
            c += (vec3(2.6, 2.7, 3.) * smoothstep(.99945, .9996, mo) * (.75 + .5 * texture2D(uNoise, d.xy * 9.).r) + vec3(.16, .2, .36) * pow(max(mo, 0.), 60.)) * bright;
            if (uBolt > .01) {
              float az = atan(d.x, -d.z) - uBoltAt, y = d.y * 9.;
              float bend = (texture2D(uNoise, vec2(y * .11, uBoltAt)).r - .5) * .22 + (texture2D(uNoise, vec2(y * .6, uBoltAt + .3)).r - .5) * .07;
              c += vec3(5., 6., 9.) * uBolt * smoothstep(.007, .0, abs(az - bend)) * step(0., d.y) * smoothstep(.55, .35, d.y);
              c += vec3(.5, .6, 1.) * uBolt * exp(-abs(az) * 3.) * (.3 + heavy);
            }
            gl_FragColor = vec4(c, 1.);
            #include <colorspace_fragment>
          }`,
      }),
    );
    sky.renderOrder = -20;
    sky.frustumCulled = false;
    this.group.add(sky, this.mountains(), this.birds());
  }

  /** One displaced ring; rows run from far to near so it needs no depth buffer. */
  private mountains() {
    const N = 300, M = 34, pos = new Float32Array((N + 1) * (M + 1) * 3), index: number[] = [];
    for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
      const a = ((i % N) / N) * Math.PI * 2, r = 1420 - (j / M) * 640, x = Math.cos(a) * r, z = Math.sin(a) * r;
      let h = 0, amp = 1, fr = 0.0036;
      for (let o = 0; o < 5; o++) {
        const v = 1 - Math.abs(noise2(x * fr + o * 17, z * fr + 9));
        h += v * v * amp;
        amp *= 0.47; fr *= 2.1;
      }
      const k = 1 - j / M, y = -330 + smooth(0, 0.55, k) * 215 + (h - 0.55) * (90 + 190 * smooth(0.1, 0.8, k));
      pos.set([x, y, z], (j * (N + 1) + i) * 3);
    }
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i, b = a + N + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: U, side: THREE.DoubleSide, depthWrite: false, depthTest: false,
      vertexShader: 'varying vec3 vP, vN; void main(){ vP = position; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 vP, vN; ${GLSL}
        void main(){
          vec3 d = normalize(vP), haze = hazeColor(d), n = normalize(vN);
          n *= sign(n.y + 1e-5);
          vec4 t = texture2D(uNoise, vP.xz * .0062), t2 = texture2D(uNoise, vec2(vP.x + vP.z, vP.y * 2.) * .009);
          n = normalize(n + vec3(t.r - .5, 0., t2.r - .5) * .9);
          float snow = smoothstep(.45, .7, n.y + (t2.r - .5) * .5) * smoothstep(-40., 60., vP.y + (t.r - .5) * 90.);
          vec3 al = mix(vec3(.13, .10, .11) * (.6 + t2.r), vec3(.72, .75, .86), snow);
          float sun = max(dot(n, normalize(uSun + vec3(0., .25, 0.))), 0.);
          vec3 c = al * (vec3(3.4, 1.55, .75) * sun * (1. - uCover * .8) + uZenith * 1.5 + .05);
          c = mix(c, NIGHT, max(uNight, uDusk * smoothstep(0., .8, d.z)) * .93);
          float r = length(vP.xz), hz = smoothstep(500., 1500., r) * .55 + .2;
          float mist = 1. - smoothstep(-150., 25., vP.y + (t.r - .5) * 40.);
          c = mix(c, haze, clamp(max(max(hz, mist), uCover * .9), 0., 1.));
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }`,
    }));
    mesh.renderOrder = -19;
    mesh.frustumCulled = false;
    return mesh;
  }

  /** Two loose flocks crossing the evening sky. */
  private birds() {
    const pos: number[] = [], wing: number[] = [], home: number[] = [];
    for (let i = 0; i < 26; i++) {
      const f = i < 15 ? 0 : 1, k = f ? i - 15 : i, side = k % 2 ? 1 : -1, row = Math.ceil(k / 2), j = () => (Math.random() - 0.5) * 3;
      const c = [row * 4.2 * side + j(), j() * 0.6, row * 3.4 + j(), f];
      for (const s of [-1, 1]) for (const [x, z, w] of [[0, -0.35, 0], [0, 0.4, 0], [1.5, 0.15, 1]]) {
        pos.push(x * s, 0, z);
        wing.push(w, i * 1.7);
        home.push(...c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('wing', new THREE.Float32BufferAttribute(wing, 2));
    g.setAttribute('home', new THREE.Float32BufferAttribute(home, 4));
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: U, side: THREE.DoubleSide, transparent: true, depthWrite: false,
      vertexShader: `attribute vec2 wing; attribute vec4 home; uniform float uTime; varying vec3 vD;
        void main(){
          float beat = sin(uTime * (7. + home.w) + wing.y) * smoothstep(-.3, .5, sin(uTime * .5 + wing.y * .3));
          vec3 p = position + vec3(0., wing.x * (beat * .9 + .15), 0.) + home.xyz + vec3(sin(uTime * .6 + wing.y), cos(uTime * .5 + wing.y * 2.), 0.) * .8;
          float a = home.w * 2.4 + uTime * (.021 - home.w * .036), dir = home.w > .5 ? 1. : -1.;
          // Fly along a wide circle around the rider.
          float turn = a + (dir > 0. ? 1.5708 : -1.5708);
          p.xz = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * p.xz;
          p += vec3(sin(a) * 210., 62. + home.w * 26., -cos(a) * 210.); vD = p;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: `varying vec3 vD; ${GLSL}
        void main(){ gl_FragColor = vec4(mix(vec3(.03, .025, .04), hazeColor(normalize(vD)), .25), 1. - uNight * .8);
        #include <colorspace_fragment>
        }`,
    }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    return mesh;
  }

  follow(p: THREE.Vector3) { this.group.position.copy(p); }
}
