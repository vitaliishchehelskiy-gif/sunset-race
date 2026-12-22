import * as THREE from 'three';
import { U } from './shading';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

/** HDR pipeline: bloom, sun shafts, speed blur, filmic tone mapping. */
export class Post {
  private scene!: THREE.WebGLRenderTarget;
  private a!: THREE.WebGLRenderTarget; private b!: THREE.WebGLRenderTarget;
  private c!: THREE.WebGLRenderTarget; private d!: THREE.WebGLRenderTarget;
  private rays!: THREE.WebGLRenderTarget;
  private ao!: THREE.WebGLRenderTarget;
  private aoRaw!: THREE.WebGLRenderTarget;
  private depth = { value: null as THREE.Texture | null };
  private aoT = { value: null as THREE.Texture | null };
  private aoOn = { value: 0 };
  private lens = { value: new THREE.Vector4(1, 1, 0.08, 1700) };
  private aspect = { value: 1 };
  private occlude: THREE.ShaderMaterial;
  private even: THREE.ShaderMaterial;
  /** Soft contact shadows in corners and under things. */
  corners = true;
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private world = new THREE.Scene();
  private cam = new THREE.Camera();
  private sun = new THREE.Vector3();
  private tex = { value: null as THREE.Texture | null };
  private dir = { value: new THREE.Vector2() };
  private sunUv = { value: new THREE.Vector2() };
  private sunOn = { value: 0 };
  private speed = { value: 0 };
  private fxOn = { value: 1 };
  private bloomA = { value: null as THREE.Texture | null };
  private bloomB = { value: null as THREE.Texture | null };
  private raysT = { value: null as THREE.Texture | null };
  private bright: THREE.ShaderMaterial; private blur: THREE.ShaderMaterial;
  private shafts: THREE.ShaderMaterial; private out: THREE.ShaderMaterial;
  effects = true;
  /** Water on the glasses, 0..1. */
  readonly drops = { value: 0 };

  /** Old GPUs cannot draw into float buffers; they lose some glow but still work. */
  private type: THREE.TextureDataType;

  constructor(private r: THREE.WebGLRenderer) {
    this.type = r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float') ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const mat = (uniforms: Record<string, THREE.IUniform>, fragmentShader: string) =>
      new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: 'varying vec2 vUv;' + fragmentShader, depthTest: false, depthWrite: false });
    this.bright = mat({ t: this.tex }, `uniform sampler2D t; void main(){
      vec3 c = min(texture2D(t, vUv).rgb, vec3(12.)); float l = max(c.r, max(c.g, c.b));
      gl_FragColor = vec4(c * smoothstep(.85, 2.2, l), 1.); }`);
    this.blur = mat({ t: this.tex, d: this.dir }, `uniform sampler2D t; uniform vec2 d; void main(){
      vec3 c = texture2D(t, vUv).rgb * .227;
      c += (texture2D(t, vUv + d * 1.385).rgb + texture2D(t, vUv - d * 1.385).rgb) * .316;
      c += (texture2D(t, vUv + d * 3.231).rgb + texture2D(t, vUv - d * 3.231).rgb) * .0703;
      gl_FragColor = vec4(c, 1.); }`);
    this.shafts = mat({ t: this.tex, sun: this.sunUv }, `uniform sampler2D t; uniform vec2 sun;
      void main(){ vec2 p = vUv, s = (sun - vUv) / 26. * .85; vec3 c = vec3(0.); float w = 1.;
        p += s * fract(sin(dot(vUv, vec2(12.99, 78.23))) * 43758.5);
        for (int i = 0; i < 26; i++){ vec3 k = min(texture2D(t, clamp(p, 0., 1.)).rgb, vec3(3.)); c += k * smoothstep(.75, 1.5, k.r) * w; w *= .95; p += s; }
        gl_FragColor = vec4(c / 26., 1.); }`);
    // Half-resolution ambient occlusion from the depth buffer.
    this.occlude = mat({ z: this.depth, lens: this.lens }, `uniform highp sampler2D z; uniform vec4 lens;
      float lin(vec2 u){ float d = textureLod(z, u, 0.).r; return lens.z * lens.w / (lens.w - d * (lens.w - lens.z)); }
      vec3 pos(vec2 u){ float d = lin(u); return vec3((u * 2. - 1.) * lens.xy * d, -d); }
      void main(){
        vec3 p = pos(vUv); float d = -p.z;
        if (d > 90.) { gl_FragColor = vec4(1.); return; }
        vec3 n = normalize(cross(dFdx(p), dFdy(p)));
        vec2 px = mod(gl_FragCoord.xy, 4.);
        float a = (px.x + px.y * 4.) * 2.399, occ = 0., rad = d < 1.6 ? .09 : .75;
        for (int i = 0; i < 7; i++) {
          float k = (float(i) + .6) / 7.; a += 2.399;
          vec2 o = vec2(cos(a), sin(a)) * k * min(rad / (d * lens.xy * 2.), vec2(.12));
          vec3 v = pos(vUv + o) - p; float l = length(v);
          occ += max(dot(n, v) / (l + .001) - .12, 0.) * smoothstep(rad * 2., rad * .4, l);
        }
        float ao = clamp(1. - occ / 7. * 2.1, 0., 1.);
        gl_FragColor = vec4(mix(ao, 1., smoothstep(25., 90., d)));
      }`);
    // The sample pattern repeats every 4 pixels, so a 4x4 box removes its grain completely.
    this.even = mat({ t: this.tex }, `uniform sampler2D t; void main(){ vec2 e = 1. / vec2(textureSize(t, 0));
      gl_FragColor = (texture2D(t, vUv - e * .5) + texture2D(t, vUv + e * 1.5) + texture2D(t, vUv + e * vec2(-.5, 1.5)) + texture2D(t, vUv + e * vec2(1.5, -.5))) * .25; }`);
    this.out = mat({
      ao: this.aoT, aoOn: this.aoOn, aspect: this.aspect, sun: this.sunUv,
      t: this.tex, ba: this.bloomA, bb: this.bloomB, ry: this.raysT, sunOn: this.sunOn, speed: this.speed, fx: this.fxOn, time: U.uTime, night: U.uNight, drops: this.drops,
    }, `uniform sampler2D t, ba, bb, ry; uniform sampler2D ao; uniform vec2 sun; uniform float drops, sunOn, speed, fx, time, night, aoOn, aspect;
      float disc(vec2 p, float r, float s){ return smoothstep(r, r * s, length(p)); }
      vec3 aces(vec3 x){ return clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), 0., 1.); }
      float h2(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      void main(){
        vec2 q = vUv - .5; float r = length(q);
        // Every drop is a tiny lens: it shows the world upside down, dries or runs down.
        vec2 uv = vUv; float shine = 0.;
        if (drops > .01) for (int k = 0; k < 3; k++) {
          float fk = float(k), n = 6. + fk * 4.5; vec2 g = vec2(vUv.x * aspect, vUv.y) * n;
          float col = floor(g.x); g.y += h2(vec2(col, fk)) * 7. + time * (k == 0 ? .16 : .05) * (.4 + h2(vec2(col, fk + 4.)));
          vec2 id = vec2(col, floor(g.y)), f = fract(g) - .5;
          float a = h2(id + fk), life = fract(time * (.22 + .2 * a) + a * 7.);
          vec2 at = (vec2(h2(id + 3.1), h2(id + 7.7)) - .5) * .55, p = f - at;
          float rad = (.1 + .15 * a) * smoothstep(0., .06, life), d = length(p * vec2(1.15, .9));
          float m = smoothstep(rad, rad * .45, d) * smoothstep(1., .6, life) * step(1. - drops * .62, h2(id + 11.3));
          uv -= p / n * m * vec2(1. / aspect, 1.) * 1.9;
          shine += m * (smoothstep(rad * .5, 0., length(p - vec2(-.3, .35) * rad)) * .5 - smoothstep(rad * .4, rad * .9, d) * .16);
        }
        vec3 c = texture2D(t, clamp(uv, .002, .998)).rgb;
        c *= 1. + shine;
        float k = speed * smoothstep(.22, .75, r) * smoothstep(.22, .45, vUv.y) * .05;
        if (k > .0005) { for (int i = 1; i < 7; i++) c += texture2D(t, vUv - q * k * float(i) / 3.).rgb; c /= 7.; }
        if (aoOn > .5) {
          float o = texture2D(ao, vUv).r, b = dot(c, vec3(.33));
          // Bright, sunlit surfaces keep their light.
          c *= mix(vec3(o) + (1. - o) * vec3(.10, .07, .06), vec3(1.), smoothstep(1.2, 3.5, b) * .8);
        }
        if (fx > .5 && sunOn > 0.) {
          // Ghosts of the sun in the glass, gone as soon as something covers it.
          vec2 as = vec2(aspect, 1.), ax = (.5 - sun);
          float vis = sunOn * smoothstep(2., 6., texture2D(ba, clamp(sun, .01, .99)).r) * step(abs(sun.x - .5), .52) * step(abs(sun.y - .5), .52);
          if (vis > .01) {
            vec2 g1 = (vUv - .5 - ax * .5) * as, g2 = (vUv - .5 - ax * .95) * as, g3 = (vUv - .5 + ax * .35) * as;
            c += vis * (vec3(.9, .35, .12) * disc(g1, .055, .75) * .05 + vec3(.25, .5, .9) * disc(g2, .1, .85) * .035 + vec3(.5, .9, .4) * disc(g3, .028, .5) * .06);
            vec2 st = (vUv - sun) * as;
            c += vis * vec3(1., .55, .25) * exp(-abs(st.y) * 130.) * exp(-abs(st.x) * 2.6) * .3;
          }
        }
        if (fx > .5) c += texture2D(ba, vUv).rgb * .3 + texture2D(bb, vUv).rgb * .38 + texture2D(ry, vUv).rgb * vec3(1., .78, .58) * sunOn * .34;
        // Bright light bleaches towards white like on film.
        c *= .8; float hi = dot(c, vec3(.3, .59, .11)); c = mix(c, vec3(hi), clamp(hi * .3, 0., .55) + .06);
        c = aces(c);
        float l = dot(c, vec3(.3, .59, .11));
        c = mix(vec3(l), c, .98);
        c = mix(c, c * vec3(.94, .98, 1.1), (1. - smoothstep(0., .4, l)) * .5);
        c *= 1. - .3 * smoothstep(.35, .85, r);
        gl_FragColor = vec4(max(c, 0.), 1.);
        #include <colorspace_fragment>
        // Film grain after gamma, or it turns into coarse noise on dark surfaces.
        gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy + fract(time) * 61., vec2(12.99, 78.23))) * 43758.5) - .5) * .01;
      }`);
    this.world.add(this.quad);
    this.quad.frustumCulled = false;
  }

  resize(w: number, h: number, samples: number) {
    for (const t of [this.scene, this.a, this.b, this.c, this.d, this.rays, this.ao, this.aoRaw]) t?.dispose();
    const rt = (k: number, s = 0, depth = false) => new THREE.WebGLRenderTarget(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)), { type: this.type, samples: s, depthBuffer: depth });
    this.scene = rt(1, samples, true);
    if (this.corners && samples) {
      this.scene.depthTexture = new THREE.DepthTexture(this.scene.width, this.scene.height, THREE.UnsignedIntType);
      this.depth.value = this.scene.depthTexture;
    }
    this.ao = rt(this.corners ? 0.4 : 0.01);
    this.aoRaw = rt(this.corners ? 0.4 : 0.01);
    this.aspect.value = w / Math.max(1, h);
    this.a = rt(0.25); this.b = rt(0.25);
    this.c = rt(0.09); this.d = rt(0.09);
    this.rays = rt(0.25);
  }

  private pass(m: THREE.ShaderMaterial, src: THREE.Texture, dst: THREE.WebGLRenderTarget | null) {
    this.tex.value = src;
    this.quad.material = m;
    this.r.setRenderTarget(dst);
    this.r.render(this.world, this.cam);
  }

  private soften(src: THREE.WebGLRenderTarget, tmp: THREE.WebGLRenderTarget, n: number) {
    for (let i = 1; i <= n; i++) {
      this.dir.value.set(i / src.width, 0);
      this.pass(this.blur, src.texture, tmp);
      this.dir.value.set(0, i / src.height);
      this.pass(this.blur, tmp.texture, src);
    }
  }

  /** Build every shader now, so rain or a waterfall does not freeze the first frame it appears in. */
  warm(scene: THREE.Scene, cam: THREE.Camera) {
    this.r.setRenderTarget(this.scene);
    this.r.compile(scene, cam);
    this.r.setRenderTarget(null);
  }

  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, speed: number) {
    this.r.setRenderTarget(this.scene);
    this.r.render(scene, cam);
    this.aoOn.value = this.corners && this.scene.depthTexture ? 1 : 0;
    if (this.aoOn.value) {
      const p = cam.projectionMatrix.elements;
      this.lens.value.set(1 / p[0], 1 / p[5], cam.near, cam.far);
      this.pass(this.occlude, this.scene.texture, this.aoRaw);
      this.pass(this.even, this.aoRaw.texture, this.ao);
      this.aoT.value = this.ao.texture;
    }
    this.fxOn.value = this.effects ? 1 : 0;
    this.speed.value = speed;
    if (this.effects) {
      this.pass(this.bright, this.scene.texture, this.a);
      this.soften(this.a, this.b, 2);
      this.dir.value.set(1 / this.c.width, 0);
      this.pass(this.blur, this.a.texture, this.c);
      this.soften(this.c, this.d, 2);
      const s = this.sun.copy(U.uSun.value).multiplyScalar(1000).add(cam.position).project(cam);
      const front = U.uSun.value.dot(cam.getWorldDirection(DIR));
      const off = Math.max(Math.abs(s.x), Math.abs(s.y));
      this.sunOn.value = front > 0.1 ? Math.max(0, Math.min(1, 1.9 - off)) * (1 - U.uNight.value) : 0;
      this.sunUv.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5);
      if (this.sunOn.value > 0) this.pass(this.shafts, this.scene.texture, this.rays);
      this.bloomA.value = this.a.texture;
      this.bloomB.value = this.c.texture;
      this.raysT.value = this.rays.texture;
    }
    this.pass(this.out, this.scene.texture, null);
  }
}
const DIR = new THREE.Vector3();
