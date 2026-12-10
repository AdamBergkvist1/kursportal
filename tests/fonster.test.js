// node --test tests/*.test.js — appen utan titelrad (designidé 6, BESLUT 2026-12-10), i portalen och i Mina kurser.
// Samma funktion finns i sida/logik.js och uppstart/logik.js; båda provas med samma fall.
const test = require('node:test');
const assert = require('node:assert');
const L = require('../sida/logik.js');
const U = require('../uppstart/logik.js');

// Låtsat fönster: applied i början, svaret från setOptions, och en lista över anropen.
function latsasDesktop({ plattform = 'darwin', applied = {}, svar = { applied: 'now', reloading: false }, getFel = null } = {}) {
  const anrop = [];
  let nu = applied;
  const d = {
    os: { platform: () => Promise.resolve(plattform) },
    window: {
      getOptions: () => { anrop.push('get'); return getFel ? Promise.reject(new Error(getFel)) : Promise.resolve({ options: nu, applied: nu }); },
      setOptions: (o) => { anrop.push(['set', o]); if (svar.applied === 'now') nu = o; return Promise.resolve(Object.assign({ options: o }, svar)); },
    },
  };
  return { d, anrop };
}
const minne = () => { const m = {}; return { las: (k) => m[k] || null, skriv: (k, v) => { m[k] = v; } }; };

for (const [namn, X] of [['portalen', L], ['Mina kurser', U]]) {
  test(namn + ': FONSTER är alltid exakt samma alternativ (andra alternativ laddar om sidan)', () => {
    assert.deepStrictEqual(X.FONSTER, { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 16 }, dragHeight: 40 });
    assert.ok(Object.isFrozen(X.FONSTER) && Object.isFrozen(X.FONSTER.trafficLightPosition));
  });
  test(namn + ': macOS med titelrad: setOptions en gång med FONSTER, sedan bekräftar getOptions', async () => {
    const { d, anrop } = latsasDesktop();
    assert.strictEqual(await X.utanTitelrad(d, minne()), true);
    assert.deepStrictEqual(anrop, ['get', ['set', X.FONSTER], 'get']);
  });
  test(namn + ': redan utan titelrad: inget setOptions', async () => {
    const { d, anrop } = latsasDesktop({ applied: Object.assign({}, X.FONSTER) });
    assert.strictEqual(await X.utanTitelrad(d, minne()), true);
    assert.deepStrictEqual(anrop, ['get']);
  });
  test(namn + ': next_open (under installationen) eller omladdning: ingen klass', async () => {
    assert.strictEqual(await X.utanTitelrad(latsasDesktop({ svar: { applied: 'next_open', reloading: false } }).d, minne()), false);
    assert.strictEqual(await X.utanTitelrad(latsasDesktop({ svar: { applied: 'now', reloading: true } }).d, minne()), false);
  });
  test(namn + ': Windows, vanlig flik, null och fel: ingenting', async () => {
    const w = latsasDesktop({ plattform: 'win32' });
    assert.strictEqual(await X.utanTitelrad(w.d, minne()), false);
    assert.deepStrictEqual(w.anrop, []);
    assert.strictEqual(await X.utanTitelrad({ install: { state: () => Promise.resolve('unavailable') } }, minne()), false);
    assert.strictEqual(await X.utanTitelrad(null, minne()), false);
    assert.strictEqual(await X.utanTitelrad(latsasDesktop({ getFel: 'ENOTSUP: utloggad' }).d, minne()), false);
    const fel = latsasDesktop(); fel.d.window.setOptions = () => Promise.reject(new Error('EINVAL: x'));
    assert.strictEqual(await X.utanTitelrad(fel.d, minne()), false);
  });
  test(namn + ': säkert reservläge: setOptions högst en gång per minut (ingen omladdning i en evig slinga)', async () => {
    const m = minne();
    const a = latsasDesktop({ svar: { applied: 'now', reloading: true } });
    await X.utanTitelrad(a.d, m, 1000);
    const b = latsasDesktop({ svar: { applied: 'now', reloading: true } });
    assert.strictEqual(await X.utanTitelrad(b.d, m, 30000), false);
    assert.deepStrictEqual(b.anrop, ['get'], 'andra försöket inom en minut anropar inte setOptions');
    const c = latsasDesktop({ svar: { applied: 'now', reloading: true } });
    await X.utanTitelrad(c.d, m, 70000);
    assert.strictEqual(c.anrop.filter((x) => Array.isArray(x)).length, 1, 'efter en minut får det försökas igen');
  });
}

test('portalen och Mina kurser har samma utanTitelrad', () => {
  assert.strictEqual(L.utanTitelrad.toString(), U.utanTitelrad.toString());
});

test('glidande utfällning: Mina kurser har samma fallTid som portalen', () => {
  assert.strictEqual(typeof U.fallTid, 'function');
  assert.strictEqual(L.fallTid.toString(), U.fallTid.toString());
  for (const [a, b] of [[100, 100], [40, 200], [40, 201], [900, 40]]) assert.strictEqual(U.fallTid(a, b), L.fallTid(a, b));
});
