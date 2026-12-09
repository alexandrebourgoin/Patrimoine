import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const source = new URL('./src/', import.meta.url);
const sourcePath = name => fileURLToPath(new URL(name, source));

// Les scripts classiques partagent leurs globales et le service worker connaît leurs URL.
// Les futurs modules ES pourront être ajoutés avec <script type="module">.
function classicScripts() {
  return {
    name: 'patrimoine-classic-scripts',
    apply: 'build',
    buildStart() {
      const html = readFileSync(sourcePath('mon-patrimoine.html'), 'utf8');
      const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(match => match[1]);
      for (const fileName of [...scripts, 'sw.js']) {
        const file = sourcePath(fileName);
        this.addWatchFile(file);
        this.emitFile({ type: 'asset', fileName, source: readFileSync(file) });
      }
    },
    transformIndexHtml: {
      order: 'pre',
      handler: html => html.replaceAll('<script src="', '<script vite-ignore src="'),
    },
  };
}

export default defineConfig({
  root: sourcePath('.'),
  base: './',
  plugins: [
    classicScripts(),
    {
      name: 'patrimoine-dev',
      apply: 'serve',
      transformIndexHtml: () => [
        { tag: 'script', children: 'window.PATRIMOINE_DEV = true;', injectTo: 'head-prepend' },
      ],
    },
  ],
  build: {
    outDir: fileURLToPath(new URL('./dist/', import.meta.url)),
    emptyOutDir: true,
    assetsInlineLimit: 0,
    rolldownOptions: {
      input: [sourcePath('index.html'), sourcePath('mon-patrimoine.html')],
      output: { assetFileNames: '[name][extname]' },
    },
  },
});
