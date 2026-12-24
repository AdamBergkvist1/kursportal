// Databasens dokument är innehåll utifrån (granskningen 2026-12-24): ett bygge som läst en fientlig PDF skriver i dem.
// Körs: node tests/ui/databas.js <utmapp för portalen> <utmapp för Mina kurser>
const { chromium } = require('playwright'); const path = require('path');
const H = require('./hjalp');
const [PORTAL, UPPSTART] = [process.argv[2] || 'dist', process.argv[3] || 'dist-uppstart'].map((x) => path.resolve(x));
const KOD = '"><img src=x onerror="window.__kord=1">';
let fel = 0; const kolla = (ok, vad) => { console.log((ok ? 'ok   ' : 'FEL  ') + vad); if (!ok) fel++; };
(async () => {
  const b = await chromium.launch();
  const oppna = async (mapp, lager, hash) => {
    const s = H.startaServer(mapp, H.latsas('x')), c = await b.newContext(), p = await c.newPage(); let sidfel = 0;
    p.on('pageerror', () => sidfel++);
    await c.addInitScript((d) => { if (!sessionStorage.getItem('__lager')) sessionStorage.setItem('__lager', JSON.stringify(d)); }, lager);
    await p.goto(s.bas + (hash || '')); await p.waitForTimeout(500);
    return { p, stang: async () => { kolla(!sidfel, 'inga sidfel'); await c.close(); s.server.close(); } };
  };
  const D = JSON.parse(require('fs').readFileSync(path.join(PORTAL, 'kurs.json'), 'utf8')), nr = Object.keys(D.uppgifter)[0];
  const lank = 'https://claude.ai/artifact/';

  let o = await oppna(PORTAL, { ['samtal/u-' + nr]: { meddelanden: [{ role: KOD, content: KOD }, { role: 'user', content: 'hej' }] } }, '#start');
  await o.p.evaluate((n) => { location.hash = '#u-' + n; }, nr); await o.p.waitForTimeout(500);
  kolla(await o.p.locator('.bubbla').count() === 2, 'det sparade samtalet visas');
  kolla(await o.p.evaluate(() => !window.__kord && !document.querySelector('#chatt img')), 'samtalets roll och text blir aldrig element');
  await o.stang();

  const ko = { poster: [{ typ: 'kapitel', nr: '1' }], pagar: null, pausad: false };
  const bygg = { trigger: 'trig_1', sida: lank + 'a', motor: lank + 'b', kurs: 'k1' };
  for (const [vad, ins, kon, antal] of [['rätt koppling startar kön', bygg, ko, 1], ['fri text i kopplingen startar inget', Object.assign({}, bygg, { sida: 'fri text' }), ko, 0],
    ['fri text i kön startar inget', bygg, { poster: [{ typ: 'kapitel', nr: 'fri text' }] }, 0]]) {
    o = await oppna(PORTAL, { 'installning/bygg': ins, 'portal/byggko': kon });
    kolla(await o.p.evaluate(() => window.__anrop.length) === antal, vad); await o.stang();
  }

  const id = (x) => x.repeat(32), gammal = new Date(Date.now() - 6 * 60000).toISOString();
  o = await oppna(UPPSTART, {
    'kurser/k1': { namn: 'Bort', uppdaterad: gammal, borttagen: gammal, filer: { bok: [{ id: id('1'), namn: 'a.pdf', storlek: 1 }, { id: id('2'), namn: 'b.pdf', storlek: 1 }] } },
    'kurser/k2': { namn: 'Kvar', uppdaterad: gammal, filer: { bok: [{ id: id('2'), namn: 'b.pdf', storlek: 1 }] } },
    'portaler/k1': { data: id('3') }, 'portaler/k1/innehall/x': { a: ['4', '5', '2'].map((x) => '/_blob/' + id(x)).join(' ') },
    'portaler/k2': { data: id('6') }, 'portaler/k2/innehall/x': { a: '/_blob/' + id('5') } });
  await o.p.waitForTimeout(1500);
  const bort = await o.p.evaluate(() => window.__borttaget);
  kolla(['1', '3', '4'].every((x) => bort.includes(id(x))), 'kursens egna filer raderas');
  kolla(!['2', '5', '6'].some((x) => bort.includes(id(x))), 'filer som en annan kurs använder blir kvar');
  await o.stang();
  await b.close(); console.log(fel ? fel + ' fel' : 'ok, 0 fel'); process.exit(fel ? 1 : 0);
})();
