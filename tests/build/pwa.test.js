import { test, expect } from 'vitest';
import { build } from 'vite';
import { runInNewContext } from 'node:vm';

test('le site construit se déploie sous /Patrimoine/ avec toutes les ressources hors ligne', async () => {
  const result = await build({ logLevel: 'silent', build: { write: false } });
  const files = new Map(result.output.map(asset => [asset.fileName, asset.source]));
  const read = name => Buffer.from(files.get(name)).toString('utf8');
  const page = read('mon-patrimoine.html');
  const scope = new URL('https://example.test/Patrimoine/');
  const shell = runInNewContext(read('sw.js') + '\nSHELL', { self: { addEventListener() {} } });
  const manifest = JSON.parse(read('manifest.json'));
  const references = [...page.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="([^"]+)"/g)].map(match => match[1]);
  expect(references).toContain('mon-patrimoine.js');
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
