// Thin wrapper over the YouTube Playables SDK and the Playgama Bridge with a local fallback.
interface Ytgame {
  IN_PLAYABLES_ENV: boolean;
  game: { firstFrameReady(): void; gameReady(): void; loadData(): Promise<string>; saveData(d: string): Promise<void> };
  engagement: { sendScore(s: { value: number }): Promise<void> };
  system: {
    getLanguage(): Promise<string>; isAudioEnabled(): boolean;
    onAudioEnabledChange(cb: (v: boolean) => void): void; onPause(cb: () => void): void; onResume(cb: () => void): void;
  };
}
type Message = 'game_ready' | 'level_started' | 'level_completed' | 'level_paused' | 'level_resumed';
interface Bridge {
  initialize(): Promise<void>;
  setGameLoadingProgress(percent: number): void;
  EVENT_NAME: Record<'AUDIO_STATE_CHANGED' | 'PAUSE_STATE_CHANGED' | 'INTERSTITIAL_STATE_CHANGED', string>;
  platform: { language: string; isAudioEnabled: boolean; isPaused: boolean; sendMessage(m: Message): Promise<unknown>; on(event: string, cb: (v: boolean) => void): void };
  device: { type: 'mobile' | 'tablet' | 'desktop' | 'tv' };
  storage: { get(key: string, parse: boolean): Promise<unknown>; set(key: string, value: string): Promise<void> };
  advertisement: { isInterstitialSupported: boolean; showInterstitial(placement: string): void; on(event: string, cb: (state: 'loading' | 'opened' | 'closed' | 'failed') => void): void };
}

const KEY = 'sunset-race';
export const PLAYGAMA = import.meta.env.MODE === 'playgama';
// The Playables and Playgama builds leave out what is forbidden there: browser storage, page visibility, browser language.
const WEB = !PLAYGAMA && import.meta.env.MODE !== 'playables';
const sdk = PLAYGAMA ? undefined : (globalThis as { ytgame?: Ytgame }).ytgame;
const yt = sdk?.IN_PLAYABLES_ENV ? sdk : undefined;
/** Set once the Bridge is ready: its parts do not exist before. */
let bridge: Bridge | undefined;
const tell = (m: Message) => { void bridge?.platform.sendMessage(m)?.catch(() => { /* best effort */ }); };
/** What waits for the advertisement to end. */
let after: (() => void) | null = null, opened = false;
function resume() { const f = after; after = null; f?.(); }
/** Only Playgama needs it, and before anything else of the game. */
export async function connect() {
  const b = (globalThis as { bridge?: Bridge }).bridge;
  if (!b) return;
  try { await b.initialize(); } catch { return; /* the game still works on its own */ }
  bridge = b;
  b.advertisement.on(b.EVENT_NAME.INTERSTITIAL_STATE_CHANGED, (state) => {
    opened = state === 'opened';
    if (state === 'closed' || state === 'failed') resume();
  });
}

export const platform = {
  /** YouTube owns the mute button, so the game hides its own. */
  ownMute: (WEB || PLAYGAMA) && !yt,
  /** Playgama leaves Esc to the browser. */
  ownEscape: !PLAYGAMA,
  /** Undefined where only the browser can tell. */
  get touch() { return bridge ? bridge.device.type === 'mobile' || bridge.device.type === 'tablet' : undefined; },
  firstFrame() { yt?.game.firstFrameReady(); },
  /** Share of the loading done, 0..1. */
  progress(v: number) { bridge?.setGameLoadingProgress(Math.round(v * 100)); },
  ready() { yt?.game.gameReady(); platform.progress(1); tell('game_ready'); },
  started() { tell('level_started'); },
  completed() { tell('level_completed'); },
  held(v: boolean) { tell(v ? 'level_paused' : 'level_resumed'); },
  audioEnabled: () => (yt ? yt.system.isAudioEnabled() : bridge ? bridge.platform.isAudioEnabled : true),
  onAudio(cb: (v: boolean) => void) {
    yt?.system.onAudioEnabledChange(cb);
    bridge?.platform.on(bridge.EVENT_NAME.AUDIO_STATE_CHANGED, cb);
  },
  onPause(pause: () => void, resume: () => void) {
    if (yt) {
      yt.system.onPause(pause);
      yt.system.onResume(resume);
    } else if (bridge) {
      bridge.platform.on(bridge.EVENT_NAME.PAUSE_STATE_CHANGED, (v) => (v ? pause() : resume()));
      if (bridge.platform.isPaused) pause();
    } else if (WEB) document.addEventListener('visibilitychange', () => (document.hidden ? pause() : resume()));
  },
  /** An advertisement between two runs, then `next`. The Bridge decides whether it is time for one. */
  interlude(next: () => void) {
    if (!bridge?.advertisement.isInterstitialSupported) { next(); return; }
    if (after) return;
    after = next;
    // An advertisement that never answers must not hold the player.
    setTimeout(() => { if (after === next && !opened) resume(); }, 4000);
    try { bridge.advertisement.showInterstitial('run_finished'); } catch { resume(); }
  },
  async language(): Promise<string> {
    if (bridge) return /^ru/i.test(bridge.platform.language) ? 'ru' : 'en';
    if (!yt) return WEB ? navigator.language : 'en';
    try { return await yt.system.getLanguage(); } catch { return 'en'; }
  },
  /** Throws when the stored state could not be read. */
  async load(): Promise<string | null> {
    if (bridge) return (await bridge.storage.get(KEY, false)) as string | null;
    return yt ? yt.game.loadData() : WEB ? localStorage.getItem(KEY) : null;
  },
  /** False when the state only stayed in memory. */
  async save(data: string): Promise<boolean> {
    try {
      if (bridge) await bridge.storage.set(KEY, data);
      else if (yt) await yt.game.saveData(data);
      else if (WEB) localStorage.setItem(KEY, data);
      return true;
    } catch { return false; }
  },
  async sendScore(value: number) {
    try { await yt?.engagement.sendScore({ value: Math.floor(value) }); } catch { /* best effort */ }
  },
};
