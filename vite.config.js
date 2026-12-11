import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readClassicScript } from './scripts/read-classic-script.js';
import { minify } from 'rolldown/utils';
import { defineConfig, normalizePath } from 'vite';

const source = new URL('./src/', import.meta.url);
const sourcePath = name => fileURLToPath(new URL(name, source));
const appPage = 'mon-patrimoine.html';
const versionFile = 'version.ts';

// Ces deux scripts classiques s'exécutent pendant le parsing, sans requête réseau.
function inlineStartupScripts() {
  const pages = new Map([
    [normalizePath(sourcePath(appPage)), 'preboot.ts'],
    [normalizePath(sourcePath('index.html')), 'redirect.ts'],
  ]);
  const sources = new Set([...pages.values()].map(name => normalizePath(sourcePath(name))));
  return {
    name: 'patrimoine-inline-startup',
    buildStart() {
      for (const path of sources) this.addWatchFile(path);
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html, context) {
        const script = pages.get(normalizePath(context.filename));
        if (!script) return;
        const marker = '<script data-inline="./' + script + '"></script>';
        if (!html.includes(marker)) throw new Error('Script de démarrage introuvable : ' + script);
        return html.replace(marker, () => '<script>' + readClassicScript(sourcePath(script)) + '</script>');
      },
    },
    handleHotUpdate({ file, server }) {
      if (sources.has(normalizePath(file))) {
        server.ws.send({ type: 'full-reload' });
        return [];
      }
    },
  };
}

// Le HTML fixe l'ordre d'exécution. Les gestionnaires de l'interface appellent
// aussi des fonctions par leur nom global : le minificateur doit les conserver.
function bundlePwa() {
  let version;
  let probe;
  return {
    name: 'patrimoine-pwa',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml: {
      order: 'pre',
      async handler(html, context) {
        if (context.path !== '/' + appPage) return;
        const tags = /<script src="([^"]+)"><\/script>/g;
        const scripts = [...html.matchAll(tags)];
        const inputs = scripts.map(([, name]) => {
          const path = sourcePath(name);
          this.addWatchFile(path);
          return readClassicScript(path);
        });
        probe = readFileSync(sourcePath(versionFile), 'utf8').trim();
        version = /^const APP_VERSION = '(\d+\.\d+\.\d+)';$/.exec(probe)?.[1];
        if (!version || !scripts.length) throw new Error('Version ou scripts de la PWA introuvables.');
        const result = await minify('patrimoine.js', inputs.join('\n;\n'), {
          module: false,
          compress: { unused: false, target: 'es2020' },
          mangle: { toplevel: false },
        });
        if (result.errors.length) throw new Error(result.errors.map(error => error.message).join('\n'));
        const hash = createHash('sha256').update(result.code).digest('hex').slice(0, 16);
        const fileName = 'assets/patrimoine-' + hash + '.js';
        this.emitFile({ type: 'asset', fileName, source: result.code });
        // Les anciennes installations sondent cette URL et lisent APP_VERSION en clair.
        this.emitFile({ type: 'asset', fileName: 'mon-patrimoine.js', source: probe });
        return html.replace(tags, (tag, name, offset) => offset === scripts[0].index
          ? '<script vite-ignore src="./' + fileName + '"></script>' : '');
      },
    },
    generateBundle: {
      order: 'post',
      handler(options, bundle) {
        const workerPath = sourcePath('sw.ts');
        this.addWatchFile(workerPath);
        const worker = readClassicScript(workerPath);
        const files = Object.keys(bundle).sort();
        const digest = createHash('sha256').update(worker);
        for (const name of files) {
          const file = bundle[name];
          digest.update(name).update('\0').update(file.type === 'chunk' ? file.code : file.source).update('\0');
        }
        // Deux builds différents peuvent partager le même numéro de version.
        const cache = 'patrimoine-v' + version.split('.')[2] + '-' + digest.digest('hex').slice(0, 16);
        bundle[appPage].source = bundle[appPage].source.replace('<html ', '<html data-app-cache="' + cache + '" ');
        bundle['mon-patrimoine.js'].source = probe + "\n// APP_CACHE = '" + cache + "'\n";
        const shell = files.map(name => './' + name);
        const config = 'const CACHE = ' + JSON.stringify(cache) + ';\nconst SHELL = ' + JSON.stringify(shell) + ';\n';
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: config + worker });
      },
    },
  };
}

export default defineConfig({
  root: sourcePath('.'),
  base: './',
  plugins: [
    inlineStartupScripts(),
    bundlePwa(),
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
