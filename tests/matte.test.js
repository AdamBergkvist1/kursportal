// node --test tests/  — matte.js: radoperationer, matriser, KaTeX och stegformat
const test = require('node:test');
const assert = require('node:assert');
global.katex = require('../sida/vendor/katex/katex.min.js');
const M = require('../sida/matte.js');

test('radop tolkar de tre formerna', () => {
  assert.deepStrictEqual(M.radop('r2 − 3r1'), { typ: 'add', mal: 2, fran: 1, k: '−3' });
  assert.deepStrictEqual(M.radop('r2 + 2r1'), { typ: 'add', mal: 2, fran: 1, k: '2' });
  assert.deepStrictEqual(M.radop('(1/2)r3'), { typ: 'mult', rad: 3, k: '1/2' });
  assert.deepStrictEqual(M.radop('r1 ↔ r2'), { typ: 'byt', a: 1, b: 2 });
  assert.strictEqual(M.radop('nonsens'), null);
});

test('matris med radoperation ritas med ring och pil', () => {
  const h = M.inline('[[1, 2 | 5], [3, 1 | 5]]{r2 − 3r1} ∼ [[1, 2 | 5], [0, −5 | −10]]');
  assert.match(h, /class="matris"/);
  assert.match(h, /class="radop"/);
  assert.match(h, /class="mhl"/);
  assert.strictEqual((h.match(/class="matris"/g) || []).length, 2);
});

test('$…$ ritas med KaTeX och vektorer får pil', () => {
  const h = M.inline('Låt $\\vek{u} = (1, 2)$.');
  assert.match(h, /class="katex"/);
  assert.doesNotMatch(h, /\$/);
  assert.match(M.vekTillPil('\\vek{u} + \\vek{AB}'), /\\vec\{u\} \+ \\overrightarrow\{AB\}/);
});

test('text escapas', () => {
  assert.strictEqual(M.inline('<b>x</b>'), '&lt;b&gt;x&lt;/b&gt;');
});

test('sidhänvisning blir knapp bara om sidan finns', () => {
  const ctx = { harSida: (n) => n === 5 };
  assert.match(M.inline('se s. 5', ctx), /data-sida="5"/);
  assert.doesNotMatch(M.inline('se s. 6', ctx), /data-sida/);
});

test('steg i exempel: gör, kedja, räkning, fall', () => {
  const f = (t) => M.inline(t);
  const h = M.exSteg({ gor: 'Räkna', rakning: [{ etikett: '$x$', v: '1+1', h: '2' }], varfor: 'Därför.' }, f);
  assert.match(h, /exgor/); assert.match(h, /rgrid/); assert.match(h, /<details/);
  const h2 = M.exSteg({ gor: 'Fall', fall: [{ villkor: 'a = 2', utfall: 'ingen', text: 'Ingen.' }] }, f);
  assert.match(h2, /fk ingen/);
});

test('ledVidLika delar vid = utanför klamrar', () => {
  assert.deepStrictEqual(M.ledVidLika('a = \\frac{1=2}{3} = 4'), ['a', '\\frac{1=2}{3}', '4']);
});

test('formatSvar: stycken, punktlistor och $$-block', () => {
  const h = M.formatSvar('Hej\n\n- ett\n- två\n\n$$x = 1$$');
  assert.match(h, /<p>Hej<\/p>/); assert.match(h, /<ul><li>ett<\/li><li>två<\/li><\/ul>/); assert.match(h, /texblock/);
});

test('ofärdig matte under strömning visas inte', () => {
  assert.strictEqual(M.utanOppenMatte('Svaret är $x = '), 'Svaret är ');
  assert.strictEqual(M.utanOppenMatte('klart $x$'), 'klart $x$');
});
