import { describe, it, expect, vi } from 'vitest';
import { parseHTML } from './mini-dom.js';

// Le mini-DOM sert de socle aux tests des écrans : on vérifie ici ses propres règles.
describe('mini-dom', () => {
  const root = parseHTML('<div id="a" class="x y" data-k-v="1"><span class="y">un &amp; deux</span><svg><path d="M1 1"/></svg><div class="tx" data-txidx="3"><b class="del" data-txidx="3">x</b></div><input id="i" value="5"></div><p>fin</p>');
  it('sélecteurs : #id, .classe, [attr], [attr=val], balise, composé, liste, descendant', () => {
    expect(root.querySelector('#a').dataset.kV).toBe('1');
    expect(root.querySelectorAll('.y')).toHaveLength(2);
    expect(root.querySelectorAll('[data-txidx]')).toHaveLength(2);
    expect(root.querySelectorAll('[data-txidx="3"]')).toHaveLength(2);
    expect(root.querySelector('span.y').textContent).toBe('un & deux');
    expect(root.querySelectorAll('#a, p')).toHaveLength(2);
    expect(root.querySelectorAll('#a .del')).toHaveLength(1);
    expect(root.querySelector('#absent')).toBeNull();
  });
  it('balises auto-fermantes et void ne capturent pas la suite', () => {
    expect(root.querySelector('p').textContent).toBe('fin');
    expect(root.querySelector('#i').value).toBe('5');
  });
  it('événements : remontent (délégation), closest, stopPropagation', () => {
    const fn = vi.fn(e => { expect(e.target.closest('.del')).toBeTruthy(); });
    root.querySelector('.tx').addEventListener('click', fn);
    root.querySelector('.del').click();
    expect(fn).toHaveBeenCalledTimes(1);
    const stop = vi.fn(e => e.stopPropagation());
    root.querySelector('.del').addEventListener('click', stop);
    root.querySelector('.del').click();
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it('classList, className et innerHTML (reparsé : les anciens enfants et leurs écouteurs disparaissent)', () => {
    const el = root.querySelector('#a'); el.classList.toggle('z'); expect(el.classList.contains('z')).toBe(true);
    el.className = 'n1 n2'; expect(el.classList.contains('x')).toBe(false); expect(el.classList.contains('n2')).toBe(true);
    const old = el.querySelector('.tx'); old.addEventListener('click', () => {});
    el.innerHTML = '<i class="neuf">un</i>';
    expect(el.innerHTML).toBe('<i class="neuf">un</i>');
    expect(el.querySelector('.tx')).toBeNull();
    expect(el.querySelector('.neuf').parent).toBe(el);
  });
  it('appendChild et remove', () => {
    const el = parseHTML('<div id="box"></div>').querySelector('#box');
    const c = parseHTML('<b id="c"></b>').querySelector('#c');
    el.appendChild(c); expect(el.querySelector('#c')).toBe(c);
    c.remove(); expect(el.querySelector('#c')).toBeNull();
  });
  it('sélecteurs d attribut *=, ^=, $= et gestionnaires on<type> (el.onclick = …)', () => {
    const el = parseHTML('<div id="r"><p style="display:flex;flex-wrap:wrap" class="k"></p><p style="color:red"></p></div>');
    expect(el.querySelectorAll('[style*="flex-wrap"]')).toHaveLength(1);
    expect(el.querySelectorAll('p[style^="color"]')).toHaveLength(1);
    expect(el.querySelectorAll('[style$="wrap"]')).toHaveLength(1);
    expect(el.querySelectorAll('[style*="nope"]')).toHaveLength(0);
    const seen = []; el.querySelector('#r').onclick = e => seen.push(e.target.tag);
    el.querySelector('.k').click();
    expect(seen).toEqual(['p']);
  });
});
