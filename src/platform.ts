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

export const platform = {
  firstFrame() { yt?.game.firstFrameReady(); },
  ready() { yt?.game.gameReady(); },
  audioEnabled: () => (yt ? yt.system.isAudioEnabled() : true),
  onAudio(cb: (v: boolean) => void) { yt?.system.onAudioEnabledChange(cb); },
  onPause(pause: () => void, resume: () => void) {
    if (yt) {
      yt.system.onPause(pause);
      yt.system.onResume(resume);
    } else document.addEventListener('visibilitychange', () => (document.hidden ? pause() : resume()));
  },
  async language(): Promise<string> {
    if (!yt) return navigator.language;
    try { return await yt.system.getLanguage(); } catch { return 'en'; }
  },
  /** Throws when the stored state could not be read. */
  load: async (): Promise<string | null> => (yt ? yt.game.loadData() : localStorage.getItem(KEY)),
  async save(data: string) {
    try { if (yt) await yt.game.saveData(data); else localStorage.setItem(KEY, data); } catch { /* the state stays in memory */ }
  },
  async sendScore(value: number) {
    try { await yt?.engagement.sendScore({ value: Math.floor(value) }); } catch { /* best effort */ }
  },
};
