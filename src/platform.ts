// Thin wrapper over the YouTube Playables SDK with a local fallback.
interface Ytgame {
  IN_PLAYABLES_ENV: boolean;
  game: { firstFrameReady(): void; gameReady(): void; loadData(): Promise<string>; saveData(d: string): Promise<void> };
  engagement: { sendScore(s: { value: number }): Promise<void> };
  system: {
    getLanguage(): Promise<string>; isAudioEnabled(): boolean;
    onAudioEnabledChange(cb: (v: boolean) => void): void; onPause(cb: () => void): void; onResume(cb: () => void): void;
  };
}

const KEY = 'sunset-race';
const sdk = (globalThis as { ytgame?: Ytgame }).ytgame;
const yt = sdk?.IN_PLAYABLES_ENV ? sdk : undefined;
// The Playables build leaves out what YouTube forbids: browser storage, page visibility, browser language.
const WEB = import.meta.env.MODE !== 'playables';

export const platform = {
  /** YouTube owns the mute button, so the game hides its own. */
  ownMute: WEB && !yt,
  firstFrame() { yt?.game.firstFrameReady(); },
  ready() { yt?.game.gameReady(); },
  audioEnabled: () => (yt ? yt.system.isAudioEnabled() : true),
  onAudio(cb: (v: boolean) => void) { yt?.system.onAudioEnabledChange(cb); },
  onPause(pause: () => void, resume: () => void) {
    if (yt) {
      yt.system.onPause(pause);
      yt.system.onResume(resume);
    } else if (WEB) document.addEventListener('visibilitychange', () => (document.hidden ? pause() : resume()));
  },
  async language(): Promise<string> {
    if (!yt) return WEB ? navigator.language : 'en';
    try { return await yt.system.getLanguage(); } catch { return 'en'; }
  },
  /** Throws when the stored state could not be read. */
  load: async (): Promise<string | null> => (yt ? yt.game.loadData() : WEB ? localStorage.getItem(KEY) : null),
  /** False when the state only stayed in memory. */
  async save(data: string): Promise<boolean> {
    try { if (yt) await yt.game.saveData(data); else if (WEB) localStorage.setItem(KEY, data); return true; } catch { return false; }
  },
  async sendScore(value: number) {
    try { await yt?.engagement.sendScore({ value: Math.floor(value) }); } catch { /* best effort */ }
  },
};
