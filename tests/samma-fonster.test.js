// node --test tests/*.test.js — kurserna inuti Mina kurser och Windows-fönstret utan titelrad (BESLUT 2026-12-23).
const test = require('node:test');
const assert = require('node:assert');
const U = require('../uppstart/logik.js');

test('portalVag: #p-<kurs> och vyn i kursen; allt annat är inte en portal', () => {
  assert.deepStrictEqual(U.portalVag('#p-kurs-ab1'), { id: 'kurs-ab1', inre: '' });
  assert.deepStrictEqual(U.portalVag('#p-kurs-ab1/a-2.3'), { id: 'kurs-ab1', inre: '#a-2.3' });
  for (const h of ['', '#', '#k-ab1/kurs', '#p-', '#p-A B', '#p-x/<img>', '#p-x/a"b', null]) assert.strictEqual(U.portalVag(h), null, String(h));
});
test('portalLank: kursen inuti Mina kurser går före den gamla portalen; bara kända länkar släpps igenom', () => {
  const inne = { data: 'a'.repeat(32) };
  assert.deepStrictEqual(U.portalLank('x', { portal: 'https://claude.ai/artifact/abc' }, inne), { href: '#p-x', inne: true });
  assert.deepStrictEqual(U.portalLank('x', { portal: 'https://claude.ai/artifact/abc' }, null), { href: 'https://claude.ai/artifact/abc', inne: false });
  assert.strictEqual(U.portalLank('x', { portal: '#p-x' }, null), null, 'portalen är inte läst än');
  assert.strictEqual(U.portalLank('x', { portal: 'javascript:alert(1)' }, { data: '../x' }), null);
  assert.strictEqual(U.portalLank('x', null, undefined), null);
  assert.strictEqual(U.lankTill({ href: '#p-x', inne: true }, '#a-1.1'), '#p-x/a-1.1');
  assert.strictEqual(U.lankTill({ href: 'https://claude.ai/artifact/abc', inne: false }, '#a-1.1'), 'https://claude.ai/artifact/abc#a-1.1');
});
test('blobIdn: filernas id ur texten, en gång var', () => {
  const a = 'a1'.repeat(16), b = 'b2'.repeat(16);
  assert.deepStrictEqual(U.blobIdn(['{"x":"/_blob/' + a + '","y":"/_blob/' + b + '"}', '/_blob/' + a, null]), [a, b]);
});

function latsasDb() {
  const anrop = [], av = [];
  const d = (p) => ({ get: () => { anrop.push(['get', p]); return Promise.resolve({ id: p.split('/').pop(), exists: true }); }, set: (x) => { anrop.push(['set', p, x]); return Promise.resolve(); },
    update: (x) => { anrop.push(['update', p, x]); return Promise.resolve(); }, delete: () => { anrop.push(['delete', p]); return Promise.resolve(); },
    onSnapshot: () => { anrop.push(['lyss', p]); return () => av.push(p); } });
  return { anrop, av, db: { doc: d, collection: (p) => ({ get: d(p).get, onSnapshot: d(p).onSnapshot }) } };
}
test('portalDb: kursen når bara sin egen del, skrivningar kopieras och lyssnarna går att stänga', async () => {
  const { anrop, av, db } = latsasDb();
  const p = U.portalDb(db, 'k1');
  const x = { a: 1, b: undefined };
  await p.doc('portal/status').set(x);
  assert.deepStrictEqual(anrop[0], ['set', 'portaler/k1/portal/status', { a: 1 }]);
  assert.notStrictEqual(anrop[0][2], x, 'en kopia, gjord i Mina kursers fönster');
  assert.strictEqual((await p.doc('portal/val').get()).exists, true);
  p.doc('portal/val').onSnapshot(() => {}); const sluta = p.collection('innehall').onSnapshot(() => {});
  assert.deepStrictEqual(anrop.slice(-2), [['lyss', 'portaler/k1/portal/val'], ['lyss', 'portaler/k1/innehall']]);
  sluta(); assert.deepStrictEqual(av, ['portaler/k1/innehall']);
  p.stang(); assert.deepStrictEqual(av.slice().sort(), ['portaler/k1/innehall', 'portaler/k1/portal/val'], 'varje lyssnare stängs en gång');
  for (const v of ['../k2/portal/status', 'portal/../../kurser', '/portal/x', 'a//b', '']) assert.throws(() => p.doc(v), /sökväg/, v);
});
test('portalSample: frågan kopieras och avbryt förs vidare', async () => {
  let fatt; const s = U.portalSample((t, o) => { fatt = [t, o]; return Promise.resolve({ text: 'x' }); });
  const c = new AbortController(), tur = [{ role: 'user', content: 'Hej' }], onText = () => {};
  await s(tur, { signal: c.signal, cache: false, onText });
  assert.deepStrictEqual(fatt[0], tur); assert.notStrictEqual(fatt[0], tur);
  assert.strictEqual(fatt[1].cache, false); assert.notStrictEqual(fatt[1].signal, c.signal);
  assert.strictEqual(fatt[1].signal.aborted, false); c.abort(); assert.strictEqual(fatt[1].signal.aborted, true);
  const d = new AbortController(); d.abort(); await s(tur, { signal: d.signal }); assert.strictEqual(fatt[1].signal.aborted, true);
  assert.strictEqual(U.portalSample(null), null);
});

function fonster({ plattform = 'win32', lov = 'granted', efter = null, applied = {}, svar = { applied: 'now', reloading: true }, fel = null } = {}) {
  const anrop = [];
  return { anrop, d: { os: { platform: () => Promise.resolve(plattform) }, permissions: { state: (n) => Promise.resolve(lov[n] || lov), request: (l) => { anrop.push('fraga ' + l); return Promise.resolve(Object.fromEntries(l.map((n) => [n, (efter || {})[n] || 'granted']))); } },
    window: { getOptions: () => Promise.resolve({ options: {}, applied }), setOptions: (o) => { anrop.push(o); return fel ? Promise.reject(new Error(fel)) : Promise.resolve(svar); } } } };
}
const minne = () => { const m = {}; return { las: (k) => m[k] || null, skriv: (k, v) => { m[k] = v; } }; };
test('utanRam (Windows): frågar aldrig av sig själv, tar bort titelraden när den är tillåten', async () => {
  let f = fonster({ lov: 'prompt' });
  assert.strictEqual(await U.utanRam(f.d, minne(), false), 'fraga'); assert.deepStrictEqual(f.anrop, []);
  assert.strictEqual(await U.utanRam(f.d, minne(), true), 'laddar', 'efter ett klick'); assert.deepStrictEqual(f.anrop, ['fraga overlay,menu-bar', { frame: false, dragHeight: 0, roundedCorners: true }]);
  f = fonster({ lov: 'prompt', efter: { 'menu-bar': 'denied' } });
  assert.strictEqual(await U.utanRam(f.d, minne(), true), 'nej', 'utan ikonen vid klockan finns inget kryss: titelraden är kvar'); assert.strictEqual(f.anrop.length, 1);
  assert.strictEqual(await U.utanRam(fonster({ lov: { overlay: 'granted', 'menu-bar': 'prompt' } }).d, minne(), false), 'fraga');
  f = fonster(); const m = minne();
  assert.strictEqual(await U.utanRam(f.d, m, false, 1000), 'laddar');
  assert.strictEqual(await U.utanRam(f.d, m, false, 2000), 'nej', 'ingen omladdning i en slinga'); assert.strictEqual(f.anrop.length, 1);
  assert.strictEqual(await U.utanRam(fonster({ applied: { frame: false } }).d, minne(), false), 'borta');
});
test('utanRam: nekad, okänd, macOS, vanlig flik och fel', async () => {
  assert.strictEqual(await U.utanRam(fonster({ lov: 'denied' }).d, minne(), false), 'nej');
  assert.strictEqual(await U.utanRam(fonster({ lov: 'unavailable' }).d, minne(), false), 'okand', 'appen loggar in: prova igen');
  assert.strictEqual(await U.utanRam(fonster({ plattform: 'darwin' }).d, minne(), true), 'nej');
  assert.strictEqual(await U.utanRam({ install: {} }, minne(), true), 'nej');
  assert.strictEqual(await U.utanRam(null, minne(), true), 'nej');
  assert.strictEqual(await U.utanRam(fonster({ lov: 'prompt', fel: 'EPERM: nej' }).d, minne(), true), 'nej');
});
test('gomFonster: ikonen först, sedan göms fönstret; ett klick visar det igen', async () => {
  const a = []; let ikon;
  const d = { tray: { set: (o) => { ikon = o; a.push('ikon'); return Promise.resolve(true); } }, window: { hide: () => { a.push('göm'); return Promise.resolve(); }, show: () => { a.push('visa'); return Promise.resolve(); } } };
  await U.gomFonster(d, 'data:x'); ikon.click();
  assert.deepStrictEqual(a, ['ikon', 'göm', 'visa']); assert.strictEqual(ikon.iconIsTemplate, false);
  d.tray.set = () => Promise.reject(new Error('EPERM')); a.length = 0;
  await assert.rejects(U.gomFonster(d, 'data:x')); assert.deepStrictEqual(a, [], 'nekad ikon: fönstret göms inte');
});
test('storaFonstret: fyll skärmen och tillbaka', () => {
  const skarm = { x: 0, y: 0, width: 1920, height: 1040 }, fore = { x: 200, y: 100, width: 1200, height: 800 };
  assert.deepStrictEqual(U.storaFonstret(fore, skarm, null), { till: skarm, minns: fore });
  assert.deepStrictEqual(U.storaFonstret(skarm, skarm, fore), { till: fore, minns: null });
  assert.deepStrictEqual(U.storaFonstret(skarm, skarm, null), { till: { x: 240, y: 90, width: 1440, height: 860 }, minns: null });
});
