// Klicktest av kursen inuti Mina kurser (BESLUT 2026-12-23): samma fönster åt båda hållen, kursens del av databasen,
// chatten, raderingen och Windows-fönstret utan titelrad.
// Körs: node tests/ui/ihop.js <Mina kursers utmapp> <kursens utmapp> [bildmapp]   (NODE_PATH som de andra)
const { chromium } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const { latsas, CHATTSVAR, startaServer, latsasDesktop, vyer } = require('./hjalp');

const [UPP, KURS, BILDER] = [process.argv[2] || 'dist-uppstart', process.argv[3] || 'dist', process.argv[4]].map((p) => p && path.resolve(p));
const DATA = 'd'.repeat(32), DATA2 = 'e'.repeat(32), BILD = 'b'.repeat(32);

(async () => {
  // samma mapp som artefakten: index.html, kurs.html och fillagret under /_blob
  const mapp = fs.mkdtempSync(path.join(os.tmpdir(), 'ihop-'));
  fs.cpSync(KURS, mapp, { recursive: true }); fs.cpSync(UPP, mapp, { recursive: true });
  const D = JSON.parse(fs.readFileSync(path.join(KURS, 'kurs.json'), 'utf8'));
  fs.mkdirSync(path.join(mapp, '_blob'));
  fs.writeFileSync(path.join(mapp, '_blob', DATA), JSON.stringify(D));
  fs.writeFileSync(path.join(mapp, '_blob', DATA2), JSON.stringify(Object.assign({}, D, { kurs: Object.assign({}, D.kurs, { namn: 'Ny version' }) })));
  const { server, bas } = startaServer(mapp, latsas(CHATTSVAR));
  const browser = await chromium.launch();
  let ok = 0, fel = 0; const sidfel = [];
  const kolla = (v, t) => { if (v) ok++; else { fel++; console.log('FEL:', t); } };
  const nySida = async (init, vp = { width: 1440, height: 860 }) => {
    const ctx = await browser.newContext({ viewport: vp }); if (init) await ctx.addInitScript(init);
    const p = await ctx.newPage();
    p.on('pageerror', (e) => sidfel.push(String(e)));
    p.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load/.test(m.text())) sidfel.push(m.text()); });
    await p.goto(bas); await p.waitForTimeout(200);
    await p.evaluate(async ([data, bild]) => {
      const t = new Date().toISOString(), w = window.__skriv;
      await w('kurser/k1', { namn: 'Testkurs', skapad: t, uppdaterad: t, filer: {} }); await w('kurser/k2', { namn: 'Gammal kurs', skapad: t, uppdaterad: '2026-01-01', filer: {} });
      await w('bygg/k1', { status: 'klar', del: 'grund', portal: '#p-k1', uppdaterad: t, ordning: [], steg: {}, logg: [], videoforslag: { kapitel: '1', antal: 2 }, kapitel: ['1'] });
      await w('bygg/k2', { status: 'klar', del: 'grund', portal: 'https://claude.ai/artifact/gammal', uppdaterad: t, ordning: [], steg: {}, logg: [] });
      await w('portaler/k1/installning/bygg', { trigger: 'trig_x', sida: 'https://claude.ai/artifact/mk', kurs: 'k1', motor: 'https://claude.ai/artifact/m', modell: 'sonnet' });
      await w('portaler/k1/innehall/extra', { typ: 'okand', bild: '/_blob/' + bild });
      await w('portaler/k1', { data: data, uppdaterad: t });
    }, [DATA, BILD]);
    await p.waitForTimeout(300);
    return p;
  };
  const ram = (p) => p.frames().find((f) => /kurs\.html/.test(f.url()));
  const synlig = (p) => p.evaluate(() => getComputedStyle(document.getElementById('portal')).visibility === 'visible');
  const oppna = async (p) => { await p.click('.kurskort:has-text("Testkurs") >> text=Öppna portalen'); await p.waitForSelector('#portal iframe'); await ram(p).waitForSelector('nav.meny .tillkurser'); await p.waitForTimeout(300); };

  /* ---- Åt båda hållen, databasen, chatten ---- */
  const p = await nySida();
  const lank = (n) => p.$eval('.kurskort:has-text("' + n + '") a.prim', (a) => [a.getAttribute('href'), a.target]);
  kolla(JSON.stringify(await lank('Testkurs')) === '["#p-k1",""]', 'kursen öppnas i samma fönster: ' + await lank('Testkurs'));
  kolla(JSON.stringify(await lank('Gammal')) === '["https://claude.ai/artifact/gammal","_blank"]', 'en gammal portal öppnas som förut');
  if (BILDER) await p.screenshot({ path: path.join(BILDER, 'lista.png') });
  await oppna(p);
  kolla(await synlig(p) && p.context().pages().length === 1, 'kursen syns, inget nytt fönster');
  kolla((await p.title()).includes(D.kurs.namn), 'fönstrets titel är kursens: ' + await p.title());
  kolla(await ram(p).evaluate(() => document.compatMode) === 'CSS1Compat', 'kursens sida har doctype');
  await ram(p).evaluate(() => { location.hash = '#a-1.1'; }); await p.waitForTimeout(300);
  kolla(await p.waitForFunction(() => (window.__lager['portaler/k1/portal/status'] || {}).logg, null, { timeout: 3000 }).catch(() => null), 'status sparas i kursens del');
  kolla(await p.evaluate(() => !Object.keys(window.__lager).some((k) => /^(portal|samtal|innehall|installning)\//.test(k))), 'ingenting utanför kursens del');
  await ram(p).evaluate(() => { document.documentElement.dataset.prov = '1'; });
  await ram(p).click('.tillkurser'); await p.waitForTimeout(200);
  kolla(!await synlig(p) && await p.innerText('h1') === 'Mina kurser' && await p.title() === 'Mina kurser', 'Mina kurser i kursens meny går tillbaka i samma fönster');
  kolla(await p.evaluate(() => document.activeElement.tagName) === 'H1', 'fokus på rubriken');
  await oppna(p);
  kolla(await ram(p).evaluate(() => document.documentElement.dataset.prov === '1' && location.hash === '#a-1.1'), 'kursen står där man lämnade den');
  // Claude öppnar bara länkar som klickas i det yttre fönstret (Adams prov 2026-12-23: inget hände för en video)
  await p.evaluate(() => { window.__lankar = []; ['click', 'auxclick'].forEach((n) => window.addEventListener(n, (e) => { const l = e.target.closest('a[href^="http"]'); if (l) { e.preventDefault(); window.__lankar.push(l.href + ' ' + l.target); } }, true)); });
  await ram(p).evaluate(() => { location.hash = '#a-1.2'; }); await p.waitForTimeout(200); await ram(p).click('[data-aflik="titta"]'); await p.waitForTimeout(200);
  const video = await ram(p).$eval('#main a[href*="youtube.com/watch"]', (l) => l.href);
  await ram(p).click('#main a[href*="youtube.com/watch"]'); await p.waitForTimeout(150);
  await ram(p).click('#main a[href*="youtube.com/watch"]', { button: 'middle' }); await p.waitForTimeout(150);
  kolla(await p.evaluate((v) => window.__lankar.join() === [v, v].map((x) => x + ' _blank').join(), video), 'en video öppnas genom det yttre fönstret: ' + await p.evaluate(() => window.__lankar.join()));
  // "Skicka rapporten" går samma väg: Claude öppnar inga länkar från kursens ram
  await p.evaluate(() => { window.__lankar.length = 0; }); await ram(p).click('#meny [data-rapport]'); await ram(p).click('[data-rskicka]'); await p.waitForTimeout(100);
  kolla(await p.evaluate(() => window.__lankar.length === 1 && /^https:\/\/docs\.google\.com\/forms\/.* _blank$/.test(window.__lankar[0])), 'rapporten öppnas genom det yttre fönstret: ' + await p.evaluate(() => window.__lankar.join()));
  await ram(p).click('[data-rstang]');
  kolla(p.context().pages().length === 1 && !await p.$('body > a[href*="youtube"]'), 'videon öppnas en gång, länken städas bort');
  // chatten: fråga, svar och samtal i kursens del
  const u = vyer(D).find((h) => /^#u-/.test(h));
  await ram(p).evaluate((h) => { location.hash = h; }, u); await p.waitForTimeout(300);
  await ram(p).fill('#chattfalt', 'Hur börjar man?'); await ram(p).press('#chattfalt', 'Enter'); await p.waitForTimeout(900);
  kolla(/steg ett/.test(await ram(p).innerText('#bubblor')), 'chatten svarar i kursen');
  kolla(await p.evaluate(() => Object.keys(window.__lager).some((k) => /^portaler\/k1\/samtal\//.test(k))), 'samtalet sparas i kursens del');
  // bygget når Mina kurser: videolänken öppnar rätt vy
  await p.evaluate(() => { location.hash = '#k-k1/klart'; }); await p.waitForTimeout(300);
  const vh = await p.$eval('.videorad a', (a) => [a.getAttribute('href'), a.target]);
  kolla(/^#p-k1\/kap-1/.test(vh[0]) && vh[1] === '', 'videolänken pekar in i kursen: ' + vh);
  await p.evaluate(() => { document.querySelectorAll('details').forEach((d) => { d.open = true; }); });
  await p.evaluate((h) => { location.hash = h; }, vh[0]); await p.waitForTimeout(400);
  kolla(await synlig(p) && /^#kap-1/.test(await ram(p).evaluate(() => location.hash)), 'videolänken går till kapitlet');
  // alla vyer inuti ramen
  for (const h of vyer(D)) { await ram(p).evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(25); }
  // ny data byts inte under läsningen, utan när kursen öppnas nästa gång
  await p.evaluate((d) => window.__skriv('portaler/k1', { data: d }), DATA2); await p.waitForTimeout(200);
  kolla(await ram(p).evaluate(() => document.documentElement.dataset.prov) === '1', 'ett färdigt bygge laddar inte om kursen man läser');
  await ram(p).evaluate(() => { location.hash = '#start'; }); await ram(p).click('.tillkurser'); await p.waitForTimeout(150); await oppna(p);
  kolla(await ram(p).evaluate(() => !document.documentElement.dataset.prov) && /Ny version/.test(await ram(p).innerText('nav.meny')), 'nästa gång visas den nya datan');
  await p.reload(); await p.waitForTimeout(900);
  kolla(await synlig(p) && !!ram(p), 'omladdning med kursen öppen öppnar kursen igen');
  await p.evaluate(() => { location.hash = '#p-finnsinte'; }); await p.waitForTimeout(200);
  kolla(!await synlig(p) && /finns inte här/.test(await p.innerText('#main')), 'okänd kurs: förklaring');
  // datan går inte att hämta
  await p.route('**/_blob/**', (r) => r.abort()); await p.evaluate(() => { location.hash = '#'; }); await p.evaluate((d) => window.__skriv('portaler/k1', { data: d }), DATA); await p.waitForTimeout(100);
  await p.evaluate(() => { location.hash = '#p-k1'; }); await p.waitForTimeout(300);
  kolla(/kunde inte öppnas/.test(await p.innerText('#portal')), 'fel visas'); await p.unroute('**/_blob/**');
  await p.click('[data-portaligen]'); await p.waitForTimeout(600); kolla(!!ram(p), 'Försök igen öppnar kursen');
  // ta bort kursen tar portalen med sig
  await ram(p).click('.tillkurser'); await p.waitForTimeout(150);
  await p.click('.kurskort:has-text("Testkurs") .mer'); await p.click('[data-tabort]'); await p.waitForTimeout(100);
  kolla(/portalen tas bort/.test(await p.innerText('.fragtext')) && !/finns kvar/.test(await p.innerText('.fragtext')), 'frågan nämner portalen: ' + await p.innerText('.fragtext'));
  await p.click('[data-bekrafta]'); await p.waitForTimeout(100); await p.click('[data-ny]'); await p.waitForTimeout(900);
  kolla(await p.evaluate(() => !Object.keys(window.__lager).some((k) => /(^|\/)k1(\/|$)/.test(k))), 'allt om kursen är borta: ' + await p.evaluate(() => Object.keys(window.__lager).filter((k) => /k1/.test(k)).join()));
  kolla(await p.evaluate(([a, b]) => window.__borttaget.includes(a) && window.__borttaget.includes(b), [DATA, BILD]), 'datafilen och bilderna är borttagna');
  await p.context().close();

  /* ---- Fönstret ---- */
  const w = await nySida(latsasDesktop('win32', 'granted'));
  const anrop = () => w.evaluate(() => window.__fonster.filter((x) => x !== 'get'));
  kolla((await anrop())[0] === '{"frame":false,"dragHeight":0,"roundedCorners":true}', 'Windows: titelraden tas bort när den är tillåten');
  kolla(await w.isVisible('.fknappar') && !await w.isVisible('#utanram'), 'fönsterknapparna syns');
  kolla(await w.$$eval('.fknappar button', (b) => b.map((x) => x.title).join()) === 'Minimera,Maximera,Stäng', 'tre fönsterknappar');
  if (BILDER) await w.screenshot({ path: path.join(BILDER, 'lista-windows.png') });
  await oppna(w); await ram(w).evaluate(() => { location.hash = '#a-1.1'; }); await w.waitForTimeout(400);
  kolla(await ram(w).evaluate(() => document.documentElement.classList.contains('utan-ram')), 'kursen vet att titelraden är borta');
  const krock = async () => { const k = await w.$eval('.fknappar', (e) => { const r = e.getBoundingClientRect(); return [r.left, r.bottom]; });
    return ram(w).evaluate(([l, b]) => [...document.querySelectorAll('a,button')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > l && r.top < b && r.bottom > 0; }).map((e) => e.className || e.textContent), k); };
  for (const bredd of [1440, 1200, 1000, 800, 600]) { await w.setViewportSize({ width: bredd, height: 860 }); await w.waitForTimeout(80);
    kolla(!(await krock()).length, bredd + ' px: inget under fönsterknapparna: ' + await krock());
    if (BILDER) await w.screenshot({ path: path.join(BILDER, 'kurs-windows-' + bredd + '.png') }); }
  await w.setViewportSize({ width: 1440, height: 860 });
  kolla(await w.evaluate(() => { const r = document.querySelector('.dragremsa').getBoundingClientRect(); return r.left === 272 && r.height === 32 && r.right === innerWidth - 138; }), 'remsan börjar efter menyn');
  await w.click('[data-fonster=min]'); await w.click('[data-fonster=max]'); await w.waitForTimeout(100); await w.click('[data-fonster=max]'); await w.waitForTimeout(100);
  const a = await anrop(); kolla(a.includes('hide') && a.filter((x) => /^bounds/.test(x)).length === 2, 'Minimera och Maximera: ' + a.join(' '));
  kolla(!a.includes('ikon'), 'Minimera: ingen ikon vid klockan');
  await w.click('[data-fonster=stang]'); await w.waitForTimeout(700);
  kolla((await anrop()).slice(-2).join() === 'ikon,hide' && await w.evaluate(() => /^data:image\/png/.test(window.__ikon.icon)), 'Stäng: ikonen vid klockan, sedan göms fönstret');
  if (BILDER) fs.writeFileSync(path.join(BILDER, 'ikon.png'), Buffer.from((await w.evaluate(() => window.__ikon.icon)).split(',')[1], 'base64'));
  await w.evaluate(() => window.__ikon.click()); await w.waitForTimeout(100);
  kolla((await anrop()).slice(-2).join() === 'show,ikon bort' && await ram(w).evaluate(() => location.hash) === '#a-1.1', 'ett klick på ikonen: fönstret tillbaka där man var, ikonen borta');
  await w.context().close();
  const f = await nySida(latsasDesktop('win32', 'prompt'));
  kolla(!(await f.evaluate(() => window.__fonster.some((x) => x !== 'get'))) && await f.isVisible('#utanram') && !await f.isVisible('.fknappar'), 'ny version: en knapp, ingen fråga av sig själv');
  if (BILDER) await f.screenshot({ path: path.join(BILDER, 'lista-windows-knapp.png') });
  await f.click('#utanram'); await f.waitForTimeout(150); kolla(await f.isVisible('.fknappar') && !await f.isVisible('#utanram'), 'knappen tar bort titelraden');
  await f.context().close();
  const m = await nySida(latsasDesktop('darwin'));
  await oppna(m); kolla(await ram(m).evaluate(() => document.documentElement.classList.contains('utan-titelrad')) && !await m.isVisible('.fknappar'), 'macOS som förut, också i kursen');
  if (BILDER) await m.screenshot({ path: path.join(BILDER, 'kurs-mac.png') });
  await m.context().close();
  kolla(await (async () => { const q = await browser.newPage(); await q.goto(bas + 'kurs.html'); await q.waitForTimeout(200); const t = await q.innerText('#main'); await q.close(); return /öppnas från Mina kurser/.test(t); })(), 'kurs.html ensam: förklaring');

  kolla(!sidfel.length, 'inga sidfel: ' + [...new Set(sidfel)].join(' | '));
  console.log(ok + ' ok, ' + fel + ' fel');
  await browser.close(); server.close(); fs.rmSync(mapp, { recursive: true });
  process.exit(fel ? 1 : 0);
})().catch((e) => { console.log('AVBROTT', e); process.exit(1); });
