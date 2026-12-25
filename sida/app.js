// Kursportalen (mallen), variant D: Start · Tentakärnan · Gamla tentor · Kursen.
// Status, samtal och användningslogg sparas i artefaktens databas (db). Chatten använder sample.
(function () {
  'use strict';
  var L = window.Logik, M = window.Matte;
  // Inuti Mina kurser (BESLUT 2026-12-23) ger det yttre fönstret kursens data, databasdel och vägen tillbaka i __kurs.
  // En fristående portal har ingen sådan (föräldern är då Claude och går inte att läsa) och läser datan ur sidan.
  var SKAL = null; try { SKAL = (window.parent !== window && window.parent.__kurs) || null; } catch (e) { /* fristående */ }
  var CLAUDE = SKAL ? SKAL.claude : window.claude;
  var D0 = JSON.parse(SKAL ? SKAL.data : document.getElementById('kursdata').textContent), D = D0;
  if (!D0) { document.getElementById('main').innerHTML = '<div class="inre"><p>Kursen öppnas från Mina kurser.</p></div>'; return; }
  if (SKAL) SKAL.fonsterKlass(document.documentElement);
  var VB = {}, senasteDocs = []; // portal/videor (beslut om videoförslag, sökningar) och sista listan ur innehall
  var BYGG = null; // innehall/status medan bygget pågår (null = inget bygge)
  var KO = null, forraBYGG, forraKO, bnotis = null; // portal/byggko: kön (BESLUT 2026-11-30); notisen när ett bygge är klart eller fel
  var VS = null; // portal/videosok: läget som videosökets körning skriver ({kap, start, steg})
  var I = L.index(D), SIX = L.sokIndex(I);
  var KURS = I.kurs, INST = KURS.installningar || {};
  var ST = {}, db = null, ref = null, sampleFn = null, dbLage = 'laddar', mcp = null, byggConf = null, innehallLast = false;
  var mainEl = document.getElementById('main'), menyEl = document.getElementById('meny');
  var vy = L.lasHash(location.hash), forraVy = null;
  var VAL = {}; // portal/val: Adams val i portalen (tentadatum), kort 6.7/05
  var ui = { filter: 'alla', oppna: {}, flik: 'steg', exVisade: {}, exLage: {}, sokQ: '', oppetKap: null, facitBild: false };

  /* ---------- Val som sparas i webbläsaren (bara bekvämlighet) ---------- */
  function lsLas(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSkriv(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* privat läge */ } }
  var menyInfalld = lsLas('kursportal-meny-infalld') === '1', chattDold = lsLas('kursportal-chatt-dold') === '1';
  var IKON = {
    sok: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg>',
    start: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z"/></svg>',
    vikt: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h11M4 18h6"/></svg>',
    amne: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 5h6M8 10h12M8 14h12M4 19h6"/></svg>',
    karna: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="0.8"/></svg>',
    tentor: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3h7l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v4h4M9 12h6M9 16h6"/></svg>',
    infall: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M16 10l-2 2 2 2"/></svg>',
    utfall: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M14 10l2 2-2 2"/></svg>',
    chattin: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16M10 10l-2 2 2 2"/></svg>',
    chattut: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16M8 10l2 2-2 2"/><path d="M15 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4z" fill="currentColor" fill-opacity=".18" stroke="none"/></svg>',
    vanster: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>',
    hoger: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
    pil: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>'
  };

  /* ---------- Hjälpare ---------- */
  function esc(s) { return M.escHtml(s); }
  // Den platta figuren (SVG skriven av modellen) sätts in som HTML. Bygget kontrollerar den (_svg_fel i grund.py), men
  // innehåll ur databasen har inte passerat bygget: bara vitlistade element och attribut följer med hit (säkerhet 2026-12-22).
  function renFigur(s) {
    if (typeof s !== 'string' || !s.trim() || typeof DOMParser === 'undefined') return '';
    var rot = new DOMParser().parseFromString(s.trim(), 'image/svg+xml').documentElement;
    if (!rot || rot.localName !== 'svg' || rot.getElementsByTagName('parsererror').length) return '';
    (function rensa(el) {
      Array.prototype.slice.call(el.attributes).forEach(function (a) { if (a.name !== 'xmlns' && !L.svgAttribut(a.name, a.value)) el.removeAttribute(a.name); });
      Array.prototype.slice.call(el.childNodes).forEach(function (b) {
        if (b.nodeType === 3) return;
        if (b.nodeType !== 1 || !L.svgElement(b.localName, b.namespaceURI, b.prefix)) { el.removeChild(b); return; }
        rensa(b);
      });
    })(rot);
    return L.svgElement(rot.localName, rot.namespaceURI, rot.prefix) ? new XMLSerializer().serializeToString(rot) : '';
  }
  // Position på boksidan (andel av höjden) som attribut, så att sidvisaren kan gå direkt dit.
  function posAttr(p) { return p && typeof p.y === 'number' ? ' data-pos="' + p.y + ',' + (Number(p.h) || 0.08) + '"' : ''; }
  function lasPos(t) { var v = (t && t.getAttribute('data-pos') || '').split(',').map(Number); return v.length === 2 && !isNaN(v[0]) ? { y: v[0], h: v[1] } : null; }
  function f(t) { return M.inline(t, { harSida: I.harSida }); }
  function idag() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function sidor(s) { return !s ? '' : s[0] === s[1] ? 's. ' + esc(s[0]) : 's. ' + esc(s[0]) + '–' + esc(s[1]); }
  function visaFel(t, kvar) { var e = document.createElement('div'); e.className = 'fel'; e.setAttribute('role', 'alert'); e.textContent = t; document.body.appendChild(e); if (!kvar) setTimeout(function () { e.remove(); }, 6000); return e; }
  // kraschkortet och "Fel eller förslag?" (sida/rapport.js, BESLUT 2026-12-25); numret säger var, aldrig vad som står där
  window.Rapport.starta({ oppna: SKAL ? function (url) { SKAL.oppna(url); } : null, sida: function () {
    if (vy.okand) return 'Okänd länk';
    return { start: 'Start', karna: vy.regler ? 'Räkneregler' : 'Tentakärnan', tentor: 'Gamla tentor', sok: 'Sök', tenta: 'Tentauppgift ', kapitel: 'Kapitel ', avsnitt: 'Avsnitt ', uppgift: 'Uppgift ' }[vy.vy] + (vy.vy === 'karna' && vy.id ? ', metod ' + vy.id : '') + (vy.nr || '');
  } });
  function lugn() { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
  // Glidande utfällning (BESLUT 2026-12-10, designidé 2): mät höjden på delen som fälls, gör ändringen, mät igen och
  // låt höjden glida (L.fallTid: 280 ms, 420 ms över 160 px); det som kommer fram tonar in (220 ms). Ingenting vid
  // lugn(). delar: väljare eller funktioner som ger delen före och efter ändringen (render och ritaMetod byter ut
  // HTML:en, så delen letas upp två gånger). nytt: väljare inuti delen för det som tonar in.
  var glider = 0; // pågående glidningar (rullningsankaret är av så länge någon pågår)
  var TONA = [{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }];
  function hittaDel(x) { return typeof x === 'function' ? x() : document.querySelector(x); }
  function avbrytGlid(el) {
    var a = el.__glid, k = el.__glidKlar; if (!a) return;
    el.__glid = el.__glidKlar = null; a.cancel(); el.style.overflow = ''; if (k) k();
  }
  function glid(el, h0, h1, klar) {
    var tid = L.fallTid(h0, h1);
    avbrytGlid(el);
    if (!tid || !el.animate) { if (klar) klar(); return null; }
    el.style.overflow = 'hidden';
    // Rullningsankaret av medan höjden glider: annars flyttar webbläsaren sidan för att hålla innehållet nedanför still.
    glider++; document.documentElement.style.overflowAnchor = 'none';
    var a = el.animate([{ height: h0 + 'px' }, { height: h1 + 'px' }], { duration: tid, easing: 'cubic-bezier(.2,.8,.2,1)' }), slut = false;
    var klart = function () { if (slut) return; slut = true; if (!--glider) document.documentElement.style.overflowAnchor = ''; };
    el.__glid = a; el.__glidKlar = klar || null; setTimeout(klart, tid + 100); // också om delen ritas bort under tiden
    a.onfinish = function () { klart(); if (el.__glid !== a) return; var k = el.__glidKlar; el.__glid = el.__glidKlar = null; el.style.overflow = ''; if (k) k(); };
    a.oncancel = klart;
    return a;
  }
  function tonaIn(n) { if (n && n.animate) n.animate(TONA, { duration: 220, easing: 'ease-out' }); }
  function fall(delar, andra, nytt) {
    delar = [].concat(delar);
    if (lugn()) { andra(); return; }
    var fore = delar.map(function (d) { var el = hittaDel(d); return el ? el.getBoundingClientRect().height : null; });
    andra();
    delar.forEach(function (d, i) {
      var el = hittaDel(d); if (!el || fore[i] == null) return;
      var h1 = el.getBoundingClientRect().height;
      if (glid(el, fore[i], h1) && h1 > fore[i] && nytt) tonaIn(el.querySelector(nytt));
    });
  }
  // <details>: klicket på summary fångas och open sätts här. Vid ihopfällning står innehållet kvar tills höjden har
  // glidit klart (toggle-händelsen kommer som förut, när open ändras).
  function fallDetails(d) {
    if (lugn() || !d.animate) { d.open = !d.open; return; }
    avbrytGlid(d);
    var h0 = d.getBoundingClientRect().height;
    if (!d.open) {
      d.open = true;
      if (glid(d, h0, d.getBoundingClientRect().height)) tonaIn(d.querySelector(':scope > :not(summary)'));
      return;
    }
    var s = d.querySelector(':scope > summary'), cs = getComputedStyle(d);
    if (!s) { d.open = false; return; }
    var h1 = s.getBoundingClientRect().bottom - d.getBoundingClientRect().top + parseFloat(cs.paddingBottom) + parseFloat(cs.borderBottomWidth);
    glid(d, h0, h1, function () { d.open = false; });
  }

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
  // Misslyckas sparningen står felet kvar (sparFel) och kvittensen säger Inte sparad, tills en sparning lyckats
  // (premiumgranskningen 13 dec, fynd 1). Bara den senaste sparningens svar räknas.
  // Dokumentet skrivs alltid i sin helhet, så inget skrivs förrän databasen har bekräftat vad som redan finns (statusLast):
  // en tom eller gammal kopia skulle annars ersätta framstegen. Ändringar före det ligger i vantande och görs om på det
  // inlästa. Därför tar andraST en funktion från status till status, inte en färdig status.
  var sparTimer = null, sparNr = 0, sparFel = null, sparIgenFokus = false;
  var statusLast = false, vantande = [], statusRad = null, statusTimer = null, statusAvbrott = false;
  function andraST(andring, direkt) {
    ST = andring(ST);
    if (!statusLast) { if (dbLage !== 'saknas') vantande.push(andring); return; }
    clearTimeout(sparTimer);
    sparTimer = setTimeout(sparaST, direkt ? 0 : 1500);
  }
  function sparaST() {
    clearTimeout(sparTimer); sparTimer = null;
    var nr = ++sparNr;
    ref.set(ST).then(function () {
      if (nr !== sparNr || !sparFel) return;
      sparFel.remove(); sparFel = null; kvittensLage();
    }, function () {
      if (nr !== sparNr) return;
      if (!sparFel) sparFel = visaFel('Det gick inte att spara. Försök igen om en stund.', true);
      kvittensLage();
    });
  }
  // Stängs eller göms sidan innan väntetiden gått ut sparas det direkt.
  function sparaVantande() { if (sparTimer) sparaST(); }
  window.addEventListener('pagehide', sparaVantande);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') sparaVantande(); });
  // Raden om att framstegen inte är inlästa. Den står kvar tills de är det.
  function visaStatusRad(text, igen) {
    if (statusRad) statusRad.remove();
    statusRad = visaFel(text, true);
    if (igen) { var k = document.createElement('button'); k.type = 'button'; k.className = 'lank'; k.setAttribute('data-statusigen', ''); k.textContent = 'Försök igen'; statusRad.appendChild(k); }
    kvittensLage();
  }
  function lasStatus() {
    statusAvbrott = false;
    if (statusRad) { statusRad.remove(); statusRad = null; }
    clearTimeout(statusTimer);
    // Utan nät svarar databasen inte alls, inte ens med ett fel, men lyssnaren fortsätter försöka (db.d.ts).
    statusTimer = setTimeout(function () { if (!statusLast) visaStatusRad('Framstegen är inte inlästa än. Det du gör nu sparas när de har lästs in.'); }, 10000);
    ref.onSnapshot(function (s) {
      var m = s.metadata || {};
      if (m.hasPendingWrites || (m.fromCache && statusLast)) return;
      var forsta = !statusLast && !m.fromCache;
      ST = L.migreraST((s.exists && s.data()) || {}); // gamla metod-id K<n> (pluggvy 13), sparas med loggen nedan
      vantande.forEach(function (andring) { ST = andring(ST); });
      if (forsta) {
        statusLast = true; clearTimeout(statusTimer);
        if (statusRad) { statusRad.remove(); statusRad = null; }
        dbLage = 'ok';
        var direkt = vantande.length > 0, vag = location.hash || '#start', tid = new Date().toISOString(); vantande = [];
        andraST(function (st) { return L.loggaVy(st, vag, tid); }, direkt);
      }
      if (/^(uppgift|tenta)$/.test(vy.vy) && uppdateraUppgiftsstatus()) renderMeny();
      else if (!document.activeElement || !/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) render(false); else renderMeny();
      if (forsta) { kvittensLage(); if (L.fragorKvar(ST, idag()) <= 10 && document.activeElement !== document.getElementById('chattfalt')) ritaChatt(); }
    }, function () {
      clearTimeout(statusTimer); dbLage = 'fel'; statusAvbrott = true;
      visaStatusRad(statusLast ? 'Kontakten med databasen bröts.' : 'Framstegen kunde inte läsas in. Inget sparas förrän de har lästs in.', true); nyOkand();
    });
  }

  /* ---------- Meny ---------- */
  function aktivtKapitel() {
    if (vy.vy === 'kapitel') return vy.nr.split('/')[0];
    if (vy.vy === 'avsnitt' && I.avsnitt[vy.nr]) return I.avsnitt[vy.nr].kapitel.nr;
    if (vy.vy === 'uppgift' && I.uppgifter[vy.nr]) return (I.uppgifter[vy.nr].kapitel || {}).nr;
    return null;
  }
  var smalMQ = window.matchMedia ? window.matchMedia('(max-width: 720px)') : null;
  function infalld() { return menyInfalld && !(smalMQ && smalMQ.matches); }
  if (smalMQ && smalMQ.addEventListener) smalMQ.addEventListener('change', function () { renderMeny(); });
  function sattMenyKlass() { var a = document.querySelector('.app'); if (a) a.classList.toggle('menyinfalld', infalld()); }
  function menyknapp() { return '<button type="button" class="menyknapp" id="menyknapp" data-tur="menyknapp" aria-expanded="' + !menyInfalld + '" aria-label="' + (menyInfalld ? 'Fäll ut menyn' : 'Fäll in menyn') + '" title="' + (menyInfalld ? 'Fäll ut menyn' : 'Fäll in menyn för mer plats') + '">' + (menyInfalld ? IKON.hoger : IKON.vanster) + '</button>'; }
  // När innehållet i rot skrivs om försvinner elementet som har fokus. Anropas före; funktionen som returneras ger fokus
  // till motsvarande element efteråt (samma tagg, id, länk, data-attribut och text). Texten är med för att
  // knappen "Bygg" inte ska ge fokus till "Bekräfta: bygg", där ett andra Enter startar bygget. Skrivfält lämnas:
  // texten och markören följer inte med.
  function minnsFokus(rot) {
    var a = document.activeElement;
    if (!a || a === rot || !rot.contains(a) || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return function () {};
    var nyckel = function (e) { return Array.prototype.filter.call(e.attributes, function (x) { return /^(id|href|data-)/.test(x.name); }).map(function (x) { return x.name + '=' + x.value; }).join('|') + '|' + e.textContent; };
    var lika = function () { return Array.prototype.filter.call(rot.querySelectorAll(a.tagName), function (e) { return nyckel(e) === n; }); };
    var n = nyckel(a), plats = lika().indexOf(a), ti = a.getAttribute('tabindex');
    return function () {
      var e = lika()[plats]; if (!e) return;
      if (ti !== null) e.setAttribute('tabindex', ti); // rubriken får sitt tabindex vid vybytet
      e.focus({ preventScroll: true });
    };
  }
  // Kapitlen rullar för sig när de är många, så att Sök, Start och tentorna alltid syns. I mobilbredd ligger de bakom knappen Kapitel.
  var kapVisas = false;
  function kaplista() { return menyEl.querySelector('[data-kaplista]'); }
  function rullaTill(y) { var l = kaplista(); if (l) l.scrollTop = y; }
  function renderMeny() {
    sattMenyKlass();
    var aterFokus = minnsFokus(menyEl), rullat = (kaplista() || {}).scrollTop || 0;
    var ak = aktivtKapitel(), oppet = L.oppetKapitel(ui.oppetKap, ak);
    var nl = function (href, ikon, text, aktiv) { return '<a class="nl' + (aktiv ? ' aktiv' : '') + '" href="' + href + '"' + (aktiv ? ' aria-current="page"' : '') + ' title="' + esc(text) + '">' + ikon + '<span class="nltext">' + esc(text) + '</span></a>'; };
    var fl = L.flikar(I);
    var lankar = nl('#start', IKON.start, 'Start', vy.vy === 'start') + (fl.karna ? nl('#karna', IKON.karna, 'Tentakärnan', vy.vy === 'karna') : fl.karnaByggs ? (function () { var pagar = !!(BYGG && !BYGG.klar); return '<span class="nl spard" aria-disabled="true" title="' + (pagar ? 'Tentakärnan byggs' : 'Tentakärnan byggs i ett senare steg') + '">' + IKON.karna + '<span class="nltext">Tentakärnan<small> · ' + (pagar ? 'byggs' : 'kommer senare') + '</small></span></span>'; })() : '') + (fl.tentor ? nl('#tentor', IKON.tentor, 'Gamla tentor', vy.vy === 'tentor' || vy.vy === 'tenta') : '');
    if (infalld()) {
      menyEl.innerHTML = '<a class="soknapp" data-tur="sok" href="#sok" title="Sök (/)" aria-label="Sök">' + IKON.sok + '</a><div class="mlankar">' + lankar +
        '</div><div class="kapnr" data-kaplista>' + I.kapitel.map(function (k) { return '<a href="#kap-' + esc(k.nr) + '" class="' + (ak === k.nr ? 'aktiv' : '') + '" title="Kapitel ' + esc(k.nr) + ' · ' + esc(k.titel) + '">' + esc(k.nr) + '</a>'; }).join('') + '</div>' + '<button type="button" class="tyck" data-rapport title="Fel eller förslag?" aria-label="Fel eller förslag?">' + window.Rapport.IKON + '</button>';
      rullaTill(rullat); ritaMenyknapp(); aterFokus(); return;
    }
    var h = (SKAL || L.sakerLank(KURS.minakurser) ? '<a class="tillkurser" href="' + esc(SKAL ? '#' : KURS.minakurser) + '" target="_top">' + IKON.vanster + 'Mina kurser</a>' : '') +
      '<div class="mtopp"><a class="marke" href="#start"><svg width="26" height="26" viewBox="0 0 28 28" aria-hidden="true"><rect x="2" y="2" width="24" height="24" rx="7" fill="#2F5BD3"></rect><path d="M9 9h10M9 14h10M9 19h6" stroke="#fff" stroke-width="2.2" stroke-linecap="round"></path></svg><b>' + esc(KURS.namn) + '</b></a></div>' +
      '<a class="soknapp" data-tur="sok" href="#sok">' + IKON.sok + '<span>Sök</span><kbd>/</kbd></a><div class="mlankar">' + lankar + '</div><div class="nrub">Kursen</div>' +
      (I.kapitel.length ? '<button type="button" class="kapknapp" data-kapvisa aria-expanded="' + kapVisas + '">' + (I.kapitel.length === 1 ? 'Kapitlet' : 'Kapitel') + '<span class="kapantal">' + I.kapitel.length + '</span>' + IKON.pil + '</button>' : '') +
      '<div class="kaplista' + (kapVisas ? ' visas' : '') + '" data-kaplista>';
    I.kapitel.forEach(function (k) {
      var r = L.kapitelRakning(I, ST, k.nr), ar = oppet === k.nr;
      h += '<div class="kapgrupp" data-kapgrupp="' + esc(k.nr) + '"><div class="kaprad"><a class="nl' + (vy.vy === 'kapitel' && ak === k.nr ? ' aktiv' : '') + '" href="#kap-' + esc(k.nr) + '"><span class="nkap">' + esc(k.nr) + ' · ' + esc(k.titel) + '</span>' + (r.totalt ? '<span class="nantal" title="Avsnitt du kan">' + r.kan + '/' + r.totalt + ' avsnitt</span>' : '') + '</a>' +
        ((k.avsnitt || []).length ? '<button type="button" class="kappil" data-kapvaxla="' + esc(k.nr) + '" aria-expanded="' + ar + '" aria-label="' + (ar ? 'Fäll ihop' : 'Visa avsnitten i') + ' kapitel ' + esc(k.nr) + '">' + IKON.pil + '</button>' : '') + '</div>';
      if (ar) {
        h += '<div class="navs">' + (k.avsnitt || []).map(function (a) {
          var akt = (vy.vy === 'avsnitt' && vy.nr === a.nr) || (vy.vy === 'uppgift' && I.uppgifter[vy.nr] && I.uppgifter[vy.nr].avsnitt === a.nr);
          return '<a href="#a-' + esc(a.nr) + '" class="' + (akt ? 'aktiv ' : '') + (a.extra ? 'extra' : '') + '"><span class="prick ' + L.statusFor(ST, a.nr) + '" aria-hidden="true"></span>' + esc(a.nr) + ' ' + esc(a.titel) + (a.extra ? ' (extra)' : '') + '</a>';
        }).join('') + '</div>';
      }
      h += '</div>';
    });
    menyEl.innerHTML = h + '</div><button type="button" class="tyck" data-rapport>' + window.Rapport.IKON + 'Fel eller förslag?</button>';
    rullaTill(rullat); ritaMenyknapp(); aterFokus();
  }
  // Menyn är centrerad i höjdled (BESLUT 2026-12-25). När ett kapitel fälls ut eller ihop står den kvar, så att pilen inte
  // flyttar sig under muspekaren; den glider bara upp om den annars inte ryms. Nästa sidbyte centrerar den igen.
  var menyKvar = null;
  function placeraMeny() {
    if (smalMQ && smalMQ.matches) { menyEl.style.top = ''; return; }
    var minst = parseFloat(getComputedStyle(menyEl).getPropertyValue('--menytopp')) || 14, h = menyEl.offsetHeight, vh = window.innerHeight;
    var topp = menyKvar === null ? (vh - h) / 2 : menyKvar;
    menyEl.style.top = Math.round(Math.max(minst, Math.min(topp, vh - 14 - h))) + 'px';
    foljMeny();
  }
  // Den aktiva raden ska synas i listan efter ett sidbyte.
  function visaAktiv() {
    var l = kaplista(), a = l && (l.querySelector('.navs .aktiv') || l.querySelector('.aktiv')); if (!a || l.scrollHeight <= l.clientHeight) return;
    var m = l.getBoundingClientRect(), r = a.getBoundingClientRect();
    if (r.top < m.top) l.scrollTop -= m.top - r.top + 40; else if (r.bottom > m.bottom) l.scrollTop += r.bottom - m.bottom + 40;
  }
  if (window.ResizeObserver) new ResizeObserver(placeraMeny).observe(menyEl);
  window.addEventListener('hashchange', function () { menyKvar = null; if (kapVisas) { kapVisas = false; renderMeny(); } placeraMeny(); setTimeout(visaAktiv, 0); });
  setTimeout(visaAktiv, 0);
  requestAnimationFrame(function () { requestAnimationFrame(function () { menyEl.classList.add('paplats'); }); });
  // Knappen ligger mitt på menyns kant och följer med när man rullar.
  function ritaMenyknapp() {
    var b = document.getElementById('menyknapp');
    if (!b) { var d = document.createElement('div'); d.innerHTML = menyknapp(); b = d.firstChild; document.body.appendChild(b); }
    else { var d2 = document.createElement('div'); d2.innerHTML = menyknapp(); b.replaceWith(d2.firstChild); b = d2.firstChild; }
    placeraMeny(); foljMeny();
  }
  function placeraMenyknapp() {
    var b = document.getElementById('menyknapp'); if (!b) return;
    var r = menyEl.getBoundingClientRect();
    b.style.left = Math.round(r.right - 1) + 'px'; b.style.top = Math.round(r.top + r.height / 2) + 'px';
  }
  // Under menyns animation följer handtaget kanten bildruta för bildruta, så att de rör sig i takt
  // (Adam 2026-11-06: handtaget hamnade en stund mitt i den utfällda menyn).
  var foljTill = 0;
  function foljMeny() {
    var start = !foljTill; foljTill = Date.now() + 400;
    placeraMenyknapp();  // direkt, även när en animation redan pågår: knappen kan vara nyritad
    if (!start) return;
    (function steg() { placeraMenyknapp(); if (Date.now() < foljTill) requestAnimationFrame(steg); else foljTill = 0; })();
  }
  window.addEventListener('resize', placeraMeny);
  menyEl.addEventListener('transitionend', placeraMenyknapp);

  /* ---------- Gemensamma bitar ---------- */
  function stjarna(nyckel) { var p = L.harStjarna(ST, nyckel); return '<button type="button" class="stj" data-stj="' + esc(nyckel) + '" aria-pressed="' + p + '" aria-label="' + (p ? 'Ta bort stjärna' : 'Stjärnmärk') + '" title="Stjärnmärk">' + (p ? '★' : '☆') + '</button>'; }
  function ikon(s) { return s === 'sjalv' ? '<span class="ikon-sjalv" title="Löst själv">✓</span>' : s === 'hjalp' ? '<span class="ikon-hjalp" title="Löst med hjälp">◐</span>' : '<span class="ikon-ej" title="Inte gjord">○</span>'; }
  function rutStatus(nyckel) { var l = L.lost(ST, nyckel); return !l ? 'ej' : l.hjalp ? 'hjalp' : 'sjalv'; }
  function ruta(nr, nyckel, hash, extra) { var s = rutStatus(nyckel); return '<a class="ruta ' + s + (extra ? ' ' + extra : '') + '" href="' + esc(hash) + '"><span>' + esc(nr) + '</span>' + ikon(s) + '</a>'; }
  // En ruta ur boken som chip som öppnar boksidan (avsnittssidans Läs och Pluggvyns Läs).
  function rutaChip(r) { return I.harSida(r.sida) ? '<button type="button" class="chip" data-sida="' + esc(r.sida) + '"' + posAttr(r.pos) + '>' + esc(r.typ + ' ' + r.nr) + (r.namn ? ' · ' + esc(r.namn) : '') + '</button>' : '<span class="chip">' + esc(r.typ + ' ' + r.nr) + '</span>'; }
  function kallaKnapp(k) {
    if (!k) return '';
    if (k.ruta) { var r = I.ruta(k.ruta); return r && I.harSida(r.sida) ? '<button type="button" class="kalla" data-sida="' + esc(r.sida) + '"' + posAttr(r.pos) + '>' + esc(k.ruta) + ', s. ' + esc(r.sida) + '</button>' : '<span class="liten dampad">' + esc(k.ruta) + (r ? ', s. ' + esc(r.sida) : '') + '</span>'; }
    if (k.sida) return I.harSida(k.sida) ? '<button type="button" class="kalla" data-sida="' + esc(k.sida) + '">s. ' + esc(k.sida) + '</button>' : '<span class="liten dampad">s. ' + esc(k.sida) + '</span>';
    if (k.egen) return '<span class="liten svag">Eget exempel, kontrollräknat</span>';
    if (k.tenta) return '<a class="liten" href="#t-' + esc(k.tenta) + '-' + esc(k.nr) + '">Tenta ' + esc(k.tenta) + ' · ' + esc(k.nr) + '</a>';
    if (k.video) return '<a class="liten" href="' + esc(L.ytLank(k.video, k.tid)) + '" target="_blank" rel="noopener">Video' + (k.tid ? ', ' + esc(k.tid) : '') + '</a>';
    return '';
  }
  // Videorad (6.3, Adam 2026-11-24): YouTubes miniatyr (eller en grå ruta) till vänster, mörk titel, knappar till höger.
  var BILD = /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/;
  function vbild(v) { return '<span class="vmini" aria-hidden="true">' + (v.bild && BILD.test(v.bild) ? '<img src="' + v.bild + '" alt="" loading="lazy">' : '<i>▶</i>') + '<span class="vspela"><i></i></span></span>'; }
  function vhuvud(v, tid, rad2, extra) {
    return '<a class="vhuvud" href="' + esc(L.ytLank(v.id, tid)) + '" target="_blank" rel="noopener">' + vbild(v) + '<span class="vtext"><span class="vtitel">' + esc(v.titel) + '</span>' +
      (rad2 ? '<span class="liten svag">' + rad2 + '</span>' : '') + (extra || '') + '</span></a>';
  }
  // Raden under titeln för ett förslag: "Kanal · m:ss", utan märkning av kontrollen (BESLUT 2026-11-28).
  function forslagRad(v) { return [L.kanalText(v.kanal), v.langd || ''].filter(Boolean).join(' · '); }
  function videoKort(v, tid) {
    var rad2 = tid ? 'Börjar ' + esc(tid) : (v.okontrollerad || v.kontrollerad || v.kanal_osaker) ? esc(forslagRad(v)) : esc(v.langd || '');
    return '<div class="video">' + vhuvud(v, tid, rad2) +
      ((v.nedslag || []).length ? '<div class="nedslag">' + v.nedslag.map(function (n) { return '<a href="' + esc(L.ytLank(v.id, n.tid)) + '" target="_blank" rel="noopener">' + esc(n.tid) + ' ' + esc(n.etikett) + '</a>'; }).join(' · ') + '</div>' : '') + '</div>';
  }

  /* ---------- Start ---------- */
  // Varningarna (kort 6.7/05, BESLUT 2026-12-02): en hopfälld rad under Fortsätt, utfälld bara i minnet.
  function varningar() { return L.varningsLage(KURS.varningar, VAL, { db: !!db, kurs: byggConf && byggConf.kurs, minakurser: L.sakerLank(KURS.minakurser) }); }
  var CHEV = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  function vatgard(a) {
    var k = '';
    if (a.typ === 'datum') k = '<button type="button" class="knapp sek liten" data-vdatum="' + esc(a.schemat) + '">Använd ' + esc(L.datumText(a.schemat)) + '</button><button type="button" class="knapp sek liten" data-vdatum="' + esc(a.minakurser) + '">Behåll ' + esc(L.datumText(a.minakurser)) + '</button>';
    else if (a.typ === 'minakurser') k = '<a class="knapp sek liten" href="' + esc(a.lank) + '" target="_top">' + (a.steg === 'info' ? 'Lägg till kursinformation' : 'Ändra i Mina kurser') + ' ↗</a><span class="liten svag">Uppdateras vid nästa bygge.</span>';
    else k = '<span class="liten dampad">Rättas i Mina kurser → ' + esc(a.stegNamn) + '</span>';
    return '<div class="vpost"><p>' + esc(a.text) + '</p><div class="vknappar">' + k + '</div></div>';
  }
  function vradHtml(vl) {
    var o = !!ui.vradOppen;
    return '<section class="vrad' + (o ? ' oppen' : '') + '" data-tur="varningar"><button type="button" class="vradhuv" data-vrad aria-expanded="' + o + '" aria-controls="vpanel"><span class="vradtext">' + esc(vl.rad) + '</span><span class="vchev">' + CHEV + '</span></button>' +
      '<div class="vpanel" id="vpanel"><div class="vinre">' + vl.atgarder.map(vatgard).join('') + '</div></div></section>';
  }
  function renderStart() {
    var fo = L.fortsatt(I, ST);
    // Nedräkningen (PLAN 2.5 del 1, kort 6.7/02): i rubrikraden, så att den syns utan att tränga undan Fortsätt.
    var nd = INST.plan ? L.nedrakning(L.valtTentadatum(KURS, VAL), L.idagLokal()) : null;
    var h = (vy.okand ? '<p class="okandlank" role="status">Sidan finns inte längre. Här är Start.</p>' : '') + '<header class="rubrikrad"><h1>Start</h1>' + (nd ? '<span class="nedrakning' + (nd.dagar === 0 ? ' idag' : '') + '" data-tur="nedrakning">' + (nd.dagar === 0 ? '<b>' + esc(nd.text) + '</b>' : '<b>' + nd.dagar + '</b> ' + esc(nd.text.replace(/^\d+ /, '')) + ' · ' + esc(nd.datum)) + '</span>' : '') + '</header>';
    if (fo) h += '<section class="kort fortsatt" data-tur="fortsatt"><div><div class="liten dampad">' + (fo.ny ? 'Börja här' : 'Fortsätt där du var') + '</div><div class="t">' + esc(fo.titel) + '</div></div><a class="knapp prim" href="' + esc(fo.hash) + '">Fortsätt →</a></section>';
    var vl = varningar();
    if (vl.rad) h += vradHtml(vl);
    var os_ = L.osakra(I, ST);
    if (os_.length) h += '<section class="kort" data-tur="repetera"><div class="rubrikrad"><h2>Att repetera</h2><span class="liten svag">Avsnitt markerade Osäker</span></div><div class="rad">' +
      os_.map(function (x) { return '<a class="chip" href="#a-' + esc(x.nr) + '"><span class="prick osaker" aria-hidden="true"></span>' + esc(x.nr) + ' ' + esc(x.titel) + '</a>'; }).join('') + '</div></section>';
    var F = [['alla', 'Alla'], ['ej', 'Inte gjorda'], ['hjalp', 'Gör om utan hjälp']].concat(L.flikar(I).tentor ? [['tentor', 'Bara tentor']] : []).concat([['stjarna', '★ Stjärnmärkta']]);
    h += '<section style="display:flex;flex-direction:column;gap:14px" data-tur="overblick"><div class="rubrikrad"><h2>Uppgifter – gjort och inte gjort</h2><div class="forklaring"><span>' + ikon('sjalv') + ' själv</span><span>' + ikon('hjalp') + ' med hjälp</span><span>' + ikon('ej') + ' inte gjord</span></div></div>' +
      '<div class="rad" role="group" aria-label="Filter" data-tur="filter">' + F.map(function (x) { return '<button type="button" class="chip" data-filter="' + x[0] + '" aria-pressed="' + (ui.filter === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>';
    var rader = L.overblick(I, ST, ui.filter), andra = ui.filter === 'stjarna' ? L.stjarnmarkt(I, ST) : [];
    andra.forEach(function (g) {
      h += '<div class="stjgrupp"><span class="liten dampad">' + esc(g.rubrik) + '</span><div class="rad">' + g.poster.map(function (x) { return x.sida ? '<button type="button" class="chip" data-sida="' + esc(x.sida) + '">★ ' + esc(x.titel) + '</button>' : '<a class="chip" href="' + esc(x.hash) + '">★ ' + f(x.titel) + '</a>'; }).join('') + '</div></div>';
    });
    if (!rader.length && !andra.length) h += '<div class="tom">' + (ui.filter === 'stjarna' ? 'Inget stjärnmärkt än. Tryck på ☆ vid en uppgift, en metod eller en boksida för att samla den här.' : ui.filter === 'hjalp' ? 'Inga uppgifter lösta med hjälp.' : ui.filter === 'ej' ? 'Alla uppgifter är gjorda.' : !Object.keys(I.uppgifter).length && !I.tentauppgifter.length ? 'Inga uppgifter inlästa.' : 'Inget att visa.') + '</div>';
    else if (!rader.length) { /* bara andra stjärnor */ }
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
    return h + '</section>' + (vl.upplysningar.length ? '<details class="omkursen"><summary>Om kursen</summary><ul>' + vl.upplysningar.map(function (u) { return '<li>' + esc(u) + '</li>'; }).join('') + '</ul></details>' : '');
  }

  /* ---------- Tentakärnan ---------- */
  function decimal(x) { return x.toFixed(1).replace('.', ','); }
  // Mätare (pluggvy 10): lösta tentauppgifter (grön) eller vikten ('vikt', blå); andel 0–1.
  function matare(andel, sort) { return '<span class="matare' + (sort ? ' ' + sort : '') + '" aria-hidden="true"><i style="width:' + Math.round(andel * 100) + '%"></i></span>'; }
  function losMatare(lt) { return matare(lt.antal ? lt.losta / lt.antal : 0); }
  function renderKarna() {
    if (!I.metodOrdning.length) return '<header><h1>Tentakärnan</h1></header><div class="tom">Tentakärnan byggs när kursens gamla tentor och kursbok har lästs in.</div>';
    // Två lägen (pluggvy 07): med vald metod tar Pluggvyn hela ytan, annars Metodlistan.
    if (vy.id && I.metoder[vy.id]) return '<div class="pluggvy" id="metoddetalj">' + metodDetalj(I.metoder[vy.id]) + '</div>';
    if (vy.regler) return renderRegler();
    var ord = karnaOrdning(), V = L.metodVikter(I, new Date());
    var h = '<header class="karnahuvud"><div style="display:flex;flex-direction:column;gap:4px"><h1>Tentakärnan</h1><p class="dampad">Kursens viktigaste metoder, ' + I.metodOrdning.length + ' stycken, ' + (ord === 'amne' ? 'i kursens ordning' : 'tyngst först') + '.</p></div>' +
      '<div class="ordningrad"><span class="ordningetikett" id="ordningetikett">Sortera</span><div class="ordning" role="group" aria-labelledby="ordningetikett">' + [['vikt', 'Efter vikt', IKON.vikt], ['amne', 'Per ämne', IKON.amne]].map(function (x) { return '<button type="button" data-karnaordning="' + x[0] + '" aria-pressed="' + (ord === x[0]) + '">' + x[2] + x[1] + '</button>'; }).join('') + '</div></div></header><div class="metodlista">';
    // Pluggvy 11: räknereglerna i en egen vy (#regler); här bara raden dit, med antalet regler att kunna.
    var R = L.reglerPerAmne(I);
    if (R.antal) h += '<a class="rknapp" href="#regler"><span class="ib o">' + pik('regel') + '</span><span class="rkmitt"><b>Räkneregler att kunna</b><small>Regler som metoderna räknar med, per ämne</small></span><span class="rkantal" aria-label="' + R.bricka + (R.antalKarna ? ' regler att kunna' : ' regler') + '">' + R.bricka + '</span>' + pik('hog') + '</a>';
    // Pluggvy 10: raderna är mjuka kort (id-etikett, namn, ★, lösta tentauppgifter, kap vid Efter vikt, vikt med stapel).
    L.karnaLista(I, V, ord).forEach(function (g) {
      h += (g.rubrik ? '<div class="metodgrupp">' + esc(g.rubrik) + '</div>' : '') + g.metoder.map(function (oid) {
        var o = I.metoder[oid], kap = ord === 'vikt' ? L.metodKapitel(I, o) : null, v = V[oid], lt = L.metodLosta(o, ST);
        // Obyggt kapitel: alltid "kommer när kapitel N byggs" (L.metodRadText); texten och "· kap N" i samma textföljd
        // (som skissen), så mittpunkten aldrig börjar en rad.
        var rt = L.metodRadText(I, BYGG, o, ST), text = esc(rt.text);
        // Klassen metodkap har ingen egen stil: den är krok för proven (klicktest.js).
        var tx = [text, kap ? '<span class="metodkap">kap&nbsp;' + esc(kap) + '</span>' : ''].filter(Boolean).join(' · ');
        return '<a class="metodrad" href="#k-' + esc(oid) + '"><span class="pill">' + esc(oid) + '</span><span class="metodmitt"><span class="metodnamn">' + f(o.namn) + (L.harStjarna(ST, 'op:' + oid) ? ' <span class="stjm" aria-label="stjärnmärkt">★</span>' : '') + '</span>' +
          (tx ? '<span class="metodsub">' + (rt.matare ? losMatare(lt) : '') + '<span class="metodtext">' + tx + '</span></span>' : '') + '</span>' +
          '<span class="metodvikt" title="Finns på ' + v.antal + ' av ' + I.tentor.length + ' tentor"><b>' + decimal(v.vikt) + '</b>' + matare(v.andel, 'vikt') + 'vikt</span></a>';
      }).join('');
    });
    return h + '</div>';
  }
  // Räknereglernas vy (pluggvy 11, skissens A2): ämnesblock två och två (under varandra på smal skärm), formel i KaTeX,
  // källknapp, "Används i" med metoderna när datan har fältet. Bara formeln, ingen mening om vad regeln säger (Adam 2026-12-07).
  // Reglerna att kunna först; "Visa alla" tar fram resten.
  function regelBlock(grupper) {
    return grupper.map(function (g) {
      return '<section class="rblock">' + (g.amne ? '<h2>' + esc(g.amne) + '</h2>' : '') + '<div class="rlista">' + g.regler.map(function (r) {
        return '<div class="rruta"><div class="rformel">' + f(r.regel) + '</div>' +
          (r.anvands_i.length ? '<div class="ranv">Används i' + r.anvands_i.map(function (id) { return '<a class="metodlank" href="#k-' + esc(id) + '" title="' + esc(I.metoder[id].namn) + '">' + esc(id) + '</a>'; }).join('') + '</div>' : '') +
          (r.kalla ? '<div>' + kallaKnapp(r.kalla) + '</div>' : '') + '</div>';
      }).join('') + '</div></section>';
    }).join('');
  }
  function renderRegler() {
    var R = L.reglerPerAmne(I, ui.allaRegler), alla = R.visaOvriga;
    var h = '<div class="pluggvy rvy"><nav class="pvnav" aria-label="Metoder"><a class="tillb" href="#karna">← Alla metoder</a></nav><header><h1>Räkneregler att kunna</h1>';
    if (!R.antal) return h + '</header><div class="tom">Kursen har inga räkneregler.</div></div>';
    h += '<p class="dampad">Regler som metoderna räknar med.' + (R.harAnvands ? ' Tryck på en metod för att öppna den.' : '') + '</p></header>';
    if (R.karna.length) h += '<div class="rblocken">' + regelBlock(R.karna) + '</div>';
    if (R.ovriga.length && alla) h += (R.karna.length ? '<h2 class="rovriga">Övriga regler</h2>' : '') + '<div class="rblocken">' + regelBlock(R.ovriga) + '</div>';
    if (R.ovriga.length && R.antalKarna) h += '<div><button type="button" class="chip" data-allaregler aria-expanded="' + alla + '">' + (alla ? 'Dölj de övriga' : 'Visa alla ' + R.antal + ' regler') + '</button></div>';
    return h + '</div>';
  }
  /* Byggknapparna (BESLUT 2026-11-30): ett avsnitt eller ett kapitel, två steg, kö när ett bygge pågår eller väntar.
     Startar den schemalagda uppgiften; körningen startar nästa i kön själv (BYGGKORNING steg 11). */
  function byggPost(typ, nr) { return nr == null ? null : { typ: typ, nr: String(nr) }; }
  function idPost(id) { return { typ: id.charAt(0) === 'k' ? 'kapitel' : 'avsnitt', nr: id.slice(1) }; }
  function byggKnapp(p, text, smal) {
    if (!p || !mcp || !byggConf) return '';
    var lage = L.knappLage(I, BYGG, KO, p); if (!lage) return '';
    var id = L.koId(p), st = ui.bygg && ui.bygg[id], c = 'chip' + (smal ? ' smal' : '');
    if (lage === 'pagar' || st === 'startad') return '<span class="liten dampad">Bygget är startat. Det syns överst medan det pågår.</span>';
    if (lage === 'iko') {
      var egen = L.koPlats(KO, p), kp = p.typ === 'avsnitt' ? byggPost('kapitel', I.avsnitt[p.nr].kapitel.nr) : null;
      return '<span class="liten dampad">I kö som nummer ' + (egen || L.koPlats(KO, kp)) + '. Startar när bygget som pågår är klart.</span>' + (egen ? '<button type="button" class="lank" data-byggbort="' + esc(id) + '">Ta bort ur kön</button>' : '');
    }
    if (st === 'bekrafta') return '<button type="button" class="' + c + '" data-bygg="' + esc(id) + '">' + (lage === 'ko' ? 'Bekräfta: lägg i kö' : 'Bekräfta: ' + esc(text.replace(/ nu$/, '').replace(/^Bygg/, 'bygg').replace(/^Hela/, 'bygg hela'))) + '</button><button type="button" class="' + c + '" data-byggavbryt="' + esc(id) + '">Avbryt</button><span class="liten dampad">Tar några minuter och använder av din användning.</span>';
    return '<button type="button" class="' + c + '" data-bygg="' + esc(id) + '">' + esc(lage === 'ko' ? text.replace(/ nu$/, '') + ' · lägg i kö' : text) + '</button>' + (st && st.fel ? '<span class="liten" style="color:var(--rod)">' + esc(st.fel) + '</span>' : '');
  }
  function byggRad(delar, stil) { var h = delar.filter(Boolean).join(''); return h ? '<div class="byggknapprad"' + (stil ? ' style="' + stil + '"' : '') + '>' + h + '</div>' : ''; }
  var BYGGFEL = { server_not_connected: 'Connectorn Claude Code Remote är inte tillagd (Inställningar → Connectors).', needs_reauth: 'Claude Code Remote behöver anslutas igen (Inställningar → Connectors).',
    not_in_manifest: 'Sidan fick inte tillåtelse att starta bygget.', approval_required: 'Bygget behöver ditt godkännande. Tryck igen.', consent_required: 'Tillåt sidan att använda Claude Code Remote och tryck igen.' };
  // Efter ett tryck i byggflödet: vyn (knapparna står på flera ställen) och raden överst.
  function ritaOmBygg() {
    var skriver = document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName);
    if (skriver || /^(uppgift|tenta)$/.test(vy.vy)) { uppdateraByggrad(); return; }
    var y = window.scrollY; render(false); window.scrollTo(0, y);
  }
  function fokusPa(sel) { var e = document.querySelector(sel); if (e) e.focus({ preventScroll: true }); }
  function sparaKO() { if (db) db.doc('portal/byggko').set(KO).catch(function () { visaFel('Kön kunde inte sparas. Försök igen om en stund.'); }); }
  // Bekräftat tryck: i kön om något pågår eller väntar, annars starta.
  function bestallBygge(p) {
    ui.bygg = {};
    if (L.koUpptagen(KO)) { KO = L.koLagg(KO, p); sparaKO(); ritaOmBygg(); return; }
    startaBygge(p);
  }
  function startaBygge(p) {
    if (!L.koPost(p)) return;
    var id = L.koId(p); ui.bygg = {}; ui.bygg[id] = 'startad';
    KO = Object.assign(L.koTom(), KO || {}, { pagar: Object.assign({}, p, { startad: new Date().toISOString() }), fel: null }); sparaKO(); ljud('klar'); ritaOmBygg();
    var ind = { sida: byggConf.sida, kurs: byggConf.kurs, del: 'grund', motor: byggConf.motor, modell_skriv: byggConf.modell || 'sonnet', kalla: 'portal' }; // kalla: spärren i körningen (kort 6.6/06 (a))
    ind[p.typ === 'kapitel' ? 'kapitel' : 'avsnitt'] = [p.nr];
    if (p.om) ind.om = true; // Försök igen på ett ombygge (BESLUT 2026-12-22)
    mcp.callTool('Claude Code Remote', 'fire_trigger', { trigger_id: byggConf.trigger, text: JSON.stringify(ind) }).catch(function (e) {
      ui.bygg[id] = { fel: BYGGFEL[e && e.code] || 'Bygget kunde inte startas (' + ((e && e.code) || 'okänt fel') + ').' }; visaFel(ui.bygg[id].fel);
      KO = Object.assign({}, KO, { pagar: null }); forraKO = KO; sparaKO(); ritaOmBygg(); // forraKO: bygget startade aldrig, så inget är ombyggt
    });
  }
  // Rutan i hörnet när ett bygge är klart (grön) eller blev fel (röd, med Försök igen och Töm kön).
  function bnotisHtml(hog) {
    var n = bnotis; if (!n) return '';
    var c = 'vsokpille bnotis ' + (n.typ === 'fel' ? 'fel' : 'klar') + (hog ? ' hog' : '');
    if (n.typ === 'fel') return '<div class="' + c + '" role="status"><span>' + esc(n.text) + '</span><button type="button" class="lank" data-bforsok>Försök igen</button>' + (KO && KO.poster && KO.poster.length ? '<button type="button" class="lank" data-btom>Töm kön</button>' : '') + '<button type="button" class="vstang" data-bstang aria-label="Stäng">✕</button></div>';
    return '<div class="' + c + '" role="status"><span>' + esc(n.text) + '</span><button type="button" class="lank" data-bvisa>Visa</button><button type="button" class="vstang" data-bstang aria-label="Stäng">✕</button></div>';
  }
  function nyBnotis(n) { if (n) { bnotis = n; if (n.typ === 'klar') ljud('klar'); ritaVsokRuta(); } }
  // Pluggvyns ikoner (inline-SVG, efter godkänd skiss).
  var PIK = { om: 'M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6', steg: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01', las: 'M3 5.5C5 4 8 4 12 6c4-2 7-2 9-.5V19c-2-1.5-5-1.5-9 .5-4-2-7-2-9-.5zM12 6v13.5',
    titta: 'M3 5h18v14H3zM10 9v6l5-3z', ova: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4', fraga: 'M4 5h16v11H10l-5 4v-4H4z', tenta: 'M8 3h8v3H8zM6 4.5H5V21h14V4.5h-1M9 14l2 2 4-4', vikt: 'M5 20v-7M12 20V4M19 20v-11',
    kal: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5', doc: 'M6 3h9l4 4v14H6zM14 3v5h5', mal: 'M12 3a9 9 0 1 0 .01 0zM12 8a4 4 0 1 0 .01 0z', pil: 'M5 12h14M13 6l6 6-6 6',
    varn: 'M12 4L2.5 20h19zM12 10v4.5M12 17.5v.01', lamp: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3z', ex: 'M4 4h16v16H4zM8 9h8M8 13h8M8 17h4', ned: 'M6 9l6 6 6-6', hog: 'M9 6l6 6-6 6', regel: 'M6 3h12v18H6zM9 7h6M9 11h.01M12 11h.01M15 11h.01M9 15h.01M12 15h.01M15 15h.01', bygg: 'M4 20h16M6 16l9-9 3 3-9 9H6z' };
  function pik(n, kl) { return '<svg class="ic' + (kl ? ' ' + kl : '') + '" viewBox="0 0 24 24" aria-hidden="true"><path d="' + PIK[n] + '"/></svg>'; }
  function pluggNav(o) {
    var g = L.metodGrannar(I, L.metodVikter(I, new Date()), karnaOrdning(), o.id); if (!g) return '';
    var gl = function (id, fore) { return id ? '<a class="chip" href="#k-' + esc(id) + '" title="' + esc(I.metoder[id].namn) + '" aria-label="' + (fore ? 'Föregående' : 'Nästa') + ' metod: ' + esc(id) + '">' + (fore ? '← ' + esc(id) : esc(id) + ' →') + '</a>' : ''; };
    return '<nav class="pvnav" aria-label="Metoder"><a class="tillb" href="#karna">← Alla metoder</a><div class="pvgrannar">' + gl(g.fore, true) + '<span>' + g.plats + ' av ' + g.antal + '</span>' + gl(g.nasta, false) + '</div></nav>';
  }
  function metodChips(o) {
    var v = L.metodVikter(I, new Date())[o.id];
    if (!v || !I.tentor.length) return '';
    return '<div class="mchips"><span class="mc">' + pik('vikt') + 'Vikt <b>' + decimal(v.vikt) + '</b></span><span class="mc g">' + pik('doc') + '<b>' + v.antal + '</b> av ' + I.tentor.length + ' tentor</span>' +
      (v.senast ? '<span class="mc o">' + pik('kal') + 'Senast <b>' + esc(v.senast) + '</b></span>' : '') + '</div>';
  }
  // Bilden (platt eller 3D enligt inställningen) och Uppdraget bredvid varandra; bara Uppdraget utan bild.
  function uppdragKort(o) {
    var platt = renFigur(o.figur), tre = o.figur3d && (INST.figur === '3d' || !platt);
    var bild = tre ? '<figure class="f3dram pvbild"><div class="f3d" data-f3d="' + esc(o.id) + '"></div><figcaption class="liten svag">Dra i figuren för att vrida den.</figcaption></figure>' : platt ? '<figure class="pvbild">' + platt + '</figure>' : '';
    var gs = o.givet || o.sokt ? '<div class="gs' + (bild ? ' lod' : '') + '"><div class="gb giv"><small>Givet</small><span>' + f(o.givet || '') + '</span></div>' + pik('pil') + '<div class="gb sok"><small>Sökt</small><span>' + f(o.sokt || '') + '</span></div></div>' : '';
    if (!bild && !o.nar && !gs) return '';
    return '<section class="kort"><div class="uppdrag' + (bild ? '' : ' ensam') + '">' + bild + '<div class="upp"><div class="etik">' + pik('mal') + 'Uppdraget</div>' + (o.nar ? '<p class="nar">' + f(o.nar) + '</p>' : '') + gs + '</div></div></section>';
  }
  function metodDetalj(o) {
    var fl = L.metodFlikar(I, o, BYGG), fx = {}; fl.forEach(function (x) { fx[x.id] = x; });
    var h = pluggNav(o) + '<header class="kort pvhuvud"><div class="pvtop"><span class="pill">' + esc(o.id) + ' · avsnitt ' + esc((o.avsnitt || []).join(', ')) + '</span>' + stjarna('op:' + o.id) + '</div><h1>' + f(o.namn) + '</h1>' + metodChips(o) + '</header>' + uppdragKort(o) +
      '<div class="seg" role="tablist" aria-label="Del av metoden">' + fl.map(function (x) { return '<button type="button" role="tab" data-flik="' + x.id + '" aria-selected="' + (ui.flik === x.id) + '">' + pik(x.id) + '<span>' + x.namn + '</span><span class="n">' + x.visa + '</span></button>'; }).join('') + '</div><div role="tabpanel" class="pvpanel">';
    if (ui.flik === 'steg') {
      h += stegFlik(o, fx.steg.tom);
    } else if (ui.flik === 'las') {
      h += lasFlik(o, fx.las);
    } else if (ui.flik === 'titta') {
      var tt = fx.titta.videor, tlt = fx.titta.tom;
      h += !tlt ? tt.valda.map(function (x) { return videoKort({ id: x.id, titel: x.titel, langd: x.langd, bild: x.bild, nedslag: [] }, x.tid); }).join('') +
        (tt.valda.length && tt.fler.length ? '<div class="liten dampad">Fler videor till avsnitten</div>' : '') + tt.fler.map(function (x) { return videoKort(x); }).join('') : tomFlik(tlt, 'Inga videor kopplade.');
    } else if (ui.flik === 'ova') {
      var tlo = fx.ova.tom;
      h += !tlo ? '<p class="liten dampad">Bokens uppgifter som övar just det här.</p><div class="rutnat" style="padding:0">' + o.ova.map(function (nr) { return ruta(nr, nr, '#u-' + nr); }).join('') + '</div>' : tomFlik(tlo, 'Inga uppgifter kopplade.');
    } else {
      var tle = fx.tenta.tom;
      var tls = L.metodLosta(o, ST);
      h += !tle ? '<div class="pvlosta">' + losMatare(tls) + L.lostaText(tls.losta, tls.antal) + '</div><ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px">' + o.tentor.map(function (t) {
        var n = L.tentaNyckel(t.tenta, t.nr), x = I.tenta[n];
        return '<li class="avsrad radlank" style="grid-template-columns:auto minmax(0,1fr) auto"><span>' + ikon(rutStatus(n)) + '</span><a class="radmal" href="#' + esc(n) + '">Tenta ' + esc(t.tenta) + ' · uppgift ' + esc(t.nr) + '</a><span class="liten svag">' + esc((x && x.u.typ) || '') + (I.provtentor.indexOf(t.tenta) >= 0 ? ' · provtenta' : '') + '</span></li>';
      }).join('') + '</ul>' : tomFlik(tle, 'Inga tentauppgifter kopplade.');
    }
    return h + '</div>';
  }
  // Tom flik (pluggvy 09): säger varför och ger en åtgärd. Byggknappen är densamma som övriga (bekräfta, kö, startad).
  // ejText ersätter "Innehållet kommer när kapitel N byggs." (Steg behåller sin text från pluggvy 08).
  function tomRuta(inre) { return '<div class="tom pvtom">' + inre + '</div>'; }
  function tomFlik(tl, tomText, ejText) {
    if (tl.typ === 'ej-byggt') return tomRuta(pik('bygg') + '<span>' + esc(ejText || 'Innehållet kommer när kapitel ' + tl.kapitel + ' byggs.') + '</span>' + byggRad([byggKnapp(byggPost('kapitel', tl.kapitel), 'Bygg kapitel ' + tl.kapitel + ' nu')]));
    if (tl.typ === 'forslag') return tomRuta(pik('titta') + '<span>' + tl.antal + ' videoförslag till avsnitt ' + esc(L.oppnaLista(tl.avsnitt)) + ' väntar på svar.</span>' +
      tl.avsnitt.map(function (nr) { return '<a href="#a-' + esc(nr) + '" data-tittai="' + esc(nr) + '">Svara på förslagen i avsnitt ' + esc(nr) + '</a>'; }).join(''));
    return tomRuta(esc(tomText));
  }
  // Läs (pluggvy 09): "Läs först" som kort som öppnar boksidan, avsnitten med sidor, och resten av rutorna hopfällt.
  function lasKort(r, ex) {
    var namn = esc(r.typ + ' ' + r.nr), under = (r.namn ? f(r.namn) + ' · ' : '') + 's. ' + esc(r.sida);
    var inre = pik(ex ? 'ex' : 'doc') + '<span><b>' + namn + '</b><span class="liten dampad">' + under + '</span></span>';
    return I.harSida(r.sida) ? '<button type="button" class="lask' + (ex ? ' exr' : '') + '" data-sida="' + esc(r.sida) + '"' + posAttr(r.pos) + '>' + inre + '</button>' : '<div class="lask' + (ex ? ' exr' : '') + '">' + inre + '</div>';
  }
  // fl = Läs-fliken ur metodFlikar (rutor och tomläge). Övriga rutor som chips, som avsnittssidans Läs.
  function lasFlik(o, fl) {
    var lf = fl.rutor, tl = fl.tom, avs = (o.avsnitt || []).filter(function (nr) { return I.avsnitt[nr]; });
    if (!avs.length) return tomRuta(esc('Metoden är inte kopplad till något avsnitt.'));
    var chips = function (l) { return '<div class="rad">' + l.map(rutaChip).join('') + '</div>'; }, n = lf.resten.length, h = '';
    if (tl) h += tomFlik(tl, (avs.length > 1 ? 'Avsnitten' : 'Avsnittet') + ' har inga satser, definitioner eller exempel.');
    if (lf.forst.length) h += '<div class="etik">' + pik('las') + 'Läs först</div><div class="lasf">' + lf.forst.map(function (r) { return lasKort(r); }).join('') + '</div>';
    h += avs.map(function (nr) {
      var a = I.avsnitt[nr], r = lf.forst.length ? [] : lf.resten.filter(function (x) { return x.avsnitt === nr; });
      return '<div class="avsrad radlank lasavs"><span class="mono">' + esc(nr) + '</span><span><a class="radmal" href="#a-' + esc(nr) + '">' + esc(a.titel) + '</a> <span class="liten svag">' + sidor(a.sidor) + '</span>' + (r.length ? chips(r) : '') + '</span></div>';
    }).join('');
    if (lf.forst.length && n) h += '<div><button type="button" class="vik lasvik" data-lasalla aria-controls="lasrest-' + esc(o.id) + '" aria-expanded="' + !!ui.lasAlla + '">Resten av avsnitt ' + esc(L.oppnaLista(avs)) + ' (' + n + (n === 1 ? ' ruta' : ' rutor') + ')' + pik('ned', 'pv') + '</button></div>' +
      (ui.lasAlla ? '<div class="lasrest" id="lasrest-' + esc(o.id) + '">' + chips(lf.resten) + '</div>' : '');
    return h;
  }
  function karnaOrdning() { return lsLas('kursportal-karna-ordning') === 'amne' ? 'amne' : 'vikt'; }
  function visaDetalj(o) { var figurer = monteradeFigurer(); document.getElementById('metoddetalj').innerHTML = metodDetalj(o); monteraFigurer(figurer); }
  // Ritar om metoden som visas och sätter fokus på första knappen som finns av selektorerna (fokus går annars förlorat).
  function ritaMetod(fokus) {
    visaDetalj(I.metoder[vy.id && I.metoder[vy.id] ? vy.id : I.metodOrdning[0]]);
    var b = null; (fokus || []).some(function (sel) { return (b = document.querySelector('#metoddetalj ' + sel)); });
    if (b) b.focus({ preventScroll: true });
  }
  // Figurerna som visas nu, per metod: de flyttas med när samma vy ritas om, så att vridningen och ett drag inte går förlorade.
  function monteradeFigurer() {
    var ut = {};
    Array.prototype.forEach.call(document.querySelectorAll('[data-f3d]'), function (el) { if (el.f3dData) ut[el.getAttribute('data-f3d')] = el; });
    return ut;
  }
  function monteraFigurer(forra) {
    if (!window.Figur3D) return;
    Array.prototype.forEach.call(document.querySelectorAll('[data-f3d]'), function (el) {
      if (el.firstChild) return;
      var o = I.metoder[el.getAttribute('data-f3d')];
      var data = o && o.figur3d ? JSON.stringify(o.figur3d) : '', gammal = forra && forra[el.getAttribute('data-f3d')];
      if (data && gammal && gammal.f3dData === data) { el.parentNode.replaceChild(gammal, el); return; }
      try { if (data) { window.Figur3D.montera(el, o.figur3d); el.f3dData = data; } } catch (e) { el.textContent = 'Figuren kunde inte ritas.'; }
    });
  }
  // Steg (pluggvy 08, DESIGN.md 12): kortet "Gör så här" med tidslinjen (varför och fallgrop vid sitt steg), metodens
  // vanliga misstag (fallgrop och fallor_fran_dig i en ruta, Adam 2026-12-08) sist i kortet; "Därför fungerar det" hopfällt med källan; exemplet i eget kort.
  // Kapitel som inte är inläst: beskedet och byggknappen i stället för stegen.
  function stegRuta(kl, ikon, rubrik, text) { return '<div class="stegruta ' + kl + '">' + pik(ikon) + '<span class="rull"><b>' + rubrik + '</b> ' + f(text) + '</span></div>'; }
  function stegFlik(o, tls) {
    var vm = L.vanligaMisstag(o), h = '', fall = !vm.length ? '' : vm.length === 1 ? stegRuta('fallgrop stor', 'varn', 'Vanligt misstag:', vm[0]) :
      '<div class="stegruta fallgrop stor">' + pik('varn') + '<div class="rull"><b>Vanliga misstag:</b><ul>' + vm.map(function (x) { return '<li>' + f(x) + '</li>'; }).join('') + '</ul></div></div>';
    if (L.metodInlast(o)) {
      h += '<section class="kort stegkort"><div class="sh"><span class="ib">' + pik('steg') + '</span><h2>Gör så här</h2></div><ol class="tl">' + L.metodSteg(o).map(function (s, i) {
        return '<li><span class="nr">' + (i + 1) + '</span><div class="txt"><span class="rull">' + f(s.text) + '</span>' + (s.varfor ? stegRuta('varfor', 'lamp', 'Varför:', s.varfor) : '') + (s.fallgrop ? stegRuta('fallgrop', 'varn', 'Fallgrop:', s.fallgrop) : '') + '</div></li>';
      }).join('') + '</ol>' + fall + '</section>';
    } else {
      h += tomFlik(tls, 'Metoden har inga steg än.', 'Kapitel ' + tls.kapitel + ' är inte inläst än.') + fall;
    }
    if (o.varfor) { var dk = kallaKnapp(o.varfor.kalla); h += '<section class="kort dfor"><div class="sh"><h2><button type="button" class="vik" data-dfor aria-controls="dfor-' + esc(o.id) + '" aria-expanded="' + !!ui.dfor + '"><span class="ib">' + pik('lamp') + '</span><b>Därför fungerar det</b>' + pik('ned', 'pv') + '</button></h2>' +
      (dk ? '<span class="shkalla">' + dk + '</span>' : '') + '</div>' + (ui.dfor ? '<div class="rull" id="dfor-' + esc(o.id) + '">' + f(o.varfor.text) + '</div>' : '') + '</section>'; }
    if (o.exempel) h += exempel(o);
    return h;
  }
  // Exemplets läge och antal visade steg (början av läget om inget är klickat).
  function exLaget(id) { var lage = ui.exLage[id] || 'visa'; return { lage: lage, visade: ui.exVisade[id] !== undefined ? ui.exVisade[id] : L.exempelStart(lage) }; }
  function exempel(o) {
    var ex = o.exempel, n = ex.steg.length, el = exLaget(o.id), lage = el.lage, syns = L.synligaSteg(n, lage, el.visade);
    var lagen = n === 1 ? [['visa', 'Steg för steg'], [3, 'Öva själv']] : [['visa', 'Steg för steg'], [1, 'Öva sista steget']].concat(n >= 3 ? [[2, 'Öva två sista']] : []).concat([[3, 'Öva hela']]);
    var nr = function (i) { return '<span class="nr" title="Steg ' + i + ' av ' + n + '">' + i + '</span>'; };
    var ek = kallaKnapp(ex.kalla), h = '<section class="kort ex" aria-label="Genomräknat exempel"><div class="sh"><span class="ib g">' + pik('ex') + '</span><h2>Exempel</h2>' + (ek ? '<span class="shkalla">' + ek + '</span>' : '') + '</div>' +
      '<div class="lagen" role="group" aria-label="Läge">' + lagen.map(function (x) { return '<button type="button" data-exlage="' + esc(o.id) + '|' + x[0] + '" aria-pressed="' + (String(lage) === String(x[0])) + '">' + x[1] + '</button>'; }).join('') + '</div><div class="uppg rull">' + f(ex.uppgift) + '</div>';
    for (var i = 0; i < syns; i++) h += '<div class="exsteg">' + nr(i + 1) + '<div>' + M.exSteg(ex.steg[i], f) + '</div></div>';
    if (syns < n) {
      if (lage !== 'visa') h += '<div class="exsteg dolt">' + nr(syns + 1) + '<div class="dampad">Räkna steget på papper, visa det sedan och jämför.</div></div>';
      h += '<div class="rad"><button type="button" class="knapp prim liten" data-exsteg="' + esc(o.id) + '">' + (lage === 'visa' ? 'Nästa steg →' : 'Visa steget') + '</button><button type="button" class="knapp sek liten" data-exalla="' + esc(o.id) + '">Visa alla</button></div>';
    } else h += '<div class="svar rull"><b>Svar:</b> ' + f(ex.svar) + (ex.svar_fall ? M.svarTabell(ex.svar_fall, f) : '') + '</div>' + (L.exempelKanBorjaOm(n, lage) ? '<div class="rad"><button type="button" class="knapp sek liten" data-exom="' + esc(o.id) + '">↺ Börja om</button></div>' : '');
    return h + '</section>';
  }

  /* ---------- Gamla tentor ---------- */
  function renderTentor() {
    if (!I.tentor.length) return '<header><h1>Gamla tentor</h1></header><div class="tom">Inga tentor inlästa. De läggs till i uppstarten.</div>';
    var h = '<header><h1>Gamla tentor</h1></header>';
    I.tentor.forEach(function (t) {
      var annan = KURS.kod && t.kurs && t.kurs !== KURS.kod, org = t.original || {}, sidor = (org.uppgift || []).length;
      var original = sidor ? '<details class="original" data-tur="original"><summary>' + (t.inlast === false ? 'Visa originalet' : 'Originalet') + ' (' + sidor + (sidor === 1 ? ' sida' : ' sidor') + ')</summary>' +
        (org.uppgift || []).map(function (b, i) { return bokbild(b, 'Tentan ' + (t.datum || t.id) + ', sida ' + (i + 1)); }).join('') +
        ((org.losning || []).length ? '<p class="liten dampad" style="margin:10px 0 0">Lösningar</p>' + org.losning.map(function (b, i) { return bokbild(b, 'Lösningarna ' + (t.datum || t.id) + ', sida ' + (i + 1)); }).join('') : '') + '</details>' : '';
      if (t.inlast === false) { h += '<section class="kort"><div class="rubrikrad"><h2>' + esc(t.datum || t.id) + '</h2><span class="lasesin">Läses in</span></div><p class="liten dampad" style="margin:0">Uppgifterna delas upp och skrivs av. Originalet går att räkna på redan nu.</p>' + original + '</section>'; return; }
      h += '<section class="kort" data-tur="tenta"><div class="rubrikrad"><h2>' + esc(t.datum || t.id) + '</h2><span class="liten svag">' + esc(t.kurs || '') + (I.provtentor.indexOf(t.id) >= 0 ? ' · provtenta' : '') + '</span></div>' +
        (annan ? '<div class="varning">Från ' + esc(t.kurs) + ', inte ' + esc(KURS.kod) + '. Kontrollera mot kursplanen.</div>' : '') +
        (t.uppgifter || []).map(function (u) {
          var n = L.tentaNyckel(t.id, u.nr);
          return '<div class="avsrad radlank"><span>' + ikon(rutStatus(n)) + '</span><a class="radmal" href="#' + esc(n) + '">Uppgift ' + esc(u.nr) + (u.typ ? ' · ' + esc(u.typ) : '') + '</a><span class="liten svag">' + (u.poang ? esc(u.poang) + ' p' : '') + '</span></div>';
        }).join('') + original + '</section>';
    });
    return h;
  }

  /* ---------- Kursen: kapitel och avsnitt ---------- */
  function renderKapitel() {
    var k = I.kapitel.filter(function (x) { return x.nr === vy.nr; })[0];
    if (!k) return '<div class="tom">Kapitlet finns inte.</div>';
    // Bygg om kapitlet (kort 6.6/07, BESLUT 2026-12-22): bara när allt i kapitlet är inläst och inget bygge pågår eller väntar.
    var kanOm = !!(mcp && byggConf) && !L.kapitelOlast(I, BYGG, k.nr) && !L.koUpptagen(KO), omOppen = kanOm && ui.omKap === String(k.nr);
    var h = '<div class="brod"><a href="#start">Start</a><span>/</span><span>Kapitel ' + esc(k.nr) + '</span></div><header class="kaprub"><h1>Kapitel ' + esc(k.nr) + ' · ' + esc(k.titel) + '</h1>' +
      (kanOm && !omOppen ? '<button type="button" class="chip" data-omkap="' + esc(k.nr) + '">' + pik('om') + 'Bygg om kapitlet</button>' : '') + '</header>';
    if (omOppen) h += '<section class="ombekr" aria-label="Bygg om kapitlet"><span><b>Bygg om kapitel ' + esc(k.nr) + '?</b><span class="liten dampad">Tar upp till cirka 20 minuter och drar Claude-användning. Framstegen ligger kvar.</span></span>' +
      '<span class="omknappar"><button type="button" class="knapp prim liten" data-omja="' + esc(k.nr) + '">Bygg om</button><button type="button" class="knapp sek liten" data-omnej>Avbryt</button></span></section>';
    var kl = L.kapitelLage(I, BYGG, k.nr), olast = L.inlasta(I, BYGG), karta = L.harKarta(D, k);
    if (kl.saknas.length) h += '<div class="byggknapprad" style="margin-top:0"><span class="liten dampad">' + kl.inlasta + ' av ' + kl.totalt + ' avsnitt inlästa.</span>' + byggKnapp(byggPost('kapitel', k.nr), kl.inlasta ? 'Bygg resten av kapitel ' + k.nr : 'Bygg kapitel ' + k.nr + ' nu') + '</div>';
    // Kartan som en rad per avsnitt (B1x, BESLUT 2026-12-05); utan karta bara listan.
    var etf = karta ? '<span class="etf" aria-label="Vad prickarna betyder"><span><span class="typprick ny"></span>Ny idé</span><span><span class="typprick sam"></span>Känd idé</span><span><span class="typprick knyt"></span>Knyter ihop tidigare avsnitt</span></span>' : '';
    h += '<section class="kort' + (karta ? ' kartlista' : '') + '"><div class="kortrub"><h2>Avsnitt</h2>' + etf + '</div>';
    h += (k.avsnitt || []).map(function (a) {
      var r = L.kartaRad(D, a.nr), ol = !olast[a.nr], bk = ol ? byggKnapp(byggPost('avsnitt', a.nr), 'Bygg nu', true) : '';
      var tg = (a.extra ? ' <span class="tagg">Extra</span>' : '') + (ol ? ' <span class="tagg olast">Inte inläst</span>' : '');
      var mitt = r ? '<span class="r1"><a class="radmal" href="#a-' + esc(a.nr) + '" title="' + esc(L.KARTTYP[r.typ]) + '"><span class="typprick ' + esc(r.typ) + '"></span><b>' + esc(a.titel) + '</b></a>' + tg +
          (r.knyter.length ? '<span class="knytord">knyter ihop ' + r.knyter.map(avsLank).join(' + ') + '</span>' : '') +
          (r.forklaring ? '<span class="fk1">' + f(r.forklaring) + '</span>' : '') + '</span>'
        : '<span><a class="radmal" href="#a-' + esc(a.nr) + '"><b>' + esc(a.titel) + '</b></a>' + tg + '</span>';
      return '<div class="avsrad radlank"><span class="mono">' + esc(a.nr) + '</span>' + mitt + '<span>' + (bk ? byggRad([bk], 'margin-top:0') : '') + '</span></div>';
    }).join('') + '</section>';
    return h;
  }
  function avsLank(nr) { return '<a href="#a-' + esc(nr) + '">' + esc(nr) + '</a>'; }
  // Videoförslag under Titta: en rad per förslag, och raden för ett beslut under besöket (ui.vbNyss) tills vyn byts.
  function forslagRader(nr) {
    var nyss = ui.vbNyss || {}, rader = [], n = L.forslagFor(I, nr).length;
    Object.keys(I.videor).forEach(function (id) {
      var v = I.videor[id];
      if (!v.forslag || (v.avsnitt || []).indexOf(nr) < 0) return;
      if (v.lage === 'forslag') {
        rader.push('<div class="vforslag">' + vhuvud(v, null, esc(forslagRad(v)), (L.skalText(v) ? '<span class="liten svag">' + esc(L.skalText(v)) + '</span>' : '')) +
          '<span class="vknappar">' + (ui.vny && ui.vny[id] ? '<span class="nymarke">Ny</span>' : '') + '<button type="button" class="chip" data-vbeslut="godkand" data-vid="' + esc(v.id) + '">Godkänn</button><button type="button" class="chip" data-vbeslut="borttagen" data-vid="' + esc(v.id) + '">Ta bort</button></span></div>');
      } else if (nyss[id] && nyss[id] === v.lage) {
        rader.push('<div class="vbeslut liten dampad">' + (v.lage === 'godkand' ? 'Godkänd: ' : 'Borttagen: ') + esc(v.titel) + ' · <button type="button" class="lank" data-vbeslut="forslag" data-vid="' + esc(v.id) + '">Ångra</button></div>');
      }
    });
    return rader.length ? '<div class="liten dampad">Videoförslag (' + n + ')</div>' + rader.join('') : '';
  }
  /* ---------- Videosöket (BESLUT 2026-11-29): ett klick, dold väntan, Ångra tills sökningen är klar ---------- */
  var VSOK_VANTA = 3000, VSTEG = ['Startar körningen', 'Söker och kontrollerar videor'], vsokTick = null;
  ui.vegen = {}; // kapitel -> {start, t0, fran, fore}: sökningar som följs i den här fliken
  function kapDoc(kap) { var kd = null; senasteDocs.forEach(function (d) { if (d.id === 'videor-kap' + kap) kd = d.data; }); return kd; }
  function mmss(ms) { var x = Math.max(0, Math.floor(ms / 1000)); return Math.floor(x / 60) + ':' + ('0' + (x % 60)).slice(-2); }
  // Pågående sökning för ett kapitel: {t0, fran, steg} eller null (väntan räknas som steg 0).
  function vsokLage(kap) {
    if (ui.vstart && ui.vstart.kap === kap) return { t0: ui.vstart.t0, fran: ui.vstart.fran, steg: 0 };
    var e = ui.vegen[kap];
    return e ? { t0: e.t0, fran: e.fran, steg: L.sokSteg(VS, kap, e.start) } : null;
  }
  function vsokSteg(l) {
    return '<ul class="vsteg" aria-live="polite">' + VSTEG.map(function (t, i) {
      return '<li class="' + (i < l.steg ? 'klar' : i === l.steg ? 'nu' : '') + '">' + (i === l.steg ? '<span class="snurr" aria-hidden="true"></span>' : '<span class="bock" aria-hidden="true"></span>') + esc(t) +
        (i === 0 ? '<span class="vtid mono" data-vtid="' + l.t0 + '">' + mmss(Date.now() - l.t0) + '</span>' : '') + '</li>';
    }).join('') + '<li class="vangrarad"><button type="button" class="lank" data-vangra>Ångra</button></li></ul>';
  }
  // Raden i Titta. Utan rad om sökning inte går, bygget pågår eller kapitlet saknas.
  function videoSokRad(a) {
    var kap = a.kapitel.nr;
    if (!mcp || !byggConf || L.byggrad(BYGG) || L.koUpptagen(KO) || L.avsnittOlast(I, BYGG, a.nr)) return '';
    var l = vsokLage(kap);
    if (l) return (l.fran == null || l.fran === a.nr) ? vsokSteg(l) : '';
    var st = ui.vsok && ui.vsok[kap];
    return '<div class="byggknapprad"><button type="button" class="chip" data-vsok="' + esc(kap) + '">' + esc(L.videoSokKnapp(I, a.nr)) + '</button>' + (st && st.fel ? '<span class="liten" style="color:var(--rod)">' + esc(st.fel) + '</span>' : '') + '</div>';
  }
  // Rutan i hörnet: förloppet när stegen inte syns i vyn, och utfallet tills den stängs.
  function ritaVsokRuta() {
    var el = document.getElementById('vsokruta');
    if (!el) { el = document.createElement('div'); el.id = 'vsokruta'; document.body.appendChild(el); }
    var h = '', kap = ui.vstart ? ui.vstart.kap : Object.keys(ui.vegen)[0];
    var l = kap != null ? vsokLage(kap) : null;
    var synlig = l && vy.vy === 'avsnitt' && I.avsnitt[vy.nr] && String(I.avsnitt[vy.nr].kapitel.nr) === String(kap) && (l.fran == null || l.fran === vy.nr) && aktivFlik(I.avsnitt[vy.nr]) === 'titta';
    if (l && !synlig) h = '<div class="vsokpille" role="status"><span class="snurr" aria-hidden="true"></span><span>' + esc(VSTEG[l.steg]) + ' · kapitel ' + esc(kap) + ' · <span class="mono" data-vtid="' + l.t0 + '">' + mmss(Date.now() - l.t0) + '</span></span><button type="button" class="lank" data-vangra>Ångra</button></div>';
    else if (!l && ui.vresultat) {
      var r = ui.vresultat, n = r.nya.length;
      h = r.utfall === 'fel' ? '<div class="vsokpille fel" role="status"><span>Videosöket till kapitel ' + esc(r.kap) + ' blev inte klart. Försök igen.</span><button type="button" class="vstang" data-vstang aria-label="Stäng">✕</button></div>'
        : '<div class="vsokpille klar" role="status"><span>' + (n ? n + (n === 1 ? ' nytt videoförslag' : ' nya videoförslag') : 'Inga nya videoförslag') + ' i kapitel ' + esc(r.kap) + '</span>' +
          (n ? '<button type="button" class="lank" data-vvisa>Visa</button>' : '') + '<button type="button" class="vstang" data-vstang aria-label="Stäng">✕</button></div>';
    }
    el.innerHTML = bnotisHtml(!!h) + h;
    var pagar = !!ui.vstart || Object.keys(ui.vegen).length > 0;
    if (pagar && !vsokTick) vsokTick = setInterval(tickVsok, 1000);
    if (!pagar && vsokTick) { clearInterval(vsokTick); vsokTick = null; }
  }
  function tickVsok() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-vtid]'), function (e) { e.textContent = mmss(Date.now() - Number(e.getAttribute('data-vtid'))); });
    if (Object.keys(ui.vegen).length) kollaVsok();
  }
  // Följ sökningar (även en som startades före omladdning) och märk när de blir klara, ångras eller tar för lång tid.
  function kollaVsok() {
    var nu = Date.now(), andrat = false;
    Object.keys(VB.sok || {}).forEach(function (kap) {
      if (!ui.vegen[kap] && L.sokPagar(VB, kapDoc(kap), kap, nu) && !(ui.vstart && ui.vstart.kap === kap)) {
        ui.vegen[kap] = { start: VB.sok[kap], t0: Date.parse(VB.sok[kap]), fran: null, fore: L.forslagIKapitel(I, kap).map(function (x) { return x.id; }) }; andrat = true;
      }
    });
    Object.keys(ui.vegen).forEach(function (kap) {
      var e = ui.vegen[kap], u = L.sokUtfall(VB, kapDoc(kap), kap, e.start, nu);
      if (u === 'pagar') return;
      delete ui.vegen[kap]; andrat = true;
      if (u === 'avbruten') return;
      var nya = u === 'klar' ? L.forslagIKapitel(I, kap).filter(function (x) { return e.fore.indexOf(x.id) < 0; }) : [];
      ui.vresultat = { kap: kap, utfall: u, nya: nya }; ui.vny = ui.vny || {};
      nya.forEach(function (x) { ui.vny[x.id] = true; });
      if (u === 'klar') ljud('klar');
    });
    return andrat;
  }
  function sparaVB() { if (db) return db.doc('portal/videor').set(VB).catch(function () { visaFel('Det gick inte att spara. Försök igen om en stund.'); }); return Promise.resolve(); }
  function startaVideoSok(kap, fran) {
    if (ui.vstart || ui.vegen[kap]) return;
    ui.vsok = ui.vsok || {}; ui.vsok[kap] = null; ui.vresultat = null;
    ui.vstart = { kap: kap, fran: fran, t0: Date.now(), timer: setTimeout(function () { korVideoSok(kap); }, VSOK_VANTA) };
    render(false);
  }
  function korVideoSok(kap) {
    var v = ui.vstart; ui.vstart = null;
    var gammal = VB; VB = JSON.parse(JSON.stringify(VB)); VB.beslut = VB.beslut || {}; VB.sok = VB.sok || {};
    var start = new Date().toISOString(); VB.sok[kap] = start;
    ui.vegen[kap] = { start: start, t0: v.t0, fran: v.fran, fore: L.forslagIKapitel(I, kap).map(function (x) { return x.id; }) };
    render(false);
    sparaVB().then(function () {
      return mcp.callTool('Claude Code Remote', 'fire_trigger', { trigger_id: byggConf.trigger, text: JSON.stringify({ sida: byggConf.sida, kurs: byggConf.kurs, del: 'videor', motor: byggConf.motor, kapitel: [String(kap)] }) });
    }).catch(function (e) {
      delete ui.vegen[kap];
      ui.vsok[kap] = { fel: BYGGFEL[e && e.code] || 'Sökningen kunde inte startas (' + ((e && e.code) || 'okänt fel') + ').' }; visaFel(ui.vsok[kap].fel);
      VB = gammal; sparaVB(); render(false);
    });
  }
  // Ångra: under väntan startas ingen körning. Efter start kan körningen inte stoppas; sok rensas och körningen sparar inget.
  function angraVideoSok() {
    if (ui.vstart) { clearTimeout(ui.vstart.timer); ui.vstart = null; render(false); return; }
    var kap = Object.keys(ui.vegen)[0]; if (kap == null) return;
    delete ui.vegen[kap];
    VB = JSON.parse(JSON.stringify(VB)); VB.sok = VB.sok || {}; delete VB.sok[kap];
    sparaVB(); visaNotis('Sökningen avbröts. Förslagen från den sparas inte.'); render(false);
  }
  // Avsnittet (BESLUT 2026-12-22, variant A): huvudkortet, sedan flikar som Pluggvyn. Den valda fliken minns per avsnitt
  // under besöket, så tillbaka från en uppgift landar på Räkna. Data om flikarna: L.avsnittFlikar.
  ui.aflik = {};
  var AFLIKTIPS = { las: 'Bokens sidor, satser och exempel', titta: 'Videor till avsnittet', rakna: 'Avsnittets uppgifter', tenta: 'Så prövas avsnittet på tentan', fraga: 'Chatten om avsnittet' };
  function avsnittFlikarna(a) { return L.avsnittFlikar(I, a.nr, { sok: !!videoSokRad(a), olast: L.avsnittOlast(I, BYGG, a.nr) }); }
  function aktivFlik(a) { var fl = avsnittFlikarna(a), v = ui.aflik[a.nr]; return fl.some(function (x) { return x.id === v; }) ? v : fl[0].id; }
  function flikRubrik(ikon, text, kl) { return '<div class="sh"><span class="ib' + (kl ? ' ' + kl : '') + '">' + pik(ikon) + '</span><h2>' + text + '</h2></div>'; }
  function delRubrik(text, under) { return '<h3 class="delrub">' + text + (under ? ' <span>' + under + '</span>' : '') + '</h3>'; }
  function rutnat(l, kl) { return '<div class="rutnat' + (kl ? ' ' + kl : '') + '">' + l.join('') + '</div>'; }
  function avsnittHuvud(a) {
    var s = L.statusFor(ST, a.nr), up = I.uppgifterIAvsnitt(a.nr), r = L.kartaRad(D, a.nr), t = L.avsnittTenta(I, a.nr, new Date()).tentor;
    var losta = up.filter(function (u) { return L.lost(ST, u.nr); }).length;
    var chips = (up.length ? '<span class="mc g">' + pik('ova') + '<span><b>' + losta + '</b> av ' + up.length + (up.length === 1 ? ' uppgift löst' : ' uppgifter lösta') + '</span></span>' : '') +
      (t ? '<span class="mc o">' + pik('tenta') + '<span>Behövdes på <b>' + t + '</b> av ' + I.tentor.length + (I.tentor.length === 1 ? ' tenta' : ' tentor') + '</span></span>' : '');
    var steg = function (namn, l) { return l.length ? '<div class="vagruta"><span class="vagnamn">' + namn + '</span><div class="rad">' + l.map(function (nr) { return '<a class="avschip" href="#a-' + esc(nr) + '"><b>' + esc(nr) + '</b>' + (I.avsnitt[nr] ? '<span>' + esc(I.avsnitt[nr].titel) + '</span>' : '') + '</a>'; }).join('') + '</div></div>' : ''; };
    var fran = r ? steg('Bygger på', r.byggerPa) : '', till = r ? steg('Används i', r.anvandsI) : '';
    return '<header class="kort pvhuvud avshuvud"><div class="pvtop"><a class="pill" href="#kap-' + esc(a.kapitel.nr) + '">← Kapitel ' + esc(a.kapitel.nr) + ' · ' + esc(a.kapitel.titel) + '</a><div class="status" role="group" aria-label="Hur det går" data-tur="statusval">' +
      ['ej', 'osaker', 'kan'].map(function (x) { return '<button type="button" data-status="' + x + '" aria-pressed="' + (s === x) + '">' + L.STATUS[x] + '</button>'; }).join('') + '</div></div>' +
      '<h1>' + esc(a.nr) + ' ' + esc(a.titel) + '</h1>' + (r && r.forklaring ? '<p class="avsom">' + f(r.forklaring) + '</p>' : '') + (chips ? '<div class="mchips">' + chips + '</div>' : '') +
      (fran || till ? '<div class="vag' + (fran && till ? '' : ' ensam') + '">' + fran + (fran && till ? pik('pil') : '') + till + '</div>' : '') + '</header>';
  }
  function avsnittLas(a) {
    var rutor = I.rutorI(a.nr), ex = rutor.filter(function (r) { return r.typ === 'Exempel'; }), karn = rutor.filter(function (r) { return r.typ !== 'Exempel'; });
    var kort = function (l, ex) { return '<div class="lasf">' + l.map(function (r) { return lasKort(r, ex); }).join('') + '</div>'; };
    return flikRubrik('las', 'Läs') +
      (a.sidor ? '<div class="lashela"><span><b>Hela avsnittet</b><span class="dampad">Kursboken ' + sidor(a.sidor) + '</span></span>' + (I.harSida(a.sidor[0]) ? '<button type="button" class="knapp prim" data-sida="' + esc(a.sidor[0]) + '"' + posAttr(a.pos) + '>Öppna boken</button>' : '') + '</div>' : '') +
      (karn.length ? delRubrik('Definitioner och satser') + kort(karn) : '') + (ex.length ? delRubrik('Exempel') + kort(ex, true) : '');
  }
  function avsnittTitta(a) {
    var vids = L.videorFor(I, a.nr), vf = forslagRader(a.nr);
    return flikRubrik('titta', 'Titta') + (vids.length ? vids.map(function (x) { return videoKort(x); }).join('') : vf ? '' :
      '<p class="dampad">' + (L.tomtSkal(I, a.nr) ? 'Ingen passande video hittades. ' + esc(L.tomtSkal(I, a.nr)) : 'Inga videor kopplade till avsnittet.') + '</p>') + vf + videoSokRad(a);
  }
  function avsnittRakna(a, olast) {
    var h = flikRubrik('ova', 'Räkna', 'g'), r = L.avsnittRakna(I, a.nr);
    var rutor = function (l) { return l.map(function (u) { return ruta(u.nr, u.nr, '#u-' + u.nr, olast ? 'olast' : ''); }); };
    if (!r.grupper.length) {
      var nasta = I.avsnittOrdning.slice(I.avsnittOrdning.indexOf(a.nr) + 1).filter(function (n) { return I.uppgifterIAvsnitt(n).length; })[0];
      return h + '<p class="dampad">Avsnittet har inga egna uppgifter. Läs det ändå' + (nasta ? ' – det används i ' + '<a href="#a-' + esc(nasta) + '">' + esc(nasta) + '</a>.' : '.') + '</p>';
    }
    if (r.borja.length) h += delRubrik('Börja med de här', 'övar tentametoden ' + r.metoder.map(function (id) { return '<a href="#k-' + esc(id) + '">' + esc(id) + '</a>'; }).join(' och ')) + rutnat(rutor(r.borja), 'forst');
    return h + r.grupper.map(function (g) { return (r.borja.length || r.grupper.length > 1 || g.namn !== 'Boken' ? delRubrik(esc(g.namn)) : '') + rutnat(rutor(g.uppgifter)); }).join('');
  }
  function avsnittTenta(a, olast) {
    var t = L.avsnittTenta(I, a.nr, new Date()), h = flikRubrik('tenta', 'På tentan', 'o');
    if (!t.metoder.length && !t.uppgifter.length) return h + '<p class="dampad">' + (olast ? 'Innehållet kommer när avsnittet är byggt.' : 'Ingen uppgift på de inlästa tentorna är kopplad till avsnittet.') + '</p>';
    h += '<p class="dampad">Så prövas avsnitt ' + esc(a.nr) + ' på tentan: ' + (t.metoder.length && t.uppgifter.length ? 'metoderna att kunna, och uppgifter från gamla tentor där avsnittet behövs.' : t.metoder.length ? 'metoderna att kunna.' : 'uppgifter från gamla tentor där avsnittet behövs.') + '</p>';
    if (t.metoder.length) h += delRubrik('Metoder att kunna') + t.metoder.map(function (m) {
      return '<div class="metk' + (m.egen ? ' egen' : '') + '"><div><b>' + f(m.o.namn) + '</b>' + (m.antal ? '<span class="liten dampad">Kom på ' + m.antal + ' av ' + I.tentor.length + (I.tentor.length === 1 ? ' tenta' : ' tentor') + '</span>' : '') + '</div><a class="knapp ' + (m.egen ? 'prim' : 'sek') + ' liten" href="#k-' + esc(m.o.id) + '">Plugga ' + esc(m.o.id) + '</a></div>';
    }).join('');
    if (t.uppgifter.length) h += delRubrik('Uppgifter från gamla tentor', t.uppgifter.filter(function (x) { return L.lost(ST, x.nyckel); }).length + ' av ' + t.uppgifter.length + ' lösta') +
      rutnat(t.uppgifter.map(function (x) { return ruta(x.tenta + ' · uppgift ' + x.nr, x.nyckel, '#' + x.nyckel); }), 'tentor');
    return h;
  }
  function renderAvsnitt() {
    var a = I.avsnitt[vy.nr];
    if (!a) return '<div class="tom">Avsnittet finns inte.</div>';
    var aOlast = L.avsnittOlast(I, BYGG, a.nr), fl = avsnittFlikarna(a), vald = aktivFlik(a), h = avsnittHuvud(a);
    if (aOlast) {
      var pa = byggPost('avsnitt', a.nr), pk = byggPost('kapitel', a.kapitel.nr), ia = L.koId(pa), ik = L.koId(pk), b = ui.bygg || {};
      var la = L.knappLage(I, BYGG, KO, pa), ka_ = b[ik] === 'bekrafta' ? '' : byggKnapp(pa, 'Bygg avsnitt ' + a.nr + ' nu');
      var kb = (b[ia] || !/^(bygg|ko)$/.test(la || '')) ? '' : byggKnapp(pk, 'Hela kapitel ' + a.kapitel.nr);
      h += '<div class="inlastruta"><b>Avsnittet är inte inläst än.</b><span class="dampad">Boksidorna fungerar redan. Uppgifternas text, tentornas svar och videoförslagen kommer när avsnittet är byggt.</span>' + byggRad([ka_, kb]) + '</div>';
    }
    if (a.extra) h += '<div class="varning">Extra-avsnitt: tas inte upp i kursplanen eller läsanvisningen. Kan hoppas över.</div>';
    // Bara Fråga finns (kurs utan bok, videor, uppgifter och tentor): ingen flikrad med en enda flik.
    if (fl.length > 1) h += '<div class="seg" role="tablist" aria-label="Del av avsnittet">' + fl.map(function (x) {
      return '<button type="button" role="tab" id="aflik-' + x.id + '" data-aflik="' + x.id + '" aria-controls="avspanel" aria-selected="' + (x.id === vald) + '" title="' + AFLIKTIPS[x.id] + '">' + pik({ rakna: 'ova' }[x.id] || x.id) + '<span>' + x.namn + '</span>' + (x.visa === null ? '' : '<span class="n">' + x.visa + '</span>') + '</button>';
    }).join('') + '</div>';
    return '<div class="pluggvy avsnittvy">' + h + '<section class="kort" id="avspanel" data-tur="' + vald + '"' + (fl.length > 1 ? ' role="tabpanel" aria-labelledby="aflik-' + vald + '"' : '') + '>' +
      (vald === 'las' ? avsnittLas(a) : vald === 'titta' ? avsnittTitta(a) : vald === 'rakna' ? avsnittRakna(a, aOlast) : vald === 'tenta' ? avsnittTenta(a, aOlast) :
        flikRubrik('fraga', 'Fråga om avsnittet') + '<div id="chatt" class="chatt"></div>') + '</section></div>';
  }

  /* ---------- Uppgiftsvy (bokens uppgift eller tentauppgift) ---------- */
  function bokbild(src, alt, sida, pos) {
    return '<button type="button" class="bokbild"' + (sida ? ' data-sida="' + esc(sida) + '"' : ' data-bild="' + esc(src) + '"') + posAttr(pos) + ' aria-label="Visa större: ' + esc(alt) + '"><span class="bbinre"><img src="' + esc(src) + '" alt="' + esc(alt) + '">' + (pos ? '<span class="markering" aria-hidden="true"></span>' : '') + '</span></button>';
  }
  // Bokens sida i uppgiftsvyn: flytta bilden så att uppgiften syns och markera den.
  // Rullning och markering visas en gång per uppgift och vy (uppgiften eller facit). Ritas sidan om, eller
  // växlar man tillbaka, står bilden redan rätt utan ny animation (DESIGN.md 4).
  var placerade = {};
  function placeraBokbilder() {
    Array.prototype.forEach.call(mainEl.querySelectorAll('.bokbild[data-pos]'), function (b) {
      var p = lasPos(b), img = b.querySelector('img'), inre = b.querySelector('.bbinre'), m = b.querySelector('.markering');
      var ruta = b.closest('[data-plats]'), plats = ruta && ruta.getAttribute('data-plats');
      if (plats && placerade[plats]) b.classList.add('still');
      if (plats) placerade[plats] = true;
      function satt() {
        var H = img.offsetHeight, ram = b.clientHeight; if (!H) return;
        inre.style.transform = 'translateY(' + (-Math.max(0, Math.min(H - ram, p.y * H - 40))) + 'px)';
        m.style.top = (p.y * 100) + '%'; m.style.height = (p.h * 100) + '%';
      }
      if (img.complete) satt(); else img.addEventListener('load', satt, { once: true });
    });
  }
  function grannNav(g, hash) {
    if (!g.fore && !g.efter) return '';
    return '<nav class="grannar" data-tur="grannar" aria-label="Andra uppgifter">' + (g.fore ? '<a class="knapp sek liten" href="' + esc(hash(g.fore)) + '">← ' + esc(g.fore) + '</a>' : '') + (g.efter ? '<a class="knapp sek liten" href="' + esc(hash(g.efter)) + '">' + esc(g.efter) + ' →</a>' : '') + '</nav>';
  }
  var OLAST_TEXT = '<p class="liten dampad">Uppgiftens text visas när den är inläst. Räkna från boksidan nedan.</p>';
  // Uppgiftsvyn (DESIGN.md): bilden är uppgiften. Bok, blad och tenta ser likadana ut: Klar? i rubrikraden,
  // originalet med uppgiften markerad, växeln uppgift/facit, och chatten som fälls ut med en flik på kanten.
  function klarHtml(nyckel) {
    var l = L.lost(ST, nyckel), hjalp = L.hjalpTagen(ST, nyckel);
    return '<div class="klar" data-tur="klar" role="group" aria-label="Klar?">' +
      '<button type="button" class="knapp sek liten sj" data-lost="sjalv" aria-pressed="' + !!(l && !l.hjalp) + '">✓ Löst själv</button>' +
      '<button type="button" class="knapp sek liten hj' + (hjalp && !l ? ' foreslagen' : '') + '" data-lost="hjalp" aria-pressed="' + !!(l && l.hjalp) + '">◐ Löst med hjälp</button>' +
      (l ? '<button type="button" class="knapp sek liten" data-lost="ej">Ångra</button>' : '') + '</div>';
  }
  function bildruta(o) {
    // o: {plats, vaxel: [[etikett, aktiv, data]], src, alt, sida, pos}
    return '<div class="bildruta" data-tur="ubild" data-plats="' + esc(o.plats) + '">' +
      (o.vaxel ? '<div class="status" role="group" aria-label="Visa" data-tur="vaxel">' + o.vaxel.map(function (v) { return '<button type="button" data-uvy="' + v[2] + '" aria-pressed="' + v[1] + '">' + esc(v[0]) + '</button>'; }).join('') + '</div>' : '') +
      bokbild(o.src, o.alt, o.sida, o.pos) + '</div>';
  }
  function renderUppgift(info) {
    var olast = false, nyckel, rubrik, text, extra = '', tillbaka, stjNyckel, ruta_ = '', grann;
    var visaFacit = !!ui.facitBild;
    if (info.typ === 'tenta') {
      var x = I.tenta[L.tentaNyckel(info.tenta, info.nr)];
      if (!x) return '<div class="tom">Tentauppgiften finns inte.</div>';
      var org = x.t.original || {}, uo = x.u.orig, lo = x.u.losning_orig;
      var usrc = uo && (org.uppgift || [])[uo.sida - 1], lsrc = lo && (org.losning || [])[lo.sida - 1], tb = x.u.bild || {};
      // äldre format: färdiga utklipp per uppgift (bild.uppgift, bild.losning), utan position
      if (!usrc && tb.uppgift) { usrc = tb.uppgift; uo = { pos: null }; lsrc = tb.losning || null; lo = lsrc ? { pos: null } : null; }
      nyckel = x.nyckel; stjNyckel = 'tenta:' + nyckel; rubrik = 'Tenta ' + esc(x.tenta) + ' · uppgift ' + esc(x.nr) + (x.u.poang ? ' <span class="liten svag">' + esc(x.u.poang) + ' p</span>' : '');
      text = x.u.text; tillbaka = '<a href="#tentor">Gamla tentor</a>';
      grann = grannNav(L.tentaGrannar(I, x.tenta, x.nr), function (n) { return '#' + L.tentaNyckel(x.tenta, n); });
      if (usrc) {
        visaFacit = visaFacit && !!lsrc;
        ruta_ = bildruta({ plats: nyckel + (visaFacit ? '|l' : '|u'), src: visaFacit ? lsrc : usrc, alt: visaFacit ? 'Lösningen i originalet' : 'Tentauppgiften i originalet', pos: visaFacit ? lo.pos : uo.pos,
          vaxel: [['Uppgiften', !visaFacit, 'uppgift']].concat(lsrc ? [['Lösningen', visaFacit, 'facit']] : []) });
      }
      if (!usrc || !lsrc) extra = (x.u.losning || x.u.svar) ? '<details data-hjalp><summary>' + (x.u.egen_losning ? 'Visa lösning (egen, inte lärarens)' : 'Visa lösning') + '</summary><div style="display:flex;flex-direction:column;gap:8px">' + M.formatSvar(x.u.losning || '', { harSida: I.harSida }) + (x.u.svar ? '<div><b>Svar:</b> ' + f(x.u.svar) + '</div>' : '') + '</div></details>' : '';
    } else {
      var u = I.uppgifter[info.nr];
      if (!u) return '<div class="tom">Uppgiften finns inte.</div>';
      var a = I.avsnitt[u.avsnitt], fs = u.facit && u.facit.sida, harFacitSida = I.harSida(fs), ub = u.bild || {};
      visaFacit = visaFacit && harFacitSida;
      nyckel = u.nr; stjNyckel = 'uppgift:' + u.nr; rubrik = 'Uppgift ' + esc(u.nr) + (u.samling ? ' <span class="tagg">' + esc(u.samling) + '</span>' : ''); text = u.text;
      olast = !u.inlast;
      tillbaka = '<a href="#a-' + esc(u.avsnitt) + '">' + esc(u.avsnitt) + ' ' + esc(a ? a.titel : '') + '</a>';
      grann = grannNav(L.grannar(I, u.nr), function (n) { return '#u-' + n; });
      if (I.harSida(u.sida)) {
        var sd = visaFacit ? fs : u.sida;
        ruta_ = bildruta({ plats: nyckel + (visaFacit ? '|f' : '|u'), src: I.sidbilder[String(sd)], alt: 'Kursboken sida ' + sd, sida: sd, pos: visaFacit ? u.facit.pos : u.pos,
          vaxel: [['Uppgiften, s. ' + u.sida, !visaFacit, 'uppgift']].concat(harFacitSida ? [['Facit, s. ' + fs, visaFacit, 'facit']] : []) });
        if (u.bokfel && visaFacit) extra = '<div class="varning">Tryckfel i boken: ' + f(u.bokfel) + '</div>';
        if (!harFacitSida) extra = olast ? '' : (u.facit || u.svar) ? facitDetaljer(u, ub) : '<p class="liten svag">Boken har inget facit till uppgiften.</p>';
      } else if (ub.uppgift) {
        ruta_ = bildruta({ plats: nyckel + (visaFacit && ub.losning ? '|f' : '|u'), src: visaFacit && ub.losning ? ub.losning : ub.uppgift, alt: (visaFacit && ub.losning ? 'Lösningen i ' : 'Uppgiften i ') + (u.samling || 'originalet'),
          vaxel: ub.losning ? [['Uppgiften', !visaFacit, 'uppgift'], ['Lösningen', !!visaFacit, 'facit']] : null });
        if (!ub.losning) extra = (u.facit || u.svar) ? facitDetaljer(u, {}) : '<p class="liten svag">Uppgiften har inget facit.</p>';
      } else {
        extra = (u.facit || u.svar) ? facitDetaljer(u, {}) : '<p class="liten svag">' + (u.samling ? 'Uppgiften har inget facit.' : 'Boken har inget facit till uppgiften.') + '</p>';
        if (u.sida) extra = '<div>' + kallaKnapp({ sida: u.sida }) + '</div>' + extra;
      }
    }
    var l = L.lost(ST, nyckel), hjalp = L.hjalpTagen(ST, nyckel);
    // texten visas bara när det inte finns någon bild att räkna från
    var textHtml = ruta_ ? '' : '<div class="uppgtext" id="uppgtext">' + (olast ? OLAST_TEXT : f(text)) + '</div>';
    // samma knapp som Klar?, med en panelikon som visar att något öppnas eller stängs (DESIGN 5)
    var vaxla = function (visad) { return '<button type="button" class="knapp sek liten chattknapp" id="chattvaxla" data-tur="vaxlachatt" aria-expanded="' + visad + '" aria-controls="chatt">' + (visad ? IKON.chattut + 'Dölj chatten' : IKON.chattin + 'Visa chatten') + '</button>'; };
    return '<div class="rubrikrad"><div class="brod">' + tillbaka + '</div>' + grann + '</div>' +
      '<div class="delad' + (chattDold ? ' utanchatt' : '') + '"><div class="v"><section class="kort uppgkort">' +
      '<div class="uhuvud"><h1>' + rubrik + '</h1>' + stjarna(stjNyckel) + klarHtml(nyckel) + (chattDold ? vaxla(false) : '') + '</div>' +
      (hjalp && !l ? '<p class="liten hjalpnot">Hjälp användes här (chatt eller facit). Räkna den som löst med hjälp, eller gör om den senare utan hjälp.</p>' : '') +
      textHtml + ruta_ + '<div id="facitdel">' + extra + '</div></section></div>' +
      (chattDold ? '' : '<div class="h"><section class="kort chattkort" data-tur="uchatt"><div class="chatthuvud"><h2>Fråga om uppgiften</h2>' + vaxla(true) + '</div><div id="chatt" class="chatt"></div></section></div>') + '</div>';
  }
  function facitDetaljer(u, ub) {
    return '<details data-hjalp><summary>Visa facit</summary><div style="display:flex;flex-direction:column;gap:6px">' + (u.svar ? '<div><b>Svar:</b> ' + f(u.svar) + '</div>' : '') +
      (u.facit && u.facit.text && u.facit.text !== u.svar ? '<div>' + f(u.facit.text) + '</div>' : '') + (u.facit && u.facit.sida && !I.harSida(u.sida) ? kallaKnapp({ sida: u.facit.sida }) : '') +
      (u.bokfel ? '<div class="varning">Tryckfel i boken: ' + f(u.bokfel) + '</div>' : '') + (ub.losning ? bokbild(ub.losning, 'Lösningen i ' + (u.samling || 'originalet')) : '') + '</div></details>';
  }

  /* ---------- Bygget pågår: raden överst och påfyllning ur databasen ---------- */
  function byggradHtml() {
    var r = L.byggrad(BYGG, I, KO);
    if (!r) return '<div id="byggrad" hidden></div>';
    var nk = L.nastaKapitel(I, BYGG);
    return '<div class="byggrad" id="byggrad" role="status">' + (r.pagar ? '<span class="snurr" aria-hidden="true"></span>' : '') + '<span><b>' + esc(r.rubrik) + '</b> ' + esc(r.text) + (r.detalj ? ' <span class="liten">' + esc(r.detalj) + '</span>' : '') + '</span>' +
      (r.andel == null ? '' : '<span class="stapel2" aria-hidden="true"><i style="width:' + Math.round(r.andel * 100) + '%"></i></span>') + (KO && KO.pagar ? '' : byggRad([byggKnapp(byggPost('kapitel', nk), 'Bygg kapitel ' + nk + ' nu')])) + '</div>';
  }
  function visaNotis(t) { var e = document.createElement('div'); e.className = 'notis'; e.setAttribute('role', 'status'); e.textContent = t; document.body.appendChild(e); setTimeout(function () { e.remove(); }, 6000); }
  // Nytt innehåll medan portalen är öppen. Inget flyttar sig: en öppen uppgift som blir inläst får text,
  // facit och chatt på plats, utan att resten av sidan ritas om; andra vyer ritas om när ingen skriver.
  // Länken pekade på något som inte fanns i den första ritningen men är okänt först nu (innehållet inläst eller
  // databasen saknas): rita om, så att Start med raden visas (premium 13 dec, fynd 8).
  function nyOkand() { if (!vy.okand && L.slaUpp(I, L.lasHash(location.hash)).okand) render(false); }
  function fyllPaNu(docs) {
    var fore = vy.vy === 'uppgift' && I.uppgifter[vy.nr] ? I.uppgifter[vy.nr].inlast : null;
    senasteDocs = docs || []; D = L.fyllPa(D0, docs, VB.beslut || {}); I = L.index(D); SIX = L.sokIndex(I);
    var skriver = document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName);
    if (vy.vy === 'uppgift' && fore === false && I.uppgifter[vy.nr] && I.uppgifter[vy.nr].inlast) {
      var ny = document.createElement('div'); ny.innerHTML = renderUppgift({ typ: 'bok', nr: vy.nr });
      ['uppgtext', 'facitdel'].forEach(function (id) { var a = document.getElementById(id), b = ny.querySelector('#' + id); if (a && b) a.innerHTML = b.innerHTML; });
      ritaChatt(); visaNotis('Uppgiften är inläst. Chatten är inkopplad.');
    } else if (!skriver && !/^(uppgift|tenta)$/.test(vy.vy)) { var y = window.scrollY; render(false); window.scrollTo(0, y); return; }
    renderMeny(); uppdateraByggrad(); kollaVsok(); ritaVsokRuta();
  }
  function uppdateraByggrad() { var a = document.getElementById('byggrad'); if (!a) return; var t = document.createElement('div'); t.innerHTML = byggradHtml(); a.replaceWith(t.firstChild); }

  /* ---------- Sök ---------- */
  function renderSok() {
    return '<header><h1>Sök</h1></header><div class="sok"><label for="sokfalt" class="liten dampad">Avsnitt, metoder, satser, uppgifter, tentor, videor' + (D.kurstext ? ' och kursbokens text' : '') + '</label><input id="sokfalt" type="search" autocomplete="off" value="' + esc(ui.sokQ) + '" placeholder="Sök i kursen"></div><div id="sokres" style="display:flex;flex-direction:column;gap:12px">' + sokRes() + '</div>';
  }
  function sokRes() {
    if (!ui.sokQ.trim()) return '';
    var g = L.sok(SIX, ui.sokQ, 8);
    if (!g.length) return '<div class="tom">Inga träffar på "' + esc(ui.sokQ) + '".</div>';
    return g.map(function (x) {
      return '<section class="kort sokgrupp"><div class="rubrikrad"><h3>' + esc(x.rubrik) + '</h3><span class="liten svag">' + x.antal + '</span></div><ul>' + x.traffar.map(function (t) {
        if (x.typ !== 'text') return '<li><a href="' + esc(t.hash) + '">' + f(t.titel) + '</a></li>';
        var inre = '<b>' + esc(t.titel) + '</b><span class="utdrag">' + f(t.utdrag) + '</span>';
        return '<li>' + (I.harSida(t.sida) ? '<button type="button" class="sokbok" data-sida="' + esc(t.sida) + '">' + inre + '</button>' : '<a class="sokbok" href="' + esc(t.hash) + '">' + inre + '</a>') + '</li>';
      }).join('') + '</ul></section>';
    }).join('');
  }

  /* ---------- Chatten ---------- */
  var chatt = { nyckel: null, meddelanden: [], svarar: false, strom: '', abort: null };
  function chattFor() {
    if (vy.vy === 'uppgift' && I.uppgifter[vy.nr]) return { nyckel: 'u-' + vy.nr, lost: vy.nr, info: { typ: 'bok', nr: vy.nr }, uppg: true, avsnitt: I.uppgifter[vy.nr].avsnitt };
    var tx = vy.vy === 'tenta' && I.tenta[L.tentaNyckel(vy.tenta, vy.nr)];
    if (tx) return { nyckel: tx.nyckel, lost: tx.nyckel, info: { typ: 'tenta', tenta: vy.tenta, nr: vy.nr }, uppg: true, avsnitt: (tx.u.avsnitt || [])[0] };
    if (vy.vy === 'avsnitt' && I.avsnitt[vy.nr]) return { nyckel: 'a-' + vy.nr, nr: vy.nr, uppg: false, avsnitt: vy.nr };
    return null;
  }
  // Det sparade samtalet. Det läggs före det som hunnit skrivas, och ett samtal sparas aldrig innan det gamla är inläst.
  function hamtaSamtal(ch) {
    if (ch.last) return Promise.resolve();
    if (!ch.hamtar) ch.hamtar = db.doc('samtal/' + ch.nyckel).get().then(function (s) {
      ch.hamtar = null;
      if (ch.last) return;
      if (s.metadata && s.metadata.fromCache) throw new Error('inte bekräftat av databasen');
      var d = s.exists && s.data(); ch.last = true;
      if (d && d.meddelanden && d.meddelanden.length) { ch.meddelanden = d.meddelanden.concat(ch.meddelanden); if (chatt === ch) ritaChatt(); }
    }).catch(function (e) { ch.hamtar = null; throw e; });
    return ch.hamtar;
  }
  function sparaSamtal(ch) {
    if (!db) return;
    hamtaSamtal(ch).then(function () { return db.doc('samtal/' + ch.nyckel).set(L.samtalDok(ch.meddelanden, new Date().toISOString())); })
      .catch(function () { visaFel('Samtalet kunde inte sparas.'); });
  }
  function startaChatt() {
    var c = chattFor(), el = document.getElementById('chatt');
    if (!c || !el) return;
    if (chatt.nyckel !== c.nyckel) {
      chatt = { nyckel: c.nyckel, meddelanden: [], svarar: false, strom: '', abort: null, utkast: '', last: false, hamtar: null };
    }
    // Databasen kan svara först efter att vyn ritats (portalen öppnad direkt på en uppgift): hämtas då härifrån igen.
    if (db && !chatt.last && !chatt.hamtar) hamtaSamtal(chatt).catch(function () { /* prövas igen före sparningen */ });
    ritaChatt();
  }
  function ritaChatt() {
    var c = chattFor(), el = document.getElementById('chatt');
    if (!c || !el) return;
    if (c.info && c.info.typ === 'bok' && I.uppgifter[c.info.nr] && !I.uppgifter[c.info.nr].inlast) { el.innerHTML = '<div class="vantchatt"><span class="lasesin">Läses in</span><span>Hjälpen kopplas in när uppgiften är inläst. Boksidan och facit fungerar redan.</span></div>'; return; }
    if (!sampleFn) { el.innerHTML = '<p class="dampad liten">' + (dbLage === 'laddar' ? 'Ansluter …' : 'Chatten fungerar när sidan är öppen i Claude.') + '</p>'; return; }
    var vl = L.videoLista(I, c.avsnitt);
    var igen = !chatt.svarar && L.forsokIgen(chatt.meddelanden), sist = chatt.meddelanden.length - 1;
    var h = '<div class="bubblor" id="bubblor" aria-live="polite">' + chatt.meddelanden.map(function (m, i) { return '<div class="bubbla ' + (m.role === 'user' ? 'user' : 'assistant') + '">' + (m.role === 'user' ? '<p>' + esc(m.content) + '</p>' : M.formatSvar(m.content, { harSida: I.harSida }) + kallorHtml(m.content, vl)) + (igen && i === sist ? '<button type="button" class="chip" data-chattigen>Försök igen</button>' : '') + '</div>'; }).join('');
    if (chatt.svarar) h += '<div class="bubbla assistant">' + (chatt.strom ? M.formatSvar(M.utanOppenMatte(chatt.strom), { harSida: I.harSida }) : '<p class="svag">Tänker …</p>') + '</div>';
    h += '</div>';
    var knappar = [], kvar = L.fragorKvar(ST, idag()), slut = !kvar && !chatt.svarar;
    if (slut) { /* inga färdiga frågor när dagens är slut */ } else if (c.uppg) {
      if (INST.ledtrad !== false) knappar.push('<button type="button" class="chip" data-chattsnabb="ledtrad">Ledtråd</button>');
      knappar.push('<button type="button" class="chip" data-chattsnabb="losning">Visa lösningsförslag</button>');
    } else if (!chatt.meddelanden.length) {
      var r = I.rutorI(c.nr)[0];
      knappar.push('<button type="button" class="chip" data-chattfraga="' + esc(r ? 'Förklara ' + r.typ + ' ' + r.nr + ' med ett enkelt exempel' : 'Vad är det viktigaste i avsnittet?') + '">' + esc(r ? 'Förklara ' + r.typ + ' ' + r.nr : 'Det viktigaste') + '</button>');
      knappar.push('<button type="button" class="chip" data-chattfraga="Vilka misstag är vanliga i det här avsnittet?">Vanliga misstag</button>');
    }
    if (chatt.meddelanden.length && !chatt.svarar) knappar.push('<button type="button" class="chip" data-chattrensa>Börja om</button>');
    // Uppgiftschattens platshållare är lång: rutans höjd vid smal skrivrad sätts i mall.html (@container skriv). Ändras texten, kör tests/ui/rullning.js.
    h += (knappar.length ? '<div class="forslag">' + knappar.join('') + '</div>' : '') + (slut ? '<div class="varning fragslut">Dagens ' + L.FRAGOR_PER_DAG + ' frågor i kursen är använda. I morgon finns ' + L.FRAGOR_PER_DAG + ' nya. <button type="button" class="lank" data-merfragor>Ge ' + L.FRAGOR_EXTRA + ' till idag</button></div>' :
      '<form class="skriv" id="chattform"><label for="chattfalt" class="liten" style="position:absolute;left:-9999px">Skriv en fråga</label><textarea id="chattfalt" rows="2"' + (c.uppg ? ' class="uppg"' : '') + ' placeholder="' + (c.uppg ? 'Fråga om uppgiften, eller skriv hur du har räknat' : 'Fråga om avsnittet') + '"' + (chatt.svarar ? ' disabled' : '') + '>' + esc(chatt.utkast || '') + '</textarea>' +
      (chatt.svarar ? '<button type="button" class="knapp sek" id="chattstopp">Stoppa</button>' : '<button type="submit" class="knapp prim">Skicka</button>') + '</form>') +
      '<p class="ainot">' + (kvar && kvar <= 10 ? '<b>' + kvar + (kvar === 1 ? ' fråga' : ' frågor') + ' kvar idag.</b> ' : '') + 'Svaren skrivs av AI och kan vara fel. Kontrollera mot ' + (c.uppg ? 'facit' : 'kursboken') + '.</p>';
    el.innerHTML = h;
    var b = document.getElementById('bubblor'); if (b) b.scrollTop = b.scrollHeight;
  }
  // Raden "I svaret": knappar till sidorna och videorna som svaret hänvisar till.
  function kallorHtml(text, vl) {
    var k = L.kallor(I, text, vl);
    if (!k.length) return '';
    return '<div class="kallrad"><span class="kl">I svaret</span>' + k.map(function (x) {
      return x.typ === 'sida' ? '<button type="button" class="kallchip" data-sida="' + esc(x.sida) + '">s. ' + esc(x.sida) + '</button>' :
        '<a class="kallchip" href="' + esc(L.ytLank(x.id, x.tid)) + '" target="_blank" rel="noopener">▶ ' + esc(x.titel) + (x.tid ? ' · ' + esc(x.tid) : '') + '</a>';
    }).join('') + '</div>';
  }
  // Påminnelsen vid Klar? utan att rita om sidan (en öppen lösning ska förbli öppen).
  function visaHjalpNot() {
    var c = chattFor(), k = document.querySelector('.klar');
    if (!c || !k || L.lost(ST, c.lost) || document.querySelector('.hjalpnot')) return;
    var p = document.createElement('p'); p.className = 'liten hjalpnot'; p.textContent = 'Hjälp användes här (chatt eller facit). Räkna den som löst med hjälp, eller gör om den senare utan hjälp.';
    var huv = k.closest('.uhuvud') || k; huv.parentNode.insertBefore(p, huv.nextSibling);
    var hj = k.querySelector('.hj'); if (hj) hj.classList.add('foreslagen');
  }
  // I uppgiftsvyn ritas bara Klar?, stjärnan och hjälpraden om när statusen ändras. Bilden och chatten
  // står kvar, så att rullningen och markeringen inte spelas en gång till (DESIGN.md 4).
  // Kvittensen under rubrikraden (BESLUT 2026-12-10): vad som sparades och dagens antal. ny = klicket på Klar?;
  // utan ny (stjärnan, en databasändring) står raden kvar så länge uppgiften är löst. Ångra tar bort den.
  function ritaKvittens(c, ny) {
    var gammal = document.querySelector('.kvittens'), l = L.lost(ST, c.lost), huv = document.querySelector('.uhuvud');
    if (!l || !huv) { if (gammal) gammal.remove(); return; }
    if (!ny) return;
    var k = gammal;
    if (!k) { k = document.createElement('div'); k.setAttribute('role', 'status'); huv.parentNode.insertBefore(k, huv.nextSibling); }
    k.className = 'kvittens' + (l.hjalp ? ' hj' : '');
    var fyll = function () {
      fyllKvittens(k, l);
      if (lugn()) { k.classList.add('syns'); return; }
      void k.offsetWidth; requestAnimationFrame(function () { k.classList.add('syns'); });
    };
    // En ny statusrad fylls efter att den satts in, så att skärmläsare läser upp den.
    if (gammal) fyll(); else requestAnimationFrame(fyll);
  }
  // Kvittensens innehåll: variant B när statusen är sparad, annars Inte sparad med Försök igen.
  function fyllKvittens(k, l) {
    var ej = !!sparFel || (!statusLast && dbLage !== 'saknas'), igen = sparFel || statusAvbrott;
    k.classList.toggle('ejsparad', ej);
    if (ej) { k.innerHTML = '<span class="bock" aria-hidden="true">!</span><span>' + esc(L.kvittensEjSparad(l.hjalp)) + '</span>' + (igen ? ' <button type="button" class="lank" data-sparigen>Försök igen</button>' : ''); return; }
    var t = L.kvittensText(l.hjalp, L.lostaIdag(ST, idag()));
    k.innerHTML = '<span class="bock" aria-hidden="true">' + (l.hjalp ? '◐' : '✓') + '</span><span>' + esc(t[0]) + ' <span class="d">' + esc(t[1]) + '</span></span><i aria-hidden="true"></i>';
    // Knappen Försök igen försvinner när sparningen lyckas: fokus till den valda Klar?-knappen.
    var vald = sparIgenFokus && document.querySelector('.uhuvud .klar [aria-pressed="true"]'); sparIgenFokus = false; if (vald) vald.focus();
  }
  // När sparningen misslyckas eller lyckas: en kvittens som syns byter läge. En ny kvittens är tom tills nästa bildruta
  // och fylls då av ritaKvittens, så den hoppas över här.
  function kvittensLage() {
    var k = document.querySelector('.kvittens'), c = chattFor(), l = c && L.lost(ST, c.lost);
    if (k && l && k.innerHTML) fyllKvittens(k, l);
  }
  function uppdateraUppgiftsstatus(ny) {
    var c = chattFor(), k = document.querySelector('.uhuvud .klar');
    if (!c || !k) return false;
    ritaKvittens(c, ny);
    // Klar? ritas om: knappen som hade fokus får det igen.
    var fl = k.contains(document.activeElement) && document.activeElement.getAttribute('data-lost');
    var d = document.createElement('div'); d.innerHTML = klarHtml(c.lost); k.replaceWith(d.firstChild);
    var fk = fl && document.querySelector('.uhuvud .klar [data-lost="' + fl + '"]'); if (fk) fk.focus();
    var st = document.querySelector('.uhuvud .stj'); if (st) { var d2 = document.createElement('div'); d2.innerHTML = stjarna(st.getAttribute('data-stj')); st.replaceWith(d2.firstChild); }
    var l = L.lost(ST, c.lost), hj = L.hjalpTagen(ST, c.lost), not = document.querySelector('.hjalpnot');
    if (hj && !l) visaHjalpNot(); else if (not) not.remove();
    return true;
  }
  function markeraHjalp() {
    var c = chattFor(); if (!c || !c.uppg || L.hjalpTagen(ST, c.lost)) return;
    var dag = idag(); andraST(function (st) { return L.markeraHjalp(st, c.lost, dag); }, true);
  }
  function skicka(text) {
    var c = chattFor(); text = String(text || '').trim();
    if (!c || !text || chatt.svarar || !sampleFn) return;
    if (!L.fragorKvar(ST, idag())) { ritaChatt(); return; }
    var fragDag = idag(), rakna = function () { andraST(function (st) { return L.raknaFraga(st, fragDag); }, true); };
    // hjälp räknas först när ett svar har visats (Adam 2026-12-13; före: redan när frågan skickades)
    var hjalpVisad = function () { if (c.uppg && chatt.nyckel === nyckel) { markeraHjalp(); visaHjalpNot(); } };
    var historik = chatt.meddelanden.slice();
    var tur = c.uppg ? L.uppgiftsFraga(I, c.info, historik, text) : L.avsnittsFraga(I, c.nr, historik, text);
    chatt.meddelanden.push({ role: 'user', content: text }); chatt.utkast = ''; chatt.svarar = true; chatt.strom = '';
    var nyckel = chatt.nyckel; chatt.abort = new AbortController();
    ljud('mjuk'); ritaChatt();
    sampleFn(tur, { signal: chatt.abort.signal, cache: false, onText: function (x) { if (chatt.nyckel !== nyckel) return; chatt.strom = x.text; var sista = document.querySelector('#bubblor .bubbla:last-child'); if (sista) { sista.innerHTML = M.formatSvar(M.utanOppenMatte(x.text), { harSida: I.harSida }); var bb = document.getElementById('bubblor'); bb.scrollTop = bb.scrollHeight; } } })
      .then(function (r) { rakna(); if (chatt.nyckel !== nyckel) return; chatt.meddelanden.push({ role: 'assistant', content: r.text }); hjalpVisad(); })
      .catch(function (e) {
        if (e && e.text) rakna();
        if (chatt.nyckel !== nyckel) return;
        if (e && e.text) { chatt.meddelanden.push({ role: 'assistant', content: e.text }); hjalpVisad(); }
        else if (!(e && e.code === 'cancelled')) chatt.meddelanden.push({ role: 'assistant', content: e && e.code === 'rate_limited' ? L.CHATTGRANS : L.CHATTFEL });
        else chatt.meddelanden.pop();
      })
      .then(function () {
        if (chatt.nyckel !== nyckel) return;
        chatt.svarar = false; chatt.strom = ''; chatt.abort = null; ritaChatt();
        sparaSamtal(chatt);
      });
  }

  /* ---------- Sidvisaren ---------- */
  var visare = document.getElementById('visare'), visadSida = null, foreVisare = null;
  function oppnaSida(n, pos) {
    n = Number(n); if (!I.harSida(n)) return;
    if (visare.hidden) foreVisare = document.activeElement;
    visadSida = n;
    var i = I.sidor.indexOf(n), fore = I.sidor[i - 1], efter = I.sidor[i + 1], r = I.rutorPaSida(n);
    visare.innerHTML = '<div class="vram"><div class="vhuv"><b>Kursboken, s. ' + n + '</b><div class="rad">' + (fore != null ? '<button type="button" class="knapp sek liten" data-sida="' + fore + '" aria-label="Föregående sida">← s. ' + fore + '</button>' : '') + (efter != null ? '<button type="button" class="knapp sek liten" data-sida="' + efter + '" aria-label="Nästa sida">s. ' + efter + ' →</button>' : '') +
      stjarna('sida:' + n) + '<button type="button" class="knapp sek liten" id="stangvisare">Stäng</button></div></div>' +
      (r.length ? '<div class="liten dampad" style="padding:6px 14px">' + r.map(function (x) { return esc(x.typ + ' ' + x.nr + (x.namn ? ' · ' + x.namn : '')); }).join(' · ') + '</div>' : '') +
      '<div class="vbild"><div class="vsida"><img src="' + esc(I.sidbilder[String(n)]) + '" alt="Kursboken sida ' + n + '">' + (pos ? '<span class="markering" style="top:' + pos.y * 100 + '%;height:' + pos.h * 100 + '%" aria-hidden="true"></span>' : '') + '</div></div></div>';
    visare.hidden = false;
    if (pos) {
      var vb = visare.querySelector('.vbild'), im = visare.querySelector('.vsida img');
      var ga = function () { var mal = Math.max(0, pos.y * im.offsetHeight - 48); if (vb.scrollTo && !lugn()) vb.scrollTo({ top: mal, behavior: 'smooth' }); else vb.scrollTop = mal; };
      if (im.complete) setTimeout(ga, 30); else im.addEventListener('load', function () { setTimeout(ga, 30); }, { once: true });
    }
    var s = document.getElementById('stangvisare'); if (s) s.focus();
  }
  function oppnaBild(src) {
    if (visare.hidden) foreVisare = document.activeElement;
    visadSida = null;
    visare.innerHTML = '<div class="vram"><div class="vhuv"><b>Originalet</b><div class="rad"><button type="button" class="knapp sek liten" id="stangvisare">Stäng</button></div></div><div class="vbild"><img src="' + esc(src) + '" alt="Originalet"></div></div>';
    visare.hidden = false;
    document.getElementById('stangvisare').focus();
  }
  function stangSida() { visare.hidden = true; visadSida = null; if (foreVisare && foreVisare.focus) foreVisare.focus(); }
  visare.addEventListener('click', function (e) { if (e.target === visare) stangSida(); });

  /* ---------- Rundtur ("?" uppe till höger, som i Linjär algebra I) ---------- */
  var TUR = {
    start: [
      { sel: '[data-tur="fortsatt"]', rubrik: 'Fortsätt', text: 'Tar dig till det du höll på med senast, eller till där kursen börjar.' },
      { sel: '[data-tur="repetera"]', rubrik: 'Att repetera', text: 'Avsnitt du har markerat som osäkra. Bra att beta av inför tentan.' },
      { sel: '[data-tur="overblick"]', rubrik: 'Uppgifter – gjort och inte gjort', text: 'Alla uppgifter, kapitel för kapitel. Grön = löst själv, orange = löst med hjälp. Tryck på en rad för att se uppgifterna.' },
      { sel: '[data-tur="filter"]', rubrik: 'Filter', text: 'Visa bara det som inte är gjort, det du ska göra om utan hjälp, tentorna eller det du har stjärnmärkt.' },
      { sel: '[data-tur="meny"]', rubrik: 'Menyn', text: 'Kursens kapitel och avsnitt. Pilen vid ett kapitel visar avsnitten, och pricken visar hur det går: grön = kan det, orange = osäker.' },
      { sel: '[data-tur="menyknapp"]', rubrik: 'Fäll in menyn', text: 'Ger sidan mer plats, till exempel när du räknar en uppgift. Knappen sitter alltid mitt på menyns kant.' },
      { sel: '[data-tur="sok"]', rubrik: 'Sök', text: 'Hitta ett avsnitt, en sats, en uppgift eller ett ställe i boken. Tryck / eller Cmd+K var som helst.' }
    ],
    uppgift: [
      { sel: '[data-tur="ubild"]', rubrik: 'Uppgiften', text: 'Uppgiften som den står i originalet, markerad på sidan. Räkna på papper. Tryck på bilden för att se hela sidan.' },
      { sel: '[data-tur="vaxel"]', rubrik: 'Uppgiften och facit', text: 'Växla till facit när du är klar, eller om du kör fast på riktigt. Facit räknas som hjälp.' },
      { sel: '[data-tur="klar"]', rubrik: 'Klar?', text: 'Markera om du löste uppgiften själv eller med hjälp. Det syns i översikten på Start.' },
      { sel: '[data-tur="uchatt"]', rubrik: 'Chatten', text: 'Fråga om uppgiften eller skriv hur du har räknat. Ledtråd och lösningsförslag räknas som hjälp. Samtalet sparas.' },
      { sel: '[data-tur="vaxlachatt"]', rubrik: 'Visa och dölj chatten', text: 'Dölj chatten för att bara se uppgiften. Samma knapp tar fram den igen. Valet sparas.' },
      { sel: '[data-tur="grannar"]', rubrik: 'Fler uppgifter', text: 'Gå till föregående eller nästa uppgift.' }
    ],
    avsnitt: [
      { sel: '[data-tur="statusval"]', rubrik: 'Hur det går', text: 'Välj själv: Ej påbörjat, Osäker eller Kan det. Det syns i menyn och på Start.' },
      { sel: '[data-aflik="las"]', aflik: 'las', rubrik: 'Läs', text: 'Bokens sidor, satser och exempel. Tryck på en ruta för att se den i boken.' },
      { sel: '[data-aflik="titta"]', aflik: 'titta', rubrik: 'Titta', text: 'Videor som passar avsnittet. Förslag går att godkänna eller ta bort.' },
      { sel: '[data-aflik="rakna"]', aflik: 'rakna', rubrik: 'Räkna', text: 'Avsnittets uppgifter. Tryck på en för att räkna den. Uppgifterna som övar en tentametod står först när de är kopplade.' },
      { sel: '[data-aflik="tenta"]', aflik: 'tenta', rubrik: 'Tenta', text: 'Så prövas just det här avsnittet på tentan: metoderna att kunna, och uppgifter från gamla tentor där avsnittet behövs.' },
      { sel: '[data-aflik="fraga"]', aflik: 'fraga', rubrik: 'Fråga', text: 'Svaren bygger på bokens text för just det här avsnittet, med sidnummer att trycka på.' }
    ],
    tentor: [
      { sel: '[data-tur="tenta"]', rubrik: 'En gammal tenta', text: 'Tryck på en uppgift för att räkna den, med lösningen och chatten.' },
      { sel: '[data-tur="original"]', rubrik: 'Originalet', text: 'Hela tentan som den såg ut, sida för sida.' }
    ]
  };
  TUR.tenta = TUR.uppgift;
  var turLager = document.getElementById('turlager'), turIdx = 0, turLista = [];
  function startaTur() {
    stangTips();
    var steg = TUR[vy.vy] || TUR.start;
    turLista = steg.filter(function (x) { var e = document.querySelector(x.sel); return e && e.offsetParent !== null; });
    turIdx = 0;
    if (turLista.length) visaSteg();
  }
  function visaSteg() {
    var st = turLista[turIdx];
    if (st.aflik && aktivFlik(I.avsnitt[vy.nr]) !== st.aflik) { ui.aflik[vy.nr] = st.aflik; render(false); } // rundturen öppnar fliken den berättar om
    var el = document.querySelector(st.sel);
    if (!el) { avslutaTur(); return; }
    el.scrollIntoView({ block: 'center', behavior: lugn() ? 'auto' : 'smooth' });
    var sista = turIdx === turLista.length - 1;
    turLager.innerHTML = '<div class="turram"></div><div class="turkort" role="dialog" aria-modal="false" aria-labelledby="turrubrik" tabindex="-1"><span class="steg">' + (turIdx + 1) + ' av ' + turLista.length + '</span>' +
      '<h3 id="turrubrik">' + esc(st.rubrik) + '</h3><p>' + esc(st.text) + '</p><div class="knappar"><button type="button" class="hoppa" data-turknapp="stang">Avsluta</button>' +
      (turIdx > 0 ? '<button type="button" class="knapp sek liten" data-turknapp="bak">Tillbaka</button>' : '') +
      '<button type="button" class="knapp prim liten" data-turknapp="fram">' + (sista ? 'Klar' : 'Nästa') + '</button></div></div>';
    placeraTur(); setTimeout(placeraTur, 350);
    turLager.querySelector('.turkort').focus({ preventScroll: true });
  }
  // Ramen och kortet ligger fast i fönstret och räknas om när man rullar, så de följer med.
  function placeraTur() {
    if (!turLista.length) return;
    var el = document.querySelector(turLista[turIdx].sel), ram = turLager.querySelector('.turram'), kort = turLager.querySelector('.turkort');
    if (!el || !ram || !kort) return;
    var r = el.getBoundingClientRect(), pad = 8, vw = document.documentElement.clientWidth, vh = window.innerHeight;
    ram.style.left = (r.left - pad) + 'px'; ram.style.top = (r.top - pad) + 'px'; ram.style.width = (r.width + 2 * pad) + 'px'; ram.style.height = (r.height + 2 * pad) + 'px';
    var kh = kort.offsetHeight, kw = kort.offsetWidth, top, left = Math.min(Math.max(12, r.left), vw - kw - 12);
    if (r.bottom + 16 + kh <= vh) top = r.bottom + 16;
    else if (r.top - 16 - kh >= 0) top = r.top - kh - 16;
    else if (r.right + 16 + kw <= vw) { left = r.right + 16; top = Math.min(Math.max(12, r.top), vh - kh - 12); }
    else top = vh - kh - 12;
    kort.style.top = top + 'px'; kort.style.left = left + 'px';
  }
  var turRaf = 0;
  document.addEventListener('scroll', function () { if (!turLista.length || turRaf) return; turRaf = requestAnimationFrame(function () { turRaf = 0; placeraTur(); }); }, true);
  window.addEventListener('resize', function () { if (turLista.length) placeraTur(); });
  function avslutaTur() { var var_ = turLista.length; turLager.innerHTML = ''; turLista = []; var h = document.getElementById('hjalp'); if (var_ && h) h.focus({ preventScroll: true }); }
  turLager.addEventListener('click', function (e) {
    var b = e.target.closest('[data-turknapp]'); if (!b) return;
    var k = b.getAttribute('data-turknapp');
    if (k === 'stang') avslutaTur(); else if (k === 'bak') { turIdx--; visaSteg(); } else if (turIdx === turLista.length - 1) avslutaTur(); else { turIdx++; visaSteg(); }
  });
  // Första besöket: en liten hint vid frågetecknet (minns per webbläsare).
  function stangTips() { var t = document.getElementById('hjalptips'); if (t) t.remove(); lsSkriv('kursportal-tur-sedd', '1'); }
  function visaTipsForsta() {
    if (lsLas('kursportal-tur-sedd') === '1' || document.getElementById('hjalptips')) return;
    var t = document.createElement('div'); t.className = 'hjalptips'; t.id = 'hjalptips';
    t.innerHTML = 'Ny här? Tryck på <b>?</b> för en snabb rundtur.<button type="button" aria-label="Stäng tipset">✕</button>';
    t.querySelector('button').addEventListener('click', stangTips);
    document.body.appendChild(t);
    placeraTips();
  }
  // tipset står till vänster om frågetecknet, på samma rad
  function placeraTips() {
    var t = document.getElementById('hjalptips'), h = document.getElementById('hjalp'); if (!t || !h) return;
    var r = h.getBoundingClientRect();
    t.style.top = Math.round(r.top + r.height / 2 - t.offsetHeight / 2 + window.scrollY) + 'px';
    t.style.right = Math.round(document.documentElement.clientWidth - r.left + 10) + 'px';
  }
  window.addEventListener('resize', placeraTips);

  /* ---------- Tillbaka (Adam 2026-11-02, val 4 C) ---------- */
  var BAKAT = 'kursportal-bakat' + (SKAL ? '-' + SKAL.id : ''); // kurserna i Mina kurser delar webbläsarens minne
  var bakat = [], aktuellHash = location.hash || '#start', gickTillbaka = false;
  try { bakat = JSON.parse(sessionStorage.getItem(BAKAT) || '[]'); } catch (e) { bakat = []; }
  function sparaBakat() { try { sessionStorage.setItem(BAKAT, JSON.stringify(bakat)); } catch (e) { /* inget */ } }
  function gaTillbaka() { if (!bakat.length) return; var mal = bakat[bakat.length - 1]; bakat = bakat.slice(0, -1); sparaBakat(); gickTillbaka = true; location.hash = mal; }
  function lagBakpil() {
    var inre = document.getElementById('inre'); if (!inre) return;
    var rad = document.createElement('div'); rad.className = 'topprad';
    if (bakat.length) {
      var mal = bakat[bakat.length - 1], titel = L.hashTitel(I, mal) || 'förra vyn';
      var pil = document.createElement('a'); pil.id = 'bakpil'; pil.className = 'bakpil'; pil.href = mal; pil.title = 'Tillbaka till ' + titel; pil.setAttribute('aria-label', 'Tillbaka till ' + titel); pil.textContent = '←';
      rad.appendChild(pil);
    }
    var hj = document.createElement('button'); hj.type = 'button'; hj.id = 'hjalp'; hj.className = 'hjalpknapp'; hj.title = 'Så används sidan'; hj.setAttribute('aria-label', 'Så används sidan (rundtur)'); hj.textContent = '?';
    rad.appendChild(hj);
    var bygg = document.getElementById('byggrad');
    inre.insertBefore(rad, bygg && bygg.parentNode === inre ? bygg.nextSibling : inre.firstChild);
  }

  /* ---------- Rendering och vägar ---------- */
  function render(bytte) {
    // Det länken pekar på finns inte: Start med en rad om det (premium 13 dec, fynd 8). Byggt innehåll kommer ur
    // databasen, så uppslaget väntar tills innehållet lästs (eller databasen saknas); render-funktionernas skydd före det.
    var lh = L.lasHash(location.hash);
    vy = innehallLast || dbLage === 'saknas' || dbLage === 'fel' ? L.slaUpp(I, lh) : lh;
    kollaVsok();
    renderMeny();
    var h = vy.vy === 'karna' ? renderKarna() : vy.vy === 'tentor' ? renderTentor() : vy.vy === 'tenta' ? renderUppgift({ typ: 'tenta', tenta: vy.tenta, nr: vy.nr }) :
      vy.vy === 'kapitel' ? renderKapitel() : vy.vy === 'avsnitt' ? renderAvsnitt() : vy.vy === 'uppgift' ? renderUppgift({ typ: 'bok', nr: vy.nr }) : vy.vy === 'sok' ? renderSok() : renderStart();
    var inre = '<div class="inre" id="inre">' + byggradHtml() + h + '</div>';
    // samma vy ritas om (till exempel när status sparas): öppna fällbara delar förblir öppna
    var oppnaDelar = bytte ? [] : Array.prototype.map.call(mainEl.querySelectorAll('details'), function (d) { return d.open; });
    var aterFokus = bytte ? null : minnsFokus(mainEl), figurer = bytte ? null : monteradeFigurer();
    mainEl.innerHTML = inre;
    var delar = mainEl.querySelectorAll('details');
    if (oppnaDelar.length === delar.length) oppnaDelar.forEach(function (o, i) { if (o) delar[i].open = true; });
    lagBakpil(); placeraBokbilder(); monteraFigurer(figurer); if (typeof placeraTips === 'function') placeraTips();
    ritaVsokRuta();
    document.title = (vy.vy === 'start' ? '' : (mainEl.querySelector('h1') ? mainEl.querySelector('h1').textContent + ' · ' : '')) + KURS.namn;
    if (SKAL) SKAL.titel(document.title);
    startaChatt();
    if (aterFokus) aterFokus();
    if (bytte) {
      ui.vbNyss = {};
      window.scrollTo(0, 0);  // också vid byte av metod: Pluggvyn tar hela ytan (pluggvy 07)
      var el = document.getElementById('inre');
      if (el && el.animate && !lugn()) el.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(0.22, 0.8, 0.24, 1)' });
      if (vy.vy === 'sok') { var s = document.getElementById('sokfalt'); if (s) s.focus(); }
      var h1 = mainEl.querySelector('h1'); if (h1 && vy.vy !== 'sok') { h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); }
      // användningslogg och "fortsätt där du var"
      var vag = location.hash, tid = new Date().toISOString(), aktuell = /^(avsnitt|uppgift|tenta)$/.test(vy.vy) || (vy.vy === 'karna' && vy.id);
      andraST(function (st) { var ny = L.loggaVy(st, vag || '#start', tid); if (aktuell) ny.aktuellt = L.nyHash(vag); return ny; });
    }
  }
  window.addEventListener('hashchange', function () {
    var ny = location.hash || '#start';
    if (!gickTillbaka) { bakat = L.tillbakaLagg(bakat, aktuellHash, ny); sparaBakat(); }
    gickTillbaka = false; aktuellHash = ny;
    var nv = L.lasHash(location.hash); if (nv.vy !== 'karna' || nv.id !== vy.id) { ui.flik = 'steg'; ui.dfor = false; ui.lasAlla = false; } ui.vradOppen = false; ui.facitBild = false; ui.oppetKap = null; ui.omKap = null; if (chatt.abort) chatt.abort.abort(); stangSida(); avslutaTur(); render(true); });

  /* ---------- Händelser ---------- */
  // Utfällbara <details> glider (inte i chatten): klicket på summary fångas, open sätts i fallDetails.
  document.addEventListener('click', function (e) {
    var s = e.target.closest('summary'); if (!s || e.defaultPrevented || e.target.closest('a,button') || s.closest('#chatt')) return;
    var d = s.parentNode; if (!d || d.tagName !== 'DETAILS' || d.querySelector(':scope > summary') !== s) return;
    e.preventDefault(); fallDetails(d);
  });
  // En webblänk (video) öppnas av det yttre fönstret: i ramen händer inget (Adams prov 2026-12-23)
  function utLank(e) {
    var l = e.target.closest('a[href]'); if (!SKAL || !l || l.target === '_top' || !/^https?:$/.test(l.protocol) || l.origin === location.origin || (e.type === 'auxclick' && e.button !== 1)) return;
    e.preventDefault(); SKAL.oppna(l.href);
  }
  document.addEventListener('click', utLank); document.addEventListener('auxclick', utLank);
  document.addEventListener('click', function (e) {
    var t = e.target.closest('button,a'); if (!t) return;
    if (SKAL && t.target === '_top') { e.preventDefault(); ljud('mjuk'); SKAL.tillbaka((/#k-[a-z0-9-]+(\/[a-z]+)?$/.exec(t.getAttribute('href')) || ['#'])[0]); return; }
    if (t.hasAttribute('data-sida')) { e.preventDefault(); ljud('klick'); oppnaSida(t.getAttribute('data-sida'), lasPos(t)); return; }
    if (t.hasAttribute('data-tittai')) ui.aflik[t.getAttribute('data-tittai')] = 'titta';
    if (t.id === 'bakpil') { e.preventDefault(); ljud('mjuk'); gaTillbaka(); return; }
    if (t.id === 'stangvisare') { stangSida(); return; }
    if (t.hasAttribute('data-bild')) { ljud('klick'); oppnaBild(t.getAttribute('data-bild')); return; }
    if (t.id === 'menyknapp') { ljud('mjuk'); menyInfalld = !menyInfalld; menyKvar = null; lsSkriv('kursportal-meny-infalld', menyInfalld ? '1' : '0'); renderMeny(); var mk = document.getElementById('menyknapp'); if (mk) mk.focus({ preventScroll: true }); return; }
    if (t.hasAttribute('data-kapvisa')) { ljud('mjuk'); kapVisas = !kapVisas; if (kapVisas) stangTips(); renderMeny(); var kv = menyEl.querySelector('[data-kapvisa]'); if (kv) kv.focus({ preventScroll: true }); return; }
    if (t.hasAttribute('data-kapvaxla')) {
      ljud('mjuk'); var forut = L.oppetKapitel(ui.oppetKap, aktivtKapitel()), knr = t.getAttribute('data-kapvaxla'), grupp = function (nr) { return function () { return Array.prototype.filter.call(menyEl.querySelectorAll('[data-kapgrupp]'), function (g) { return g.getAttribute('data-kapgrupp') === nr; })[0]; }; };
      menyKvar = menyEl.getBoundingClientRect().top;
      ui.oppetKap = L.vaxlaKapitel(forut, knr);
      fall(forut && forut !== knr ? [grupp(knr), grupp(forut)] : [grupp(knr)], renderMeny, '.navs');
      var kp = menyEl.querySelector('[data-kapvaxla="' + t.getAttribute('data-kapvaxla') + '"]'); if (kp) kp.focus({ preventScroll: true }); return; }
    if (t.id === 'chattvaxla') { ljud('mjuk'); chattDold = !chattDold; lsSkriv('kursportal-chatt-dold', chattDold ? '1' : '0'); render(false); var cv = document.getElementById('chattvaxla'); if (cv) cv.focus({ preventScroll: true }); return; }
    if (t.hasAttribute('data-uvy')) { ljud('klick'); ui.facitBild = t.getAttribute('data-uvy') === 'facit'; if (ui.facitBild) markeraHjalp(); render(false); return; }
    if (t.hasAttribute('data-exlage')) {
      var dl = t.getAttribute('data-exlage').split('|'), ol = dl[1] === 'visa' ? 'visa' : Number(dl[1]);
      ljud('klick'); ui.exLage[dl[0]] = ol; ui.exVisade[dl[0]] = L.exempelStart(ol);
      ritaMetod(['[data-exlage="' + dl[0] + '|' + dl[1] + '"]']); return;
    }
    if (t.hasAttribute('data-chattrensa')) {
      ljud('klick'); chatt.meddelanden = []; chatt.last = true; ritaChatt();
      if (chatt.nyckel) sparaSamtal(chatt);
      var cf = document.getElementById('chattfalt'); if (cf) cf.focus(); return;
    }
    if (t.id === 'hjalp') { startaTur(); return; }
    if (t.hasAttribute('data-stj')) { ljud('klick'); var stj = t.getAttribute('data-stj'), stjDag = idag(), stjFore = L.harStjarna(ST, stj); andraST(function (st) { return L.harStjarna(st, stj) === stjFore ? L.vaxlaStjarna(st, stj, stjDag) : st; }, true); if (!visare.hidden && visadSida != null) oppnaSida(visadSida); else if (!(/^(uppgift|tenta)$/.test(vy.vy) && uppdateraUppgiftsstatus())) render(false); return; }
    if (t.hasAttribute('data-vrad')) { ljud('mjuk'); ui.vradOppen = !ui.vradOppen; var vr = t.closest('.vrad'); vr.classList.toggle('oppen', ui.vradOppen); t.setAttribute('aria-expanded', String(ui.vradOppen)); return; }
    if (t.hasAttribute('data-vdatum')) {
      // Adams val av tentadatum (kort 6.7/05): sparas i portalen, nästa bygge skriver det till Mina kurser
      ljud('klick'); var fore = VAL, nyVal = Object.assign({}, VAL, { tentadatum: { datum: t.getAttribute('data-vdatum'), valt: new Date().toISOString() } });
      VAL = nyVal; render(false);
      if (db) db.doc('portal/val').set(nyVal).catch(function () { VAL = fore; render(false); visaFel('Det gick inte att spara. Försök igen om en stund.'); });
      return;
    }
    if (t.hasAttribute('data-filter')) { ljud('klick'); ui.filter = t.getAttribute('data-filter'); ui.oppna = {}; render(false); return; }
    if (t.hasAttribute('data-oppna')) {
      ljud('mjuk'); var r = t.getAttribute('data-oppna'), ovknapp = function () { return Array.prototype.filter.call(mainEl.querySelectorAll('[data-oppna]'), function (x) { return x.getAttribute('data-oppna') === r; })[0]; };
      ui.oppna[r] = t.getAttribute('aria-expanded') !== 'true';
      fall(function () { var b = ovknapp(); return b && b.closest('.ovrad'); }, function () { render(false); }, '.rutnat');
      var ob = ovknapp(); if (ob) ob.focus({ preventScroll: true }); return;
    }
    if (t.hasAttribute('data-allaregler')) { ljud('klick'); ui.allaRegler = !ui.allaRegler; fall('#main .rvy', function () { render(false); }, '.rovriga + .rblocken'); var ar = mainEl.querySelector('[data-allaregler]'); if (ar) ar.focus(); return; }
    if (t.hasAttribute('data-karnaordning')) { ljud('klick'); lsSkriv('kursportal-karna-ordning', t.getAttribute('data-karnaordning')); render(false); return; }
    if (t.hasAttribute('data-bygg')) { var bid = t.getAttribute('data-bygg'); ui.bygg = ui.bygg || {}; if (ui.bygg[bid] === 'bekrafta') bestallBygge(idPost(bid)); else { ui.bygg = {}; ui.bygg[bid] = 'bekrafta'; ritaOmBygg(); } return; }
    if (t.hasAttribute('data-omkap')) { ui.omKap = t.getAttribute('data-omkap'); ritaOmBygg(); fokusPa('[data-omnej]'); return; }
    if (t.hasAttribute('data-omnej')) { ui.omKap = null; ritaOmBygg(); fokusPa('[data-omkap]'); return; }
    if (t.hasAttribute('data-omja')) { ui.omKap = null; if (!L.koUpptagen(KO)) startaBygge({ typ: 'kapitel', nr: t.getAttribute('data-omja'), om: true }); else ritaOmBygg(); return; }
    if (t.hasAttribute('data-byggbort')) { KO = L.koTaBort(KO, idPost(t.getAttribute('data-byggbort'))); sparaKO(); ritaOmBygg(); return; }
    if (t.hasAttribute('data-bforsok')) { var fp = bnotis && bnotis.post; bnotis = null; ritaVsokRuta(); if (fp && mcp && byggConf) { KO = Object.assign(L.koTom(), KO || {}, { pausad: false, fel: null }); startaBygge(fp); } return; }
    if (t.hasAttribute('data-btom')) { KO = L.koTom(); sparaKO(); bnotis = null; ritaVsokRuta(); ritaOmBygg(); return; }
    if (t.hasAttribute('data-bvisa')) { var bm = bnotis && bnotis.mal; bnotis = null; ritaVsokRuta(); if (bm) location.hash = bm; return; }
    if (t.hasAttribute('data-bstang')) {
      // ett stängt fel är läst: det kommer inte tillbaka, och när inget väntar är kön inte längre pausad (kort 6.6/09)
      if (bnotis && bnotis.typ === 'fel' && KO && KO.fel && !KO.poster.length) { KO = forraKO = L.koTom(); sparaKO(); ritaOmBygg(); }
      bnotis = null; ritaVsokRuta(); return; }
    if (t.hasAttribute('data-vbeslut')) {
      var vid = t.getAttribute('data-vid'), vl = t.getAttribute('data-vbeslut'); ljud('klick');
      ui.vbNyss = ui.vbNyss || {}; if (vl === 'forslag') delete ui.vbNyss[vid]; else ui.vbNyss[vid] = vl;
      VB = L.nyttBeslut(VB, vid, vl, new Date().toISOString());
      D = L.fyllPa(D0, senasteDocs, VB.beslut); I = L.index(D); SIX = L.sokIndex(I);
      var yv = window.scrollY; render(false); window.scrollTo(0, yv); sparaVB(); return;
    }
    if (t.hasAttribute('data-vsok')) { startaVideoSok(t.getAttribute('data-vsok'), vy.nr); return; }
    if (t.hasAttribute('data-vangra')) { angraVideoSok(); return; }
    if (t.hasAttribute('data-vvisa')) { var r = ui.vresultat; ui.vresultat = null; if (r && r.nya.length) { var vn = r.nya[0].avsnitt; ui.aflik[vn] = 'titta'; if (location.hash === '#a-' + vn) render(false); else location.hash = '#a-' + vn; } ritaVsokRuta(); return; }
    if (t.hasAttribute('data-vstang')) { ui.vresultat = null; ritaVsokRuta(); return; }
    if (t.hasAttribute('data-byggavbryt')) { ui.bygg = {}; ritaOmBygg(); return; }
    if (t.hasAttribute('data-aflik')) { ljud('klick'); ui.aflik[vy.nr] = t.getAttribute('data-aflik'); render(false); return; }
    if (t.hasAttribute('data-flik')) { ljud('klick'); ui.flik = t.getAttribute('data-flik'); ritaMetod(); return; }
    if (t.hasAttribute('data-exom')) { var om = t.getAttribute('data-exom'); ljud('klick'); ui.exVisade[om] = L.exempelStart(exLaget(om).lage); fall('#metoddetalj .ex', function () { ritaMetod(['[data-exsteg="' + om + '"]', '[data-exlage][aria-pressed="true"]']); }); return; }
    if (t.hasAttribute('data-dfor')) { ljud('klick'); ui.dfor = !ui.dfor; fall('#metoddetalj .dfor', function () { ritaMetod(['[data-dfor]']); }, '[id^="dfor-"]'); return; }
    if (t.hasAttribute('data-lasalla')) { ljud('klick'); ui.lasAlla = !ui.lasAlla; fall('#metoddetalj .pvpanel', function () { ritaMetod(['[data-lasalla]']); }, '.lasrest'); return; }
    if (t.hasAttribute('data-exsteg') || t.hasAttribute('data-exalla')) {
      var oid = t.getAttribute('data-exsteg') || t.getAttribute('data-exalla'), el = exLaget(oid), lg = el.lage, ns = I.metoder[oid].exempel.steg.length;
      ui.exVisade[oid] = t.hasAttribute('data-exalla') ? ns : el.visade + 1;
      ljud(L.synligaSteg(ns, lg, ui.exVisade[oid]) >= ns ? 'klar' : 'mjuk');
      fall('#metoddetalj .ex', function () { ritaMetod(['[data-exsteg="' + oid + '"]', '[data-exom="' + oid + '"]']); });
      var steg = document.querySelectorAll('#metoddetalj .exsteg'), sista = steg[steg.length - 1];
      if (sista && sista.animate && !lugn()) sista.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
      return;
    }
    if (t.hasAttribute('data-status')) { ljud(t.getAttribute('data-status') === 'kan' ? 'klar' : 'klick'); var anr = vy.nr, nyStatus = t.getAttribute('data-status'), stDag = idag(); andraST(function (st) { return L.sattStatus(st, anr, nyStatus, stDag); }, true); render(false); return; }
    if (t.hasAttribute('data-lost')) {
      var nyckel = vy.vy === 'tenta' ? L.tentaNyckel(vy.tenta, vy.nr) : vy.nr, v = t.getAttribute('data-lost');
      ljud(v === 'sjalv' ? 'klar' : v === 'hjalp' ? 'hjalp' : 'klick');
      var lostDag = idag(); andraST(function (st) { return v === 'ej' ? L.taBortLost(st, nyckel) : L.sattLost(st, nyckel, v === 'hjalp', lostDag); }, true); if (!uppdateraUppgiftsstatus(true)) render(false); renderMeny(); return;
    }
    if (t.hasAttribute('data-chattsnabb')) { skicka(t.getAttribute('data-chattsnabb') === 'ledtrad' ? L.LEDTRAD : L.LOSNING); return; }
    if (t.hasAttribute('data-chattfraga')) { skicka(t.getAttribute('data-chattfraga')); return; }
    // Villkoren prövas före skicka, eftersom historiken kortas innan frågan skickas igen.
    if (t.hasAttribute('data-chattigen')) { var fi = L.forsokIgen(chatt.meddelanden); if (fi && !chatt.svarar && sampleFn && L.fragorKvar(ST, idag())) { chatt.meddelanden = fi.meddelanden; skicka(fi.fraga); } return; }
    if (t.hasAttribute('data-sparigen')) { ljud('klick'); sparIgenFokus = true; if (statusLast) sparaST(); else lasStatus(); return; }
    if (t.hasAttribute('data-statusigen')) { ljud('klick'); lasStatus(); return; }
    if (t.hasAttribute('data-merfragor')) { ljud('klick'); var merDag = idag(); andraST(function (st) { return L.merFragor(st, merDag); }, true); ritaChatt(); var mf = document.getElementById('chattfalt'); if (mf) mf.focus(); return; }
    if (t.id === 'chattstopp') { if (chatt.abort) chatt.abort.abort(); return; }
  });
  document.addEventListener('submit', function (e) { if (e.target.id === 'chattform') { e.preventDefault(); var f2 = document.getElementById('chattfalt'); skicka(f2.value); } });
  document.addEventListener('keydown', function (e) {
    if (e.target.id === 'chattfalt' && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); skicka(e.target.value); return; }
    if (e.key === 'Escape') { if (!visare.hidden) { stangSida(); return; } if (turLista.length) { avslutaTur(); return; } if (ui.omKap) { ui.omKap = null; ritaOmBygg(); fokusPa('[data-omkap]'); return; } }
    if (turLista.length && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { if (e.key === 'ArrowLeft') { if (turIdx > 0) { turIdx--; visaSteg(); } } else if (turIdx < turLista.length - 1) { turIdx++; visaSteg(); } else avslutaTur(); return; }
    if (!visare.hidden && visadSida != null && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { var i = I.sidor.indexOf(visadSida), n = I.sidor[i + (e.key === 'ArrowRight' ? 1 : -1)]; if (n != null) oppnaSida(n); return; }
    var flik = e.target.closest && e.target.closest('[role="tab"]');
    if (flik && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { var fl = Array.prototype.slice.call(flik.parentNode.children); fl = fl[(fl.indexOf(flik) + (e.key === 'ArrowRight' ? 1 : fl.length - 1)) % fl.length]; var fs = fl.hasAttribute('data-aflik') ? '[data-aflik="' + fl.getAttribute('data-aflik') + '"]' : '[data-flik="' + fl.getAttribute('data-flik') + '"]'; fl.click(); fokusPa(fs); return; }
    var skrivfalt = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
    if ((e.key === '/' && !skrivfalt && !e.metaKey && !e.ctrlKey) || ((e.metaKey || e.ctrlKey) && String(e.key).toLowerCase() === 'k')) { e.preventDefault(); if (location.hash === '#sok') { var sf = document.getElementById('sokfalt'); if (sf) sf.focus(); } else location.hash = '#sok'; }
  });
  // Facit eller lösning som öppnas räknas som hjälp.
  document.addEventListener('toggle', function (e) { if (e.target.matches && e.target.matches('details[data-hjalp]') && e.target.open) { markeraHjalp(); visaHjalpNot(); } }, true);
  document.addEventListener('input', function (e) { if (e.target.id === 'sokfalt') { ui.sokQ = e.target.value; document.getElementById('sokres').innerHTML = sokRes(); } else if (e.target.id === 'chattfalt') chatt.utkast = e.target.value; });

  /* ---------- Start: rita direkt, koppla databasen och Claude när de svarar ---------- */
  render(false);
  visaTipsForsta();
  // Utan titelrad i Claude-appen på macOS (BESLUT 2026-12-10): eget anrop, så att resten av starten inte väntar.
  if (!SKAL && window.claude && window.claude.use) Promise.resolve().then(function () { return window.claude.use('desktop'); })
    .then(function (d) { return L.utanTitelrad(d, { las: lsLas, skriv: lsSkriv }); })
    .then(function (ja) { if (ja) document.documentElement.classList.add('utan-titelrad'); }).catch(function () {});
  (async function () {
    try {
      if (!CLAUDE || !CLAUDE.use) { dbLage = 'saknas'; ritaChatt(); nyOkand(); return; }
      var res = await Promise.all([CLAUDE.use('db'), CLAUDE.use('sample'), CLAUDE.use('mcp').catch(function () { return null; })]);
      db = res[0]; sampleFn = res[1]; mcp = res[2];
      if (!db) { dbLage = 'saknas'; ritaChatt(); nyOkand(); return; }
      ref = db.doc('portal/status');
      // byggets inställningar (uppgiftens id, Mina kurser, motorn, kursens id) skrivs en gång när portalen kopplas på
      db.doc('installning/bygg').onSnapshot(function (s) { var c = (s.exists && s.data()) || null; byggConf = c && c.kurs ? L.byggKoppling(c) : null; uppdateraByggrad(); }, function () {});
      db.doc('portal/val').onSnapshot(function (s) { if (s.metadata && s.metadata.hasPendingWrites) return; VAL = (s.exists && s.data()) || {}; if (vy.vy === 'start') render(false); }, function () {});
      db.doc('portal/videor').onSnapshot(function (s) { VB = (s.exists && s.data()) || {}; fyllPaNu(senasteDocs); }, function () {});
      db.doc('portal/byggko').onSnapshot(function (s) {
        if (s.metadata && s.metadata.hasPendingWrites) return;
        var nytt = (s.exists && s.data()) || null, tyst = L.koTyst(nytt, Date.now());
        if (tyst) { nytt = tyst; KO = tyst; sparaKO(); } // bygget dog, eller saknade starttid (kort 6.6/09)
        // ett fel som redan finns när sidan öppnas visas också (forraKO undefined = första läsningen)
        nyBnotis(L.byggNotis(I, BYGG, BYGG, forraKO || null, nytt));
        forraKO = nytt; KO = nytt;
        var auto = mcp && byggConf ? L.koAutoStart(KO) : null;
        if (auto) { KO = L.koTaBort(KO, auto); startaBygge(auto); return; }
        if (ui.bygg) Object.keys(ui.bygg).forEach(function (k) { if (ui.bygg[k] === 'startad' && !(KO && KO.pagar && L.koId(KO.pagar) === k)) delete ui.bygg[k]; });
        ritaOmBygg();
      }, function () {});
      // tiden går: ett bygge som dött ska synas utan ny data
      setInterval(function () { var tyst = L.koTyst(KO, Date.now()); if (tyst) { nyBnotis(L.byggNotis(I, BYGG, BYGG, KO, tyst)); forraKO = KO = tyst; sparaKO(); ritaOmBygg(); } }, 60000);
      db.doc('portal/videosok').onSnapshot(function (s) { VS = (s.exists && s.data()) || null; render(false); }, function () {});
      if (db.collection) db.collection('innehall').onSnapshot(function (snap) {
        var docs = [], st = null;
        snap.docs.forEach(function (d) { var x = JSON.parse(JSON.stringify(d.data() || {})); if (d.id === 'status') st = x; else docs.push({ id: d.id, data: x }); });
        var fore = forraBYGG; BYGG = st; innehallLast = true; fyllPaNu(docs); nyOkand();
        if (fore !== undefined) nyBnotis(L.byggNotis(I, fore, st));
        forraBYGG = st;
      }, function () { innehallLast = true; nyOkand(); });
      else innehallLast = true;
      lasStatus();
      startaChatt();
    } catch (e) { dbLage = 'fel'; visaStatusRad('Databasen kunde inte öppnas. Inget sparas. Ladda om sidan.'); ritaChatt(); nyOkand(); }
  })();
})();
