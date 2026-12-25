// Uppstartens logik: stegen, deras läge, filtyper, delning av stora PDF:er och kurs.json.
// Rena funktioner utan DOM, testade i tests/uppstart.test.js. Beslut: docs/BESLUT.md
// ("Onboarding", "Mina kurser och uppstarten").
(function (root) {
  'use strict';

  // Ordning efter vikt (Adam 2026-11-01).
  var STEG = [
    { id: 'kurs', etikett: 'Kurs' },
    { id: 'tentor', etikett: 'Gamla tentor' },
    { id: 'bok', etikett: 'Kursbok' },
    { id: 'videor', etikett: 'Videor' },
    { id: 'kursplan', etikett: 'Kursplan' },
    { id: 'schema', etikett: 'Tentadatum' },
    { id: 'info', etikett: 'Kursinformation' },
    { id: 'val', etikett: 'Inställningar' },
    { id: 'klart', etikett: 'Sammanfattning' }
  ];

  // Format som fillagret tar emot (20 MiB per fil). Övrigt sparas som PDF först.
  var TYPER = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', heic: null,
    txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', json: 'application/json' };
  var MAX = 20 * 1024 * 1024;
  function filtyp(namn) {
    var m = /\.([a-z0-9]+)$/i.exec(String(namn || '')), ext = m ? m[1].toLowerCase() : '';
    var typ = TYPER[ext];
    if (typ) return { ok: true, typ: typ, ext: ext };
    var tips = ext === 'heic' ? 'Spara bilden som JPG eller PNG först.' : /^(docx?|pptx?|odt|pages|key|rtf)$/.test(ext) ? 'Spara som PDF först (Arkiv → Exportera som PDF).' :
      /^(html?|webarchive|mhtml)$/.test(ext) ? 'Spara sidan som PDF först (Skriv ut → Spara som PDF).' : /^(zip|rar|7z)$/.test(ext) ? 'Packa upp och lägg till filerna en och en.' : 'Spara som PDF eller bild först.';
    return { ok: false, typ: null, ext: ext, tips: tips };
  }
  // Hur en stor PDF delas: jämnt fördelade sidintervall så att varje del bör hamna under gränsen.
  function delaPlan(sidor, bytes, max) {
    max = max || MAX;
    if (bytes <= max) return [[0, sidor - 1]];
    var n = Math.min(sidor, Math.ceil(bytes / (max * 0.85))), ut = [], per = sidor / n;
    for (var i = 0; i < n; i++) ut.push([Math.round(i * per), Math.round((i + 1) * per) - 1]);
    return ut.filter(function (r) { return r[1] >= r[0]; });
  }
  function storlek(b) { return b >= 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' kB'; }

  // Stegets läge ur svaren: 'klart' | 'hoppat' | 'tomt'.
  function harText(s, n) { return String(((s.text || {})[n]) || '').trim().length > 0; }
  // Filgrupperna i uppstarten, i den ordning de visas i "Flytta till".
  var GRUPPER = [['tentor', 'Gamla tentor'], ['bok', 'Kursbok'], ['lektioner', 'Lektionsblad'], ['kursplan', 'Kursplan'], ['schema', 'Schema'], ['info', 'Kursinformation'], ['ovrigt', 'Övrigt material']];
  var MAXTEXT = 100000;
  function harFiler(s, grupp) { return ((s.filer || {})[grupp] || []).length > 0; }
  function lage(s, id) {
    s = s || {};
    var lankar = s.lankar || {}, inst = s.installningar || {}, klart;
    if (id === 'kurs') klart = !!String(s.namn || '').trim();
    else if (id === 'tentor') klart = harFiler(s, 'tentor');
    else if (id === 'bok') klart = harFiler(s, 'bok') || harFiler(s, 'lektioner');
    else if (id === 'videor') klart = (lankar.videor || []).length > 0 || !!inst.videosok || !!inst.intuition;
    else if (id === 'kursplan') klart = harFiler(s, 'kursplan') || !!lankar.kursplan || harText(s, 'kursplan');
    else if (id === 'schema') klart = !!s.tentadatum || harFiler(s, 'schema');
    else if (id === 'info') klart = harFiler(s, 'info') || harFiler(s, 'ovrigt') || !!lankar.info || !!inst.canvas || harText(s, 'info');
    else if (id === 'val' || id === 'klart') klart = !!(s.besokt || {})[id];
    if (klart) return 'klart';
    return (s.hoppat || {})[id] ? 'hoppat' : 'tomt';
  }
  function sammanfattning(s) {
    return STEG.filter(function (x) { return x.id !== 'klart' && x.id !== 'val'; }).map(function (x) { return { id: x.id, etikett: x.etikett, lage: lage(s, x.id) }; });
  }
  // Ny kurs på en sida (kort 6.7/02, BESLUT 2026-12-05): fem delar som fälls ut på plats, med de gamla stegen inuti.
  var DELAR = [
    { id: 'tentor', namn: 'Gamla tentor', steg: ['tentor'], tom: 'Viktigast: visar vad som testas' },
    { id: 'bok', namn: 'Kursbok och blad', steg: ['bok'], tom: 'Avsnitt, uppgifter och facit' },
    { id: 'videor', namn: 'Videor', steg: ['videor'], tom: 'Valfritt' },
    { id: 'ovrigt', namn: 'Övrigt om kursen', steg: ['kursplan', 'schema', 'info'], tom: 'Kursplan, tentadatum och kursinformation' },
    { id: 'val', namn: 'Inställningar', steg: ['val'], tom: '' }
  ];
  function delForSteg(steg) {
    if (steg === 'klart') return 'bygg';
    var d = DELAR.filter(function (x) { return x.steg.indexOf(steg) >= 0; })[0];
    return d ? d.id : null;
  }
  var MAN = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  function kortDatum(d) { return Number(d.slice(8, 10)) + ' ' + MAN[Number(d.slice(5, 7)) - 1]; }
  function antal(n, en, flera) { return n + ' ' + (n === 1 ? en : flera); }
  function arLosning(namn) { return LOSN_RE.test(String(namn || '').replace(/\.[a-z0-9]+$/i, '')); }
  function antalBocker(filer) { var sedda = {}, n = 0; filer.forEach(function (f) { if (f.delAv) { if (!sedda[f.delAv]) { sedda[f.delAv] = 1; n++; } } else n++; }); return n; }
  function delRad(s, id) {
    var f = s.filer || {}, inst = s.installningar || {}, d = [];
    if (id === 'tentor') {
      var t = f.tentor || [], l = t.filter(function (x) { return arLosning(x.namn); }).length, p = t.filter(function (x) { return x.provtenta; }).length;
      if (t.length) { d.push(antal(t.length - l, 'tenta', 'tentor')); if (l) d.push(antal(l, 'lösning', 'lösningar')); return d.join(', ') + (p ? ', varav ' + p + ' provtenta' : ''); }
    } else if (id === 'bok') {
      var b = antalBocker(f.bok || []), bl = (f.lektioner || []).length;
      if (b) d.push(antal(b, 'kursbok', 'kursböcker')); if (bl) d.push(antal(bl, 'blad', 'blad'));
    } else if (id === 'videor') {
      if (((s.lankar || {}).videor || []).length) d.push('egna länkar'); if (inst.videosok) d.push('sök per avsnitt'); if (inst.intuition) d.push('intuitionsserie');
    } else if (id === 'ovrigt') {
      if (lage(s, 'kursplan') === 'klart') d.push('kursplan');
      if (giltigtDatum(s.tentadatum)) d.push('tenta ' + kortDatum(s.tentadatum));
      if (harFiler(s, 'info') || harText(s, 'info') || (s.lankar || {}).info) d.push('kursinformation');
      if (harFiler(s, 'ovrigt')) d.push(antal(f.ovrigt.length, 'övrig fil', 'övriga filer'));
    } else if (id === 'val') {
      d.push(inst.figur === '3d' ? '3D-figurer' : 'platta figurer'); if (inst.ledtrad !== false) d.push('ledtråd'); if (inst.plan) d.push('nedräkning');
    }
    if (!d.length) return DELAR.filter(function (x) { return x.id === id; })[0].tom;
    var r = d.join(', '); return r.charAt(0).toUpperCase() + r.slice(1);
  }
  // Frågor som kräver ett svar i en del (kort 01). Bara fall som setts i riktigt material (CLAUDE.md):
  // ett kompendium i två filer blev två kursböcker i 6.7.
  function bokEnheter(filer) { var ut = [], per = {}; filer.forEach(function (f) { if (f.delAv) { if (!per[f.delAv]) { per[f.delAv] = []; ut.push(per[f.delAv]); } per[f.delAv].push(f); } else ut.push([f]); }); return ut; }
  function bokFraga(s) {
    s = s || {}; var n = bokEnheter((s.filer || {}).bok || []).length;
    return n >= 2 && !(s.bokSvar && s.bokSvar.flera === n) ? { antal: n } : null; // svaret gäller så många böcker; fler eller färre frågar igen
  }
  // "Ja, samma bok": alla filer får samma delAv i namnordning (siffror som tal); en delad PDF behåller sin ordning.
  function slaIhopBocker(filer, delAv) {
    var e = bokEnheter(filer);
    e.sort(function (a, b) { return String(a[0].namn).localeCompare(String(b[0].namn), 'sv', { numeric: true }); });
    return [].concat.apply([], e).map(function (f) { var x = Object.assign({}, f); x.delAv = delAv; x.ihop = true; if (e.length > 1) { delete x.bokmarken; delete x.sidnummer; delete x.toppar; } return x; });
  }
  function fragor(s, id) { var b = id === 'bok' ? bokFraga(s) : null; return b ? [{ typ: 'bok', antal: b.antal }] : []; }
  function delar(s) {
    s = s || {};
    return DELAR.map(function (x) {
      var fr = fragor(s, x.id), klar = x.id === 'val' || x.steg.some(function (st) { return lage(s, st) === 'klart'; });
      var l = fr.length ? 'kolla' : klar ? 'klart' : 'tomt';
      return { id: x.id, namn: x.namn, steg: x.steg, lage: l, rad: delRad(s, x.id), fragor: fr, oppen: fr.length > 0 || (x.id === 'tentor' && l === 'tomt') };
    });
  }
  function kanBygga(s) { return lage(s, 'kurs') === 'klart'; }

  // Videolänkar: en per rad, bara YouTube (videor, spellistor, kanaler). Ger rena länkar och de som inte gick att läsa.
  function videolankar(text) {
    var ok = [], fel = [];
    String(text || '').split(/[\n,\s]+/).map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (x) {
      var u = /^https?:\/\//.test(x) ? x : 'https://' + x;
      if (/^https:\/\/(www\.|m\.)?(youtube\.com\/(watch\?v=|playlist\?list=|@|channel\/|c\/)|youtu\.be\/)/i.test(u.replace(/^http:/, 'https:'))) { if (ok.indexOf(u) < 0) ok.push(u.replace(/^http:/, 'https:')); }
      else fel.push(x);
    });
    return { ok: ok, fel: fel };
  }
  function giltigtDatum(d) { return /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) && !isNaN(new Date(d + 'T12:00:00').getTime()); }

  // kurs.json enligt docs/DATAFORMAT.md, ur uppstartens svar.
  function kursJson(s) {
    var inst = s.installningar || {}, u = function (id) { return lage(s, id) === 'klart' ? 'tillagt' : 'overhoppat'; };
    var k = {
      namn: String(s.namn || '').trim(), kod: String(s.kod || '').trim() || null, larosate: String(s.larosate || '').trim() || null,
      tentadatum: giltigtDatum(s.tentadatum) ? s.tentadatum : null,
      underlag: { tentor: u('tentor'), bok: u('bok'), videor: u('videor'), kursplan: u('kursplan'), schema: u('schema'), info: u('info') },
      installningar: { figur: inst.figur === '3d' ? '3d' : 'platta', ledtrad: inst.ledtrad !== false, plan: !!inst.plan, videosok: !!inst.videosok, intuition: !!inst.intuition, canvas: !!inst.canvas },
      varningar: []
    };
    if (k.underlag.tentor === 'overhoppat') k.varningar.push('Inga gamla tentor: Tentakärnan och Gamla tentor saknas.');
    return k;
  }
  function nyttId(namn, slump) {
    var bas = String(namn || 'kurs').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'kurs';
    return bas + '-' + (slump || Math.random().toString(36).slice(2, 7));
  }

  /* ---------- Bygget ---------- */
  // Portalen publiceras direkt efter kursboken (grundportal) och fylls sedan på medan den används (BESLUT 2026-11-03).
  var BYGGSTEG = { motor: 'Hämtar mallen', hamta: 'Hämtar filerna', forbered: 'Läser kursboken', grundportal: 'Portalen öppnas', avgransning: 'Avgränsning och examination',
    uppgifter: 'Bokens uppgifter', tentor: 'Tentor', blad: 'Lektionsblad', videor: 'Videoförslag', portal: 'Sätter ihop och kontrollerar' };
  var BYGGORDNING = ['motor', 'hamta', 'forbered', 'grundportal', 'avgransning', 'uppgifter', 'tentor', 'blad', 'portal'];
  var LOSN_RE = /[\s_\-]*(l[oö]sn(ing(ar|sförslag)?)?|losningar|solutions?|sol|facit|svar)$/i;
  // Grov uppskattning av byggtiden i minuter. Kalibreras mot verkliga byggen (BESLUT 2026-11-01).
  // Kalibrerad 2026-12-01: tentor och blad skrivs parallellt. Provkursen (5 tentor, 3 blad, videosök) tog
  // 6,5 minuter, kapitelbyggen 4–4,3; videosöket ~1,5. Före: 8 + 20 (bok) + 5/tenta + 2/blad (≈ 9 gånger för högt).
  // Ett kapitel till (också Bygg om) tar ungefär lika lång tid som kursens förra bygge, när det är mätt (b = bygg/<kurs>,
  // BESLUT 2026-12-22): LA2 tog 15 minuter, formeln sa 5.
  function uppskattning(s, foljande, b) {
    var f = (s && s.filer) || {}, utan = function (l) { return (l || []).filter(function (x) { return !LOSN_RE.test(String(x.namn).replace(/\.[a-z0-9]+$/i, '').replace(/\s*\(\d+\)$/, '')); }).length; };
    var tentor = utan(f.tentor), blad = utan(f.lektioner), video = (s && s.installningar && s.installningar.videosok) ? 1 : 0;
    var min = foljande ? 4 + video : 4 + 0.5 * tentor + 0.5 * blad + video;
    var matt = foljande && b && b.status === 'klar' ? (Date.parse(b.uppdaterad) - Date.parse(b.startad)) / 60000 : 0;
    if (matt > min && matt <= 90) min = matt;
    return { minuter: min, tentor: tentor, blad: blad, bok: !!(f.bok || []).length };
  }
  // Kapitlens läge ur statusdokumentets delar (grund.py innehall): {lista, klara, totalt, nasta} eller null.
  function kapitelLage(b) {
    var l = b && b.delar && b.delar.kapitel_lista;
    if (!l || !l.length) return null;
    var klara = l.filter(function (x) { return x.klar; }).length, nasta = null;
    for (var i = 0; i < l.length; i++) if (!l[i].klar) { nasta = l[i].nr; break; }
    return { lista: l, klara: klara, totalt: l.length, nasta: nasta };
  }
  // Medan ett bygge pågår: kapitlet som "Lägg i kö" lägger till (det första olästa som inte byggs eller redan står i
  // kön), eller null. Kön ligger i byggko/<kurs>; körningen flyttar den till portalens kö (BESLUT 2026-11-30).
  function koKapitel(b, ko) {
    var kl = kapitelLage(b);
    if (!kl) return null;
    var upptagna = ((ko && ko.poster) || []).map(function (p) { return String(p.nr); });
    if (b.kapitel && b.kapitel.length) upptagna.push(String(b.kapitel[0]));
    else if (kl.nasta) upptagna.push(String(kl.nasta));
    var x = kl.lista.filter(function (k) { return !k.klar && upptagna.indexOf(String(k.nr)) < 0; })[0];
    return x ? String(x.nr) : null;
  }
  // Det som står på tur i portalens kö (statusens ko_portal, skriven av körningens steg 11; uppgiftskort 6.6/02, BESLUT
  // 2026-12-01): {rubrik, kapitel} eller null. Portalen startar det när den är öppen och kan inte skriva här.
  function paTur(b) {
    var p = b && b.ko_portal && b.ko_portal[0];
    if (!p) return null;
    var nr = String(p.nr);
    return { rubrik: (p.typ === 'avsnitt' ? 'Avsnitt ' : 'Kapitel ') + nr + ' står på tur', kapitel: nr.split('.')[0] };
  }
  // Vad startknappen gör: {text, kapitel} eller null medan bygget pågår eller när allt är byggt.
  function byggVal(b, bl) {
    if (bl === 'kor' || bl === 'startar' || bl === 'vantar') return null;
    if (bl === 'ingen' || !b || !b.portal) return { text: 'Bygg grunden', kapitel: null };
    if (bl === 'fel' || bl === 'tyst') return { text: 'Fortsätt bygget', kapitel: b.kapitel || null };
    var kl = kapitelLage(b);
    if (kl) return kl.nasta ? { text: 'Bygg kapitel ' + kl.nasta, kapitel: [kl.nasta] } : null;
    return { text: 'Bygg nästa kapitel', kapitel: null };
  }
  // Raden "Videoförslag till kapitel N" i byggrutan (spec 6.3); null utan förslag eller medan bygget pågår.
  function videoRad(b, bl) {
    var v = b && b.videoforslag;
    if (!v || !v.kapitel || !(v.antal > 0) || bl === 'kor' || bl === 'startar' || bl === 'vantar') return null;
    return { text: 'Videoförslag till kapitel ' + v.kapitel, hash: '#kap-' + v.kapitel };
  }
  // Byggrutan, variant B (kort 6.6/05, BESLUT 2026-12-09): läget till vänster (Nu-blocket med stegmätare, Detaljer
  // under), det man kan göra till höger (ett block med huvudknappen och vad varje val betyder, och Kön medan bygget
  // pågår). Skiss: docs/forslag/byggruta/skiss-2.html. b = bygg/<kurs>, bl = byggLage(), ko = byggko/<kurs>,
  // o = {u: uppskattning(), nu, sett (som i byggLage), pakopplat, kanKo, kanBygga, omBygg}; pakopplat, kanKo och kanBygga är
  // sanna om de saknas; omBygg = Bygg om ett kapitel är utfällt: '' innan ett kapitel är valt, annars kapitlet.
  // Ger {ton: nu|patur|klar|fel|vila, ikon, rubrik, titel, innehall, chips, mater, marken, portal, video, gor, ko}:
  //   chips/val.chips = [{text, ikon?, stil?}] (ikon: klocka|moln|gnista|spara, stil: bra);
  //   mater = {steg: [{namn, lage: klar|kor|fel|''}], nr, av, namn, text, del} eller null;
  //   marken = [{nr, lage}] eller null, lägena är CSS-klasserna klar, byggs, iko (Mina kursers kö), patur,
  //   avbrot, '';
  //   portal = '' | 'prim' | 'sek' (Öppna portalen i Nu medan bygget pågår);
  //   gor = {rubrik, omval?: [{nr, vald}] (kapitlen att välja mellan), val: [{vad: bygg|kurs|portal|omval, stil, text, kapitel?, av?, avbryt?, om?, chips}]} eller null;
  //   ko = {rader: [{typ, nr, namn, text}], lagg: {nr, stil, text, efter} eller null} eller null.
  // Knapparna, Detaljer och HTML ritar app.js.
  function byggVy(b, bl, ko, o) {
    o = o || {};
    var namn = function (typ, nr) { return (typ === 'avsnitt' ? 'avsnitt ' : 'kapitel ') + nr; };
    var stor = function (t) { return t.charAt(0).toUpperCase() + t.slice(1); };
    var kap = b && b.kapitel && b.kapitel.length ? String(b.kapitel[0]) : null;
    var vadLiten = kap ? namn(kap.indexOf('.') > 0 ? 'avsnitt' : 'kapitel', kap) : 'grunden', vad = stor(vadLiten);
    var poster = (ko && ko.poster) || [], t = bl === 'vantar' ? paTur(b) : null, kl = kapitelLage(b), pagar = bl === 'kor' || bl === 'startar';
    var felLage = bl === 'fel' || bl === 'tyst', portal = !!(b && b.portal), pakopplat = o.pakopplat !== false;
    var iKo = poster.map(function (p) { return String(p.nr).split('.')[0]; }), aktiv = kap && kap.split('.')[0];
    var marken = kl ? kl.lista.map(function (x) {
      var nr = String(x.nr), l = x.klar ? 'klar' : '';
      if (!x.klar && pagar && nr === aktiv) l = 'byggs';
      else if (!x.klar && felLage && nr === aktiv) l = 'avbrot';
      else if (!x.klar && t && nr === t.kapitel) l = 'patur';
      else if (!x.klar && pagar && iKo.indexOf(nr) >= 0) l = 'iko';
      return { nr: nr, lage: l };
    }) : null;
    var kostnad = function () { return (o.u ? [{ ikon: 'klocka', text: tidText(o.u.minuter) }] : []).concat([{ ikon: 'gnista', text: 'Claude-användning' }]); };
    // Startknappen ur byggVal; grå med skälet när bygget inte är påkopplat, grå utan kursnamn.
    var bygg = function (val, stil, chips) {
      var x = { vad: 'bygg', stil: stil, text: val.text, chips: chips };
      if (val.kapitel) x.kapitel = val.kapitel;
      if (!pakopplat) { x.av = true; x.chips = [{ text: 'Bygget är inte påkopplat för den här sidan' }]; } else if (o.kanBygga === false) x.av = true;
      return x;
    };
    var v = { ton: 'nu', ikon: '', rubrik: 'Nu', titel: '', innehall: [], chips: [], mater: null, marken: marken, portal: '', video: null, gor: null, ko: null };
    // Stegmätaren: ett segment per steg; steget som kör (eller stannade), annars det första som inte är klart.
    var st = (b && b.steg) || {};
    if (pagar || (felLage && Object.keys(st).length)) {
      var ord = b.ordning && b.ordning.length ? b.ordning : BYGGORDNING, i = -1;
      var seg = ord.map(function (sid) {
        var l = (st[sid] || {}).lage;
        return { namn: BYGGSTEG[sid] || sid, lage: l === 'klar' || l === 'hoppad' ? 'klar' : l === 'kor' ? (bl === 'tyst' ? 'fel' : 'kor') : l === 'fel' ? 'fel' : '' };
      });
      for (var j = 0; j < seg.length && i < 0; j++) if (seg[j].lage === 'kor' || seg[j].lage === 'fel') i = j;
      for (j = 0; j < seg.length && i < 0; j++) if (seg[j].lage === '') i = j;
      if (i < 0) i = seg.length - 1;
      else if (felLage) seg[i].lage = 'fel';
      var text = felLage ? '' : ((st[ord[i]] || {}).text || ''), m = /(\d+) av (\d+)/.exec(text);
      v.mater = { steg: seg, nr: i + 1, av: seg.length, namn: seg[i].namn, text: text, del: m && +m[2] > 0 ? Math.min(1, m[1] / m[2]) : 0 };
    }
    if (pagar) {
      v.titel = vad + (bl === 'startar' ? ' startar' : ' byggs');
      if (bl === 'startar' && klocka(b.startad)) v.chips.push({ ikon: 'klocka', text: 'startade ' + klocka(b.startad) });
      v.chips.push({ ikon: 'moln', text: 'körs i molnet · sidan kan stängas' });
      // Kön (BESLUT 2026-11-30): ett bygge i taget, varje post startar efter den före.
      var rader = poster.map(function (p, k) { return { typ: p.typ, nr: String(p.nr), namn: stor(namn(p.typ, p.nr)), text: 'startar efter ' + (k ? namn(poster[k - 1].typ, poster[k - 1].nr) : vadLiten) }; });
      var kk = o.kanKo !== false ? koKapitel(b, ko) : null, sist = poster[poster.length - 1];
      var lagg = kk ? { nr: kk, stil: rader.length ? 'sek' : 'prim', text: 'Lägg kapitel ' + kk + ' i kö', efter: sist ? 'startar efter ' + namn(sist.typ, sist.nr) : 'startar när ' + vadLiten + ' är klar' + (kap ? 't' : '') } : null;
      if (rader.length || lagg) v.ko = { rader: rader, lagg: lagg };
      if (portal) v.portal = rader.length ? 'prim' : 'sek';
    } else if (bl === 'vantar') {
      v.ton = 'patur'; v.titel = t.rubrik;
      var nar = klocka(b.uppdaterad);
      v.chips.push({ ikon: 'spara', text: vadLiten + ' klar' + (kap ? 't' : '') + (nar ? ' ' + nar : '') });
      if (portal) {
        var klara = kl ? kl.lista.filter(function (x) { return x.klar; }).map(function (x) { return String(x.nr); }) : [];
        var lopande = klara.length > 1 && klara.every(function (n, k) { return +n === +klara[0] + k; });
        var plugga = !klara.length ? 'det som är byggt går att plugga' : klara.length === 1 ? 'kapitel ' + klara[0] + ' är klart att plugga'
          : 'kapitel ' + (lopande ? klara[0] + '–' + klara[klara.length - 1] : klara.slice(0, -1).join(', ') + ' och ' + klara[klara.length - 1]) + ' är klara att plugga';
        v.gor = { rubrik: 'Plugga under tiden', val: [{ vad: 'portal', stil: 'prim', text: 'Öppna portalen', chips: [{ ikon: 'spara', stil: 'bra', text: plugga },
          { ikon: 'moln', text: t.rubrik.replace(/ står på tur$/, '').toLowerCase() + ' byggs under tiden; startar inom någon minut när portalen är öppen' }] }] };
      }
    } else if (bl === 'klar') {
      var nastaVal = byggVal(b, bl);
      v.ton = 'klar';
      v.titel = kl && !nastaVal ? 'Alla ' + kl.totalt + ' kapitel är byggda' : kap ? vad + ' byggt' : 'Grunden byggd';
      var sm = String((b && b.sammanfattning) || '').replace(/\.\s*$/, '');
      if (sm && sm !== v.titel && sm !== 'Grunden är byggd') v.chips.push({ text: sm });
      if (kl && !nastaVal) delarRader({ tentor: (b.delar || {}).tentor, blad: (b.delar || {}).blad }).forEach(function (d) { v.chips.push({ text: d }); });
      var val = [];
      if (portal) val.push({ vad: 'kurs', stil: 'prim', text: 'Öppna kursen' });
      if (nastaVal) val.push(bygg(nastaVal, portal ? 'sek' : 'prim', kostnad()));
      // Bygg om ett kapitel (kort 6.6/07, BESLUT 2026-12-22): knappen fäller ut valet av kapitel, bara bland de byggda.
      var byggda = kl && pakopplat && o.kanBygga !== false ? kl.lista.filter(function (x) { return x.klar; }).map(function (x) { return String(x.nr); }) : [];
      if (byggda.length) val.push({ vad: 'omval', stil: 'sek', text: 'Bygg om ett kapitel', chips: [] });
      if (val.length) v.gor = { rubrik: 'Nästa steg', val: val };
      if (byggda.length && o.omBygg != null) {
        var vald = byggda.indexOf(String(o.omBygg)) >= 0 ? String(o.omBygg) : null;
        var omb = bygg({ text: vald ? 'Bygg om kapitel ' + vald : 'Bygg om', kapitel: vald ? [vald] : null }, 'prim', kostnad());
        omb.avbryt = 'Avbryt'; omb.om = true; if (!vald) omb.av = true;
        omb.chips.push({ ikon: 'spara', stil: 'bra', text: 'framstegen ligger kvar' });
        v.gor = { rubrik: 'Bygg om ett kapitel', omval: byggda.map(function (nr) { return { nr: nr, vald: nr === vald }; }), val: [omb] };
      }
    } else if (felLage) {
      v.ton = 'fel'; v.ikon = bl === 'tyst' ? '?' : '!';
      if (bl === 'fel') v.titel = kap ? vad + ' stannade' : 'Bygget av grunden stannade';
      else {
        var senast = Math.max(Date.parse(b.uppdaterad || b.startad || 0) || 0, o.sett || 0), min = Math.max(0, Math.floor(((o.nu || Date.now()) - senast) / 60000));
        v.titel = senast ? 'Inget hörts från bygget på ' + min + ' min' : 'Inget hörts från bygget på en stund';
        if (senast) v.chips.push({ ikon: 'klocka', text: 'senast hört ' + klocka(senast) });
      }
      var fv = [bygg(byggVal(b, bl), 'prim', [{ ikon: 'spara', stil: 'bra', text: 'det som är gjort sparas' }].concat(kostnad()))];
      // Ett ombygge som stannat börjar om som ombygge; det gamla innehållet finns kvar tills dess.
      if (b.om && kap) { fv[0].om = true; if (!fv[0].av) fv[0].chips[0].text = 'det gamla innehållet finns kvar'; }
      if (portal) fv.push({ vad: 'portal', stil: 'sek', text: 'Öppna portalen', chips: [{ text: 'visar det som redan är byggt' }] });
      v.gor = { rubrik: 'Gör så här:', val: fv };
    } else {
      // Första bygget: inget har startat, så rubriken säger inte "byggs" och inte att sidan kan stängas.
      var n = o.u || {};
      v.ton = 'vila'; v.rubrik = 'Första bygget'; v.titel = 'Grunden byggs först';
      v.chips = [{ text: 'sedan ett kapitel i taget' }];
      v.innehall = ['Kapitel och satser', 'Uppgifter med facit'].concat(n.tentor ? [n.tentor + (n.tentor === 1 ? ' tenta' : ' tentor')] : [], n.blad ? [n.blad + ' blad'] : [], ['Avgränsning']);
      v.gor = { rubrik: 'Nästa steg', val: [bygg({ text: 'Bygg grunden', kapitel: null }, 'prim', kostnad())] };
    }
    var vr = videoRad(b, bl);
    if (vr) v.video = { text: vr.text, hash: vr.hash, iDetaljer: felLage };
    return v;
  }
  // Rader som 'Kapitel 2 av 5' ur delar.kapitel/tentor/blad (par [klara, totalt]); delar utan totalt hoppas över.
  function delarRader(delar) {
    var rader = [];
    [['kapitel', 'Kapitel'], ['tentor', 'Tentor'], ['blad', 'Blad']].forEach(function (x) {
      var p = delar && delar[x[0]];
      if (p && p[1] > 0) rader.push(x[1] + ' ' + p[0] + ' av ' + p[1]);
    });
    return rader;
  }
  // Klockslaget för en tidsstämpel i lokal tid ("13:21"); tomt om den inte går att läsa.
  function klocka(t) {
    var d = new Date(t || NaN); if (isNaN(d.getTime())) return '';
    return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  function tidText(min) { return min < 60 ? 'ca ' + Math.max(5, Math.round(min / 5) * 5) + ' minuter' : 'ca ' + (Math.round(min / 30) / 2).toString().replace('.', ',') + ' timmar'; }
  // Byggets läge ur statusdokumentet: ingen | startar | kor | klar | fel | tyst (inget hörts på länge).
  // sett = när sidan själv senast såg dokumentet ändras; körningens egna tider kan vara fel
  function byggLage(b, nu, sett) {
    if (!b || !b.status) return 'ingen';
    var senast = Math.max(Date.parse(b.uppdaterad || b.startad || 0) || 0, sett || 0), tyst = (nu || Date.now()) - senast;
    if (b.status === 'klar') return b.ko_portal && b.ko_portal.length ? 'vantar' : 'klar';
    if (b.status === 'fel') return 'fel';
    if (b.status === 'startar') return tyst > 10 * 60000 ? 'tyst' : 'startar';
    return tyst > 25 * 60000 ? 'tyst' : 'kor';
  }


  /* ---------- Gissad grupp för den samlade släppzonen (FORBATTRINGAR 15, BESLUT 2026-11-11) ---------- */
  // Utan AI: filnamnet, sedan titeln i PDF:ens metadata, sedan ett datum, sedan sidantal och bokmärken.
  // Ingen träff eller motstridiga träffar ger Övrigt, märkt osäker.
  var NYCKELORD = [
    ['tentor', /tenta|\bexams?\b|dugga/],
    ['kursplan', /kursplan|syllabus/],
    ['schema', /schema|timeedit/],
    ['lektioner', /lektion|[oö]vning|blad/],
    ['info', /\bkurs ?pm\b|\bpm\b|kursinfo|studiehandledning/],
    ['bok', /kompendium|kursbok|\bbok\b|textbook/]
  ];
  // Portalens länk ur bygg/<kurs>, om den går till en artefakt på claude.ai (säkerhet 2026-12-22; samma som i sida/logik.js).
  function sakerLank(u) { return typeof u === 'string' && /^https:\/\/claude\.ai\/(code\/)?artifact\/[A-Za-z0-9-]+$/.test(u) ? u : null; }
  // Kopplingen till bygget (installning/bygg), eller null om något värde kan vara fri text: den skickas till en uppgift (granskningen 2026-12-24).
  function byggKoppling(c) {
    var enkel = /^[A-Za-z0-9_-]{1,80}$/;
    return c && enkel.test(c.trigger || '') && sakerLank(c.sida) && sakerLank(c.motor) && (!c.kurs || enkel.test(c.kurs)) && (!c.modell || /^[a-z0-9.-]{1,40}$/.test(c.modell)) ? c : null;
  }
  function rensa(t) { return String(t || '').toLowerCase().replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim(); }
  function traffar(t) {
    t = rensa(t);
    var ut = NYCKELORD.filter(function (n) { return n[1].test(t); }).map(function (n) { return n[0]; });
    if (!ut.length && /^[rl] ?\d+$/.test(t)) ut.push('lektioner'); // "R3", "L2" som i bygg/filer.py samlingsnamn
    return ut;
  }
  function harDatum(t) {
    var giltig = function (m, d) { return +m >= 1 && +m <= 12 && +d >= 1 && +d <= 31; }, m;
    if ((m = /(?:^|\D)(?:19|20)\d{2}-?(\d{2})-?(\d{2})(?!\d)/.exec(t)) && giltig(m[1], m[2])) return true;
    return !!((m = /(?:^|\D)\d{2}(\d{2})(\d{2})(?!\d)/.exec(t)) && giltig(m[1], m[2]));
  }
  function gissaGrupp(namn, info) {
    info = info || {};
    var stam = String(namn || '').replace(/\.[a-z0-9]+$/i, '').replace(/\s*\(\d+\)$/, '').trim(), m = LOSN_RE.exec(stam);
    var losning = !!m, bas = m ? stam.slice(0, m.index).replace(/[\s_\-]+$/, '') : stam;
    var svar = function (g) { return { grupp: g || 'ovrigt', osaker: !g, losning: losning }; };
    var kallor = [traffar(bas), traffar(info.titel)];
    for (var i = 0; i < kallor.length; i++) {
      if (kallor[i].length === 1) return svar(kallor[i][0]);
      if (kallor[i].length > 1) return svar(null);
    }
    if (harDatum(bas)) return svar('tentor');
    if (!losning && ((info.sidor || 0) >= 80 || (info.bokmarken || 0) >= 8)) return svar('bok');
    return svar(null);
  }

  /* ---------- Hjulet (geometri som dragshift/radial.py) ---------- */
  var HJUL = { R_UT: 158, R_IN: 60, NAV: 50, GLIPA: 3.2 };
  // Delens vinklar i grader, 0 = klockan tre, moturs. Första delen mitt på klockan tolv, sedan medurs.
  function hjulVinklar(n, i) {
    var span = 360 / n, start = 90 + span / 2 - (i + 1) * span;
    return [start + HJUL.GLIPA / 2, start + span - HJUL.GLIPA / 2];
  }
  // dx, dy från hjulets mitt i skärmens koordinater (y nedåt). -2 = navet, -1 = utanför, annars delens index.
  function hjulTraff(dx, dy, n) {
    var d = Math.sqrt(dx * dx + dy * dy);
    if (d <= HJUL.NAV + 4) return -2;
    if (d > HJUL.R_UT + 30 || !n) return -1;
    var ang = ((Math.atan2(-dy, dx) * 180 / Math.PI) % 360 + 360) % 360;
    var rel = ((90 + 180 / n - ang) % 360 + 360) % 360;
    return Math.floor(rel / (360 / n)) % n;
  }
  function tal(x) { var v = Math.round(x * 100) / 100; return String(v === 0 ? 0 : v); }
  // Ringsektor som SVG-väg kring (c, c), standard (0, 0). Vinklar som hjulVinklar.
  function hjulSektor(r0, r1, a0, a1, c) {
    c = c || 0;
    var p = function (r, a) { a = a * Math.PI / 180; return tal(c + r * Math.cos(a)) + ' ' + tal(c - r * Math.sin(a)); }, stor = a1 - a0 > 180 ? 1 : 0;
    return 'M' + p(r1, a0) + ' A' + r1 + ' ' + r1 + ' 0 ' + stor + ' 0 ' + p(r1, a1) + ' L' + p(r0, a1) + ' A' + r0 + ' ' + r0 + ' 0 ' + stor + ' 1 ' + p(r0, a0) + ' Z';
  }
  // Raden efter ett släpp på navet: antal per grupp, osäkra räknas för sig.
  var ORD = { tentor: ['tenta', 'tentor'], bok: ['kursbok', 'kursböcker'], lektioner: ['lektionsblad', 'lektionsblad'], kursplan: ['kursplan', 'kursplaner'],
    schema: ['schema', 'scheman'], info: ['kursinformation', 'kursinformation'], ovrigt: ['övrigt', 'övrigt'] };
  function sorteringsrad(per, osakra) {
    var tot = 0, delar = [];
    GRUPPER.forEach(function (g) {
      var n = per[g[0]] || 0; tot += n; if (g[0] === 'ovrigt') n -= osakra || 0;
      if (n > 0) delar.push(n + ' ' + ORD[g[0]][n === 1 ? 0 : 1]);
    });
    if (osakra) delar.push(osakra + (osakra === 1 ? ' osäker' : ' osäkra') + ' i Övrigt');
    return tot + (tot === 1 ? ' fil: ' : ' filer: ') + delar.join(', ');
  }

  // Kurskortets etikett [klass, text] (kort premium-13dec/02). Samma ord som Visa bygget: "stannade" vid fel och
  // "Inget hörts från bygget" när bygget slutat höra av sig; klassen stopp (orange) i båda fallen, aldrig grön.
  // Före: "avbröts" i båda fallen, och en byggd kurs vars bygge slutat höra av sig fick grönt "Byggd".
  function kortLage(k, b, nu, sett) {
    var bl = byggLage(b, nu, sett), portal = !!(b && b.portal);
    if (bl === 'kor' || bl === 'startar' || bl === 'vantar') return ['redo', 'Bygger …'];
    if (bl === 'fel') return ['stopp', portal ? 'Byggd, senaste bygget stannade' : 'Bygget stannade'];
    if (bl === 'tyst') return ['stopp', portal ? 'Byggd, inget hörts från bygget' : 'Inget hörts från bygget'];
    if (portal) return ['byggd', 'Byggd'];
    // Redo när kursen har namn och kursbok eller tentor (Ny kurs på en sida, kort 6.7/02). Före: alla nio steg besökta.
    return kanBygga(k) && (lage(k, 'tentor') === 'klart' || lage(k, 'bok') === 'klart') ? ['redo', 'Redo att bygga'] : ['upp', 'Uppstart'];
  }
  /* ---------- Ta bort kurs (kort 6.6/04, BESLUT 2026-12-09 frågorna 7–10) ---------- */
  // Bygget startar, kör eller väntar på portalens kö: då är "Ta bort kursen" grått (bygget skriver sin status och
  // sina mellanresultat medan det kör).

  function byggPagar(b, nu, sett) { var l = byggLage(b, nu, sett); return l === 'startar' || l === 'kor' || l === 'vantar'; }
  // Bekräftelsens enda rad, som delar [{text} | {chip}]: svaren, filerna (en delad PDF är en fil) och byggets
  // mellanresultat tas bort; portalen finns kvar. Tom kurs (bara namn eller inget): [] och bara rubriken syns.
  function taBortRad(k, b, inne) {
    k = k || {};
    var svar = sammanfattning(k).some(function (x) { return x.id !== 'kurs' && x.lage === 'klart'; });
    var sedda = {}, n = 0, bytes = 0;
    GRUPPER.forEach(function (g) { ((k.filer || {})[g[0]] || []).forEach(function (f) {
      bytes += f.storlek || 0; var nyckel = f.delAv && !f.ihop ? 'd:' + f.delAv : 'f:' + f.id;
      if (!sedda[nyckel]) { sedda[nyckel] = 1; n++; }
    }); });
    var delar = [];
    if (svar) delar.push({ text: 'svaren' });
    if (n) delar.push({ chip: antal(n, 'fil', 'filer') + ' · ' + storlek(bytes) });
    if (b && b.status) delar.push({ text: 'byggets mellanresultat' });
    if (inne) delar.push({ text: 'portalen' });
    var ut = [];
    delar.forEach(function (d, i) {
      if (i) ut.push({ text: i === delar.length - 1 ? ' och ' : ', ' });
      ut.push(i === 0 && d.text ? { text: d.text.charAt(0).toUpperCase() + d.text.slice(1) } : d);
    });
    if (ut.length) ut.push({ text: ' tas bort.' });
    if (!inne && b && sakerLank(b.portal)) ut.push({ text: (ut.length ? ' ' : '') + 'Portalen finns kvar i Claude.' });
    return ut;
  }
  // Märket borttagen: <iso-tid> på kurser/<id>. Vid laddning raderas bara märken äldre än RADERA_EFTER, så att en
  // annan flik som just tagit bort kursen (och visar Ångra) inte förlorar den. Ett oläsbart märke räknas som gammalt.
  var RADERA_EFTER = 5 * 60000; // Adam 2026-12-10 (före: 10 min)
  function attRadera(kurser, nu) {
    return Object.keys(kurser || {}).filter(function (id) {
      var m = (kurser[id] || {}).borttagen; if (!m) return false;
      var t = Date.parse(m); return isNaN(t) || (nu || Date.now()) - t >= RADERA_EFTER;
    });
  }

  // Appen utan titelrad (BESLUT 2026-12-10, designidé 6; desktop.d.ts, runtime contract 0.2.109). Bara macOS, där
  // hiddenInset tar bort titelraden (på Windows gör det ingenting). Alltid exakt samma alternativ: andra alternativ
  // än fönstrets bygger om fönstret och laddar om sidan. setOptions högst en gång per minut (lagra: las/skriv), så att
  // sidan aldrig laddas om i en slinga. Ger true först när getOptions().applied bekräftar hiddenInset.
  var FONSTER = Object.freeze({ titleBarStyle: 'hiddenInset', trafficLightPosition: Object.freeze({ x: 16, y: 16 }), dragHeight: 40 });
  function utanTitelrad(desktop, lagra, nu) {
    var w = desktop && desktop.window, os = desktop && desktop.os, NYCKEL = 'kursportal-titelrad-forsok';
    if (!w || !w.getOptions || !w.setOptions || !os || !os.platform) return Promise.resolve(false);
    nu = nu == null ? Date.now() : nu;
    var dold = function (o) { return !!(o && o.applied && o.applied.titleBarStyle === FONSTER.titleBarStyle); };
    return Promise.resolve().then(function () { return os.platform(); }).then(function (p) {
      if (p !== 'darwin') return false;
      return w.getOptions().then(function (o) {
        if (dold(o)) return true;
        var forra = Number(lagra && lagra.las(NYCKEL)) || 0;
        if (forra && nu - forra < 60000) return false;
        if (lagra) lagra.skriv(NYCKEL, String(nu));
        return w.setOptions(FONSTER).then(function (r) {
          if (!r || r.applied !== 'now' || r.reloading) return false;
          return w.getOptions().then(dold);
        });
      });
    }).catch(function () { return false; });
  }
  /* ---------- Kurserna inuti Mina kurser (BESLUT 2026-12-23) ---------- */
  // Kursens sida (kurs.html) ligger i en ram i samma fönster. Dess data är en fil i fillagret (portaler/<kurs>.data)
  // och dess databas är delen portaler/<kurs>/… i Mina kursers databas.
  function portalVag(h) {
    var m = /^#p-([a-z0-9-]+)(?:\/([A-Za-z0-9._-]+))?$/.exec(String(h || ''));
    return m ? { id: m[1], inre: m[2] ? '#' + m[2] : '' } : null;
  }
  var BLOBID = /^[A-Za-z0-9_-]{8,80}$/;
  function harPortal(p) { return !!(p && typeof p.data === 'string' && BLOBID.test(p.data)); }
  // {href, inne}: #p-<kurs> när kursen ligger här, annars den gamla portalens länk, annars null.
  function portalLank(id, b, p) {
    if (harPortal(p)) return { href: '#p-' + id, inne: true };
    var u = sakerLank(b && b.portal); return u ? { href: u, inne: false } : null;
  }
  function lankTill(lank, hash) { return lank.inne ? lank.href + '/' + String(hash || '').replace(/^#/, '') : lank.href + (hash || ''); }
  // Id:n på filerna som texterna pekar på (för att ta bort kursens bilder).
  function blobIdn(texter) {
    var ut = [];
    texter.forEach(function (t) { (String(t || '').match(/\/_blob\/[A-Za-z0-9_-]{8,80}/g) || []).forEach(function (u) { var id = u.slice(7); if (ut.indexOf(id) < 0) ut.push(id); }); });
    return ut;
  }
  // Kursens filer utom dem som en annan kurs också använder: som egna filer (id) eller i sin portal.
  function blobAttRadera(egna, andrasFiler, andrasPortal) { return egna.filter(function (x) { return andrasFiler.indexOf(x) < 0 && andrasPortal.indexOf(x) < 0; }); }
  function ren(x) { return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); } // en kopia gjord i det här fönstret
  function portalDb(db, id) {
    var av = [], raderas = false; // raderas: kursen tas bort, så det portalen sparar när den stängs släpps
    function vag(p) {
      if (!/^[^/]+(\/[^/]+)*$/.test(p) || p.split('/').indexOf('..') >= 0) throw new Error('Ogiltig sökväg: ' + p);
      return 'portaler/' + id + '/' + p;
    }
    function lyssna(r) { return function (f, fel) {
      var sluta = r.onSnapshot(f, fel), klar = false;
      var s = function () { if (!klar) { klar = true; if (sluta) sluta(); } };
      av.push(s); return s;
    }; }
    return {
      doc: function (p) { var r = db.doc(vag(p)); return { get: function () { return r.get(); }, set: function (x) { return raderas ? Promise.reject(new Error('Kursen tas bort')) : r.set(ren(x)); }, update: function (x) { return r.update(ren(x)); }, delete: function () { return r.delete(); }, onSnapshot: lyssna(r) }; },
      collection: function (p) { var r = db.collection(vag(p)); return { get: function () { return r.get(); }, onSnapshot: lyssna(r) }; },
      stang: function (raderad) { if (raderad) raderas = true; av.forEach(function (s) { s(); }); av = []; }
    };
  }
  // Avbryt-signalen hör till ramens fönster och görs om till en från det här.
  function portalSample(s) {
    return s ? function (turer, o) {
      var c = new AbortController(), sig = o && o.signal, val = { signal: c.signal };
      if (sig) { if (sig.aborted) c.abort(); else sig.addEventListener('abort', function () { c.abort(); }); }
      if (o && o.cache !== undefined) val.cache = o.cache;
      if (o && o.onText) val.onText = function (x) { o.onText(x); };
      return s(ren(turer), val);
    } : null;
  }

  // Windows: bara frame: false tar bort titelraden (desktop.d.ts). Tillåtelsen gäller en version av sidan, så efter en ny
  // version visas en knapp i stället för en fråga som dyker upp av sig själv. klick = användaren tryckte på den.
  // Ger 'borta', 'laddar' (fönstret byggs om), 'fraga' (visa knappen), 'okand' (prova igen) eller 'nej'.
  var RAMLOS = Object.freeze({ frame: false, dragHeight: 0, roundedCorners: true });
  function utanRam(desktop, lagra, klick, nu) {
    var w = desktop && desktop.window, os = desktop && desktop.os, lov = desktop && desktop.permissions, NYCKEL = 'kursportal-ram-forsok';
    if (!w || !w.setOptions || !w.getOptions || !os || !lov) return Promise.resolve('nej');
    nu = nu == null ? Date.now() : nu;
    return Promise.resolve().then(function () { return os.platform(); }).then(function (p) {
      if (p !== 'win32') return 'nej';
      return w.getOptions().then(function (o) {
        if (o && o.applied && o.applied.frame === false) return 'borta';
        // Båda behövs: overlay tar bort titelraden, menu-bar (ikonen vid klockan) gör att krysset kan stänga
        var LOV = ['overlay', 'menu-bar'], lage = function (alla) { return alla.indexOf('denied') >= 0 ? 'denied' : alla.indexOf('unavailable') >= 0 ? 'unavailable' : alla.indexOf('prompt') >= 0 ? 'prompt' : 'granted'; };
        return Promise.all(LOV.map(function (n) { return lov.state(n); })).then(lage).then(function (l) {
          return klick && l === 'prompt' ? lov.request(LOV).then(function (r) { return lage(LOV.map(function (n) { return r[n]; })); }) : l;
        }).then(function (l) {
          if (l === 'unavailable') return 'okand';
          if (l === 'denied') return 'nej';
          if (l !== 'granted') return 'fraga';
          if (!klick) {
            var forra = Number(lagra.las(NYCKEL)) || 0;
            if (forra && nu - forra < 60000) return 'nej';
            lagra.skriv(NYCKEL, String(nu));
          }
          return w.setOptions(RAMLOS).then(function (r) {
            if (!r || r.applied !== 'now') return 'nej';
            return r.reloading ? 'laddar' : 'borta';
          });
        });
      });
    }).catch(function () { return 'nej'; });
  }
  // Krysset utan titelrad: en sida kan inte stänga sitt fönster, så det göms med en ikon vid klockan (Adam 2026-12-23: "vi
  // vill ha kryss"). Ikonen finns bara medan fönstret är gömt; annars skulle också Minimera ta bort det ur aktivitetsfältet.
  function gomFonster(desktop, ikon) {
    var w = desktop.window, t = desktop.tray;
    return t.set({ icon: ikon, iconIsTemplate: false, toolTip: 'Klicka för att öppna. Högerklicka och välj Exit för att avsluta.', click: function () { w.show().catch(function () {}); } })
      .then(function () { return w.hide(); });
  }
  // Knappen Maximera: hela skärmen, eller tillbaka till storleken innan. minns = storleken innan (null när den används).
  function storaFonstret(nu, skarm, minns) {
    if (nu.width >= skarm.width - 8 && nu.height >= skarm.height - 8) {
      var b = Math.round(skarm.width * 0.75), h = Math.min(860, skarm.height);
      return { till: minns || { x: skarm.x + Math.round((skarm.width - b) / 2), y: skarm.y + Math.round((skarm.height - h) / 2), width: b, height: h }, minns: null };
    }
    return { till: skarm, minns: nu };
  }
  // Glidande utfällning (BESLUT 2026-12-10): hur länge höjden glider, i ms; 0 = ingen animation. Samma som i portalen.
  function fallTid(h0, h1) { var d = Math.abs(h1 - h0); return d < 1 ? 0 : d > 160 ? 420 : 280; }
  var Uppstart = { portalVag: portalVag, harPortal: harPortal, portalLank: portalLank, lankTill: lankTill, blobIdn: blobIdn, blobAttRadera: blobAttRadera, ren: ren, portalDb: portalDb, portalSample: portalSample, RAMLOS: RAMLOS, utanRam: utanRam, gomFonster: gomFonster, storaFonstret: storaFonstret, sakerLank: sakerLank, byggKoppling: byggKoppling, kortLage: kortLage, fallTid: fallTid, FONSTER: FONSTER, utanTitelrad: utanTitelrad, byggPagar: byggPagar, taBortRad: taBortRad, RADERA_EFTER: RADERA_EFTER, attRadera: attRadera, gissaGrupp: gissaGrupp, HJUL: HJUL, hjulVinklar: hjulVinklar, hjulTraff: hjulTraff, hjulSektor: hjulSektor, sorteringsrad: sorteringsrad, STEG: STEG, BYGGSTEG: BYGGSTEG, BYGGORDNING: BYGGORDNING, uppskattning: uppskattning, klocka: klocka, kapitelLage: kapitelLage, paTur: paTur, byggVy: byggVy, koKapitel: koKapitel, byggVal: byggVal, videoRad: videoRad, delarRader: delarRader, tidText: tidText, byggLage: byggLage, GRUPPER: GRUPPER, MAXTEXT: MAXTEXT, MAX: MAX, filtyp: filtyp, delaPlan: delaPlan, storlek: storlek, lage: lage, sammanfattning: sammanfattning, kanBygga: kanBygga, DELAR: DELAR, delForSteg: delForSteg, delar: delar, fragor: fragor, bokFraga: bokFraga, slaIhopBocker: slaIhopBocker,
    videolankar: videolankar, giltigtDatum: giltigtDatum, kursJson: kursJson, nyttId: nyttId };
  if (typeof module !== 'undefined' && module.exports) module.exports = Uppstart; else root.Uppstart = Uppstart;
})(this);
