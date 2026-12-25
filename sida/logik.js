// Portalens logik: index över kursen, hash-vägar, status, uppgiftsöverblick, sök och chattens
// frågor. Rena funktioner utan DOM, testade i tests/logik.test.js. D = kursens data enligt
// docs/DATAFORMAT.md (kurs, struktur, uppgifter, tentor, karna, karta, videor, kurstext).
(function (root) {
  'use strict';

  function kopia(x) { return JSON.parse(JSON.stringify(x || {})); }
  function naturligt(a, b) {
    var x = String(a).split(/(\d+)/), y = String(b).split(/(\d+)/);
    for (var i = 0; i < Math.max(x.length, y.length); i++) {
      if (x[i] === y[i]) continue;
      if (x[i] === undefined) return -1;
      if (y[i] === undefined) return 1;
      var nx = /^\d+$/.test(x[i]), ny = /^\d+$/.test(y[i]);
      if (nx && ny) return Number(x[i]) - Number(y[i]);
      return x[i] < y[i] ? -1 : 1;
    }
    return 0;
  }

  /* ---------- Index ---------- */
  // Tentakärnan med gamla namnet operationer (före BESLUT 2026-12-06) läst som metoder, också i grupperna, och gamla
  // id K<n> som M<n> (pluggvy 13). Det enda stället på sidan där gamla namn och id i datan läses (spec pluggvy,
  // Namnbytet); allt efter ser bara metoder och M<n>. Sparad status och länkar: migreraST och nyHash.
  function metodId(x) { var m = typeof x === 'string' && /^K(\d+)$/.exec(x); return m ? 'M' + m[1] : x; }
  // Hänvisningar i texten till kärnans gamla id ("se K17") som nya; aldrig inuti $…$ (som validera._hanvisningar).
  function hanvisningar(v, gamla) {
    if (typeof v === 'string') return v.split(/(\$[^$]*\$)/).map(function (d, i) { return i % 2 ? d : d.replace(/\bK\d+\b/g, function (x) { return gamla[x] ? metodId(x) : x; }); }).join('');
    if (Array.isArray(v)) return v.map(function (x) { return hanvisningar(x, gamla); });
    if (v && typeof v === 'object') { var u = {}; Object.keys(v).forEach(function (k) { u[k] = hanvisningar(v[k], gamla); }); return u; }
    return v;
  }
  function karnaMetoder(k) {
    var gamla = {};
    ((k && (k.metoder || k.operationer)) || []).forEach(function (o) { if (o && typeof o === 'object' && /^K\d+$/.test(o.id)) gamla[o.id] = true; });
    var lista = function (x) { return ((x && (x.metoder || x.operationer)) || []).map(function (o) { return o && typeof o === 'object' ? (o.id === metodId(o.id) ? o : Object.assign(hanvisningar(o, gamla), { id: metodId(o.id) })) : metodId(o); }); };
    // Räknereglernas "används i" (pluggvy 06) med samma id som metoderna.
    var regler = ((k && k.regler) || []).map(function (r) { return r && Array.isArray(r.anvands_i) ? Object.assign({}, r, { anvands_i: r.anvands_i.map(metodId) }) : r; });
    return { metoder: lista(k), grupper: ((k && k.grupper) || []).map(function (g) { return { rubrik: g.rubrik, metoder: lista(g) }; }), regler: regler };
  }
  // Länk med gammalt id (#k-K3) som länk med nytt (#k-M3); allt annat orört.
  function nyHash(h) { var m = /^(#?k-)(.+)$/.exec(String(h || '')); return m ? m[1] + metodId(m[2]) : h; }
  // Sparad status med gamla id: stjärnor op:K3, "fortsätt där du var" och loggen. Samma objekt om inget behövs,
  // annars en kopia (gäller nya id om båda finns). Sparas med nästa ändring, så att inget försvinner.
  function migreraST(st) {
    if (!st) return {};
    var stj = st.stjarnor || {}, gamla = Object.keys(stj).filter(function (k) { return /^op:K\d+$/.test(k); });
    var akt = st.aktuellt && nyHash(st.aktuellt) !== st.aktuellt;
    var logg = (st.logg || []).some(function (x) { return x && nyHash(x.vy) !== x.vy; });
    if (!gamla.length && !akt && !logg) return st;
    var ny = kopia(st);
    gamla.forEach(function (k) { var n = 'op:' + metodId(k.slice(3)); if (!ny.stjarnor[n]) ny.stjarnor[n] = ny.stjarnor[k]; delete ny.stjarnor[k]; });
    if (akt) ny.aktuellt = nyHash(st.aktuellt);
    if (logg) ny.logg = ny.logg.map(function (x) { return x && x.vy ? Object.assign({}, x, { vy: nyHash(x.vy) }) : x; });
    return ny;
  }
  function index(D) {
    var I = { D: D, kurs: D.kurs || {}, kapitel: (D.struktur && D.struktur.kapitel) || [], avsnitt: {}, avsnittOrdning: [],
      rutor: (D.struktur && D.struktur.rutor) || [], uppgifter: {}, tentor: [], tentauppgifter: [], tenta: {},
      metoder: {}, metodOrdning: [], videor: {}, sidbilder: (D.struktur && D.struktur.sidbilder) || {} };
    I.kapitel.forEach(function (k) {
      (k.avsnitt || []).forEach(function (a) { I.avsnitt[a.nr] = { nr: a.nr, titel: a.titel, sidor: a.sidor, extra: !!a.extra, har_uppgifter: a.har_uppgifter !== false, pos: a.pos && typeof a.pos.y === 'number' && a.pos.y >= 0 && a.pos.y <= 1 ? { y: a.pos.y } : null, kapitel: k }; I.avsnittOrdning.push(a.nr); });
    });
    Object.keys(D.uppgifter || {}).sort(naturligt).forEach(function (nr) {
      var u = D.uppgifter[nr];
      I.uppgifter[nr] = { nr: nr, nyckel: nr, avsnitt: u.avsnitt, sida: u.sida, pos: u.pos || null, samling: u.samling || null, bild: u.bild || null, text: u.text, svar: u.svar, facit: u.facit || null, bokfel: u.bokfel || null, inlast: u.inlast !== false, kapitel: (I.avsnitt[u.avsnitt] || {}).kapitel };
    });
    ((D.tentor && D.tentor.tentor) || []).forEach(function (t) {
      I.tentor.push(t);
      (t.uppgifter || []).forEach(function (u) {
        var x = { tenta: t.id, nr: String(u.nr), nyckel: tentaNyckel(t.id, u.nr), u: u, t: t };
        I.tentauppgifter.push(x); I.tenta[x.nyckel] = x;
      });
    });
    I.provtentor = (D.tentor && D.tentor.provtentor) || [];
    var K = karnaMetoder(D.karna);
    // En metods tentauppgifter (pluggvy 10): bara de som finns i kursen, och var och en en gång. Då säger Tenta-flikens
    // antal, listan, "n av m tentauppgifter lösta" och vikten samma sak. Metoden kopieras i stället för att ändras.
    K.metoder.forEach(function (o) {
      if (Array.isArray(o.tentor)) {
        var sett = {};
        var tentor = o.tentor.filter(function (t) {
          if (!t) return false;
          var n = tentaNyckel(t.tenta, t.nr);
          var finns = !!I.tenta[n], forst = !sett[n];
          sett[n] = true;
          return finns && forst;
        });
        o = Object.assign({}, o, { tentor: tentor });
      }
      I.metoder[o.id] = o;
    });
    I.grupper = K.grupper.map(function (g) { return { rubrik: g.rubrik, metoder: g.metoder.filter(function (id) { return I.metoder[id]; }) }; });
    I.grupper.forEach(function (g) { g.metoder.forEach(function (id) { I.metodOrdning.push(id); }); });
    I.regler = K.regler;
    ((D.videor && D.videor.videor) || []).forEach(function (v) { I.videor[v.id] = v; });
    I.serier = (D.videor && D.videor.serier) || [];
    I.tommaSkal = (D.videor && D.videor.tomma_skal) || {};
    I.uppgifterI = function (knr) { return Object.keys(I.uppgifter).map(function (n) { return I.uppgifter[n]; }).filter(function (u) { return u.kapitel && u.kapitel.nr === knr; }); };
    I.uppgifterIAvsnitt = function (nr) { return Object.keys(I.uppgifter).map(function (n) { return I.uppgifter[n]; }).filter(function (u) { return u.avsnitt === nr; }); };
    // Bokens uppgifter först, sedan varje lektionsblad eller annan samling i den ordning de kommer.
    I.samlingarI = function (nr) {
      var g = [];
      I.uppgifterIAvsnitt(nr).forEach(function (u) {
        var namn = u.samling || 'Boken', x = g.filter(function (y) { return y.namn === namn; })[0];
        if (!x) { x = { namn: namn, bok: !u.samling, uppgifter: [] }; g.push(x); }
        x.uppgifter.push(u);
      });
      return g.sort(function (a, b) { return (b.bok ? 1 : 0) - (a.bok ? 1 : 0); });
    };
    I.harSida = function (n) { return Object.prototype.hasOwnProperty.call(I.sidbilder, String(n)); };
    I.sidor = Object.keys(I.sidbilder).map(Number).sort(function (a, b) { return a - b; });
    I.rutorPaSida = function (n) { return I.rutor.filter(function (r) { return Number(r.sida) === Number(n); }); };
    I.ruta = function (namn) { return I.rutor.filter(function (r) { return r.typ + ' ' + r.nr === namn; })[0] || null; };
    I.rutorI = function (nr) { return I.rutor.filter(function (r) { return r.avsnitt === nr; }); };
    I.metoderFor = function (nr) { return I.metodOrdning.filter(function (id) { return (I.metoder[id].avsnitt || []).indexOf(nr) >= 0; }).map(function (id) { return I.metoder[id]; }); };
    return I;
  }

  /* ---------- Vägar ---------- */
  function tentaNyckel(id, nr) { return 't-' + id + '-' + nr; }
  function lasHash(h) {
    h = String(h || '').replace(/^#/, '');
    var m;
    if (!h || h === 'start') return { vy: 'start' };
    if (h === 'karna') return { vy: 'karna', id: null };
    if (h === 'regler') return { vy: 'karna', id: null, regler: true }; // Räknereglernas vy (pluggvy 11)
    if ((m = /^k-(.+)$/.exec(h))) return { vy: 'karna', id: metodId(m[1]) };
    if (h === 'tentor') return { vy: 'tentor' };
    if ((m = /^t-(.+)-(\d+[a-z]?)$/.exec(h))) return { vy: 'tenta', tenta: m[1], nr: m[2] };
    if ((m = /^kap-([^/]+)/.exec(h))) return { vy: 'kapitel', nr: m[1] }; // resten (gamla begreppslänkar) ignoreras
    if ((m = /^a-(.+)$/.exec(h))) return { vy: 'avsnitt', nr: m[1] };
    if ((m = /^u-(.+)$/.exec(h))) return { vy: 'uppgift', nr: m[1] };
    if (h === 'sok') return { vy: 'sok' };
    return { vy: 'start', okand: true }; // reservläget: Start, med raden om att sidan inte finns (premium 13 dec, fynd 8)
  }
  // Vyn som länken pekar på, eller Start märkt okänd när det den pekar på inte finns (t.ex. efter ett nytt bygge).
  function slaUpp(I, v) {
    var finns = v.vy === 'uppgift' ? !!I.uppgifter[v.nr] : v.vy === 'avsnitt' ? !!I.avsnitt[v.nr] :
      v.vy === 'kapitel' ? I.kapitel.some(function (k) { return k.nr === v.nr; }) : v.vy === 'tenta' ? !!I.tenta[tentaNyckel(v.tenta, v.nr)] :
      v.vy === 'karna' && v.id ? !!I.metoder[v.id] || !I.metodOrdning.length : true; // utan Tentakärna: vyn säger att den byggs
    return finns ? v : { vy: 'start', okand: true };
  }

  /* ---------- Status ---------- */
  var STATUS = { ej: 'Ej påbörjat', osaker: 'Osäker', kan: 'Kan det' };
  function statusFor(st, nr) { var x = st && st.avsnitt && st.avsnitt[nr]; return x && STATUS[x.s] ? x.s : 'ej'; }
  function sattStatus(st, nr, s, datum) {
    if (!STATUS[s]) throw new Error('okänd status: ' + s);
    var ny = kopia(st); ny.avsnitt = ny.avsnitt || {};
    if (s === 'ej') delete ny.avsnitt[nr]; else ny.avsnitt[nr] = { s: s, datum: datum };
    return ny;
  }
  function lost(st, nyckel) { var x = st && st.losta && st.losta[nyckel]; return x ? { hjalp: !!x.hjalp, datum: x.datum } : null; }
  function sattLost(st, nyckel, hjalp, datum) { var ny = kopia(st); ny.losta = ny.losta || {}; ny.losta[nyckel] = { hjalp: !!hjalp, datum: datum }; return ny; }
  // Kvittensen vid Klar?: lösta uppgifter (övning och tenta) med dagens datum, och hur många utan hjälp.
  function lostaIdag(st, idag) {
    var r = { losta: 0, sjalv: 0 }, l = (st && st.losta) || {};
    Object.keys(l).forEach(function (k) { if (l[k] && l[k].datum === idag) { r.losta++; if (!l[k].hjalp) r.sjalv++; } });
    return r;
  }
  function kvittensText(hjalp, n) {
    return [hjalp ? 'Sparad som löst med hjälp.' : 'Sparad som löst själv.', n.losta + (n.losta === 1 ? ' löst' : ' lösta') + ' idag' + (n.sjalv ? ', ' + n.sjalv + ' själv.' : '.')];
  }
  // Kvittensen när sparningen misslyckats (premiumgranskningen 13 dec, fynd 1); variant B ovan gäller när den lyckas.
  function kvittensEjSparad(hjalp) { return hjalp ? 'Inte sparad som löst med hjälp än.' : 'Inte sparad som löst själv än.'; }
  function taBortLost(st, nyckel) { var ny = kopia(st); if (ny.losta) delete ny.losta[nyckel]; return ny; }
  function harStjarna(st, nyckel) { return !!(st && st.stjarnor && st.stjarnor[nyckel]); }
  function vaxlaStjarna(st, nyckel, datum) {
    var ny = kopia(st); ny.stjarnor = ny.stjarnor || {};
    if (ny.stjarnor[nyckel]) delete ny.stjarnor[nyckel]; else ny.stjarnor[nyckel] = { d: datum };
    return ny;
  }
  // Hjälp på en uppgift (chatt, ledtråd, lösningsförslag eller facit). Första datumet gäller.
  function markeraHjalp(st, nyckel, datum) { var ny = kopia(st); ny.hjalp = ny.hjalp || {}; if (!ny.hjalp[nyckel]) ny.hjalp[nyckel] = datum; return ny; }
  function hjalpTagen(st, nyckel) { return !!(st && st.hjalp && st.hjalp[nyckel]); }
  function osakra(I, st) { return I.avsnittOrdning.filter(function (nr) { return statusFor(st, nr) === 'osaker'; }).map(function (nr) { return { nr: nr, titel: I.avsnitt[nr].titel, datum: st.avsnitt[nr].datum }; }); }
  function kapitelRakning(I, st, knr) {
    var k = I.kapitel.filter(function (x) { return x.nr === knr; })[0], a = ((k && k.avsnitt) || []).filter(function (x) { return !x.extra; });
    return { kan: a.filter(function (x) { return statusFor(st, x.nr) === 'kan'; }).length, totalt: a.length };
  }
  // Menyn: null = följ kapitlet som visas, '' = alla stängda, annars kapitlets nummer.
  function oppetKapitel(oppet, aktivt) { return oppet === null ? aktivt : oppet; }
  function vaxlaKapitel(oppet, nr) { return oppet === nr ? '' : nr; }
  function loggaVy(st, vy, tid) {
    var ny = kopia(st); ny.logg = ny.logg || [];
    var sista = ny.logg[ny.logg.length - 1];
    vy = nyHash(vy);
    if (!sista || sista.vy !== vy) ny.logg.push({ vy: vy, t: tid });
    if (ny.logg.length > 500) ny.logg = ny.logg.slice(-500);
    return ny;
  }

  /* ---------- Start: fortsätt och uppgiftsöverblick ---------- */
  function hashTitel(I, h) {
    var v = lasHash(h);
    if (v.vy === 'start') return 'Start';
    if (v.regler) return 'Räkneregler att kunna';
    if (v.vy === 'karna' && !v.id) return 'Tentakärnan';
    if (v.vy === 'tentor') return 'Gamla tentor';
    if (v.vy === 'sok') return 'Sök';
    if (v.vy === 'avsnitt' && I.avsnitt[v.nr]) return 'Avsnitt ' + v.nr + ' · ' + I.avsnitt[v.nr].titel;
    if (v.vy === 'uppgift' && I.uppgifter[v.nr]) return 'Uppgift ' + v.nr + ' · ' + (I.avsnitt[I.uppgifter[v.nr].avsnitt] || {}).titel;
    if (v.vy === 'tenta' && I.tenta[tentaNyckel(v.tenta, v.nr)]) return 'Tenta ' + v.tenta + ' · uppgift ' + v.nr;
    if (v.vy === 'karna' && v.id && I.metoder[v.id]) return v.id + ' · ' + I.metoder[v.id].namn;
    if (v.vy === 'kapitel') { var k = I.kapitel.filter(function (x) { return x.nr === v.nr; })[0]; if (k) return 'Kapitel ' + k.nr + ' · ' + k.titel; }
    return null;
  }
  function fortsatt(I, st) {
    if (st && st.aktuellt) { var t = hashTitel(I, st.aktuellt); if (t) return { hash: st.aktuellt, titel: t, ny: false }; }
    var nr = I.avsnittOrdning.filter(function (n) { return !I.avsnitt[n].extra && statusFor(st, n) !== 'kan'; })[0] || I.avsnittOrdning[0];
    return nr ? { hash: '#a-' + nr, titel: 'Avsnitt ' + nr + ' · ' + I.avsnitt[nr].titel, ny: true } : null;
  }
  function rutStatus(st, nyckel) { var l = lost(st, nyckel); return !l ? 'ej' : l.hjalp ? 'hjalp' : 'sjalv'; }
  // filter: alla | ej | hjalp | tentor | stjarna
  function overblick(I, st, filter) {
    filter = filter || 'alla';
    var behall = function (x) {
      if (filter === 'ej') return x.status === 'ej';
      if (filter === 'hjalp') return x.status === 'hjalp';
      if (filter === 'stjarna') return x.stjarna;
      return true;
    };
    var rad = function (titel, hash, poster) {
      var r = { titel: titel, hash: hash, totalt: poster.length, sjalv: 0, hjalp: 0 };
      poster.forEach(function (x) { if (x.status === 'sjalv') r.sjalv++; if (x.status === 'hjalp') r.hjalp++; });
      r.rutor = poster.filter(behall);
      return r;
    };
    var ut = [];
    if (filter !== 'tentor') {
      I.kapitel.forEach(function (k) {
        var poster = I.uppgifterI(k.nr).map(function (u) { return { nr: u.nr, nyckel: u.nr, hash: '#u-' + u.nr, status: rutStatus(st, u.nr), stjarna: harStjarna(st, 'uppgift:' + u.nr) }; });
        if (poster.length) ut.push(rad('Kapitel ' + k.nr, '#kap-' + k.nr, poster));
      });
    }
    if (I.tentauppgifter.length) {
      var tp = I.tentauppgifter.map(function (x) { return { nr: x.tenta + ' · ' + x.nr, nyckel: x.nyckel, hash: '#' + x.nyckel, status: rutStatus(st, x.nyckel), stjarna: harStjarna(st, 'tenta:' + x.nyckel) }; });
      ut.push(rad('Gamla tentor', '#tentor', tp));
    }
    return filter === 'alla' || filter === 'tentor' ? ut : ut.filter(function (r) { return r.rutor.length; });
  }

  /* ---------- Grannar och övningslägen ---------- */
  function grannarI(lista, nr) { var i = lista.indexOf(String(nr)); return { fore: i > 0 ? lista[i - 1] : null, efter: i >= 0 && i < lista.length - 1 ? lista[i + 1] : null }; }
  function grannar(I, nr) { var u = I.uppgifter[nr]; return u ? grannarI(I.uppgifterIAvsnitt(u.avsnitt).filter(function (x) { return x.samling === u.samling; }).map(function (x) { return x.nr; }), nr) : { fore: null, efter: null }; }
  // Flikarna Tentakärnan och Gamla tentor visas bara när kursen har dem (Adam 2026-11-02, val 1 B).
  // karnaByggs: kursen har tentor men Tentakärnan är inte byggd än. Menyn visar den grå, så inget flyttar sig.
  function flikar(I) { var k = I.metodOrdning.length > 0, t = I.tentor.length > 0; return { karna: k, tentor: t, karnaByggs: !k && t }; }

  /* ---------- Bygget pågår ---------- */
  // Avskrifter som byggkörningen lagt i portalens databas (samling innehall) läggs över den inbyggda
  // datan. Id:n och ordning ändras aldrig; fält som bara finns i originalet (pos, bild) ligger kvar.
  function fyllPa(D, docs, beslut) {
    if (!docs || !docs.length) return D;
    var N = kopia(D);
    docs.forEach(function (d) {
      var x = d && d.data;
      if (!x) return;
      if (x.typ === 'uppgifter') {
        N.uppgifter = N.uppgifter || {};
        Object.keys(x.uppgifter || {}).forEach(function (nr) {
          var gammal = N.uppgifter[nr] || {}, ny = x.uppgifter[nr], ut = {};
          Object.keys(gammal).forEach(function (k) { ut[k] = gammal[k]; });
          Object.keys(ny).forEach(function (k) { if (ny[k] !== undefined) ut[k] = ny[k]; });
          if (gammal.facit && ny.facit) { ut.facit = {}; [gammal.facit, ny.facit].forEach(function (f) { Object.keys(f).forEach(function (k) { ut.facit[k] = f[k]; }); }); }
          ut.inlast = true;
          N.uppgifter[nr] = ut;
        });
      } else if (x.typ === 'tenta' && x.tenta && x.tenta.id) {
        N.tentor = N.tentor || { tentor: [], provtentor: [] };
        var lista = N.tentor.tentor = N.tentor.tentor || [], t = kopia(x.tenta), i = -1;
        lista.forEach(function (y, j) { if (y.id === t.id) i = j; });
        if (i >= 0 && lista[i].original && !t.original) t.original = lista[i].original;
        t.inlast = true;
        if (i >= 0) lista[i] = t; else lista.push(t);
      } else if (x.typ === 'karna' && x.karna && karnaMetoder(x.karna).metoder.length) {
        N.karna = kopia(x.karna);
      } else if (x.typ === 'videor') {
        N.videor = N.videor || { serier: [], videor: [] };
        var vl = N.videor.videor = N.videor.videor || [];
        (x.videor || []).forEach(function (v) {
          if (!v || !v.id || vl.some(function (y) { return y.id === v.id; })) return;
          var nv = kopia(v); nv.forslag = true; nv.lage = (beslut && beslut[v.id] && beslut[v.id].lage) || 'forslag';
          vl.push(nv);
        });
        if (x.tomma_skal && typeof x.tomma_skal === 'object') {
          var ts = N.videor.tomma_skal = N.videor.tomma_skal || {};
          Object.keys(x.tomma_skal).forEach(function (nr) { if (typeof x.tomma_skal[nr] === 'string') ts[nr] = x.tomma_skal[nr]; });
        }
      }
    });
    return N;
  }
  /* Bygge per avsnitt (BESLUT 2026-11-30). status = innehall/status: {klar, kapitel:[klara,totalt], tentor, blad,
     kapitel_lista:[{nr,klar}], avsnitt:[inlästa avsnitt]}. Gammal status utan listor: de första kapitlen är inlästa.
     Inget bygge (null) eller klart = allt inläst. */
  function inlasta(I, st) {
    var ut = {}, allt = function (k) { (k.avsnitt || []).forEach(function (a) { ut[a.nr] = true; }); };
    if (!st || st.klar) { I.kapitel.forEach(allt); return ut; }
    if (st.kapitel_lista && st.kapitel_lista.length) st.kapitel_lista.forEach(function (x) { if (x.klar) I.kapitel.forEach(function (k) { if (String(k.nr) === String(x.nr)) allt(k); }); });
    else if (st.kapitel && st.kapitel.length === 2) I.kapitel.slice(0, st.kapitel[0]).forEach(allt);
    (st.avsnitt || []).forEach(function (nr) { if (I.avsnitt[nr]) ut[nr] = true; });
    return ut;
  }
  function avsnittOlast(I, st, nr) { return !!I.avsnitt[nr] && !inlasta(I, st)[nr]; }
  function kapitelLage(I, st, kap) {
    var k = I.kapitel.filter(function (x) { return String(x.nr) === String(kap); })[0], m = inlasta(I, st), av = (k && k.avsnitt) || [];
    var saknas = av.filter(function (a) { return !m[a.nr]; }).map(function (a) { return a.nr; });
    return { inlasta: av.length - saknas.length, totalt: av.length, saknas: saknas };
  }
  function kapitelOlast(I, st, kap) { return kapitelLage(I, st, kap).saknas.length > 0; }
  // Kapitlet som knappen i raden överst bygger: det första som inte är helt inläst, annars null.
  function nastaKapitel(I, st) {
    if (!st || st.klar) return null;
    var k = I.kapitel.filter(function (x) { return kapitelOlast(I, st, x.nr); })[0];
    return k ? String(k.nr) : null;
  }
  // Raden överst medan bygget pågår. Med I räknas kapitlen per avsnitt; med kön visas vad som byggs och vad som väntar.
  function byggrad(st, I, ko) {
    if (!st) return null;
    if (st.klar) {
      // Ombygge av en klar kurs (kort 6.6/08): allt är inläst, så bara vad som byggs och kön.
      if (!(ko && ko.pagar)) return null;
      return { pagar: true, rubrik: 'Bygger ' + koNamn(ko.pagar) + '.', text: 'Det som är inläst går att använda under tiden.', detalj: [ko.pausad ? 'Kön pausad' : '', ko.poster && ko.poster.length ? ko.poster.length + ' i kö' : ''].filter(Boolean).join(' · '), andel: null };
    }
    var del = function (k) { return (st[k] && st[k].length === 2) ? st[k] : [0, 0]; }, kap = del('kapitel'), ten = del('tentor'), bl = del('blad'), d = [];
    var klara = kap[0], totalt = kap[1];
    if (I && I.kapitel && kap[1]) {
      var n = nastaKapitel(I, st), m = inlasta(I, st);
      klara = Object.keys(m).length; totalt = I.avsnittOrdning.length;
      if (!n) d.push('Kapitlen klara');
      else { var l = kapitelLage(I, st, n); d.push(kap[0] + ' av ' + kap[1] + ' kapitel inlästa'); if (l.inlasta) d.push('kapitel ' + n + ': ' + l.inlasta + ' av ' + l.totalt + ' avsnitt'); }
    } else if (kap[1]) d.push(kap[0] >= kap[1] ? 'Kapitlen klara' : kap[0] + ' av ' + kap[1] + ' kapitel inlästa');
    if (ten[1]) d.push(ten[0] + ' av ' + ten[1] + ' tentor');
    if (bl[1]) d.push(bl[0] + ' av ' + bl[1] + ' blad');
    if (ko && ko.pausad) d.push('Kön pausad');
    if (ko && ko.poster && ko.poster.length) d.push(ko.poster.length + ' i kö');
    var tot = totalt + ten[1] + bl[1];
    // Bara ett bygge som pågår (kons pagar) får säga att något händer (kort 6.7/06).
    var pagar = !!(ko && ko.pagar);
    return { pagar: pagar, rubrik: pagar ? 'Bygger ' + koNamn(ko.pagar) + '.' : 'Kursen är delvis inläst.', text: pagar ? 'Det som är inläst går att använda under tiden.' : 'Det som är inläst går att använda.', detalj: d.join(' · '), andel: tot ? (klara + ten[0] + bl[0]) / tot : 0 };
  }
  // Kön (portal/byggko): {poster:[{typ:'avsnitt'|'kapitel', nr}], pagar, pausad, fel}. Körningen startar nästa när den är klar.
  function koTom() { return { poster: [], pagar: null, pausad: false, fel: null }; }
  function koId(p) { return p ? (p.typ === 'kapitel' ? 'k' : 'a') + p.nr : ''; }
  function koNamn(p) { return (p.typ === 'kapitel' ? 'kapitel ' : 'avsnitt ') + p.nr; }
  function koNorm(ko) { return Object.assign(koTom(), ko || {}, { poster: ((ko && ko.poster) || []).slice() }); }
  function koLagg(ko, p) {
    var k = koNorm(ko);
    if (koId(k.pagar) === koId(p) || k.poster.some(function (x) { return koId(x) === koId(p); })) return k;
    k.poster.push({ typ: p.typ, nr: String(p.nr) });
    return k;
  }
  function koTaBort(ko, p) { var k = koNorm(ko); k.poster = k.poster.filter(function (x) { return koId(x) !== koId(p); }); return k; }
  function koPlats(ko, p) { var i = ((ko && ko.poster) || []).map(koId).indexOf(koId(p)); return i + 1; }
  // Upptagen = ett nytt bygge hamnar i kön i stället för att starta (något pågår, väntar eller kön är pausad).
  function koUpptagen(ko) { return !!(ko && (ko.pagar || ko.pausad || (ko.poster && ko.poster.length))); }
  // Reserv när körningen inte kan starta nästa själv: portalen startar första posten när inget pågår och kön inte är pausad.
  function koPost(p) { return !!p && (p.typ === 'kapitel' || p.typ === 'avsnitt') && /^[A-Za-z0-9.]{1,12}$/.test(String(p.nr)); }
  function koAutoStart(ko) { return ko && !ko.pagar && !ko.pausad && ko.poster && ko.poster.length && koPost(ko.poster[0]) ? ko.poster[0] : null; }
  // Ett bygge som dött lämnar pagar kvar (uppgiftskort 6.6/09). Efter TYST_MIN minuter räknas det som ett bygge som inte
  // blev klart: som när körningen själv säger fel, men kön pausas bara om något väntar i den. Saknas starttiden (äldre kö)
  // börjar klockan nu. Ger kön att spara, eller null när inget ska ändras.
  var TYST_MIN = 45; // samma som KO_TYST_MIN i bygg/grund.py; längsta uppmätta kapitelbygget är 17 minuter
  function koTyst(ko, nu) {
    if (!ko || !ko.pagar) return null;
    var k = koNorm(ko), start = Date.parse(k.pagar.startad);
    if (!start) { k.pagar = Object.assign({}, k.pagar, { startad: new Date(nu).toISOString() }); return k; }
    if (nu - start <= TYST_MIN * 60000) return null;
    var post = Object.assign({}, k.pagar); delete post.startad;
    k.pagar = null; k.fel = post; k.pausad = k.poster.length > 0;
    return k;
  }
  // Knappens läge för ett avsnitt eller kapitel: null (ingen knapp), 'bygg', 'ko' (lägg i kö), 'iko', 'pagar'.
  function knappLage(I, st, ko, p) {
    if (p.typ === 'kapitel' ? !kapitelOlast(I, st, p.nr) : !avsnittOlast(I, st, p.nr)) return null;
    var kapAv = p.typ === 'avsnitt' && I.avsnitt[p.nr] ? String(I.avsnitt[p.nr].kapitel.nr) : null;
    var traff = function (x) { return x && (koId(x) === koId(p) || (kapAv && x.typ === 'kapitel' && String(x.nr) === kapAv)); };
    if (ko && traff(ko.pagar)) return 'pagar';
    if (ko && (ko.poster || []).some(traff)) return 'iko';
    return koUpptagen(ko) ? 'ko' : 'bygg';
  }
  // Notisen i hörnet efter en ändring av status eller kö: ett nytt fel, eller det som just blev inläst.
  function byggNotis(I, fore, efter, koFore, koEfter) {
    if (koEfter && koEfter.fel && !(koFore && koId(koFore.fel) === koId(koEfter.fel))) return { typ: 'fel', text: (koEfter.fel.typ === 'kapitel' ? 'Kapitel ' : 'Avsnitt ') + koEfter.fel.nr + ' blev inte klart.', post: koEfter.fel };
    if (!efter) return null;
    // Ombygget av en klar kurs är färdigt: pagar är borta, och posten väntar inte i kön (BESLUT 2026-12-22).
    var p = efter.klar && koFore && koFore.pagar;
    if (p && koEfter && [koEfter.pagar].concat(koEfter.poster || []).every(function (x) { return koId(x) !== koId(p); })) {
      return { typ: 'klar', text: (p.typ === 'kapitel' ? 'Kapitel ' : 'Avsnitt ') + p.nr + ' är ombyggt.', mal: (p.typ === 'kapitel' ? '#kap-' : '#a-') + p.nr };
    }
    var f = inlasta(I, fore), e = inlasta(I, efter), nya = I.avsnittOrdning.filter(function (nr) { return e[nr] && !f[nr]; });
    if (!nya.length) return null;
    var antal = nya.reduce(function (s, nr) { return s + I.uppgifterIAvsnitt(nr).length; }, 0), upp = antal + (antal === 1 ? ' uppgift' : ' uppgifter');
    // Kapitlet när de nya avsnitten gör det komplett, med kapitlets alla uppgifter (kort 6.6/06).
    var kap = String(I.avsnitt[nya[0]].kapitel.nr), helt = I.kapitel.filter(function (k) { return String(k.nr) === kap; })[0];
    if (helt && !kapitelOlast(I, efter, kap) && nya.every(function (nr) { return String(I.avsnitt[nr].kapitel.nr) === kap; })) {
      var alla = helt.avsnitt.reduce(function (s, a) { return s + I.uppgifterIAvsnitt(a.nr).length; }, 0);
      return { typ: 'klar', text: 'Kapitel ' + kap + ' är inläst · ' + alla + (alla === 1 ? ' uppgift' : ' uppgifter'), mal: '#kap-' + kap };
    }
    if (nya.length === 1) return { typ: 'klar', text: 'Avsnitt ' + nya[0] + ' är inläst · ' + upp, mal: '#a-' + nya[0] };
    return { typ: 'klar', text: 'Avsnitt ' + nya.join(', ') + ' är inlästa · ' + upp, mal: '#a-' + nya[0] };
  }
  // Tillbaka-pilen: vyerna man kom ifrån, senaste sist.
  function tillbakaLagg(stack, fran, till) {
    if (!fran || fran === till) return stack;
    var ny = stack.concat([fran]);
    return ny.length > 50 ? ny.slice(-50) : ny;
  }
  function tentaGrannar(I, tenta, nr) { var t = I.tentor.filter(function (x) { return x.id === tenta; })[0]; return grannarI(((t && t.uppgifter) || []).map(function (u) { return String(u.nr); }), nr); }
  // Hur många steg av exemplet som syns. lage 'visa' = steg för steg; 1–3 = öva med de sista 1, 2 eller alla stegen dolda.
  function synligaSteg(antal, lage, visade) {
    if (lage === 'visa') return Math.min(antal, visade);
    var dolda = lage >= 3 ? antal : Math.min(antal, lage);
    return Math.min(antal, antal - dolda + visade);
  }
  function stjarnmarkt(I, st) {
    var s = Object.keys((st && st.stjarnor) || {}), ut = [];
    var met = s.filter(function (k) { return /^op:/.test(k) && I.metoder[k.slice(3)]; }).map(function (k) { var o = I.metoder[k.slice(3)]; return { titel: o.id + ' ' + o.namn, hash: '#k-' + o.id }; });
    var si = s.filter(function (k) { return /^sida:/.test(k) && I.harSida(k.slice(5)); }).map(function (k) { return Number(k.slice(5)); }).sort(function (a, b) { return a - b; }).map(function (n) { return { titel: 's. ' + n, sida: n }; });
    if (met.length) ut.push({ typ: 'metod', rubrik: 'Tentakärnan', poster: met });
    if (si.length) ut.push({ typ: 'sida', rubrik: 'Sidor i boken', poster: si });
    return ut;
  }

  /* ---------- Videor ---------- */
  function sekunder(t) { var p = String(t).split(':').map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]; }
  function ytLank(id, tid) { return 'https://www.youtube.com/watch?v=' + encodeURIComponent(id) + (tid ? '&t=' + sekunder(tid) : ''); }
  // Videoförslag (6.3): förslag syns som videor först när de är godkända.
  function videorFor(I, nr) {
    return Object.keys(I.videor).map(function (id) { return I.videor[id]; }).filter(function (v) { return (v.avsnitt || []).indexOf(nr) >= 0 && !v.utanfor_kursen && !(v.forslag && v.lage !== 'godkand'); })
      .map(function (v) {
        var u = { id: v.id, titel: v.titel, langd: v.langd, serie: v.serie, nedslag: (v.forslag ? [] : (v.nedslag || []).filter(function (n) { return n.verifierad && (!n.avsnitt || n.avsnitt === nr); })) };
        if (v.bild) u.bild = v.bild;
        if (v.forslag) {
          u.kanal = v.kanal;
          if (v.kontrollerad) u.kontrollerad = true; else u.okontrollerad = true;
          if (v.kanal_osaker) u.kanal_osaker = true;
        }
        return u;
      });
  }
  // Fliken Titta i Tentakärnan (kort karna-korning/03): handplockade (karna.json) först, sedan godkända videor för
  // metodens avsnitt med verifierade nedslag ur alla dess avsnitt. Räknas i portalen, så ett nytt godkännande syns direkt.
  function tittaFor(I, o) {
    var valda = [], fler = [];
    (o.videor || []).forEach(function (x) {
      var v = I.videor[x.video]; if (!v || (v.forslag && v.lage !== 'godkand')) return;
      var u = { id: v.id, titel: v.titel, langd: v.langd, tid: x.tid }; if (v.bild) u.bild = v.bild; valda.push(u);
    });
    (o.avsnitt || []).forEach(function (nr) {
      videorFor(I, nr).forEach(function (v) {
        if (valda.some(function (x) { return x.id === v.id; })) return;
        var f = fler.filter(function (y) { return y.id === v.id; })[0];
        if (!f) { fler.push(v); return; }
        v.nedslag.forEach(function (n) { if (!f.nedslag.some(function (m) { return m.tid === n.tid && m.etikett === n.etikett; })) f.nedslag.push(n); });
      });
    });
    fler.forEach(function (v) { v.nedslag.sort(function (a, b) { return sekunder(a.tid) - sekunder(b.tid); }); });
    return { valda: valda, fler: fler };
  }
  function forslagFor(I, nr) {
    return Object.keys(I.videor).map(function (id) { return I.videor[id]; }).filter(function (v) { return v.forslag && v.lage === 'forslag' && (v.avsnitt || []).indexOf(nr) >= 0; })
      .map(function (v) {
        var u = { id: v.id, titel: v.titel, kanal: v.kanal, langd: v.langd, skal: v.skal };
        if (v.kontrollerad) u.kontrollerad = true;
        if (v.kanal_osaker) u.kanal_osaker = true;
        return u;
      });
  }
  // Skälet till att ett avsnitt saknar videor (6.3b), eller null när skäl saknas eller avsnittet har videor eller förslag.
  function tomtSkal(I, nr) {
    var skal = I.tommaSkal && I.tommaSkal[nr];
    if (typeof skal !== 'string' || !skal.trim()) return null;
    return videorFor(I, nr).length || forslagFor(I, nr).length ? null : skal;
  }
  function nyttBeslut(doc, id, lage, t) {
    var n = kopia(doc); n.beslut = n.beslut || {}; n.sok = n.sok || {};
    n.beslut[id] = { lage: lage, t: t };
    return n;
  }
  // Pågår en videosökning för kapitlet? Slutar när körningen skrivit videor-kap<N> med nyare sokt, eller efter 30 minuter.
  function sokPagar(doc, kapDoc, kap, nu) {
    var s = doc && doc.sok && doc.sok[kap];
    if (!s) return false;
    var ts = Date.parse(s);
    if (isNaN(ts) || nu - ts >= 30 * 60000) return false;
    if (kapDoc && kapDoc.sokt && Date.parse(kapDoc.sokt) >= ts) return false;
    return true;
  }
  // Kanalnamnet under ett förslag: tomt och "okänd" (reservlägets platshållare) visas inte (Adam 2026-11-29).
  function kanalText(k) { var t = String(k || '').trim(); return /^okänd$/i.test(t) ? '' : t; }
  // Skälet under ett förslag: äldre förslag börjar med "Kanal, m:ss." som redan står på raden ovanför (Adam 2026-11-29).
  function skalText(v) {
    var t = String((v && v.skal) || '').trim(), k = String((v && v.kanal) || '').trim();
    var e = function (x) { return x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }, tid = '(?:, \\d{1,2}(?::\\d{2}){1,2})?\\.';
    if (/^Ur kursens spellista \(/.test(t)) t = t.replace(/^Ur kursens spellista \([^)]*\)(?:, [\d:]+)?\./, 'Ur kursens spellista.');
    else if (k) t = t.replace(new RegExp('^' + e(k) + tid + '\\s*'), '');
    return t.replace(/^Titeln tar upp /, 'Tar upp ');
  }
  // Videosökets steg (BESLUT 2026-11-29): 0 = körningen startar, 1 = körningen har skrivit "soker" för just den här sökningen.
  function sokSteg(prog, kap, start) { return prog && String(prog.kap) === String(kap) && prog.start === start && prog.steg === 'soker' ? 1 : 0; }
  // Hur det gick för en sökning som startades vid start: pagar | klar | avbruten (sok rensad eller ersatt) | fel (30 minuter utan svar).
  function sokUtfall(doc, kapDoc, kap, start, nu) {
    var s = doc && doc.sok && doc.sok[kap];
    if (s !== start) return 'avbruten';
    var ts = Date.parse(start);
    if (kapDoc && kapDoc.sokt && Date.parse(kapDoc.sokt) >= ts) return 'klar';
    if (isNaN(ts) || nu - ts >= 30 * 60000) return 'fel';
    return 'pagar';
  }
  // Obesvarade förslag i ett kapitel, i avsnittsordning: [{id, avsnitt}] (avsnittet där förslaget syns först).
  function forslagIKapitel(I, kap) {
    var ut = [], sett = {};
    Object.keys(I.avsnitt).forEach(function (nr) {
      if (String(I.avsnitt[nr].kapitel.nr) !== String(kap)) return;
      forslagFor(I, nr).forEach(function (v) { if (!sett[v.id]) { sett[v.id] = true; ut.push({ id: v.id, avsnitt: nr }); } });
    });
    return ut;
  }
  function videoSokKnapp(I, nr) { return videorFor(I, nr).length ? 'Fler förslag' : 'Hitta videor'; }

  // Videorna som chatten får hänvisa till, numrerade V1, V2 … för avsnittet.
  function videoLista(I, nr) { return videorFor(I, nr).map(function (v, i) { return { etikett: 'V' + (i + 1), id: v.id, titel: v.titel, nedslag: v.nedslag }; }); }
  // Sidor och videor som ett svar hänvisar till, för raden "I svaret".
  function kallor(I, text, vlista) {
    var t = String(text || ''), traffar = [], sedda = {};
    t.replace(/\bs\. (\d{1,4})/g, function (m, n, pos) { traffar.push({ pos: pos, typ: 'sida', sida: Number(n) }); return m; });
    t.replace(/\bvideo (V\d+)(?:,? (\d{1,2}:\d{2}(?::\d{2})?))?/gi, function (m, e, tid, pos) { traffar.push({ pos: pos, typ: 'video', etikett: e.toUpperCase(), tid: tid || null }); return m; });
    return traffar.sort(function (a, b) { return a.pos - b.pos; }).map(function (k) {
      if (k.typ === 'sida') return I.harSida(k.sida) ? { typ: 'sida', sida: k.sida } : null;
      var v = (vlista || []).filter(function (x) { return x.etikett === k.etikett; })[0];
      if (!v) return null;
      var tid = k.tid && v.nedslag.some(function (n) { return n.tid === k.tid; }) ? k.tid : null;
      return { typ: 'video', id: v.id, titel: v.titel, etikett: v.etikett, tid: tid };
    }).filter(function (k) {
      if (!k) return false;
      var n = k.typ === 'sida' ? 's' + k.sida : 'v' + k.id + '@' + k.tid;
      if (sedda[n]) return false;
      sedda[n] = true; return true;
    });
  }

  /* ---------- Sök ---------- */
  function sokNorm(s) { return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[$\\{}]/g, ' '); }
  var SOKRUBRIK = { avsnitt: 'Avsnitt', metod: 'Tentakärnan', ruta: 'Satser och definitioner', uppgift: 'Uppgifter', tenta: 'Tentauppgifter', video: 'Videor', text: 'Kursbokens text' };
  function sokIndex(I) {
    var e = [], lagg = function (typ, titel, text, hash) { e.push({ typ: typ, titel: titel, hash: hash, n: sokNorm(titel), t: sokNorm(text) }); };
    I.avsnittOrdning.forEach(function (nr) { lagg('avsnitt', nr + ' ' + I.avsnitt[nr].titel, '', '#a-' + nr); });
    I.metodOrdning.forEach(function (id) { var o = I.metoder[id]; lagg('metod', id + ' ' + o.namn, [o.nar, o.givet, o.sokt].concat(metodSteg(o).map(function (s) { return s.text; })).join(' '), '#k-' + id); });
    I.rutor.forEach(function (r) { lagg('ruta', r.typ + ' ' + r.nr + ' ' + (r.namn || ''), '', '#a-' + r.avsnitt); });
    Object.keys(I.uppgifter).forEach(function (nr) { lagg('uppgift', 'Uppgift ' + nr, I.uppgifter[nr].text, '#u-' + nr); });
    I.tentauppgifter.forEach(function (x) { lagg('tenta', 'Tenta ' + x.tenta + ' · ' + x.nr + (x.u.typ ? ' · ' + x.u.typ : ''), x.u.text, '#' + x.nyckel); });
    Object.keys(I.videor).forEach(function (id) { var v = I.videor[id]; if (v.forslag && v.lage !== 'godkand') return; lagg('video', v.titel, (v.nedslag || []).map(function (n) { return n.etikett; }).join(' '), (v.avsnitt && v.avsnitt[0]) ? '#a-' + v.avsnitt[0] : '#start'); });
    // kursbokens text, en post per sida ([s. N] i texten)
    var kt = (I.D.kurstext && I.D.kurstext.avsnitt) || {};
    I.avsnittOrdning.forEach(function (nr) {
      var delar = String(kt[nr] || '').split(/\[s\. (\d+)\]/);
      for (var i = 1; i < delar.length; i += 2) {
        var raw = delar[i + 1].trim(); if (!raw) continue;
        e.push({ typ: 'text', titel: 's. ' + delar[i] + ' · ' + nr + ' ' + I.avsnitt[nr].titel, hash: '#a-' + nr, sida: Number(delar[i]), n: '', t: sokNorm(raw), raw: raw });
      }
    });
    return e;
  }
  // Meningen där ordet står, högst ~200 tecken. Klipps den, tas $ bort så att ingen formel går sönder.
  function utdrag(raw, ord) {
    var meningar = raw.split(/(?<=[.!?])\s+/), m = meningar.filter(function (x) { return sokNorm(x).indexOf(ord) >= 0; })[0] || meningar[0];
    var hel = (m.match(/\$/g) || []).length % 2 === 0;
    if (m.length <= 200 && hel) return m;
    var ren = m.replace(/\$/g, ''), i = Math.max(0, sokNorm(ren).indexOf(ord) - 80);
    return (i > 0 ? '…' : '') + ren.slice(i, i + 200).trim() + (i + 200 < ren.length ? '…' : '');
  }
  function sok(ix, q, max) {
    var ord = sokNorm(q).split(/\s+/).filter(Boolean);
    if (!ord.length) return [];
    var grupper = {};
    ix.forEach(function (e) {
      if (!ord.every(function (w) { return e.n.indexOf(w) >= 0 || e.t.indexOf(w) >= 0; })) return;
      var poang = ord.filter(function (w) { return e.n.indexOf(w) >= 0; }).length;
      var x = { titel: e.titel, hash: e.hash, poang: poang };
      if (e.typ === 'text') { x.sida = e.sida; x.utdrag = utdrag(e.raw, ord[0]); }
      (grupper[e.typ] = grupper[e.typ] || []).push(x);
    });
    return Object.keys(SOKRUBRIK).filter(function (t) { return grupper[t]; }).map(function (t) {
      var tr = grupper[t].sort(function (a, b) { return b.poang - a.poang; });
      return { typ: t, rubrik: SOKRUBRIK[t], antal: tr.length, traffar: tr.slice(0, max || 6) };
    });
  }

  /* ---------- Innehåll utifrån (säkerhet 2026-12-22) ---------- */
  // Länken om den går till en artefakt på claude.ai, annars null (aldrig javascript: eller en främmande sida).
  function sakerLank(u) { return typeof u === 'string' && /^https:\/\/claude\.ai\/(code\/)?artifact\/[A-Za-z0-9-]+$/.test(u) ? u : null; }
  // Kopplingen till bygget (installning/bygg), eller null om något värde kan vara fri text: den skickas till en uppgift (granskningen 2026-12-24).
  function byggKoppling(c) {
    var enkel = /^[A-Za-z0-9_-]{1,80}$/;
    return c && enkel.test(c.trigger || '') && sakerLank(c.sida) && sakerLank(c.motor) && (!c.kurs || enkel.test(c.kurs)) && (!c.modell || /^[a-z0-9.-]{1,40}$/.test(c.modell)) ? c : null;
  }
  // Samma vitlista som SVG_ELEMENT och SVG_ATTRIBUT i bygg/grund.py (tests/test_grund.py jämför dem).
  var SVG_ELEMENT = 'svg g defs marker path line polyline polygon circle ellipse rect text tspan title desc'.split(' ');
  var SVG_ATTRIBUT = ('id viewBox width height preserveAspectRatio role aria-label aria-hidden x y x1 y1 x2 y2 cx cy r rx ry d points transform dx dy ' +
    'fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit opacity ' +
    'vector-effect paint-order font-size font-family font-weight font-style letter-spacing text-anchor dominant-baseline marker-start marker-mid marker-end ' +
    'markerWidth markerHeight markerUnits refX refY orient').split(' ');
  function svgElement(namn, namnrymd, prefix) { return SVG_ELEMENT.indexOf(namn) >= 0 && !prefix && (!namnrymd || namnrymd === 'http://www.w3.org/2000/svg'); }
  // Presentationsattribut tolkas som CSS: inga bakstreck, och parenteser bara i transform (tal) och url(#id) i marker-*.
  function svgAttribut(namn, varde) {
    if (SVG_ATTRIBUT.indexOf(namn) < 0 || varde.indexOf('\\') >= 0) return false;
    if (namn === 'aria-label' || !/[()]/.test(varde)) return true;
    if (/^marker-/.test(namn)) return /^\s*url\(#[A-Za-z][\w-]*\)\s*$/.test(varde);
    return namn === 'transform' && /^(?:\s*(?:translate|rotate|scale|matrix)\([-+\d.eE,\s]*\)[\s,]*)+$/.test(varde);
  }

  /* ---------- Chatten ---------- */
  function regler(I) {
    var namn = I.kurs.namn || 'kursen';
    return [
      'Du är handledare i kursportalen för ' + namn + '. Studenten räknar på papper och ska lösa uppgiften själv.',
      'Regler:',
      '1. Svara på svenska och kort. Tilltala studenten med du, utan hälsningsfraser. Ta ett steg i taget.',
      '2. Ge inte hela lösningen eller slutsvaret på eget initiativ. Börjar meddelandet med "Visa lösningsförslag": ge då ett fullständigt lösningsförslag steg för steg med kursbokens metod och svaret sist.',
      '3. Facit står i materialet så att du kan kontrollera stegen. Citera det inte.',
      '4. När studenten visar ett steg eller ett svar: säg om det stämmer. Är det fel, peka på var och varför, men räkna inte vidare åt hen.',
      '5. Ber studenten om en ledtråd: ge en liten ledtråd i taget, först vilken idé eller sats som behövs (med sida), sedan hur första steget ställs upp, sedan nästa konkreta steg. Aldrig slutsvaret.',
      '6. Följ kursbokens metod, ord och numrering. Hänvisa med ruta och sida, till exempel "Sats 1.3 (s. 5)". Sidnummer tas från markeringar som [s. 5] i texten.',
      '7. Skriv all matematik i LaTeX mellan dollartecken: $\\frac{3}{a+4}$, $\\vek{u}$. En räkning i flera led: ett led per rad som $$ … $$.',
      '8. Matriser skrivs på en rad som [[1, 2 | 3], [4, 5 | 6]], aldrig inne i $…$. Radoperationer i klammer efter matrisen: [[1, 2 | 3], [2, 1 | 0]]{r2 − 2r1} ∼ [[1, 2 | 3], [0, −3 | −6]].',
      '9. Passar en video, hänvisa som "video V1" eller "video V1 3:20". Använd bara videor och tider ur listan Videor nedan.'
    ].join('\n');
  }
  function avsnittsText(I, nr, max) {
    var t = (I.D.kurstext && I.D.kurstext.avsnitt && I.D.kurstext.avsnitt[nr]) || '';
    return t.length > max ? t.slice(0, max) + ' …(förkortat)' : t;
  }
  function avsnittsHuvud(I, nr) {
    var a = I.avsnitt[nr]; if (!a) return '';
    var r = I.rutorI(nr).map(function (x) { return x.typ + ' ' + x.nr + (x.namn ? ' (' + x.namn + ')' : '') + ', s. ' + x.sida; });
    var met = I.metoderFor(nr).map(function (o) { return o.id + ' ' + o.namn + ': ' + metodSteg(o).map(function (s) { return s.text; }).join(' '); });
    var v = videoLista(I, nr).map(function (x) { return x.etikett + ': ' + x.titel + (x.nedslag.length ? ' (' + x.nedslag.map(function (n) { return n.tid + ' ' + n.etikett; }).join(', ') + ')' : ''); });
    return '=== AVSNITT ' + nr + ' ' + a.titel + (a.sidor ? ' (s. ' + a.sidor[0] + '–' + a.sidor[1] + ')' : '') + ' ===' +
      (r.length ? '\nRutor: ' + r.join('; ') : '') + (met.length ? '\nTentakärnans metoder här:\n' + met.join('\n') : '') + (v.length ? '\nVideor:\n' + v.join('\n') : '');
  }
  var MAX_TECKEN = 48000;
  function turer(forsta, historik, fraga) {
    var h = (historik || []).slice(-20);
    var ut = [{ role: 'user', content: forsta + (h.length ? '' : '\n\n' + fraga) }];
    if (h.length) {
      ut[0].content = forsta + '\n\n' + h[0].content;
      h.slice(1).forEach(function (m) { ut.push({ role: m.role, content: m.content }); });
      if (ut[ut.length - 1].role === 'user') ut.push({ role: 'assistant', content: '…' });
      ut.push({ role: 'user', content: fraga });
    }
    return ut;
  }
  // info: { typ: 'bok', nr } eller { typ: 'tenta', tenta, nr }
  function uppgiftsFraga(I, info, historik, fraga) {
    var del, nr;
    if (info.typ === 'tenta') {
      var x = I.tenta[tentaNyckel(info.tenta, info.nr)];
      nr = (x.u.avsnitt || [])[0];
      del = '=== TENTAUPPGIFT ' + info.tenta + ' nr ' + info.nr + (x.u.poang ? ' (' + x.u.poang + ' p)' : '') + ' ===\n' + x.u.text +
        '\n\n=== FACIT (lösningsförslag, bara för dig) ===\n' + (x.u.losning ||
          '(Lärarens lösning finns bara som bild i portalen. Behövs ett lösningsförslag: räkna själv steg för steg med kursens metod och kontrollera mot svaret.)') +
        '\nSvar: ' + (x.u.svar || '(saknas: räkna själv och säg tydligt att svaret inte är kontrollerat mot facit)');
    } else {
      var u = I.uppgifter[info.nr];
      nr = u.avsnitt;
      del = '=== UPPGIFT ' + u.nr + (u.samling ? ' (' + u.samling + ')' : '') + (u.sida ? ' (s. ' + u.sida + ')' : '') + ' ===\n' + u.text +
        '\n\n=== FACIT (bara för dig' + (u.facit && u.facit.typ ? ', ' + u.facit.typ : '') + ') ===\nSvar: ' + (u.svar || '(saknas: räkna själv)') +
        (u.facit && u.facit.text && u.facit.text !== u.svar ? '\n' + u.facit.text : '') + (u.bokfel ? '\nTryckfel i boken: ' + u.bokfel : '');
    }
    var forsta = regler(I) + '\n\n' + del + '\n\n' + avsnittsHuvud(I, nr) + '\n\n--- Kursbokens text för avsnittet ---\n' + avsnittsText(I, nr, MAX_TECKEN);
    return turer(forsta, historik, fraga);
  }
  function avsnittsFraga(I, nr, historik, fraga) {
    var forsta = regler(I).replace('Studenten räknar på papper och ska lösa uppgiften själv.', 'Studenten läser avsnittet nedan och ställer frågor om det.') +
      '\n\n' + avsnittsHuvud(I, nr) + '\n\n--- Kursbokens text för avsnittet ---\n' + avsnittsText(I, nr, MAX_TECKEN);
    return turer(forsta, historik, fraga);
  }
  var LEDTRAD = 'Ge mig en ledtråd: bara nästa lilla steg, inte svaret.';
  var LOSNING = 'Visa lösningsförslag: hela lösningen steg för steg.';
  // Försök igen efter chattfelet (premiumgranskningen 13 dec, fynd 3): historiken utan frågan och felet, och frågan att
  // skicka igen. Null om samtalet inte slutar med en fråga och chattfelet.
  var CHATTFEL = 'Svaret kunde inte hämtas. Försök igen.';
  // Gränsen för antal frågor får samma knapp sedan 2026-12-25 (före: bara chattfelet).
  var CHATTGRANS = 'För många frågor just nu. Vänta en stund och försök igen.';
  function forsokIgen(m) {
    var n = (m || []).length;
    if (n < 2 || m[n - 1].role !== 'assistant' || (m[n - 1].content !== CHATTFEL && m[n - 1].content !== CHATTGRANS) || m[n - 2].role !== 'user') return null;
    return { meddelanden: m.slice(0, n - 2), fraga: m[n - 2].content };
  }
  // Gräns för chattens frågor per dag och kurs (S3 i ai-workbench): den som ställer frågorna betalar med sin egen
  // Claude-användning, så gränsen är en broms och går att höja för dagen. Bara frågor som fått svar räknas.
  var FRAGOR_PER_DAG = 50, FRAGOR_EXTRA = 20;
  function fragorIdag(st, dag) { var x = st && st.fragor; return x && x.d === dag ? { d: dag, n: Number(x.n) || 0, extra: Number(x.extra) || 0 } : { d: dag, n: 0, extra: 0 }; }
  function fragorKvar(st, dag) { var x = fragorIdag(st, dag); return Math.max(0, FRAGOR_PER_DAG + x.extra - x.n); }
  function raknaFraga(st, dag) { var ny = kopia(st), x = fragorIdag(st, dag); x.n++; ny.fragor = x; return ny; }
  function merFragor(st, dag) { var ny = kopia(st), x = fragorIdag(st, dag); x.extra = Math.max(0, x.n - FRAGOR_PER_DAG) + FRAGOR_EXTRA; ny.fragor = x; return ny; }
  function samtalDok(meddelanden, datum) {
    var m = (meddelanden || []).slice(-40);
    while (m.length && m[0].role !== 'user') m = m.slice(1);
    while (m.length && JSON.stringify(m).length > 150000) { m = m.slice(2); while (m.length && m[0].role !== 'user') m = m.slice(1); }
    return { meddelanden: m, uppdaterad: datum };
  }

  /* ---------- Tentakärnans överblick (BESLUT 2026-11-07) ---------- */
  // Nyare tentor väger mer (BESLUT 2026-11-03): vikten halveras var `halveringstid` år och de `senaste`
  // nyaste tentorna får minst `golv`. Ett tenta-id utan datum får golvet (säkert reservläge).
  function tentaDatum(id, datum) {
    var d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String((datum && datum[id]) || ''));
    if (d) return Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]));
    var m = /^(\d{2})-(\d{2})-(\d{2})/.exec(String(id));
    return m ? Date.UTC(2000 + Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  }
  function tentaVikter(ids, idag, o) {
    o = o || {};
    var halv = o.halveringstid || 2, senaste = o.senaste === undefined ? 5 : o.senaste, golv = o.golv === undefined ? 0.6 : o.golv;
    var nu = Date.UTC(idag.getFullYear(), idag.getMonth(), idag.getDate()), ut = {};
    var dt = function (id) { return tentaDatum(id, o.datum); };
    var med = ids.filter(function (id) { return dt(id) !== null; }).sort(function (a, b) { return dt(b) - dt(a); });
    med.forEach(function (id, i) {
      var ar = Math.max(0, (nu - dt(id)) / 864e5 / 365.25), v = Math.pow(0.5, ar / halv);
      ut[id] = i < senaste ? Math.max(v, golv) : v;
    });
    ids.forEach(function (id) { if (!(id in ut)) ut[id] = golv; });
    return ut;
  }
  function metodVikter(I, idag) {
    var datum = {}; I.tentor.forEach(function (t) { if (t.datum) datum[t.id] = t.datum; });
    var tv = tentaVikter(I.tentor.map(function (t) { return t.id; }), idag, { datum: datum }), ut = {}, max = 0;
    Object.keys(I.metoder).forEach(function (id) {
      var sett = [];
      (I.metoder[id].tentor || []).forEach(function (x) { if (sett.indexOf(x.tenta) < 0 && x.tenta in tv) sett.push(x.tenta); });
      sett.sort(function (a, b) { return (tentaDatum(b, datum) || 0) - (tentaDatum(a, datum) || 0); });
      var v = sett.reduce(function (s, t) { return s + tv[t]; }, 0);
      ut[id] = { vikt: v, antal: sett.length, senast: sett[0] || null };
      if (v > max) max = v;
    });
    Object.keys(ut).forEach(function (id) { ut[id].andel = max ? ut[id].vikt / max : 0; });
    return ut;
  }
  function karnaLista(I, v, ordning) {
    function sortera(ids) {
      return ids.map(function (id, i) { return [id, i]; }).sort(function (a, b) { return (v[b[0]].vikt - v[a[0]].vikt) || a[1] - b[1]; }).map(function (x) { return x[0]; });
    }
    if (ordning === 'amne') return I.grupper.map(function (g) { return { rubrik: g.rubrik, metoder: sortera(g.metoder) }; });
    return [{ rubrik: null, metoder: sortera(I.metodOrdning) }];
  }
  function metodKapitel(I, o) {
    var a = (o.avsnitt || []).map(function (nr) { return I.avsnitt[nr]; }).filter(Boolean)[0];
    return a ? a.kapitel.nr : null;
  }
  function metodInlast(o) { return metodSteg(o).length > 0; }
  // Pluggvy 08: ett steg i karna.json är text eller ett objekt {text, varfor, fallgrop} (varför och fallgrop valfria).
  // Alla steg blir objekt; tom text hoppas över, tomt varför/fallgrop blir null.
  // Steg-flikens vanliga misstag (Adam 2026-12-08): metodens fallgrop och fallor_fran_dig i en kategori, i den
  // ordningen, utan tomma texter och dubbletter.
  function vanligaMisstag(o) {
    var ut = [];
    [o.fallgrop].concat(o.fallor_fran_dig || []).forEach(function (x) { if (typeof x === 'string' && x.trim() && ut.indexOf(x) < 0) ut.push(x); });
    return ut;
  }
  function metodSteg(o) {
    var t = function (x) { return typeof x === 'string' && x.trim() ? x : null; };
    return (o.steg || []).map(function (s) {
      return s && typeof s === 'object' ? { text: t(s.text), varfor: t(s.varfor), fallgrop: t(s.fallgrop) } : { text: t(s), varfor: null, fallgrop: null };
    }).filter(function (s) { return s.text; });
  }
  // Pluggvy 08: hur många exempelsteg som är visade när läget börjar (och efter "Börja om"): steg för steg visar
  // första steget, övningslägena inget av de dolda.
  function exempelStart(lage) { return lage === 'visa' ? 1 : 0; }
  // Pluggvy 08: "Börja om" visas bara när början av läget döljer något (n steg i exemplet).
  function exempelKanBorjaOm(n, lage) { return synligaSteg(n, lage, exempelStart(lage)) < n; }

  // Kort 6.7/05 (BESLUT 2026-12-02): varningarna på Start. Varning med känt steg = åtgärd (räknas i raden),
  // utan steg = upplysning ("Om kursen"); upplysning om en viss tenta visas i Gamla tentor, inte här.
  var VSTEG = { schema: 'Tentadatum', info: 'Kursinformation', kursplan: 'Kursplan', tentor: 'Gamla tentor' };
  function oppnaLista(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' och ' + a[a.length - 1]; }
  var MANAD = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
  function datumText(d) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || '')); return m && MANAD[+m[2] - 1] ? +m[3] + ' ' + MANAD[+m[2] - 1] : String(d || ''); }
  // Nedräkning till tentan på Start (PLAN 2.5 del 1, kort 6.7/02 ticket 03). Hela kalenderdagar, lokalt datum.
  var VECKODAG = ['sön', 'mån', 'tis', 'ons', 'tor', 'fre', 'lör'], MAN3 = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
  function dagnr(d) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || '')); if (!m) return null;
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3]), x = new Date(t);
    return x.getUTCMonth() === +m[2] - 1 && x.getUTCDate() === +m[3] ? t / 864e5 : null;
  }
  function nedrakning(datum, idag) {
    var a = dagnr(idag), b = dagnr(datum); if (a === null || b === null || b < a) return null;
    var n = b - a, x = new Date(b * 864e5);
    return { dagar: n, text: n === 0 ? 'Tentan är i dag' : n + (n === 1 ? ' dag' : ' dagar') + ' till tentan', datum: VECKODAG[x.getUTCDay()] + ' ' + x.getUTCDate() + ' ' + MAN3[x.getUTCMonth()] };
  }
  function valtTentadatum(kurs, val) { return (val && val.tentadatum && val.tentadatum.datum) || (kurs && kurs.tentadatum) || null; }
  function idagLokal(d) { d = d || new Date(); var p = function (n) { return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
  function varningsLage(lista, val, lage) {
    lage = lage || {}; val = val || {};
    var atgarder = [], upplysningar = [], amnen = [];
    (lista || []).forEach(function (v) {
      if (typeof v === 'string') v = { text: v };
      if (!v || !v.text) return;
      if (!VSTEG[v.steg]) { if (!v.tenta) upplysningar.push(String(v.text)); return; }
      var d = v.tentadatum;
      if (d && val.tentadatum && val.tentadatum.datum) return;
      var a = { text: String(v.text), steg: v.steg, stegNamn: VSTEG[v.steg], amne: v.amne || VSTEG[v.steg].toLowerCase() };
      if (d && d.schemat && d.minakurser && lage.db) { a.typ = 'datum'; a.schemat = d.schemat; a.minakurser = d.minakurser; }
      else if (!d && lage.kurs && lage.minakurser) { a.typ = 'minakurser'; a.lank = lage.minakurser + '#k-' + lage.kurs + '/' + v.steg; }
      else a.typ = 'reserv';
      atgarder.push(a);
      if (amnen.indexOf(a.amne) < 0) amnen.push(a.amne);
    });
    var n = atgarder.length;
    return { rad: n ? n + (n === 1 ? ' sak' : ' saker') + ' att kontrollera: ' + oppnaLista(amnen) : null, atgarder: atgarder, upplysningar: upplysningar };
  }


  /* ---------- Kartan (karta.json): en rad per avsnitt, B1x (BESLUT 2026-12-05) ---------- */
  var KARTTYP = { ny: 'Ny idé', sam: 'Känd idé', knyt: 'Knyter ihop' };
  // Avsnittets rad: {typ, forklaring, knyter, byggerPa, anvandsI} eller null utan karta eller med okänd typ.
  // byggerPa = kopplingar in (till = nr), anvandsI = kopplingar ut (fran = nr); knyter = byggerPa för knyt-avsnitt.
  function kartaRad(D, nr) {
    var ka = D && D.karta, a = ka && ka.avsnitt && ka.avsnitt[nr];
    if (!a || !KARTTYP[a.typ]) return null;
    var in_ = [], ut = [];
    (ka.kopplingar || []).forEach(function (x) {
      if (x.till === nr && x.fran && in_.indexOf(x.fran) < 0) in_.push(x.fran);
      if (x.fran === nr && x.till && ut.indexOf(x.till) < 0) ut.push(x.till);
    });
    in_.sort(naturligt); ut.sort(naturligt);
    return { typ: a.typ, forklaring: a.forklaring || '', knyter: a.typ === 'knyt' ? in_.slice() : [], byggerPa: in_, anvandsI: ut };
  }
  function harKarta(D, k) { return ((k && k.avsnitt) || []).some(function (a) { return !!kartaRad(D, a.nr); }); }

  // Avsnittssidans flikar (BESLUT 2026-12-22, variant A), samma mönster som Pluggvyn. En del som kursen saknar helt får
  // ingen flik; en del som bara är tom i avsnittet har kvar fliken, som säger varför. visa = siffran på fliken: null utan
  // siffra, '–' när avsnittet inte är inläst och delen är tom. val.sok: videosöket kan visas. val.olast: inte inläst.
  function avsnittFlikar(I, nr, val) {
    var a = I.avsnitt[nr], v = val || {}, rutor = I.rutorI(nr).length, ut = [];
    var lagg = function (id, namn, antal) { ut.push({ id: id, namn: namn, antal: antal, visa: antal === 0 && v.olast ? '–' : antal }); };
    if (a.sidor || rutor) lagg('las', 'Läs', rutor || null);
    if (Object.keys(I.videor).length || v.sok) lagg('titta', 'Titta', videorFor(I, nr).length + forslagFor(I, nr).length);
    if (Object.keys(I.uppgifter).length) lagg('rakna', 'Räkna', I.uppgifterIAvsnitt(nr).length);
    if (I.tentor.length || I.metodOrdning.length) lagg('tenta', 'Tenta', avsnittTentauppgifter(I, nr).length || (I.tentor.length ? 0 : null));
    lagg('fraga', 'Fråga', null);
    return ut;
  }
  function avsnittTentauppgifter(I, nr) { return I.tentauppgifter.filter(function (x) { return (x.u.avsnitt || []).indexOf(nr) >= 0; }); }
  // Räkna: borja = avsnittets uppgifter som övar tentametoderna (metodens ova), bara när de är en del av uppgifterna.
  // Resten: bokens för sig, alla arbetsblad och lektioner ihop.
  function avsnittRakna(I, nr) {
    var alla = I.uppgifterIAvsnitt(nr), met = [], borja = alla.filter(function (u) {
      return I.metoderFor(nr).filter(function (o) { var ja = (o.ova || []).indexOf(u.nr) >= 0; if (ja && met.indexOf(o.id) < 0) met.push(o.id); return ja; }).length;
    });
    if (borja.length === alla.length) { borja = []; met = []; }
    var g = I.samlingarI(nr).map(function (x) { return { namn: x.namn, bok: x.bok, uppgifter: x.uppgifter.filter(function (u) { return borja.indexOf(u) < 0; }) }; }).filter(function (x) { return x.uppgifter.length; });
    var bok = g.filter(function (x) { return x.bok; }), blad = g.filter(function (x) { return !x.bok; });
    return { borja: borja, metoder: met, grupper: bok.map(function (x) { return { namn: borja.length ? 'Fler ur boken' : 'Boken', uppgifter: x.uppgifter }; })
      .concat(blad.length ? [{ namn: oppnaLista(blad.map(function (x) { return x.namn; })), uppgifter: [].concat.apply([], blad.map(function (x) { return x.uppgifter; })) }] : []) };
  }
  // Tenta: metoderna som prövar avsnittet (de som hör till färst avsnitt först, sedan efter vikt; egen = bara det här
  // avsnittet), tentauppgifterna där avsnittet behövs, och hur många tentor de kommer från.
  function avsnittTenta(I, nr, idag) {
    var v = metodVikter(I, idag), up = avsnittTentauppgifter(I, nr), tentor = [];
    up.forEach(function (x) { if (tentor.indexOf(x.tenta) < 0) tentor.push(x.tenta); });
    var met = I.metoderFor(nr).map(function (o, i) { return { o: o, egen: o.avsnitt.length === 1, antal: v[o.id].antal, i: i }; })
      .sort(function (a, b) { return a.o.avsnitt.length - b.o.avsnitt.length || v[b.o.id].vikt - v[a.o.id].vikt || a.i - b.i; });
    return { metoder: met.map(function (m) { return { o: m.o, egen: m.egen, antal: m.antal }; }), uppgifter: up, tentor: tentor.length };
  }
  // Pluggvyn (biljett pluggvy 07): grannar och plats i Metodlistans valda ordning, inga pilar förbi kanterna.
  function metodGrannar(I, v, ordning, id) {
    var l = [].concat.apply([], karnaLista(I, v, ordning).map(function (g) { return g.metoder; })), i = l.indexOf(id);
    return i < 0 ? null : { fore: i > 0 ? l[i - 1] : null, nasta: i < l.length - 1 ? l[i + 1] : null, plats: i + 1, antal: l.length };
  }
  // Pluggvyns flikar: {id, namn, antal, tom, visa}. antal: steg, Läs först (alla rutor i metodens avsnitt när Läs först
  // är tomt), videor, bokens uppgifter, tentauppgifter. Antalet är regeln för om fliken har innehåll: tom = null med
  // innehåll, annars varför (tomLage). visa = siffran på fliken: '–' när kapitlet inte är byggt, förslagens antal.
  // Läs bär rutor (lasForst) och Titta videor (tittaFor), så vyn inte räknar dem igen.
  function metodFlikar(I, o, st) {
    var t = tittaFor(I, o), lf = lasForst(I, o);
    return [['steg', 'Steg', metodSteg(o).length], ['las', 'Läs', lf.forst.length || lf.resten.length], ['titta', 'Titta', t.valda.length + t.fler.length],
      ['ova', 'Öva', (o.ova || []).length], ['tenta', 'Tenta', (o.tentor || []).length]].map(function (x) {
      var tom = x[2] ? null : tomOrsak(I, st, o, x[0]), f = { id: x[0], namn: x[1], antal: x[2], tom: tom, visa: !tom ? x[2] : tom.typ === 'ej-byggt' ? '–' : tom.typ === 'forslag' ? tom.antal : x[2] };
      if (x[0] === 'las') f.rutor = lf;
      if (x[0] === 'titta') f.videor = t;
      return f;
    });
  }
  // Pluggvy 09: Läs först = rutorna metoden bygger på, i ordning: varför-källan, exemplets källa, rutor som stegen
  // nämner (text och varför, "Sats 1.3" i valfritt skiftläge och blanksteg), utan dubbletter och bara rutor i metodens
  // avsnitt. "Sats 1.12" och "XSats 1.1" är inte Sats 1.1. Resten av avsnittens rutor för sig.
  function regexEsc(x) { return x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function lasForst(I, o) {
    var alla = [];
    (o.avsnitt || []).forEach(function (nr) { I.rutorI(nr).forEach(function (r) { if (alla.indexOf(r) < 0) alla.push(r); }); });
    var forst = [], ta = function (r) { if (r && alla.indexOf(r) >= 0 && forst.indexOf(r) < 0) forst.push(r); };
    var monster = alla.map(function (r) { return [new RegExp('(^|[^\\wåäöÅÄÖ])' + regexEsc(r.typ) + '\\s*' + regexEsc(r.nr) + '(?!\\d|\\.\\d)', 'i'), r]; });
    ta(I.ruta(o.varfor && o.varfor.kalla && o.varfor.kalla.ruta)); ta(I.ruta(o.exempel && o.exempel.kalla && o.exempel.kalla.ruta));
    metodSteg(o).forEach(function (s) {
      var text = s.text + (s.varfor ? '\n' + s.varfor : ''), traffar = [];
      monster.forEach(function (m) { var x = m[0].exec(text); if (x) traffar.push([x.index + x[1].length, m[1]]); });
      traffar.sort(function (a, b) { return a[0] - b[0]; }).forEach(function (x) { ta(x[1]); });
    });
    return { forst: forst, resten: alla.filter(function (r) { return forst.indexOf(r) < 0; }) };
  }
  // Pluggvy 09: varför en flik i Pluggvyn är tom, eller null när den har innehåll (fliken i metodFlikar).
  function tomLage(I, st, o, flik) { return metodFlikar(I, o, st).filter(function (x) { return x.id === flik; })[0].tom; }
  // Orsaken för en flik utan innehåll: forslag = obesvarade videoförslag i metodens avsnitt (Titta; antal och alla
  // avsnitt med förslag), ej-byggt = något av metodens kapitel är inte inläst (steg, Titta, Öva och Tenta kommer med
  // kapitlet; första obyggda i bokens ordning), tomt = verkligen tomt. Läs har innehåll när rutorna finns (de kan
  // finnas före bygget); utan rutor i ett obyggt kapitel är Läs ej-byggt som de andra (Adam 2026-12-08; före: aldrig).
  function tomOrsak(I, st, o, flik) {
    if (flik === 'titta') {
      var id = {}, avs = (o.avsnitt || []).filter(function (nr) { var f = forslagFor(I, nr); f.forEach(function (v) { id[v.id] = true; }); return f.length; });
      if (avs.length) return { typ: 'forslag', antal: Object.keys(id).length, avsnitt: avs };
    }
    var kps = (o.avsnitt || []).map(function (nr) { return I.avsnitt[nr] && String(I.avsnitt[nr].kapitel.nr); });
    var kp = I.kapitel.filter(function (k) { return kps.indexOf(String(k.nr)) >= 0 && kapitelOlast(I, st, k.nr); })[0];
    return kp ? { typ: 'ej-byggt', kapitel: String(kp.nr) } : { typ: 'tomt' };
  }
  // Pluggvy 10: lösta tentauppgifter per metod, för Metodlistans mätare och Tenta-fliken. Löst självständigt eller med
  // hjälp räknas som löst (som rutstatusen). Okända tentauppgifter och dubbletter tar index bort. Varför en metod
  // saknar tentauppgifter ger tomLage(..., 'tenta').
  function metodLosta(o, lagring) {
    var n = (o.tentor || []).map(function (t) { return tentaNyckel(t.tenta, t.nr); });
    return { losta: n.filter(function (x) { return !!lost(lagring, x); }).length, antal: n.length };
  }
  // Metodlistans rad (pluggvy 10; Adam 2026-12-07): är något av metodens kapitel inte byggt säger raden alltid att
  // tentauppgifterna kommer med kapitlet, också när metoden redan har kopplade tentauppgifter (Tenta-fliken visar dem
  // ändå). Annars "n av m lösta" med mätare, eller ingen text utan tentauppgifter. matare = visa lösta-mätaren.
  function metodRadText(I, st, o, lagring) {
    var tom = tomOrsak(I, st, o, 'tenta');
    if (tom.typ === 'ej-byggt') return { text: 'Tentauppgifterna kommer när kapitel ' + tom.kapitel + ' byggs', matare: false };
    var lt = metodLosta(o, lagring);
    return lt.antal ? { text: lostaText(lt.losta, lt.antal), matare: true } : { text: '', matare: false };
  }
  function lostaText(losta, antal) { return losta + ' av ' + antal + (antal === 1 ? ' tentauppgift löst' : ' tentauppgifter lösta'); }
  // Pluggvy 11: Räknereglernas vy. Reglerna per ämne (regelns grupp, i den ordning ämnena först står i datan; utan grupp
  // ämnet ''), de att kunna (karna) för sig och resten (övriga, "Visa alla") för sig. "Används i" (anvands_i) bara med
  // metoder som finns, en gång var; regel utan fältet får en tom lista och visas utan raden. Gamla K-id har index redan
  // läst som M. Rensningen av okända id är ett skydd: bygget (grund.py, karna_regler) rensar dem redan.
  // visaAlla: knappen Visa alla är tryckt. Svaret har också harAnvands (någon regel har "Används i"), visaOvriga (de
  // övriga syns: knappen tryckt, eller ingen regel är att kunna) och bricka (antalet på raden i Metodlistan: de att
  // kunna, eller alla när ingen är att kunna; aldrig 0).
  function reglerPerAmne(I, visaAlla) {
    var regler = (I.regler || []).filter(function (r) { return r && typeof r === 'object'; }), amnen = [];
    regler.forEach(function (r) { var a = r.grupp || ''; if (amnen.indexOf(a) < 0) amnen.push(a); });
    var post = function (r) {
      var anv = (Array.isArray(r.anvands_i) ? r.anvands_i : []).filter(function (id, i, l) { return I.metoder[id] && l.indexOf(id) === i; });
      return Object.assign({}, r, { anvands_i: anv });
    };
    var dela = function (karna) {
      return amnen.map(function (a) { return { amne: a, regler: regler.filter(function (r) { return !!r.karna === karna && (r.grupp || '') === a; }).map(post) }; }).filter(function (g) { return g.regler.length; });
    };
    var kunna = dela(true), ovriga = dela(false), antalKarna = regler.filter(function (r) { return r.karna; }).length;
    var harAnvands = kunna.concat(ovriga).some(function (g) { return g.regler.some(function (r) { return r.anvands_i.length > 0; }); });
    return { karna: kunna, ovriga: ovriga, antalKarna: antalKarna, antal: regler.length, bricka: antalKarna || regler.length,
      harAnvands: harAnvands, visaOvriga: !!visaAlla || !antalKarna };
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
  // Glidande utfällning (BESLUT 2026-12-10): hur länge höjden glider, i ms; 0 = ingen animation.
  function fallTid(h0, h1) { var d = Math.abs(h1 - h0); return d < 1 ? 0 : d > 160 ? 420 : 280; }
  var Logik = { fallTid: fallTid, FONSTER: FONSTER, utanTitelrad: utanTitelrad, reglerPerAmne: reglerPerAmne, metodLosta: metodLosta, metodRadText: metodRadText, lostaText: lostaText, lasForst: lasForst, oppnaLista: oppnaLista, tomLage: tomLage, metodGrannar: metodGrannar, metodFlikar: metodFlikar, avsnittFlikar: avsnittFlikar, avsnittRakna: avsnittRakna, avsnittTenta: avsnittTenta, kartaRad: kartaRad, harKarta: harKarta, KARTTYP: KARTTYP, naturligt: naturligt, index: index, fyllPa: fyllPa, byggrad: byggrad, tentaNyckel: tentaNyckel, lasHash: lasHash, slaUpp: slaUpp, STATUS: STATUS, statusFor: statusFor, sattStatus: sattStatus,
    markeraHjalp: markeraHjalp, hjalpTagen: hjalpTagen, osakra: osakra, kapitelRakning: kapitelRakning, oppetKapitel: oppetKapitel, vaxlaKapitel: vaxlaKapitel,
    grannar: grannar, flikar: flikar, tillbakaLagg: tillbakaLagg, tentaGrannar: tentaGrannar, synligaSteg: synligaSteg, stjarnmarkt: stjarnmarkt, videoLista: videoLista, kallor: kallor, utdrag: utdrag,
    lost: lost, sattLost: sattLost, migreraST: migreraST, nyHash: nyHash, taBortLost: taBortLost, lostaIdag: lostaIdag, kvittensText: kvittensText, kvittensEjSparad: kvittensEjSparad, harStjarna: harStjarna, vaxlaStjarna: vaxlaStjarna, loggaVy: loggaVy,
    sakerLank: sakerLank, byggKoppling: byggKoppling, koPost: koPost, SVG_ELEMENT: SVG_ELEMENT, SVG_ATTRIBUT: SVG_ATTRIBUT, svgElement: svgElement, svgAttribut: svgAttribut, fortsatt: fortsatt, hashTitel: hashTitel, overblick: overblick, sekunder: sekunder, ytLank: ytLank, videorFor: videorFor, tittaFor: tittaFor, forslagFor: forslagFor, tomtSkal: tomtSkal, nyttBeslut: nyttBeslut, sokPagar: sokPagar, videoSokKnapp: videoSokKnapp, kanalText: kanalText, skalText: skalText, sokSteg: sokSteg, sokUtfall: sokUtfall, forslagIKapitel: forslagIKapitel,
    sokNorm: sokNorm, sokIndex: sokIndex, sok: sok, SOKRUBRIK: SOKRUBRIK,
    uppgiftsFraga: uppgiftsFraga, avsnittsFraga: avsnittsFraga, LEDTRAD: LEDTRAD, LOSNING: LOSNING, CHATTFEL: CHATTFEL, CHATTGRANS: CHATTGRANS, FRAGOR_PER_DAG: FRAGOR_PER_DAG, FRAGOR_EXTRA: FRAGOR_EXTRA, fragorKvar: fragorKvar, raknaFraga: raknaFraga, merFragor: merFragor, forsokIgen: forsokIgen, samtalDok: samtalDok,
    tentaVikter: tentaVikter, metodVikter: metodVikter, karnaLista: karnaLista, nastaKapitel: nastaKapitel, inlasta: inlasta, avsnittOlast: avsnittOlast, kapitelLage: kapitelLage, kapitelOlast: kapitelOlast,
    koTom: koTom, koId: koId, koNamn: koNamn, koLagg: koLagg, koTaBort: koTaBort, koPlats: koPlats, koUpptagen: koUpptagen, koAutoStart: koAutoStart, koTyst: koTyst, knappLage: knappLage, byggNotis: byggNotis, metodKapitel: metodKapitel, metodInlast: metodInlast, metodSteg: metodSteg, vanligaMisstag: vanligaMisstag, exempelStart: exempelStart, exempelKanBorjaOm: exempelKanBorjaOm, varningsLage: varningsLage, datumText: datumText, VSTEG: VSTEG, nedrakning: nedrakning, valtTentadatum: valtTentadatum, idagLokal: idagLokal };
  if (typeof module !== 'undefined' && module.exports) module.exports = Logik; else root.Logik = Logik;
})(this);
