import { readFileSync } from 'node:fs';
import { transformSync } from 'rolldown/utils';

// Le build et les tests évaluent les mêmes scripts dans l’ordre du HTML.
export function readClassicScript(path) {
  const source = readFileSync(path, 'utf8');
  if (!path.endsWith('.ts')) return source;
  const result = transformSync(path, source, { sourceType: 'script', target: 'es2020' });
  if (result.errors.length) throw new Error(result.errors.map(error => error.message).join('\n'));
  return result.code;
}
