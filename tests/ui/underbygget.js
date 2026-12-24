// Klicktest av portalen medan bygget pågår (Adam 2026-11-03): raden överst, uppgift som inte är
// inläst, chatten som väntar, påfyllning utan omritning, oläst tenta med original, Tentakärnan grå.
// Körs: node tests/ui/underbygget.js   (bygger själv en variant av testkursen)
const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { latsas, startaServer } = require('./hjalp');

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

// låtsad window.claude (hjalp.js) med svaret 'Svar.'
const LATSAS = latsas();

// pågår just avsnittet, med en färsk starttid (kort 6.6/09)
const pagarNu = (ko, nr) => ko.pagar && ko.pagar.typ === 'avsnitt' && ko.pagar.nr === nr && Math.abs(Date.now() - Date.parse(ko.pagar.startad)) < 60000;

(async () => {
  const { server, bas } = startaServer(UT, LATSAS);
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

  await page.goto(bas);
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
  kolla(/Kursen är delvis inläst\./.test(rad) && /Det som är inläst går att använda\./.test(rad), 'radens text');
  kolla(/1 av 2 kapitel inlästa · 1 av 2 tentor/.test(rad), 'radens detalj');
  kolla(await page.$('#byggrad .puls, #byggrad .snurr') === null, 'inget bygge pågår: ingen puls eller snurra (kort 6.7/06)');

  // Knappen "Bygg kapitel N nu" i raden (PLAN 6.4, 2026-11-29): bara med kopplingen, två steg, Avbryt
  kolla(await page.$('#byggrad [data-bygg]') === null, 'utan kopplingen ingen byggknapp i raden');
  await satt('installning/bygg', { trigger: 'trig_1', sida: 'https://claude.ai/artifact/MinaKurserTest1', kurs: 'testkurs', motor: 'https://claude.ai/artifact/MotorTest1' });
  await page.waitForTimeout(150);
  kolla(/Bygg kapitel 2 nu/.test(await page.innerText('#byggrad')), 'raden visar Bygg kapitel 2 nu');
  if (process.env.SKARMBILD) await page.locator('#byggrad').screenshot({ path: process.env.SKARMBILD + '-vilar.png' });
  await page.click('#byggrad [data-bygg="k2"]'); await page.waitForTimeout(100);
  kolla(/Bekräfta: bygg kapitel 2/.test(await page.innerText('#byggrad')) && (await page.evaluate(() => window.__anrop.length)) === 0, 'första trycket ber om bekräftelse, inget startas');
  await page.click('#byggrad [data-byggavbryt="k2"]'); await page.waitForTimeout(100);
  kolla(/Bygg kapitel 2 nu/.test(await page.innerText('#byggrad')), 'Avbryt går tillbaka');
  await page.click('#byggrad [data-bygg="k2"]'); await page.waitForTimeout(100);
  await page.click('#byggrad [data-bygg="k2"]'); await page.waitForTimeout(150);
  const anr = await page.evaluate(() => window.__anrop);
  kolla(anr.length === 1 && anr[0].tool === 'fire_trigger' && anr[0].input.trigger_id === 'trig_1' && JSON.stringify(JSON.parse(anr[0].input.text).kapitel) === '["2"]', 'bekräftat: fire_trigger med kapitel 2');
  kolla(anr.length === 1 && JSON.parse(anr[0].input.text).kalla === 'portal', 'bygget från portalen säger kalla portal (spärren, kort 6.6/06 (a))');
  kolla(/Bygger kapitel 2\./.test(await page.innerText('#byggrad')) && await page.$('#byggrad [data-bygg]') === null, 'raden säger att kapitel 2 byggs');
  kolla(await page.$('#byggrad .snurr') !== null, 'bygge pågår: snurran syns');
  if (process.env.SKARMBILD) await page.locator('#byggrad').screenshot({ path: process.env.SKARMBILD + '-bygger.png' });
  kolla(sidfel.length === 0, 'inga sidfel efter byggknappen: ' + sidfel.join(' | '));

  // Bygge per avsnitt, kö och notis (BESLUT 2026-11-30)
  const KOTOM = { poster: [], pagar: null, pausad: false, fel: null };
  const ko = () => page.evaluate(() => window.__db.doc('portal/byggko').get().then((s) => s.data()));
  const horn = () => page.evaluate(() => (document.querySelector('.bnotis') || {}).textContent || '');
  await satt('portal/byggko', KOTOM); await page.waitForTimeout(100);
  await gaTill('#a-2.2');
  let aruta = await page.innerText('.inlastruta');
  kolla(/Avsnittet är inte inläst än/.test(aruta) && /Bygg avsnitt 2\.2 nu/.test(aruta) && /Hela kapitel 2/.test(aruta), 'avsnittssidan: rutan med båda knapparna');
  await page.click('[data-aflik="rakna"]');
  kolla(await page.$$eval('.rutnat .ruta', (r) => r.length > 0 && r.every((x) => x.classList.contains('olast'))), 'olästa uppgiftsrutor är streckade');
  await page.click('[data-bygg="a2.2"]'); await page.waitForTimeout(100);
  aruta = await page.innerText('.inlastruta');
  kolla(/Bekräfta: bygg avsnitt 2\.2/.test(aruta) && !/Hela kapitel 2/.test(aruta), 'bekräfta avsnittet, Hela kapitel göms');
  let n0 = await page.evaluate(() => window.__anrop.length);
  await page.keyboard.press('Enter'); await page.waitForTimeout(100);
  kolla((await page.evaluate(() => window.__anrop.length)) === n0 && /Bekräfta/.test(await page.innerText('[data-bygg="a2.2"]')), 'ett andra Enter efter Bygg startar inget: fokus går inte till Bekräfta');
  await page.click('[data-bygg="a2.2"]'); await page.waitForTimeout(150);
  let ban = await page.evaluate(() => window.__anrop[window.__anrop.length - 1]), bpl = JSON.parse(ban.input.text);
  kolla((await page.evaluate(() => window.__anrop.length)) === n0 + 1 && JSON.stringify(bpl.avsnitt) === '["2.2"]' && bpl.kapitel === undefined, 'fire_trigger med avsnitt 2.2');
  kolla(pagarNu(await ko(), '2.2'), 'kön: pågår avsnitt 2.2');
  kolla(/Bygger avsnitt 2\.2\./.test(await page.innerText('#byggrad')), 'raden: Bygger avsnitt 2.2.');
  await gaTill('#kap-2');
  let m = await page.innerText('#main');
  kolla(/0 av 3 avsnitt inlästa/.test(m) && /Bygg kapitel 2 · lägg i kö/.test(m), 'kapitelsidan: raden under rubriken, lägg i kö');
  kolla(await page.$$eval('.avsrad .tagg.olast', (x) => x.length) === 3, 'tre avsnitt märkta Inte inläst');
  await page.click('[data-bygg="a2.3"]'); await page.waitForTimeout(100);
  kolla(/Bekräfta: lägg i kö/.test(await page.innerText('#main')), 'bekräfta: lägg i kö');
  n0 = await page.evaluate(() => window.__anrop.length);
  await page.click('[data-bygg="a2.3"]'); await page.waitForTimeout(150);
  kolla((await page.evaluate(() => window.__anrop.length)) === n0 && JSON.stringify((await ko()).poster) === JSON.stringify([{ typ: 'avsnitt', nr: '2.3' }]), 'i kön, inget startat');
  kolla(/I kö som nummer 1/.test(await page.innerText('#main')) && /1 i kö/.test(await page.innerText('#byggrad')), 'plats i kön och "1 i kö" i raden');
  // körningen klar med 2.2 och startar 2.3 (BYGGKORNING steg 11)
  await satt('portal/byggko', { poster: [], pagar: { typ: 'avsnitt', nr: '2.3' }, pausad: false, fel: null });
  await satt('innehall/status', { klar: false, kapitel: [1, 2], tentor: [1, 2], blad: [0, 0], avsnitt: ['2.2'] }); await page.waitForTimeout(200);
  kolla(/Avsnitt 2\.2 är inläst · \d+ uppgift/.test(await horn()) && await page.$('.bnotis.klar') !== null, 'grön notis: avsnitt 2.2 är inläst');
  kolla(/1 av 3 avsnitt inlästa/.test(await page.innerText('#main')), 'kapitelsidan räknar avsnittet');
  await page.click('[data-bvisa]'); await page.waitForTimeout(150);
  kolla((await page.evaluate(() => location.hash)) === '#a-2.2' && await page.$('.inlastruta') === null && await page.$('.bnotis') === null, 'Visa går till avsnittet, rutan borta');
  // fel: kön pausas, röd notis med Försök igen
  await satt('portal/byggko', { poster: [], pagar: null, pausad: true, fel: { typ: 'avsnitt', nr: '2.3' } }); await page.waitForTimeout(150);
  kolla(/Avsnitt 2\.3 blev inte klart\./.test(await horn()) && /Försök igen/.test(await horn()) && await page.$('.bnotis.fel') !== null, 'röd notis vid fel');
  kolla(/Kön pausad/.test(await page.innerText('#byggrad')), 'raden: Kön pausad');
  n0 = await page.evaluate(() => window.__anrop.length);
  await page.click('[data-bforsok]'); await page.waitForTimeout(150);
  ban = await page.evaluate(() => window.__anrop[window.__anrop.length - 1]); bpl = JSON.parse(ban.input.text);
  kolla((await page.evaluate(() => window.__anrop.length)) === n0 + 1 && JSON.stringify(bpl.avsnitt) === '["2.3"]' && (await ko()).pausad === false, 'Försök igen startar avsnitt 2.3 och släpper pausen');
  // reserv: körningen kunde inte starta nästa, kön står kvar opausad, portalen startar den själv
  await page.click('[data-bstang]').catch(() => {});
  n0 = await page.evaluate(() => window.__anrop.length);
  await satt('portal/byggko', { poster: [{ typ: 'avsnitt', nr: '2.3' }], pagar: null, pausad: false, fel: null }); await page.waitForTimeout(200);
  ban = await page.evaluate(() => window.__anrop[window.__anrop.length - 1]); bpl = JSON.parse(ban.input.text);
  kolla((await page.evaluate(() => window.__anrop.length)) === n0 + 1 && JSON.stringify(bpl.avsnitt) === '["2.3"]' && pagarNu(await ko(), '2.3') && (await ko()).poster.length === 0, 'portalen startar nästa i kön själv när inget pågår');
  // det sista avsnittet gör kapitlet komplett: notisen säger kapitlet (kort 6.6/06 (d))
  // stäng förra notisen före varje steg, så att den nya syns ensam (bild 1280 px med SKARMBILD_NOTIS=<fil>)
  await page.click('[data-bstang]').catch(() => {});
  await satt('portal/byggko', KOTOM);
  await satt('innehall/status', { klar: false, kapitel: [1, 2], tentor: [1, 2], blad: [0, 0], avsnitt: ['2.1', '2.2'] }); await page.waitForTimeout(200);
  await page.click('[data-bstang]').catch(() => {});
  await gaTill('#kap-1');
  await satt('innehall/status', { klar: false, kapitel: [2, 2], tentor: [1, 2], blad: [0, 0], avsnitt: ['2.1', '2.2', '2.3'] }); await page.waitForTimeout(200);
  kolla(/^Kapitel 2 är inläst · \d+ uppgifter/.test(await horn()) && await page.$('.bnotis.klar') !== null, 'grön notis: kapitel 2 är inläst när sista avsnittet kommer');
  if (process.env.SKARMBILD_NOTIS) await page.screenshot({ path: process.env.SKARMBILD_NOTIS });
  await page.click('[data-bvisa]'); await page.waitForTimeout(150);
  kolla((await page.evaluate(() => location.hash)) === '#kap-2', 'Visa går till kapitlet');
  kolla(sidfel.length === 0, 'inga sidfel i avsnittsbygget: ' + sidfel.join(' | '));
  await satt('portal/byggko', KOTOM);
  await satt('innehall/status', { klar: false, kapitel: [1, 2], tentor: [1, 2], blad: [0, 0] }); await page.waitForTimeout(150);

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
  kolla(/Kapitel 2 är inläst · \d+ uppgift/.test(await page.evaluate(() => (document.querySelector('.bnotis') || {}).textContent || '')), 'grön notis: kapitel 2 är inläst');
  await page.click('[data-bstang]'); await page.waitForTimeout(100);
  kolla(await page.$('.bnotis') === null, 'notisen stängs');
  kolla(/kommer senare/.test(await page.innerText('nav .nl.spard')), 'Tentakärnan står som "kommer senare" när grunden är klar');

  // Ombygge av en klar kurs (kort 6.6/08): körningen skriver pagar, raden syns tills steg 11 städar den
  await gaTill('#start');
  await satt('portal/byggko', { poster: [], pagar: { typ: 'kapitel', nr: '1', kalla: 'mina-kurser' }, pausad: false, fel: null }); await page.waitForTimeout(150);
  kolla(await synlig('#byggrad'), 'ombygge: raden syns fast kursen är klar');
  const omrad = await page.innerText('#byggrad');
  kolla(/Bygger kapitel 1\./.test(omrad) && /går att använda under tiden/.test(omrad) && !/ av /.test(omrad), 'ombygge: rubrik och text, inga av-räkningar');
  kolla(await page.$('#byggrad .snurr') !== null && await page.$('#byggrad button') === null && await page.$('#byggrad .stapel2') === null, 'ombygge: snurra, ingen knapp och ingen stapel');
  kolla(await page.$('.bnotis') === null, 'ombygge: ingen notis när pagar skrivs');
  await satt('portal/byggko', KOTOM); await page.waitForTimeout(150);
  kolla(!(await synlig('#byggrad')), 'ombygge: raden försvinner när pagar städas');
  kolla(/Kapitel 1 är ombyggt\./.test(await page.innerText('.bnotis.klar')), 'ombygge: beskedet när det är klart');
  await page.click('.bnotis [data-bstang]');

  // Ett bygge som dött (kort 6.6/09): raden försvinner, beskedet säger att det inte blev klart, och stängt är läst
  const sedan = (min) => new Date(Date.now() - min * 60000).toISOString(), kon = () => page.evaluate(() => window.__lager['portal/byggko']);
  await satt('portal/byggko', { poster: [], pagar: { typ: 'kapitel', nr: '1', om: true, startad: sedan(20) }, pausad: false, fel: null }); await page.waitForTimeout(150);
  kolla(await synlig('#byggrad') && await page.$('.bnotis') === null, 'dött bygge: efter 20 minuter pågår det fortfarande');
  await satt('portal/byggko', { poster: [], pagar: { typ: 'kapitel', nr: '1', om: true, startad: sedan(50) }, pausad: false, fel: null }); await page.waitForTimeout(200);
  const dod = await kon();
  kolla(!(await synlig('#byggrad')) && /Kapitel 1 blev inte klart\./.test(await page.innerText('.bnotis.fel')) && /Försök igen/.test(await page.innerText('.bnotis.fel')) && dod.pagar === null && dod.fel.om === true, 'dött bygge: efter 50 minuter försvinner raden och beskedet har Försök igen');
  await page.click('.bnotis [data-bstang]'); await page.waitForTimeout(150);
  await page.reload(); await page.waitForTimeout(500);
  kolla((await kon()).fel === null && await page.$('.bnotis') === null && !(await synlig('#byggrad')), 'stängt besked kommer inte tillbaka när sidan öppnas igen');

  // Videoförslag under Titta (6.3). Bygget är klart här, så sökknappen får synas.
  const FV = (id, titel) => ({ id, titel, kanal: 'Kanal ' + id, avsnitt: ['2.3'], skal: 'Skäl ' + id, langd: '12:40', kalla: 'webb', foreslagen: '2026-11-25T10:00:00Z' });
  await satt('installning/bygg', { trigger: 'trig_1', sida: 'https://claude.ai/artifact/MinaKurserTest1', kurs: 'testkurs', motor: 'https://claude.ai/artifact/MotorTest1' });
  // Bygg om kapitlet på kapitlets sida (kort 6.6/07, BESLUT 2026-12-22): frågan först, sedan ett bygge med om: true
  await gaTill('#kap-1'); await page.waitForTimeout(150);
  const antalAnrop = () => page.evaluate(() => window.__anrop.length), anropFore = await antalAnrop();
  kolla(/Bygg om kapitlet/.test(await page.innerText('.kaprub')), 'Bygg om kapitlet står i rubrikraden när allt är inläst');
  await page.click('[data-omkap="1"]'); await page.waitForTimeout(100);
  kolla(/Bygg om kapitel 1\?/.test(await page.innerText('.ombekr')) && await page.evaluate(() => document.activeElement.hasAttribute('data-omnej')) && await antalAnrop() === anropFore, 'frågan visas, fokus på Avbryt, inget startat');
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  kolla(await page.$('.ombekr') === null && await page.evaluate(() => document.activeElement.hasAttribute('data-omkap')), 'Escape stänger frågan, fokus tillbaka på knappen');
  await page.click('[data-omkap="1"]'); await gaTill('#kap-2'); await gaTill('#kap-1'); await page.waitForTimeout(100);
  kolla(await page.$('.ombekr') === null, 'frågan är stängd när sidan öppnas igen');
  await page.click('[data-omkap="1"]'); await page.click('[data-omja="1"]'); await page.waitForTimeout(150);
  const omAnrop = await page.evaluate(() => JSON.parse(window.__anrop[window.__anrop.length - 1].input.text));
  kolla(await antalAnrop() === anropFore + 1 && omAnrop.om === true && JSON.stringify(omAnrop.kapitel) === '["1"]' && omAnrop.kalla === 'portal' && omAnrop.kurs === 'testkurs', 'Bygg om startar ett bygge med om: true');
  kolla(await page.$('[data-omkap]') === null && await page.$('.ombekr') === null && /Bygger kapitel 1\./.test(await page.innerText('#byggrad')), 'under bygget: raden överst, ingen Bygg om-knapp');
  await satt('portal/byggko', KOTOM); await page.waitForTimeout(150);
  kolla(await page.$('[data-omkap="1"]') !== null, 'knappen är tillbaka när bygget är klart');
  await page.evaluate(() => { const b = document.querySelector('.bnotis [data-bstang]'); if (b) b.click(); });
  await satt('innehall/videor-kap2', { typ: 'videor', kapitel: '2', sokt: '2020-01-01T00:00:00Z', videor: [Object.assign(FV('forslag0001', 'Alfa förslag'), { bild: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==' }), FV('forslag0002', 'Beta förslag')], tomma: [] });
  await satt('innehall/karna', { typ: 'karna', karna: { grupper: [{ rubrik: 'G', metoder: ['M9'] }], metoder: [{ id: 'M9', namn: 'Ny', avsnitt: ['2.3'], tentor: [] }], regler: [] } });
  await gaTill('#a-2.3');
  const titta = () => page.evaluate(() => { const f = document.querySelector('[data-aflik="titta"]'); if (f && f.getAttribute('aria-selected') !== 'true') f.click(); const h = Array.from(document.querySelectorAll('#main section.kort h2')).filter((x) => x.textContent === 'Titta')[0]; return h ? h.closest('section').innerText : ''; });
  const beslut = () => page.evaluate(() => window.__db.doc('portal/videor').get().then((s) => s.exists ? s.data() : null));
  kolla(/Videoförslag \(2\)/.test(await titta()) && (await page.$$('.vforslag')).length === 2, '1: Titta visar Videoförslag (2) och två rader');
  kolla(/Kanal forslag0001 · 12:40(?! \()/.test(await titta()) && /Skäl forslag0001/.test(await titta()), '1: kanal, längd och skäl syns');
  kolla(await page.$$eval('.vforslag a[href*="youtube.com/watch?v=forslag0001"]', (a) => a.length) === 1, '1: titeln är en länk till videon');
  kolla(await page.$('.vforslag .vmini img[src^="data:image/jpeg"]') !== null && (await page.$$('.vforslag .vmini img')).length === 1, '1: miniatyr när bild finns, grå ruta annars');
  kolla(await page.evaluate(() => { const r = document.querySelector('.vforslag'), k = r.querySelector('.vknappar').getBoundingClientRect(), t = r.querySelector('.vtitel').getBoundingClientRect(); return k.left > t.left && k.top < t.bottom; }), '1: knapparna står till höger om titeln');
  kolla((await page.$$('.video')).length === 0, '1: obesvarade förslag syns inte som videor');
  await page.click('[data-vbeslut="godkand"][data-vid="forslag0001"]'); await page.waitForTimeout(200);
  let b = await beslut();
  kolla(b && b.beslut && b.beslut.forslag0001 && b.beslut.forslag0001.lage === 'godkand', '2: portal/videor har beslut godkand');
  kolla(/Godkänd: Alfa förslag/.test(await titta()) && await page.$('[data-vbeslut="forslag"][data-vid="forslag0001"]') !== null, '2: raden visar Godkänd. och Ångra');
  kolla(await page.$$eval('.video a', (a) => a.some((x) => /forslag0001/.test(x.href))), '2: videon står bland de godkända');
  kolla(/Kanal forslag0001 · 12:40(?! \()/.test(await page.innerText('.video')), '2: godkänd video visar kanal och längd utan märkning');
  await page.click('[data-vbeslut="forslag"][data-vid="forslag0001"]'); await page.waitForTimeout(200);
  b = await beslut();
  kolla(b.beslut.forslag0001.lage === 'forslag' && /Videoförslag \(2\)/.test(await titta()) && (await page.$$('.video')).length === 0, '2: Ångra ger tillbaka förslaget');
  await page.click('[data-vbeslut="borttagen"][data-vid="forslag0002"]'); await page.waitForTimeout(200);
  b = await beslut();
  kolla(b.beslut.forslag0002.lage === 'borttagen' && /Borttagen: Beta förslag/.test(await titta()) && await page.$('[data-vbeslut="forslag"][data-vid="forslag0002"]') !== null, '3: Borttagen. med Ångra');
  await gaTill('#a-2.2'); await gaTill('#a-2.3');
  kolla(!/Beta förslag/.test(await titta()) && /Alfa förslag/.test(await titta()), '3: borttaget syns inte efter byte av vy');
  await gaTill('#k-M9'); await page.click('[data-flik="titta"]'); await page.waitForTimeout(150);
  const kt = await page.innerText('#metoddetalj');
  kolla(!/Alfa förslag|Beta förslag|Videoförslag/.test(kt), '4: Tentakärnans Titta visar varken förslag eller borttagna');
  await gaTill('#a-2.2');
  await titta();
  kolla(await page.$('[data-vsok]') !== null && /Hitta videor/.test(await titta()), '5: Hitta videor syns i avsnitt utan videor');
  // Ett klick med ångra (BESLUT 2026-11-29): dold väntan i 3 s, Ångra tills sökningen är klar
  const antalFore = await page.evaluate(() => window.__anrop.length);
  await page.click('[data-vsok]'); await page.waitForTimeout(200);
  kolla(/Startar körningen/.test(await titta()) && await page.$('#main [data-vangra]') !== null && !/Bekräfta/.test(await titta()), '5: ett klick visar stegen och Ångra, ingen bekräftelse');
  await page.click('#main [data-vangra]'); await page.waitForTimeout(3300);
  kolla((await page.evaluate(() => window.__anrop.length)) === antalFore && await page.$('[data-vsok]') !== null, '5: Ångra under väntan: ingen körning startas');
  await page.click('[data-vsok]'); await page.waitForTimeout(3400);
  const an = await page.evaluate(() => window.__anrop.slice(-1)[0]), pl = an && JSON.parse(an.input.text);
  kolla((await page.evaluate(() => window.__anrop.length)) === antalFore + 1 && an.tool === 'fire_trigger' && pl.del === 'videor' && JSON.stringify(pl.kapitel) === '["2"]' && pl.kurs === 'testkurs' && pl.sida === 'https://claude.ai/artifact/MinaKurserTest1' && pl.modell_skriv === undefined, '5: fire_trigger efter väntan, med del videor och kapitel 2');
  b = await beslut();
  const start = b && b.sok && b.sok['2'];
  kolla(start && !isNaN(Date.parse(start)), '5: portal/videor.sok[2] är satt');
  kolla(/Startar körningen/.test(await titta()) && await page.$('[data-vsok]') === null, '5: stegen syns, ingen sökknapp');
  await satt('portal/videosok', { kap: '2', start: start, steg: 'soker' }); await page.waitForTimeout(200);
  kolla(await page.evaluate(() => /Söker och kontrollerar/.test((document.querySelector('#main .vsteg li.nu') || {}).textContent || '')), '5: körningens läge flyttar steget');
  await gaTill('#a-2.3');
  kolla(await page.evaluate(() => /Söker och kontrollerar videor · kapitel 2/.test((document.getElementById('vsokruta') || {}).textContent || '')) && !/Startar körningen|Söker och/.test(await titta()), '5: i ett annat avsnitt syns förloppet i hörnet');
  await page.click('#vsokruta [data-vangra]'); await page.waitForTimeout(250);
  b = await beslut();
  kolla(!b.sok['2'] && !(await page.$('#vsokruta .snurr')) && /Sökningen avbröts/.test(await page.innerText('body')), '5: Ångra efter start rensar sok[2] och visar notis');
  // ny sökning som blir klar: grön ruta med antal och Visa
  await gaTill('#a-2.2'); await page.click('[data-vsok]'); await page.waitForTimeout(3400);
  const start2 = (await beslut()).sok['2'];
  await satt('innehall/videor-kap2', { typ: 'videor', kapitel: '2', sokt: new Date(Date.parse(start2) + 1000).toISOString(), videor: [{ id: 'forslag0009', titel: 'Ny förslagsvideo', kanal: 'okänd', avsnitt: ['2.3'], skal: 'Passar.', langd: '9:41', kalla: 'webb', foreslagen: start2 }], tomma: [] });
  await page.waitForTimeout(300);
  const ruta = await page.evaluate(() => (document.getElementById('vsokruta') || {}).textContent || '');
  kolla(/1 nytt videoförslag i kapitel 2/.test(ruta) && await page.$('#vsokruta [data-vvisa]') !== null, '5: klar: grön ruta med antal och Visa');
  await page.click('#vsokruta [data-vvisa]'); await page.waitForTimeout(250);
  const hash = await page.evaluate(() => location.hash);
  kolla(hash === '#a-2.3' && /Ny förslagsvideo/.test(await titta()) && /\bNy\b/.test(await titta()) && !/okänd/.test(await titta()), '5: Visa går till avsnittet, förslaget märkt Ny, kanalen okänd syns inte');
  kolla(!(await page.$('#vsokruta .vsokpille')), '5: rutan stängs av Visa');
  await satt('innehall/status', { klar: false, kapitel: [2, 3], tentor: [0, 0], blad: [0, 0] }); await page.waitForTimeout(200);
  await satt('portal/videor', { beslut: {}, sok: {} }); await page.waitForTimeout(200);
  kolla(await page.$('[data-vsok]') === null && !/Hitta videor/.test(await titta()), '6: ingen sökknapp medan bygget pågår');
  await satt('innehall/status', { klar: true, kapitel: [3, 3], tentor: [0, 0], blad: [0, 0] }); await page.waitForTimeout(200);
  kolla(await page.$('[data-vsok]') !== null, '6: knappen kommer tillbaka när bygget är klart');

  // Mobil bredd: raden radbryts utan sidledsscroll
  await satt('innehall/status', { klar: false, kapitel: [1, 2], tentor: [1, 2], blad: [0, 0] });
  await page.setViewportSize({ width: 390, height: 800 }); await gaTill('#start'); await page.waitForTimeout(150);
  kolla(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'ingen sidledsscroll på mobil');

  // Steg i en metod vars kapitel inte är inläst (pluggvy 08): beskedet och byggknappen som förut, ingen tom tidslinje
  await gaTill('#k-M9'); await page.waitForTimeout(150);
  const st9 = await page.innerText('#metoddetalj .pvpanel');
  kolla(/Kapitel 2 är inte inläst än/.test(st9) && /Bygg kapitel 2 nu/.test(st9) && !(await page.$('#metoddetalj .stegkort')), 'Steg: kapitel inte inläst ger beskedet och byggknappen (390 px)');
  kolla(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'Steg utan inläst kapitel: ingen sidledsscroll på mobil');
  // Tom flik i ett obyggt kapitel (pluggvy 09): byggknappen som de andra, bekräfta och sedan startad
  await page.click('[data-flik="ova"]'); await page.waitForTimeout(100);
  const ova9 = () => page.innerText('#metoddetalj .pvpanel');
  kolla(/Innehållet kommer när kapitel 2 byggs\./.test(await ova9()) && (await page.innerText('#metoddetalj .pvpanel [data-bygg]')).trim() === 'Bygg kapitel 2 nu', 'Öva: kommer när kapitel 2 byggs, med byggknappen');
  const n9 = await page.evaluate(() => window.__anrop.length);
  await page.click('#metoddetalj .pvpanel [data-bygg]'); await page.waitForTimeout(100);
  kolla(/Bekräfta: bygg kapitel 2/.test(await ova9()) && await page.$('#metoddetalj .pvpanel [data-byggavbryt]') !== null && (await page.evaluate(() => window.__anrop.length)) === n9, 'Öva: byggknappen frågar först (bekräfta, avbryt)');
  await page.click('#metoddetalj .pvpanel [data-bygg]'); await page.waitForTimeout(250);
  const a9 = await page.evaluate(() => window.__anrop.slice(-1)[0]);
  kolla((await page.evaluate(() => window.__anrop.length)) === n9 + 1 && a9.tool === 'fire_trigger' && JSON.stringify(JSON.parse(a9.input.text).kapitel) === '["2"]', 'Öva: bekräftat startar bygget av kapitel 2');
  kolla(/Bygget är startat/.test(await ova9()), 'Öva: fliken säger att bygget är startat');

  kolla(sidfel.length === 0, 'sidfel: ' + sidfel.join(' | '));
  // Fynd 2 i premiumgranskningen (Adam 2026-12-13): en fråga som aldrig fick svar räknas inte som hjälp.
  await gaTill('#u-1.3'); await page.waitForTimeout(200);
  await page.evaluate(() => { window.__samplefel = 'network'; });
  await page.fill('#chatt textarea', 'Hur börjar man?'); await page.click('#chatt button.prim, #chatt [data-skicka]').catch(() => page.keyboard.press('Enter'));
  await page.waitForTimeout(400);
  kolla(/Svaret kunde inte hämtas/.test(await page.innerText('#chatt')), 'chattfelet visas');
  kolla(await page.$('.hjalpnot') === null && !((await page.evaluate(() => (window.__lager['status'] || {}).hjalp || {}))['1.3']), 'en fråga utan svar räknas inte som hjälp');
  await page.evaluate(() => { window.__samplefel = null; });
  await page.fill('#chatt textarea', 'Och nu?'); await page.click('#chatt button.prim, #chatt [data-skicka]').catch(() => page.keyboard.press('Enter'));
  await page.waitForTimeout(700);
  kolla(await page.$('.hjalpnot') !== null, 'ett svar som kom räknas som hjälp');

  // Kort premium-13dec/03 (fynd 8): en giltig länk till byggt innehåll (tentan ovan finns bara i databasen) visar aldrig
  // raden "Sidan finns inte längre", inte heller innan databasen svarat vid omladdning.
  await page.addInitScript(() => { new MutationObserver(() => { if (document.querySelector('.okandlank')) window.__okand = true; }).observe(document, { childList: true, subtree: true }); });
  await page.goto(bas + '#t-25-08-20-1'); await page.reload(); await page.waitForTimeout(600);
  kolla(/Beräkna/.test(await page.innerText('#main')) && !(await page.evaluate(() => window.__okand)), 'omladdning på en byggd tentauppgift: ingen rad om okänd länk, inte ens en stund');
  // innehållet svarar efter statusen: en okänd uppgift och tentauppgift får ändå raden när innehållet lästs
  await page.addInitScript(() => { window.__samlingVantar = 300; });
  for (const h of ['#u-99.9', '#t-99-99-99-1']) {
    await page.goto(bas + h); await page.reload(); await page.waitForTimeout(700);
    kolla(await page.$('.okandlank') !== null, h + ' när innehållet svarar sent: Start med raden');
  }

  console.log(ok + ' ok, ' + fel + ' fel');
  await browser.close(); server.close(); fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(fel ? 1 : 0);
})();
