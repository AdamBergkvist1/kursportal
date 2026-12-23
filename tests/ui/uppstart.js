// Klicktest av Mina kurser och uppstarten, med låtsad db (i minnet) och fillager.
// Körs: node tests/ui/uppstart.js [utmapp]   (bygg först med bygg/bygg_uppstart.py)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { latsas, startaServer, latsasDesktop } = require('./hjalp');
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
  await page.route(/cdnjs\.cloudflare\.com\/ajax\/libs\/pdf-lib\/1\.17\.1\/pdf-lib\.min\.js/, (r) => r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(PDFLIB, 'utf8') }));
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
  // Glidande utfällning (designidé 2, BESLUT 2026-12-10): höjden glider (280/420 ms), det nya tonar in (220 ms).
  const glider = (p) => p.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.target).map((a) => { const k = a.effect.getKeyframes(), t = a.effect.target; return (k.some((x) => x.height) ? 'höjd ' : k.some((x) => x.opacity !== undefined) ? 'tona ' : 'annat ') + (t.id || t.className) + ':' + a.effect.getTiming().duration; }));
  await vanta(800); // sparningen av namnet (0,7 s) ritar om sidan; den ska vara klar före glidproven
  await page.click('[data-kdel="videor"]'); await vanta(30);
  let gl = await glider(page);
  kolla(gl.includes('höjd del-videor:280') || gl.includes('höjd del-videor:420'), 'delen glider ut (' + gl + ')');
  kolla(gl.includes('tona delinre-videor:220'), 'delens innehåll tonar in (' + gl + ')');
  kolla(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-kdel') === 'videor'), 'fokus kvar på delens rad');
  await vanta(450);
  kolla((await glider(page)).length === 0 && await page.$eval('#del-videor', (s) => s.style.overflow === '' && !s.style.height), 'glidningen klar efter 450 ms, inga stilar kvar');
  kolla(await page.$('#del-videor.oppen') !== null && (await page.getAttribute('[data-kdel="videor"]', 'aria-expanded')) === 'true', 'en del fälls ut på plats');
  await page.click('[data-kdel="videor"]'); await vanta(30);
  gl = await glider(page);
  kolla(gl.some((x) => /^höjd del-videor:(280|420)$/.test(x)) && await page.$eval('#del-videor .delinre', (d) => d.getBoundingClientRect().height > 0), 'delen glider ihop, innehållet syns tills höjden glidit klart (' + gl + ')');
  await vanta(450);
  kolla(await page.$('#del-videor.oppen') === null && (await page.getAttribute('[data-kdel="videor"]', 'aria-expanded')) === 'false', 'och fälls ihop');
  await page.focus('[data-kdel="videor"]'); await page.keyboard.press('Enter'); await vanta(450);
  kolla(await page.$('#del-videor.oppen') !== null, 'tangentbordet: Enter fäller ut delen');
  await page.keyboard.press('Enter'); await vanta(450);
  kolla(await page.$('#del-videor.oppen') === null, 'tangentbordet: Enter fäller ihop delen');
  {
    const pl = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    pl.on('pageerror', (e) => sidfel.push('lugn: ' + e)); await pl.route(/fonts/, (r) => r.abort());
    await pl.goto(bas); await pl.waitForTimeout(400); await pl.click('[data-ny]'); await pl.waitForTimeout(400);
    await pl.click('[data-kdel="videor"]'); await pl.waitForTimeout(30);
    kolla((await glider(pl)).length === 0 && await pl.$('#del-videor.oppen') !== null, 'reducerad rörelse: delen fälls ut utan animation');
    await pl.click('[data-kdel="videor"]'); await pl.waitForTimeout(30);
    kolla(await pl.$('#del-videor.oppen') === null, 'reducerad rörelse: delen fälls ihop direkt');
    await pl.close();
  }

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
  await page.click('.byggruta .byggdetaljer summary'); await vanta(30);
  gl = await glider(page);
  kolla(gl.some((x) => /^höjd byggdetaljer:(280|420)$/.test(x)), 'byggets Detaljer glider ut (' + gl + ')');
  await vanta(450);
  await page.evaluate((x) => window.__skriv('bygg/' + x, Object.assign({}, window.__lager['bygg/' + x], { uppdaterad: new Date().toISOString(), steg: { motor: { lage: 'klar', text: '43 filer' }, hamta: { lage: 'klar', text: '37 filer' }, forbered: { lage: 'kor', text: '' } } })), id1); await vanta(300);
  kolla(await page.$eval('.byggruta .byggdetaljer', (d) => d.open) && /Läser kursboken/.test(await page.innerText('.byggruta .block.nu')), 'utfällningen står öppen när rutan ritas om live');
  await page.click('.byggruta .byggdetaljer summary'); await vanta(30);
  gl = await glider(page);
  kolla(gl.some((x) => /^höjd byggdetaljer:(280|420)$/.test(x)) && await page.$eval('.byggruta .byggdetaljer', (d) => d.open), 'byggets Detaljer glider ihop, öppen tills höjden glidit klart (' + gl + ')');
  await vanta(450);
  kolla(!(await page.$eval('.byggruta .byggdetaljer', (d) => d.open)), 'byggets Detaljer ihopfällda');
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
  // Bygg om ett kapitel (kort 6.6/07, BESLUT 2026-12-22): en knapp fäller ut valet, inget startas förrän Bygg om kapitel N
  kolla(await page.$('.byggruta button.kapmarke') === null && (await page.$$('.byggruta .kapmarke')).length === 2 && !/Tryck på ett kapitel/.test(bt), 'märkena visar bara läget');
  kolla(/^Bygg om ett kapitel$/.test((await page.innerText('.byggruta .block.gor [data-omoppna]')).trim()), 'allt byggt: knappen Bygg om ett kapitel under Öppna kursen');
  const aOm = await page.evaluate(() => window.__anrop.length), aktiv = (n) => page.evaluate((x) => document.activeElement.getAttribute(x), n), gor = '.byggruta .block.gor ';
  await page.click('[data-omoppna]'); await vanta(300);
  kolla(/Vilket kapitel\?/.test(await page.innerText(gor)) && (await page.$$(gor + '[data-omkap]')).length === 2 && await page.$eval(gor + '[data-bygg]', (b) => b.disabled && b.textContent) === 'Bygg om' && await aktiv('data-omkap') === '1', 'utfällt: kapitlen att välja mellan, Bygg om grå, fokus på första kapitlet');
  await page.evaluate(({ x }) => window.__skriv('bygg/' + x, Object.assign({}, window.__lager['bygg/' + x])), { x: id1 }); await vanta(300);
  kolla(await page.$eval(gor + '[data-bygg]', (b) => b.disabled) && await aktiv('data-omkap') === '1', 'en omritning behåller utfällningen, fokus och grå Bygg om');
  await page.click('[data-omkap="1"]'); await vanta(300);
  kolla(await page.$eval('[data-omkap="1"]', (b) => b.getAttribute('aria-pressed')) === 'true' && await page.$eval(gor + '[data-bygg]', (b) => !b.disabled && b.getAttribute('data-kapitel') + b.textContent) === '1Bygg om kapitel 1' && /ca \d+ minuter\s*Claude-användning\s*framstegen ligger kvar/.test(await page.innerText(gor)) && (await page.evaluate(() => window.__anrop.length)) === aOm, 'valt kapitel: Bygg om kapitel 1 med tid och Claude-användning, inget startat');
  await page.click('[data-omavbryt]'); await vanta(300);
  kolla((await page.evaluate(() => window.__anrop.length)) === aOm && /Öppna kursen/.test(await page.innerText(gor)) && await page.$('.byggruta [data-bygg]') === null && await page.evaluate(() => document.activeElement.hasAttribute('data-omoppna')), 'Avbryt: ihopfällt, inget startat, fokus tillbaka på knappen');
  // tangentbordet: Enter fäller ut, Tab till kapitel 2, Escape fäller ihop
  await page.keyboard.press('Enter'); await vanta(300); await page.keyboard.press('Tab'); await vanta(50);
  kolla(await aktiv('data-omkap') === '2' && await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle) === 'solid', 'Tab når kapitel 2 med synlig fokusmarkering');
  await page.keyboard.press('Escape'); await vanta(300);
  kolla(await page.$('[data-omkap]') === null && await page.evaluate(() => document.activeElement.hasAttribute('data-omoppna')), 'Escape fäller ihop och fokus går tillbaka till knappen');
  await page.keyboard.press('Enter'); await vanta(300); await page.click('[data-omkap="2"]'); await vanta(300);
  await page.click(gor + '[data-bygg]'); await vanta(400);
  const aom = await page.evaluate(() => window.__anrop[window.__anrop.length - 1]), pom = aom && JSON.parse(aom.input.text), som = await page.evaluate((x) => window.__lager['bygg/' + x], id1);
  kolla((await page.evaluate(() => window.__anrop.length)) === aOm + 1 && aom.tool === 'fire_trigger' && JSON.stringify(pom.kapitel) === '["2"]' && pom.modell_skriv === 'sonnet' && pom.del === 'grund' && pom.kurs === id1 && pom.om === true && som.om === true, 'Bygg om (kapitel 2) startar bygget med om: true');
  kolla(som.status === 'startar' && JSON.stringify(som.kapitel) === '["2"]' && Object.keys(som.steg).length === 0, 'startstatusen som för Bygg kapitel N');
  kolla(await page.$('.byggruta button.kapmarke') === null && await page.$('.byggruta [data-bygg]') === null && /Kapitel 2 startar/.test(await page.innerText('.byggruta .block.nu')) && await page.$('[data-omoppna]') === null, 'under bygget: ingen startknapp och ingen Bygg om-knapp');
  await page.evaluate((x) => window.__skriv('bygg/' + x, Object.assign({}, window.__lager['bygg/' + x], { status: 'kör', uppdaterad: new Date().toISOString() })), id1); await vanta(300);
  kolla(await page.$('.byggruta button.kapmarke') === null && (await page.$$('.byggruta .kapmarke')).length === 2, 'kör: märkena syns men är inga knappar');
  const klarVideo = (delar) => page.evaluate(({ x, delar }) => window.__skriv('bygg/' + x, { status: 'klar', del: 'grund', startad: new Date().toISOString(), uppdaterad: new Date().toISOString(), ordning: ['motor'], steg: { motor: { lage: 'klar', text: '' } }, logg: [], portal: 'https://claude.ai/artifact/portal', sammanfattning: 'Grunden är byggd.', delar, videoforslag: { kapitel: '3', antal: 7 } }), { x: id1, delar });
  await klarVideo({ kapitel: [1, 2], tentor: [13, 13], blad: [0, 0], kapitel_lista: [{ nr: '1', klar: true }, { nr: '2', klar: false }] }); await vanta(300);
  kolla(/Videoförslag till kapitel 3/.test(await page.innerText('.byggruta .videorad')) && await page.$('.byggruta .videorad a[href$="#kap-3"]') !== null, 'klar med videoforslag: raden "Videoförslag till kapitel 3" med länk till #kap-3');
  await page.click('[data-bygg="grund"]'); await vanta(400);
  const spv = await page.evaluate((x) => window.__lager['bygg/' + x], id1);
  kolla(spv.videoforslag === null && await page.$('.byggruta .videorad') === null, 'byggklicket sparar videoforslag: null och raden är borta');
  await klarMed(undefined); await vanta(300);
  await page.evaluate(() => { location.hash = '#'; }); await vanta(400);
  kolla(await page.$('.kurskort a[href="https://claude.ai/artifact/portal"]') !== null && /Byggd/i.test(await text()), 'kurskortet länkar till portalen');
  // Mjuk skugga (designidé 3, BESLUT 2026-12-10): mjukare skugga och tunnare kant, inga pillerknappar.
  kolla(await page.$eval('.kurskort:not(.fraga)', (k) => { const c = getComputedStyle(k), b = getComputedStyle(k.querySelector('.knapp')); return /rgba\(20, 20, 19, 0\.06\) 0px 10px 30px/.test(c.boxShadow) && c.borderTopColor === 'rgba(0, 0, 0, 0.07)' && b.borderTopLeftRadius === '10px'; }), 'kurskortet: mjuk skugga, tunn kant, knapparna med samma hörn som förut');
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

  // Ta bort kurs (kort 6.6/04, BESLUT 2026-12-09 frågorna 7–10): egen flik med påhittade kurser i lagret
  {
    const MB = 1048576, t0 = Date.now(), iso = (ms) => new Date(t0 - ms).toISOString();
    const lagerData = {
      'kurser/diskret': { namn: 'Diskret matematik', kod: 'MA205', uppdaterad: '2026-12-09T12:00:00Z', filer: {} },
      'kurser/analys': { namn: 'Analys i en variabel', kod: 'MA101', tentadatum: '2027-01-14', uppdaterad: '2026-12-09T11:00:00Z',
        filer: { tentor: [{ id: 'f1', namn: 'tenta.pdf', storlek: 20 * MB }], bok: [{ id: 'f2', namn: 'bok.pdf', storlek: 11 * MB, delAv: 'b1' }, { id: 'f3', namn: 'bok.pdf', storlek: 10 * MB, delAv: 'b1' }] } },
      'kurser/tom': { namn: '', uppdaterad: '2026-12-09T10:00:00Z', filer: {}, lankar: {}, hoppat: {}, besokt: {}, installningar: { figur: 'platta', ledtrad: true, plan: true } },
      'kurser/gammal': { namn: 'Gammal', uppdaterad: '2026-12-01T10:00:00Z', borttagen: iso(6 * 60000), filer: { ovrigt: [{ id: 'g1', namn: 'x.pdf', storlek: MB }] } },
      'kurser/farsk': { namn: 'Färsk', uppdaterad: '2026-12-02T10:00:00Z', borttagen: iso(60000), filer: {} },
      'bygg/analys': { status: 'klar', uppdaterad: '2026-12-09T11:00:00Z', portal: 'https://claude.ai/artifact/portal-a' },
      'bygg/analys/resultat/r1': { data: 1 }, 'bygg/analys/resultat/r2': { data: 2 }, 'byggko/analys': { poster: [] },
      'bygg/diskret': { status: 'kör', del: 'grund', startad: iso(60000), uppdaterad: iso(30000), steg: {} },
    };
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript((d) => { if (!sessionStorage.getItem('__lager')) sessionStorage.setItem('__lager', JSON.stringify(d)); }, lagerData);
    const p = await ctx.newPage();
    p.on('pageerror', (e) => sidfel.push('ta bort: ' + e)); await p.route(/fonts/, (r) => r.abort());
    p.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|ERR_|Failed to load/.test(m.text())) sidfel.push('ta bort: ' + m.text()); });
    const v = (ms) => p.waitForTimeout(ms);
    const L = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__lager)));
    const rader = () => p.evaluate(() => window.__raderingar.slice());
    const plats = () => p.$$eval('.kurser > *', (n) => n.map((x) => x.classList.contains('platshallare') ? 'rad:' + x.innerText.replace(/\s+/g, ' ').trim() : x.classList.contains('fraga') ? 'fraga' : x.querySelector('h2').textContent));
    const fokus = () => p.evaluate(() => { const a = document.activeElement; return a ? (a.getAttribute('data-mer') ? 'mer:' + a.getAttribute('data-mer') : a.getAttribute('data-tabort') ? 'tabort:' + a.getAttribute('data-tabort') : a.getAttribute('data-angra') ? 'angra:' + a.getAttribute('data-angra') : a.hasAttribute('data-avbryt') ? 'avbryt' : a.textContent.trim()) : ''; });
    await p.goto(bas); await v(600);
    let l = await L(), r = await rader();
    kolla(!l['kurser/gammal'] && r.includes('fil:g1') && r.indexOf('fil:g1') < r.indexOf('doc:kurser/gammal'), 'vid laddning: ett märke äldre än fem minuter raderas, filen före kursdokumentet');
    kolla(l['kurser/farsk'] && l['kurser/farsk'].borttagen && !r.some((x) => /farsk/.test(x)), 'vid laddning: ett färskt märke (annan flik) raderas inte');
    kolla(JSON.stringify(await plats()) === JSON.stringify(['Diskret matematik', 'Analys i en variabel', 'Ny kurs']), 'märkta kurser syns inte som kort (' + (await plats()).join(', ') + ')');
    const mer = '[data-mer="analys"]';
    kolla((await p.getAttribute(mer, 'aria-label')) === 'Fler val för Analys i en variabel' && (await p.getAttribute(mer, 'aria-haspopup')) === 'menu' && (await p.getAttribute(mer, 'aria-expanded')) === 'false', '⋯ med aria-label, aria-haspopup och aria-expanded');
    await p.click(mer); await v(100);
    kolla((await p.getAttribute(mer, 'aria-expanded')) === 'true' && (await p.innerText('.meny')).trim() === 'Ta bort kursen …' && (await fokus()) === 'tabort:analys', 'menyn öppnas med Ta bort kursen …, fokus i menyn');
    await p.keyboard.press('Escape'); await v(100);
    kolla(await p.$('.meny') === null && (await fokus()) === 'mer:analys' && (await p.getAttribute(mer, 'aria-expanded')) === 'false', 'Esc stänger menyn, fokus tillbaka på ⋯');
    await p.click(mer); await v(100); await p.click('h1'); await v(100);
    kolla(await p.$('.meny') === null, 'klick utanför stänger menyn');
    await p.click('[data-mer="diskret"]'); await v(100);
    kolla((await p.getAttribute('.meny button', 'aria-disabled')) === 'true' && /Ta bort kursen\s*Går när bygget är klart/.test(await p.innerText('.meny')) && await p.$('.meny [data-tabort]') === null, 'under bygge: valet grått (aria-disabled) med Går när bygget är klart');
    kolla(await p.evaluate(() => document.activeElement === document.querySelector('.meny button')), 'under bygge: det gråa valet får fokus och läses upp');
    await p.click('.meny button', { force: true }); await v(100);
    kolla(await p.$('.meny') !== null && await p.$('.kurskort.fraga') === null, 'under bygge: klick på det gråa valet gör ingenting');
    await p.keyboard.press('Escape'); await v(100);
    await p.click(mer); await v(100); await p.click('.meny [data-tabort]'); await v(150);
    kolla(JSON.stringify(await plats()) === JSON.stringify(['Diskret matematik', 'fraga', 'Ny kurs']) && (await p.innerText('.kurskort.fraga h2')) === 'Ta bort Analys i en variabel?', 'frågan ersätter kortet på samma plats');
    kolla((await p.innerText('.kurskort.fraga .fragtext')) === 'Svaren, 2 filer · 41,0 MB och byggets mellanresultat tas bort. Portalen finns kvar i Claude.' && (await p.innerText('.fragtext .chip')) === '2 filer · 41,0 MB', 'en rad: svaren, filerna som chip, mellanresultaten och portalen (' + await p.innerText('.kurskort.fraga .fragtext') + ')');
    kolla(await p.$('.kurskort.fraga input') === null && (await p.$$eval('.kurskort.fraga button', (n) => n.map((x) => x.className + ':' + x.textContent))).join('|') === 'knapp sek liten:Avbryt|knapp farlig liten:Ta bort' && (await fokus()) === 'avbryt', 'inget att skriva in; Avbryt och den röda Ta bort, fokus på Avbryt');
    await p.click('[data-avbryt]'); await v(100);
    kolla(JSON.stringify(await plats()) === JSON.stringify(['Diskret matematik', 'Analys i en variabel', 'Ny kurs']) && (await fokus()) === 'mer:analys', 'Avbryt: kortet tillbaka, fokus på ⋯');
    await p.click('[data-mer="tom"]'); await v(100); await p.click('.meny [data-tabort]'); await v(100);
    kolla((await p.innerText('.kurskort.fraga h2')) === 'Ta bort Ny kurs?' && await p.$('.kurskort.fraga .fragtext') === null, 'tom kurs: bara rubriken');
    await p.keyboard.press('Escape'); await v(100);
    kolla(await p.$('.kurskort.fraga') === null && (await fokus()) === 'mer:tom', 'Esc stänger frågan, fokus på ⋯');
    if (process.env.SKARMBILD) { await p.click(mer); await v(100); await p.click('.meny [data-tabort]'); await v(100); await p.screenshot({ path: process.env.SKARMBILD + '-tabort-fraga.png' }); await p.keyboard.press('Escape'); }
    const upp0 = (await L())['kurser/analys'].uppdaterad, n0 = (await rader()).length;
    await p.click(mer); await v(100); await p.click('.meny [data-tabort]'); await v(100); await p.click('[data-bekrafta="analys"]'); await v(300);
    l = await L();
    kolla(JSON.stringify(await plats()) === JSON.stringify(['Diskret matematik', 'rad:Analys i en variabel är borttagen · Ångra', 'Ny kurs']) && await p.$('.platshallare[role="status"]') !== null && (await fokus()) === 'angra:analys', 'Ta bort: raden med Ångra där kursen låg, fokus på Ångra (' + (await plats()).join(', ') + ' / ' + await fokus() + ')');
    kolla(l['kurser/analys'] && l['kurser/analys'].borttagen && l['kurser/analys'].uppdaterad === upp0 && (await rader()).length === n0, 'märket sparas utan att uppdaterad ändras; inget raderat än');
    await p.click('[data-angra="analys"]'); await v(300);
    l = await L();
    kolla(JSON.stringify(await plats()) === JSON.stringify(['Diskret matematik', 'Analys i en variabel', 'Ny kurs']) && !('borttagen' in l['kurser/analys']) && l['kurser/analys'].uppdaterad === upp0 && (await fokus()) === 'mer:analys', 'Ångra: kortet tillbaka på samma plats, märket borta, uppdaterad oförändrad');
    await p.click(mer); await v(100); await p.click('.meny [data-tabort]'); await v(100); await p.click('[data-bekrafta="analys"]'); await v(300);
    await p.click('.kurskort a[href^="#k-diskret"]'); await v(500);
    l = await L(); r = (await rader()).filter((x) => /analys|fil:f/.test(x));
    kolla(JSON.stringify(r) === JSON.stringify(['doc:bygg/analys/resultat/r1', 'doc:bygg/analys/resultat/r2', 'doc:bygg/analys', 'doc:byggko/analys', 'fil:f1', 'fil:f2', 'fil:f3', 'doc:kurser/analys']), 'en annan kurs öppnas: allt raderas i ordning, kursdokumentet sist (' + r.join(', ') + ')');
    kolla(!Object.keys(l).some((x) => /analys/.test(x)), 'inget kvar av kursen i databasen');
    // kursens sida: länken i sidhuvudet, grå under bygge och live när bygget blir klart
    kolla((await p.getAttribute('.sidhuvud .lank', 'aria-disabled')) === 'true' && (await p.innerText('.sidhuvud .lank')) === 'Ta bort kursen · går när bygget är klart' && await p.$('.sidhuvud h1') !== null, 'kursens sida under bygge: länken grå med skälet');
    await p.evaluate(() => window.__skriv('bygg/diskret', { status: 'klar', del: 'grund', uppdaterad: new Date().toISOString(), steg: {}, portal: 'https://claude.ai/artifact/portal-d' })); await v(300);
    kolla((await p.getAttribute('.sidhuvud .lank', 'aria-disabled')) === null && (await p.innerText('.sidhuvud .lank')) === 'Ta bort kursen', 'länken går när bygget blir klart, utan omladdning');
    await p.evaluate(() => { location.hash = '#k-tom'; }); await v(400);
    await p.click('.sidhuvud [data-tabort]'); await v(150);
    kolla(await p.$('.sidhuvud + .bekrafta') !== null && (await p.innerText('.bekrafta h3')) === 'Ta bort Ny kurs?' && await p.$('.bekrafta .fragtext') === null && (await fokus()) === 'avbryt', 'kursens sida: frågan under sidhuvudet, tom kurs bara rubriken');
    await p.keyboard.press('Escape'); await v(100);
    kolla(await p.$('.bekrafta') === null && (await fokus()) === 'tabort:tom', 'Esc: frågan stängs, fokus på länken');
    await p.click('.sidhuvud [data-tabort]'); await v(100); await p.click('[data-bekrafta="tom"]'); await v(500);
    kolla(/^#?$/.test(await p.evaluate(() => location.hash)) && (await plats()).includes('rad:Ny kurs är borttagen · Ångra') && (await fokus()) === 'angra:tom', 'Ta bort på kursens sida: till listan med raden, fokus på Ångra');
    await p.evaluate(() => { location.hash = '#k-tom'; }); await v(300);
    kolla(/Kursen finns inte\./.test(await p.innerText('#main')) && await p.$('#main a[href="#"]') !== null, '#k-<id> för en borttagen kurs: Kursen finns inte. med Till Mina kurser');
    await p.evaluate(() => { location.hash = '#k-farsk'; }); await v(300);
    kolla(/Kursen finns inte\./.test(await p.innerText('#main')) && /Till Mina kurser/.test(await p.innerText('#main')), '#k-<id> för en kurs märkt i en annan flik: Kursen finns inte.');
    kolla(!(await L())['kurser/tom'], 'att öppna en kurs raderar den borttagna');
    // Ångra när kursen redan är borta (raderad i en annan flik utan att listan hunnit få veta)
    await p.evaluate(() => { location.hash = '#'; }); await v(300);
    await p.click('[data-mer="diskret"]'); await v(100); await p.click('.meny [data-tabort]'); await v(100);
    kolla((await p.innerText('.fragtext')) === 'Byggets mellanresultat tas bort. Portalen finns kvar i Claude.', 'byggd kurs utan svar: mellanresultaten och portalen (' + await p.innerText('.fragtext') + ')');
    await p.click('[data-bekrafta="diskret"]'); await v(300);
    await p.evaluate(() => { delete window.__lager['kurser/diskret']; });
    await p.click('[data-angra="diskret"]'); await v(300);
    kolla(/Kursen är redan borttagen\./.test(await p.innerText('.fel')) && await p.$('.platshallare') === null, 'Ångra när kursen redan är borta: felet och raden försvinner');
    // telefon: menyn och frågan går inte utanför
    await p.evaluate(() => { location.hash = '#'; }); await p.setViewportSize({ width: 390, height: 844 }); await v(300);
    await p.click('[data-ny]'); await v(400); await p.fill('#namn', 'Telefon');
    await p.waitForFunction(() => Object.values(window.__lager).some((x) => x && x.namn === 'Telefon'));
    kolla((await p.getAttribute('.sidhuvud .lank', 'aria-disabled')) === null && await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 1, 'telefon: sidhuvudet med länken ryms');
    await p.evaluate(() => { location.hash = '#'; }); await v(300);
    const telId = await p.evaluate(() => Object.keys(window.__lager).find((x) => /^kurser\//.test(x) && window.__lager[x].namn === 'Telefon').split('/')[1]);
    await p.click('[data-mer="' + telId + '"]'); await v(100);
    const mr = await (await p.$('.meny')).boundingBox();
    kolla(mr.x >= 0 && mr.x + mr.width <= 390 && await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 1, 'telefon: menyn ryms');
    await p.click('.meny [data-tabort]'); await v(100);
    kolla(await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 1, 'telefon: frågan ryms');
    // en annan flik tar bort kursen medan den här har den öppen: den här fliken skriver inte tillbaka den (Adam 2026-12-10)
    await p.click('[data-avbryt]'); await p.evaluate((id) => { location.hash = '#k-' + id + '/kurs'; }, telId); await v(300);
    await p.evaluate((id) => { window.__lager['kurser/' + id].borttagen = new Date().toISOString(); }, telId);
    await p.fill('#namn', 'Telefon 2'); await v(1100);
    l = await L();
    kolla(l['kurser/' + telId].namn === 'Telefon' && l['kurser/' + telId].borttagen, 'en kurs som tagits bort i en annan flik skrivs inte över (märket ligger kvar)');
    kolla(/borttagen/.test(await p.innerText('body')), 'och sidan säger att kursen är borttagen');
    await p.evaluate((id) => window.__skriv('kurser/' + id + 'x', { namn: 'Borta', uppdaterad: '2026-12-01T00:00:00Z', filer: {} }), telId); await v(300);
    await p.evaluate((id) => { location.hash = '#k-' + id + 'x/kurs'; }, telId); await v(300);
    await p.evaluate((id) => { delete window.__lager['kurser/' + id + 'x']; }, telId);
    await p.fill('#namn', 'Borta 2'); await v(1100);
    kolla(!(await L())['kurser/' + telId + 'x'], 'en kurs som raderats i en annan flik skapas inte på nytt av en sparning');
    await ctx.close();
  }

  // ta bort kurs: felvägar och säkerhetsvakter (granskningen av kort 6.6/04), i en egen flik med en låtsas-db som kan fela
  {
    const nuIso = () => new Date().toISOString();
    const kurs = (namn, upp) => ({ namn, kod: 'X1', uppdaterad: '2026-12-09T' + upp + ':00:00Z', filer: {} });
    const lagerData = {
      'kurser/a': kurs('Alfa', '12'), 'kurser/b': kurs('Beta', '11'), 'kurser/c': kurs('Gamma', '10'), 'kurser/d': kurs('Delta', '09'),
      'kurser/e': kurs('Epsilon', '08'), 'kurser/f': kurs('Zeta', '07'),
      'bygg/e': { status: 'klar', uppdaterad: '2026-12-09T08:00:00Z' }, 'bygg/e/resultat/r1': { data: 1 }, 'bygg/f': { status: 'klar', uppdaterad: '2026-12-09T07:00:00Z' },
    };
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript((d) => { if (!sessionStorage.getItem('__lager')) sessionStorage.setItem('__lager', JSON.stringify(d)); }, lagerData);
    const p = await ctx.newPage();
    p.on('pageerror', (e) => sidfel.push('ta bort, fel: ' + e)); await p.route(/fonts/, (r) => r.abort());
    p.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|ERR_|Failed to load/.test(m.text())) sidfel.push('ta bort, fel: ' + m.text()); });
    const vanta = (ms) => p.waitForTimeout(ms);
    const L = () => p.evaluate(() => JSON.parse(JSON.stringify(window.__lager)));
    const K = async (id) => (await L())['kurser/' + id] || {};
    const rader = (id) => p.evaluate((id) => window.__raderingar.filter((x) => x.indexOf('/' + id) >= 0), id);
    const kort = () => p.$$eval('.kurser > *', (n) => n.map((x) => x.classList.contains('platshallare') ? 'rad:' + x.querySelector('b').textContent : x.querySelector('h2').textContent));
    // väntar högst 3 s och kastar inte: uteblir det väntade faller kontrollen efter i stället för hela provet
    const tills = (f, arg) => p.waitForFunction(f, arg, { timeout: 3000 }).then(() => true, () => false);
    const merk = (id) => tills((id) => window.__lager['kurser/' + id] && window.__lager['kurser/' + id].borttagen, id);
    const fraga = async (id) => { if (!await p.$('[data-mer="' + id + '"]')) return; await p.click('[data-mer="' + id + '"]'); await p.click('.meny [data-tabort]'); };
    const tabort = async (id) => { await fraga(id); const k = '[data-bekrafta="' + id + '"]'; if (await p.$(k)) { await p.click(k, { timeout: 3000 }).catch(() => {}); await merk(id); } };
    const fel = (re) => tills((k) => [...document.querySelectorAll('.fel')].some((e) => new RegExp(k).test(e.textContent)), re.source);
    await p.goto(bas); await p.waitForSelector('.kurser');
    // låtsas-db:n kan fela: set för en väg (__setFel), delete saknas (__utanDelete), collection().get() saknas (__utanGet)
    await p.evaluate(() => {
      const d = window.__db, doc0 = d.doc, col0 = d.collection;
      d.doc = (x) => { const r = doc0(x); if (window.__setFel === x) r.set = () => Promise.reject(new Error('set')); if (window.__utanDelete) delete r.delete; return r; };
      d.collection = (c) => { const r = col0(c); if (window.__utanGet && /\/resultat$/.test(c)) delete r.get; return r; };
    });
    // Ångra misslyckas: raden med Ångra står kvar och märket finns kvar; ingen kurs som ser återställd ut
    await tabort('a');
    await p.evaluate(() => { window.__setFel = 'kurser/a'; });
    await p.click('[data-angra="a"]', { timeout: 3000 }).catch(() => {}); const angrafel = await fel(/Det gick inte att ångra/);
    kolla(angrafel && (await kort())[0] === 'rad:Alfa' && await p.$('[data-angra="a"]') !== null && (await K('a')).borttagen, 'misslyckad Ångra: raden med Ångra står kvar och märket finns kvar (' + (await kort()).join(', ') + ')');
    await p.evaluate(() => { window.__setFel = null; });
    await p.click('[data-angra="a"]', { timeout: 3000 }).catch(() => {}); await tills(() => !(window.__lager['kurser/a'] || {}).borttagen);
    await tills(() => document.querySelector('.kurskort [data-mer="a"]'));
    kolla((await kort())[0] === 'Alfa', 'Ångra igen efter felet: kortet tillbaka');
    // märkningen misslyckas: kortet tillbaka, inget märke
    await p.evaluate(() => { window.__setFel = 'kurser/a'; });
    await fraga('a'); await p.click('[data-bekrafta="a"]', { timeout: 3000 }).catch(() => {}); const sagt = await fel(/Kursen kunde inte tas bort/);
    await tills(() => document.querySelector('.kurskort [data-mer="a"]'));
    kolla(sagt && (await kort())[0] === 'Alfa' && !(await K('a')).borttagen, 'misslyckad märkning: kortet tillbaka och inget märke i databasen');
    await p.evaluate(() => { window.__setFel = null; });
    // ett bygge startar mellan frågan och Ta bort: felet och inget märke
    await fraga('b');
    await p.evaluate((t) => window.__skriv('bygg/b', { status: 'startar', startad: t, uppdaterad: t }), nuIso()); await vanta(50);
    await p.click('[data-bekrafta="b"]', { timeout: 3000 }).catch(() => {}); const byggfel = await fel(/går att ta bort när bygget är klart/);
    kolla(byggfel && !(await K('b')).borttagen && (await kort()).includes('Beta'), 'bygget startar mellan frågan och klicket: felet, inget märke');
    await p.evaluate(() => window.__skriv('bygg/b', { status: 'klar', uppdaterad: '2026-12-09T11:00:00Z' })); await vanta(50);
    // en äldre skrivning utan märket (eller Ångra i en annan flik): raden står kvar, och raderingen avbryts
    await tabort('c');
    await p.evaluate(() => { const x = JSON.parse(JSON.stringify(window.__lager['kurser/c'])); delete x.borttagen; return window.__skriv('kurser/c', x); }); await vanta(50);
    kolla((await kort()).includes('rad:Gamma'), 'en skrivning utan märket ritar inte tillbaka kortet: raden med Ångra står kvar');
    await p.evaluate(() => { location.hash = '#k-a'; }); await vanta(200);
    kolla((await L())['kurser/c'] && !(await rader('c')).length, 'märket borta i databasen: kursen raderas inte');
    // ett bygge startar efter märkningen: ingenting raderas och märket ligger kvar
    await p.evaluate(() => { location.hash = '#'; }); await p.waitForSelector('.kurser');
    await tabort('d');
    await p.evaluate((t) => window.__skriv('bygg/d', { status: 'kör', startad: t, uppdaterad: t, steg: {} }), nuIso()); await vanta(50);
    await p.evaluate(() => { location.hash = '#k-a'; }); await vanta(200);
    kolla((await K('d')).borttagen && (await L())['bygg/d'] && !(await rader('d')).length, 'pågående bygge: ingenting raderas, märket ligger kvar');
    // Ny kurs raderar den borttagna
    await p.evaluate(() => { location.hash = '#'; }); await p.waitForSelector('.kurser');
    await tabort('b');
    await p.click('.topp [data-ny]'); await tills(() => !window.__lager['kurser/b']);
    kolla(!(await L())['bygg/b'] && (await rader('b')).slice(-1)[0] === 'doc:kurser/b', 'Ny kurs: den borttagna kursen raderas');
    // en ny bekräftelse raderar den borttagna
    await p.evaluate(() => { location.hash = '#'; }); await p.waitForSelector('.kurser');
    await tabort('a');
    await fraga('e'); await tills(() => !window.__lager['kurser/a']);
    kolla((await rader('a')).join() === 'doc:kurser/a', 'en ny bekräftelse: den borttagna kursen raderas');
    await p.keyboard.press('Escape');
    // collection().get() saknas: ingenting raderas (inte heller bygg/<id>), märket ligger kvar
    await p.evaluate(() => { window.__utanGet = true; });
    await tabort('e');
    await fraga('f'); await vanta(200);
    let l = await L();
    kolla((l['kurser/e'] || {}).borttagen && l['bygg/e'] && l['bygg/e/resultat/r1'] && !(await rader('e')).length, 'utan collection().get(): ingenting raderas och märket ligger kvar');
    await p.keyboard.press('Escape');
    await p.evaluate(() => { window.__utanGet = false; window.__utanDelete = true; });
    // delete saknas: ingenting raderas, märket ligger kvar
    await tabort('f');
    const annan = await p.$eval('.kurskort [data-mer]', (b) => b.getAttribute('data-mer')).catch(() => '');
    await fraga(annan); await vanta(200);
    l = await L();
    kolla((l['kurser/f'] || {}).borttagen && l['bygg/f'] && !(await rader('f')).length && !(await p.evaluate(() => window.__borttaget.length)), 'utan delete: ingenting raderas och märket ligger kvar');
    await ctx.close();
  }

  // Appen utan titelrad (designidé 6, BESLUT 2026-12-10): låtsat appfönster på macOS, Windows och vanlig flik.
  {
    const lage = () => {
      const r = document.querySelector('.dragremsa'), c = getComputedStyle(r);
      return { klass: document.documentElement.classList.contains('utan-titelrad'), fonster: window.__fonster || null, syns: c.display !== 'none', h: r.getBoundingClientRect().height,
        drag: c.getPropertyValue('-webkit-app-region') || c.getPropertyValue('app-region'), sidaTopp: parseFloat(getComputedStyle(document.querySelector('.sida')).paddingTop),
        forstaKlick: Math.min.apply(null, Array.from(document.querySelectorAll('a, button')).filter((x) => x.offsetParent).map((x) => x.getBoundingClientRect().top)),
        utanNoDrag: Array.from(document.querySelectorAll('a, button, input, summary')).filter((x) => x.offsetParent && !/no-drag/.test(getComputedStyle(x).getPropertyValue('-webkit-app-region') + getComputedStyle(x).getPropertyValue('app-region'))).length };
    };
    for (const [plattform, vantad] of [['darwin', true], ['win32', false]]) {
      const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      p.on('pageerror', (e) => sidfel.push('titelrad ' + plattform + ': ' + e)); await p.route(/fonts/, (r) => r.abort());
      await p.addInitScript(latsasDesktop(plattform));
      await p.goto(bas); await p.waitForTimeout(500);
      const x = await p.evaluate(lage);
      if (vantad) {
        kolla(x.klass && JSON.stringify(x.fonster) === JSON.stringify(['get', '{"titleBarStyle":"hiddenInset","trafficLightPosition":{"x":16,"y":16},"dragHeight":40}', 'get']), 'Mina kurser i appfönster på macOS: setOptions en gång, klassen när applied bekräftar (' + JSON.stringify(x.fonster) + ')');
        kolla(x.syns && x.h === 40 && /drag/.test(x.drag) && x.sidaTopp === 52 && x.forstaKlick >= 40 && x.utanNoDrag === 0, 'Mina kurser: dragremsa 40 px, luft upptill, allt klickbart no-drag och under remsan (' + JSON.stringify(x) + ')');
        await p.click('[data-ny]'); await p.waitForTimeout(300);
        kolla(/^#k-/.test(await p.evaluate(() => location.hash)), 'Mina kurser går att använda med remsan på plats (+ Ny kurs)');
      } else kolla(!x.klass && JSON.stringify(x.fonster) === JSON.stringify(['get', '{"frame":false,"dragHeight":0,"roundedCorners":true}']) && x.syns && x.h === 32 && /drag/.test(x.drag) && x.sidaTopp === 44 && x.utanNoDrag === 0, 'Mina kurser på Windows: utan titelrad när det är tillåtet, dragremsa 32 px (' + JSON.stringify(x) + ')');
      await p.close();
    }
    const x = await page.evaluate(lage);
    kolla(!x.klass && x.fonster === null && !x.syns && x.sidaTopp === 36, 'Mina kurser i vanlig flik: ingen klass, ingen remsa');
  }

  // Kurskortet (kort premium-13dec/02): etiketten täcker aldrig namnet, samma ord som Visa bygget, inte grön när
  // senaste bygget stannat. Långt namn och lång etikett, på 1280 och 390 px.
  {
    const gammal = new Date(Date.now() - 60 * 60000).toISOString();
    const lagerData = {
      'kurser/lang': { namn: 'Linjär algebra och geometri för civilingenjörer, fortsättningskurs', kod: '1MA350', uppdaterad: '2026-12-09T12:00:00Z', filer: {} },
      'kurser/tyst': { namn: 'Flervariabelanalys med tillämpningar inom fysik', kod: '1MA017', uppdaterad: '2026-12-09T11:00:00Z', filer: {} },
      'bygg/lang': { status: 'fel', del: 'grund', kapitel: ['2'], uppdaterad: gammal, ordning: ['motor'], steg: { motor: { lage: 'fel', text: '' } }, portal: 'https://claude.ai/artifact/portal-l', fel: 'Påhittat fel.' },
      'bygg/tyst': { status: 'kör', del: 'grund', startad: gammal, uppdaterad: gammal, ordning: ['motor'], steg: { motor: { lage: 'kor', text: '' } }, portal: 'https://claude.ai/artifact/portal-t' },
    };
    for (const bredd of [1280, 390]) {
      const ctx = await browser.newContext({ viewport: { width: bredd, height: 900 } });
      await ctx.addInitScript((d) => { if (!sessionStorage.getItem('__lager')) sessionStorage.setItem('__lager', JSON.stringify(d)); }, lagerData);
      const p = await ctx.newPage();
      p.on('pageerror', (e) => sidfel.push('kortet ' + bredd + ': ' + e)); await p.route(/fonts/, (r) => r.abort());
      await p.goto(bas); await p.waitForTimeout(600);
      const kort = await p.$$eval('.kurskort', (ks) => ks.map((k) => {
        const h = k.querySelector('h2').getBoundingClientRect(), e = k.querySelector('.lagetagg'), r = e.getBoundingClientRect(), c = k.getBoundingClientRect();
        // etiketten under namnet, och namnet med (nästan) hela kortets bredd: annars bryts det ett tecken per rad
        const over = !(r.top >= h.bottom) || h.width < 0.8 * (c.width - 44) || k.querySelector('h2').scrollWidth > k.querySelector('h2').clientWidth + 1;
        return { namn: k.querySelector('h2').textContent, text: e.textContent, over, inne: r.left >= c.left && r.right <= c.right, farg: getComputedStyle(e).backgroundColor, stopp: e.classList.contains('stopp'),
          knappar: Array.from(k.querySelectorAll('.knappar a, .knappar button')).map((x) => x.textContent) };
      }));
      const lang = kort.find((x) => /^Linjär/.test(x.namn)), tyst = kort.find((x) => /^Flervariabel/.test(x.namn));
      kolla(kort.length === 2 && kort.every((x) => !x.over && x.inne), bredd + ' px: etiketten täcker inte namnet och ryms i kortet (' + JSON.stringify(kort.map((x) => [x.over, x.inne])) + ')');
      kolla(lang.text === 'Byggd, senaste bygget stannade' && tyst.text === 'Byggd, inget hörts från bygget', bredd + ' px: samma ord som Visa bygget (' + lang.text + ' / ' + tyst.text + ')');
      kolla(kort.every((x) => x.farg === 'rgb(255, 248, 239)' && x.stopp), bredd + ' px: etiketten orange, inte grön, när senaste bygget stannat (' + kort.map((x) => x.farg) + ')');
      kolla(JSON.stringify(lang.knappar) === JSON.stringify(['Öppna portalen', 'Visa bygget', '⋯']), bredd + ' px: knapparna kvar (' + lang.knappar + ')');
      if (bredd === 1280) {
        await p.click('.kurskort .mer'); await p.waitForTimeout(150);
        kolla(await p.$('.meny [data-tabort]') !== null, 'kortets ⋯ öppnar Ta bort kursen');
        await p.evaluate(() => { location.hash = '#k-lang/klart'; }); await p.waitForTimeout(400);
        kolla(/stannade/.test(await p.innerText('.byggruta')) && !/avbröts/.test(await p.innerText('.byggruta')), 'Visa bygget för samma kurs säger stannade');
      }
      await ctx.close();
    }
  }

  // utan claude
  const p2 = await browser.newPage(); p2.on('pageerror', (e) => sidfel.push('utan claude: ' + e)); await p2.route(/fonts/, (r) => r.abort());
  await p2.goto(bas + 'ren'); await p2.waitForTimeout(500);
  kolla(/öppen i Claude/.test(await p2.innerText('#main')), 'utan Claude: förklaring i stället för lista');

  // Integritet och villkor (Adam 2026-12-23): länken i listan, sidan och vägen tillbaka
  await p2.click('.villkorlank a'); await p2.waitForTimeout(150);
  kolla(await p2.innerText('h1') === 'Integritet och villkor' && await p2.$$eval('.villkor dt', (n) => n.length) === 5, 'länken öppnar villkoren');
  kolla(await p2.evaluate(() => document.activeElement.tagName) === 'H1' && /^Integritet/.test(await p2.title()), 'fokus på rubriken, egen titel');
  await p2.setViewportSize({ width: 390, height: 800 });
  kolla(await p2.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'villkoren ryms på 390 px');
  await p2.click('.tillbaka'); await p2.waitForTimeout(150);
  kolla(await p2.innerText('h1') === 'Mina kurser' && await p2.$('.villkor') === null, 'tillbaka till listan');

  kolla(!sidfel.length, 'inga sidfel: ' + sidfel.join(' | '));
  console.log(ok + ' ok, ' + fel + ' fel');
  await browser.close(); server.close();
  process.exit(fel ? 1 : 0);
})();
