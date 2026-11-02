// Portalens logik: index över kursen, hash-vägar, status, uppgiftsöverblick, sök och chattens
// frågor. Rena funktioner utan DOM, testade i tests/logik.test.js. D = kursens data enligt
// docs/DATAFORMAT.md (kurs, struktur, uppgifter, tentor, karna, begrepp, karta, videor, kurstext).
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
  function index(D) {
    var I = { D: D, kurs: D.kurs || {}, kapitel: (D.struktur && D.struktur.kapitel) || [], avsnitt: {}, avsnittOrdning: [],
      rutor: (D.struktur && D.struktur.rutor) || [], uppgifter: {}, tentor: [], tentauppgifter: [], tenta: {},
      operationer: {}, opOrdning: [], begrepp: {}, videor: {}, sidbilder: (D.struktur && D.struktur.sidbilder) || {} };
    I.kapitel.forEach(function (k) {
      (k.avsnitt || []).forEach(function (a) { I.avsnitt[a.nr] = { nr: a.nr, titel: a.titel, sidor: a.sidor, extra: !!a.extra, har_uppgifter: a.har_uppgifter !== false, kapitel: k }; I.avsnittOrdning.push(a.nr); });
    });
    Object.keys(D.uppgifter || {}).sort(naturligt).forEach(function (nr) {
      var u = D.uppgifter[nr];
      I.uppgifter[nr] = { nr: nr, nyckel: nr, avsnitt: u.avsnitt, sida: u.sida, text: u.text, svar: u.svar, facit: u.facit || null, bokfel: u.bokfel || null, kapitel: (I.avsnitt[u.avsnitt] || {}).kapitel };
    });
    ((D.tentor && D.tentor.tentor) || []).forEach(function (t) {
      I.tentor.push(t);
      (t.uppgifter || []).forEach(function (u) {
        var x = { tenta: t.id, nr: String(u.nr), nyckel: tentaNyckel(t.id, u.nr), u: u, t: t };
        I.tentauppgifter.push(x); I.tenta[x.nyckel] = x;
      });
    });
    I.provtentor = (D.tentor && D.tentor.provtentor) || [];
    ((D.karna && D.karna.operationer) || []).forEach(function (o) { I.operationer[o.id] = o; });
    I.grupper = ((D.karna && D.karna.grupper) || []).map(function (g) { return { rubrik: g.rubrik, operationer: g.operationer.filter(function (id) { return I.operationer[id]; }) }; });
    I.grupper.forEach(function (g) { g.operationer.forEach(function (id) { I.opOrdning.push(id); }); });
    I.regler = (D.karna && D.karna.regler) || [];
    var bk = (D.begrepp && D.begrepp.kapitel) || {};
    Object.keys(bk).forEach(function (knr) { (bk[knr].begrepp || []).forEach(function (b) { I.begrepp[b.id] = { b: b, kapitel: knr }; }); });
    ((D.videor && D.videor.videor) || []).forEach(function (v) { I.videor[v.id] = v; });
    I.serier = (D.videor && D.videor.serier) || [];
    I.uppgifterI = function (knr) { return Object.keys(I.uppgifter).map(function (n) { return I.uppgifter[n]; }).filter(function (u) { return u.kapitel && u.kapitel.nr === knr; }); };
    I.uppgifterIAvsnitt = function (nr) { return Object.keys(I.uppgifter).map(function (n) { return I.uppgifter[n]; }).filter(function (u) { return u.avsnitt === nr; }); };
    I.harSida = function (n) { return Object.prototype.hasOwnProperty.call(I.sidbilder, String(n)); };
    I.sidor = Object.keys(I.sidbilder).map(Number).sort(function (a, b) { return a - b; });
    I.rutorPaSida = function (n) { return I.rutor.filter(function (r) { return Number(r.sida) === Number(n); }); };
    I.ruta = function (namn) { return I.rutor.filter(function (r) { return r.typ + ' ' + r.nr === namn; })[0] || null; };
    I.rutorI = function (nr) { return I.rutor.filter(function (r) { return r.avsnitt === nr; }); };
    I.opFor = function (nr) { return I.opOrdning.filter(function (id) { return (I.operationer[id].avsnitt || []).indexOf(nr) >= 0; }).map(function (id) { return I.operationer[id]; }); };
    return I;
  }

  /* ---------- Vägar ---------- */
  function tentaNyckel(id, nr) { return 't-' + id + '-' + nr; }
  function lasHash(h) {
    h = String(h || '').replace(/^#/, '');
    var m;
    if (!h || h === 'start') return { vy: 'start' };
    if (h === 'karna') return { vy: 'karna', id: null };
    if ((m = /^k-(.+)$/.exec(h))) return { vy: 'karna', id: m[1] };
    if (h === 'tentor') return { vy: 'tentor' };
    if ((m = /^t-(.+)-(\d+[a-z]?)$/.exec(h))) return { vy: 'tenta', tenta: m[1], nr: m[2] };
    if ((m = /^kap-(.+)$/.exec(h))) return { vy: 'kapitel', nr: m[1] };
    if ((m = /^a-(.+)$/.exec(h))) return { vy: 'avsnitt', nr: m[1] };
    if ((m = /^u-(.+)$/.exec(h))) return { vy: 'uppgift', nr: m[1] };
    if (h === 'sok') return { vy: 'sok' };
    return { vy: 'start' };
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
  function taBortLost(st, nyckel) { var ny = kopia(st); if (ny.losta) delete ny.losta[nyckel]; return ny; }
  function harStjarna(st, nyckel) { return !!(st && st.stjarnor && st.stjarnor[nyckel]); }
  function vaxlaStjarna(st, nyckel, datum) {
    var ny = kopia(st); ny.stjarnor = ny.stjarnor || {};
    if (ny.stjarnor[nyckel]) delete ny.stjarnor[nyckel]; else ny.stjarnor[nyckel] = { d: datum };
    return ny;
  }
  function loggaVy(st, vy, tid) {
    var ny = kopia(st); ny.logg = ny.logg || [];
    var sista = ny.logg[ny.logg.length - 1];
    if (!sista || sista.vy !== vy) ny.logg.push({ vy: vy, t: tid });
    if (ny.logg.length > 500) ny.logg = ny.logg.slice(-500);
    return ny;
  }

  /* ---------- Start: fortsätt och uppgiftsöverblick ---------- */
  function hashTitel(I, h) {
    var v = lasHash(h);
    if (v.vy === 'avsnitt' && I.avsnitt[v.nr]) return 'Avsnitt ' + v.nr + ' · ' + I.avsnitt[v.nr].titel;
    if (v.vy === 'uppgift' && I.uppgifter[v.nr]) return 'Uppgift ' + v.nr + ' · ' + (I.avsnitt[I.uppgifter[v.nr].avsnitt] || {}).titel;
    if (v.vy === 'tenta' && I.tenta[tentaNyckel(v.tenta, v.nr)]) return 'Tenta ' + v.tenta + ' · uppgift ' + v.nr;
    if (v.vy === 'karna' && v.id && I.operationer[v.id]) return v.id + ' · ' + I.operationer[v.id].namn;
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

  /* ---------- Videor ---------- */
  function sekunder(t) { var p = String(t).split(':').map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]; }
  function ytLank(id, tid) { return 'https://www.youtube.com/watch?v=' + encodeURIComponent(id) + (tid ? '&t=' + sekunder(tid) : ''); }
  function videorFor(I, nr) {
    return Object.keys(I.videor).map(function (id) { return I.videor[id]; }).filter(function (v) { return (v.avsnitt || []).indexOf(nr) >= 0 && !v.utanfor_kursen; })
      .map(function (v) { return { id: v.id, titel: v.titel, langd: v.langd, serie: v.serie, nedslag: (v.nedslag || []).filter(function (n) { return n.verifierad && (!n.avsnitt || n.avsnitt === nr); }) }; });
  }

  /* ---------- Sök ---------- */
  function sokNorm(s) { return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[$\\{}]/g, ' '); }
  var SOKRUBRIK = { avsnitt: 'Avsnitt', operation: 'Tentakärnan', begrepp: 'Begrepp', ruta: 'Satser och definitioner', uppgift: 'Bokens uppgifter', tenta: 'Tentauppgifter', video: 'Videor' };
  function sokIndex(I) {
    var e = [], lagg = function (typ, titel, text, hash) { e.push({ typ: typ, titel: titel, hash: hash, n: sokNorm(titel), t: sokNorm(text) }); };
    I.avsnittOrdning.forEach(function (nr) { lagg('avsnitt', nr + ' ' + I.avsnitt[nr].titel, '', '#a-' + nr); });
    I.opOrdning.forEach(function (id) { var o = I.operationer[id]; lagg('operation', id + ' ' + o.namn, [o.nar, o.givet, o.sokt].concat(o.steg || []).join(' '), '#k-' + id); });
    Object.keys(I.begrepp).forEach(function (id) { var b = I.begrepp[id].b; lagg('begrepp', b.namn, b.med_ord, '#kap-' + I.begrepp[id].kapitel + '/' + id); });
    I.rutor.forEach(function (r) { lagg('ruta', r.typ + ' ' + r.nr + ' ' + (r.namn || ''), '', '#a-' + r.avsnitt); });
    Object.keys(I.uppgifter).forEach(function (nr) { lagg('uppgift', 'Uppgift ' + nr, I.uppgifter[nr].text, '#u-' + nr); });
    I.tentauppgifter.forEach(function (x) { lagg('tenta', 'Tenta ' + x.tenta + ' · ' + x.nr + (x.u.typ ? ' · ' + x.u.typ : ''), x.u.text, '#' + x.nyckel); });
    Object.keys(I.videor).forEach(function (id) { var v = I.videor[id]; lagg('video', v.titel, (v.nedslag || []).map(function (n) { return n.etikett; }).join(' '), (v.avsnitt && v.avsnitt[0]) ? '#a-' + v.avsnitt[0] : '#start'); });
    return e;
  }
  function sok(ix, q, max) {
    var ord = sokNorm(q).split(/\s+/).filter(Boolean);
    if (!ord.length) return [];
    var grupper = {};
    ix.forEach(function (e) {
      if (!ord.every(function (w) { return e.n.indexOf(w) >= 0 || e.t.indexOf(w) >= 0; })) return;
      var poang = ord.filter(function (w) { return e.n.indexOf(w) >= 0; }).length;
      (grupper[e.typ] = grupper[e.typ] || []).push({ titel: e.titel, hash: e.hash, poang: poang });
    });
    return Object.keys(SOKRUBRIK).filter(function (t) { return grupper[t]; }).map(function (t) {
      var tr = grupper[t].sort(function (a, b) { return b.poang - a.poang; });
      return { typ: t, rubrik: SOKRUBRIK[t], antal: tr.length, traffar: tr.slice(0, max || 6) };
    });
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
      '8. Matriser skrivs på en rad som [[1, 2 | 3], [4, 5 | 6]], aldrig inne i $…$. Radoperationer i klammer efter matrisen: [[1, 2 | 3], [2, 1 | 0]]{r2 − 2r1} ∼ [[1, 2 | 3], [0, −3 | −6]].'
    ].join('\n');
  }
  function avsnittsText(I, nr, max) {
    var t = (I.D.kurstext && I.D.kurstext.avsnitt && I.D.kurstext.avsnitt[nr]) || '';
    return t.length > max ? t.slice(0, max) + ' …(förkortat)' : t;
  }
  function avsnittsHuvud(I, nr) {
    var a = I.avsnitt[nr]; if (!a) return '';
    var r = I.rutorI(nr).map(function (x) { return x.typ + ' ' + x.nr + (x.namn ? ' (' + x.namn + ')' : '') + ', s. ' + x.sida; });
    var ops = I.opFor(nr).map(function (o) { return o.id + ' ' + o.namn + ': ' + (o.steg || []).join(' '); });
    return '=== AVSNITT ' + nr + ' ' + a.titel + (a.sidor ? ' (s. ' + a.sidor[0] + '–' + a.sidor[1] + ')' : '') + ' ===' +
      (r.length ? '\nRutor: ' + r.join('; ') : '') + (ops.length ? '\nTentakärnans operationer här:\n' + ops.join('\n') : '');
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
        '\n\n=== FACIT (lösningsförslag, bara för dig) ===\n' + (x.u.losning || '') + '\nSvar: ' + (x.u.svar || '');
    } else {
      var u = I.uppgifter[info.nr];
      nr = u.avsnitt;
      del = '=== UPPGIFT ' + u.nr + (u.sida ? ' (s. ' + u.sida + ')' : '') + ' ===\n' + u.text +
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
  function samtalDok(meddelanden, datum) {
    var m = (meddelanden || []).slice(-40);
    while (m.length && m[0].role !== 'user') m = m.slice(1);
    while (m.length && JSON.stringify(m).length > 150000) { m = m.slice(2); while (m.length && m[0].role !== 'user') m = m.slice(1); }
    return { meddelanden: m, uppdaterad: datum };
  }

  var Logik = { naturligt: naturligt, index: index, tentaNyckel: tentaNyckel, lasHash: lasHash, STATUS: STATUS, statusFor: statusFor, sattStatus: sattStatus,
    lost: lost, sattLost: sattLost, taBortLost: taBortLost, harStjarna: harStjarna, vaxlaStjarna: vaxlaStjarna, loggaVy: loggaVy,
    fortsatt: fortsatt, hashTitel: hashTitel, overblick: overblick, sekunder: sekunder, ytLank: ytLank, videorFor: videorFor,
    sokNorm: sokNorm, sokIndex: sokIndex, sok: sok, SOKRUBRIK: SOKRUBRIK,
    uppgiftsFraga: uppgiftsFraga, avsnittsFraga: avsnittsFraga, LEDTRAD: LEDTRAD, LOSNING: LOSNING, samtalDok: samtalDok };
  if (typeof module !== 'undefined' && module.exports) module.exports = Logik; else root.Logik = Logik;
})(this);
