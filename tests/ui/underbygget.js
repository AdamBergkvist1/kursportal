// Klicktest av portalen medan bygget pågår (Adam 2026-11-03): raden överst, uppgift som inte är
// inläst, chatten som väntar, påfyllning utan omritning, oläst tenta med original, Tentakärnan grå.
// Körs: node tests/ui/underbygget.js   (bygger själv en variant av testkursen)
const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { execFileSync } = require('child_process');

const ROT = path.resolve(__dirname, '..', '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'underbygget-'));
const KM = path.join(tmp, 'kurs'), UT = path.join(tmp, 'dist');
fs.cpSync(path.join(ROT, 'tests', 'fixtur', 'kurs'), KM, { recursive: true });
const lasJ = (n) => JSON.parse(fs.readFileSync(path.join(KM, n), 'utf8'));
const skrivJ = (n, d) => fs.writeFileSync(path.join(KM, n), JSON.stringify(d));
// grundportalen: 1.4 inte inläst, en tenta som inte är inläst, ingen Tentakärna än
const U = lasJ('uppgifter.json'); U['1.4'].inlast = false; skrivJ('uppgifter.json', U);
const T = lasJ('tentor.json');
fs.mkdirSync(path.join(KM, 'tentor', '25-08-20'), { recursive: true });
fs.copyFileSync(path.join(KM, 'sidor', 'sida-001.png'), path.join(KM, 'tentor', '25-08-20', 'u-1.png'));
fs.copyFileSync(path.join(KM, 'sidor', 'sida-003.png'), path.join(KM, 'tentor', '25-08-20', 'l-1.png'));
T.tentor.push({ id: '25-08-20', datum: '2025-08-20', inlast: false, uppgifter: [], original: { uppgift: ['tentor/25-08-20/u-1.png'], losning: ['tentor/25-08-20/l-1.png'] } });
skrivJ('tentor.json', T);
fs.rmSync(path.join(KM, 'karna.json'));
execFileSync('python3', [path.join(ROT, 'bygg', 'validera.py'), KM], { stdio: 'inherit' });
execFileSync('python3', [path.join(ROT, 'bygg', 'bygg.py'), KM, UT], { stdio: 'ignore' });

// låtsad window.claude: db i minnet med doc och collection, sample med fast svar
const LATSAS = `
(function(){
  var lager = {}, lyss = {}, klyss = {};
  function snap(p){ var d = lager[p]; return { id: p.split('/').pop(), exists: d !== undefined, data: function(){ return d && Object.freeze(JSON.parse(JSON.stringify(d))); }, metadata: { hasPendingWrites: false } }; }
  function samling(c){ return { docs: Object.keys(lager).filter(function(p){ return p.indexOf(c + '/') === 0 && p.split('/').length === c.split('/').length + 1; }).map(snap), metadata: { hasPendingWrites: false } }; }
  function doc(p){ return {
    get: function(){ return Promise.resolve(snap(p)); },
    set: function(d){ lager[p] = JSON.parse(JSON.stringify(d)); (lyss[p]||[]).forEach(function(f){ f(snap(p)); }); var c = p.split('/').slice(0, -1).join('/'); (klyss[c]||[]).forEach(function(f){ f(samling(c)); }); return Promise.resolve(); },
    onSnapshot: function(f){ (lyss[p] = lyss[p]||[]).push(f); setTimeout(function(){ f(snap(p)); }, 0); return function(){}; }
  }; }
  var db = { doc: doc, collection: function(c){ return { onSnapshot: function(f){ (klyss[c] = klyss[c]||[]).push(f); setTimeout(function(){ f(samling(c)); }, 0); return function(){}; } }; } };
  function sample(){ return Promise.resolve({ text: 'Svar.', truncated: false }); }
  window.__db = db;
  window.claude = { use: function(n){ return Promise.resolve(n === 'db' ? db : n === 'sample' ? sample : null); } };
})();`;
const SKAL = (x) => '<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1"><style>body{margin:0}</style></head><body>' + x + '</body></html>';

(async () => {
  const html = fs.readFileSync(path.join(UT, 'index.html'), 'utf8');
  const server = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split('?')[0]);
    if (u === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(SKAL('<script>' + LATSAS + '</script>' + html)); return; }
    const p = path.join(UT, u);
    if (p.startsWith(UT) && fs.existsSync(p)) { res.writeHead(200); res.end(fs.readFileSync(p)); return; }
    res.writeHead(404); res.end();
  }).listen(0);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  const sidfel = [];
  page.on('pageerror', (e) => sidfel.push(String(e)));
  page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  let ok = 0, fel = 0;
  const kolla = (v, t) => { if (v) ok++; else { fel++; console.log('FEL:', t); } };
  const gaTill = async (h) => { await page.evaluate((x) => { location.hash = x; }, h); await page.waitForTimeout(150); };
  const satt = (p, d) => page.evaluate(([p, d]) => window.__db.doc(p).set(d), [p, d]);
  const synlig = (sel) => page.evaluate((s) => { const e = document.querySelector(s); return !!e && !e.hidden && e.offsetHeight > 0; }, sel);

  await page.goto('http://localhost:' + server.address().port + '/');
  await page.waitForTimeout(400);

  // Inget bygge: ingen rad
  kolla(!(await synlig('#byggrad')), 'utan statusdokument syns ingen byggrad');
  // Tentakärnan grå: kursen har tentor men ingen kärna
  kolla(await page.$('nav .nl.spard') !== null && await page.$('nav a[href="#karna"]') === null, 'Tentakärnan står grå i menyn och går inte att klicka');

  // Bygget pågår
  await satt('innehall/status', { klar: false, kapitel: [1, 2], tentor: [1, 2], blad: [0, 0] });
  await page.waitForTimeout(150);
  kolla(await synlig('#byggrad'), 'raden överst syns');
  const rad = await page.innerText('#byggrad');
  kolla(/Kursen läses in\./.test(rad) && /resten blir tillgängligt så fort det är klart/.test(rad), 'radens text');
  kolla(/Kapitel 2 av 2 · 1 av 2 tentor/.test(rad), 'radens detalj');

  // Uppgift som inte är inläst
  await gaTill('#u-1.4');
  kolla(await page.$('#uppgtext') === null && await page.$('.bildruta .bokbild') !== null, 'boksidan är uppgiften, ingen text behövs');
  kolla(/Hjälpen kopplas in när uppgiften är inläst/.test(await page.innerText('#chatt')), 'chatten väntar');
  kolla(await page.$('#chattfalt') === null, 'inget skrivfält i chatten än');
  kolla(await page.$('[data-uvy="facit"]') !== null, 'facit som boksida fungerar');
  kolla(await page.$('#facitdel details') === null, 'ingen trasig facittext');
  kolla(await synlig('#byggrad'), 'raden syns även i uppgiften');
  await page.click('[data-lost="sjalv"]'); await page.waitForTimeout(150);
  kolla((await page.getAttribute('[data-lost="sjalv"]', 'aria-pressed')) === 'true', 'Klar? fungerar innan uppgiften är inläst');
  // Uppgiften blir inläst medan den är öppen: inget ritas om
  await page.evaluate(() => { document.querySelector('.bildruta').setAttribute('data-markor', '1'); window.scrollTo(0, 120); });
  const yFore = await page.evaluate(() => window.scrollY);
  await satt('innehall/uppgifter-kap1', { typ: 'uppgifter', uppgifter: { '1.4': { avsnitt: '1.2', sida: 6, text: 'Bestäm vinkeln mellan $(1,0)$ och $(2,2)$.', svar: '$\\pi/4$', facit: { sida: 13, typ: 'svar', text: '$\\pi/4$' } } } });
  await page.waitForTimeout(200);
  kolla(await page.$('.bildruta[data-markor="1"]') !== null, 'boksidan ritades inte om');
  kolla(await page.$('#chattfalt') !== null, 'chatten kopplas in');
  kolla(/Uppgiften är inläst/.test(await page.evaluate(() => (document.querySelector('.notis') || {}).textContent || '')), 'notisen syns');
  kolla((await page.getAttribute('[data-lost="sjalv"]', 'aria-pressed')) === 'true', 'Klar? ligger kvar');
  kolla((await page.evaluate(() => window.scrollY)) === yFore, 'sidan står kvar där den var');

  // Oläst tenta
  await gaTill('#tentor');
  let t = await page.innerText('#main');
  kolla(/2025-08-20/.test(t) && await page.$('.kort .lasesin') !== null, 'oläst tenta med märket Läses in');
  kolla(/Visa originalet \(1 sida\)/.test(t), 'knappen Visa originalet');
  await page.click('details.original summary'); await page.waitForTimeout(150);
  kolla((await page.$$('details.original[open] img')).length === 2, 'originalet visar tentan och lösningen');
  const ordning = await page.$$eval('.kort h2', (h) => h.map((x) => x.textContent));
  await satt('innehall/tenta-25-08-20', { typ: 'tenta', tenta: { id: '25-08-20', datum: '2025-08-20', uppgifter: [{ nr: '1', poang: 5, text: 'Beräkna $(1,2)\\cdot(3,4)$.', losning: '$11$', svar: '$11$', avsnitt: ['1.2'], typ: 'Skalärprodukt', kontroll: { auto: true, granskad: '2026-11-03' } }] } });
  await page.waitForTimeout(200);
  t = await page.innerText('#main');
  kolla(/Uppgift 1 · Skalärprodukt/.test(t), 'tentans uppgifter kommer in');
  kolla(/byggs/.test(await page.innerText('nav .nl.spard')), 'Tentakärnan står som "byggs" medan bygget pågår');
  kolla(JSON.stringify(await page.$$eval('.kort h2', (h) => h.map((x) => x.textContent))) === JSON.stringify(ordning), 'tentorna står kvar i samma ordning');
  kolla(await page.$('details.original[open]') !== null, 'öppet original förblir öppet');
  await gaTill('#t-25-08-20-1');
  kolla(/Beräkna/.test(await page.innerText('#main')) && await page.$('#chattfalt') !== null, 'tentauppgiften går att öppna med chatt');

  // Bygget klart
  await satt('innehall/status', { klar: true, kapitel: [2, 2], tentor: [2, 2], blad: [0, 0] });
  await page.waitForTimeout(150);
  kolla(!(await synlig('#byggrad')), 'raden försvinner när bygget är klart');
  kolla(/kommer senare/.test(await page.innerText('nav .nl.spard')), 'Tentakärnan står som "kommer senare" när grunden är klar');

  // Mobil bredd: raden radbryts utan sidledsscroll
  await satt('innehall/status', { klar: false, kapitel: [1, 2], tentor: [1, 2], blad: [0, 0] });
  await page.setViewportSize({ width: 390, height: 800 }); await gaTill('#start'); await page.waitForTimeout(150);
  kolla(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'ingen sidledsscroll på mobil');

  kolla(sidfel.length === 0, 'sidfel: ' + sidfel.join(' | '));
  console.log(ok + ' ok, ' + fel + ' fel');
  await browser.close(); server.close(); fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(fel ? 1 : 0);
})();
