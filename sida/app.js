// Kursportalen (mallen), variant D: Start · Tentakärnan · Gamla tentor · Kursen.
// Status, samtal och användningslogg sparas i artefaktens databas (db). Chatten använder sample.
(function () {
  'use strict';
  var L = window.Logik, M = window.Matte;
  var D = JSON.parse(document.getElementById('kursdata').textContent);
  var I = L.index(D), SIX = L.sokIndex(I);
  var KURS = I.kurs, INST = KURS.installningar || {};
  var ST = {}, db = null, ref = null, sampleFn = null, dbLage = 'laddar';
  var mainEl = document.getElementById('main'), menyEl = document.getElementById('meny');
  var vy = L.lasHash(location.hash), forraVy = null;
  var ui = { filter: 'alla', oppna: {}, flik: 'steg', exVisade: {}, sokQ: '' };

  /* ---------- Hjälpare ---------- */
  function esc(s) { return M.escHtml(s); }
  function f(t) { return M.inline(t, { harSida: I.harSida }); }
  function idag() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function sidor(s) { return !s ? '' : s[0] === s[1] ? 's. ' + s[0] : 's. ' + s[0] + '–' + s[1]; }
  function visaFel(t) { var e = document.createElement('div'); e.className = 'fel'; e.setAttribute('role', 'alert'); e.textContent = t; document.body.appendChild(e); setTimeout(function () { e.remove(); }, 6000); }
  window.addEventListener('error', function (e) { visaFel('Fel på sidan: ' + (e.message || 'okänt')); });
  function lugn() { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }

  /* ---------- Ljud: korta, mjuka toner (BESLUT: ljud och rörelse) ---------- */
  var ac = null;
  function ljud(typ) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      if (!ac) ac = new AC(); if (ac.state === 'suspended') ac.resume();
      var T = { klick: [[620, 0, 0.045, 0.022]], mjuk: [[560, 0, 0.04, 0.018]], klar: [[620, 0, 0.05, 0.024], [830, 0.04, 0.07, 0.02]], hjalp: [[560, 0, 0.05, 0.02], [700, 0.04, 0.06, 0.018]] }[typ] || [];
      var t0 = ac.currentTime;
      T.forEach(function (n) {
        var o = ac.createOscillator(), g = ac.createGain(), s = t0 + n[1];
        o.type = 'sine'; o.frequency.value = n[0];
        g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(n[3], s + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, s + n[2]);
        o.connect(g); g.connect(ac.destination); o.start(s); o.stop(s + n[2] + 0.02);
      });
    } catch (e) { /* ljud är inte viktigt */ }
  }

  /* ---------- Spara status ---------- */
  var sparTimer = null;
  function sattST(ny, direkt) {
    ST = ny;
    if (!ref) return;
    clearTimeout(sparTimer);
    sparTimer = setTimeout(function () { ref.set(ST).catch(function () { visaFel('Det gick inte att spara. Försök igen om en stund.'); }); }, direkt ? 0 : 1500);
  }

  /* ---------- Meny ---------- */
  function aktivtKapitel() {
    if (vy.vy === 'kapitel') return vy.nr.split('/')[0];
    if (vy.vy === 'avsnitt' && I.avsnitt[vy.nr]) return I.avsnitt[vy.nr].kapitel.nr;
    if (vy.vy === 'uppgift' && I.uppgifter[vy.nr]) return (I.uppgifter[vy.nr].kapitel || {}).nr;
    return null;
  }
  function renderMeny() {
    var ak = aktivtKapitel(), nl = function (href, text, aktiv) { return '<a class="nl' + (aktiv ? ' aktiv' : '') + '" href="' + href + '"' + (aktiv ? ' aria-current="page"' : '') + '>' + text + '</a>'; };
    var h = '<div class="marke"><svg width="26" height="26" viewBox="0 0 28 28" aria-hidden="true"><rect x="2" y="2" width="24" height="24" rx="7" fill="#2F5BD3"></rect><path d="M9 9h10M9 14h10M9 19h6" stroke="#fff" stroke-width="2.2" stroke-linecap="round"></path></svg><b>' + esc(KURS.namn) + '</b></div>' +
      '<a class="soknapp" href="#sok"><span>Sök</span><kbd>/</kbd></a>' +
      nl('#start', 'Start', vy.vy === 'start') + nl('#karna', 'Tentakärnan', vy.vy === 'karna') + nl('#tentor', 'Gamla tentor', vy.vy === 'tentor' || vy.vy === 'tenta') +
      '<div class="nrub">Kursen</div>';
    I.kapitel.forEach(function (k) {
      h += nl('#kap-' + k.nr, '<span class="nkap">' + esc(k.nr) + ' · ' + esc(k.titel) + '</span>', vy.vy === 'kapitel' && ak === k.nr);
      if (ak === k.nr) {
        h += '<div class="navs">' + (k.avsnitt || []).map(function (a) {
          var akt = (vy.vy === 'avsnitt' && vy.nr === a.nr) || (vy.vy === 'uppgift' && I.uppgifter[vy.nr] && I.uppgifter[vy.nr].avsnitt === a.nr);
          return '<a href="#a-' + esc(a.nr) + '" class="' + (akt ? 'aktiv ' : '') + (a.extra ? 'extra' : '') + '"><span class="prick ' + L.statusFor(ST, a.nr) + '" aria-hidden="true"></span>' + esc(a.nr) + ' ' + esc(a.titel) + (a.extra ? ' (extra)' : '') + '</a>';
        }).join('') + '</div>';
      }
    });
    h += '<div class="mfot"><button type="button" class="hjalpknapp" id="turknapp" aria-expanded="false">? Så används portalen</button></div>';
    menyEl.innerHTML = h;
  }

  /* ---------- Gemensamma bitar ---------- */
  function stjarna(nyckel) { var p = L.harStjarna(ST, nyckel); return '<button type="button" class="stj" data-stj="' + esc(nyckel) + '" aria-pressed="' + p + '" aria-label="' + (p ? 'Ta bort stjärna' : 'Stjärnmärk') + '" title="Stjärnmärk">' + (p ? '★' : '☆') + '</button>'; }
  function ikon(s) { return s === 'sjalv' ? '<span class="ikon-sjalv" title="Löst själv">✓</span>' : s === 'hjalp' ? '<span class="ikon-hjalp" title="Löst med hjälp">◐</span>' : '<span class="ikon-ej" title="Inte gjord">○</span>'; }
  function rutStatus(nyckel) { var l = L.lost(ST, nyckel); return !l ? 'ej' : l.hjalp ? 'hjalp' : 'sjalv'; }
  function ruta(nr, nyckel, hash) { var s = rutStatus(nyckel); return '<a class="ruta ' + s + '" href="' + hash + '"><span>' + esc(nr) + '</span>' + ikon(s) + '</a>'; }
  function kallaKnapp(k) {
    if (!k) return '';
    if (k.ruta) { var r = I.ruta(k.ruta); return r && I.harSida(r.sida) ? '<button type="button" class="kalla" data-sida="' + r.sida + '">' + esc(k.ruta) + ', s. ' + r.sida + '</button>' : '<span class="liten dampad">' + esc(k.ruta) + (r ? ', s. ' + r.sida : '') + '</span>'; }
    if (k.sida) return I.harSida(k.sida) ? '<button type="button" class="kalla" data-sida="' + k.sida + '">s. ' + k.sida + '</button>' : '<span class="liten dampad">s. ' + k.sida + '</span>';
    if (k.egen) return '<span class="liten svag">Eget exempel, kontrollräknat</span>';
    if (k.tenta) return '<a class="liten" href="#t-' + esc(k.tenta) + '-' + esc(k.nr) + '">Tenta ' + esc(k.tenta) + ' · ' + esc(k.nr) + '</a>';
    if (k.video) return '<a class="liten" href="' + esc(L.ytLank(k.video, k.tid)) + '" target="_blank" rel="noopener">Video' + (k.tid ? ', ' + esc(k.tid) : '') + '</a>';
    return '';
  }
  function videoKort(v) {
    return '<div class="video"><a href="' + esc(L.ytLank(v.id)) + '" target="_blank" rel="noopener"><b>' + esc(v.titel) + '</b></a><span class="liten svag">' + esc(v.langd || '') + '</span>' +
      (v.nedslag.length ? '<div class="nedslag">' + v.nedslag.map(function (n) { return '<a href="' + esc(L.ytLank(v.id, n.tid)) + '" target="_blank" rel="noopener">' + esc(n.tid) + ' ' + esc(n.etikett) + '</a>'; }).join(' · ') + '</div>' : '') + '</div>';
  }

  /* ---------- Start ---------- */
  function renderStart() {
    var fo = L.fortsatt(I, ST);
    var h = '<header><h1>Start</h1></header>';
    if (fo) h += '<section class="kort fortsatt"><div><div class="liten dampad">' + (fo.ny ? 'Börja här' : 'Fortsätt där du var') + '</div><div class="t">' + esc(fo.titel) + '</div></div><a class="knapp prim" href="' + esc(fo.hash) + '">Fortsätt →</a></section>';
    (KURS.varningar || []).forEach(function (v) { h += '<div class="varning">' + esc(v) + '</div>'; });
    var F = [['alla', 'Alla'], ['ej', 'Inte gjorda'], ['hjalp', 'Gör om utan hjälp'], ['tentor', 'Bara tentor'], ['stjarna', '★ Stjärnmärkta']];
    h += '<section style="display:flex;flex-direction:column;gap:14px"><div class="rubrikrad"><h2>Uppgifter – gjort och inte gjort</h2><div class="forklaring"><span>' + ikon('sjalv') + ' själv</span><span>' + ikon('hjalp') + ' med hjälp</span><span>' + ikon('ej') + ' inte gjord</span></div></div>' +
      '<div class="rad" role="group" aria-label="Filter">' + F.map(function (x) { return '<button type="button" class="chip" data-filter="' + x[0] + '" aria-pressed="' + (ui.filter === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>';
    var rader = L.overblick(I, ST, ui.filter);
    if (!rader.length) h += '<div class="tom">' + (ui.filter === 'stjarna' ? 'Inga stjärnmärkta uppgifter. Tryck på ☆ vid en uppgift för att samla den här.' : ui.filter === 'hjalp' ? 'Inga uppgifter lösta med hjälp.' : 'Inget att visa.') + '</div>';
    else {
      var forvald = rader.filter(function (r) { return r.sjalv + r.hjalp < r.totalt; })[0];
      h += '<div class="ov">' + rader.map(function (r) {
        var oppen = ui.oppna[r.titel] !== undefined ? ui.oppna[r.titel] : (ui.filter !== 'alla' || (forvald && forvald.titel === r.titel));
        var pS = r.totalt ? 100 * r.sjalv / r.totalt : 0, pH = r.totalt ? 100 * r.hjalp / r.totalt : 0;
        return '<div class="ovrad"><button type="button" class="ovhuv" data-oppna="' + esc(r.titel) + '" aria-expanded="' + oppen + '"><b>' + esc(r.titel) + '</b>' +
          '<span class="stapel" aria-hidden="true"><i class="s" style="width:' + pS + '%"></i><i class="h" style="width:' + pH + '%"></i></span>' +
          '<span class="ovsiffror">' + (r.sjalv + r.hjalp) + ' av ' + r.totalt + ' · ' + r.sjalv + ' själv ' + (oppen ? '⌄' : '›') + '</span></button>' +
          (oppen ? '<div class="rutnat">' + r.rutor.map(function (x) { return ruta(x.nr, x.nyckel, x.hash); }).join('') + '</div>' : '') + '</div>';
      }).join('') + '</div>';
    }
    return h + '</section>';
  }

  /* ---------- Tentakärnan ---------- */
  function renderKarna() {
    if (!I.opOrdning.length) return '<header><h1>Tentakärnan</h1></header><div class="tom">Tentakärnan byggs när kursens gamla tentor och kursbok har lästs in.</div>';
    var id = vy.id && I.operationer[vy.id] ? vy.id : I.opOrdning[0];
    var h = '<header style="display:flex;flex-direction:column;gap:4px"><h1>Tentakärnan</h1><p class="dampad">Kursens viktigaste metoder, ' + I.opOrdning.length + ' stycken. Välj en – därifrån når du steg, bok, video, övning och tenta.</p></header><div class="karna"><div class="oplista">';
    if (I.regler.length) {
      h += '<details class="kort" style="padding:12px 16px"><summary>Räkneregler att kunna (' + I.regler.filter(function (r) { return r.karna; }).length + ')</summary><div class="regler"><ul>' +
        I.regler.filter(function (r) { return r.karna; }).map(function (r) { return '<li><span>' + f(r.regel) + '</span>' + kallaKnapp(r.kalla) + '</li>'; }).join('') + '</ul>' +
        (I.regler.some(function (r) { return !r.karna; }) ? '<details><summary>Visa alla ' + I.regler.length + '</summary><ul>' + I.regler.filter(function (r) { return !r.karna; }).map(function (r) { return '<li><span>' + f(r.regel) + '</span>' + kallaKnapp(r.kalla) + '</li>'; }).join('') + '</ul></details>' : '') + '</div></details>';
    }
    I.grupper.forEach(function (g) {
      h += '<div class="opgrupp">' + esc(g.rubrik) + '</div>' + g.operationer.map(function (oid) {
        var o = I.operationer[oid];
        return '<a class="opl' + (oid === id ? ' aktiv' : '') + '" href="#k-' + esc(oid) + '"' + (oid === id ? ' aria-current="true"' : '') + '><span class="mono">' + esc(oid) + '</span><span>' + f(o.namn) + '</span>' + (L.harStjarna(ST, 'op:' + oid) ? ' <span aria-label="stjärnmärkt">★</span>' : '') + '</a>';
      }).join('');
    });
    return h + '</div><aside class="opdetalj kort" id="opdetalj">' + opDetalj(I.operationer[id]) + '</aside></div>';
  }
  function opDetalj(o) {
    var F = [['steg', 'Steg'], ['las', 'Läs'], ['titta', 'Titta'], ['ova', 'Öva'], ['tenta', 'Tenta']];
    var h = '<div class="rubrikrad"><span class="mono liten svag">' + esc(o.id) + ' · avsnitt ' + esc((o.avsnitt || []).join(', ')) + '</span>' + stjarna('op:' + o.id) + '</div><h2>' + f(o.namn) + '</h2>' +
      '<div class="flikar" role="tablist" aria-label="Del av operationen">' + F.map(function (x) { return '<button type="button" class="flik" role="tab" data-flik="' + x[0] + '" aria-selected="' + (ui.flik === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div><div role="tabpanel" style="display:flex;flex-direction:column;gap:14px">';
    if (ui.flik === 'steg') {
      h += '<p>' + f(o.nar || '') + '</p><div class="gs"><b>Givet</b><span>' + f(o.givet || '') + '</span><b>Sökt</b><span>' + f(o.sokt || '') + '</span></div>' +
        '<ol class="steglista">' + (o.steg || []).map(function (s) { return '<li>' + f(s) + '</li>'; }).join('') + '</ol>';
      if (o.varfor) h += '<div><b>Varför det fungerar.</b> ' + f(o.varfor.text) + ' ' + kallaKnapp(o.varfor.kalla) + '</div>';
      if (o.fallgrop) h += '<div class="varning"><b>Vanligaste misstaget:</b> ' + f(o.fallgrop) + '</div>';
      (o.fallor_fran_dig || []).forEach(function (x) { h += '<div class="varning"><b>Din fälla:</b> ' + f(x) + '</div>'; });
      if (o.figur) h += '<div>' + o.figur + '</div>';
      if (o.exempel) h += exempel(o);
    } else if (ui.flik === 'las') {
      h += (o.avsnitt || []).map(function (nr) { var a = I.avsnitt[nr]; return a ? '<div class="avsrad" style="grid-template-columns:auto minmax(0,1fr)"><span class="mono">' + esc(nr) + '</span><span><a href="#a-' + esc(nr) + '">' + esc(a.titel) + '</a> <span class="liten svag">' + sidor(a.sidor) + '</span><br>' + I.rutorI(nr).map(function (r) { return kallaKnapp({ ruta: r.typ + ' ' + r.nr }); }).join(' · ') + '</span></div>' : ''; }).join('');
    } else if (ui.flik === 'titta') {
      var v = (o.videor || []).map(function (x) { var vv = I.videor[x.video]; return vv ? '<div class="video"><a href="' + esc(L.ytLank(vv.id, x.tid)) + '" target="_blank" rel="noopener"><b>' + esc(vv.titel) + '</b></a><span class="liten svag">' + (x.tid ? 'Börjar ' + esc(x.tid) : esc(vv.langd || '')) + '</span></div>' : ''; }).join('');
      var fler = [];
      (o.avsnitt || []).forEach(function (nr) { L.videorFor(I, nr).forEach(function (vv) { if (!(o.videor || []).some(function (x) { return x.video === vv.id; }) && fler.every(function (y) { return y.id !== vv.id; })) fler.push(vv); }); });
      h += v || fler.length ? v + (fler.length ? '<div class="liten dampad">Fler videor till avsnitten</div>' + fler.map(videoKort).join('') : '') : '<div class="tom">Inga videor kopplade.</div>';
    } else if (ui.flik === 'ova') {
      h += (o.ova || []).length ? '<p class="liten dampad">Bokens uppgifter som övar just det här.</p><div class="rutnat" style="padding:0">' + o.ova.map(function (nr) { return ruta(nr, nr, '#u-' + nr); }).join('') + '</div>' : '<div class="tom">Inga uppgifter kopplade.</div>';
    } else {
      h += (o.tentor || []).length ? '<ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px">' + o.tentor.map(function (t) {
        var n = L.tentaNyckel(t.tenta, t.nr), x = I.tenta[n];
        return '<li class="avsrad" style="grid-template-columns:auto minmax(0,1fr) auto"><span>' + ikon(rutStatus(n)) + '</span><a href="#' + esc(n) + '">Tenta ' + esc(t.tenta) + ' · uppgift ' + esc(t.nr) + '</a><span class="liten svag">' + esc((x && x.u.typ) || '') + (I.provtentor.indexOf(t.tenta) >= 0 ? ' · provtenta' : '') + '</span></li>';
      }).join('') + '</ul>' : '<div class="tom">Inga tentauppgifter kopplade.</div>';
    }
    return h + '</div>';
  }
  function exempel(o) {
    var ex = o.exempel, n = ex.steg.length, visade = Math.min(ui.exVisade[o.id] || 1, n);
    var h = '<section class="ex" aria-label="Genomräknat exempel"><div class="rubrikrad"><b>Exempel</b>' + kallaKnapp(ex.kalla) + '</div><div>' + f(ex.uppgift) + '</div>';
    for (var i = 0; i < visade; i++) h += '<div class="exsteg"><span class="liten svag">Steg ' + (i + 1) + ' av ' + n + '</span>' + M.exSteg(ex.steg[i], f) + '</div>';
    if (visade < n) h += '<div class="rad"><button type="button" class="knapp prim liten" data-exsteg="' + esc(o.id) + '">Nästa steg →</button><button type="button" class="knapp sek liten" data-exalla="' + esc(o.id) + '">Visa alla</button></div>';
    else h += '<div><b>Svar:</b> ' + f(ex.svar) + '</div>' + (ex.svar_fall ? M.svarTabell(ex.svar_fall, f) : '');
    return h + '</section>';
  }

  /* ---------- Gamla tentor ---------- */
  function renderTentor() {
    if (!I.tentor.length) return '<header><h1>Gamla tentor</h1></header><div class="tom">Inga tentor inlästa. De läggs till i uppstarten.</div>';
    var h = '<header><h1>Gamla tentor</h1></header>';
    I.tentor.forEach(function (t) {
      var annan = KURS.kod && t.kurs && t.kurs !== KURS.kod;
      h += '<section class="kort"><div class="rubrikrad"><h2>' + esc(t.datum || t.id) + '</h2><span class="liten svag">' + esc(t.kurs || '') + (I.provtentor.indexOf(t.id) >= 0 ? ' · provtenta' : '') + '</span></div>' +
        (annan ? '<div class="varning">Från ' + esc(t.kurs) + ', inte ' + esc(KURS.kod) + '. Kontrollera mot kursplanen.</div>' : '') +
        (t.uppgifter || []).map(function (u) {
          var n = L.tentaNyckel(t.id, u.nr);
          return '<div class="avsrad"><span>' + ikon(rutStatus(n)) + '</span><a href="#' + esc(n) + '">Uppgift ' + esc(u.nr) + (u.typ ? ' · ' + esc(u.typ) : '') + '</a><span class="liten svag">' + (u.poang ? u.poang + ' p' : '') + '</span></div>';
        }).join('') + '</section>';
    });
    return h;
  }

  /* ---------- Kursen: kapitel och avsnitt ---------- */
  function renderKapitel() {
    var delar = vy.nr.split('/'), k = I.kapitel.filter(function (x) { return x.nr === delar[0]; })[0];
    if (!k) return '<div class="tom">Kapitlet finns inte.</div>';
    var KA = (D.karta && D.karta.avsnitt) || {}, BK = ((D.begrepp && D.begrepp.kapitel) || {})[k.nr] || {};
    var h = '<div class="brod"><a href="#start">Start</a><span>/</span><span>Kapitel ' + esc(k.nr) + '</span></div><header><h1>Kapitel ' + esc(k.nr) + ' · ' + esc(k.titel) + '</h1></header>';
    var pb = BK.pa_en_bild;
    h += '<section class="kort"><h2>' + esc((pb && pb.rubrik) || 'Kapitlet på en bild') + '</h2>' + (pb && pb.ingress ? '<p>' + f(pb.ingress) + '</p>' : '');
    h += (k.avsnitt || []).map(function (a) {
      var ka = KA[a.nr] || {}, typ = { ny: 'Ny idé', sam: 'Känd idé', knyt: 'Knyter ihop' }[ka.typ];
      var in_ = ((D.karta && D.karta.kopplingar) || []).filter(function (x) { return x.till === a.nr; }).map(function (x) { return '<a href="#a-' + esc(x.fran) + '">' + esc(x.fran) + '</a>' + (x.sort === 'samma_ide' ? ' (samma idé)' : ''); });
      return '<div class="avsrad"><span class="mono">' + esc(a.nr) + '</span><span><a href="#a-' + esc(a.nr) + '"><b>' + esc(a.titel) + '</b></a>' + (a.extra ? ' <span class="tagg">Extra</span>' : '') + (ka.forklaring ? '<br><span class="dampad">' + f(ka.forklaring) + '</span>' : '') + (in_.length ? '<br><span class="liten svag">Bygger på ' + in_.join(', ') + '</span>' : '') + '</span><span>' + (typ ? '<span class="tagg ' + esc(ka.typ) + '">' + typ + '</span>' : '') + '</span></div>';
    }).join('') + '</section>';
    if (pb && pb.rader && pb.rader.length) h += '<section class="kort"><h3>Frågor och vad du använder</h3>' + pb.rader.map(function (r) { return '<div class="avsrad" style="grid-template-columns:minmax(0,1fr) auto"><span>' + f(r.fraga) + '</span><span class="liten">' + (r.operationer || []).map(function (id) { return '<a href="#k-' + esc(id) + '">' + esc(id) + '</a>'; }).join(' ') + '</span></div>'; }).join('') + '</section>';
    var bl = BK.begrepp || [];
    if (bl.length) {
      h += '<h2>Begrepp</h2><div class="begrepp">' + bl.map(function (b) {
        return '<article class="kort' + (delar[1] === b.id ? ' markerad' : '') + '" id="' + esc(b.id) + '"><h3>' + esc(b.namn) + '</h3><p>' + f(b.med_ord || '') + '</p>' +
          (b.exakt ? '<details><summary>Exakt, som i boken</summary><div>' + f(b.exakt.text) + ' ' + kallaKnapp(b.exakt.kalla) + '</div></details>' : '') +
          ((b.blanda_ihop || []).length ? '<details><summary>Lätt att blanda ihop</summary><ul>' + b.blanda_ihop.map(function (x) { return '<li>' + f(x) + '</li>'; }).join('') + '</ul></details>' : '') +
          (b.testa ? '<details><summary>Testa själv</summary><div>' + f(b.testa.uppgift) + '</div><details><summary>Visa lösning</summary>' + (b.testa.losning || []).map(function (x) { return '<div>' + f(x) + '</div>'; }).join('') + '</details></details>' : '') +
          (((b.bygger_pa || []).length || (b.operationer || []).length) ? '<div class="liten svag">' + ((b.bygger_pa || []).length ? 'Bygger på ' + b.bygger_pa.map(function (x) { var y = I.begrepp[x]; return y ? '<a href="#kap-' + esc(y.kapitel) + '/' + esc(x) + '">' + esc(y.b.namn) + '</a>' : ''; }).join(', ') + '. ' : '') +
            ((b.operationer || []).length ? 'Räknas med ' + b.operationer.map(function (id) { return '<a href="#k-' + esc(id) + '">' + esc(id) + '</a>'; }).join(', ') + '.' : '') + '</div>' : '') + '</article>';
      }).join('') + '</div>';
    }
    return h;
  }
  function renderAvsnitt() {
    var a = I.avsnitt[vy.nr];
    if (!a) return '<div class="tom">Avsnittet finns inte.</div>';
    var s = L.statusFor(ST, a.nr), up = I.uppgifterIAvsnitt(a.nr), ops = I.opFor(a.nr), vids = L.videorFor(I, a.nr), rutor = I.rutorI(a.nr);
    var h = '<div class="brod"><a href="#kap-' + esc(a.kapitel.nr) + '">Kapitel ' + esc(a.kapitel.nr) + ' · ' + esc(a.kapitel.titel) + '</a></div>' +
      '<header class="rubrikrad"><h1>' + esc(a.nr) + ' ' + esc(a.titel) + '</h1><div class="status" role="group" aria-label="Hur det går">' +
      ['ej', 'osaker', 'kan'].map(function (x) { return '<button type="button" data-status="' + x + '" aria-pressed="' + (s === x) + '">' + L.STATUS[x] + '</button>'; }).join('') + '</div></header>';
    if (a.extra) h += '<div class="varning">Extra-avsnitt. Kan hoppas över om det inte förekommer på tentorna.</div>';
    h += '<section class="kort"><h2>Läs</h2><div class="rad">' + (a.sidor && I.harSida(a.sidor[0]) ? '<button type="button" class="knapp sek liten" data-sida="' + a.sidor[0] + '">Kursboken ' + sidor(a.sidor) + '</button>' : (a.sidor ? '<span class="dampad">Kursboken ' + sidor(a.sidor) + '</span>' : '')) + '</div>' +
      (rutor.length ? '<div class="rad">' + rutor.map(function (r) { return I.harSida(r.sida) ? '<button type="button" class="chip" data-sida="' + r.sida + '">' + esc(r.typ + ' ' + r.nr) + (r.namn ? ' · ' + esc(r.namn) : '') + '</button>' : '<span class="chip">' + esc(r.typ + ' ' + r.nr) + '</span>'; }).join('') + '</div>' : '') + '</section>';
    h += '<section class="kort"><h2>Titta</h2>' + (vids.length ? vids.map(videoKort).join('') : '<p class="dampad">Inga videor kopplade till avsnittet.</p>') + '</section>';
    h += '<section class="kort"><h2>Fråga</h2><div id="chatt" class="chatt"></div></section>';
    h += '<section class="kort"><h2>Räkna</h2>';
    if (up.length) h += '<div class="rutnat" style="padding:0">' + up.map(function (u) { return ruta(u.nr, u.nr, '#u-' + u.nr); }).join('') + '</div>';
    else {
      var nasta = I.avsnittOrdning.slice(I.avsnittOrdning.indexOf(a.nr) + 1).filter(function (n) { return I.uppgifterIAvsnitt(n).length; })[0];
      h += '<p class="dampad">Avsnittet har inga egna uppgifter. Läs det ändå' + (nasta ? ' – det används i ' + '<a href="#a-' + esc(nasta) + '">' + esc(nasta) + '</a>.' : '.') + '</p>';
    }
    if (ops.length) h += '<p class="liten dampad">Tentakärnan: ' + ops.map(function (o) { return '<a href="#k-' + esc(o.id) + '">' + esc(o.id) + ' ' + f(o.namn) + '</a>'; }).join(' · ') + '</p>';
    return h + '</section>';
  }

  /* ---------- Uppgiftsvy (bokens uppgift eller tentauppgift) ---------- */
  function renderUppgift(info) {
    var nyckel, rubrik, text, sida, facitHtml, tillbaka, stjNyckel;
    if (info.typ === 'tenta') {
      var x = I.tenta[L.tentaNyckel(info.tenta, info.nr)];
      if (!x) return '<div class="tom">Tentauppgiften finns inte.</div>';
      nyckel = x.nyckel; stjNyckel = 'tenta:' + nyckel; rubrik = 'Tenta ' + esc(x.tenta) + ' · uppgift ' + esc(x.nr) + (x.u.poang ? ' <span class="liten svag">' + x.u.poang + ' p</span>' : '');
      text = x.u.text; tillbaka = '<a href="#tentor">Gamla tentor</a>';
      facitHtml = '<details><summary>Visa lösning</summary><div style="display:flex;flex-direction:column;gap:8px">' + M.formatSvar(x.u.losning || '', { harSida: I.harSida }) + (x.u.svar ? '<div><b>Svar:</b> ' + f(x.u.svar) + '</div>' : '') + '</div></details>';
    } else {
      var u = I.uppgifter[info.nr];
      if (!u) return '<div class="tom">Uppgiften finns inte.</div>';
      var a = I.avsnitt[u.avsnitt];
      nyckel = u.nr; stjNyckel = 'uppgift:' + u.nr; rubrik = 'Uppgift ' + esc(u.nr); text = u.text; sida = u.sida;
      tillbaka = '<a href="#a-' + esc(u.avsnitt) + '">' + esc(u.avsnitt) + ' ' + esc(a ? a.titel : '') + '</a>';
      facitHtml = u.facit || u.svar ? '<details><summary>Visa facit</summary><div style="display:flex;flex-direction:column;gap:6px">' + (u.svar ? '<div><b>Svar:</b> ' + f(u.svar) + '</div>' : '') +
        (u.facit && u.facit.text && u.facit.text !== u.svar ? '<div>' + f(u.facit.text) + '</div>' : '') + (u.facit && u.facit.sida ? kallaKnapp({ sida: u.facit.sida }) : '') + (u.bokfel ? '<div class="varning">Tryckfel i boken: ' + f(u.bokfel) + '</div>' : '') + '</div></details>' : '<p class="liten svag">Boken har inget facit till uppgiften.</p>';
    }
    var l = L.lost(ST, nyckel);
    var h = '<div class="brod">' + tillbaka + '</div><div class="delad"><div class="v"><section class="kort"><div class="rubrikrad"><h1 style="font-size:26px">' + rubrik + '</h1>' + stjarna(stjNyckel) + '</div>' +
      (sida ? '<div>' + kallaKnapp({ sida: sida }) + '</div>' : '') + '<div class="uppgtext">' + f(text) + '</div>' + facitHtml +
      '<div style="border-top:1px solid var(--linje2);padding-top:12px;display:flex;flex-direction:column;gap:8px"><b>Klar?</b><div class="klar">' +
      '<button type="button" class="knapp sek liten sj" data-lost="sjalv" aria-pressed="' + !!(l && !l.hjalp) + '">✓ Löst själv</button>' +
      '<button type="button" class="knapp sek liten hj" data-lost="hjalp" aria-pressed="' + !!(l && l.hjalp) + '">◐ Löst med hjälp</button>' +
      (l ? '<button type="button" class="knapp sek liten" data-lost="ej">Ångra</button>' : '') + '</div></div></section></div>' +
      '<div class="h"><section class="kort"><h2>Fråga om uppgiften</h2><div id="chatt" class="chatt"></div></section></div></div>';
    return h;
  }

  /* ---------- Sök ---------- */
  function renderSok() {
    return '<header><h1>Sök</h1></header><div class="sok"><label for="sokfalt" class="liten dampad">Avsnitt, operationer, begrepp, satser, uppgifter, tentor och videor</label><input id="sokfalt" type="search" autocomplete="off" value="' + esc(ui.sokQ) + '" placeholder="Sök i kursen"></div><div id="sokres" style="display:flex;flex-direction:column;gap:12px">' + sokRes() + '</div>';
  }
  function sokRes() {
    if (!ui.sokQ.trim()) return '';
    var g = L.sok(SIX, ui.sokQ, 8);
    if (!g.length) return '<div class="tom">Inga träffar på "' + esc(ui.sokQ) + '".</div>';
    return g.map(function (x) { return '<section class="kort sokgrupp"><div class="rubrikrad"><h3>' + esc(x.rubrik) + '</h3><span class="liten svag">' + x.antal + '</span></div><ul>' + x.traffar.map(function (t) { return '<li><a href="' + esc(t.hash) + '">' + f(t.titel) + '</a></li>'; }).join('') + '</ul></section>'; }).join('');
  }

  /* ---------- Chatten ---------- */
  var chatt = { nyckel: null, meddelanden: [], svarar: false, strom: '', abort: null };
  function chattFor() {
    if (vy.vy === 'uppgift') return { nyckel: 'u-' + vy.nr, info: { typ: 'bok', nr: vy.nr }, uppg: true };
    if (vy.vy === 'tenta') return { nyckel: L.tentaNyckel(vy.tenta, vy.nr), info: { typ: 'tenta', tenta: vy.tenta, nr: vy.nr }, uppg: true };
    if (vy.vy === 'avsnitt') return { nyckel: 'a-' + vy.nr, nr: vy.nr, uppg: false };
    return null;
  }
  function startaChatt() {
    var c = chattFor(), el = document.getElementById('chatt');
    if (!c || !el) return;
    if (chatt.nyckel !== c.nyckel) {
      chatt = { nyckel: c.nyckel, meddelanden: [], svarar: false, strom: '', abort: null };
      if (db) db.doc('samtal/' + c.nyckel).get().then(function (s) { var d = s.exists && s.data(); if (d && chatt.nyckel === c.nyckel && !chatt.meddelanden.length) { chatt.meddelanden = d.meddelanden || []; ritaChatt(); } }).catch(function () {});
    }
    ritaChatt();
  }
  function ritaChatt() {
    var c = chattFor(), el = document.getElementById('chatt');
    if (!c || !el) return;
    if (!sampleFn) { el.innerHTML = '<p class="dampad liten">' + (dbLage === 'laddar' ? 'Ansluter …' : 'Chatten fungerar när sidan är öppen i Claude.') + '</p>'; return; }
    var h = '<div class="bubblor" id="bubblor" aria-live="polite">' + chatt.meddelanden.map(function (m) { return '<div class="bubbla ' + m.role + '">' + (m.role === 'user' ? '<p>' + esc(m.content) + '</p>' : M.formatSvar(m.content, { harSida: I.harSida })) + '</div>'; }).join('');
    if (chatt.svarar) h += '<div class="bubbla assistant">' + (chatt.strom ? M.formatSvar(M.utanOppenMatte(chatt.strom), { harSida: I.harSida }) : '<p class="svag">Tänker …</p>') + '</div>';
    h += '</div>';
    var knappar = [];
    if (c.uppg) {
      if (INST.ledtrad !== false) knappar.push('<button type="button" class="chip" data-chattsnabb="ledtrad">Ledtråd</button>');
      knappar.push('<button type="button" class="chip" data-chattsnabb="losning">Visa lösningsförslag</button>');
    } else if (!chatt.meddelanden.length) {
      var r = I.rutorI(c.nr)[0];
      knappar.push('<button type="button" class="chip" data-chattfraga="' + esc(r ? 'Förklara ' + r.typ + ' ' + r.nr + ' med ett enkelt exempel' : 'Vad är det viktigaste i avsnittet?') + '">' + esc(r ? 'Förklara ' + r.typ + ' ' + r.nr : 'Det viktigaste') + '</button>');
      knappar.push('<button type="button" class="chip" data-chattfraga="Vilka misstag är vanliga i det här avsnittet?">Vanliga misstag</button>');
    }
    h += (knappar.length ? '<div class="forslag">' + knappar.join('') + '</div>' : '') +
      '<form class="skriv" id="chattform"><label for="chattfalt" class="liten" style="position:absolute;left:-9999px">Skriv en fråga</label><textarea id="chattfalt" rows="2" placeholder="' + (c.uppg ? 'Fråga om uppgiften, eller skriv hur du har räknat' : 'Fråga om avsnittet') + '"' + (chatt.svarar ? ' disabled' : '') + '></textarea>' +
      (chatt.svarar ? '<button type="button" class="knapp sek" id="chattstopp">Stoppa</button>' : '<button type="submit" class="knapp prim">Skicka</button>') + '</form>';
    el.innerHTML = h;
    var b = document.getElementById('bubblor'); if (b) b.scrollTop = b.scrollHeight;
  }
  function skicka(text) {
    var c = chattFor(); text = String(text || '').trim();
    if (!c || !text || chatt.svarar || !sampleFn) return;
    var historik = chatt.meddelanden.slice();
    var tur = c.uppg ? L.uppgiftsFraga(I, c.info, historik, text) : L.avsnittsFraga(I, c.nr, historik, text);
    chatt.meddelanden.push({ role: 'user', content: text }); chatt.svarar = true; chatt.strom = '';
    var nyckel = chatt.nyckel; chatt.abort = new AbortController();
    ljud('mjuk'); ritaChatt();
    sampleFn(tur, { signal: chatt.abort.signal, cache: false, onText: function (x) { if (chatt.nyckel !== nyckel) return; chatt.strom = x.text; var sista = document.querySelector('#bubblor .bubbla:last-child'); if (sista) { sista.innerHTML = M.formatSvar(M.utanOppenMatte(x.text), { harSida: I.harSida }); var bb = document.getElementById('bubblor'); bb.scrollTop = bb.scrollHeight; } } })
      .then(function (r) { if (chatt.nyckel !== nyckel) return; chatt.meddelanden.push({ role: 'assistant', content: r.text }); })
      .catch(function (e) {
        if (chatt.nyckel !== nyckel) return;
        if (e && e.text) chatt.meddelanden.push({ role: 'assistant', content: e.text });
        else if (!(e && e.code === 'cancelled')) chatt.meddelanden.push({ role: 'assistant', content: e && e.code === 'rate_limited' ? 'För många frågor just nu. Vänta en stund och försök igen.' : 'Svaret kunde inte hämtas. Försök igen.' });
        else chatt.meddelanden.pop();
      })
      .then(function () {
        if (chatt.nyckel !== nyckel) return;
        chatt.svarar = false; chatt.strom = ''; chatt.abort = null; ritaChatt();
        if (db) db.doc('samtal/' + nyckel).set(L.samtalDok(chatt.meddelanden, new Date().toISOString())).catch(function () {});
      });
  }

  /* ---------- Sidvisaren ---------- */
  var visare = document.getElementById('visare'), visadSida = null, foreVisare = null;
  function oppnaSida(n) {
    n = Number(n); if (!I.harSida(n)) return;
    if (visare.hidden) foreVisare = document.activeElement;
    visadSida = n;
    var i = I.sidor.indexOf(n), fore = I.sidor[i - 1], efter = I.sidor[i + 1], r = I.rutorPaSida(n);
    visare.innerHTML = '<div class="vram"><div class="vhuv"><b>Kursboken, s. ' + n + '</b><div class="rad">' + (fore != null ? '<button type="button" class="knapp sek liten" data-sida="' + fore + '" aria-label="Föregående sida">← s. ' + fore + '</button>' : '') + (efter != null ? '<button type="button" class="knapp sek liten" data-sida="' + efter + '" aria-label="Nästa sida">s. ' + efter + ' →</button>' : '') +
      stjarna('sida:' + n) + '<button type="button" class="knapp sek liten" id="stangvisare">Stäng</button></div></div>' +
      (r.length ? '<div class="liten dampad" style="padding:6px 14px">' + r.map(function (x) { return esc(x.typ + ' ' + x.nr + (x.namn ? ' · ' + x.namn : '')); }).join(' · ') + '</div>' : '') +
      '<div class="vbild"><img src="' + esc(I.sidbilder[String(n)]) + '" alt="Kursboken sida ' + n + '"></div></div>';
    visare.hidden = false;
    var s = document.getElementById('stangvisare'); if (s) s.focus();
  }
  function stangSida() { visare.hidden = true; visadSida = null; if (foreVisare && foreVisare.focus) foreVisare.focus(); }
  visare.addEventListener('click', function (e) { if (e.target === visare) stangSida(); });

  /* ---------- Rundtur ---------- */
  var tur = document.getElementById('tur');
  function visaTur(visa) {
    tur.hidden = !visa;
    var k = document.getElementById('turknapp'); if (k) k.setAttribute('aria-expanded', String(visa));
    if (visa) tur.innerHTML = '<h3>Så används portalen</h3><dl>' +
      '<dt>Start</dt><dd>Fortsätt där du var och se vilka uppgifter som är gjorda och inte.</dd>' +
      '<dt>Tentakärnan</dt><dd>Kursens viktigaste metoder. Varje metod har steg, exempel och vägar till bok, video, övning och tenta.</dd>' +
      '<dt>Gamla tentor</dt><dd>Alla tentauppgifter, med lösning och chatt.</dd>' +
      '<dt>Kursen</dt><dd>Boken kapitel för kapitel. Kapitlet börjar med en bild av hur det hänger ihop och orden som behövs.</dd>' +
      '<dt>Sök</dt><dd>Tryck / var som helst.</dd></dl><button type="button" class="knapp sek liten" id="stangtur">Stäng</button>';
  }

  /* ---------- Rendering och vägar ---------- */
  function render(bytte) {
    vy = L.lasHash(location.hash);
    renderMeny();
    var h = vy.vy === 'karna' ? renderKarna() : vy.vy === 'tentor' ? renderTentor() : vy.vy === 'tenta' ? renderUppgift({ typ: 'tenta', tenta: vy.tenta, nr: vy.nr }) :
      vy.vy === 'kapitel' ? renderKapitel() : vy.vy === 'avsnitt' ? renderAvsnitt() : vy.vy === 'uppgift' ? renderUppgift({ typ: 'bok', nr: vy.nr }) : vy.vy === 'sok' ? renderSok() : renderStart();
    var inre = '<div class="inre" id="inre">' + h + '</div>';
    mainEl.innerHTML = inre;
    document.title = (vy.vy === 'start' ? '' : (mainEl.querySelector('h1') ? mainEl.querySelector('h1').textContent + ' · ' : '')) + KURS.namn;
    startaChatt();
    if (bytte) {
      window.scrollTo(0, 0);
      var el = document.getElementById('inre');
      if (el && el.animate && !lugn()) el.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(0.22, 0.8, 0.24, 1)' });
      if (vy.vy === 'sok') { var s = document.getElementById('sokfalt'); if (s) s.focus(); }
      if (vy.vy === 'kapitel' && vy.nr.indexOf('/') > 0) { var b = document.getElementById(vy.nr.split('/')[1]); if (b) b.scrollIntoView({ block: 'center' }); }
      var h1 = mainEl.querySelector('h1'); if (h1 && vy.vy !== 'sok') { h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); }
      // användningslogg och "fortsätt där du var"
      var ny = L.loggaVy(ST, location.hash || '#start', new Date().toISOString());
      if (/^(avsnitt|uppgift|tenta)$/.test(vy.vy) || (vy.vy === 'karna' && vy.id)) ny.aktuellt = location.hash;
      sattST(ny);
    }
  }
  window.addEventListener('hashchange', function () { var nv = L.lasHash(location.hash); if (nv.vy !== 'karna' || nv.id !== vy.id) ui.flik = 'steg'; if (chatt.abort) chatt.abort.abort(); stangSida(); visaTur(false); render(true); });

  /* ---------- Händelser ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target.closest('button,a'); if (!t) return;
    if (t.hasAttribute('data-sida')) { e.preventDefault(); ljud('klick'); oppnaSida(t.getAttribute('data-sida')); return; }
    if (t.id === 'stangvisare') { stangSida(); return; }
    if (t.id === 'turknapp') { visaTur(tur.hidden); return; }
    if (t.id === 'stangtur') { visaTur(false); return; }
    if (t.hasAttribute('data-stj')) { ljud('klick'); sattST(L.vaxlaStjarna(ST, t.getAttribute('data-stj'), idag())); if (!visare.hidden) oppnaSida(visadSida); else render(false); return; }
    if (t.hasAttribute('data-filter')) { ljud('klick'); ui.filter = t.getAttribute('data-filter'); ui.oppna = {}; render(false); return; }
    if (t.hasAttribute('data-oppna')) { ljud('mjuk'); var r = t.getAttribute('data-oppna'); ui.oppna[r] = t.getAttribute('aria-expanded') !== 'true'; render(false); return; }
    if (t.hasAttribute('data-flik')) { ljud('klick'); ui.flik = t.getAttribute('data-flik'); document.getElementById('opdetalj').innerHTML = opDetalj(I.operationer[vy.id && I.operationer[vy.id] ? vy.id : I.opOrdning[0]]); return; }
    if (t.hasAttribute('data-exsteg') || t.hasAttribute('data-exalla')) {
      var oid = t.getAttribute('data-exsteg') || t.getAttribute('data-exalla'), o = I.operationer[oid];
      ui.exVisade[oid] = t.hasAttribute('data-exalla') ? o.exempel.steg.length : (ui.exVisade[oid] || 1) + 1;
      ljud(ui.exVisade[oid] >= o.exempel.steg.length ? 'klar' : 'mjuk');
      document.getElementById('opdetalj').innerHTML = opDetalj(o);
      var steg = document.querySelectorAll('#opdetalj .exsteg'), sista = steg[steg.length - 1];
      if (sista && sista.animate && !lugn()) sista.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
      return;
    }
    if (t.hasAttribute('data-status')) { ljud(t.getAttribute('data-status') === 'kan' ? 'klar' : 'klick'); sattST(L.sattStatus(ST, vy.nr, t.getAttribute('data-status'), idag()), true); render(false); return; }
    if (t.hasAttribute('data-lost')) {
      var nyckel = vy.vy === 'tenta' ? L.tentaNyckel(vy.tenta, vy.nr) : vy.nr, v = t.getAttribute('data-lost');
      ljud(v === 'sjalv' ? 'klar' : v === 'hjalp' ? 'hjalp' : 'klick');
      sattST(v === 'ej' ? L.taBortLost(ST, nyckel) : L.sattLost(ST, nyckel, v === 'hjalp', idag()), true); render(false); return;
    }
    if (t.hasAttribute('data-chattsnabb')) { skicka(t.getAttribute('data-chattsnabb') === 'ledtrad' ? L.LEDTRAD : L.LOSNING); return; }
    if (t.hasAttribute('data-chattfraga')) { skicka(t.getAttribute('data-chattfraga')); return; }
    if (t.id === 'chattstopp') { if (chatt.abort) chatt.abort.abort(); return; }
  });
  document.addEventListener('submit', function (e) { if (e.target.id === 'chattform') { e.preventDefault(); var f2 = document.getElementById('chattfalt'); skicka(f2.value); } });
  document.addEventListener('keydown', function (e) {
    if (e.target.id === 'chattfalt' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); skicka(e.target.value); return; }
    if (e.key === 'Escape') { if (!visare.hidden) { stangSida(); return; } if (!tur.hidden) { visaTur(false); return; } }
    if (!visare.hidden && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { var i = I.sidor.indexOf(visadSida), n = I.sidor[i + (e.key === 'ArrowRight' ? 1 : -1)]; if (n != null) oppnaSida(n); return; }
    var skrivfalt = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
    if (e.key === '/' && !skrivfalt && !e.metaKey && !e.ctrlKey) { e.preventDefault(); location.hash = '#sok'; }
  });
  document.addEventListener('input', function (e) { if (e.target.id === 'sokfalt') { ui.sokQ = e.target.value; document.getElementById('sokres').innerHTML = sokRes(); } });

  /* ---------- Start: rita direkt, koppla databasen och Claude när de svarar ---------- */
  render(false);
  (async function () {
    try {
      if (!window.claude || !window.claude.use) { dbLage = 'saknas'; ritaChatt(); return; }
      var res = await Promise.all([window.claude.use('db'), window.claude.use('sample')]);
      db = res[0]; sampleFn = res[1];
      if (!db) { dbLage = 'saknas'; ritaChatt(); return; }
      ref = db.doc('portal/status');
      var forsta = true;
      ref.onSnapshot(function (s) {
        if (s.metadata && s.metadata.hasPendingWrites) return;
        ST = (s.exists && s.data()) || {};
        dbLage = 'ok';
        if (forsta) { forsta = false; sattST(L.loggaVy(ST, location.hash || '#start', new Date().toISOString())); }
        if (!document.activeElement || !/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) render(false); else renderMeny();
      }, function () { dbLage = 'fel'; visaFel('Statusen kunde inte läsas. Ladda om sidan.'); });
    } catch (e) { dbLage = 'fel'; ritaChatt(); }
  })();
})();
