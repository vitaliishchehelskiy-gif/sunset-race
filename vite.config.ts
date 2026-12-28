import { defineConfig, type Plugin } from 'vite';

/** Playgama wants its Bridge first in the head and the game started only after it. */
const playgama: Plugin = {
  name: 'playgama',
  // Nothing starts the synthesiser here, but the bundler still emits its worker.
  generateBundle(_, bundle) {
    for (const f in bundle) if (f.includes('foley.worker')) delete bundle[f];
  },
  transformIndexHtml: {
    order: 'pre',
    handler: (html) => {
      const swap = (from: string, to: string) => {
        if (!html.includes(from)) throw new Error(`index.html has no ${from}`);
        html = html.replace(from, to);
      };
      swap('<script src="https://www.youtube.com/game_api/v1"></script>\n', '');
      swap('<head>\n', '<head>\n<script src="https://bridge.playgama.com/v2/stable/playgama-bridge.js"></script>\n<style>.wait>*{display:none!important}</style>\n');
      swap('<title>Гонка с закатом</title>', '<title>Sunset Race</title>');
      swap('<body>', '<body class="wait">');
      swap('/src/main.ts', '/src/playgama.ts');
      return html;
    },
  },
};

export default defineConfig(({ mode }) => ({
  base: './',
  // The Bridge config and the recorded sounds.
  publicDir: mode === 'playgama' ? 'playgama' : false,
  plugins: mode === 'playgama' ? [playgama] : [],
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
}));
