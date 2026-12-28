// Recorded sounds for Playgama, which takes no sound synthesised in code. tools/sounds.py builds the files.
const LOOPS = ['wind', 'windB', 'rain', 'dirt', 'sand', 'snow', 'leaves', 'ash', 'scrape', 'planks', 'ratchet', 'hum'];
const SHOTS = ['land', 'land2', 'land3', 'body', 'body2', 'body3', 'jolt', 'jolt2', 'jolt3', 'stone', 'stone2', 'stone3', 'knock', 'clang', 'clang2', 'rattle', 'debris', 'cloth', 'kick', 'thunder', 'splash', 'bird', 'bird2', 'bird3', 'air', 'echoL', 'echoR', 'caveL', 'caveR'];
const STEMS = ['m0', 'm1', 'm2', 'm3', 'm4'];
/** `s69` is the piano key for MIDI note 69. */
export const SAMPLES = [...LOOPS, ...SHOTS, ...STEMS, ...[45, 53, 57, 69, 72, 76, 79].map((m) => 's' + m)];

/** Loops are wrapped in 0.1 s of themselves; starting in the middle of it hides the silence MP3 adds. */
export const LOOP_FROM = 0.06, LOOP_LENGTH = 6;

/** The band needs no highs, so half the rate saves half the memory. */
const context = (rate: number) => { try { return new OfflineAudioContext(1, 1, rate); } catch { return new OfflineAudioContext(1, 1, 44100); } };

/** Fetch and decode everything; a file that fails is handed over as silence. */
export async function loadSamples(store: (key: string, b: AudioBuffer) => void) {
  const full = context(44100), half = context(24000);
  await Promise.all(SAMPLES.map(async (key) => {
    const c = STEMS.includes(key) ? half : full;
    let b: AudioBuffer;
    try {
      const r = await fetch(`./sounds/${key}.mp3`);
      if (!r.ok) throw new Error(String(r.status));
      b = await c.decodeAudioData(await r.arrayBuffer());
    } catch { b = new AudioBuffer({ length: 7 * 24000, sampleRate: 24000 }); }
    store(key, b);
  }));
}
