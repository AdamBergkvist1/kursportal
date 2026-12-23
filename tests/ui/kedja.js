// Byggkedjan i webbläsaren (Adam 2026-12-23: "det är viktigt att det funkar för byggen"): en ny kurs byggs, byggs på och
// byggs om av de riktiga skripten (tests/kedja.py) och öppnas i Mina kurser i samma fönster, med knapparna som startar bygget.
// Körs: node tests/ui/kedja.js [bildmapp]   (NODE_PATH som de andra; tar drygt en minut, bygger allt själv)
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { latsas, CHATTSVAR, startaServer, vyer } = require('./hjalp');

const ROT = path.resolve(__dirname, '..', '..'), BILDER = process.argv[2] && path.resolve(process.argv[2]);
const K = 'kurs-ny1';

(async () => {
  const mapp = fs.mkdtempSync(path.join(os.tmpdir(), 'kedja-'));
  execFileSync('python3', [path.join(ROT, 'tests', 'kedja.py'), mapp], { stdio: ['ignore', 'inherit', 'ignore'] });
  execFileSync('python3', [path.join(ROT, 'bygg', 'bygg_uppstart.py'), mapp], { stdio: 'ignore' });
  const lage = [0, 1, 2, 3].map((n) => JSON.parse(fs.readFileSync(path.join(mapp, 'lage-' + n + '.json'), 'utf8')));
  const { server, bas } = startaServer(mapp, latsas(CHATTSVAR));
  const browser = await chromium.launch();
  let ok = 0, fel = 0; const sidfel = [], saknas = [];
  const kolla = (v, t) => { if (v) ok++; else { fel++; console.log('FEL:', t); } };
  const p = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  p.on('pageerror', (e) => sidfel.push(String(e)));
  p.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load/.test(m.text())) sidfel.push(m.text()); });
  p.on('response', (r) => { if (/_blob\//.test(r.url()) && r.status() !== 200) saknas.push(r.url()); });
  await p.goto(bas); await p.waitForTimeout(200);
  // bara det som ändrats, som när en körning skriver
  const lagg = (l) => p.evaluate(async (l) => { for (const v of Object.keys(l)) if (JSON.stringify(window.__lager[v]) !== JSON.stringify(l[v])) await window.__skriv(v, l[v]); }, l);
  const ram = () => p.frames().find((f) => /kurs\.html/.test(f.url()));
  const ga = async (h) => { await ram().evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(250); };
  // uppgiftens text syns i sökningen (uppgiftssidan visar bokens bild i stället)
  const sok = async (q) => { await ga('#sok'); await ram().fill('#sokfalt', q); await p.waitForTimeout(250); return ram().innerText('#sokres'); };
  const data = (l) => JSON.parse(fs.readFileSync(path.join(mapp, '_blob', l['portaler/' + K].data), 'utf8'));
  const anrop = () => p.evaluate(() => window.__anrop.map((a) => [a.server, a.tool, a.input.trigger_id, JSON.parse(a.input.text)]));

  /* ---- Ny kurs: bygget startas från Mina kurser med den här användarens egna adresser ---- */
  await lagg(lage[0]); await p.waitForTimeout(200);
  const namn = lage[0]['kurser/' + K].namn;
  kolla(!await p.$('.kurskort >> text=Öppna portalen'), 'ingen portal före bygget');
  await p.evaluate((k) => { location.hash = '#k-' + k; }, K); await p.waitForTimeout(300);
  await p.click('[data-bygg]'); await p.waitForTimeout(200);
  const a0 = (await anrop())[0], inst = lage[0]['installning/bygg'];
  kolla(a0 && a0[1] === 'fire_trigger' && a0[2] === inst.trigger && a0[3].sida === inst.sida && a0[3].motor === inst.motor && a0[3].kurs === K, 'Bygg startar användarens egen uppgift: ' + JSON.stringify(a0));

  /* ---- Kapitel 1 byggt: kursen öppnas i samma fönster ---- */
  await lagg(lage[1]); await p.evaluate(() => { location.hash = '#'; }); await p.waitForTimeout(300);
  if (BILDER) await p.screenshot({ path: path.join(BILDER, 'kedja-lista.png') });
  await p.click('.kurskort >> text=Öppna portalen'); await p.waitForSelector('#portal iframe'); await ram().waitForSelector('nav.meny .tillkurser'); await p.waitForTimeout(400);
  kolla(p.context().pages().length === 1 && await p.evaluate(() => location.hash) === '#p-' + K, 'samma fönster');
  kolla((await ram().innerText('nav.meny')).includes(namn), 'rätt kurs');
  let D = data(lage[1]);
  for (const h of vyer(D)) { await ram().evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(20); }
  const u1 = Object.keys(D.uppgifter).find((n) => /^1\./.test(n)), u2 = Object.keys(D.uppgifter).find((n) => /^2\./.test(n));
  await ga('#u-' + u1); kolla(await ram().$('#main img'), 'en uppgift i kapitel 1 finns'); kolla(/Inga träffar/.test(await sok('ombyggd')), 'inget ombygge än');
  if (BILDER) { await ga('#start'); await p.screenshot({ path: path.join(BILDER, 'kedja-kurs.png') }); }

  /* ---- Kapitel 2 startas inifrån kursen ---- */
  await ga('#kap-2');
  const kn = await ram().$('[data-bygg="k2"]'); kolla(kn, 'Bygg kapitel 2 finns i kursen');
  if (kn) {
    await kn.click(); await p.waitForTimeout(150); await ram().click('[data-bygg="k2"]'); await p.waitForTimeout(200);
    const a = (await anrop())[1];
    kolla(a && a[2] === inst.trigger && a[3].sida === inst.sida && a[3].motor === inst.motor && a[3].kurs === K && a[3].kalla === 'portal' && a[3].kapitel.join() === '2', 'bygget startas inifrån kursen: ' + JSON.stringify(a));
    kolla(await p.evaluate((k) => (window.__lager['portaler/' + k + '/portal/byggko'] || {}).pagar, K), 'kön ligger i kursens del');
  }
  await ga('#u-' + u2);
  await ram().evaluate(() => { document.documentElement.dataset.prov = '1'; });
  await lagg(lage[2]); await p.waitForTimeout(500);
  kolla(await ram().evaluate(() => document.documentElement.dataset.prov) === '1', 'kursen laddas inte om under läsningen');
  await ga('#start'); await ga('#u-' + u2);
  const text2 = await ram().innerText('#main');
  kolla(!/inte inläst|läses in/i.test(text2), 'kapitel 2 fylls på medan kursen är öppen: ' + text2.slice(0, 200));

  /* ---- Kapitel 1 byggs om från Mina kurser ---- */
  await ga('#u-' + u1); await lagg(lage[3]); await p.waitForTimeout(500);
  kolla((await sok('ombyggd')).includes(u1), 'ombygget syns i den öppna kursen');
  await ram().click('.tillkurser'); await p.waitForTimeout(200); await p.click('.kurskort >> text=Öppna portalen'); await p.waitForTimeout(900);
  kolla(await ram().evaluate(() => !document.documentElement.dataset.prov), 'nästa gång läses den nya filen');
  D = data(lage[3]); for (const h of vyer(D)) { await ram().evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(20); }
  const tr = await sok('ombyggd'); kolla(tr.includes(u1) && !tr.includes(u2), 'ombygget finns i den nya filen, och bara i kapitel 1: ' + tr.slice(0, 200));
  kolla(!saknas.length, 'alla bilder finns i fillagret: ' + saknas.slice(0, 3)); kolla(!sidfel.length, 'sidfel: ' + sidfel.slice(0, 3).join(' | '));
  // allt en körning skrev ligger i Mina kurser, i kursens egna delar
  kolla(Object.keys(lage[3]).every((v) => v.startsWith('portaler/' + K) || v.startsWith('bygg/' + K) || v === 'kurser/' + K || v === 'installning/bygg'), 'inget utanför kursens delar');
  console.log(ok + ' ok, ' + fel + ' fel, ' + sidfel.length + ' sidfel');
  await browser.close(); server.close(); fs.rmSync(mapp, { recursive: true }); process.exit(fel ? 1 : 0);
})().catch((e) => { console.log(e); process.exit(1); });
