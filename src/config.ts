// All tunable gameplay numbers live here.
export const CFG = {
  step: 1 / 60,
  speed: { start: 12, accel: 5, cruise: 25, max: 35, decay: 3, crash: 8 },
  jump: { velocity: 9, gravity: 20, rampLength: 4.5, rampHeight: 0.8 },
  mega: { velocity: 16.5, rampLength: 8, rampHeight: 1.7, chance: 0.4, landing: 85 },
  flip: { rate: 450, level: 300, multiBonus: 150, cleanDeg: 30, crashDeg: 70, holdDelay: 0.12 },
  // Points by trick id, see tricks.ts.
  tricks: { points: [200, 240, 220, 260, 80, 90, 130, 110, 120, 110, 190, 160, 100, 100, 130, 230, 120],
    // Seconds a pose takes, by trick id; a double turn takes `double` times longer.
    time: [0, 0, 0, 0, 0.68, 0.64, 0.68, 0.68, 0.7, 0.7, 0.8, 0.74, 0.7, 0.76, 0.76, 0.84, 0.72], double: 1.45,
    comboBonus: 100, poseDone: 0.75, swipe: 0.04,
  },
  landing: { boost: 6, boostTime: 2, boostRamp: 0.3 },
  nearMiss: { gap: 0.6, points: 50, boost: 2 },
  crash: { controlTime: 1.5, invulnerable: 2.3, bump: 0.3 },
  flow: { max: 5, perLevel: 3, timeout: 4 },
  steer: { dragFraction: 0.4, keyRamp: 0.15, keySpeed: 11, maxLateral: 11, response: 14, airFactor: 0.65 },
  // Touch joystick: the part of the screen it answers in, thumb travel in pixels, dead middle.
  stick: { zoneX: 0.45, zoneY: 0.3, travel: 46, dead: 0.1 },
  bike: { halfWidth: 0.35, halfLength: 0.5 },
  track: {
    segment: 100, ahead: 5, behind: 2, width: 8, step: 2.5,
    slopeMin: 12, slopeMax: 25, biomeLength: 450, biomeBlend: 60, setPieceAt: 210,
    minGap: 2.9, rowStart: 31, rowEnd: 21, rowEndAt: 1800, landing: 54,
  },
  movers: { deer: 6.2, boulder: 4.6, trigger: 44 },
  orb: { points: 20, push: 0.7, radius: 0.95 },
  sunset: { startLead: 120, base: 18, growth: 0.15, maxLead: 200, danger: 40 },
  camera: {
    eye: 1.62, pivot: 0.85, tilt: -5,
    minH: 55, wideH: 100, comfortV: 72, minV: 55, maxV: 90, flowFov: 2,
  },
  // `endless`: everything in the garage can be taken without spending coins.
  coins: { quest: [40, 70, 120], metres: 50, endless: false },
  weather: { blend: 60, clear: 0.34, haze: { rain: 0.62, fog: 0.27, storm: 0.55, night: 0.6 }, grip: 0.62 },
  fork: { at: 300, early: 40, length: 140, split: 36, chance: 0.75, danger: 6.6, calm: 11, wiggle: 2, dangerGap: 17, calmGap: 38, steep: 4 },
  places: { gap: 30, gapSpeed: 24, ridgeHalf: 2.2, fall: 1.05, fallTrigger: 1.75 },
  render: {
    // Pixels drawn per frame at most, by quality tier: keeps 4K screens and dense phone displays in check.
    pixels: [0.5e6, 1.1e6, 2.2e6, 3.8e6], maxDpr: 2, shadowMap: 2048, shadowRange: 58, minScale: 0.55, slowFrame: 1 / 45,
  },
} as const;
