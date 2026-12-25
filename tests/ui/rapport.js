// "Fel eller förslag?" och kraschkortet i portalen och Mina kurser (BESLUT 2026-12-25).
// Körs: node tests/ui/rapport.js <portalens utmapp> <Mina kursers utmapp> [bildmapp]   (NODE_PATH som de andra)
const { chromium } = require('playwright');
const path = require('path');
const { latsas, startaServer } = require('./hjalp');
const [PORTAL, UPP, BILDER] = [process.argv[2] || 'dist', process.argv[3] || 'dist-uppstart', process.argv[4]].map((x) => x && path.resolve(x));
(async () => {
  const b = await chromium.launch(); let ok = 0, fel = 0;
  const kolla = (v, t) => { if (v) ok++; else { fel++; console.log('FEL:', t); } };
  for (const [namn, mapp] of [['portal', PORTAL], ['uppstart', UPP]]) {
    const { server, bas } = startaServer(mapp, latsas());
    const c = await b.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] });
    const p = await c.newPage(); const sidfel = []; p.on('pageerror', (e) => sidfel.push(String(e)));
    const bild = (n) => BILDER ? p.screenshot({ path: path.join(BILDER, namn + '-' + n + '.png') }) : null;
    const utskrift = () => p.evaluate(() => navigator.clipboard.readText());
    await p.goto(bas + (namn === 'portal' ? '#u-1.1' : '')); await p.waitForTimeout(600);
    const knapp = namn === 'portal' ? '#meny [data-rapport]' : '.villkorlank [data-rapport]';
    kolla(await p.isVisible(knapp), namn + ': knappen syns');
    if (namn === 'portal') kolla(await p.$eval(knapp, (e) => Math.abs(e.getBoundingClientRect().bottom - innerHeight) < 2), 'knappen står längst ner i menyn');
    await bild('1-knapp');
    await p.click(knapp);
    kolla(await p.isVisible('.rapport') && await p.evaluate(() => document.activeElement.getAttribute('data-rtyp')) === 'fel', namn + ': rutan öppnas, fokus på typen');
    await bild('2-ruta');
    await p.click('[data-rkopiera]'); await p.waitForTimeout(100);
    let t = await utskrift();
    kolla(/^Fel i Kursportal\n\nSida: /.test(t) && /Version: \S+/.test(t) && !/@VERSION@/.test(t) && !/Felkod/.test(t), namn + ': rapporten går att kopiera utan att skriva: ' + t);
    if (namn === 'portal') kolla(/Sida: Uppgift 1\.1/.test(t), 'rapporten säger vilken uppgift');
    kolla(/Kopierat/.test(await p.innerText('.rklar')), namn + ': kvittens'); await bild('3-kopierat');
    await p.click('[data-rtyp="forslag"]'); await p.fill('#rapporttext', '<b>/ större</b>');
    await p.click('[data-rkopiera]'); await p.waitForTimeout(100); t = await utskrift();
    kolla(/^Förslag i Kursportal\n\n<b>\/ större<\/b>\n/.test(t), namn + ': det skrivna följer med');
    kolla([...new URL(await p.getAttribute('[data-rskicka]', 'href')).searchParams.values()].includes(t), namn + ': formuläret får samma text');
    await c.route(/docs\.google\.com/, (r) => r.fulfill({ contentType: 'text/html', body: 'formulär' }));
    const [flik] = await Promise.all([c.waitForEvent('page'), p.click('[data-rskicka]')]); await flik.waitForLoadState();
    kolla(/^https:\/\/docs\.google\.com\/forms\//.test(flik.url()) && /Tryck Skicka/.test(await p.innerText('.rklar')), namn + ': Skicka öppnar formuläret i en ny flik'); await flik.close(); await p.bringToFront();
    await p.focus('[data-rkopiera]'); const h = await p.evaluate(() => location.hash); await p.keyboard.press('/');
    kolla(await p.evaluate(() => location.hash) === h, namn + ': sidans genvägar är av i rutan');
    await p.keyboard.press('Escape'); kolla(!(await p.isVisible('.rapport')), namn + ': Esc stänger');
    // urklipp nekat: texten går att markera
    await p.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('nej')); });
    await p.click(knapp); await p.click('[data-rkopiera]'); await p.waitForTimeout(100);
    kolla(await p.isVisible('.rsjalv') && /^Fel i Kursportal/.test(await p.inputValue('.rsjalv')), namn + ': reservläge när kopieringen nekas');
    await p.click('[data-rstang]');
    // krasch
    await p.evaluate(() => { [1, 2, 3].forEach(() => window.dispatchEvent(new ErrorEvent('error', { message: 'Oväntat "hemlig boktext" här', filename: location.origin + '/index.html', lineno: 12, colno: 3 }))); });
    kolla((await p.$$('.krasch')).length === 1, namn + ': ett kort, inte tre'); await bild('4-krasch');
    await p.waitForTimeout(6500); kolla(await p.isVisible('.krasch'), namn + ': kortet står kvar');
    await p.click('.krasch [data-rapport]');
    kolla(!(await p.$('.krasch')) && /index\.html:12:3/.test(await p.innerText('.rapport dl')) && !/hemlig/.test(await p.innerText('.rapport')), namn + ': felkoden utan citerad text'); await bild('5-kraschruta');
    await p.click('[data-rstang]');
    await p.evaluate(() => window.dispatchEvent(new ErrorEvent('error', { message: 'ResizeObserver loop completed with undelivered notifications.' })));
    kolla(!(await p.$('.krasch')), namn + ': webbläsarens notis är ingen krasch');
    await p.setViewportSize({ width: 390, height: 700 }); await p.waitForTimeout(200); await p.click(knapp);
    kolla(await p.evaluate(() => { const r = document.querySelector('.rapport').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth; }), namn + ': ryms på 390 px');
    await p.click('[data-rstang]'); await p.setViewportSize({ width: 1280, height: 800 });
    if (namn === 'portal') {
      await p.click('#menyknapp'); await p.waitForTimeout(400); await bild('6-infalld');
      kolla(await p.$eval(knapp, (e) => { const r = e.getBoundingClientRect(); return r.width >= 44 && r.right <= 69 && Math.abs(r.bottom - innerHeight) < 2; }), 'infälld meny: ikonen längst ner');
    }
    kolla(sidfel.length === 0, namn + ': sidfel ' + sidfel.join(' | ')); server.close();
  }
  console.log(ok + ' ok, ' + fel + ' fel'); await b.close(); process.exit(fel ? 1 : 0);
})();
