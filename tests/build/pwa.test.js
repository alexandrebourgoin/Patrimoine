import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { build, createServer } from 'vite';
import { runInNewContext } from 'node:vm';

function checkStartupPages(page, index) {
  const head = page.split('</head>')[0];
  const inline = [...head.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]);
  const preboot = inline.find(code => code.includes('patrimoine-settings'));
  expect(preboot).toBeDefined();

  function start(settings, matchMedia = () => ({ matches: true })) {
    const attributes = new Map();
    const classes = new Set();
    const events = {};
    const storage = new Map([['patrimoine-settings', settings], ['patrimoine-bglog', '["précédent"]']]);
    const window = { matchMedia, addEventListener: (event, fn) => { events[event] = fn; } };
    const document = {
      hidden: false,
      addEventListener: (event, fn) => { events[event] = fn; },
      documentElement: {
        setAttribute: (key, value) => attributes.set(key, value),
        classList: { add: key => classes.add(key), contains: key => classes.has(key), toggle: (key, on) => on ? classes.add(key) : classes.delete(key) },
      },
    };
    runInNewContext(preboot, { window, document, localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) } });
    return { theme: attributes.get('data-theme'), classes, events, storage, document };
  }
  for (const theme of ['sable', 'emeraude', 'graphite']) expect(start(JSON.stringify({ theme })).theme).toBe(theme);
  const locked = start('{"theme":"auto","lockEnabled":true,"lockHash":"fictif"}');
  expect(locked.theme).toBe('dark');
  expect(locked.classes.has('locked')).toBe(true);
  locked.events.blur();
  expect(locked.classes.has('bgshield')).toBe(true);
  locked.events.focus();
  expect(locked.classes.has('bgshield')).toBe(false);
  locked.document.hidden = true;
  locked.events.visibilitychange();
  expect(locked.classes.has('bgshield')).toBe(true);
  const history = JSON.parse(locked.storage.get('patrimoine-bglog'));
  expect(history[0]).toBe('précédent');
  expect(history.at(-1)).toContain('visibilitychange  hidden=true  voile=true');
  const disabled = start('{"theme":"light","bgPrivacy":false}');
  disabled.events.pagehide();
  expect(disabled.classes.size).toBe(0);
  expect(disabled.theme).toBeUndefined();
  expect(start('{').theme).toBeUndefined();
  const unavailableTheme = start('{}', () => { throw new Error('Préférence indisponible'); });
  unavailableTheme.events.blur();
  expect(unavailableTheme.classes.has('bgshield')).toBe(true);

  const redirect = [...index.matchAll(/<script>([\s\S]*?)<\/script>/g)].find(([, code]) => code.includes('location.replace'));
  expect(redirect).toBeDefined();
  let target;
  runInNewContext(redirect[1], { window: { location: { replace: url => { target = url; } } } });
  expect(target).toBe('mon-patrimoine.html');
  expect(index).toContain('content="0;url=mon-patrimoine.html"');
}

test('le serveur de développement injecte les scripts avant le premier affichage', async () => {
  const server = await createServer({ logLevel: 'silent', server: { middlewareMode: true, watch: null, hmr: false } });
  try {
    const pages = await Promise.all(['mon-patrimoine.html', 'index.html'].map(file =>
      server.transformIndexHtml('/' + file, readFileSync('src/' + file, 'utf8'))));
    checkStartupPages(...pages);
    const harness = await server.transformIndexHtml('/tests/tests.html', '<html><head></head><body></body></html>');
    expect(harness).not.toContain('patrimoine-settings');
  } finally {
    await server.close();
  }
});

test('le site construit se déploie sous /Patrimoine/ avec toutes les ressources hors ligne', async () => {
  const result = await build({ logLevel: 'silent', build: { write: false } });
  const files = new Map(result.output.map(asset => [asset.fileName, asset.source]));
  const read = name => Buffer.from(files.get(name)).toString('utf8');
  const page = read('mon-patrimoine.html');
  checkStartupPages(page, read('index.html'));
  const scope = new URL('https://example.test/Patrimoine/');
  const shell = runInNewContext(read('sw.js') + '\nSHELL', { self: { addEventListener() {} } });
  const manifest = JSON.parse(read('manifest.json'));
  const references = [...page.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="([^"]+)"/g)].map(match => match[1]);
  const scripts = [...page.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map(match => match[1]);
  expect(scripts).toHaveLength(1);
  expect(scripts[0]).toMatch(/^\.\/assets\/patrimoine-[a-f0-9]{16}\.js$/);
  const marker = read('mon-patrimoine.js');
  const version = marker.match(/APP_VERSION = '(\d+\.\d+\.(\d+))'/);
  const cache = runInNewContext(read('sw.js') + '\nCACHE', { self: { addEventListener() {} } });
  expect(cache).toMatch(new RegExp('^patrimoine-v' + version[2] + '-[a-f0-9]{16}$'));
  expect(marker).toContain("APP_CACHE = '" + cache + "'");
  expect(page).toContain('data-app-cache="' + cache + '"');
  expect(new Set(shell)).toEqual(new Set([...files.keys()].filter(name => name !== 'sw.js').map(name => './' + name)));
  for (const ref of [...shell, ...references, manifest.start_url, ...manifest.icons.map(icon => icon.src)]) {
    const url = new URL(ref, scope);
    if (url.origin !== scope.origin) continue;
    expect(url.pathname.startsWith(scope.pathname), ref).toBe(true);
    const name = url.pathname.slice(scope.pathname.length);
    expect(files.has(name), ref).toBe(true);
    expect(shell, ref).toContain('./' + name);
  }
  expect(page).not.toContain('PATRIMOINE_DEV');
  expect([...files.keys()]).not.toContain('proxy-worker.js');
});
