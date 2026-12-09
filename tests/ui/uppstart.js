// Klicktest av Mina kurser och uppstarten, med låtsad db (i minnet) och fillager.
// Körs: node tests/ui/uppstart.js [utmapp]   (bygg först med bygg/bygg_uppstart.py)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { latsas, startaServer } = require('./hjalp');
const { PDFDocument } = require('pdf-lib');

const UT = path.resolve(process.argv[2] || 'dist-uppstart');
const PDFLIB = require.resolve('pdf-lib/dist/pdf-lib.min.js');
// låtsad window.claude (hjalp.js): db i minnet (sparad i sessionStorage, data() djupfryst, lyssnarna får skrivningar efter 5 ms), mcp och fillager
const LATSAS = latsas();

async function storPdf() {
  // en PDF på drygt 30 MB: åtta sidor med slumpbrus som inte går att komprimera
  const d = await PDFDocument.create();
  for (let i = 0; i < 8; i++) {
    const p = d.addPage([600, 800]);
    const brus = require('crypto').randomBytes(4 * 1024 * 1024);
    const s = d.context.stream(brus, {}); const ref = d.context.register(s);
    p.node.set(require('pdf-lib').PDFName.of('Brus'), ref);
    p.drawText('Sida ' + (i + 1), { x: 50, y: 700, size: 30 });
  }
  // ett bokmärke "1 Vektorer" till sidan 3, och sidetiketter som börjar på 11
  const { PDFName, PDFString, PDFNumber } = require('pdf-lib');
  const ctx = d.context, utRef = ctx.nextRef();
  const post = ctx.register(ctx.obj({ Title: PDFString.of('1 Vektorer'), Parent: utRef, Dest: ctx.obj([d.getPages()[2].ref, PDFName.of('Fit')]) }));
  ctx.assign(utRef, ctx.obj({ Type: 'Outlines', First: post, Last: post, Count: PDFNumber.of(1) }));
  d.catalog.set(PDFName.of('Outlines'), utRef);
  d.catalog.set(PDFName.of('PageLabels'), ctx.obj({ Nums: ctx.obj([0, ctx.obj({ S: PDFName.of('D'), St: PDFNumber.of(11) })]) }));
  return Buffer.from(await d.save());
}

(async () => {
  const { server, bas } = startaServer(UT, LATSAS);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const sidfel = [];
  page.on('pageerror', (e) => sidfel.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|ERR_|Failed to load/.test(m.text())) sidfel.push(m.text()); });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.route(/cdnjs\.cloudflare\.com\/ajax\/libs\/pdf-lib\/1\.17\.1\/pdf-lib\.min\.js/, (r) => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(PDFLIB, 'utf8') }));
  let ok = 0, fel = 0;
  const kolla = (v, t) => { if (v) ok++; else { fel++; console.log('FEL:', t); } };
  const text = () => page.innerText('#main');
  const vanta = (ms) => page.waitForTimeout(ms);

  await page.goto(bas); await vanta(400);
  kolla(/Inga kurser än/.test(await text()), 'tom lista');
  await page.click('[data-ny]'); await vanta(400);
  // Ny kurs på en sida (kort 6.7/02): namn, släppzon, fem delar, byggrutan
  const oppna = async (id) => { if (!(await page.$('#del-' + id + '.oppen'))) { await page.click('[data-kdel="' + id + '"]'); await vanta(150); } };
  kolla(/Ny kurs/.test(await page.innerText('h1')) && await page.$('.stegnav') === null && await page.$('[data-nasta]') === null, 'en sida utan steg');
  kolla(JSON.stringify(await page.$$eval('.delrad b', (n) => n.map((x) => x.textContent))) === JSON.stringify(['Gamla tentor', 'Kursbok och blad', 'Videor', 'Övrigt om kursen', 'Inställningar']), 'fem delar i ordning');
  kolla(JSON.stringify(await page.$$eval('.kdel.oppen', (n) => n.map((x) => x.id))) === JSON.stringify(['del-tentor']), 'före släpp är bara Gamla tentor utfälld');
  kolla(await page.evaluate(() => { const k = document.querySelector('.ensida .kortyta'), b = document.getElementById('byggruta'); return k.scrollHeight <= k.clientHeight + 1 && b && b.getBoundingClientRect().bottom <= k.getBoundingClientRect().bottom + 1; }), 'kortet klipps inte: byggrutan ryms (skärmbild 2026-12-05)');
  kolla(await page.$('[data-bygg="grund"]:not([disabled])') === null, 'Bygg kräver kursnamn');
  kolla(await page.$('[data-vaxel="canvas"]') === null && await page.$('#canvaslank') === null, 'Canvas visas inte (PLAN 3.5)');
  kolla(!/Snabbast att bygga|Lite mer arbete/.test(await text()), 'figurvalet lovar inget om bygget');
  kolla(await page.$('#larosate') === null, 'inget lärosäte (grind B 2026-12-05)');
  await page.fill('#namn', 'Linjär algebra II'); await page.fill('#kod', '1MA351'); await vanta(100);
  kolla(/Linjär algebra II/.test(await page.innerText('h1')), 'rubriken följer namnet');
  await page.click('[data-kdel="videor"]'); await vanta(150);
  kolla(await page.$('#del-videor.oppen') !== null && (await page.getAttribute('[data-kdel="videor"]', 'aria-expanded')) === 'true', 'en del fälls ut på plats');
  await page.click('[data-kdel="videor"]'); await vanta(150);
  kolla(await page.$('#del-videor.oppen') === null, 'och fälls ihop');

  // tentor: en PDF, en Word-fil
  const liten = Buffer.from(await (await PDFDocument.create()).save());
  await page.setInputFiles('input[data-fil="tentor"]', [{ name: 'tenta-2024.pdf', mimeType: 'application/pdf', buffer: liten }, { name: 'tenta.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('x') }]);
  await vanta(400);
  kolla(/tenta-2024\.pdf/.test(await text()), 'PDF:en laddas upp');
  kolla(/Spara som PDF/.test(await page.innerText('.fil.felrad')), 'Word-filen får ett tips om PDF');
  await page.check('[data-prov="0"]'); await vanta(900);
  kolla((await page.evaluate(() => Object.values(window.__lager)[0].filer.tentor[0].provtenta)) === true, 'provtentan markeras');
  kolla(await page.$('#del-tentor .delrad .m.klart') !== null && /1 tenta, varav 1 provtenta/.test(await page.innerText('[data-delrad="tentor"]')), 'delen blir klar och raden räknar');

  // bok: en stor PDF som delas
  await oppna('bok');
  const stor = await storPdf();
  kolla(stor.length > 21 * 1048576, 'testfilen är över gränsen (' + Math.round(stor.length / 1048576) + ' MB)');
  await page.setInputFiles('input[data-fil="bok"]', [{ name: 'kompendium.pdf', mimeType: 'application/pdf', buffer: stor }]);
  await page.waitForSelector('#del-bok .fil:not(.laddar):not(.felrad)', { timeout: 60000 }); await vanta(600);
  const upp = await page.evaluate(() => window.__uppladdat);
  const delar = upp.filter((x) => x.typ === 'application/pdf').slice(1);
  kolla(delar.length >= 2 && delar.every((x) => x.storlek <= 20 * 1048576), 'stor PDF delas i delar under 20 MB (' + delar.map((x) => Math.round(x.storlek / 1048576) + ' MB').join(', ') + ')');
  const post0 = await page.evaluate(() => { const k = Object.values(window.__lager).find((x) => x && x.filer && x.filer.bok && x.filer.bok.length); return k && k.filer.bok; });
  kolla(post0 && JSON.stringify(post0[0].bokmarken) === JSON.stringify([[0, '1 Vektorer', 2]]) && JSON.stringify(post0[0].sidnummer) === JSON.stringify([11, 12, 13, 14, 15, 16, 17, 18]) && !post0[1].bokmarken, 'bokmärken och sidnummer sparas på första delen');
  kolla(/delad i \d delar/.test(await text()) && /s\. 1–/.test(await text()) && (await page.$$('#del-bok ul.filer .fil')).length === 1, 'delarna visas som en fil med sidintervall');
  kolla(/1 kursbok/.test(await page.innerText('[data-delrad="bok"]')), 'den delade boken räknas som en bok');
  await page.click('[data-bort="bok|0"]'); await vanta(300);
  kolla((await page.evaluate(() => window.__borttaget.length)) === delar.length, 'alla delar tas bort ur lagret');

  // videor
  await oppna('videor');
  await page.fill('#videolankar', 'https://www.youtube.com/playlist?list=PLabc\nhttps://vimeo.com/123'); await vanta(100);
  kolla(/vimeo/.test(await page.innerText('#videofel')), 'länk som inte är YouTube visas');
  await page.click('[data-vaxel="videosok"]'); await vanta(100);
  kolla((await page.getAttribute('[data-vaxel="videosok"]', 'aria-checked')) === 'true', 'videosök slås på');
  kolla(/Egna länkar, sök per avsnitt/.test(await page.innerText('[data-delrad="videor"]')), 'raden säger vad som valts');
  // tentadatum (skriva siffra för siffra: fältet får inte ritas om under tiden, Adam 2026-11-03)
  await oppna('ovrigt');
  await page.evaluate(() => { window.__datumfalt = document.getElementById('tentadatum'); });
  await page.click('#tentadatum'); await page.keyboard.type('03152027', { delay: 60 }); await vanta(300);
  kolla(await page.evaluate(() => document.getElementById('tentadatum') === window.__datumfalt && document.activeElement === window.__datumfalt), 'datumfältet ritas inte om medan man skriver');
  kolla((await page.inputValue('#tentadatum')) === '2027-03-15', 'datumet skrivs in siffra för siffra (' + (await page.inputValue('#tentadatum')) + ')');
  kolla(/tenta 15 mar/i.test(await page.innerText('[data-delrad="ovrigt"]')) && await page.$('#del-ovrigt .delrad .m.klart') !== null, 'Övrigt om kursen blir klar och visar datumet (' + await page.innerText('[data-delrad="ovrigt"]') + ')');
  await page.fill('#tentadatum', '2027-03-15'); await page.dispatchEvent('#tentadatum', 'change'); await vanta(200);
  // kursinfo
  kolla(await page.$('#text-info') !== null && /Kursplan/.test(await page.innerText('#del-ovrigt')) && /Tentadatum och schema/.test(await page.innerText('#del-ovrigt')), 'kursplan, datum och kursinfo i samma del');
  await page.fill('#text-info', 'Tentan kommer att äga rum den 12:e januari 2027. Högst 40 poäng.'); await vanta(900);
  kolla(/\d+ tecken/.test(await page.innerText('#textinfo-info')), 'antal tecken visas');
  await page.setInputFiles('input[data-fil="info"]', [{ name: 'PageRank.pdf', mimeType: 'application/pdf', buffer: liten }]); await vanta(400);
  await page.selectOption('select[data-flytta="info|0"]', 'ovrigt'); await vanta(900);
  const flyttad = await page.evaluate(() => Object.values(window.__lager)[0].filer);
  kolla(flyttad.info.length === 0 && flyttad.ovrigt.length === 1 && flyttad.ovrigt[0].namn === 'PageRank.pdf', 'filen flyttas till Övrigt material');
  // val
  await oppna('val');
  if (process.env.SKARMBILD) { await page.click('[data-figur="3d"]'); await vanta(900); await (await page.$('#kortinre')).screenshot({ path: process.env.SKARMBILD + '-val.png' }); const vp = page.viewportSize(); await page.setViewportSize({ width: 390, height: 844 }); await vanta(300); await (await page.$('#kortinre')).screenshot({ path: process.env.SKARMBILD + '-val-390.png' }); await page.setViewportSize(vp); await page.click('[data-figur="platta"]'); await vanta(100); }
  kolla((await page.$$('.val .figbild canvas')).length === 2, 'båda figurvalen visar en figur (kort 6.7/03)');
  kolla(/Dra för att vrida/.test(await page.innerText('[data-figur="3d"]')), '3D-valet säger att figuren går att dra');
  {
    const r = await (await page.$('[data-figur="3d"] canvas')).boundingBox();
    await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await page.mouse.down();
    await page.mouse.move(r.x + r.width / 2 + 60, r.y + r.height / 2 + 10, { steps: 6 }); await page.mouse.up(); await vanta(150);
    kolla((await page.getAttribute('[data-figur="3d"]', 'aria-checked')) === 'false', 'ett drag i 3D-figuren vrider utan att byta val');
  }
  await page.click('[data-figur="3d"] canvas'); await vanta(100);
  kolla((await page.getAttribute('[data-figur="3d"]', 'aria-checked')) === 'true', '3D väljs, även med klick i figuren');
  await page.click('[data-vaxel="ledtrad"]'); await vanta(100);
  kolla(await page.$('#del-val.oppen') !== null && await page.$('#del-ovrigt.oppen') !== null, 'utfällda delar står kvar när sidan ritas om');
  kolla(await page.isDisabled('.byggruta .knapp'), 'Bygg är inaktiv tills byggkörningen finns');
  // länkar till ett gammalt steg (portalens knappar) fäller ut rätt del
  await page.evaluate(() => { location.hash = location.hash.replace(/\/.*$/, '') + '/schema'; }); await vanta(500);
  kolla(await page.$('#del-ovrigt.oppen') !== null, '#k-<kurs>/schema fäller ut Övrigt om kursen');
  await vanta(900);
  const k = await page.evaluate(() => Object.values(window.__lager)[0]);
  kolla(k.namn === 'Linjär algebra II' && k.kod === '1MA351' && k.tentadatum === '2027-03-15', 'kursen sparad');
  kolla(k.installningar.figur === '3d' && k.installningar.ledtrad === false && k.installningar.videosok, 'valen sparade');
  kolla(k.lankar.videor.length === 1, 'länkar sparade');
  kolla(/12:e januari 2027/.test(k.text.info), 'inklistrad text sparad');

  // listan
  await page.click('a.tillbaka'); await vanta(500);
  kolla(/Linjär algebra II/.test(await text()) && /1MA351/.test(await text()), 'kursen i listan');
  kolla(/Redo att bygga/i.test(await text()), 'läget Redo att bygga (namn och tentor)');
  // sparat efter omladdning, och en ny kurs med filer men utan tentor ger varningen
  await page.reload(); await vanta(500);
  kolla(/Linjär algebra II/.test(await text()), 'kursen finns kvar efter omladdning');
  await page.click('[data-ny]'); await vanta(400); await page.fill('#namn', 'Utan tentor');
  await oppna('bok'); await page.setInputFiles('input[data-fil="bok"]', [{ name: 'bok.pdf', mimeType: 'application/pdf', buffer: liten }]); await vanta(500);
  kolla(await page.$('#del-tentor.oppen') !== null && /Utan tentor/.test(await page.innerText('#del-tentor .varning')), 'varningen när filer finns men inga tentor');
  // kort 01 (ticket 02): två kursboksfiler ger frågan; Ja slår ihop dem i namnordning
  await page.setInputFiles('input[data-fil="bok"]', [{ name: 'Kompendium del 2.pdf', mimeType: 'application/pdf', buffer: liten }]); await vanta(600);
  kolla(/Hör de till samma bok\?/.test(await page.innerText('#del-bok')) && /1 fråga/.test(await page.innerText('[data-delrad="bok"]')) && await page.$('#del-bok .delrad .m.kolla') !== null, 'frågan syns och räknas i delen');
  await page.click('[data-bokja]'); await vanta(900);
  const kb = await page.evaluate(() => Object.values(window.__lager).find((x) => x && x.namn === 'Utan tentor').filer.bok);
  kolla(kb.length === 2 && kb[0].delAv && kb[0].delAv === kb[1].delAv && kb[0].namn === 'bok.pdf' && kb[1].namn === 'Kompendium del 2.pdf', 'Ja ger samma delAv i namnordning');
  kolla(!/Hör de till samma bok/.test(await page.innerText('#del-bok')) && /2 filer som en bok/.test(await page.innerText('#del-bok')) && /1 kursbok/.test(await page.innerText('[data-delrad="bok"]')), 'en rad, en bok, ingen fråga');

  // bygget: inte påkopplat, sedan påkopplat, start, framsteg och klart
  await page.setViewportSize({ width: 1280, height: 900 });
  const id1 = await page.evaluate(() => Object.keys(window.__lager).filter((p) => p.indexOf('kurser/') === 0)[0].split('/')[1]);
  await page.evaluate((x) => { location.hash = '#k-' + x + '/klart'; }, id1); await vanta(500);
  kolla(await page.isDisabled('.byggruta [disabled]') && /inte påkopplat/.test(await page.innerText('.byggruta')), 'utan inställning går bygget inte att starta');
  await page.evaluate(() => window.__skriv('installning/bygg', { trigger: 'trig_test', sida: 'https://claude.ai/artifact/sida', motor: 'https://claude.ai/artifact/motor' })); await vanta(300);
  kolla(await page.$('[data-bygg="grund"]:not([disabled])') !== null && /^ca \d+ minuter\s*Claude-användning$/.test(await page.$eval('.byggruta .block.gor [data-bygg] + .chips', (s) => s.innerText.trim())), 'Bygg grunden med uppskattad tid och kostnad direkt under knappen (variant B)');
  const nr0 = await page.innerText('.byggruta .block.nu');
  kolla(/Grunden byggs först/.test(nr0) && !/byggs nu|sidan kan stängas/.test(nr0) && (await page.$$('.byggruta .block.nu .innehall span')).length >= 3 && await page.$('.byggruta .hoger .block.gor [data-bygg]') !== null, 'första bygget: Nu till vänster med innehållet som block, Bygg grunden till höger, inget "sidan kan stängas" (variant B)');
  kolla(await page.$eval('.byggruta .innehall', (n) => { const s = [...n.children], r = n.getBoundingClientRect(), rad = s.filter((x) => Math.abs(x.getBoundingClientRect().top - s[0].getBoundingClientRect().top) < 2), sist = rad[rad.length - 1].getBoundingClientRect(); return r.right - sist.right < 2; }), 'innehållsblocken fyller raden jämnt (BESLUT 2026-12-09)');
  await page.click('[data-bygg="grund"]'); await vanta(400);
  const an = await page.evaluate(() => window.__anrop[0]);
  kolla(an && an.server === 'Claude Code Remote' && an.tool === 'fire_trigger' && an.input.trigger_id === 'trig_test' && JSON.parse(an.input.text).kurs === id1 && JSON.parse(an.input.text).del === 'grund', 'knappen startar uppgiften med kursens id');
  kolla((await page.evaluate((x) => window.__lager['bygg/' + x].status, id1)) === 'startar', 'statusen sparas som startar');
  await page.evaluate((x) => window.__skriv('bygg/' + x, { status: 'kör', del: 'grund', startad: new Date().toISOString(), uppdaterad: new Date().toISOString(), ordning: ['motor', 'hamta', 'forbered'], steg: { motor: { lage: 'klar', text: '43 filer' }, hamta: { lage: 'kor', text: '12 av 37 filer' }, forbered: { lage: 'vantar', text: '' } }, logg: [{ t: '2026-11-03T09:26:40Z', text: 'Motorn hämtad.' }], portal: null }), id1); await vanta(300);
  let bt = await page.innerText('.byggruta');
  kolla(/Hämtar filerna/.test(bt) && /12 av 37 filer/.test(bt) && await page.$('.byggsteg li.kor .snurr') !== null, 'framsteget syns live');
  kolla(await page.$('[data-bygg]') === null, 'ingen startknapp medan bygget pågår');
  const nu1 = (await page.innerText('.byggruta .block.nu')).replace(/\s+/g, ' ');
  kolla(nu1.includes('Grunden byggs') && /Steg 2 av 3 Hämtar filerna 12 av 37 filer/.test(nu1) && /sidan kan stängas/.test(nu1) && (await page.$$('.byggruta .segment i')).length === 3 && await page.$('.byggruta .segment i.kor') !== null && !(await page.$eval('.byggruta .byggdetaljer', (d) => d.open)), 'kör: Nu med stegmätare, steget och "sidan kan stängas"; stegen bakom Detaljer (variant B)');
  await page.click('.byggruta .byggdetaljer summary'); await vanta(100);
  await page.evaluate((x) => window.__skriv('bygg/' + x, Object.assign({}, window.__lager['bygg/' + x], { uppdaterad: new Date().toISOString(), steg: { motor: { lage: 'klar', text: '43 filer' }, hamta: { lage: 'klar', text: '37 filer' }, forbered: { lage: 'kor', text: '' } } })), id1); await vanta(300);
  kolla(await page.$eval('.byggruta .byggdetaljer', (d) => d.open) && /Läser kursboken/.test(await page.innerText('.byggruta .block.nu')), 'utfällningen står öppen när rutan ritas om live');
  await page.click('.byggruta .byggdetaljer summary'); await vanta(100);
  await page.evaluate((x) => window.__skriv('bygg/' + x, { status: 'klar', del: 'grund', startad: new Date().toISOString(), uppdaterad: new Date().toISOString(), ordning: ['motor'], steg: { motor: { lage: 'klar', text: '' } }, logg: [], portal: 'https://claude.ai/artifact/portal', sammanfattning: '5 kapitel, 22 avsnitt.' }), id1); await vanta(300);
  bt = await page.innerText('.byggruta');
  kolla(/5 kapitel, 22 avsnitt/.test(bt) && await page.$('.byggruta a[href="https://claude.ai/artifact/portal"]') !== null && /Bygg nästa kapitel/.test(bt) && !/Bygg om grunden/.test(bt), 'klart utan delar: sammanfattning, länk till portalen och Bygg nästa kapitel');
  const klarMed = (delar) => page.evaluate(({ x, delar }) => window.__skriv('bygg/' + x, { status: 'klar', del: 'grund', startad: new Date().toISOString(), uppdaterad: new Date().toISOString(), ordning: ['motor'], steg: { motor: { lage: 'klar', text: '' } }, logg: [], portal: 'https://claude.ai/artifact/portal', sammanfattning: 'Grunden är byggd.', delar }), { x: id1, delar });
  await klarMed({ kapitel: [1, 2], tentor: [13, 13], blad: [0, 0], kapitel_lista: [{ nr: '1', klar: true }, { nr: '2', klar: false }] }); await vanta(300);
  bt = await page.innerText('.byggruta');
  kolla(/Bygg kapitel 2/.test(bt) && (await page.$$eval('.byggruta .byggdetaljer .delar .chip', (n) => n.map((x) => x.textContent).join(' · '))) === 'Tentor 13 av 13' && await page.$$eval('.byggruta .klar', (n) => n.length) >= 1 && await page.$('.byggruta [data-kapitel="2"]') !== null, 'klar med delar: Bygg kapitel 2, delar som chips utan kapitel (står i märkena) och märke för klart kapitel');
  kolla(/Öppna kursen/.test(await page.evaluate(() => { const a = document.querySelector('.byggruta .block.gor a.knapp.prim'); return a ? a.textContent : ''; })) && await page.$('.byggruta [data-bygg].knapp.sek') !== null && (await page.$$('.byggruta a[href="https://claude.ai/artifact/portal"]')).length === 1, 'klar: Öppna kursen är huvudknappen, Bygg kapitel 2 bredvid, bara en länk (kort 6.7/04)');
  if (process.env.SKARMBILD) await (await page.$('.byggruta')).screenshot({ path: process.env.SKARMBILD + '-klar.png' });
  kolla(await page.$('.byggruta .block.nu.t-klar .lageikon.t-klar') !== null && (await page.$$('.byggruta .byggsteg li')).length > 0 && !(await page.$eval('.byggruta .byggdetaljer', (d) => d.open)), 'klar: blått Nu med grön bock, stegen bakom Detaljer');
  const antal = await page.evaluate(() => window.__anrop.length);
  await page.click('[data-bygg="grund"]'); await vanta(400);
  const ak = await page.evaluate(() => window.__anrop[window.__anrop.length - 1]), pk = ak && JSON.parse(ak.input.text);
  kolla((await page.evaluate(() => window.__anrop.length)) === antal + 1 && JSON.stringify(pk.kapitel) === '["2"]' && pk.modell_skriv === 'sonnet', 'klicket startar kapitel 2 med modell_skriv sonnet');
  const sp = await page.evaluate((x) => window.__lager['bygg/' + x], id1);
  kolla(sp.status === 'startar' && JSON.stringify(sp.kapitel) === '["2"]' && sp.delar && sp.delar.kapitel_lista.length === 2, 'startstatusen sparas med kapitel och delar kvar');
  kolla(sp.steg && Object.keys(sp.steg).length === 0 && !/✓/.test(await page.innerText('.byggruta .byggsteg')), 'startstatusen nollställer stegen: inga gamla bockar (kort 6.6/03)');
  // Kön medan bygget pågår (BESLUT 2026-11-30): nästa kapitel läggs i byggko/<kurs>, inget startas
  const l3 = [{ nr: '1', klar: true }, { nr: '2', klar: false }, { nr: '3', klar: false }];
  await page.evaluate(({ x, l3 }) => window.__skriv('bygg/' + x, { status: 'kör', del: 'grund', kapitel: ['2'], startad: new Date().toISOString(), uppdaterad: new Date().toISOString(), ordning: ['motor'], steg: { motor: { lage: 'kor', text: '' } }, logg: [], portal: 'https://claude.ai/artifact/portal', delar: { kapitel: [1, 3], kapitel_lista: l3 } }), { x: id1, l3 }); await vanta(300);
  kolla(/Lägg kapitel 3 i kö/.test(await page.innerText('.byggruta .block.ko')) && await page.$('.byggruta .block.ko [data-kolagg].prim') !== null, 'medan kapitel 2 byggs: Kön till höger med Lägg kapitel 3 i kö');
  const ak0 = await page.evaluate(() => window.__anrop.length);
  await page.click('[data-kolagg="3"]'); await vanta(300);
  kolla((await page.evaluate(() => window.__anrop.length)) === ak0 && JSON.stringify(await page.evaluate((x) => window.__lager['byggko/' + x], id1)) === JSON.stringify({ poster: [{ typ: 'kapitel', nr: '3' }] }), 'i kön i byggko, inget startat');
  kolla(/Kapitel 3\s*startar efter kapitel 2/.test(await page.innerText('.byggruta .block.ko .korad')) && await page.$('.byggruta .kapmarke.iko') !== null && await page.$('[data-kolagg]') === null && await page.$('.byggruta .block.nu a.knapp.prim') !== null, 'Kapitel 3 i Kön, streckat märke, ingen ny köknapp, Öppna portalen blir huvudknapp (variant B)');
  await page.click('[data-kobort="kapitel:3"]'); await vanta(300);
  kolla(JSON.stringify(await page.evaluate((x) => window.__lager['byggko/' + x], id1)) === JSON.stringify({ poster: [] }) && await page.$('[data-kolagg="3"]') !== null, 'Ta bort ur kön');
  // Två i kön: den andra startar efter den första, köknappen finns kvar för nästa (kort 6.6/05)
  await page.evaluate(({ x, l3 }) => { window.__skriv('bygg/' + x, { status: 'kör', del: 'grund', kapitel: ['2'], startad: new Date().toISOString(), uppdaterad: new Date().toISOString(), ordning: ['motor'], steg: { motor: { lage: 'kor', text: '' } }, logg: [], portal: 'https://claude.ai/artifact/portal', delar: { kapitel: [1, 5], kapitel_lista: l3.concat([{ nr: '4', klar: false }, { nr: '5', klar: false }]) } }); window.__skriv('byggko/' + x, { poster: [{ typ: 'kapitel', nr: '3' }, { typ: 'kapitel', nr: '4' }] }); }, { x: id1, l3 }); await vanta(300);
  const nr2 = await page.innerText('.byggruta .block.ko');
  kolla(/Kapitel 3\s*startar efter kapitel 2/.test(nr2) && /Kapitel 4\s*startar efter kapitel 3/.test(nr2) && /Lägg kapitel 5 i kö\s*startar efter kapitel 4/.test(nr2) && (await page.$$('.byggruta [data-kobort]')).length === 2, 'två i kön: kapitel 4 startar efter kapitel 3, Ta bort ur kön per rad, köknappen för kapitel 5');
  await page.evaluate((x) => window.__skriv('byggko/' + x, { poster: [] }), id1); await vanta(200);
  // Mellan två köade kapitel (uppgiftskort 6.6/02, variant B): kapitel 3 står på tur i portalens kö, ingen Bygg-knapp
  await page.evaluate(({ x, l3 }) => window.__skriv('bygg/' + x, { status: 'klar', del: 'grund', kapitel: ['2'], startad: new Date().toISOString(), uppdaterad: new Date().toISOString(), ordning: ['motor'], steg: { motor: { lage: 'klar', text: '' } }, logg: [], portal: 'https://claude.ai/artifact/portal', sammanfattning: 'Kapitel 2 byggt.', delar: { kapitel: [2, 3], kapitel_lista: [l3[0], { nr: '2', klar: true }, l3[2]] }, ko_portal: [{ typ: 'kapitel', nr: '3' }] }), { x: id1, l3 }); await vanta(300);
  bt = await page.innerText('.byggruta');
  if (process.env.SKARMBILD) { await (await page.$('.byggruta')).screenshot({ path: process.env.SKARMBILD + '-dator.png' }); const vp = page.viewportSize(); await page.setViewportSize({ width: 390, height: 844 }); await vanta(200); await (await page.$('.byggruta')).screenshot({ path: process.env.SKARMBILD + '-390.png' }); await page.setViewportSize(vp); }
  kolla(/Kapitel 3 står på tur/.test(bt) && await page.$('.byggruta [data-bygg]') === null && await page.$('.byggruta .kapmarke.patur') !== null && await page.$('.byggruta .block.gor a.prim[href="https://claude.ai/artifact/portal"]') !== null && /Plugga under tiden/i.test(await page.innerText('.byggruta .block.gor')) && !/Gör så här/i.test(bt), 'står på tur: blått märke, Plugga under tiden med Öppna portalen, ingen Bygg-knapp');
  await page.evaluate(({ x }) => window.__skriv('bygg/' + x, Object.assign({}, window.__lager['bygg/' + x], { status: 'kör', uppdaterad: new Date().toISOString(), kapitel: ['3'], ko_portal: null })), { x: id1 }); await vanta(300);
  kolla(!/står på tur/.test(await page.innerText('.byggruta')), 'nästa körning börjar: live, utan omladdning');
  await klarMed({ kapitel: [2, 2], tentor: [13, 13], blad: [0, 0], kapitel_lista: [{ nr: '1', klar: true }, { nr: '2', klar: true }] }); await vanta(300);
  bt = await page.innerText('.byggruta');
  kolla(/Alla 2 kapitel är byggda/.test(bt) && /Tentor 13 av 13/.test(await page.innerText(".byggruta .block.nu")) && await page.$('.byggruta [data-bygg]') === null && await page.$('.byggruta a[href="https://claude.ai/artifact/portal"]') !== null, 'alla klara: rubriken säger det, delarna i Nu, ingen Bygg-knapp, Öppna kursen finns kvar');
  const klarVideo = (delar) => page.evaluate(({ x, delar }) => window.__skriv('bygg/' + x, { status: 'klar', del: 'grund', startad: new Date().toISOString(), uppdaterad: new Date().toISOString(), ordning: ['motor'], steg: { motor: { lage: 'klar', text: '' } }, logg: [], portal: 'https://claude.ai/artifact/portal', sammanfattning: 'Grunden är byggd.', delar, videoforslag: { kapitel: '3', antal: 7 } }), { x: id1, delar });
  await klarVideo({ kapitel: [1, 2], tentor: [13, 13], blad: [0, 0], kapitel_lista: [{ nr: '1', klar: true }, { nr: '2', klar: false }] }); await vanta(300);
  kolla(/Videoförslag till kapitel 3/.test(await page.innerText('.byggruta .videorad')) && await page.$('.byggruta .videorad a[href$="#kap-3"]') !== null, 'klar med videoforslag: raden "Videoförslag till kapitel 3" med länk till #kap-3');
  await page.click('[data-bygg="grund"]'); await vanta(400);
  const spv = await page.evaluate((x) => window.__lager['bygg/' + x], id1);
  kolla(spv.videoforslag === null && await page.$('.byggruta .videorad') === null, 'byggklicket sparar videoforslag: null och raden är borta');
  await klarMed(undefined); await vanta(300);
  await page.evaluate(() => { location.hash = '#'; }); await vanta(400);
  kolla(await page.$('.kurskort a[href="https://claude.ai/artifact/portal"]') !== null && /Byggd/i.test(await text()), 'kurskortet länkar till portalen');
  await page.evaluate(() => { window.__mcpfel = 'server_not_connected'; }); await page.evaluate((x) => { location.hash = '#k-' + x + '/klart'; }, id1); await vanta(400);
  await page.click('[data-bygg="grund"]'); await vanta(400);
  kolla(/Connectorn Claude Code Remote är inte tillagd/.test(await page.$eval('.byggruta .byggdetaljer .felkod', (n) => n.textContent)) && await page.$('.byggruta .block.nu.t-fel .lageikon.t-fel') !== null && /Gör så här:/i.test(await page.innerText('.byggruta .block.gor.t-fel')) && /Fortsätt bygget/.test(await page.innerText('.byggruta .block.gor')), 'fel från connectorn: Nu orange, felet i Detaljer, Gör så här: Fortsätt bygget (variant B)');
  await page.evaluate((x) => window.__skriv('bygg/' + x, { status: 'fel', del: 'grund', kapitel: ['2'], startad: new Date().toISOString(), uppdaterad: new Date().toISOString(), ordning: ['motor', 'hamta'], steg: { motor: { lage: 'klar', text: '' }, hamta: { lage: 'fel', text: '' } }, logg: [], portal: 'https://claude.ai/artifact/portal', fel: 'Påhittat fel.' }), id1); await vanta(300);
  await page.click('.byggruta .byggdetaljer summary'); await vanta(100);
  kolla(await page.$eval('.byggruta .byggsteg li:nth-child(2)', (li) => getComputedStyle(li).position === 'static' && li.closest('details').contains(li)) && await page.$('.byggruta .segment i.stopp') !== null, 'steget som stannade står i listan (inte som felrutan i hörnet) och är orange i mätaren');


  // samlad släppzon med hjul (FORBATTRINGAR 15)
  await page.evaluate(() => { location.hash = '#'; }); await vanta(300);
  await page.click('[data-ny]'); await vanta(400); await page.fill('#namn', 'Samlad zon'); await vanta(900);
  kolla(await page.$('[data-samlad]') !== null && await page.$('.hjul') === null, 'zonen finns i steget Kurs, hjulet visas först under ett drag');
  const sl = async (namn, punkt) => page.evaluate(async ({ namn, punkt, b64 }) => {
    const pdf = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), dt = new DataTransfer();
    namn.forEach((n) => dt.items.add(new File([/\.pdf$/.test(n) ? pdf : 'x'], n, { type: /\.pdf$/.test(n) ? 'application/pdf' : 'application/octet-stream' })));
    const z = document.querySelector('[data-samlad]').getBoundingClientRect(), x0 = z.x + z.width / 2, y0 = z.y + z.height / 2;
    document.querySelector('[data-samlad]').dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x0, clientY: y0 }));
    const h = document.querySelector('.hjul'); if (!h) return { oppet: false };
    const r = h.getBoundingClientRect(), cx = r.x + r.width / 2, cy = r.y + r.height / 2, U = window.Uppstart;
    let x = cx, y = cy;
    if (punkt >= 0) { const a = U.hjulVinklar(7, punkt), m = (a[0] + a[1]) / 2 * Math.PI / 180; x = cx + 110 * Math.cos(m); y = cy - 110 * Math.sin(m); }
    document.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
    const traff = punkt >= 0 ? !!document.querySelector('.hjul .del.traff[data-del="' + punkt + '"]') : document.querySelector('.hjul .nav').classList.contains('traff');
    const text = h.innerText;
    document.elementFromPoint(x, y).dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
    return { oppet: true, traff, text, kvar: !!document.querySelector('.hjul') };
  }, { namn, punkt, b64: liten.toString('base64') });
  const k1 = () => page.evaluate(() => Object.values(window.__lager).find((x) => x && x.namn === 'Samlad zon'));
  let r1 = await sl(['2024-01-05.pdf', '2024-01-05losn.pdf', 'Kursplan.pdf', 'arbetsblad_1.pdf', 'scan0001.pdf', 'tenta.docx'], -1); await vanta(1200);
  kolla(r1.oppet && r1.traff && /Sortera/.test(r1.text) && /6 filer/.test(r1.text) && !r1.kvar, 'hjulet: navet träffas, visar antalet och stängs vid släppet');
  let f1 = (await k1()).filer;
  kolla(f1.tentor.length === 2 && f1.kursplan.length === 1 && f1.lektioner.length === 1 && f1.ovrigt.length === 1 && f1.ovrigt[0].osaker === true && !f1.tentor[0].osaker, 'navet sorterar varje fil, den osäkra i Övrigt märkt (' + JSON.stringify(Object.fromEntries(Object.entries(f1).map(([g, l]) => [g, l.length]))) + ')');
  let sr = await page.innerText('.sortrad');
  kolla(/5 filer: 2 tentor, 1 lektionsblad, 1 kursplan, 1 osäker i Övrigt/.test(sr) && /tenta\.docx/.test(sr) && await page.$('.sortrad [data-ga="info"]') !== null, 'sammanfattningsraden, filen som inte tas emot och Granska');
  await page.reload(); await vanta(600);
  kolla(/1 osäker i Övrigt/.test(await page.innerText('.sortrad')), 'raden ligger kvar efter omladdning medan en fil är osäker');
  await page.click('.sortrad [data-ga="info"]'); await vanta(500);
  kolla(/Osäker/i.test(await page.innerText('.fil')) || (await page.$$('.fil .osaker')).length === 1, 'den osäkra filen är märkt i steget');
  await page.click('[data-behall]'); await vanta(900);
  kolla(!(await k1()).filer.ovrigt[0].osaker && (await page.$$('.fil .osaker')).length === 0, 'Behåll här tar bort märket');
  await page.reload(); await vanta(600);
  kolla(await page.$('.sortrad') === null, 'raden försvinner när de osäkra är granskade');
  r1 = await sl(['noter.pdf', 'mer.pdf'], 1); await vanta(900);
  f1 = (await k1()).filer;
  kolla(r1.traff && f1.bok && f1.bok.length === 2 && /2 filer till Kursbok/.test(await page.innerText('.sortrad')), 'släpp på en del lägger alla filer där');
  await page.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File(['x'], 'a.pdf')); document.querySelector('[data-samlad]').dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: 600, clientY: 500 })); document.dispatchEvent(new DragEvent('dragleave', { bubbles: true, dataTransfer: dt, relatedTarget: null })); });
  await vanta(200);
  kolla(await page.$('.hjul') === null, 'hjulet stängs när draget lämnar fönstret');
  await page.click('[data-samlad-dolj]'); await vanta(900); await page.reload(); await vanta(600);
  kolla(await page.$('[data-samlad]') === null && await page.$('[data-samlad-visa]') !== null && (await k1()).samladDold === true, 'Dölj sparas per kurs');
  await page.click('[data-samlad-visa]'); await vanta(300);
  kolla(await page.$('[data-samlad]') !== null, 'zonen kan visas igen');

  // telefon
  await page.setViewportSize({ width: 390, height: 844 });
  for (const h of ['', '/tentor', '/bok', '/videor', '/val', '/klart']) {
    await page.evaluate((x) => { const id = Object.keys(window.__lager)[0].split('/')[1]; location.hash = x ? '#k-' + id + x : '#'; }, h); await vanta(400);
    const b = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    kolla(b <= 1, 'ingen sidledes scroll på telefon ' + (h || 'listan') + ' (' + b + ' px)');
  }
  kolla(await page.evaluate(async () => { location.hash = location.hash.replace(/\/[a-z]+$/, '/videor'); await new Promise((r) => setTimeout(r, 500)); return !!document.querySelector('#del-videor.oppen'); }), 'en länk till en del fäller ut den på telefon');

  // utan claude
  const p2 = await browser.newPage(); p2.on('pageerror', (e) => sidfel.push('utan claude: ' + e)); await p2.route(/fonts/, (r) => r.abort());
  await p2.goto(bas + 'ren'); await p2.waitForTimeout(500);
  kolla(/öppen i Claude/.test(await p2.innerText('#main')), 'utan Claude: förklaring i stället för lista');

  kolla(!sidfel.length, 'inga sidfel: ' + sidfel.join(' | '));
  console.log(ok + ' ok, ' + fel + ' fel');
  await browser.close(); server.close();
  process.exit(fel ? 1 : 0);
})();
