// node --test tests/*.test.js — logik.js mot den påhittade testkursen
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const L = require('../sida/logik.js');

const MAPP = path.join(__dirname, 'fixtur', 'kurs');
const las = (n) => JSON.parse(fs.readFileSync(path.join(MAPP, n), 'utf8'));
const D = {
  kurs: las('kurs.json'), struktur: las('struktur.json'), uppgifter: las('uppgifter.json'), tentor: las('tentor.json'),
  karna: las('karna.json'), karta: las('karta.json'), videor: las('videor.json'), kurstext: las('kurstext.json')
};
const I = L.index(D);

test('index: avsnitt, uppgifter i naturlig ordning, tentauppgifter', () => {
  assert.deepStrictEqual(I.avsnittOrdning, ['1.1', '1.2', '2.1', '2.2', '2.3']);
  assert.strictEqual(I.avsnitt['2.2'].kapitel.nr, '2');
  assert.deepStrictEqual(I.avsnitt['2.2'].pos, { y: 0.42 }, 'var på första sidan avsnittet börjar (kort karta-b1x/04)');
  assert.strictEqual(I.avsnitt['1.2'].pos, null, 'utan startposition: inget');
  const st = las('struktur.json'); st.kapitel[1].avsnitt[1].pos = { y: 'mitten' };
  assert.strictEqual(L.index(Object.assign({}, D, { struktur: st })).avsnitt['2.2'].pos, null, 'okänd position: som utan');
  assert.deepStrictEqual(I.uppgifterI('2').map((u) => u.nr), ['2.1', '2.2', '2.3']);
  assert.deepStrictEqual(I.uppgifterIAvsnitt('1.2').map((u) => u.nr), ['1.3', '1.4', 'L1.1', 'L1.2'], 'lektionsuppgifterna efter bokens');
  assert.deepStrictEqual(I.tentauppgifter.map((x) => x.nyckel), ['t-26-01-15-1', 't-26-01-15-2']);
  assert.ok(I.harSida(5)); assert.ok(!I.harSida(8));
  assert.deepStrictEqual(I.rutorPaSida(5).map((r) => r.nr), ['1.3']);
});

test('naturlig sortering', () => {
  assert.deepStrictEqual(['2.10', '2.2', '10.1', '2.1'].sort(L.naturligt), ['2.1', '2.2', '2.10', '10.1']);
});

test('lasHash för alla vyer', () => {
  assert.deepStrictEqual(L.lasHash(''), { vy: 'start' });
  assert.deepStrictEqual(L.lasHash('#start'), { vy: 'start' });
  assert.deepStrictEqual(L.lasHash('#karna'), { vy: 'karna', id: null });
  assert.deepStrictEqual(L.lasHash('#k-M3'), { vy: 'karna', id: 'M3' });
  assert.deepStrictEqual(L.lasHash('#tentor'), { vy: 'tentor' });
  assert.deepStrictEqual(L.lasHash('#t-26-01-15-2'), { vy: 'tenta', tenta: '26-01-15', nr: '2' });
  assert.deepStrictEqual(L.lasHash('#kap-2'), { vy: 'kapitel', nr: '2' });
  assert.deepStrictEqual(L.lasHash('#kap-1/b-skalar'), { vy: 'kapitel', nr: '1' }, 'gamla begreppslänkar går till kapitlet');
  assert.deepStrictEqual(L.lasHash('#a-2.1'), { vy: 'avsnitt', nr: '2.1' });
  assert.deepStrictEqual(L.lasHash('#u-1.4'), { vy: 'uppgift', nr: '1.4' });
  assert.deepStrictEqual(L.lasHash('#sok'), { vy: 'sok' });
  assert.deepStrictEqual(L.lasHash('#nonsens'), { vy: 'start', okand: true }, 'okänd länk: Start, märkt okänd');
});

test('okänd länk (premium 13 dec, fynd 8): slaUpp ger Start märkt okänd när länken inte finns', () => {
  const sla = (h) => L.slaUpp(I, L.lasHash(h));
  assert.deepStrictEqual(sla(''), { vy: 'start' }, 'tom hash ger ingen rad');
  assert.deepStrictEqual(sla('#start'), { vy: 'start' });
  assert.deepStrictEqual(sla('#finns-inte'), { vy: 'start', okand: true });
  for (const h of ['#u-99.9', '#a-9.9', '#kap-9', '#t-26-01-15-9', '#t-99-01-01-1', '#k-M99', '#k-K99']) {
    assert.deepStrictEqual(sla(h), { vy: 'start', okand: true }, h);
  }
  // giltiga länkar, också gamla som översätts, går igenom oförändrade
  for (const h of ['#u-1.4', '#a-2.1', '#kap-1', '#kap-1/b-skalar', '#t-26-01-15-2', '#k-M1', '#k-K1', '#karna', '#regler', '#tentor', '#sok']) {
    assert.deepStrictEqual(sla(h), L.lasHash(h), h);
    assert.ok(!sla(h).okand, h);
  }
  assert.deepStrictEqual(sla('#k-K1'), { vy: 'karna', id: 'M1' });
  // utan Tentakärna (byggs eller saknas) visar en metodlänk Tentakärnans vy, som säger varför
  const U = L.index(Object.assign({}, D, { karna: null }));
  assert.deepStrictEqual(L.slaUpp(U, L.lasHash('#k-M1')), { vy: 'karna', id: 'M1' }, 'utan Tentakärna: metodlänken visar vyn som säger att den byggs');
  assert.deepStrictEqual(L.slaUpp(U, L.lasHash('#karna')), { vy: 'karna', id: null }, 'Tentakärnans tomma vy finns kvar');
});

test('status per avsnitt sätts av användaren', () => {
  let st = {};
  assert.strictEqual(L.statusFor(st, '1.1'), 'ej');
  st = L.sattStatus(st, '1.1', 'osaker', '2026-11-02');
  assert.strictEqual(L.statusFor(st, '1.1'), 'osaker');
  st = L.sattStatus(st, '1.1', 'ej', '2026-11-03');
  assert.strictEqual(L.statusFor(st, '1.1'), 'ej');
  assert.ok(!st.avsnitt['1.1']);
  assert.throws(() => L.sattStatus(st, '1.1', 'konstig', 'x'));
});

test('lösta uppgifter och uppgiftsöverblick med filter', () => {
  let st = {};
  st = L.sattLost(st, '1.1', false, '2026-11-02');
  st = L.sattLost(st, '1.3', true, '2026-11-02');
  st = L.sattLost(st, 't-26-01-15-1', false, '2026-11-02');
  st = L.vaxlaStjarna(st, 'uppgift:2.1', '2026-11-02');
  const alla = L.overblick(I, st, 'alla');
  assert.deepStrictEqual(alla.map((r) => r.titel), ['Kapitel 1', 'Kapitel 2', 'Gamla tentor']);
  const k1 = alla[0];
  assert.strictEqual(k1.sjalv, 1); assert.strictEqual(k1.hjalp, 1); assert.strictEqual(k1.totalt, 6);
  assert.deepStrictEqual(k1.rutor.map((x) => x.status), ['sjalv', 'ej', 'hjalp', 'ej', 'ej', 'ej']);
  assert.deepStrictEqual(L.overblick(I, st, 'ej')[0].rutor.map((x) => x.nr), ['1.2', '1.4', 'L1.1', 'L1.2']);
  assert.deepStrictEqual(L.overblick(I, st, 'hjalp').map((r) => r.rutor.map((x) => x.nr)), [['1.3']]);
  assert.deepStrictEqual(L.overblick(I, st, 'tentor').map((r) => r.titel), ['Gamla tentor']);
  assert.deepStrictEqual(L.overblick(I, st, 'stjarna').map((r) => r.rutor.map((x) => x.nr)), [['2.1']]);
  st = L.taBortLost(st, '1.1');
  assert.strictEqual(L.lost(st, '1.1'), null);
});

test('stjärnor växlar', () => {
  let st = L.vaxlaStjarna({}, 'op:M1', 'd');
  assert.ok(L.harStjarna(st, 'op:M1'));
  st = L.vaxlaStjarna(st, 'op:M1', 'd');
  assert.ok(!L.harStjarna(st, 'op:M1'));
});

test('fortsätt: senast öppnade, annars första avsnittet som inte kan', () => {
  assert.deepStrictEqual(L.fortsatt(I, {}), { hash: '#a-1.1', titel: 'Avsnitt 1.1 · Vektorer och koordinater', ny: true });
  let st = L.sattStatus({}, '1.1', 'kan', 'd');
  assert.strictEqual(L.fortsatt(I, st).hash, '#a-1.2');
  st.aktuellt = '#u-2.1';
  assert.deepStrictEqual(L.fortsatt(I, st), { hash: '#u-2.1', titel: 'Uppgift 2.1 · Gausselimination', ny: false });
});

test('användningslogg: inga dubbletter i rad, högst 500', () => {
  let st = L.loggaVy({}, 'start', '2026-11-02T10:00:00Z');
  st = L.loggaVy(st, 'start', '2026-11-02T10:00:05Z');
  st = L.loggaVy(st, 'karna', '2026-11-02T10:01:00Z');
  assert.deepStrictEqual(st.logg.map((x) => x.vy), ['start', 'karna']);
  for (let i = 0; i < 600; i++) st = L.loggaVy(st, 'v' + i, 't');
  assert.strictEqual(st.logg.length, 500);
});

test('sök hittar avsnitt, operationer, uppgifter och tentauppgifter', () => {
  const ix = L.sokIndex(I);
  const r = L.sok(ix, 'skalärprodukt');
  const grupper = r.map((g) => g.typ);
  assert.ok(grupper.includes('avsnitt')); assert.ok(grupper.includes('metod')); assert.ok(!grupper.includes('begrepp'), 'begrepp finns inte längre');
  assert.ok(L.sok(ix, 'gauss').some((g) => g.traffar.some((t) => t.hash === '#a-2.1')));
  assert.deepStrictEqual(L.sok(ix, ''), []);
  assert.ok(L.sok(ix, 'SKALARPRODUKT').length > 0, 'versaler och å, ä, ö spelar ingen roll');
});

test('uppgiftschatt: reglerna, uppgiften och facit går med, ledtrådar finns', () => {
  const turer = L.uppgiftsFraga(I, { typ: 'bok', nr: '1.4' }, [], 'Hur börjar jag?');
  assert.strictEqual(turer[turer.length - 1].role, 'user');
  const allt = turer.map((t) => t.content).join('\n');
  assert.match(allt, /Testkurs i vektorer och system/);
  assert.match(allt, /Bestäm vinkeln mellan/);
  assert.match(allt, /FACIT/);
  assert.match(allt, /Sats 1\.3/);
  assert.match(allt, /Hur börjar jag\?/);
  assert.match(L.LEDTRAD, /ledtråd/i);
  const t2 = L.uppgiftsFraga(I, { typ: 'tenta', tenta: '26-01-15', nr: '2' }, [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }], 'c');
  assert.strictEqual(t2.length, 3);
  assert.match(t2[0].content, /System med parameter|För vilka/);
  // handskriven lösning skrivs inte av (BESLUT 2026-11-06): chatten räknar själv och kontrollerar mot svaret
  const x = I.tenta[Object.keys(I.tenta).find((k) => k.indexOf('26-01-15') >= 0 && I.tenta[k].u.nr === '2')];
  const spar = [x.u.losning, x.u.svar];
  x.u.losning = null;
  let t3 = L.uppgiftsFraga(I, { typ: 'tenta', tenta: '26-01-15', nr: '2' }, [], 'c')[0].content;
  assert.match(t3, /bara som bild/); assert.match(t3, /kontrollera mot svaret/i);
  x.u.svar = null;
  t3 = L.uppgiftsFraga(I, { typ: 'tenta', tenta: '26-01-15', nr: '2' }, [], 'c')[0].content;
  assert.match(t3, /inte är kontrollerat/);
  x.u.losning = spar[0]; x.u.svar = spar[1];
});

test('frågerutan för ett avsnitt har bokens text och rutor', () => {
  const turer = L.avsnittsFraga(I, '1.2', [], 'Vad är skalärprodukt?');
  const allt = turer.map((t) => t.content).join('\n');
  assert.match(allt, /Definition 1\.2/);
  assert.match(allt, /\[s\. 4\]/);
});

test('samtal sparas med högst 40 meddelanden och börjar med användaren', () => {
  const m = [];
  for (let i = 0; i < 45; i++) m.push({ role: i % 2 ? 'assistant' : 'user', content: 'x' + i });
  const d = L.samtalDok(m, 'd');
  assert.ok(d.meddelanden.length <= 40);
  assert.strictEqual(d.meddelanden[0].role, 'user');
});

test('videor till ett avsnitt, bara verifierade tider', () => {
  const v = L.videorFor(I, '1.2');
  assert.strictEqual(v.length, 1);
  assert.deepStrictEqual(v[0].nedslag.map((n) => n.tid), ['1:30']);
  assert.strictEqual(L.ytLank('abc', '1:30'), 'https://www.youtube.com/watch?v=abc&t=90');
});

/* ---------- Funktioner från 1MA350 som ska med (docs/FUNKTIONER.md) ---------- */

test('hjälp markeras första gången och syns sedan', () => {
  let st = {};
  assert.ok(!L.hjalpTagen(st, '1.4'));
  st = L.markeraHjalp(st, '1.4', '2026-11-02');
  st = L.markeraHjalp(st, '1.4', '2026-11-05');
  assert.ok(L.hjalpTagen(st, '1.4'));
  assert.strictEqual(st.hjalp['1.4'], '2026-11-02', 'första datumet gäller');
  assert.ok(!L.hjalpTagen(st, '1.3'));
});

test('övningslägen i exemplet: hur många steg som syns', () => {
  assert.strictEqual(L.synligaSteg(4, 'visa', 1), 1);
  assert.strictEqual(L.synligaSteg(4, 'visa', 9), 4);
  assert.strictEqual(L.synligaSteg(4, 1, 0), 3, 'sista steget dolt');
  assert.strictEqual(L.synligaSteg(4, 2, 0), 2);
  assert.strictEqual(L.synligaSteg(4, 2, 1), 3);
  assert.strictEqual(L.synligaSteg(4, 3, 0), 0, 'hela dolt');
  assert.strictEqual(L.synligaSteg(2, 2, 0), 0);
  assert.strictEqual(L.synligaSteg(4, 3, 9), 4);
});

test('grannar: föregående och nästa uppgift i avsnittet och på tentan', () => {
  assert.deepStrictEqual(L.grannar(I, '1.3'), { fore: null, efter: '1.4' });
  assert.deepStrictEqual(L.grannar(I, '1.4'), { fore: '1.3', efter: null });
  assert.deepStrictEqual(L.grannar(I, '2.3'), { fore: null, efter: null });
  assert.deepStrictEqual(L.tentaGrannar(I, '26-01-15', '1'), { fore: null, efter: '2' });
  assert.deepStrictEqual(L.tentaGrannar(I, '26-01-15', '2'), { fore: '1', efter: null });
});

test('videolistan till chatten och raden "I svaret"', () => {
  const v = L.videoLista(I, '1.2');
  assert.deepStrictEqual(v.map((x) => x.etikett), ['V1']);
  assert.match(L.avsnittsFraga(I, '1.2', [], 'x')[0].content, /V1: Skalärprodukt och vinklar/);
  const k = L.kallor(I, 'Se Sats 1.3 (s. 5) och s. 5 igen, s. 8 och video V1 1:30. Även video V1 5:00 och video V7.', v);
  assert.deepStrictEqual(k, [
    { typ: 'sida', sida: 5 },
    { typ: 'video', id: 'testvid0001', titel: 'Skalärprodukt och vinklar', etikett: 'V1', tid: '1:30' },
    { typ: 'video', id: 'testvid0001', titel: 'Skalärprodukt och vinklar', etikett: 'V1', tid: null }
  ], 's. 8 saknar bild, 5:00 är overifierad, V7 finns inte');
  assert.deepStrictEqual(L.kallor(I, '', v), []);
});

test('sök i kursbokens text sida för sida', () => {
  const ix = L.sokIndex(I);
  const g = L.sok(ix, 'koordinatvis').filter((x) => x.typ === 'text')[0];
  assert.ok(g, 'träff i bokens text');
  assert.strictEqual(g.traffar[0].sida, 2);
  assert.strictEqual(g.traffar[0].hash, '#a-1.1');
  assert.match(g.traffar[0].utdrag, /koordinatvis/);
  assert.ok(g.traffar[0].utdrag.length <= 220);
  assert.strictEqual(L.SOKRUBRIK.text, 'Kursbokens text');
});

test('stjärnmärkt av alla slag, för Start', () => {
  let st = {};
  st = L.vaxlaStjarna(st, 'op:M1', 'd'); st = L.vaxlaStjarna(st, 'sida:5', 'd'); st = L.vaxlaStjarna(st, 'uppgift:1.3', 'd'); st = L.vaxlaStjarna(st, 'op:FINNS-EJ', 'd');
  const g = L.stjarnmarkt(I, st);
  assert.deepStrictEqual(g.map((x) => x.typ), ['metod', 'sida']);
  assert.strictEqual(g[0].poster[0].hash, '#k-M1');
  assert.strictEqual(g[1].poster[0].sida, 5);
  assert.deepStrictEqual(L.stjarnmarkt(I, {}), []);
});

test('att repetera: osäkra avsnitt i kursens ordning', () => {
  let st = {};
  st = L.sattStatus(st, '2.1', 'osaker', '2026-11-02');
  st = L.sattStatus(st, '1.2', 'osaker', '2026-11-01');
  st = L.sattStatus(st, '1.1', 'kan', '2026-11-01');
  assert.deepStrictEqual(L.osakra(I, st).map((x) => x.nr), ['1.2', '2.1']);
});

test('menyn: kapitlens räkning och vilket kapitel som är öppet', () => {
  let st = L.sattStatus({}, '1.1', 'kan', 'd');
  assert.deepStrictEqual(L.kapitelRakning(I, st, '1'), { kan: 1, totalt: 2 });
  assert.deepStrictEqual(L.kapitelRakning(I, st, '2'), { kan: 0, totalt: 2 }, 'extra-avsnitt räknas inte');
  assert.strictEqual(L.oppetKapitel(null, '2'), '2');
  assert.strictEqual(L.oppetKapitel('1', '2'), '1');
  assert.strictEqual(L.vaxlaKapitel('1', '1'), '');
  assert.strictEqual(L.vaxlaKapitel('', '1'), '1');
});

test('index tål att valfria filer saknas', () => {
  const J = L.index({ kurs: { namn: 'X' }, struktur: { kapitel: [{ nr: '1', titel: 'A', avsnitt: [{ nr: '1.1', titel: 'B' }] }] }, uppgifter: {} });
  assert.deepStrictEqual(J.metodOrdning, []); assert.deepStrictEqual(J.tentauppgifter, []); assert.deepStrictEqual(J.sidor, []);
  assert.ok(L.fortsatt(J, {}));
  assert.deepStrictEqual(L.overblick(J, {}, 'alla'), []);
  assert.deepStrictEqual(L.videoLista(J, '1.1'), []);
  assert.ok(L.sok(L.sokIndex(J), 'B').length);
  assert.ok(L.avsnittsFraga(J, '1.1', [], 'x')[0].content.length > 0);
});

/* ---------- Adams val 2026-11-02 ---------- */

test('flikarna för tentor visas bara när kursen har dem', () => {
  assert.deepStrictEqual(L.flikar(I), { karna: true, tentor: true, karnaByggs: false });
  const J = L.index({ kurs: {}, struktur: D.struktur, uppgifter: D.uppgifter });
  assert.deepStrictEqual(L.flikar(J), { karna: false, tentor: false, karnaByggs: false });
  const K = L.index({ kurs: {}, struktur: D.struktur, uppgifter: D.uppgifter, tentor: D.tentor });
  assert.deepStrictEqual(L.flikar(K), { karna: false, tentor: true, karnaByggs: true }, 'tentor finns men kärnan är inte byggd: grå i menyn, inget flyttar sig');
});

test('lektionsuppgifter: egna grupper under bokens, grannar inom gruppen', () => {
  const D2 = Object.assign({}, D, { uppgifter: Object.assign({}, D.uppgifter, {
    'L1.1': { avsnitt: '1.2', samling: 'Lektion 1', text: 'a', kontroll: {} },
    'L1.2': { avsnitt: '1.2', samling: 'Lektion 1', text: 'b', kontroll: {} } }) });
  const J = L.index(D2);
  assert.deepStrictEqual(J.samlingarI('1.2').map((g) => [g.namn, g.uppgifter.map((u) => u.nr)]), [['Boken', ['1.3', '1.4']], ['Lektion 1', ['L1.1', 'L1.2']]]);
  assert.deepStrictEqual(J.samlingarI('1.1').map((g) => g.namn), ['Boken']);
  assert.deepStrictEqual(L.grannar(J, '1.4'), { fore: '1.3', efter: null }, 'boken och lektionen är olika grupper');
  assert.deepStrictEqual(L.grannar(J, 'L1.1'), { fore: null, efter: 'L1.2' });
  assert.strictEqual(J.uppgifter['L1.1'].samling, 'Lektion 1');
  assert.strictEqual(J.uppgifter['1.3'].samling, null);
  assert.strictEqual(L.overblick(J, {}, 'alla')[0].totalt, 6, 'lektionsuppgifterna räknas i kapitlet');
});

test('tillbaka: föregående vyer, inga dubbletter, högst 50', () => {
  let s = [];
  s = L.tillbakaLagg(s, '#start', '#a-1.2');
  s = L.tillbakaLagg(s, '#a-1.2', '#a-1.2');
  assert.deepStrictEqual(s, ['#start']);
  s = L.tillbakaLagg(s, '#a-1.2', '#u-1.3');
  assert.deepStrictEqual(s, ['#start', '#a-1.2']);
  for (let i = 0; i < 80; i++) s = L.tillbakaLagg(s, '#u-' + i, '#x');
  assert.strictEqual(s.length, 50);
  assert.strictEqual(L.hashTitel(I, '#start'), 'Start');
  assert.strictEqual(L.hashTitel(I, '#karna'), 'Tentakärnan');
  assert.strictEqual(L.hashTitel(I, '#sok'), 'Sök');
});

/* ---------- Bygget pågår (Adam 2026-11-03) ---------- */

test('uppgift och tenta som inte är inlästa', () => {
  const E = JSON.parse(JSON.stringify(D));
  E.uppgifter['1.4'].inlast = false;
  E.tentor.tentor.push({ id: '25-08-20', datum: '2025-08-20', inlast: false, uppgifter: [], original: { uppgift: ['tentor/25-08-20/u-1.webp'], losning: [] } });
  const J = L.index(E);
  assert.strictEqual(J.uppgifter['1.4'].inlast, false);
  assert.strictEqual(J.uppgifter['1.3'].inlast, true, 'utan fältet räknas uppgiften som inläst');
  assert.strictEqual(J.tentor.length, 2);
  assert.deepStrictEqual(J.tentauppgifter.map((x) => x.nyckel), ['t-26-01-15-1', 't-26-01-15-2'], 'oläst tenta har inga uppgifter än');
});

test('påfyllning ur databasen: samma id:n, inget byter plats', () => {
  const E = JSON.parse(JSON.stringify(D));
  E.uppgifter['1.4'].inlast = false; E.uppgifter['1.4'].text = 'trasig';
  E.tentor.tentor.push({ id: '25-08-20', datum: '2025-08-20', inlast: false, uppgifter: [] });
  const fore = Object.keys(E.uppgifter);
  const ny = L.fyllPa(E, [
    { id: 'uppgifter-kap1', data: { typ: 'uppgifter', uppgifter: { '1.4': { avsnitt: '1.2', sida: 6, text: 'Bestäm vinkeln.', svar: '45°', facit: null } } } },
    { id: 'tenta-25-08-20', data: { typ: 'tenta', tenta: { id: '25-08-20', datum: '2025-08-20', uppgifter: [{ nr: 1, text: 'x', poang: 5, avsnitt: ['1.2'] }] } } },
    { id: 'okant', data: { typ: 'något annat' } },
  ]);
  assert.strictEqual(E.uppgifter['1.4'].text, 'trasig', 'originalet ändras inte');
  assert.strictEqual(ny.uppgifter['1.4'].text, 'Bestäm vinkeln.');
  assert.strictEqual(ny.uppgifter['1.4'].inlast, true);
  assert.deepStrictEqual(ny.uppgifter['1.4'].pos, E.uppgifter['1.4'].pos, 'positionen på sidan ligger kvar');
  assert.deepStrictEqual(Object.keys(ny.uppgifter), fore);
  assert.deepStrictEqual(ny.tentor.tentor.map((t) => t.id), ['26-01-15', '25-08-20'], 'tentan stannar på sin plats');
  assert.strictEqual(ny.tentor.tentor[1].inlast, true);
  assert.strictEqual(ny.tentor.tentor[1].uppgifter.length, 1);
  const J = L.index(ny);
  assert.ok(J.tenta['t-25-08-20-1']);
  const K = L.fyllPa(E, [{ id: 'karna', data: { typ: 'karna', karna: { grupper: [{ rubrik: 'G', metoder: ['M9'] }], metoder: [{ id: 'M9', namn: 'Ny', avsnitt: ['1.2'], tentor: [] }], regler: [] } } }]);
  assert.strictEqual(L.index(K).metoder.M9.namn, 'Ny', 'Tentakärnan fylls på ur databasen');
  assert.strictEqual(L.flikar(L.index(K)).karna, true);
  assert.deepStrictEqual(L.fyllPa(E, []), E, 'inga dokument: oförändrat');
});

test('raden överst under bygget', () => {
  assert.strictEqual(L.byggrad(null), null);
  assert.strictEqual(L.byggrad({ klar: true, kapitel: [5, 5] }), null);
  const r = L.byggrad({ kapitel: [1, 5], tentor: [3, 13], blad: [0, 8] });
  assert.strictEqual(r.rubrik, 'Kursen är delvis inläst.', 'inget bygge pågår: säger inte att något läses in (kort 6.7/06)');
  assert.strictEqual(r.text, 'Det som är inläst går att använda.');
  assert.strictEqual(r.pagar, false);
  assert.strictEqual(r.detalj, '1 av 5 kapitel inlästa · 3 av 13 tentor · 0 av 8 blad', 'räknar klara kapitel, inte nästa');
  assert.strictEqual(r.andel, (1 + 3 + 0) / (5 + 13 + 8));
  assert.strictEqual(L.byggrad({ kapitel: [5, 5], tentor: [0, 0] }).detalj, 'Kapitlen klara', 'inga tentor: nämns inte');
  assert.strictEqual(L.byggrad({ kapitel: [0, 0], tentor: [2, 4] }).detalj, '2 av 4 tentor');
  assert.ok(!/\b(jag|mig)\b/i.test(JSON.stringify(r)));
});

/* ---------- Tentakärnans överblick (BESLUT 2026-11-07) ---------- */
const IDAG = new Date(2026, 10, 3);
const T7 = ['20-03-16', '21-01-08', '22-01-12', '23-08-15', '24-01-05', '25-03-17', '25-10-23'];

test('tentaVikter: nyare tentor väger mer (BESLUT 2026-11-03)', () => {
  const v = L.tentaVikter(T7, IDAG);
  assert.ok(Math.abs(L.tentaVikter(['24-11-03'], IDAG, { senaste: 0 })['24-11-03'] - 0.5) < 0.01, 'halveras på två år');
  assert.ok(['21-01-08', '22-01-12', '23-08-15', '24-01-05', '25-03-17', '25-10-23'].slice(-5).every((t) => v[t] >= 0.6), 'golv för de fem senaste');
  assert.ok(v['20-03-16'] < 0.15 && v['21-01-08'] < 0.6);
  assert.ok(v['25-10-23'] > v['24-01-05']);
  assert.strictEqual(L.tentaVikter(['okänd'], IDAG).okänd, 0.6, 'id utan datum: golvet som reserv');
  const d = L.tentaVikter(['a', 'b'], IDAG, { senaste: 0, datum: { a: '2026-11-03', b: '2024-11-03' } });
  assert.ok(d.a === 1 && Math.abs(d.b - 0.5) < 0.01, 'fältet datum går före id:t');
});

function karnaKurs() {
  const tentor = T7.map((id) => ({ id, uppgifter: [{ nr: 1 }, { nr: 2 }] }));
  // En tentauppgift är tentans id (uppgift 1) eller [id, nr].
  const metod = (id, avs, ts, steg) => ({ id, namn: id, avsnitt: avs, tentor: ts.map((t) => (Array.isArray(t) ? { tenta: t[0], nr: t[1] } : { tenta: t, nr: '1' })), steg });
  return L.index({
    struktur: { kapitel: [{ nr: '1', avsnitt: [{ nr: '1.1' }] }, { nr: '2', avsnitt: [{ nr: '2.1' }] }] },
    tentor: { tentor },
    karna: {
      grupper: [{ rubrik: 'Ett', metoder: ['M1', 'M2'] }, { rubrik: 'Två', metoder: ['M3', 'M4'] }],
      metoder: [
        metod('M1', ['1.1'], ['20-03-16', '21-01-08', '22-01-12'], ['s']),
        metod('M2', ['1.1'], ['24-01-05', '25-10-23', ['25-10-23', '2']]), // två uppgifter ur samma tenta
        metod('M3', ['2.1'], ['25-10-23', '25-03-17', '23-08-15']),
        metod('M4', [], [])
      ]
    }
  });
}

test('metodVikter: summa över olika tentor, antal och senaste', () => {
  const J = karnaKurs(), tv = L.tentaVikter(T7, IDAG), v = L.metodVikter(J, IDAG);
  assert.ok(Math.abs(v.M2.vikt - (tv['24-01-05'] + tv['25-10-23'])) < 1e-9, 'samma tenta räknas en gång');
  assert.deepStrictEqual([v.M2.antal, v.M2.senast], [2, '25-10-23']);
  assert.deepStrictEqual([v.M4.vikt, v.M4.antal, v.M4.senast], [0, 0, null]);
  assert.ok(v.M3.andel === 1 && v.M4.andel === 0, 'andel av den tyngsta, för stapeln');
});

test('karnaLista: efter vikt och per ämne', () => {
  const J = karnaKurs(), v = L.metodVikter(J, IDAG);
  const a = L.karnaLista(J, v, 'vikt');
  assert.strictEqual(a.length, 1); assert.strictEqual(a[0].rubrik, null);
  assert.deepStrictEqual(a[0].metoder, ['M3', 'M2', 'M1', 'M4']);
  const b = L.karnaLista(J, v, 'amne');
  assert.deepStrictEqual(b.map((g) => [g.rubrik, g.metoder]), [['Ett', ['M2', 'M1']], ['Två', ['M3', 'M4']]]);
  assert.deepStrictEqual(L.karnaLista(J, v, 'okänt'), a, 'okänt val: efter vikt');
});

test('metodGrannar: föregående, nästa och plats i vald ordning (pluggvy 07)', () => {
  const J = karnaKurs(), v = L.metodVikter(J, IDAG);
  assert.deepStrictEqual(L.metodGrannar(J, v, 'vikt', 'M2'), { fore: 'M3', nasta: 'M1', plats: 2, antal: 4 });
  assert.deepStrictEqual(L.metodGrannar(J, v, 'amne', 'M1'), { fore: 'M2', nasta: 'M3', plats: 2, antal: 4 }, 'per ämne: över gruppgränsen');
  assert.deepStrictEqual(L.metodGrannar(J, v, 'vikt', 'M3'), { fore: null, nasta: 'M2', plats: 1, antal: 4 }, 'första: ingen föregående');
  assert.deepStrictEqual(L.metodGrannar(J, v, 'vikt', 'M4'), { fore: 'M1', nasta: null, plats: 4, antal: 4 }, 'sista: ingen nästa');
  assert.deepStrictEqual(L.metodGrannar(J, v, 'amne', 'M2'), { fore: null, nasta: 'M1', plats: 1, antal: 4 });
  assert.deepStrictEqual(L.metodGrannar(J, v, 'amne', 'M4'), { fore: 'M3', nasta: null, plats: 4, antal: 4 });
  assert.strictEqual(L.metodGrannar(J, v, 'vikt', 'M9'), null, 'okänd metod');
});

test('metodFlikar: flikarna i ordning med antal (pluggvy 07)', () => {
  const J = karnaKurs();
  J.metoder.M1.ova = ['1.2', '1.4'];
  J.rutor = [{ typ: 'Sats', nr: '1.1', avsnitt: '1.1' }, { typ: 'Exempel', nr: '1.2', avsnitt: '1.1' }, { typ: 'Sats', nr: '2.1', avsnitt: '2.1' }];
  const f = L.metodFlikar(J, J.metoder.M1);
  assert.deepStrictEqual(f.map((x) => x.id), ['steg', 'las', 'titta', 'ova', 'tenta']);
  assert.deepStrictEqual(f.map((x) => x.namn), ['Steg', 'Läs', 'Titta', 'Öva', 'Tenta']);
  assert.deepStrictEqual(f.map((x) => x.antal), [1, 2, 0, 2, 3]);
  assert.deepStrictEqual(L.metodFlikar(J, J.metoder.M4).map((x) => x.antal), [0, 0, 0, 0, 0], 'tom metod');
});

test('metodKapitel och metodInlast', () => {
  const J = karnaKurs();
  assert.strictEqual(L.metodKapitel(J, J.metoder.M3), '2');
  assert.strictEqual(L.metodKapitel(J, J.metoder.M4), null);
  assert.ok(L.metodInlast(J.metoder.M1) && !L.metodInlast(J.metoder.M2));
});

/* ---------- Videoförslag (6.3) ---------- */
const FV = (id, extra) => Object.assign({ id, titel: 'Förslag ' + id, kanal: 'Kanal', avsnitt: ['2.1'], skal: 'Passar.', langd: '12:40', kalla: 'webb', foreslagen: '2026-11-25T10:00:00Z' }, extra || {});
const VDOC = (v, id) => ({ id: id || 'videor-kap2', data: { typ: 'videor', kapitel: '2', sokt: '2026-11-25T10:00:00Z', videor: v, tomma: [] } });

test('fyllPa videor: förslag läggs till, inbyggda rörs inte, läget ur beslut, samma id blir en', () => {
  const E = JSON.parse(JSON.stringify(D));
  const fore = JSON.stringify(E.videor);
  const ny = L.fyllPa(E, [VDOC([FV('forslag0001'), FV('forslag0002'), FV('testvid0002', { titel: 'Ändrad' }), FV('forslag0001')])], { forslag0002: { lage: 'godkand', t: 'x' } });
  assert.strictEqual(JSON.stringify(E.videor), fore, 'originalet ändras inte');
  const ids = ny.videor.videor.map((v) => v.id);
  assert.deepStrictEqual(ids, ['testvid0001', 'testvid0002', 'forslag0001', 'forslag0002'], 'inbyggda först, dubbletter blir en');
  assert.strictEqual(ny.videor.videor[1].titel, 'Gausselimination', 'inbyggd video rörs aldrig');
  assert.ok(!ny.videor.videor[1].forslag);
  assert.strictEqual(ny.videor.videor[2].forslag, true);
  assert.strictEqual(ny.videor.videor[2].lage, 'forslag');
  assert.strictEqual(ny.videor.videor[3].lage, 'godkand');
  const G = JSON.parse(JSON.stringify(D)); delete G.videor;
  assert.deepStrictEqual(L.fyllPa(G, [VDOC([FV('forslag0001')])]).videor.videor.map((v) => v.id), ['forslag0001'], 'saknas videor skapas de');
  assert.deepStrictEqual(L.fyllPa(E, [], { forslag0001: { lage: 'godkand' } }), E, 'utan docs ändras inget');
  assert.deepStrictEqual(L.fyllPa(E, undefined, { forslag0001: { lage: 'godkand' } }), E);
});

test('videorFor och forslagFor: förslag syns bara när de är godkända', () => {
  const E = JSON.parse(JSON.stringify(D));
  const docs = [VDOC([FV('forslag0001'), FV('forslag0002'), FV('forslag0003'), FV('forslag0004', { avsnitt: ['2.2'], langd: undefined })])];
  const J = (b) => L.index(L.fyllPa(E, docs, b));
  let i = J({});
  assert.deepStrictEqual(L.videorFor(i, '2.1').map((v) => v.id), ['testvid0002'], 'obesvarade förslag syns inte som videor');
  assert.deepStrictEqual(L.forslagFor(i, '2.1').map((v) => v.id), ['forslag0001', 'forslag0002', 'forslag0003'], 'i den ordning de står');
  assert.deepStrictEqual(L.forslagFor(i, '2.1')[0], { id: 'forslag0001', titel: 'Förslag forslag0001', kanal: 'Kanal', langd: '12:40', skal: 'Passar.' });
  i = J({ forslag0001: { lage: 'godkand', t: 'x' }, forslag0002: { lage: 'borttagen', t: 'x' } });
  const v = L.videorFor(i, '2.1');
  assert.deepStrictEqual(v.map((x) => x.id), ['testvid0002', 'forslag0001']);
  assert.strictEqual(v[1].okontrollerad, true); assert.strictEqual(v[1].kanal, 'Kanal'); assert.deepStrictEqual(v[1].nedslag, []);
  assert.ok(!v[0].okontrollerad, 'inbyggda är kontrollerade');
  assert.deepStrictEqual(L.forslagFor(i, '2.1').map((x) => x.id), ['forslag0003'], 'bara läget forslag');
  assert.deepStrictEqual(L.forslagFor(i, '1.1'), []);
  assert.deepStrictEqual(L.videoLista(i, '2.1').map((x) => x.id), ['testvid0002', 'forslag0001'], 'chatten får bara hänvisa till godkända');
});

test('fyllPa videor: tomma_skal slås ihop per avsnitt och kontrollerad/kanal_osaker följer med', () => {
  const E = JSON.parse(JSON.stringify(D));
  const doc2 = { id: 'videor-kap3', data: { typ: 'videor', kapitel: '3', videor: [], tomma: ['3.6'], tomma_skal: { '3.6': 'Saknas.' } } };
  const doc1 = VDOC([FV('forslag0001', { kontrollerad: true }), FV('forslag0002', { kanal_osaker: true })]);
  doc1.data.tomma_skal = { '2.9': 'Annat skäl.' };
  const ny = L.fyllPa(E, [doc1, doc2]);
  assert.deepStrictEqual(ny.videor.tomma_skal, { '2.9': 'Annat skäl.', '3.6': 'Saknas.' });
  assert.strictEqual(ny.videor.videor[2].kontrollerad, true);
  assert.strictEqual(ny.videor.videor[3].kanal_osaker, true);
  assert.deepStrictEqual(L.fyllPa(E, [VDOC([])]).videor.tomma_skal || {}, {}, 'utan skäl ingen karta med innehåll');
});

test('tomtSkal: skälet för ett tomt avsnitt, annars null', () => {
  const E = JSON.parse(JSON.stringify(D));
  const doc = VDOC([FV('forslag0001', { avsnitt: ['2.2'] }), FV('forslag0002', { avsnitt: ['2.3'] })]);
  doc.data.tomma_skal = { '2.1': 'Inget om detta.', '2.2': 'Skäl trots förslag.', '2.3': 'Skäl, godkänd.', '2.4': 'Skäl, borttagen.', '2.5': '' };
  const J = (b) => L.index(L.fyllPa(E, [doc], b));
  let i = J({});
  assert.strictEqual(L.tomtSkal(i, '2.4'), 'Skäl, borttagen.');
  assert.strictEqual(L.tomtSkal(i, '2.2'), null, 'obesvarat förslag finns: inget skäl');
  assert.strictEqual(L.tomtSkal(i, '2.7'), null, 'inget skäl sparat');
  assert.strictEqual(L.tomtSkal(i, '2.5'), null, 'tomt skäl');
  i = J({ forslag0002: { lage: 'godkand', t: 'x' } });
  assert.strictEqual(L.tomtSkal(i, '2.3'), null, 'godkänd video finns');
  i = J({ forslag0001: { lage: 'borttagen', t: 'x' } });
  assert.strictEqual(L.tomtSkal(i, '2.2'), 'Skäl trots förslag.', 'borttaget förslag räknas inte');
  assert.strictEqual(L.tomtSkal(L.index(D), '2.1'), null, 'avsnitt med inbyggd video');
  assert.strictEqual(L.tomtSkal(L.index(E), '9.9'), null, 'index utan tomma_skal');
});

test('forslagFor och videorFor tar med kontrollerad och kanal_osaker', () => {
  const E = JSON.parse(JSON.stringify(D));
  const docs = [VDOC([FV('forslag0001', { kontrollerad: true }), FV('forslag0002', { kanal_osaker: true }), FV('forslag0003')])];
  const i = L.index(L.fyllPa(E, docs, { forslag0001: { lage: 'godkand' }, forslag0002: { lage: 'godkand' } }));
  const v = L.videorFor(i, '2.1');
  assert.strictEqual(v[1].kontrollerad, true); assert.ok(!v[1].okontrollerad, 'kontrollerat är inte okontrollerat');
  assert.strictEqual(v[2].kanal_osaker, true); assert.strictEqual(v[2].okontrollerad, true);
  const j = L.index(L.fyllPa(E, docs, {}));
  const f = L.forslagFor(j, '2.1');
  assert.strictEqual(f[0].kontrollerad, true); assert.ok(!f[0].kanal_osaker);
  assert.strictEqual(f[1].kanal_osaker, true); assert.ok(!f[1].kontrollerad);
  assert.ok(!('kontrollerad' in f[2]) && !('kanal_osaker' in f[2]), 'utan flaggor som i dag');
});

test('sokIndex tar inte med förslag som inte är godkända', () => {
  const E = JSON.parse(JSON.stringify(D));
  const docs = [VDOC([FV('forslag0001', { titel: 'Alfa förslag' }), FV('forslag0002', { titel: 'Beta förslag' }), FV('forslag0003', { titel: 'Gamma förslag' })])];
  const t = (b) => L.sokIndex(L.index(L.fyllPa(E, docs, b))).filter((x) => x.typ === 'video').map((x) => x.titel);
  assert.deepStrictEqual(t({}), ['Skalärprodukt och vinklar', 'Gausselimination']);
  assert.deepStrictEqual(t({ forslag0002: { lage: 'godkand' }, forslag0003: { lage: 'borttagen' } }), ['Skalärprodukt och vinklar', 'Gausselimination', 'Beta förslag']);
});

test('nyttBeslut: ny kopia, Ångra sätter forslag, sok oförändrat', () => {
  const doc = { beslut: { a: { lage: 'godkand', t: '1' } }, sok: { '2': 'x' } };
  const n = L.nyttBeslut(doc, 'b', 'borttagen', 't2');
  assert.deepStrictEqual(n, { beslut: { a: { lage: 'godkand', t: '1' }, b: { lage: 'borttagen', t: 't2' } }, sok: { '2': 'x' } });
  assert.deepStrictEqual(doc.beslut, { a: { lage: 'godkand', t: '1' } }, 'originalet ändras inte');
  assert.deepStrictEqual(L.nyttBeslut(n, 'a', 'forslag', 't3').beslut.a, { lage: 'forslag', t: 't3' });
  assert.deepStrictEqual(L.nyttBeslut(undefined, 'a', 'godkand', 't'), { beslut: { a: { lage: 'godkand', t: 't' } }, sok: {} });
  assert.deepStrictEqual(L.nyttBeslut({}, 'a', 'godkand', 't'), { beslut: { a: { lage: 'godkand', t: 't' } }, sok: {} });
});

test('sokPagar: fyra fall', () => {
  const nu = Date.parse('2026-11-25T12:00:00Z'), min = (m) => new Date(nu - m * 60000).toISOString();
  assert.strictEqual(L.sokPagar({ sok: {} }, null, '2', nu), false, 'ingen sökning');
  assert.strictEqual(L.sokPagar(undefined, null, '2', nu), false);
  assert.strictEqual(L.sokPagar({ sok: { '2': min(5) } }, null, '2', nu), true, 'pågår, inget kapiteldokument');
  assert.strictEqual(L.sokPagar({ sok: { '2': min(5) } }, { sokt: min(60) }, '2', nu), true, 'pågår, gammal körning ligger kvar');
  assert.strictEqual(L.sokPagar({ sok: { '2': min(31) } }, null, '2', nu), false, 'äldre än 30 minuter');
  assert.strictEqual(L.sokPagar({ sok: { '2': min(10) } }, { sokt: min(2) }, '2', nu), false, 'klar: sokt är nyare');
  assert.strictEqual(L.sokPagar({ sok: { '3': min(5) } }, null, '2', nu), false, 'annat kapitel');
});

test('kanalText: tom och "okänd" visas inte', () => {
  assert.strictEqual(L.kanalText('3Blue1Brown'), '3Blue1Brown');
  assert.strictEqual(L.kanalText(' Kanal '), 'Kanal');
  assert.strictEqual(L.kanalText(''), '');
  assert.strictEqual(L.kanalText(undefined), '');
  assert.strictEqual(L.kanalText('okänd'), '');
  assert.strictEqual(L.kanalText(' Okänd '), '');
});

test('skalText: kanal och längd upprepas inte, "Tar upp" i stället för "Titeln tar upp"', () => {
  assert.strictEqual(L.skalText({ kanal: 'Jeffrey Chasnov', skal: 'Jeffrey Chasnov, 8:28. Titeln tar upp system, linear, differential, equations.' }), 'Tar upp system, linear, differential, equations.');
  assert.strictEqual(L.skalText({ kanal: 'Let there be math', skal: 'Let there be math, 7:13. Titeln tar upp system. Kanalen har godkända videor förut.' }), 'Tar upp system. Kanalen har godkända videor förut.');
  assert.strictEqual(L.skalText({ kanal: 'K', skal: 'K. Titeln tar upp baser.' }), 'Tar upp baser.', 'utan längd');
  assert.strictEqual(L.skalText({ kanal: 'K', skal: 'K, 12:40.' }), '', 'bara kanal och längd: inget skäl');
  assert.strictEqual(L.skalText({ kanal: 'K', skal: 'Ur kursens spellista (K), 1:02:03.' }), 'Ur kursens spellista.');
  assert.strictEqual(L.skalText({ kanal: 'K', skal: 'Tar upp baser.' }), 'Tar upp baser.', 'nytt format orört');
  assert.strictEqual(L.skalText({ kanal: 'K', skal: 'En bra genomgång av K-teori.' }), 'En bra genomgång av K-teori.', 'annat skäl orört');
  assert.strictEqual(L.skalText({ kanal: 'A+B (x)', skal: 'A+B (x), 3:00. Titeln tar upp y.' }), 'Tar upp y.', 'specialtecken i kanalnamnet');
  assert.strictEqual(L.skalText({}), '');
});

test('sokSteg: läget som körningen skriver i portal/videosok', () => {
  const st = '2026-11-29T12:00:00.000Z';
  assert.strictEqual(L.sokSteg(null, '2', st), 0, 'inget skrivet än: startar körningen');
  assert.strictEqual(L.sokSteg({ kap: '2', start: st, steg: 'soker' }, '2', st), 1, 'söker');
  assert.strictEqual(L.sokSteg({ kap: '2', start: st, steg: 'soker' }, 2, st), 1, 'kapitel som tal');
  assert.strictEqual(L.sokSteg({ kap: '2', start: 'gammal', steg: 'soker' }, '2', st), 0, 'förra sökningens läge räknas inte');
  assert.strictEqual(L.sokSteg({ kap: '3', start: st, steg: 'soker' }, '2', st), 0, 'annat kapitel');
});

test('sokUtfall: pågår, klar, avbruten, fel', () => {
  const nu = Date.parse('2026-11-25T12:00:00Z'), min = (m) => new Date(nu - m * 60000).toISOString(), st = min(2);
  assert.strictEqual(L.sokUtfall({ sok: { '2': st } }, null, '2', st, nu), 'pagar');
  assert.strictEqual(L.sokUtfall({ sok: { '2': st } }, { sokt: min(60) }, '2', st, nu), 'pagar', 'gammal körning');
  assert.strictEqual(L.sokUtfall({ sok: { '2': st } }, { sokt: min(1) }, '2', st, nu), 'klar');
  assert.strictEqual(L.sokUtfall({ sok: {} }, null, '2', st, nu), 'avbruten', 'sok rensad = ångrad');
  assert.strictEqual(L.sokUtfall({ sok: { '2': min(1) } }, null, '2', st, nu), 'avbruten', 'en nyare sökning ersatte den');
  assert.strictEqual(L.sokUtfall({ sok: { '2': min(31) } }, null, '2', min(31), nu), 'fel', 'ingen svar på 30 minuter');
  assert.strictEqual(L.sokUtfall({ sok: { '2': st } }, { sokt: min(1) }, '2', st, nu + 3600000), 'klar', 'klar vinner över tiden');
});

test('forslagIKapitel', () => {
  const E = JSON.parse(JSON.stringify(D));
  const i = L.index(L.fyllPa(E, [VDOC([FV('forslag0001'), FV('forslag0002', { avsnitt: ['2.2'] }), FV('forslag0003', { avsnitt: ['2.3'] })])], { forslag0002: { lage: 'godkand' } }));
  assert.deepStrictEqual(L.forslagIKapitel(i, '2'), [{ id: 'forslag0001', avsnitt: '2.1' }, { id: 'forslag0003', avsnitt: '2.3' }], 'bara obesvarade, i avsnittsordning');
  assert.deepStrictEqual(L.forslagIKapitel(i, '1'), []);
});

test('videoSokKnapp', () => {
  const E = JSON.parse(JSON.stringify(D));
  const i = L.index(L.fyllPa(E, [VDOC([FV('forslag0001'), FV('forslag0002', { avsnitt: ['2.2'] })])], { forslag0002: { lage: 'godkand' } }));
  assert.strictEqual(L.videoSokKnapp(i, '2.1'), 'Fler förslag', 'inbyggd video finns');
  assert.strictEqual(L.videoSokKnapp(i, '2.3'), 'Hitta videor', 'inga videor');
  assert.strictEqual(L.videoSokKnapp(i, '2.2'), 'Fler förslag', 'godkänt förslag');
  const j = L.index(L.fyllPa(E, [VDOC([FV('forslag0001', { avsnitt: ['2.3'] })])], {}));
  assert.strictEqual(L.videoSokKnapp(j, '2.3'), 'Hitta videor', 'obesvarat förslag räknas inte');
});

/* ---------- Bygge per avsnitt (BESLUT 2026-11-30) ---------- */
const alla = (m) => Object.keys(m).sort();

test('inlasta: inget bygge eller klart = allt; ny lista per avsnitt; gammal status per kapitel', () => {
  assert.deepStrictEqual(alla(L.inlasta(I, null)), I.avsnittOrdning, 'inget bygge: allt inläst');
  assert.deepStrictEqual(alla(L.inlasta(I, { klar: true, kapitel: [2, 2] })), I.avsnittOrdning);
  assert.deepStrictEqual(alla(L.inlasta(I, { kapitel: [0, 2], avsnitt: ['2.2'] })), ['2.2'], 'bara listan');
  assert.deepStrictEqual(alla(L.inlasta(I, { kapitel: [1, 2], kapitel_lista: [{ nr: '1', klar: false }, { nr: '2', klar: true }] })), ['2.1', '2.2', '2.3'], 'kapitel_lista avgör vilka kapitel');
  assert.deepStrictEqual(alla(L.inlasta(I, { kapitel: [1, 2] })), ['1.1', '1.2'], 'gammal status utan lista: de första kapitlen');
  assert.deepStrictEqual(alla(L.inlasta(I, { kapitel: [1, 2], avsnitt: ['2.3'] })), ['1.1', '1.2', '2.3'], 'båda');
  assert.strictEqual(L.avsnittOlast(I, { kapitel: [1, 2] }, '2.1'), true);
  assert.strictEqual(L.avsnittOlast(I, { kapitel: [1, 2] }, '1.2'), false);
  assert.strictEqual(L.avsnittOlast(I, null, '2.1'), false);
});

test('kapitelLage och nastaKapitel: valfri ordning', () => {
  const st = { kapitel: [0, 2], avsnitt: ['1.1', '2.2'] };
  assert.deepStrictEqual(L.kapitelLage(I, st, '2'), { inlasta: 1, totalt: 3, saknas: ['2.1', '2.3'] });
  assert.deepStrictEqual(L.kapitelLage(I, null, '2'), { inlasta: 3, totalt: 3, saknas: [] });
  assert.strictEqual(L.kapitelOlast(I, st, '1'), true);
  assert.strictEqual(L.kapitelOlast(I, { kapitel: [1, 2] }, '1'), false);
  assert.strictEqual(L.nastaKapitel(I, st), '1', 'första kapitlet som inte är helt inläst');
  assert.strictEqual(L.nastaKapitel(I, { kapitel: [0, 2], avsnitt: ['1.1', '1.2'] }), '2');
  assert.strictEqual(L.nastaKapitel(I, { klar: true }), null);
  assert.strictEqual(L.nastaKapitel(I, null), null);
  assert.strictEqual(L.nastaKapitel(I, { kapitel: [2, 2], tentor: [1, 4] }), null, 'kapitlen klara, tentor kvar');
});

test('raden överst: halvbyggt kapitel, kön och pausad kö', () => {
  const r = L.byggrad({ kapitel: [1, 2], tentor: [4, 4], avsnitt: ['2.1'] }, I);
  assert.strictEqual(r.detalj, '1 av 2 kapitel inlästa · kapitel 2: 1 av 3 avsnitt · 4 av 4 tentor');
  assert.strictEqual(r.andel, (2 + 1 + 4) / (5 + 4), 'andelen räknas på avsnitt');
  assert.strictEqual(L.byggrad({ kapitel: [1, 2] }, I).detalj, '1 av 2 kapitel inlästa', 'inget avsnitt i kapitlet');
  const ko = { poster: [{ typ: 'avsnitt', nr: '2.2' }, { typ: 'avsnitt', nr: '2.3' }], pagar: { typ: 'avsnitt', nr: '2.1' } };
  const rk = L.byggrad({ kapitel: [1, 2] }, I, ko);
  assert.strictEqual(rk.rubrik, 'Bygger avsnitt 2.1.');
  assert.strictEqual(rk.text, 'Det som är inläst går att använda under tiden.');
  assert.strictEqual(rk.pagar, true);
  assert.strictEqual(rk.detalj, '1 av 2 kapitel inlästa · 2 i kö');
  const rp = L.byggrad({ kapitel: [1, 2] }, I, { poster: [{ typ: 'avsnitt', nr: '2.3' }], pausad: true, fel: { typ: 'avsnitt', nr: '2.2' } });
  assert.strictEqual(rp.detalj, '1 av 2 kapitel inlästa · Kön pausad · 1 i kö');
  assert.strictEqual(rp.pagar, false);
  assert.strictEqual(L.byggrad({ klar: true }, I, Object.assign({}, ko, { pagar: null })), null, 'allt klart, inget pågår: ingen rad');
  assert.strictEqual(L.byggrad({ kapitel: [1, 5], tentor: [3, 13], blad: [0, 8] }).detalj, '1 av 5 kapitel inlästa · 3 av 13 tentor · 0 av 8 blad', 'utan I');
});

test('kön: lägga till, ta bort, tömma', () => {
  const tom = L.koTom();
  assert.deepStrictEqual(tom, { poster: [], pagar: null, pausad: false, fel: null });
  const a = { typ: 'avsnitt', nr: '2.2' }, k = { typ: 'kapitel', nr: '2' };
  let ko = L.koLagg(tom, a);
  ko = L.koLagg(ko, a);
  assert.deepStrictEqual(ko.poster, [a], 'inga dubbletter');
  ko = L.koLagg(Object.assign({}, ko, { pagar: k }), k);
  assert.deepStrictEqual(ko.poster, [a], 'det som pågår läggs inte i kön');
  assert.strictEqual(L.koPlats(ko, a), 1);
  assert.strictEqual(L.koPlats(ko, k), 0);
  assert.deepStrictEqual(L.koTaBort(ko, a).poster, []);
  const fel = { poster: [a], pagar: null, pausad: true, fel: k };
  assert.deepStrictEqual(L.koTom(fel), tom, 'Töm kön');
  assert.strictEqual(L.koId(a), 'a2.2');
  assert.strictEqual(L.koId(k), 'k2');
  assert.strictEqual(L.koUpptagen(tom), false);
  assert.strictEqual(L.koUpptagen({ poster: [], pagar: a }), true);
  assert.strictEqual(L.koUpptagen(fel), true, 'pausad kö: nya hamnar i kön');
  assert.strictEqual(L.koUpptagen(null), false);
});

test('knappLage: bygg, lägg i kö, i kö, pågår, ingen knapp', () => {
  const st = { kapitel: [1, 2] }, a = { typ: 'avsnitt', nr: '2.2' }, k = { typ: 'kapitel', nr: '2' };
  assert.strictEqual(L.knappLage(I, st, null, a), 'bygg');
  assert.strictEqual(L.knappLage(I, st, null, { typ: 'avsnitt', nr: '1.1' }), null, 'inläst');
  assert.strictEqual(L.knappLage(I, null, null, a), null, 'inget bygge');
  assert.strictEqual(L.knappLage(I, { kapitel: [0, 2], avsnitt: ['2.1', '2.2', '2.3'] }, null, k), null, 'hela kapitlet inläst');
  assert.strictEqual(L.knappLage(I, st, { poster: [], pagar: { typ: 'avsnitt', nr: '2.1' } }, a), 'ko');
  assert.strictEqual(L.knappLage(I, st, { poster: [a], pagar: { typ: 'avsnitt', nr: '2.1' } }, a), 'iko');
  assert.strictEqual(L.knappLage(I, st, { poster: [], pagar: a }, a), 'pagar');
  assert.strictEqual(L.knappLage(I, st, { poster: [], pagar: k }, { typ: 'avsnitt', nr: '2.3' }), 'pagar', 'avsnitt i kapitlet som byggs');
  assert.strictEqual(L.knappLage(I, st, { poster: [k], pagar: null, pausad: true }, a), 'iko', 'avsnitt i ett köat kapitel');
});

test('pagar skrivet av körningen för ett bygge från Mina kurser (uppgiftskort 6.6/01)', () => {
  const st = { kapitel: [1, 2] }, ko = { poster: [], pagar: { typ: 'kapitel', nr: '2', kalla: 'mina-kurser' }, pausad: false, fel: null };
  assert.strictEqual(L.knappLage(I, st, ko, { typ: 'kapitel', nr: '2' }), 'pagar');
  assert.strictEqual(L.knappLage(I, st, ko, { typ: 'avsnitt', nr: '2.2' }), 'pagar', 'avsnitten i kapitlet');
  assert.strictEqual(L.byggrad({ kapitel: [1, 5] }, null, ko).rubrik, 'Bygger kapitel 2.');
});

test('ombygge av en klar kurs: raden visar pagar ur kön (uppgiftskort 6.6/08)', () => {
  const klar = { klar: true, kapitel: [2, 2], tentor: [4, 4], blad: [0, 0] };
  const ko = { poster: [], pagar: { typ: 'kapitel', nr: '1', kalla: 'mina-kurser' }, pausad: false, fel: null };
  for (const r of [L.byggrad(klar, I, ko), L.byggrad(klar, null, ko)]) {
    assert.ok(r, 'raden finns');
    assert.strictEqual(r.pagar, true);
    assert.strictEqual(r.rubrik, 'Bygger kapitel 1.');
    assert.strictEqual(r.text, 'Det som är inläst går att använda under tiden.');
    assert.strictEqual(r.detalj, '', 'inga av-räkningar');
    assert.strictEqual(r.andel, null, 'ingen stapel: allt är redan inläst (BESLUT 2026-12-22)');
  }
  assert.strictEqual(L.byggrad(klar, I, { poster: [], pagar: { typ: 'avsnitt', nr: '2.2' } }).rubrik, 'Bygger avsnitt 2.2.', 'avsnittsbygge');
  assert.strictEqual(L.byggrad(klar, I, Object.assign({}, ko, { poster: [{ typ: 'kapitel', nr: '2' }] })).detalj, '1 i kö', 'kön nämns');
  assert.strictEqual(L.byggrad(klar, I, Object.assign({}, ko, { pausad: true, poster: [{ typ: 'kapitel', nr: '2' }] })).detalj, 'Kön pausad · 1 i kö', 'pausad kö som i den andra grenen');
  assert.strictEqual(L.byggrad(klar, I, Object.assign({}, ko, { pagar: null })), null, 'pagar städad: ingen rad');
  assert.strictEqual(L.byggrad(klar, I, null), null, 'ingen kö: ingen rad');
  assert.strictEqual(L.byggrad(klar), null, 'utan kö (videosökets kontroll): ingen rad');
  assert.strictEqual(L.byggrad(null, I, ko), null, 'inget statusdokument: ingen rad som förut');
});

test('byggNotis: nya avsnitt, helt kapitel, fel', () => {
  const fore = { kapitel: [1, 2] };
  const n1 = L.byggNotis(I, fore, { kapitel: [1, 2], avsnitt: ['2.2'] });
  assert.deepStrictEqual(n1, { typ: 'klar', text: 'Avsnitt 2.2 är inläst · 1 uppgift', mal: '#a-2.2' });
  const n2 = L.byggNotis(I, fore, { kapitel: [2, 2], klar: true });
  const antal = ['2.1', '2.2', '2.3'].reduce((s, n) => s + I.uppgifterIAvsnitt(n).length, 0);
  assert.deepStrictEqual(n2, { typ: 'klar', text: 'Kapitel 2 är inläst · ' + antal + ' uppgifter', mal: '#kap-2' });
  // Kort 6.6/06 (d): det sista avsnittet gör kapitlet komplett
  const n3 = L.byggNotis(I, { kapitel: [1, 2], avsnitt: ['2.1', '2.2'] }, { kapitel: [1, 2], avsnitt: ['2.1', '2.2', '2.3'] });
  assert.deepStrictEqual(n3, n2, 'sista avsnittet gör kapitlet komplett: kapitlet, med kapitlets alla uppgifter');
  assert.deepStrictEqual(L.byggNotis(I, { kapitel: [1, 2], avsnitt: ['2.1'] }, { kapitel: [2, 2], avsnitt: ['2.1', '2.2', '2.3'] }), n2, 'två avsnitt som gör kapitlet komplett');
  const n5 = L.byggNotis(I, { kapitel: [1, 2], avsnitt: ['2.1'] }, { kapitel: [1, 2], avsnitt: ['2.1', '2.3'] });
  assert.strictEqual(n5.mal, '#a-2.3', 'kapitlet inte komplett: avsnittet');
  assert.ok(/^Avsnitt 2\.3 är inläst/.test(n5.text));
  const n6 = L.byggNotis(I, { kapitel: [0, 2], avsnitt: ['1.1', '2.1', '2.2'] }, { kapitel: [1, 2], avsnitt: ['1.1', '1.2', '2.1', '2.2', '2.3'] });
  assert.ok(/^Avsnitt 1\.2, 2\.3 är inlästa/.test(n6.text), 'nya avsnitt i två kapitel: avsnitten');
  assert.strictEqual(L.byggNotis(I, fore, fore), null, 'inget nytt');
  assert.strictEqual(L.byggNotis(I, null, null), null);
  const nf = L.byggNotis(I, fore, fore, null, { poster: [], pausad: true, fel: { typ: 'avsnitt', nr: '2.2' } });
  assert.deepStrictEqual(nf, { typ: 'fel', text: 'Avsnitt 2.2 blev inte klart.', post: { typ: 'avsnitt', nr: '2.2' } });
  assert.strictEqual(L.byggNotis(I, fore, fore, { fel: { typ: 'avsnitt', nr: '2.2' } }, { fel: { typ: 'avsnitt', nr: '2.2' } }), null, 'samma fel: ingen ny notis');
  assert.ok(!/\b(jag|mig)\b/i.test(JSON.stringify([n1, n2, nf])));
});

test('koTyst: ett bygge som dött fastnar inte (uppgiftskort 6.6/09)', () => {
  const a = { typ: 'kapitel', nr: '3', om: true }, b = { typ: 'avsnitt', nr: '4.1' }, nu = Date.parse('2026-12-22T15:00:00Z'), t = (min) => new Date(nu - min * 60000).toISOString();
  const ko = (min, poster) => ({ poster: poster || [], pagar: Object.assign({}, a, { startad: t(min) }), pausad: false, fel: null });
  assert.strictEqual(L.koTyst(ko(44), nu), null, 'ett bygge som kan leva rörs inte');
  assert.deepStrictEqual(L.koTyst(ko(46), nu), { poster: [], pagar: null, pausad: false, fel: a }, 'inget väntar: nya byggen går att starta direkt');
  assert.deepStrictEqual(L.koTyst(ko(46, [b]), nu), { poster: [b], pagar: null, pausad: true, fel: a }, 'kön pausas som vid ett vanligt fel');
  // beskedet är samma som vid ett vanligt fel, och Försök igen gör om kapitlet
  assert.deepStrictEqual(L.byggNotis({}, null, null, ko(46), L.koTyst(ko(46), nu)), { typ: 'fel', text: 'Kapitel 3 blev inte klart.', post: a });
  // en kö utan starttid (äldre): klockan börjar nu
  assert.deepStrictEqual(L.koTyst({ poster: [], pagar: a, pausad: false, fel: null }, nu).pagar, Object.assign({}, a, { startad: new Date(nu).toISOString() }));
  assert.strictEqual(L.koTyst({ poster: [b], pagar: null }, nu), null);
  assert.strictEqual(L.koTyst(null, nu), null);
});

test('koAutoStart: portalen startar nästa när inget pågår och kön inte är pausad (reserv, BESLUT 2026-11-30)', () => {
  const a = { typ: 'avsnitt', nr: '2.2' }, b = { typ: 'avsnitt', nr: '2.3' };
  assert.deepStrictEqual(L.koAutoStart({ poster: [a, b], pagar: null, pausad: false, fel: null }), a);
  assert.strictEqual(L.koAutoStart({ poster: [a], pagar: b, pausad: false }), null, 'något pågår');
  assert.strictEqual(L.koAutoStart({ poster: [a], pagar: null, pausad: true, fel: b }), null, 'pausad efter fel');
  assert.strictEqual(L.koAutoStart({ poster: [], pagar: null }), null);
  assert.strictEqual(L.koAutoStart(null), null);
});

test('byggNotis: ombygget av en klar kurs är färdigt (BESLUT 2026-12-22)', () => {
  const klar = { kapitel: [2, 2], klar: true }, p = { typ: 'kapitel', nr: '1', kalla: 'mina-kurser' };
  const tom = { poster: [], pagar: null, pausad: false, fel: null }, n = (fore, efter, st) => L.byggNotis(I, st || klar, st || klar, fore, efter);
  assert.deepStrictEqual(n({ pagar: p }, tom), { typ: 'klar', text: 'Kapitel 1 är ombyggt.', mal: '#kap-1' });
  assert.strictEqual(n({ pagar: p }, { pagar: p }), null, 'pågår fortfarande');
  assert.strictEqual(n({ pagar: p }, { pagar: { typ: 'kapitel', nr: '2' }, poster: [{ typ: 'kapitel', nr: '1' }] }), null, 'spärren lade tillbaka bygget i kön');
  assert.strictEqual(n({ pagar: p }, { pagar: null, poster: [], fel: p }).typ, 'fel');
  assert.strictEqual(n(tom, tom), null);
  assert.strictEqual(n({ pagar: p }, tom, { kapitel: [1, 2] }), null, 'kursen inte klar: notisen om inläst gäller');
});

test('byggNotis: ett fel som redan finns när sidan öppnas visas', () => {
  const st = { kapitel: [1, 2] }, fel = { poster: [], pausad: true, fel: { typ: 'avsnitt', nr: '2.2' } };
  assert.strictEqual(L.byggNotis(I, st, st, null, fel).typ, 'fel', 'första läsningen (koFore = null)');
});

// Kort 6.7/05: varningarna på Start som en rad med åtgärder (BESLUT 2026-12-02)
const DATUMV = { text: 'Schemat anger tentamen 15 januari, men Mina kurser har 13 februari.', steg: 'schema', amne: 'tentadatum', tentadatum: { schemat: '2027-01-15', minakurser: '2027-02-13' } };
const INFOV = { text: 'Kursplanen anger inte poäng eller betygsgränser.', steg: 'info', amne: 'tentans upplägg' };
const KOPPLAD = { kurs: 'kurs-ab1', minakurser: 'https://claude.ai/artifact/MK', db: true };

test('varningsLage: raden räknar åtgärder och säger vad de gäller', () => {
  const v = L.varningsLage([DATUMV, INFOV], {}, KOPPLAD);
  assert.strictEqual(v.rad, '2 saker att kontrollera: tentadatum och tentans upplägg');
  assert.strictEqual(v.atgarder.length, 2);
  assert.strictEqual(L.varningsLage([INFOV], {}, KOPPLAD).rad, '1 sak att kontrollera: tentans upplägg');
  const tre = L.varningsLage([DATUMV, INFOV, { text: 'x', steg: 'kursplan' }], {}, KOPPLAD);
  assert.strictEqual(tre.rad, '3 saker att kontrollera: tentadatum, tentans upplägg och kursplan', 'ämne saknas = stegets namn');
  assert.strictEqual(L.varningsLage([INFOV, { text: 'y', steg: 'info', amne: 'tentans upplägg' }], {}, KOPPLAD).rad, '2 saker att kontrollera: tentans upplägg', 'samma ämne en gång');
});

test('varningsLage: knappar till rätt steg i Mina kurser, reserv utan koppling', () => {
  const a = L.varningsLage([INFOV], {}, KOPPLAD).atgarder[0];
  assert.deepStrictEqual([a.typ, a.lank, a.stegNamn], ['minakurser', 'https://claude.ai/artifact/MK#k-kurs-ab1/info', 'Kursinformation']);
  const r = L.varningsLage([INFOV], {}, { db: true }).atgarder[0];
  assert.deepStrictEqual([r.typ, r.stegNamn, r.lank], ['reserv', 'Kursinformation', undefined]);
  assert.strictEqual(L.varningsLage([{ text: 'z', steg: 'tentor' }], {}, KOPPLAD).atgarder[0].stegNamn, 'Gamla tentor');
});

test('varningsLage: upplysningar räknas inte, tenta-upplysningar visas inte, gamla textvarningar är upplysningar', () => {
  const v = L.varningsLage(['Testkursen är påhittad.', { text: 'Tentan 25-01-14 är från PK099', tenta: '25-01-14' }, { text: 'Okänt steg', steg: 'bok' }, INFOV], {}, KOPPLAD);
  assert.strictEqual(v.atgarder.length, 1);
  assert.deepStrictEqual(v.upplysningar, ['Testkursen är påhittad.', 'Okänt steg']);
  const tom = L.varningsLage(['Bara en upplysning'], {}, KOPPLAD);
  assert.strictEqual(tom.rad, null, 'ingen rad när inget finns att åtgärda');
  assert.deepStrictEqual(L.varningsLage(undefined, null, null), { rad: null, atgarder: [], upplysningar: [] });
});

test('datumText: svenskt datum utan år', () => {
  assert.strictEqual(L.datumText('2027-01-15'), '15 januari');
  assert.strictEqual(L.datumText('2027-02-03'), '3 februari');
  assert.strictEqual(L.datumText('trasigt'), 'trasigt');
});

test('varningsLage: tentadatumet väljs i portalen', () => {
  const a = L.varningsLage([DATUMV, INFOV], {}, KOPPLAD).atgarder[0];
  assert.deepStrictEqual([a.typ, a.schemat, a.minakurser], ['datum', '2027-01-15', '2027-02-13']);
  const efter = L.varningsLage([DATUMV, INFOV], { tentadatum: { datum: '2027-01-15', valt: '2026-12-02T10:00:00Z' } }, KOPPLAD);
  assert.strictEqual(efter.rad, '1 sak att kontrollera: tentans upplägg', 'valt datum tar bort varningen och raden räknar ner');
  assert.strictEqual(L.varningsLage([DATUMV], { tentadatum: { datum: '2027-02-13' } }, KOPPLAD).rad, null, 'inget kvar = ingen rad');
  const utanDb = L.varningsLage([DATUMV], {}, { kurs: 'kurs-ab1', minakurser: 'https://claude.ai/artifact/MK' }).atgarder[0];
  assert.deepStrictEqual([utanDb.typ, utanDb.stegNamn], ['reserv', 'Tentadatum'], 'utan databas: reservtext, ingen knapp till Mina kurser');
});

test('PLAN 2.5 del 1 (kort 6.7/02 ticket 03): nedräkning till tentan', () => {
  assert.deepStrictEqual(L.nedrakning('2027-01-15', '2026-12-23'), { dagar: 23, text: '23 dagar till tentan', datum: 'fre 15 jan' });
  assert.deepStrictEqual(L.nedrakning('2027-01-15', '2027-01-14'), { dagar: 1, text: '1 dag till tentan', datum: 'fre 15 jan' });
  assert.deepStrictEqual(L.nedrakning('2027-01-15', '2027-01-15'), { dagar: 0, text: 'Tentan är i dag', datum: 'fre 15 jan' });
  assert.strictEqual(L.nedrakning('2027-01-15', '2027-01-16'), null, 'efter tentan: inget');
  assert.strictEqual(L.nedrakning('', '2027-01-16'), null);
  assert.strictEqual(L.nedrakning('15 jan', '2027-01-16'), null, 'ogiltigt datum');
  assert.strictEqual(L.nedrakning('2027-02-30', '2027-01-16'), null, 'datum som inte finns');
  // över sommartid: hela dagar, inte timmar
  assert.strictEqual(L.nedrakning('2027-04-01', '2027-03-27').dagar, 5);
  // datumet valt i portalen går före kursens
  assert.strictEqual(L.valtTentadatum({ tentadatum: '2027-02-13' }, { tentadatum: { datum: '2027-01-15' } }), '2027-01-15');
  assert.strictEqual(L.valtTentadatum({ tentadatum: '2027-02-13' }, {}), '2027-02-13');
  assert.strictEqual(L.valtTentadatum({}, null), null);
  assert.strictEqual(L.idagLokal(new Date(2027, 0, 5, 23, 30)), '2027-01-05', 'lokalt datum, inte UTC');
});

// Kartan som en rad (B1x, BESLUT 2026-12-05)
test('kartaRad: typ, mening, knyter ihop, bygger på och används i', () => {
  const k = L.kartaRad(D, '2.2');
  assert.deepStrictEqual(k, { typ: 'knyt', forklaring: 'När antalet lösningar beror på en parameter.', knyter: ['1.1', '2.1'], byggerPa: ['1.1', '2.1'], anvandsI: [] });
  const a = L.kartaRad(D, '1.2');
  assert.strictEqual(a.typ, 'ny'); assert.deepStrictEqual(a.knyter, [], 'bara knyt-avsnitt knyter ihop');
  assert.deepStrictEqual(a.byggerPa, ['1.1']); assert.deepStrictEqual(a.anvandsI, ['2.1']);
  assert.deepStrictEqual(L.kartaRad(D, '1.1').anvandsI, ['1.2', '2.2'], 'sorterat på nummer');
});
test('kartaRad: utan karta, okänt avsnitt eller okänd typ blir null', () => {
  assert.strictEqual(L.kartaRad({}, '1.1'), null);
  assert.strictEqual(L.kartaRad(D, '9.9'), null);
  assert.strictEqual(L.kartaRad({ karta: { avsnitt: { '1.1': { typ: 'okand', forklaring: 'x' } } } }, '1.1'), null);
});
test('kartaRad: dubbla kopplingar räknas en gång', () => {
  const D2 = { karta: { avsnitt: { '1.2': { typ: 'knyt', forklaring: '' } }, kopplingar: [{ fran: '1.10', till: '1.2' }, { fran: '1.1', till: '1.2' }, { fran: '1.1', till: '1.2', sort: 'samma_ide' }] } };
  assert.deepStrictEqual(L.kartaRad(D2, '1.2').knyter, ['1.1', '1.10']);
});
test('harKarta: bara när något avsnitt i kapitlet har en rad', () => {
  assert.ok(L.harKarta(D, I.kapitel[0]));
  assert.ok(!L.harKarta({}, I.kapitel[0]));
  assert.ok(!L.harKarta({ karta: { avsnitt: { '2.1': { typ: 'ny', forklaring: 'x' } } } }, I.kapitel[0]));
});

test('tittaFor: handplockade först, sedan godkända videor för operationens avsnitt (kort karna-korning/03)', () => {
  const E = JSON.parse(JSON.stringify(D));
  E.videor.videor.push({ id: 'testvid0003', serie: 'testserie', titel: 'Två avsnitt', langd: '20:00', avsnitt: ['2.1', '2.2'], utanfor_kursen: false,
    nedslag: [{ tid: '12:00', etikett: 'B', avsnitt: '2.2', verifierad: true }, { tid: '2:00', etikett: 'A', avsnitt: '2.1', verifierad: true },
      { tid: '15:00', etikett: 'Overifierad', avsnitt: '2.2', verifierad: false }, { tid: '18:00', etikett: 'Annat avsnitt', avsnitt: '1.1', verifierad: true }] });
  E.videor.videor.push({ id: 'testvid0004', serie: 'testserie', titel: 'Utanför', langd: '5:00', avsnitt: ['2.1'], utanfor_kursen: true, nedslag: [] });
  const docs = [VDOC([FV('forslag0001'), FV('forslag0002'), FV('forslag0003', { avsnitt: ['2.2'] })])];
  const i = L.index(L.fyllPa(E, docs, { forslag0001: { lage: 'godkand', t: 'x' }, forslag0002: { lage: 'borttagen', t: 'x' } }));
  const op = { id: 'X', avsnitt: ['2.1', '2.2'], videor: [] };
  const t = L.tittaFor(i, op);
  assert.deepStrictEqual(t.valda, []);
  assert.deepStrictEqual(t.fler.map((v) => v.id), ['testvid0002', 'testvid0003', 'forslag0001'], 'en gång var, förslag bara godkända, inte utanför kursen');
  assert.deepStrictEqual(t.fler[1].nedslag.map((n) => n.etikett), ['A', 'B'], 'verifierade nedslag ur alla operationens avsnitt, i tidsordning');
  assert.deepStrictEqual(L.tittaFor(i, { id: 'Y', avsnitt: ['2.2'] }).fler[0].nedslag.map((n) => n.etikett), ['B'], 'bara operationens avsnitt');
  const h = L.tittaFor(i, { id: 'Z', avsnitt: ['2.1'], videor: [{ video: 'testvid0002', tid: '3:00' }, { video: 'forslag0002', tid: '1:00' }, { video: 'saknas' }] });
  assert.deepStrictEqual(h.valda.map((x) => [x.id, x.tid]), [['testvid0002', '3:00']], 'handplockade: borttagna förslag och okända id:n bort');
  assert.deepStrictEqual(h.fler.map((v) => v.id), ['testvid0003', 'forslag0001'], 'en handplockad visas inte igen');
  assert.deepStrictEqual(L.tittaFor(i, { id: 'T' }), { valda: [], fler: [] });
});


test('namnbytet (pluggvy 02): Tentakärnan läses med både metoder och gamla operationer, också i grupperna', () => {
  const post = (id, avsnitt) => ({ id, namn: 'Metod ' + id, avsnitt, tentor: [] });
  const gammal = { grupper: [{ rubrik: 'G', operationer: ['M1', 'M2'] }], operationer: [post('M1', ['1.1']), post('M2', ['1.2'])], regler: [] };
  const ny = { grupper: [{ rubrik: 'G', metoder: ['M1', 'M2'] }], metoder: [post('M1', ['1.1']), post('M2', ['1.2'])], regler: [] };
  const [A, B] = [gammal, ny].map((karna) => L.index(Object.assign({}, D, { karna })));
  for (const J of [A, B]) {
    assert.deepStrictEqual(J.metodOrdning, ['M1', 'M2']);
    assert.strictEqual(J.metoder.M2.namn, 'Metod M2');
    assert.deepStrictEqual(J.metoderFor('1.2').map((o) => o.id), ['M2']);
    assert.deepStrictEqual(L.flikar(J).karna, true);
  }
  assert.deepStrictEqual(L.karnaLista(A, L.metodVikter(A, new Date(2026, 11, 6)), 'amne'), L.karnaLista(B, L.metodVikter(B, new Date(2026, 11, 6)), 'amne'), 'samma lista ur båda formerna');
  const E = L.fyllPa({ kurs: D.kurs, struktur: D.struktur }, [{ id: 'karna', data: { typ: 'karna', karna: ny } }]);
  assert.deepStrictEqual(L.index(E).metodOrdning, ['M1', 'M2'], 'påfyllning med det nya namnet');
});

test('metodernas id (pluggvy 13): gamla K<n> läses som M<n> i data, länkar, stjärnor, fortsätt och loggen', () => {
  const gammal = JSON.parse(JSON.stringify(D.karna).replace(/"M(\d+)"/g, '"K$1"'));
  const A = L.index(Object.assign({}, D, { karna: gammal }));
  assert.deepStrictEqual(A.metodOrdning, I.metodOrdning, 'samma ordning och id som med M');
  assert.deepStrictEqual(Object.keys(A.metoder).sort(), Object.keys(I.metoder).sort());
  assert.strictEqual(A.metoder.M1.id, 'M1');
  assert.deepStrictEqual(L.lasHash('#k-K3'), { vy: 'karna', id: 'M3' }, 'gamla länkar öppnar M3');
  assert.strictEqual(L.nyHash('#k-K3'), '#k-M3');
  assert.strictEqual(L.nyHash('#a-1.1'), '#a-1.1');
  const st = { stjarnor: { 'op:K3': { d: '2026-12-01' }, 'op:K1': { d: '2026-11-01' }, 'op:M1': { d: '2026-12-05' }, 'uppgift:1.1': { d: 'x' } },
    aktuellt: '#k-K3', logg: [{ vy: '#k-K2', t: 't1' }, { vy: '#a-1.1', t: 't2' }], losta: { '1.1': { hjalp: false } } };
  const ny = L.migreraST(st);
  assert.deepStrictEqual(ny.stjarnor, { 'op:M3': { d: '2026-12-01' }, 'op:M1': { d: '2026-12-05' }, 'uppgift:1.1': { d: 'x' } }, 'M gäller om båda finns');
  assert.strictEqual(ny.aktuellt, '#k-M3');
  assert.deepStrictEqual(ny.logg.map((x) => x.vy), ['#k-M2', '#a-1.1']);
  assert.deepStrictEqual(ny.losta, st.losta, 'annat orört');
  assert.strictEqual(st.aktuellt, '#k-K3', 'originalet ändras inte');
  assert.strictEqual(L.migreraST(ny), ny, 'redan nytt: samma objekt (inget att spara)');
  assert.deepStrictEqual(L.migreraST(null), {});
  assert.deepStrictEqual(L.stjarnmarkt(I, ny)[0].poster.map((x) => x.hash).sort(), ['#k-M1', '#k-M3']);
  assert.strictEqual(L.fortsatt(I, L.migreraST({ aktuellt: '#k-K2' })).hash, '#k-M2');
  assert.strictEqual(L.loggaVy({}, '#k-K2', 't').logg[0].vy, '#k-M2', 'loggen skriver nya id');
});

test('metodernas id (pluggvy 13): hänvisningar i texten till gamla id översätts, inte i formler eller okända id', () => {
  const post = (id, nar) => ({ id, namn: 'Metod ' + id, avsnitt: ['1.1'], tentor: [], nar, steg: ['Som K2, men $K1 = 0$.'] });
  const k = { grupper: [{ rubrik: 'G', operationer: ['K1', 'K2'] }], operationer: [post('K1', 'Se K2 (och K99).'), post('K2', 'Enklare, se K1.')] };
  const J = L.index(Object.assign({}, D, { karna: k }));
  assert.strictEqual(J.metoder.M1.nar, 'Se M2 (och K99).');
  assert.strictEqual(J.metoder.M2.nar, 'Enklare, se M1.');
  assert.deepStrictEqual(J.metoder.M1.steg, ['Som M2, men $K1 = 0$.']);
  const n = { grupper: [{ rubrik: 'G', metoder: ['M1'] }], metoder: [{ id: 'M1', namn: 'x', avsnitt: ['1.1'], tentor: [], nar: 'Kretsen K1.' }] };
  assert.strictEqual(L.index(Object.assign({}, D, { karna: n })).metoder.M1.nar, 'Kretsen K1.', 'ny data rörs inte');
});

test('exempelStart (pluggvy 08): Börja om ger början i samma läge', () => {
  // Steg för steg: första steget syns. Öva: de dolda stegen döljs igen.
  assert.strictEqual(L.synligaSteg(3, 'visa', L.exempelStart('visa')), 1, 'steg för steg börjar med första steget');
  assert.strictEqual(L.synligaSteg(3, 1, L.exempelStart(1)), 2, 'öva sista steget: sista dolt igen');
  assert.strictEqual(L.synligaSteg(3, 2, L.exempelStart(2)), 1, 'öva två sista: två dolda igen');
  assert.strictEqual(L.synligaSteg(3, 3, L.exempelStart(3)), 0, 'öva hela: inget steg syns');
});

test('exempelKanBorjaOm (pluggvy 08): Börja om bara när början döljer något', () => {
  assert.strictEqual(L.exempelKanBorjaOm(1, 'visa'), false, 'ett steg, steg för steg: början visar allt');
  assert.strictEqual(L.exempelKanBorjaOm(1, 3), true, 'ett steg, öva själv: steget döljs igen');
  assert.strictEqual(L.exempelKanBorjaOm(3, 'visa'), true, 'tre steg, steg för steg: bara första steget i början');
  assert.strictEqual(L.exempelKanBorjaOm(3, 1), true, 'öva sista steget');
});

test('metodSteg (pluggvy 08): steg som text eller objekt med varför och fallgrop', () => {
  const o = { steg: ['Räkna $a$.', { text: 'Dela med $b$.', varfor: 'Annars fel längd.', fallgrop: 'Att dela med noll.' }, { text: 'Svara.', varfor: ' ' }, { text: 'Bara text.', fallgrop: '' }] };
  assert.deepStrictEqual(L.metodSteg(o), [
    { text: 'Räkna $a$.', varfor: null, fallgrop: null },
    { text: 'Dela med $b$.', varfor: 'Annars fel längd.', fallgrop: 'Att dela med noll.' },
    { text: 'Svara.', varfor: null, fallgrop: null },
    { text: 'Bara text.', varfor: null, fallgrop: null }
  ]);
  assert.deepStrictEqual(L.metodSteg({}), [], 'utan steg');
  assert.deepStrictEqual(L.metodSteg({ steg: [{ varfor: 'x' }, '', null] }), [], 'steg utan text hoppas över');
});

test('vanligaMisstag (Adam 2026-12-08): fallgrop och fallor_fran_dig i en kategori, utan tomma och dubbletter', () => {
  assert.deepStrictEqual(L.vanligaMisstag({ fallgrop: 'A', fallor_fran_dig: ['B', ' ', 'A', 'C'] }), ['A', 'B', 'C']);
  assert.deepStrictEqual(L.vanligaMisstag({ fallor_fran_dig: ['B'] }), ['B'], 'bara vanliga misstag');
  assert.deepStrictEqual(L.vanligaMisstag({ fallgrop: 'A' }), ['A'], 'bara metodens fallgrop');
  assert.deepStrictEqual(L.vanligaMisstag({}), [], 'inga');
});

test('metodSteg (pluggvy 08): sökningen och samtalet läser texten i objektsteg', () => {
  const D2 = JSON.parse(JSON.stringify(D));
  D2.karna.metoder[0].steg = [{ text: 'Räkna kvasiprodukten.', varfor: 'Ett skäl.' }];
  const J = L.index(D2);
  const t = L.sok(L.sokIndex(J), 'kvasiprodukten');
  assert.ok(t.some((g) => g.traffar.some((x) => x.hash === '#k-M1')), 'metoden hittas på stegets text');
  assert.ok(!JSON.stringify(t).includes('[object Object]'));
  const c = L.avsnittsFraga(J, '1.2', [], 'x')[0].content;
  assert.match(c, /M1 [^\n]*: Räkna kvasiprodukten\./, 'samtalet får stegets text');
  assert.ok(!c.includes('[object Object]'));
});

test('metodInlast och metodFlikar (pluggvy 08): steg utan text räknas inte', () => {
  const J = karnaKurs();
  J.metoder.M4.steg = [{ varfor: 'Bara ett skäl.' }, '', { text: ' ' }];
  assert.ok(!L.metodInlast(J.metoder.M4), 'bara tomma steg: inte inläst');
  assert.strictEqual(L.metodFlikar(J, J.metoder.M4)[0].antal, 0, 'fliken Steg räknar 0');
  J.metoder.M4.steg.push({ text: 'Räkna.', fallgrop: 'x' });
  assert.ok(L.metodInlast(J.metoder.M4));
  assert.strictEqual(L.metodFlikar(J, J.metoder.M4)[0].antal, 1, 'ett steg med text');
});

// Pluggvy 09: Läs först och tomlägen. Kurs med rutor i avsnitt 1.1 (kapitel 1) och 2.1 (kapitel 2); M2 ligger i båda.
function lasKurs() {
  const J = karnaKurs();
  J.rutor = [
    { typ: 'Definition', nr: '1.1', avsnitt: '1.1', sida: 1 }, { typ: 'Sats', nr: '1.1', avsnitt: '1.1', sida: 1 }, { typ: 'Sats', nr: '1.2', avsnitt: '1.1', sida: 2 },
    { typ: 'Exempel', nr: '1.3', avsnitt: '1.1', sida: 2 }, { typ: 'Sats', nr: '1.4', avsnitt: '1.1', sida: 3 },
    { typ: 'Sats', nr: '1.12', avsnitt: '1.1', sida: 4 }, { typ: 'Sats', nr: '2.1', avsnitt: '2.1', sida: 9 }
  ];
  J.metoder.M2.avsnitt = ['1.1', '2.1'];
  return J;
}
const namn = (l) => l.map((r) => r.typ + ' ' + r.nr);

test('lasForst (pluggvy 09): varför-källan, exemplets källa, rutor i stegen; resten för sig', () => {
  const J = lasKurs(), o = J.metoder.M1;
  o.varfor = { text: 'x', kalla: { ruta: 'Sats 1.4' } };
  o.exempel = { uppgift: 'x', steg: [], kalla: { ruta: 'Exempel 1.3' } };
  o.steg = ['Använd Definition 1.1 och sedan Sats 1.2.', { text: 'Enligt Sats 1.4 är det klart.' }];
  const l = L.lasForst(J, o);
  assert.deepStrictEqual(namn(l.forst), ['Sats 1.4', 'Exempel 1.3', 'Definition 1.1', 'Sats 1.2'], 'källorna först, sedan stegen i ordning, inga dubbletter');
  assert.deepStrictEqual(namn(l.resten), ['Sats 1.1', 'Sats 1.12'], 'resten av avsnittets rutor');
  assert.strictEqual(l.forst[0].sida, 3, 'rutorna är rutorna ur strukturen (med sida)');
});

test('lasForst (pluggvy 09): bara rutor i metodens avsnitt, ingen falsk träff på längre nummer', () => {
  const J = lasKurs(), o = J.metoder.M1;
  o.varfor = { text: 'x', kalla: { ruta: 'Sats 2.1' } };
  o.exempel = { uppgift: 'x', steg: [], kalla: { sida: 2 } };
  o.steg = ['Som Sats 2.1 och Sats 1.12 säger.', 'Sats 9.9 finns inte.'];
  const l = L.lasForst(J, o);
  assert.deepStrictEqual(namn(l.forst), ['Sats 1.12'], 'Sats 2.1 ligger i ett annat avsnitt; Sats 9.9 finns inte; Sats 1.12 ger inte Sats 1.1');
  assert.deepStrictEqual(namn(l.resten), ['Definition 1.1', 'Sats 1.1', 'Sats 1.2', 'Exempel 1.3', 'Sats 1.4']);
  assert.deepStrictEqual(L.lasForst(J, J.metoder.M4), { forst: [], resten: [] }, 'metod utan avsnitt');
  assert.deepStrictEqual(namn(L.lasForst(J, J.metoder.M3).resten), ['Sats 2.1'], 'utan källor och steg: allt i resten');
});

test('tomLage (pluggvy 09): ej-byggt med kapitel när kapitlet inte är inläst och fliken saknar innehåll', () => {
  const J = lasKurs(), o = J.metoder.M3; // avsnitt 2.1, tentor men inga steg eller Öva
  const olast = { klar: false, kapitel: [1, 2] };
  assert.deepStrictEqual(L.tomLage(J, olast, o, 'ova'), { typ: 'ej-byggt', kapitel: '2' });
  assert.deepStrictEqual(L.tomLage(J, olast, o, 'steg'), { typ: 'ej-byggt', kapitel: '2' });
  assert.deepStrictEqual(L.tomLage(J, olast, o, 'titta'), { typ: 'ej-byggt', kapitel: '2' });
  assert.strictEqual(L.tomLage(J, olast, o, 'tenta'), null, 'kopplade tentauppgifter visas också före bygget');
  assert.strictEqual(L.tomLage(J, olast, o, 'las'), null, 'rutorna finns före bygget');
  assert.deepStrictEqual(L.tomLage(J, olast, J.metoder.M1, 'ova'), { typ: 'tomt' }, 'kapitel 1 är inläst');
  J.metoder.M3.tentor = [];
  assert.deepStrictEqual(L.tomLage(J, olast, o, 'tenta'), { typ: 'ej-byggt', kapitel: '2' });
});

test('tomLage (pluggvy 09): tomt eller innehåll när allt är inläst', () => {
  const J = lasKurs(), o = J.metoder.M1;
  assert.strictEqual(L.tomLage(J, null, o, 'steg'), null, 'M1 har ett steg');
  assert.strictEqual(L.tomLage(J, null, o, 'tenta'), null);
  assert.strictEqual(L.tomLage(J, null, o, 'las'), null);
  assert.deepStrictEqual(L.tomLage(J, null, o, 'ova'), { typ: 'tomt' });
  assert.deepStrictEqual(L.tomLage(J, null, o, 'titta'), { typ: 'tomt' });
  assert.deepStrictEqual(L.tomLage(J, null, J.metoder.M4, 'las'), { typ: 'tomt' }, 'inga rutor');
  assert.deepStrictEqual(L.tomLage(J, { klar: true }, J.metoder.M3, 'steg'), { typ: 'tomt' }, 'byggt men utan steg');
  J.metoder.M1.ova = ['1.2'];
  assert.strictEqual(L.tomLage(J, null, o, 'ova'), null);
});

test('tomLage (pluggvy 09): Titta med obesvarade videoförslag ger antal och avsnittet där de besvaras', () => {
  const v = (id, avs, x) => Object.assign({ id, titel: id, avsnitt: avs, forslag: true, lage: 'forslag' }, x);
  const J = L.index(Object.assign({}, D, { videor: { serier: D.videor.serier, videor: D.videor.videor.concat([
    v('f1', ['2.3']), v('f2', ['2.3', '2.2']), v('f3', ['2.3'], { lage: 'borttagen' }), v('f4', ['1.2'])]) } }));
  const o = { id: 'M9', avsnitt: ['2.2', '2.3'], tentor: [] };
  assert.deepStrictEqual(L.tomLage(J, null, o, 'titta'), { typ: 'forslag', antal: 2, avsnitt: ['2.2', '2.3'] }, 'varje förslag en gång; alla avsnitt med förslag');
  assert.deepStrictEqual(L.tomLage(J, { klar: false, kapitel: [1, 2] }, o, 'titta'), { typ: 'forslag', antal: 2, avsnitt: ['2.2', '2.3'] }, 'förslagen före ej-byggt');
  assert.deepStrictEqual(L.tomLage(J, null, { id: 'M9', avsnitt: ['1.1', '2.3'], tentor: [] }, 'titta'), { typ: 'forslag', antal: 2, avsnitt: ['2.3'] }, 'avsnitt utan förslag kommer inte med');
  assert.strictEqual(L.tomLage(J, null, J.metoder.M1, 'titta'), null, 'M1 har en video; förslag i 1.2 gör den inte tom');
  const K = L.index(Object.assign({}, D, { videor: { serier: [], videor: [v('f1', ['2.3'], { lage: 'godkand' })] } }));
  assert.strictEqual(L.tomLage(K, null, { id: 'M9', avsnitt: ['2.3'], tentor: [] }, 'titta'), null, 'godkänt förslag är en video');
});

// Granskning 09: kraven på Läs först prövade ett i taget.
const forstMed = (J, id, steg) => namn(L.lasForst(J, Object.assign({}, J.metoder[id], { steg })).forst);

test('lasForst (granskning 09): Sats 1.12 i stegen ger inte Sats 1.1', () => {
  const J = lasKurs();
  assert.deepStrictEqual(forstMed(J, 'M1', ['Enligt Sats 1.12 gäller det.']), ['Sats 1.12']);
  assert.deepStrictEqual(forstMed(J, 'M1', ['Sats 1.1.']), ['Sats 1.1'], 'punkt efter numret är slutet på meningen');
});

test('lasForst (granskning 09): rutorna i textens ordning, inte strukturens', () => {
  const J = lasKurs();
  assert.deepStrictEqual(forstMed(J, 'M1', ['Först Sats 1.4, sedan Sats 1.2 och Definition 1.1.']), ['Sats 1.4', 'Sats 1.2', 'Definition 1.1']);
  assert.deepStrictEqual(forstMed(J, 'M1', ['Sats 1.4.', 'Sats 1.2 och Sats 1.4.']), ['Sats 1.4', 'Sats 1.2'], 'stegen i ordning, inga dubbletter');
});

test('lasForst (granskning 09): ingen träff inuti ett ord', () => {
  const J = lasKurs();
  assert.deepStrictEqual(forstMed(J, 'M1', ['XSats 1.2 och ÄSats 1.4 är inga rutor.']), []);
  assert.deepStrictEqual(forstMed(J, 'M1', ['(Sats 1.2)']), ['Sats 1.2'], 'parentes före går bra');
});

test('lasForst (granskning 09): ruta i metodens andra avsnitt', () => {
  const J = lasKurs();
  assert.deepStrictEqual(forstMed(J, 'M2', ['Använd Sats 2.1.']), ['Sats 2.1']);
  assert.deepStrictEqual(forstMed(J, 'M1', ['Använd Sats 2.1.']), [], 'utanför metodens avsnitt');
});

test('lasForst (granskning 09): skiftläge, blanksteg och stegets varför', () => {
  const J = lasKurs();
  assert.deepStrictEqual(forstMed(J, 'M1', ['enligt sats 1.2 och DEFINITION 1.1']), ['Sats 1.2', 'Definition 1.1'], 'skiftläget spelar ingen roll');
  assert.deepStrictEqual(forstMed(J, 'M1', ['Sats\u00a01.4, Sats  1.2 och Sats1.12']), ['Sats 1.4', 'Sats 1.2', 'Sats 1.12'], 'hårt mellanslag, flera eller inget blanksteg');
  assert.deepStrictEqual(forstMed(J, 'M1', [{ text: 'Räkna.', varfor: 'Det följer av Sats 1.4.' }, 'Sats 1.2']), ['Sats 1.4', 'Sats 1.2'], 'stegets varför räknas');
  assert.deepStrictEqual(forstMed(J, 'M1', [{ text: 'Sats 1.2.', varfor: 'Sats 1.4.' }]), ['Sats 1.2', 'Sats 1.4'], 'texten före varför');
});

test('tomLage (granskning 09): metod i flera kapitel är ej-byggt om något av dem inte är byggt', () => {
  const J = lasKurs(), st = { klar: false, kapitel_lista: [{ nr: '1', klar: true }, { nr: '2', klar: false }] };
  const o = (avs) => ({ id: 'M9', avsnitt: avs, tentor: [] });
  assert.deepStrictEqual(L.tomLage(J, st, o(['1.1', '2.1']), 'ova'), { typ: 'ej-byggt', kapitel: '2' }, 'det byggda kapitlet först');
  assert.deepStrictEqual(L.tomLage(J, st, o(['2.1', '1.1']), 'ova'), { typ: 'ej-byggt', kapitel: '2' }, 'det obyggda först');
  const inget = { klar: false, kapitel_lista: [{ nr: '1', klar: false }, { nr: '2', klar: false }] };
  assert.deepStrictEqual(L.tomLage(J, inget, o(['2.1', '1.1']), 'ova'), { typ: 'ej-byggt', kapitel: '1' }, 'första obyggda kapitlet i bokens ordning');
  assert.deepStrictEqual(L.tomLage(J, { klar: true }, o(['2.1', '1.1']), 'ova'), { typ: 'tomt' });
});

test('metodFlikar (granskning 09): Läs räknar Läs först, och alla rutor när Läs först är tomt', () => {
  const J = lasKurs(), o = Object.assign({}, J.metoder.M1, { steg: ['Sats 1.2 och Sats 1.4'] });
  assert.strictEqual(L.metodFlikar(J, o)[1].antal, 2);
  assert.strictEqual(L.metodFlikar(J, J.metoder.M1)[1].antal, 6, 'utan Läs först: alla rutor i avsnittet');
  assert.strictEqual(L.tomLage(J, null, J.metoder.M1, 'las'), null);
});

test('tomLage (Adam 2026-12-08): Läs utan rutor i ett obyggt kapitel är ej-byggt, som de andra flikarna', () => {
  const J = lasKurs(), olast = { klar: false, kapitel: [1, 2] };
  J.rutor = J.rutor.filter((r) => r.avsnitt !== '2.1');
  assert.deepStrictEqual(L.tomLage(J, olast, J.metoder.M3, 'ova'), { typ: 'ej-byggt', kapitel: '2' }, 'kapitel 2 är inte inläst');
  assert.deepStrictEqual(L.tomLage(J, olast, J.metoder.M3, 'las'), { typ: 'ej-byggt', kapitel: '2' });
  assert.strictEqual(L.metodFlikar(J, J.metoder.M3, olast)[1].visa, '–', 'Läs visar – som de andra');
  assert.deepStrictEqual(L.tomLage(J, null, J.metoder.M3, 'las'), { typ: 'tomt' }, 'byggt kapitel utan rutor: verkligen tomt');
});

test('metodFlikar (granskning 09): varje flik har sitt tomläge och sin visade siffra', () => {
  const J = lasKurs(), olast = { klar: false, kapitel: [1, 2] }, o = J.metoder.M3; // 2.1: tentor och en ruta, inget annat
  const f = L.metodFlikar(J, o, olast);
  assert.deepStrictEqual(f.map((x) => x.tom), [{ typ: 'ej-byggt', kapitel: '2' }, null, { typ: 'ej-byggt', kapitel: '2' }, { typ: 'ej-byggt', kapitel: '2' }, null]);
  assert.deepStrictEqual(f.map((x) => x.visa), ['–', 1, '–', '–', 3], 'streck när kapitlet inte är byggt');
  assert.deepStrictEqual(f.map((x) => x.antal), [0, 1, 0, 0, 3]);
  assert.deepStrictEqual(f[1].rutor, L.lasForst(J, o), 'Läs bär Läs först och resten');
  assert.deepStrictEqual(f[2].videor, L.tittaFor(J, o), 'Titta bär videorna');
  assert.deepStrictEqual(L.metodFlikar(J, J.metoder.M1, null).map((x) => x.tom), [null, null, { typ: 'tomt' }, { typ: 'tomt' }, null]);
  const v = (id) => ({ id, titel: id, avsnitt: ['2.3'], forslag: true, lage: 'forslag' });
  const K = L.index(Object.assign({}, D, { videor: { serier: [], videor: [v('f1'), v('f2')] } }));
  const t = L.metodFlikar(K, { id: 'M9', avsnitt: ['2.3'], tentor: [] }, null)[2];
  assert.deepStrictEqual([t.antal, t.visa, t.tom.typ], [0, 2, 'forslag'], 'förslagens antal visas');
});

// Pluggvy 10: lösta tentauppgifter per metod (Metodlistan och Tenta-fliken).
test('metodLosta (pluggvy 10): självständigt eller med hjälp räknas som löst, som rutstatusen', () => {
  const J = karnaKurs(), o = J.metoder.M3; // tentor 25-10-23, 25-03-17, 23-08-15, uppgift 1
  let st = L.sattLost({}, 't-25-10-23-1', false, '2026-12-01');
  st = L.sattLost(st, 't-23-08-15-1', true, '2026-12-02');
  st = L.sattLost(st, 't-25-10-23-2', false, '2026-12-02'); // annan uppgift i samma tenta
  assert.deepStrictEqual(L.metodLosta(o, st), { losta: 2, antal: 3 });
  assert.deepStrictEqual(L.metodLosta(o, null), { losta: 0, antal: 3 }, 'inget sparat');
  assert.deepStrictEqual(L.metodLosta(o, L.taBortLost(st, 't-25-10-23-1')), { losta: 1, antal: 3 }, 'borttagen markering');
  assert.deepStrictEqual(L.metodLosta(J.metoder.M4, st), { losta: 0, antal: 0 }, 'utan tentauppgifter');
});

test('index (pluggvy 10, granskning): samma tentauppgift två gånger i en metod finns en gång; två uppgifter ur samma tenta är två', () => {
  const J = karnaKurs(); // M2: 24-01-05 nr 1, 25-10-23 nr 1 och nr 2
  assert.deepStrictEqual(J.metoder.M2.tentor.map((t) => t.tenta + '/' + t.nr), ['24-01-05/1', '25-10-23/1', '25-10-23/2']);
  assert.strictEqual(L.metodFlikar(J, J.metoder.M2, null).find((x) => x.id === 'tenta').antal, 3, 'Tenta-flikens antal');
  const st = L.sattLost({}, 't-25-10-23-1', false, '2026-12-01');
  assert.deepStrictEqual(L.metodLosta(J.metoder.M2, st), { losta: 1, antal: 3 });
  const K = L.index({ tentor: { tentor: [{ id: 'x', uppgifter: [{ nr: 2 }, { nr: 3 }] }] }, karna: { metoder: [{ id: 'M1', namn: 'a', tentor: [{ tenta: 'x', nr: 2 }, { tenta: 'x', nr: '2' }, { tenta: 'x', nr: '3' }] }] } });
  assert.strictEqual(K.metoder.M1.tentor.length, 2, 'nr som tal och text är samma uppgift');
});

test('index (pluggvy 10, granskning 2): tentor och uppgiftsnr som inte finns i kursen tas bort, så flik, lista, mätare och vikt säger samma sak', () => {
  const D = {
    tentor: { tentor: [{ id: '25-10-23', uppgifter: [{ nr: 1 }, { nr: 2 }] }] },
    karna: { metoder: [
      { id: 'M9', namn: 'a', tentor: [{ tenta: '25-10-23', nr: '1' }, null, { tenta: '99-01-01', nr: '1' }, { tenta: '25-10-23', nr: '7' }] },
      { id: 'M8', namn: 'b', tentor: [{ tenta: '25-10-23', nr: '7' }] } // bara ett okänt nr i en känd tenta
    ] }
  };
  const K = L.index(D), o = K.metoder.M9;
  assert.deepStrictEqual(o.tentor.map((t) => t.tenta + '/' + t.nr), ['25-10-23/1'], 'null, okänd tenta och okänt nr borta');
  assert.deepStrictEqual(L.metodLosta(K.metoder.M8, null), { losta: 0, antal: 0 }, 'bara okänt nr: inga tentauppgifter');
  assert.deepStrictEqual([L.metodVikter(K, IDAG).M8.antal, L.metodVikter(K, IDAG).M8.vikt], [0, 0], 'bara okänt nr: ingen vikt');
  const st = L.sattLost({}, 't-99-01-01-1', false, '2026-12-01');
  assert.strictEqual(L.metodFlikar(K, o, null).find((x) => x.id === 'tenta').antal, L.metodLosta(o, st).antal, 'flikens antal == metodLosta().antal');
  assert.deepStrictEqual(L.metodLosta(o, st), { losta: 0, antal: 1 });
  assert.strictEqual(L.metodVikter(K, IDAG).M9.antal, 1, 'vikten räknar samma tenta');
  assert.strictEqual(D.karna.metoder[0].tentor.length, 4, 'kursens data orörd');
});

test('lostaText (pluggvy 10): singular vid en tentauppgift, annars plural', () => {
  assert.strictEqual(L.lostaText(1, 1), '1 av 1 tentauppgift löst');
  assert.strictEqual(L.lostaText(0, 1), '0 av 1 tentauppgift löst');
  assert.strictEqual(L.lostaText(0, 2), '0 av 2 tentauppgifter lösta');
  assert.strictEqual(L.lostaText(2, 3), '2 av 3 tentauppgifter lösta');
});

test('reglerPerAmne (pluggvy 11): per ämne i datans ordning, reglerna att kunna först och resten för sig', () => {
  const r = (grupp, regel, karna, extra) => Object.assign({ grupp, regel, karna, kalla: { ruta: 'Definition 1.2' } }, extra || {});
  const J = L.index(Object.assign({}, D, { karna: Object.assign({}, D.karna, { regler: [
    r('Vektorer', 'a', true), r('Matriser', 'b', false), r('Matriser', 'c', true), r('Vektorer', 'd', false), r('Vektorer', 'e', true)] }) }));
  const R = L.reglerPerAmne(J);
  assert.deepStrictEqual(R.karna.map((g) => [g.amne, g.regler.map((x) => x.regel)]), [['Vektorer', ['a', 'e']], ['Matriser', ['c']]]);
  assert.deepStrictEqual(R.ovriga.map((g) => [g.amne, g.regler.map((x) => x.regel)]), [['Vektorer', ['d']], ['Matriser', ['b']]], 'samma ämnesordning som reglerna att kunna');
  assert.strictEqual(R.antalKarna, 3); assert.strictEqual(R.antal, 5);
  assert.deepStrictEqual(R.karna[0].regler[0].kalla, { ruta: 'Definition 1.2' }, 'källan följer med');
  const T = L.reglerPerAmne(L.index(Object.assign({}, D, { karna: Object.assign({}, D.karna, { regler: [] }) })));
  assert.deepStrictEqual([T.karna, T.ovriga, T.antalKarna, T.antal], [[], [], 0, 0]);
});

test('reglerPerAmne (pluggvy 11): "används i" bara med metoder som finns, utan fältet en tom lista; gamla K-id som M', () => {
  const r = (regel, anv) => Object.assign({ grupp: 'Vektorer', regel, karna: true, kalla: { ruta: 'Definition 1.2' } }, anv === undefined ? {} : { anvands_i: anv });
  const J = L.index(Object.assign({}, D, { karna: Object.assign({}, D.karna, { regler: [r('a', ['M2', 'M9', 'M1', 'M2']), r('b'), r('c', ['M9']), r('d', ['K3'])] }) }));
  const R = L.reglerPerAmne(J).karna[0].regler;
  assert.deepStrictEqual(R.map((x) => x.anvands_i), [['M2', 'M1'], [], [], ['M3']], 'okända och dubbla bort, utan fältet tomt, K3 läses som M3');
  const gammal = JSON.parse(JSON.stringify(D.karna).replace(/"M(\d+)"/g, '"K$1"'));
  gammal.regler = [r('a', ['K1', 'K2'])];
  assert.deepStrictEqual(L.reglerPerAmne(L.index(Object.assign({}, D, { karna: gammal }))).karna[0].regler[0].anvands_i, ['M1', 'M2'], 'helt gammal kärna med K-id');
});

test('lasHash (pluggvy 11): #regler är Räknereglernas vy i Tentakärnan', () => {
  assert.deepStrictEqual(L.lasHash('#regler'), { vy: 'karna', id: null, regler: true });
  assert.deepStrictEqual(L.lasHash('#karna'), { vy: 'karna', id: null });
});

test('hashTitel (pluggvy 11): #regler heter Räkneregler att kunna (bakåtpilen och Fortsätt)', () => {
  assert.strictEqual(L.hashTitel(I, '#regler'), 'Räkneregler att kunna');
  assert.strictEqual(L.hashTitel(I, '#karna'), 'Tentakärnan');
});

test('reglerPerAmne (pluggvy 11): regel utan grupp, null i listan, regel utan karna räknas som övrig', () => {
  const J = L.index(Object.assign({}, D, { karna: Object.assign({}, D.karna, { regler: [
    null, { regel: 'a', karna: true }, { grupp: 'Vektorer', regel: 'b' }, { regel: 'c', karna: false }] }) }));
  const R = L.reglerPerAmne(J);
  assert.deepStrictEqual(R.karna.map((g) => [g.amne, g.regler.map((x) => x.regel)]), [['', ['a']]], 'utan grupp: ämnet tomt');
  assert.deepStrictEqual(R.ovriga.map((g) => [g.amne, g.regler.map((x) => x.regel)]), [['', ['c']], ['Vektorer', ['b']]], 'utan karna: övrig');
  assert.strictEqual(R.antal, 3, 'null räknas inte');
  assert.strictEqual(R.antalKarna, 1);
});

test('reglerPerAmne (pluggvy 11): harAnvands, brickan och om de övriga visas', () => {
  const mk = (regler) => L.index(Object.assign({}, D, { karna: Object.assign({}, D.karna, { regler }) }));
  const med = mk([{ regel: 'a', karna: true, anvands_i: ['M1'] }, { regel: 'b' }]);
  const utan = mk([{ regel: 'a', karna: true, anvands_i: ['M9'] }, { regel: 'b' }]);
  assert.strictEqual(L.reglerPerAmne(med).harAnvands, true);
  assert.strictEqual(L.reglerPerAmne(utan).harAnvands, false, 'bara okända metoder räknas inte');
  assert.strictEqual(L.reglerPerAmne(mk([])).harAnvands, false);
  // Brickan i Metodlistan: antalet att kunna, eller alla när ingen regel är att kunna (aldrig 0).
  assert.strictEqual(L.reglerPerAmne(med).bricka, 1);
  const bara = mk([{ regel: 'a' }, { regel: 'b', grupp: 'Matriser' }]);
  assert.strictEqual(L.reglerPerAmne(bara).bricka, 2, 'bara övriga regler: brickan visar alla');
  // De övriga visas när knappen Visa alla är tryckt, eller direkt när ingen regel är att kunna.
  assert.strictEqual(L.reglerPerAmne(med).visaOvriga, false);
  assert.strictEqual(L.reglerPerAmne(med, true).visaOvriga, true);
  assert.strictEqual(L.reglerPerAmne(bara).visaOvriga, true, 'bara övriga regler: alla visas direkt');
});

test('metodRadText (pluggvy 10, Adam 2026-12-07): obyggt kapitel säger alltid när tentauppgifterna kommer, också med tentauppgifter', () => {
  const J = lasKurs(), o = J.metoder.M3; // avsnitt 2.1, tentauppgifter
  const olast = { klar: false, kapitel: [1, 2] };
  assert.deepStrictEqual(L.metodRadText(J, olast, o, null), { text: 'Tentauppgifterna kommer när kapitel 2 byggs', matare: false });
  const n = o.tentor.length;
  assert.deepStrictEqual(L.metodRadText(J, null, o, null), { text: L.lostaText(0, n), matare: true }, 'allt byggt: lösta med mätare');
  assert.deepStrictEqual(L.metodRadText(J, olast, J.metoder.M1, null).text, J.metoder.M1.tentor.length ? L.lostaText(0, J.metoder.M1.tentor.length) : '', 'kapitel 1 är inläst');
  J.metoder.M3.tentor = [];
  assert.deepStrictEqual(L.metodRadText(J, olast, o, null), { text: 'Tentauppgifterna kommer när kapitel 2 byggs', matare: false }, 'utan tentauppgifter');
  assert.deepStrictEqual(L.metodRadText(J, null, o, null), { text: '', matare: false }, 'byggt och utan tentauppgifter: ingen text');
});

test('lostaIdag (kvittensen): räknar ST.losta med dagens datum, och hur många utan hjälp', () => {
  assert.deepStrictEqual(L.lostaIdag({}, '2026-12-10'), { losta: 0, sjalv: 0 });
  assert.deepStrictEqual(L.lostaIdag(null, '2026-12-10'), { losta: 0, sjalv: 0 });
  let st = L.sattLost({}, '1.1', false, '2026-12-10');
  st = L.sattLost(st, '1.3', true, '2026-12-10');
  st = L.sattLost(st, 't-26-01-15-1', false, '2026-12-10'); // tentauppgifter räknas också
  st = L.sattLost(st, '2.1', false, '2026-12-09'); // igår: räknas inte
  assert.deepStrictEqual(L.lostaIdag(st, '2026-12-10'), { losta: 3, sjalv: 2 });
  assert.deepStrictEqual(L.lostaIdag(L.taBortLost(st, '1.1'), '2026-12-10'), { losta: 2, sjalv: 1 });
});

test('kvittensText: saklig rad (variant B), singular vid en', () => {
  assert.deepStrictEqual(L.kvittensText(false, { losta: 3, sjalv: 2 }), ['Sparad som löst själv.', '3 lösta idag, 2 själv.']);
  assert.deepStrictEqual(L.kvittensText(true, { losta: 3, sjalv: 1 }), ['Sparad som löst med hjälp.', '3 lösta idag, 1 själv.']);
  assert.deepStrictEqual(L.kvittensText(false, { losta: 1, sjalv: 1 }), ['Sparad som löst själv.', '1 löst idag, 1 själv.']);
  assert.deepStrictEqual(L.kvittensText(true, { losta: 1, sjalv: 0 }), ['Sparad som löst med hjälp.', '1 löst idag.'], 'inget "0 själv"');
});

test('kvittensEjSparad (premium 13 dec, fynd 1): kvittensen när sparningen misslyckats', () => {
  assert.strictEqual(L.kvittensEjSparad(false), 'Inte sparad som löst själv än.');
  assert.strictEqual(L.kvittensEjSparad(true), 'Inte sparad som löst med hjälp än.');
});

test('forsokIgen (premium 13 dec, fynd 3): chattfelet ger samma fråga och historiken utan felet', () => {
  const fore = [{ role: 'user', content: 'A?' }, { role: 'assistant', content: 'Svar A.' }];
  const m = fore.concat([{ role: 'user', content: 'B?' }, { role: 'assistant', content: L.CHATTFEL }]);
  assert.strictEqual(L.CHATTFEL, 'Svaret kunde inte hämtas. Försök igen.');
  assert.deepStrictEqual(L.forsokIgen(m), { meddelanden: fore, fraga: 'B?' });
  assert.deepStrictEqual(m.length, 4, 'listan ändras inte');
  assert.strictEqual(L.forsokIgen(fore), null, 'sista svaret kom');
  assert.strictEqual(L.forsokIgen([]), null);
  assert.strictEqual(L.forsokIgen([{ role: 'assistant', content: L.CHATTFEL }]), null, 'ingen fråga före felet');
  assert.strictEqual(L.CHATTGRANS, 'För många frågor just nu. Vänta en stund och försök igen.');
  assert.deepStrictEqual(L.forsokIgen([{ role: 'user', content: 'C?' }, { role: 'assistant', content: L.CHATTGRANS }]), { meddelanden: [], fraga: 'C?' }, 'även gränsen för antal frågor (2026-12-25)');
});

test('chattens gräns per dag: räknas per dag, kan höjas, rör inget annat (2026-12-25)', () => {
  const st = { losta: { a: 1 } }, d = '2026-12-25';
  assert.strictEqual(L.fragorKvar(st, d), 50);
  const ett = L.raknaFraga(st, d);
  assert.strictEqual(L.fragorKvar(ett, d), 49); assert.deepStrictEqual(ett.losta, st.losta); assert.strictEqual(st.fragor, undefined);
  const slut = { fragor: { d, n: 50, extra: 0 } };
  assert.strictEqual(L.fragorKvar(slut, d), 0); assert.strictEqual(L.fragorKvar(slut, '2026-12-26'), 50, 'ny dag');
  assert.strictEqual(L.fragorKvar(L.merFragor(slut, d), d), 20);
  assert.strictEqual(L.fragorKvar(L.merFragor({ fragor: { d, n: 75, extra: 20 } }, d), d), 20, 'även när flera enheter gått över gränsen');
  assert.strictEqual(L.fragorKvar({ fragor: { d, n: 'x' } }, d), 50, 'trasigt värde');
});

test('fallTid (glidande utfällning): 280 ms, 420 ms över 160 px, 0 när höjden inte ändras', () => {
  assert.strictEqual(L.fallTid(100, 100), 0);
  assert.strictEqual(L.fallTid(100, 100.4), 0, 'under en pixel: ingen animation');
  assert.strictEqual(L.fallTid(40, 200), 280);
  assert.strictEqual(L.fallTid(200, 40), 280, 'samma tid när det fälls ihop');
  assert.strictEqual(L.fallTid(40, 201), 420);
  assert.strictEqual(L.fallTid(900, 40), 420);
});

// Avsnittssidans flikar (BESLUT 2026-12-22, variant A): samma mönster som Pluggvyn.
function avsnittKurs(andra) {
  const u = (avsnitt, samling) => ({ avsnitt, samling, text: 'x', kontroll: {} });
  const tu = (nr, avsnitt) => ({ nr, avsnitt, poang: 5, text: 'x', svar: 'y', kontroll: {} });
  return L.index(Object.assign({
    struktur: { kapitel: [{ nr: '1', titel: 'K', avsnitt: [{ nr: '1.1', titel: 'A', sidor: [1, 2] }, { nr: '1.2', titel: 'B', sidor: [3, 4] }, { nr: '1.3', titel: 'C' }] }],
      rutor: [{ typ: 'Definition', nr: '1.1', sida: 1, avsnitt: '1.1' }, { typ: 'Exempel', nr: '1.1.1', sida: 1, avsnitt: '1.1' }, { typ: 'Sats', nr: '1.2', sida: 2, avsnitt: '1.1' }], sidbilder: { 1: 'a', 2: 'b' } },
    uppgifter: { '1.1': u('1.1'), '1.2': u('1.1'), '1.10': u('1.1'), A1: u('1.1', 'Blad 1'), A2: u('1.1', 'Blad 2'), '1.20': u('1.2') },
    tentor: { tentor: [{ id: 'T2', datum: '2025-01-01', uppgifter: [tu('1', ['1.1', '1.2']), tu('2', ['1.1'])] }, { id: 'T1', datum: '2024-01-01', uppgifter: [tu('1', ['1.2']), tu('3', ['1.1'])] }, { id: 'T0', datum: '2023-01-01', uppgifter: [tu('1', ['1.2'])] }], provtentor: [] },
    karna: { grupper: [{ rubrik: 'G', metoder: ['M1', 'M2', 'M3'] }], regler: [], metoder: [
      { id: 'M1', namn: 'Bred', avsnitt: ['1.1', '1.2'], tentor: [{ tenta: 'T2', nr: '1' }, { tenta: 'T1', nr: '1' }, { tenta: 'T0', nr: '1' }], ova: ['1.20'] },
      { id: 'M2', namn: 'Bara här', avsnitt: ['1.1'], tentor: [{ tenta: 'T2', nr: '2' }], ova: ['1.10', '1.2', '1.20'] },
      { id: 'M3', namn: 'Annan', avsnitt: ['1.2'], tentor: [] }] },
    videor: { serier: [], videor: [{ id: 'v1', titel: 'V', avsnitt: ['1.2'] }] } }, andra || {}));
}

test('avsnittFlikar: flikarna i ordning med antal, Fråga utan antal', () => {
  const J = avsnittKurs();
  assert.deepStrictEqual(L.avsnittFlikar(J, '1.1').map((x) => [x.id, x.namn, x.visa]), [['las', 'Läs', 3], ['titta', 'Titta', 0], ['rakna', 'Räkna', 5], ['tenta', 'Tenta', 3], ['fraga', 'Fråga', null]]);
  assert.strictEqual(L.avsnittFlikar(J, '1.2')[0].visa, null, 'bara boksidor: ingen siffra på Läs');
  assert.deepStrictEqual(L.avsnittFlikar(J, '1.3').map((x) => x.id), ['titta', 'rakna', 'tenta', 'fraga'], 'utan sidor och rutor: ingen Läs');
  assert.deepStrictEqual(L.avsnittFlikar(J, '1.3', { olast: true }).map((x) => x.visa), ['–', '–', '–', null], 'inte inläst: streck i stället för 0');
});

test('avsnittFlikar: delar som kursen saknar får ingen flik', () => {
  const J = avsnittKurs({ uppgifter: {}, tentor: null, karna: null, videor: null });
  assert.deepStrictEqual(L.avsnittFlikar(J, '1.1').map((x) => x.id), ['las', 'fraga']);
  assert.deepStrictEqual(L.avsnittFlikar(J, '1.1', { sok: true }).map((x) => x.id), ['las', 'titta', 'fraga'], 'videosöket kan visas: Titta finns');
  const f = { id: 'f', titel: 'F', avsnitt: ['1.1'], forslag: true, lage: 'forslag' };
  assert.strictEqual(L.avsnittFlikar(avsnittKurs({ videor: { serier: [], videor: [f] } }), '1.1')[1].visa, 1, 'obesvarade förslag räknas');
});

test('avsnittRakna: börja med metodernas övningar, sedan resten, bladen ihop', () => {
  const J = avsnittKurs(), r = L.avsnittRakna(J, '1.1'), nr = (l) => l.map((u) => u.nr);
  assert.deepStrictEqual([nr(r.borja), r.metoder], [['1.2', '1.10'], ['M2']], 'bara avsnittets egna uppgifter, i bokens ordning');
  assert.deepStrictEqual(r.grupper.map((g) => [g.namn, nr(g.uppgifter)]), [['Fler ur boken', ['1.1']], ['Blad 1 och Blad 2', ['A1', 'A2']]]);
  const b = L.avsnittRakna(J, '1.2');
  assert.deepStrictEqual([nr(b.borja), b.grupper.map((g) => [g.namn, nr(g.uppgifter)])], [[], [['Boken', ['1.20']]]], 'alla är övningar till metoden: ingen uppdelning');
});

test('avsnittTenta: metoderna närmast avsnittet först, tentauppgifterna och antalet tentor', () => {
  const J = avsnittKurs(), t = L.avsnittTenta(J, '1.1', new Date('2025-06-01'));
  assert.deepStrictEqual(t.metoder.map((m) => [m.o.id, m.egen, m.antal]), [['M2', true, 1], ['M1', false, 3]]);
  assert.deepStrictEqual(t.uppgifter.map((x) => x.nyckel), ['t-T2-1', 't-T2-2', 't-T1-3']);
  assert.strictEqual(t.tentor, 2, 'tentor där avsnittet behövdes');
  assert.deepStrictEqual(L.avsnittTenta(J, '1.3', new Date()), { metoder: [], uppgifter: [], tentor: 0 });
});
