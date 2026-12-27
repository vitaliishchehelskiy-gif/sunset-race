import { CFG } from './config';
import { platform } from './platform';

/** `sum` quests add up during a run, `peak` quests remember the best value reached. */
export const QUESTS = {
  back: [1, 3, 5], tricks: [4, 8, 14], clean: [300, 600, 1000], near: [3, 6, 10], orbs: [20, 45, 80],
  mega: [1, 2, 3], combo: [1, 3, 5], flow: [3, 4, 5], dist: [600, 1000, 1500], risky: [1, 2, 3],
} as const;
export type QuestId = keyof typeof QUESTS;
export interface Quest { id: QuestId; level: number; have: number; done: boolean }

export type Slot = 'bike' | 'paint' | 'wheel' | 'bar' | 'glove' | 'jacket' | 'shoe';
/** Prices by position; the first item of every slot is free. Saves keep positions, so new items go to the end. */
export const PRICES: Record<Slot, number[]> = {
  bike: [0, 150, 250, 400, 700, 500, 900, 800, 1000, 1400, 1800], paint: [0, 100, 100, 150, 150, 250, 400, 600, 600], wheel: [0, 120, 180, 300, 400, 350, 900],
  bar: [0, 150, 250, 400, 700, 200, 600, 450], glove: [0, 150, 250, 400, 700, 200, 300], jacket: [0, 150, 200, 250, 350, 500], shoe: [0, 100, 200, 250, 300, 500],
};
export const SLOTS = Object.keys(PRICES) as Slot[];

const IDS = Object.keys(QUESTS) as QuestId[];
const whole = (v: unknown) => (Number.isSafeInteger(v) && (v as number) > 0 ? (v as number) : 0);
export const today = () => { const d = new Date(); return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); };

/** Everything that outlives a run: record, coins, quests, garage. */
export class Progress {
  best = 0; coins = 0; finished = 0;
  owned = new Set<string>(SLOTS.map((s) => s + 0));
  use = Object.fromEntries(SLOTS.map((s) => [s, 0])) as Record<Slot, number>;
  day = 0; dayBest = 0;
  quests: Quest[] = [];
  /** Coins earned in the current run. */
  earned = 0;
  onDone: (q: Quest, reward: number) => void = () => {};
  private loaded = false;
  private saved = '';

  constructor() { this.renew(); }

  /** Start of a run: finished quests give way to new ones, the rest start over. */
  renew() {
    this.earned = 0;
    this.quests = this.quests.filter((q) => !q.done);
    for (const q of this.quests) q.have = 0;
    this.fill();
  }
  private fill() {
    while (this.quests.length < 3) {
      const free = IDS.filter((id) => !this.quests.some((q) => q.id === id)), top = Math.min(2, Math.floor(this.finished / 4));
      this.quests.push({ id: free[Math.floor(Math.random() * free.length)], level: Math.floor(Math.random() * (top + 1)), have: 0, done: false });
    }
  }

  goal(q: Quest) { return QUESTS[q.id][q.level]; }
  add(id: QuestId, n = 1) { const q = this.find(id); if (q) this.set(q, q.have + n); }
  peak(id: QuestId, v: number) { const q = this.find(id); if (q && v > q.have) this.set(q, Math.floor(v)); }
  private find(id: QuestId) { return this.quests.find((q) => q.id === id && !q.done); }
  private set(q: Quest, v: number) {
    q.have = Math.min(v, this.goal(q));
    if (q.have < this.goal(q)) return;
    q.done = true;
    this.finished++;
    const reward = CFG.coins.quest[q.level];
    this.pay(reward);
    this.onDone(q, reward);
    // The reward is announced at once, so it must survive leaving in the middle of a run.
    void this.save();
  }
  private pay(n: number) { this.coins += n; this.earned += n; }

  /** End of a run; returns true for a new record. */
  finish(score: number, meters: number, daily: boolean) {
    this.pay(Math.floor(meters / CFG.coins.metres));
    if (daily) {
      if (this.day !== today()) { this.day = today(); this.dayBest = 0; }
      this.dayBest = Math.max(this.dayBest, score);
    }
    const record = score > this.best;
    if (record) this.best = score;
    void this.save();
    return record;
  }

  /** Development helper: raise the balance to at least `n`. */
  topUp(n: number) { this.coins = Math.max(this.coins, whole(n)); void this.save(); }

  /** Balance as shown to the player. */
  get purse() { return CFG.coins.endless ? '∞' : String(this.coins); }
  affords(price: number) { return CFG.coins.endless || this.coins >= price; }

  /** Put an item on, buying it first when needed; false when there are not enough coins. */
  pick(slot: Slot, i: number) {
    const id = slot + i;
    if (!this.owned.has(id)) {
      if (!this.affords(PRICES[slot][i])) return false;
      if (!CFG.coins.endless) this.coins -= PRICES[slot][i];
      this.owned.add(id);
    }
    this.use[slot] = i;
    void this.save();
    return true;
  }

  /** Read the stored state and join it with whatever happened before it arrived. */
  async load() {
    let raw: string | null | undefined;
    try { raw = await platform.load(); } catch { return; }
    if (this.loaded) return;
    this.loaded = true;
    let d: Record<string, unknown> = {};
    try { const v: unknown = JSON.parse(raw || '{}'); if (v && typeof v === 'object') d = v as Record<string, unknown>; } catch { /* damaged: start clean */ }
    this.best = Math.max(this.best, whole(d.best));
    this.coins += whole(d.coins);
    this.finished += whole(d.finished);
    if (Array.isArray(d.owned)) for (const slot of SLOTS) PRICES[slot].forEach((_, i) => { if ((d.owned as unknown[]).includes(slot + i)) this.owned.add(slot + i); });
    const use = (d.use ?? {}) as Record<string, unknown>;
    for (const slot of SLOTS) { const i = whole(use[slot]); if (this.owned.has(slot + i)) this.use[slot] = i; }
    if (whole(d.day) === today()) { this.day = today(); this.dayBest = Math.max(this.dayBest, whole(d.dayBest)); }
    const list = (Array.isArray(d.quests) ? d.quests : []) as { id: QuestId; level: number }[];
    const good = list.filter((q, i) => q && IDS.includes(q.id) && [0, 1, 2].includes(q.level) && list.findIndex((o) => o?.id === q.id) === i);
    // A quest already moving in this run is not swapped under the rider's wheels.
    if (good.length && this.quests.every((q) => !q.have && !q.done)) {
      this.quests = good.slice(0, 3).map((q) => ({ id: q.id, level: q.level, have: 0, done: false }));
      this.fill();
    }
  }

  /** Last chance before the platform may close the game; never starts a read. */
  flush() { if (this.loaded) void this.save(); }

  async save() {
    // Never overwrite a cloud save that could not be read.
    if (!this.loaded) await this.load();
    if (!this.loaded) return;
    const { best, coins, finished, use, day, dayBest } = this;
    const data = JSON.stringify({ best, coins, finished, use, day, dayBest, owned: [...this.owned], quests: this.quests.filter((q) => !q.done).map(({ id, level }) => ({ id, level })) });
    if (data !== this.saved && await platform.save(data)) this.saved = data;
  }
}
