import { CFG } from './config';

/** One pointer drives everything; the keyboard mirrors it. On touch screens the left side is a joystick. */
export class Input {
  axis = 0;
  /** Held long enough in the air to turn the bike. */
  flip = false;
  /** Chosen turn: 0 any, 1 back, 2 front, -3 left, 3 right. */
  dir = 0;
  /** `key` tells Space or Enter from a touch. */
  onTap: (key: boolean) => void = () => {};
  onGesture: () => void = () => {};
  onMute: () => void = () => {};
  onPause: () => void = () => {};
  onEscape: () => void = () => {};
  /** The joystick took hold at x, y (or let go) and leans by -1..1. */
  onStick: (held: boolean, x: number, y: number, lean: number) => void = () => {};
  private drag = 0;
  private airborne = false;
  private stickId = -1; private stickX = 0; private stickY = 0; private lean = 0;
  private steerId = -1;
  private flipId = -1;
  private lastX = 0;
  private flipKey = '';
  private heldFor = -1;
  private swiped = false;
  private x0 = 0; private y0 = 0;
  private taps = 0;
  private keys = new Set<string>();

  constructor(el: HTMLElement) {
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      this.onGesture();
      this.onTap(false);
      if (e.pointerType === 'touch' && this.stickId < 0 && e.clientX < innerWidth * CFG.stick.zoneX && e.clientY > innerHeight * CFG.stick.zoneY) {
        this.stickId = e.pointerId;
        this.stickX = e.clientX;
        this.stickY = e.clientY;
        this.onStick(true, this.stickX, this.stickY, this.lean = 0);
        try { el.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
        return;
      }
      // Only a press that begins in the air can start a flip.
      if (this.airborne && this.flipId < 0) {
        this.flipId = e.pointerId;
        this.x0 = e.clientX;
        this.y0 = e.clientY;
        this.press(0);
      }
      if (this.steerId < 0) { this.steerId = e.pointerId; this.lastX = e.clientX; }
      try { el.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.stickId) {
        const r = CFG.stick.travel, d = e.clientX - this.stickX;
        // The base follows a thumb that slid too far, so turning back answers at once.
        if (Math.abs(d) > r) this.stickX += d - Math.sign(d) * r;
        this.lean = Math.max(-1, Math.min(1, d / r));
        this.onStick(true, this.stickX, this.stickY, this.lean);
        return;
      }
      if (e.pointerId === this.flipId && !this.flip) this.swipe(e.clientX - this.x0, e.clientY - this.y0);
      if (e.pointerId !== this.steerId) return;
      // A swipe picks a trick, it does not steer.
      if (e.pointerId === this.flipId && (this.swiped || !this.flip)) { this.lastX = e.clientX; return; }
      const span = CFG.steer.dragFraction * Math.min(innerWidth, innerHeight);
      this.drag += (e.clientX - this.lastX) / span;
      this.lastX = e.clientX;
    });
    const up = (e: PointerEvent) => {
      if (e.pointerId === this.stickId) this.dropStick();
      if (e.pointerId === this.steerId) this.steerId = -1;
      if (e.pointerId === this.flipId) { this.flipId = -1; this.lift(); }
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());

    addEventListener('keydown', (e) => {
      // Never prevented: the browser needs Esc to leave the full screen.
      if (e.code === 'Escape' && !e.repeat) this.onEscape();
      if (e.code === 'Escape' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^(Arrow|Space)/.test(e.code) && !(e.target instanceof HTMLButtonElement)) e.preventDefault();
      if (e.repeat) return;
      this.onGesture();
      // A focused button takes its own keys.
      if (e.target instanceof HTMLButtonElement) return;
      this.keys.add(e.code);
      if (e.code === 'KeyM') this.onMute();
      if (e.code === 'KeyP') this.onPause();
      if (e.code === 'Space' || e.code === 'Enter') this.onTap(true);
      if (/^(Space|ArrowUp|ArrowDown|KeyW|KeyS)$/.test(e.code) && this.airborne && !this.flipKey) {
        this.flipKey = e.code;
        this.press(/Up|W/.test(e.code) ? 1 : /Down|KeyS/.test(e.code) ? 2 : Math.sign(this.side) * 3);
      }
    });
    addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === this.flipKey) { this.flipKey = ''; this.lift(); }
    });
    addEventListener('blur', () => this.release());
  }

  private get side() {
    const k = this.keys;
    return (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
  }

  /** Joystick lean without the dead middle, finer near the centre. */
  private get stick() {
    const a = Math.max(0, (Math.abs(this.lean) - CFG.stick.dead) / (1 - CFG.stick.dead));
    return Math.sign(this.lean) * a * (0.5 + 0.5 * a);
  }

  private dropStick() {
    this.stickId = -1;
    this.onStick(false, 0, 0, this.lean = 0);
  }

  private press(dir: number) {
    if (this.heldFor >= 0) return;
    this.heldFor = 0;
    this.dir = dir;
    this.swiped = false;
  }

  private swipe(dx: number, dy: number) {
    const min = Math.max(10, CFG.tricks.swipe * Math.min(innerWidth, innerHeight));
    if (Math.max(Math.abs(dx), Math.abs(dy)) < min) return;
    this.dir = Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) * 3 : dy < 0 ? 1 : 2;
    this.swiped = this.flip = true;
  }

  private lift() {
    if (this.flipId >= 0 || this.flipKey) return;
    if (this.heldFor >= 0 && !this.flip && this.airborne) this.taps = 1;
    this.heldFor = -1;
    this.flip = false;
  }

  /** True once per quick tap in the air. */
  takeTap() { const t = this.taps > 0; this.taps = 0; return t; }

  release() {
    this.dropStick();
    this.keys.clear();
    this.flipKey = '';
    this.flipId = this.steerId = -1;
    this.axis = this.drag = this.taps = 0;
    this.heldFor = -1;
    this.flip = false;
  }

  update(dt: number) {
    const want = this.side || this.stick;
    if (this.heldFor >= 0 && (this.heldFor += dt) >= CFG.flip.holdDelay) this.flip = true;
    const step = dt / CFG.steer.keyRamp;
    this.axis += Math.max(-step, Math.min(step, want - this.axis));
  }

  /** Accumulated drag as a fraction of full track width. */
  takeDrag() { const d = this.drag; this.drag = 0; return d; }
  takeoff() { this.airborne = true; }
  land() {
    this.airborne = false;
    this.flipId = -1;
    this.flipKey = '';
    this.heldFor = -1;
    this.taps = 0;
    this.flip = false;
  }
}
