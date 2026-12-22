import * as THREE from 'three';
import { foliageAtlas, noiseTextures } from './textures';

// Uniforms shared by every material: one light mood for the whole world.
const tex = noiseTextures();
export const U = {
  uTime: { value: 0 },
  uShadowZ: { value: 1e4 },
  uSun: { value: new THREE.Vector3(0.35, 0.2, -0.9).normalize() },
  uHorizon: { value: new THREE.Color('#ffb36b') },
  uZenith: { value: new THREE.Color('#3b4c8a') },
  uNight: { value: 0 },
  uDusk: { value: 0 },
  uHaze: { value: 235 },
  uRealShadows: { value: 1 },
  uRain: { value: 0 }, uCover: { value: 0 }, uBolt: { value: 0 }, uBoltAt: { value: 0 },
  uNoise: { value: tex.noise },
  uSlope: { value: tex.slope },
};
const atlas = foliageAtlas();

export const GLSL = /* glsl */ `
uniform float uTime, uShadowZ, uNight, uDusk, uHaze, uRain, uCover, uBolt, uBoltAt;
uniform vec3 uSun, uHorizon, uZenith;
uniform sampler2D uNoise, uSlope;
const vec3 NIGHT = vec3(0.011, 0.017, 0.063);
// Haze colour for a view direction; the sky uses the same one, so terrain melts into it.
vec3 hazeColor(vec3 dir){
  float toSun = max(dot(normalize(dir.xz + 1e-4), normalize(uSun.xz)), 0.);
  vec3 cool = mix(uHorizon, uZenith, .5) * .62;
  vec3 c = mix(cool, uHorizon, smoothstep(0., .9, toSun));
  c += vec3(.34, .19, .09) * pow(toSun, 14.);
  c = mix(c, dot(c, vec3(.3, .55, .15)) * vec3(.74, .84, 1.), uCover * .82);
  float back = smoothstep(-.1, .8, normalize(dir.xz + 1e-4).y);
  c = mix(c, NIGHT * 3., back * uDusk * .85);
  return mix(c, NIGHT * 2., uNight) + vec3(.5, .6, .95) * uBolt * .55;
}
vec3 worldGrade(vec3 c, vec3 wp){
  float edge = uShadowZ + sin(wp.x * .35) * .8 + sin(wp.x * .11 + 1.) * 2.2;
  float sh = smoothstep(edge - .5, edge + .5, wp.z);
  float lum = dot(c, vec3(.3, .55, .15));
  c = mix(c, lum * vec3(.10, .15, .40) + c * .03 + vec3(.002,.003,.012), sh);
  c += vec3(1.6, .5, .1) * exp(-pow((wp.z - edge + 1.1) / 1.1, 2.)) * (1. - uNight) * .6;
  vec3 v = wp - cameraPosition;
  float d = length(v);
  float f = 1. - exp(-pow(d / uHaze, 1.7));
  vec3 haze = hazeColor(v / max(d, .001));
  return mix(c, mix(haze, NIGHT * 3., sh * .8), f);
}
`;

type Variant = 'plain' | 'leaf' | 'rock' | 'wood' | 'ground';

const VERT: Record<Variant, [string, string]> = {
  plain: ['', ''],
  wood: ['varying vec3 vOP;', 'vOP = position;'],
  rock: ['varying vec3 vOP, vON;', 'vOP = position; vON = normal;'],
  ground: [
    'attribute vec3 aRoad; attribute vec4 aGround, aMat; attribute float aLane; varying vec3 vRoad, vWN; varying vec4 vG, vMat; varying float vLane;',
    'vRoad = aRoad; vG = aGround; vMat = aMat; vWN = normal; vLane = aLane;',
  ],
  leaf: ['', `
    #ifdef USE_INSTANCING
      float ph = instanceMatrix[3].x * .7 + instanceMatrix[3].z * .5;
      float bend = position.y * .02;
      transformed.x += (sin(uTime * 1.7 + ph) + sin(uTime * 4.3 + ph + position.y * 2.) * .35) * bend;
      transformed.z += cos(uTime * 1.4 + ph) * bend * .7;
    #endif`],
};

// Surface detail: fills diffuseColor and a height value used for bump mapping.
const SURFACE: Record<Variant, string> = {
  plain: '',
  leaf: '',
  rock: `
    vec3 bw = pow(abs(normalize(vON)), vec3(4.)); bw /= bw.x + bw.y + bw.z;
    vec4 r1 = texture2D(uNoise, vOP.zy * .31) * bw.x + texture2D(uNoise, vOP.xz * .31) * bw.y + texture2D(uNoise, vOP.xy * .31) * bw.z;
    vec4 r2 = texture2D(uNoise, vOP.zy * 1.3) * bw.x + texture2D(uNoise, vOP.xz * 1.3) * bw.y + texture2D(uNoise, vOP.xy * 1.3) * bw.z;
    H = r1.r * .8 + r2.r * .35 + smoothstep(0., .35, r1.a) * .1;
    diffuseColor.rgb *= (.5 + .85 * r1.r) * (.75 + .5 * r2.r) * mix(.85, 1., smoothstep(0., .3, r1.a));
    bump = .11;`,
  wood: `
    vec4 w1 = texture2D(uNoise, vec2(vOP.x * .35, (vOP.y + vOP.z * .7) * 1.3));
    vec4 w2 = texture2D(uNoise, vec2(vOP.x * 1.1, (vOP.z - vOP.y * .6) * 4.1));
    H = w1.r * .5 + w2.b * .4;
    diffuseColor.rgb *= (.55 + .8 * w1.r) * (.7 + .55 * w2.b);
    bump = .02;`,
  ground: `
    float dist = length(vWP - cameraPosition), l = abs(vG.y) < abs(vLane) ? vG.y : vLane, s = vG.w;
    vec2 P = vWP.xz;
    vec4 n1 = texture2D(uNoise, P * .21), n2 = texture2D(uNoise, P * .83 + .3), n3 = texture2D(uNoise, P * .027);
    float steep = 1. - smoothstep(.62, .86, normalize(vWN).y);
    vec4 c1 = texture2D(uNoise, vec2(s * .07, vWP.y * .12)), c2 = texture2D(uNoise, vec2(s * .31, vWP.y * .42));
    float rm = 1. - smoothstep(3.7, 4.6, abs(l) + (n1.r - .5) * 1.7 + (n2.r - .5) * .7);
    rm *= smoothstep(-.6, -.1, vG.z);
    vec3 off = vColor.rgb;
    off *= .62 + .76 * mix(n1.r, c1.r, steep);
    off = mix(off, off * vec3(1.35, 1.12, .62), clamp((n3.r - .45) * 2., 0., 1.) * vMat.y);
    off *= mix(1., .45 + 1.1 * n2.b, vMat.y);
    // Bedding planes and cracks on bare rock.
    float band = texture2D(uNoise, vec2(.37 + n3.g * .02, vWP.y * .035 + n3.r * .12)).r;
    off *= mix(1., (.4 + 1.1 * band) * (.7 + .6 * c2.r), vMat.x * (.35 + .65 * steep));
    float peb = smoothstep(.45, .8, n2.g);
    float rut = exp(-pow((abs(l + (n3.g - .5) * .9) - 1.1) / .3, 2.));
    vec3 rd = vRoad * (.58 + .84 * n2.r) * (.8 + .4 * n1.r);
    rd = mix(rd, rd * 1.55 + .02, peb * .4 * smoothstep(.35, .65, n3.r + n1.r * .3) * (1. - vMat.z));
    rd *= 1. - .42 * rut;
    float tread = smoothstep(.2, .5, abs(fract(s * 5.5 + abs(l) * 3.) - .5)) * rut;
    H = mix(steep * (c1.r * 1.6 + c2.r * .8), -rut * .55 - tread * .12, rm);
    vec4 g1 = texture2D(uSlope, P * .21) * 2. - 1., g2 = texture2D(uSlope, P * .83 + .3) * 2. - 1.;
    slope = g1.xy * .5 + g2.xy * .4 + g2.zw * rm * .3 * smoothstep(.35, .65, n3.r + n1.r * .3) * (1. - vMat.z);
    slope *= (1. - steep * .8) * (1. - smoothstep(30., 100., dist));
    // Sharp gravel right under the wheels.
    float close = rm * (1. - smoothstep(3., 13., dist)) * (1. - vMat.z * .6);
    #ifndef LITE
    if (close > .01) {
      vec4 n4 = texture2D(uNoise, P * 2.6 + n1.rg * .15);
      rd *= mix(1., .72 + .5 * n4.r + .35 * smoothstep(.35, .8, n4.g), close);
      slope += (texture2D(uSlope, P * 2.6 + n1.rg * .15).zw * 2. - 1.) * close * .17;
    }
    #endif
    // Puddles collect in the ruts of soft ground, ice on snow.
    wet = smoothstep(.65 - uRain * .2, .76 - uRain * .08, n3.g * .25 + n1.r * .5 + texture2D(uNoise, P * .071 + .5).r * .42 + rut * .05) * rm * clamp(vMat.y + vMat.z * .55 + uRain * .8, 0., 1.) * (1. - smoothstep(40., 90., dist));
    rd *= 1. - .5 * smoothstep(0., .45, wet) * (1. - vMat.z * .7);
    // Rain darkens the earth and makes the puddles tremble.
    rd *= 1. - .3 * uRain; off *= 1. - .22 * uRain;
    slope *= 1. - .93 * wet;
    slope += (texture2D(uSlope, P * 1.9 + vec2(uTime * .9, -uTime * .7)).xy - .5) * uRain * wet * .14 * (1. - smoothstep(8., 30., dist));
    diffuseColor.rgb = mix(off, rd, rm);
    if (vG.z > .5 && abs(l) < 4.45) {
      float board = fract(s * 2.6), id = floor(s * 2.6);
      vec4 wd = texture2D(uNoise, vec2(l * .16 + id * .37, s * .9));
      diffuseColor.rgb = vec3(.30, .19, .115) * (.5 + .9 * wd.r) * (.75 + .5 * fract(id * .618)) * mix(.3, 1., smoothstep(0., .06, board) * smoothstep(1., .94, board));
      H = wd.r * .5 + smoothstep(0., .1, board) * smoothstep(1., .9, board) * .5;
      rm = 1.; slope *= .15; wet = 0.;
    }
    bump = mix(.13, .05, rm) * (1. - smoothstep(25., 90., dist));
    // Glowing cracks in the ash.
    float crack = (1. - smoothstep(.02, .16, n1.a)) * smoothstep(.42, .62, n3.r) * vMat.w * (1. - rm) * smoothstep(.84, .96, normalize(vWN).y) * (1. - smoothstep(30., 90., dist));
    lava = crack * vec3(5., 1.05, .12) * (.75 + .35 * sin(uTime * 1.3 + P.x * .4));`,
};

const LIGHT: Partial<Record<Variant, string>> = {
  ground: `
    // Long tree shadows beyond the reach of the shadow map.
    vec2 sd = normalize(uSun.xz);
    float across = dot(P, vec2(-sd.y, sd.x)), along = dot(P, sd);
    float st = texture2D(uNoise, vec2(across * .035, along * .0025)).r;
    float shade = smoothstep(.5, .6, st) * vG.x * mix(1., smoothstep(55., 85., dist), uRealShadows);
    reflectedLight.directDiffuse *= 1. - .75 * shade;
    float lit = clamp(reflectedLight.directDiffuse.r / (diffuseColor.r + .02) * 1.5, 0., 1.);
    vec3 sunV = normalize((viewMatrix * vec4(uSun, 0.)).xyz), hv = normalize(sunV + normalize(vViewPosition));
    float gl = pow(max(dot(normal, hv), 0.), 26.);
    reflectedLight.directDiffuse += vec3(1., .55, .26) * gl * lit * mix(.22, .75, vMat.z);
    #ifndef LITE
    float glint = step(.86, texture2D(uNoise, P * 5.3).g) * vMat.z * (1. - smoothstep(6., 26., dist));
    reflectedLight.directDiffuse += vec3(1.4, 1.1, .9) * glint * lit * .8;
    #endif
    if (wet > .01) {
      vec3 vd = normalize(vWP - cameraPosition), wn = normalize(vWN + vec3(slope.x, 0., slope.y) * .4), rr = reflect(vd, wn);
      rr.y = abs(rr.y);
      float fres = .05 + .95 * pow(1. - max(dot(-vd, wn), 0.), 4.);
      vec3 mir = mix(hazeColor(rr), uZenith, smoothstep(.05, .6, rr.y)) + vec3(5., 2.6, 1.1) * pow(max(dot(rr, uSun), 0.), 180.) * (1. - uNight);
      #ifndef LITE
      mir *= .55 + .45 * smoothstep(.25, .6, texture2D(uNoise, rr.xz / (rr.y + .3) * .35).r);
      #endif
      reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, mir, wet * fres);
    }
    reflectedLight.directDiffuse += lava;`,
  leaf: `
    // Sunlight glowing through needles and leaves.
    float thru = pow(max(dot(normalize(vWP - cameraPosition), uSun), 0.), 5.);
    reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.9, 1.0, .38) * thru * .5;`,
};

/** Falling streams, pools, spray and a faint rainbow; see waterfall() for the attribute. */
export const waterMaterial = () => new THREE.ShaderMaterial({
  uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: `attribute vec4 aW; uniform float uTime; varying vec2 vU; varying vec3 vWP; varying vec4 vK;
    void main(){
      vU = uv; vK = aW;
      vec4 w = modelMatrix * vec4(position, 1.);
      if (aW.x > 1.5 && aW.x < 2.5) {
        // Puffs swell, rise and drift away from the fall.
        float t = fract(uTime * (.16 + aW.y * .14) + aW.y * 7.);
        vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(0., 1., 0.);
        w.xyz += (r * uv.x + up * uv.y) * aW.z * (.45 + t * 1.1) + up * t * 2.8 + (modelMatrix * vec4(0., 0., t * 2.2, 0.)).xyz;
        vK.w = smoothstep(0., .2, t) * (1. - t);
      }
      vWP = w.xyz;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: `varying vec2 vU; varying vec3 vWP; varying vec4 vK; ${GLSL}
    void main(){
      vec3 white = mix(vec3(.92, .97, 1.02), uHorizon * 1.25, .3), deep = mix(vec3(.05, .2, .23), uZenith, .3), c; float a;
      if (vK.x < .5) {
        // Fall time grows with the root of the height: water speeds up and stretches on its way.
        float d = max(vU.y, 0.), q = sqrt(d + 1.) + min(vU.y, 0.) * .12, x = vU.x + vK.w * 1.7;
        float n1 = texture2D(uNoise, vec2(x * .16, q * .34 - uTime * .75)).r, n2 = texture2D(uNoise, vec2(x * .53 + .3, q * .5 - uTime * 1.1)).r, n3 = texture2D(uNoise, vec2(x * 1.5, q * .8 - uTime * 1.75)).r;
        float n = n1 * .42 + n2 * .36 + n3 * .22, down = smoothstep(0., 9., d);
        float foam = smoothstep(.56 - .16 * down, .74 - .14 * down, n);
        float side = min(vK.y, 1. - vK.y) * vK.z;
        c = mix(deep * 1.6 + white * .16, white * (.72 + .5 * n3), clamp(foam + down * .22, 0., 1.));
        // Light comes through the thin glassy lip.
        c += uHorizon * .3 * (1. - uNight) * (1. - smoothstep(0., 3., d));
        a = mix(.86, .3, down) + foam * .62;
        a -= (1. - smoothstep(.3, .46, n1 * .6 + n2 * .4)) * down * .5;
        a = clamp(a, 0., .96) * smoothstep(0., .8, side + (n2 - .45) * 1.5 * min(1., vK.z * .3));
        if (vK.w > .5 && vK.w < 1.5) a *= .62;
        if (vK.w > 1.5) a = max(a, .5 * smoothstep(.1, .7, side));
      } else if (vK.x < 1.5) {
        vec2 p = vU; float ax = abs(p.x);
        float n = texture2D(uNoise, p * vec2(.13, .1) - vec2(0., uTime * .09)).r * .55 + texture2D(uNoise, p * .37 + vec2(uTime * .05, -uTime * .16)).r * .45;
        if (vK.y > .5) {
          // A thin foamy wash on the road, right under the curtain.
          float edge = length(vec2(p.x / 6.4, p.y / (p.y > 0. ? 3.3 : 2.4)));
          c = white * (.75 + .4 * n);
          a = smoothstep(1., .25, edge + (n - .5) * .9) * (.35 + .55 * smoothstep(.42, .6, n));
        } else {
          vec2 sl = texture2D(uSlope, p * .16 - vec2(0., uTime * .07)).xy + texture2D(uSlope, p * .4 + uTime * .06).xy - 1.;
          vec3 v = normalize(vWP - cameraPosition), N = normalize(vec3(sl.x * .35, 1., sl.y * .35)), r = reflect(v, N);
          r.y = abs(r.y);
          float fres = .06 + .94 * pow(1. - max(dot(-v, N), 0.), 4.);
          c = mix(vec3(.045, .16, .17), mix(hazeColor(r), uZenith, smoothstep(.1, .7, r.y)) * .85, fres);
          c += vec3(3., 1.6, .7) * pow(max(dot(r, uSun), 0.), 90.) * (1. - uNight) * (1. - uCover);
          // Foam boils under the falls and rings run out from it.
          float hit = min(min(length(p - vec2(-12.6, 0.6)), length(p - vec2(13.2, 0.6))), length(vec2(max(ax - 5.5, 0.) * 1.2, p.y)));
          float boil = smoothstep(3.4, .2, hit + (n - .5) * 7.), ring = smoothstep(.55, .95, sin(hit * 3.2 - uTime * 4. + n * 6.)) * smoothstep(9., 2., hit) * .16;
          c = mix(c, white, clamp(boil + ring, 0., .95));
          a = .93 * smoothstep(14., 11.5, p.y + n * 2.) * smoothstep(21.7, 19., ax + n * 2.);
        }
      } else if (vK.x < 2.5) {
        float l = length(vU), n = texture2D(uNoise, vU * .16 + vK.y * 3. + uTime * .03).r;
        c = white;
        a = smoothstep(1., .1, l + (n - .5) * .9) * vK.w * .34;
      } else {
        // Rainbow in the spray, only by daylight.
        vec3 band = clamp(abs(fract((1. - vU.y) * .78 + vec3(0., .667, .333)) * 6. - 3.) - 1., 0., 1.);
        c = mix(vec3(.9), band, .6) * 1.1;
        a = sin(vU.y * 3.1416) * smoothstep(0., .25, vU.x) * smoothstep(1., .75, vU.x) * .075 * (1. - uNight) * (1. - uCover * .7);
      }
      c *= mix(1., .16, uNight);
      gl_FragColor = vec4(worldGrade(c, vWP), a);
      #include <colorspace_fragment>
    }`,
});

const patched: THREE.Material[] = [];
let lite = false;
/** Weak devices get shaders without the finest ground detail. */
export function setLite(v: boolean) {
  if (v === lite) return;
  lite = v;
  for (const m of patched) m.needsUpdate = true;
}

/** Patch a lit material with the sunset shadow, haze and procedural surface detail. */
export function patch<M extends THREE.Material>(m: M, variant: Variant): M {
  patched.push(m);
  m.customProgramCacheKey = () => 'world-' + variant + (lite ? '-lite' : '');
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    const [decl, body] = VERT[variant];
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWP; uniform float uTime; ${decl}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${body}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wp4 = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          wp4 = instanceMatrix * wp4;
        #endif
        vWP = (modelMatrix * wp4).xyz;`);
    let f = s.fragmentShader
      .replace('#include <common>', `#include <common>
        ${lite ? '#define LITE' : ''}
        varying vec3 vWP; uniform float uRealShadows; ${decl.replace(/attribute[^;]*;/g, '')}
        ${GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float H = 0., bump = 0., wet = 0.; vec3 lava = vec3(0.); vec2 slope = vec2(0.);
        ${SURFACE[variant]}`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        ${LIGHT[variant] ?? ''}`)
      .replace('#include <opaque_fragment>', `
        outgoingLight = worldGrade(outgoingLight, vWP);
        #include <opaque_fragment>`);
    if (SURFACE[variant]) f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
          vec3 r1b = cross(dpy, normal), r2b = cross(normal, dpx);
          float det = dot(dpx, r1b);
          normal = normalize(abs(det) * normal - bump * sign(det) * (dFdx(H) * r1b + dFdy(H) * r2b));
          normal = normalize(normal - (viewMatrix * vec4(slope.x, 0., slope.y, 0.)).xyz);
        }`);
    // Foliage cards keep their rounded normals on both faces.
    if (variant === 'leaf') f = f.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    s.fragmentShader = f;
  };
  return m;
}

export function worldMaterial(variant: Variant = 'plain', params: THREE.MeshLambertMaterialParameters = {}) {
  const leaf = variant === 'leaf' ? { map: atlas, alphaTest: 0.42, side: THREE.DoubleSide } : {};
  return patch(new THREE.MeshLambertMaterial({ vertexColors: true, ...leaf, ...params }), variant);
}
