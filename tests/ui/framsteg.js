// Framstegen och chatten skrivs aldrig över av något som inte lästs in, och en snabb stängning tappar inget
// (genomgången mot ai-workbench 2026-12-25). Körs: node tests/ui/framsteg.js <utmapp för portalen>
const { chromium } = require('playwright'); const path = require('path');
const H = require('./hjalp');
const UT = path.resolve(process.argv[2] || 'dist');
let fel = 0; const kolla = (ok, vad) => { console.log((ok ? 'ok   ' : 'FEL  ') + vad); if (!ok) fel++; };
const FORE = { losta: { '2.1': { hjalp: false, datum: '2026-12-01' }, '2.2': { hjalp: true, datum: '2026-12-02' } }, stjarnor: { 'uppgift:1.2': { d: '2026-12-01' } } };
const SAMTAL = { meddelanden: [{ role: 'user', content: 'Gammal fråga' }, { role: 'assistant', content: 'Gammalt svar' }] };
// Lägger sig mellan portalen och låtsasdatabasen. window.__status: 'ok', 'fel' (lyssnaren dör), 'tyst' (inget svar) eller
// 'kopia' (först en tom kopia som databasen inte bekräftat). __slapp() ger svaret. __samtal: ms innan get svarar, eller 'fel'.
const STYR = '(' + function () {
  var c; Object.defineProperty(window, 'claude', { configurable: true, get: function () { return c; }, set: function (v) {
    var use = v.use, inne = null;
    c = { use: function (n) { return use(n).then(function (db) {
      if (n !== 'db') return db;
      return inne = inne || Object.assign({}, db, { doc: function (p) {
        var r = db.doc(p);
        if (p === 'portal/status') return Object.assign({}, r, { onSnapshot: function (f, e) {
          var l = window.__status || 'ok';
          if (l === 'ok') return r.onSnapshot(f, e);
          if (l === 'fel') { setTimeout(function () { e({ code: 'unavailable' }); }, 20); return function () {}; }
          if (l === 'kopia') setTimeout(function () { f({ exists: false, data: function () {}, metadata: { fromCache: true, hasPendingWrites: false } }); }, 20);
          window.__slapp = function () { r.onSnapshot(f, e); }; return function () {};
        } });
        if (p.indexOf('samtal/') === 0) return Object.assign({}, r, { get: function () {
          if (window.__samtal === 'fel') return Promise.reject({ code: 'unavailable' });
          return new Promise(function (ok) { setTimeout(function () { ok(r.get()); }, window.__samtal || 0); });
        } });
        return r;
      } });
    }); } };
  } });
} + ')();';
(async () => {
  const b = await chromium.launch(), s = H.startaServer(UT, H.latsas('Nytt svar.'));
  const oppna = async (hash, satt, lager) => {
    const c = await b.newContext({ viewport: { width: 1280, height: 860 } }), p = await c.newPage(); p.on('pageerror', (e) => kolla(false, 'sidfel: ' + e.message));
    await p.addInitScript(([d, x]) => { if (!sessionStorage.getItem('__lager')) sessionStorage.setItem('__lager', JSON.stringify(d)); Object.assign(window, x); }, [lager || { 'portal/status': FORE }, satt || {}]);
    await p.addInitScript(STYR); await p.goto(s.bas + hash); await p.waitForTimeout(400); return p;
  };
  const lost = (p) => p.evaluate(() => Object.keys((window.__lager['portal/status'] || {}).losta || {}).sort().join());
  const stj = (p) => p.evaluate(() => Object.keys((window.__lager['portal/status'] || {}).stjarnor || {}).sort().join());
  const till = async (p, h) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(200); };
  const rad = (p) => p.$$eval('body > .fel', (x) => x.map((e) => e.textContent).join('|'));
  const kvittens = (p) => p.$eval('.kvittens', (e) => e.textContent.replace(/\s+/g, ' ').trim()).catch(() => null);

  const prov = [
    async () => {
      const p = await oppna('#start', { __status: 'fel' });
      kolla(/^Framstegen kunde inte läsas in/.test(await rad(p)), 'läsfel: en rad säger det');
      await till(p, '#kap-1'); await till(p, '#u-1.1'); await p.click('[data-lost="sjalv"]'); await p.waitForTimeout(6500);
      kolla(await lost(p) === '2.1,2.2', 'läsfel: framstegen i databasen är orörda efter sidbyte och klick');
      kolla(/^Framstegen/.test(await rad(p)) && /^!Inte sparad/.test(await kvittens(p)), 'läsfel: raden står kvar och kvittensen säger Inte sparad');
      await p.evaluate(() => { window.__status = 'ok'; }); await p.click('[data-statusigen]'); await p.waitForTimeout(300);
      kolla(await lost(p) === '1.1,2.1,2.2' && await rad(p) === '' && /^✓Sparad/.test(await kvittens(p)), 'Försök igen: det gamla och det nya sparat, raden borta');
    },
    async () => {
      const p = await oppna('#u-1.2', { __status: 'kopia' });
      await p.click('[data-lost="sjalv"]'); await p.click('.uhuvud [data-stj]'); await p.waitForTimeout(1900);
      kolla(await lost(p) === '2.1,2.2', 'en obekräftad tom kopia skriver inte över framstegen');
      await p.evaluate(() => window.__slapp()); await p.waitForTimeout(300);
      kolla(await lost(p) === '1.2,2.1,2.2' && await stj(p) === 'uppgift:1.2', 'när databasen svarar läggs klicken till, och stjärnan som redan fanns finns kvar');
    },
    async () => {
      const p = await oppna('#u-1.1', { __status: 'tyst' });
      await p.waitForTimeout(10000);
      kolla(/^Framstegen är inte inlästa än/.test(await rad(p)), 'inget svar på 10 s: en rad säger det');
      await p.evaluate(() => window.__slapp()); await p.waitForTimeout(200);
      kolla(await rad(p) === '' && await lost(p) === '2.1,2.2', 'raden försvinner när svaret kommer');
    },
    async () => {
      const p = await oppna('#u-1.1'); await p.waitForTimeout(1700);
      await p.click('.uhuvud [data-stj]'); await p.waitForTimeout(60); await p.reload(); await p.waitForTimeout(300);
      kolla(await stj(p) === 'uppgift:1.1,uppgift:1.2', 'stjärnan finns kvar när sidan stängs direkt');
      await p.waitForTimeout(1700); await till(p, '#u-1.3'); await p.goto(s.bas + '?ny#start'); await p.waitForTimeout(100);
      kolla(await p.evaluate(() => window.__lager['portal/status'].aktuellt) === '#u-1.3', 'senaste sidan sparas när sidan stängs');
    },
    async () => {
      for (const ms of [0, 1500]) {
        const p = await oppna('#u-1.1', { __samtal: ms }, { 'samtal/u-1.1': SAMTAL });
        if (!ms) kolla(await p.locator('.bubbla').count() === 2, 'öppnad direkt på uppgiften: det sparade samtalet visas');
        await p.fill('#chattfalt', 'Ny fråga'); await p.keyboard.press('Enter'); await p.waitForTimeout(ms + 700);
        kolla(await p.evaluate(() => window.__lager['samtal/u-1.1'].meddelanden.map((m) => m.content).join()) === 'Gammal fråga,Gammalt svar,Ny fråga,Nytt svar.', 'ny fråga läggs efter det gamla samtalet (hämtning ' + ms + ' ms)');
        if (!ms) { await p.click('[data-chattrensa]'); await p.waitForTimeout(100); kolla(await p.evaluate(() => window.__lager['samtal/u-1.1'].meddelanden.length) === 0, 'Börja om rensar samtalet'); }
      }
      const p = await oppna('#u-1.1', { __samtal: 'fel' }, { 'samtal/u-1.1': SAMTAL });
      await p.fill('#chattfalt', 'Ny fråga'); await p.keyboard.press('Enter'); await p.waitForTimeout(700);
      kolla(await p.evaluate(() => window.__lager['samtal/u-1.1'].meddelanden.length) === 2 && /Samtalet kunde inte sparas/.test(await rad(p)), 'går det gamla samtalet inte att hämta skrivs det inte över');
    },
    async () => {
      const p = await oppna('#u-1.1', { __samplefel: 'rate_limited' });
      await p.fill('#chattfalt', 'Hej'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
      kolla(await p.locator('[data-chattigen]').count() === 1, 'För många frågor har knappen Försök igen');
      await p.evaluate(() => { window.__samplefel = null; }); await p.click('[data-chattigen]'); await p.waitForTimeout(500);
      kolla(/Hej.*Nytt svar/s.test(await p.innerText('#bubblor')) && !/För många/.test(await p.innerText('#bubblor')), 'och den skickar samma fråga');
    },
    async () => {
      const d = new Date(), idag = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      const p = await oppna('#u-1.1', {}, { 'portal/status': Object.assign({ fragor: { d: idag, n: 49, extra: 0 } }, FORE) });
      kolla(/1 fråga kvar idag/.test(await p.innerText('#chatt')), 'gränsen: antalet kvar syns mot slutet');
      await p.fill('#chattfalt', 'Sista'); await p.keyboard.press('Enter'); await p.waitForTimeout(600);
      kolla(/Nytt svar/.test(await p.innerText('#bubblor')) && /Dagens 50 frågor i kursen är använda/.test(await p.innerText('#chatt')) && await p.locator('#chattfalt').count() === 0, 'gränsen: sista svaret syns och skrivrutan ersätts av beskedet');
      await p.click('[data-merfragor]'); await p.fill('#chattfalt', 'En till'); await p.keyboard.press('Enter'); await p.waitForTimeout(600);
      kolla(await p.evaluate(() => JSON.stringify(window.__lager['portal/status'].fragor)) === JSON.stringify({ d: idag, n: 51, extra: 20 }) && await lost(p) === '2.1,2.2', 'gränsen går att höja för dagen, och räknas i kursens status');
    },
  ];
  await Promise.all(prov.map((f) => f().catch((e) => kolla(false, String(e).slice(0, 300)))));
  await b.close(); s.server.close(); console.log(fel ? fel + ' fel' : 'Allt ok'); process.exit(fel ? 1 : 0);
})();
