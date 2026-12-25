// Mina kurser och uppstarten. Svaren sparas i artefaktens databas (kurser/<id>), filerna i fillagret (assets),
// byggets status i bygg/<id> (mellanresultat i bygg/<id>/resultat) och kön i byggko/<id>. Byggrutan startar
// byggkörningen, som bygger portalens grund och Tentakärnan (docs/BYGGKORNING.md, BESLUT 2026-11-02 och 2026-12-05).
(function () {
  'use strict';
  var U = window.Uppstart, STEG = U.STEG;
  var mainEl = document.getElementById('main'), sparEl = document.getElementById('sparlage');
  var db = null, assets = null, mcp = null, byggConf = null, bygg = {}, byggko = {}, byggSett = {}, portaler = {}, portalerLasta = false, lage = 'laddar', kurser = {}, vy = las(location.hash);
  var laddar = {}; // pågående uppladdningar per grupp: [{tmp, namn, storlek, fel?}]

  /* ---------- Hjälpare ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function las(h) {
    if (h === '#villkor') return { vy: 'villkor' };
    var pv = U.portalVag(h); if (pv) return { vy: 'portal', id: pv.id, inre: pv.inre };
    var m = /^#k-([a-z0-9-]+)(?:\/([a-z]+))?$/.exec(String(h || ''));
    return m ? { vy: 'kurs', id: m[1], steg: m[2] && STEG.some(function (s) { return s.id === m[2]; }) ? m[2] : null } : { vy: 'lista' };
  }
  function lugn() { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
  // Glidande utfällning (BESLUT 2026-12-10, designidé 2; samma som i portalen): höjden glider (U.fallTid: 280 ms,
  // 420 ms över 160 px) och det som kommer fram tonar in (220 ms). Ingenting vid lugn(). Bara vid klick: omritningar
  // (live och var 60:e sekund) behåller läget utan animation.
  var TONA = [{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }];
  function avbrytGlid(el) {
    var a = el.__glid, k = el.__glidKlar; if (!a) return;
    el.__glid = el.__glidKlar = null; a.cancel(); el.style.overflow = ''; if (k) k();
  }
  function glid(el, h0, h1, klar) {
    var tid = U.fallTid(h0, h1);
    avbrytGlid(el);
    if (!tid || !el.animate) { if (klar) klar(); return null; }
    el.style.overflow = 'hidden';
    var a = el.animate([{ height: h0 + 'px' }, { height: h1 + 'px' }], { duration: tid, easing: 'cubic-bezier(.2,.8,.2,1)' });
    el.__glid = a; el.__glidKlar = klar || null;
    a.onfinish = function () { if (el.__glid !== a) return; var k = el.__glidKlar; el.__glid = el.__glidKlar = null; el.style.overflow = ''; if (k) k(); };
    return a;
  }
  function tonaIn(n) { if (n && n.animate) n.animate(TONA, { duration: 220, easing: 'ease-out' }); }
  // En del (.kdel) eller ett <details>: andra(oppen) gör ändringen; vid ihopfällning först när höjden har glidit klart,
  // så att innehållet syns medan det glider undan. stangdHojd: höjden när delen är ihopfälld.
  function fall(el, oppna, andra, stangdHojd, nytt) {
    if (lugn() || !el.animate) { andra(oppna); return; }
    avbrytGlid(el);
    var h0 = el.getBoundingClientRect().height;
    if (oppna) { andra(true); if (glid(el, h0, el.getBoundingClientRect().height)) tonaIn(el.querySelector(nytt)); return; }
    glid(el, h0, stangdHojd(), function () { andra(false); });
  }
  function hojdTill(el, del) { var cs = getComputedStyle(el); return del.getBoundingClientRect().bottom - el.getBoundingClientRect().top + parseFloat(cs.paddingBottom) + parseFloat(cs.borderBottomWidth); }
  function visaFel(t) { var e = document.createElement('div'); e.className = 'fel'; e.setAttribute('role', 'alert'); e.textContent = t; document.body.appendChild(e); setTimeout(function () { e.remove(); }, 6000); }
  // kraschkortet och "Fel eller förslag?" (sida/rapport.js, BESLUT 2026-12-25)
  window.Rapport.starta({ sida: function () { return { kurs: 'Ny kurs eller kursens uppgifter', villkor: 'Integritet och villkor', portal: 'En kurs i Mina kurser' }[vy.vy] || 'Mina kurser'; } });
  function nu() { return new Date().toISOString(); }

  /* ---------- Ljud: korta, mjuka toner (BESLUT: ljud och rörelse) ---------- */
  var ac = null;
  function ljud(typ) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      if (!ac) ac = new AC(); if (ac.state === 'suspended') ac.resume();
      var T = { klick: [[620, 0, 0.045, 0.022]], mjuk: [[560, 0, 0.04, 0.018]], klar: [[620, 0, 0.05, 0.024], [830, 0.04, 0.07, 0.02]], fil: [[700, 0, 0.05, 0.02], [930, 0.045, 0.08, 0.018]], av: [[480, 0, 0.05, 0.018]] }[typ] || [];
      var t0 = ac.currentTime;
      T.forEach(function (n) {
        var o = ac.createOscillator(), g = ac.createGain(), s = t0 + n[1];
        o.type = 'sine'; o.frequency.value = n[0];
        g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(n[3], s + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, s + n[2]);
        o.connect(g); g.connect(ac.destination); o.start(s); o.stop(s + n[2] + 0.02);
      });
    } catch (e) { /* ljud är inte viktigt */ }
  }

  /* ---------- Spara: en skrivning i taget per kurs, sammanslagna under en paus ---------- */
  // smutsig[id]: lokala ändringar som inte är skrivna än; då ersätts kursen inte av databasens version.
  var kor = {}, timer = {}, smutsig = {}, nya = {}; // nya: kurser som skapats här och inte sparats än
  function spara(id, direkt) {
    clearTimeout(timer[id]); smutsig[id] = (smutsig[id] || 0) + 1;
    sparEl.textContent = 'Sparar …';
    var nr = smutsig[id];
    timer[id] = setTimeout(function () {
      var data = JSON.parse(JSON.stringify(kurser[id])); data.uppdaterad = nu();
      // en kurs som tagits bort i en annan flik (märkt eller raderad) skrivs inte tillbaka (Adam 2026-12-10)
      var ref = db.doc('kurser/' + id);
      kor[id] = (kor[id] || Promise.resolve()).then(function () { return ref.get(); }).then(function (s) {
        if (s.exists ? s.data().borttagen && !markt[id] : !nya[id]) { smutsig[id] = 0; sparEl.textContent = ''; delete kurser[id]; visaFel('Kursen är borttagen och sparas inte.'); render(false); return; }
        return ref.set(data).then(function () { delete nya[id];
          if (smutsig[id] === nr) { smutsig[id] = 0; sparEl.textContent = 'Sparat'; } });
      })
        .catch(function () { sparEl.textContent = ''; visaFel('Det gick inte att spara. Försök igen om en stund.'); });
    }, direkt ? 0 : 700);
  }
  function andra(id, f, direkt) { var k = JSON.parse(JSON.stringify(kurser[id] || {})); f(k); kurser[id] = k; spara(id, direkt); }

  /* ---------- Kurslistan ---------- */
  function kursLage(k, id) { return U.kortLage(k, bygg[id], Date.now(), byggSett[id]); }
  // Kurserna som syns som kort eller rad: märkta som borttagna syns bara som raden "är borttagen · Ångra", och bara i
  // fliken som tog bort dem (markt) så länge sidan är öppen (kort 6.6/04).
  function synliga() {
    return Object.keys(kurser).filter(function (id) { return !kurser[id].borttagen || markt[id]; })
      .sort(function (a, b) { return String(kurser[b].uppdaterad || '').localeCompare(String(kurser[a].uppdaterad || '')); });
  }
  // Integritet och villkor (Adam 2026-12-23). Ändras vad som sparas eller skickas ska texten ändras med.
  var VILLKOR = [
    ['Var allt sparas', 'Kursböcker, tentor, svar och chattar sparas i ditt eget Claude-konto. Den som har gjort Kursportal kan inte se dem.'],
    ['Vad som skickas vidare', 'Claude läser ditt material för att bygga portalen och svara i chatten. Slår du på videosök skickas sökord till YouTube. Sidan har ingen reklam och ingen spårning. En rapport under ”Fel eller förslag?” skickas bara om du själv trycker Skicka i formuläret som öppnas. Den går via Google Formulär till Kursportals utvecklare.'],
    ['Ditt material', 'Ladda bara upp sådant du får använda. En färdig portal innehåller kursboken, så dela den inte.'],
    ['AI kan ha fel', 'Innehållet och chattsvaren skrivs av AI. Kontrollera mot kursboken och facit. Portalen är till för att lära, inte för att lämna in AI:ns lösningar.'],
    ['Ta bort', '”Ta bort kursen” raderar allt om kursen i Mina kurser, också portalen. Samtalen där kursen byggdes ligger kvar i Claude och kan innehålla text ur materialet. Dem tar du bort där. En äldre portal som är en egen sida tar du bort i Claude.']
  ];
  function renderVillkor() {
    return '<a class="liten tillbaka" href="#">← Mina kurser</a><section class="villkor"><h1 tabindex="-1">Integritet och villkor</h1><dl>' +
      VILLKOR.map(function (r) { return '<div><dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd></div>'; }).join('') + '</dl></section>';
  }
  function utat(lank) { return lank.inne ? '' : ' target="_blank" rel="noopener"'; } // en gammal portal är en egen sida
  function renderLista() {
    var ids = synliga();
    var h = '<div class="topp"><h1 tabindex="-1">Mina kurser</h1>' + (ids.length ? '<button type="button" class="knapp prim" data-ny>+ Ny kurs</button>' : '') + '</div>';
    if (lage === 'saknas') return h + '<div class="tom"><b>Sidan behöver vara öppen i Claude.</b><span>Kurserna sparas i sidans databas, som bara finns där.</span></div>';
    if (lage === 'laddar') return h + '<p class="dampad">Laddar kurserna …</p>';
    if (!ids.length) return h + '<div class="tom"><b>Inga kurser än.</b><span>Uppstarten tar några minuter: tentor, kursbok, videor och några val. Allt utom kursnamnet går att hoppa över.</span><button type="button" class="knapp prim" data-ny>+ Ny kurs</button></div>';
    return h + '<div class="kurser">' + ids.map(function (id) {
      var k = kurser[id], namn = k.namn || 'Ny kurs';
      if (k.borttagen) return '<div class="platshallare" role="status"><p><b>' + esc(namn) + '</b> är borttagen · <button type="button" class="lank" data-angra="' + esc(id) + '">Ångra</button></p></div>';
      if (fraga === id) return '<article class="kurskort fraga" role="group" aria-label="Ta bort ' + esc(namn) + '"><h2>Ta bort ' + esc(namn) + '?</h2>' + fragInnehall(id) + '</article>';
      var l = kursLage(k, id), s = U.sammanfattning(k), portal = U.portalLank(id, bygg[id], portaler[id]);
      return '<article class="kurskort"><div class="rad1"><div><h2>' + esc(namn) + '</h2><div class="liten svag">' + esc(k.kod || ' ') + '</div></div><span class="lagetagg ' + l[0] + '">' + l[1] + '</span></div>' +
        '<div class="prickar" aria-label="' + s.filter(function (x) { return x.lage === 'klart'; }).length + ' av ' + s.length + ' steg klara">' + s.map(function (x) { return '<i class="' + x.lage + '" title="' + esc(x.etikett) + '"></i>'; }).join('') + '</div>' +
        (k.tentadatum ? '<div class="liten dampad">Tenta ' + esc(k.tentadatum) + '</div>' : '') +
        '<div class="knappar">' + (portal ? '<a class="knapp prim liten" href="' + esc(portal.href) + '"' + utat(portal) + '>Öppna portalen</a>' : '') +
        '<a class="knapp ' + (portal ? 'sek' : 'prim') + ' liten" href="#k-' + esc(id) + (l[1] === 'Uppstart' ? '' : '/klart') + '">' + (l[1] === 'Uppstart' ? 'Fortsätt uppstarten' : l[0] === 'redo' && l[1] !== 'Bygger …' ? 'Visa uppstarten' : 'Visa bygget') + '</a>' +
        '<button type="button" class="mer" data-mer="' + esc(id) + '" aria-label="Fler val för ' + esc(namn) + '" aria-haspopup="menu" aria-expanded="' + (meny === id) + '">⋯</button>' +
        (meny === id ? menyHtml(id) : '') + '</div></article>';
    }).join('') + '</div>';
  }

  /* ---------- Ta bort kurs (kort 6.6/04, BESLUT 2026-12-09 frågorna 7–10) ---------- */
  // Menyn "⋯" på kurskortet och länken i kursens sidhuvud öppnar samma bekräftelse. "Ta bort" märker kursen
  // (borttagen: <tid>, uppdaterad orörd så att Ångra lägger tillbaka den på samma plats); raderingen görs när raden
  // försvinner (annan kurs öppnas, Ny kurs, en annan borttagning, sidan lämnas) och vid nästa laddning för märken
  // äldre än U.RADERA_EFTER (5 min). Grått medan ett bygge startar, kör eller väntar (U.byggPagar).
  var meny = null, fraga = null, markt = {}; // markt[id] = märkets tid, för kurser som den här fliken tagit bort
  function pagar(id) { return U.byggPagar(bygg[id], Date.now(), byggSett[id]); }
  function menyHtml(id) {
    return '<div class="meny" role="menu">' + (pagar(id) ? '<button type="button" role="menuitem" aria-disabled="true" data-gra="' + esc(id) + '">Ta bort kursen<small>Går när bygget är klart</small></button>'
      : '<button type="button" role="menuitem" data-tabort="' + esc(id) + '">Ta bort kursen …</button>') + '</div>';
  }
  function tabortLank(id) {
    return '<span id="tabortlank">' + (pagar(id) ? '<button type="button" class="lank" aria-disabled="true" data-gra="' + esc(id) + '">Ta bort kursen · går när bygget är klart</button>'
      : '<button type="button" class="lank" data-tabort="' + esc(id) + '">Ta bort kursen</button>') + '</span>';
  }
  function fragInnehall(id) {
    var rad = U.taBortRad(kurser[id], bygg[id], U.harPortal(portaler[id]));
    return (rad.length ? '<p class="fragtext">' + rad.map(function (x) { return x.chip ? '<span class="chip">' + esc(x.chip) + '</span>' : esc(x.text); }).join('') + '</p>' : '') +
      '<div class="knappar hoger"><button type="button" class="knapp sek liten" data-avbryt>Avbryt</button><button type="button" class="knapp farlig liten" data-bekrafta="' + esc(id) + '">Ta bort</button></div>';
  }
  function fokusera(sel) { var e = sel && mainEl.querySelector(sel); if (e) e.focus(); }
  // Var fokus går när menyn eller frågan stängs: knappen som öppnade den.
  function oppnare(id) { return vy.vy === 'kurs' ? '[data-tabort="' + id + '"]' : '[data-mer="' + id + '"]'; }
  function stangMeny(fokus) {
    var id = meny; if (id == null) return; meny = null;
    var m = mainEl.querySelector('.meny'); if (m) m.remove();
    var k = mainEl.querySelector('[data-mer="' + id + '"]'); if (k) { k.setAttribute('aria-expanded', 'false'); if (fokus) k.focus(); }
  }
  function stangFraga() { var id = fraga; fraga = null; render(false); fokusera(oppnare(id)); }
  function markera(id) {
    if (!db || !kurser[id]) return;
    if (pagar(id)) { visaFel('Kursen går att ta bort när bygget är klart.'); fraga = null; render(false); return; }
    // en väntande sparning skulle sätta uppdaterad; märket skrivs med de lokala ändringarna i stället
    clearTimeout(timer[id]); smutsig[id] = 0;
    var t = nu(), data = JSON.parse(JSON.stringify(kurser[id])); data.borttagen = t;
    kurser[id] = data; markt[id] = t; fraga = null; meny = null;
    kor[id] = (kor[id] || Promise.resolve()).then(function () { return db.doc('kurser/' + id).set(data); })
      .catch(function () { delete markt[id]; if (kurser[id]) delete kurser[id].borttagen; visaFel('Kursen kunde inte tas bort. Försök igen.'); render(false); });
    ljud('av');
    if (vy.vy === 'kurs') { fokusEfter = '[data-angra="' + id + '"]'; location.hash = '#'; } else { render(false); fokusera('[data-angra="' + id + '"]'); }
  }
  // Märket skrivs bort först; kortet syns igen först när det har lyckats. Misslyckas det står raden med Ångra kvar.
  // Går genom skrivkön, så att märkets egen skrivning hinner fram först.
  function angra(id) {
    var ref = db.doc('kurser/' + id);
    kor[id] = (kor[id] || Promise.resolve()).then(function () { return ref.get(); }).then(function (s) {
      if (!s.exists) { delete markt[id]; delete kurser[id]; visaFel('Kursen är redan borttagen.'); render(false); return; }
      var data = JSON.parse(JSON.stringify(s.data() || {})); delete data.borttagen; // uppdaterad orörd: samma plats
      return ref.set(data).then(function () {
        delete markt[id]; kurser[id] = data; ljud('klick'); render(false); fokusera('[data-mer="' + id + '"]');
      });
    }).catch(function () { visaFel('Det gick inte att ångra. Försök igen.'); render(false); });
  }
  // Raden försvinner: radera kurserna som den här fliken tagit bort (utom id, när den är kursen som visas).
  function slutfor(utom) { Object.keys(markt).forEach(function (id) { if (id !== utom) { delete markt[id]; radera(id); } }); }
  // Ordningen gör att ett avbrutet försök kan tas om: märket på kursen ligger kvar tills kursdokumentet är borta.
  // Kursen raderas inte om märket är borta (Ångra i en annan flik) eller om ett bygge har startat; då ligger märket
  // kvar och nästa laddning försöker igen.
  // Saknas delete eller collection().get() i databasen avbryts raderingen innan något tagits bort (märket ligger kvar),
  // så att mellanresultaten aldrig blir kvar utan sitt bygge. Dokument som inte finns raderas inte (omförsök).
  // Portalen i Mina kurser: kursens del av databasen, datafilen och bilderna. Dokumentet portaler/<id> tas sist, så att
  // ett avbrutet försök hittar filerna igen.
  // Portalens filer: datafilen och allt som den och portalens dokument pekar på. alla (valfri) fylls med dokumentens sökvägar.
  function portalFiler(rot, data, alla) {
    var hamta = data ? fetch('/_blob/' + data).then(function (r) { return r.ok ? r.text() : ''; }).catch(function () { return ''; }) : Promise.resolve('');
    return Promise.all([hamta].concat(['innehall', 'portal', 'samtal', 'installning'].map(function (c) {
      return db.collection(rot + '/' + c).get().then(function (q) { return q.docs.map(function (d) { if (alla) alla.push(rot + '/' + c + '/' + d.id); return JSON.stringify(d.data()); }).join(' '); });
    }))).then(function (texter) { return U.blobIdn(texter).concat(data || []); });
  }
  // Filerna som de andra kurserna använder. De raderas aldrig, även om den här kursens data pekar på dem (granskningen 2026-12-24).
  function andrasFiler(id) {
    return Promise.all([db.collection('kurser').get(), db.collection('portaler').get()]).then(function (r) {
      var ut = [];
      r[0].docs.forEach(function (d) { var f = d.data().filer || {}; if (d.id !== id) Object.keys(f).forEach(function (g) { (f[g] || []).forEach(function (x) { if (x && x.id) ut.push(x.id); }); }); });
      return Promise.all(r[1].docs.filter(function (d) { return d.id !== id; }).map(function (d) { return portalFiler('portaler/' + d.id, d.data().data); }))
        .then(function (l) { return { filer: ut, portal: [].concat.apply([], l) }; });
    });
  }
  function raderaPortal(id, ta) {
    var rot = 'portaler/' + id;
    if (oppen && oppen.id === id) stangPortal(true); // före raderingen: portalen sparar när den stängs
    return db.doc(rot).get().then(function (s) {
      if (!s.exists) return null;
      var alla = [];
      return Promise.all([portalFiler(rot, s.data().data, alla), andrasFiler(id)]).then(function (r) {
        var fil = U.blobAttRadera(r[0], r[1].filer, r[1].portal);
        return (assets ? Promise.all(fil.map(function (x) { return Promise.resolve().then(function () { return assets.delete(x); }).catch(function () {}); })) : Promise.resolve())
          .then(function () { return Promise.all(alla.map(ta)); }).then(function () { return ta(rot); });
      });
    }).then(function () { delete portaler[id]; if (oppen && oppen.id === id) stangPortal(true); });
  }
  function radera(id) {
    if (!db) return;
    var ta = function (p) { var d = db.doc(p); if (!d.delete) throw new Error('delete saknas'); return d.delete(); };
    kor[id] = (kor[id] || Promise.resolve()).then(function () {
      return Promise.all([db.doc('kurser/' + id).get(), db.doc('bygg/' + id).get(), db.doc('byggko/' + id).get()]);
    }).then(function (r) {
      var k = r[0].exists ? r[0].data() : null, b = r[1].exists ? r[1].data() : null;
      if (!k || !k.borttagen || U.byggPagar(b, Date.now())) return;
      var samling = db.collection && db.collection('bygg/' + id + '/resultat');
      if (!samling || !samling.get || !db.doc('kurser/' + id).delete) throw new Error('radering saknas i databasen');
      return samling.get().then(function (s) { return s.docs.reduce(function (p, d) { return p.then(function () { return ta('bygg/' + id + '/resultat/' + d.id); }); }, Promise.resolve()); })
        .then(function () { return raderaPortal(id, ta); })
        .then(function () { if (r[1].exists) return ta('bygg/' + id); })
        .then(function () { if (r[2].exists) return ta('byggko/' + id); })
        .then(function () {
          var fil = []; Object.keys(k.filer || {}).forEach(function (g) { (k.filer[g] || []).forEach(function (f) { if (f && f.id && fil.indexOf(f.id) < 0) fil.push(f.id); }); });
          // en fil som inte går att ta bort (redan borta efter ett avbrutet försök) stoppar inte raderingen
          return andrasFiler(id).then(function (r) { fil = U.blobAttRadera(fil, r.filer, r.portal); return assets ? Promise.all(fil.map(function (x) { return Promise.resolve().then(function () { return assets.delete(x); }).catch(function () {}); })) : null; });
        })
        .then(function () { return ta('kurser/' + id); })
        .then(function () { delete kurser[id]; delete bygg[id]; delete byggko[id]; });
    }).catch(function () { /* märket ligger kvar; nästa laddning försöker igen */ });
  }
  window.addEventListener('pagehide', function () { slutfor(); });

  /* ---------- Uppstarten ---------- */
  function stegIndex(id) { for (var i = 0; i < STEG.length; i++) if (STEG[i].id === id) return i; return 0; }
  function filzon(grupp, rubrik, under, flera) {
    var k = kurser[vy.id], filer = (k.filer || {})[grupp] || [], pag = laddar[grupp] || [];
    return '<div class="falt"><span class="etikett">' + esc(rubrik) + '</span>' +
      '<label class="slapp" data-slapp="' + grupp + '"><input type="file" data-fil="' + grupp + '"' + (flera ? ' multiple' : '') + ' accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.md,.csv,.json,application/pdf,image/*"' + (assets ? '' : ' disabled') + '>' +
      '<b>' + (assets ? 'Släpp filer här eller klicka' : 'Uppladdning kräver att sidan är öppen i Claude') + '</b><span>' + esc(under) + '</span></label>' +
      ((filer.length || pag.length) ? '<ul class="filer">' + filer.map(function (f, i) {
        if (f.delAv && i > 0 && filer[i - 1].delAv === f.delAv) return '';
        var delar = f.delAv ? filer.filter(function (x) { return x.delAv === f.delAv; }) : [f], tot = delar.reduce(function (a, x) { return a + (x.storlek || 0); }, 0);
        return '<li class="fil"><span class="ikon">' + esc((f.namn.split('.').pop() || '').slice(0, 4)) + '</span><span class="namn"><b>' + esc(f.namn) + '</b><span>' + U.storlek(tot) + (delar.length > 1 && f.ihop ? ' · ' + delar.length + ' filer som en bok (' + delar.map(function (x) { return esc(x.namn); }).filter(function (n, j, l) { return l.indexOf(n) === j; }).join(', ') + ')' : delar.length > 1 ? ' · delad i ' + delar.length + ' delar (' + delar.map(function (x) { return esc(x.sidor); }).join(', ') + ')' : '') + '</span></span>' +
          (f.osaker ? '<span class="osaker" title="Gissad grupp, inte säker">Osäker</span><button type="button" class="knapp sek liten behall" data-behall="' + grupp + '|' + i + '">Behåll här</button>' : '') +
          (grupp === 'tentor' ? '<label class="prov"><input type="checkbox" data-prov="' + i + '"' + (f.provtenta ? ' checked' : '') + '> Provtenta</label>' : '') +
          '<select class="flytta" data-flytta="' + grupp + '|' + i + '" aria-label="Flytta ' + esc(f.namn) + ' till ett annat steg" title="Flytta till"><option value="">Flytta …</option>' + U.GRUPPER.filter(function (g) { return g[0] !== grupp; }).map(function (g) { return '<option value="' + g[0] + '">' + esc(g[1]) + '</option>'; }).join('') + '</select>' +
          '<button type="button" class="bort" data-bort="' + grupp + '|' + i + '" aria-label="Ta bort ' + esc(f.namn) + '">×</button></li>';
      }).join('') + pag.map(function (p) {
        return '<li class="fil ' + (p.fel ? 'felrad' : 'laddar') + '"><span class="ikon">' + esc((p.namn.split('.').pop() || '').slice(0, 4)) + '</span><span class="namn"><b>' + esc(p.namn) + '</b><span>' + (p.fel ? esc(p.fel) : '<i class="snurr" aria-hidden="true"></i> ' + esc(p.text || 'Laddar upp …')) + '</span></span>' +
          (p.fel ? '<button type="button" class="bort" data-avfard="' + grupp + '|' + p.tmp + '" aria-label="Stäng">×</button>' : '') + '</li>';
      }).join('') + '</ul>' : '') + '</div>';
  }
  function vaxel(nyckel, rubrik, text) {
    var pa = !!((kurser[vy.id].installningar || {})[nyckel]);
    if (nyckel === 'ledtrad') pa = (kurser[vy.id].installningar || {}).ledtrad !== false;
    return '<button type="button" class="vaxel" role="switch" aria-checked="' + pa + '" data-vaxel="' + nyckel + '"><span class="t"><b>' + esc(rubrik) + '</b><span>' + esc(text) + '</span></span><span class="spar" aria-hidden="true"></span></button>';
  }
  function antalTecken(n) { return n < 1000 ? n + ' tecken' : (n / 1000).toFixed(1).replace('.', ',') + ' tusen tecken'; }
  function textfalt(n, rubrik, under) {
    var v = (kurser[vy.id].text || {})[n] || '';
    return '<div class="falt"><label for="text-' + n + '">' + esc(rubrik) + '</label><textarea id="text-' + n + '" class="lang" data-textfalt="' + n + '" maxlength="' + U.MAXTEXT + '" placeholder="' + esc(under) + '">' + esc(v) + '</textarea><span class="hj" id="textinfo-' + n + '">' + (v ? antalTecken(v.length) : 'Markera allt på sidan (Cmd+A), kopiera och klistra in. Menyer och annat brus gör inget.') + '</span></div>';
  }
  function stegInnehall(s, k) {
    var L = k.lankar || {}, I = k.installningar || {};
    if (s.id === 'kurs') return '<div class="falt"><label for="namn">Kursnamn</label><input id="namn" type="text" data-text="namn" autocomplete="off" value="' + esc(k.namn) + '" placeholder="Till exempel Linjär algebra II"></div>' +
      // Lärosätet togs bort 2026-12-05 (Adam): det användes inte till något. Gamla kurser behåller värdet i datan.
      '<div class="falt" style="max-width:280px"><label for="kod">Kurskod <span class="svag">(valfri)</span></label><input id="kod" type="text" data-text="kod" autocomplete="off" value="' + esc(k.kod) + '" placeholder="1MA351"><span class="hj">Varnar när en tenta är från en annan kurs.</span></div>' + samladZon(k);
    if (s.id === 'tentor') return filzon('tentor', 'Tentor och lösningar', 'PDF eller bilder, högst 20 MB per fil. Större PDF:er delas automatiskt.', true) +
      '<p class="liten dampad">Markera provtentor: de sparas till sist och används aldrig i exemplen, så att de går att göra som en riktig tenta.</p>' +
      (U.lage(k, 'tentor') !== 'klart' && U.GRUPPER.some(function (g) { return ((k.filer || {})[g[0]] || []).length; }) ? '<div class="varning"><b>Utan tentor</b> byggs ingen Tentakärna och inga Gamla tentor. Provtentor, gamla duggor eller examinatorns beskrivning av tentan fungerar också, och kan läggas till här.</div>' : '');
    if (s.id === 'bok') return filzon('bok', 'Kursbok eller kompendium', 'PDF, gärna med facit i samma fil', true) + filzon('lektioner', 'Lektionsblad och övningsblad (valfritt)', 'PDF eller bilder', true);
    if (s.id === 'videor') return '<div class="falt"><label for="videolankar">Länkar till videor eller spellistor</label><textarea id="videolankar" data-videor placeholder="https://www.youtube.com/playlist?list=…">' + esc((L.videor || []).join('\n')) + '</textarea><span class="hj" id="videofel">' + (k.videofel && k.videofel.length ? 'Inte YouTube och sparas inte: ' + esc(k.videofel.join(', ')) : 'YouTube: videor, spellistor eller kanaler.') + '</span></div>' +
      '<div class="vaxlar">' + vaxel('videosok', 'Sök videor per avsnitt', 'Förslag på korta videor till varje avsnitt, att godkänna eller ta bort.') + vaxel('intuition', 'Intuitionsserie', 'En serie som bygger förståelse, till exempel 3Blue1Brown, kopplad till avsnitten där den passar.') + '</div>';
    if (s.id === 'kursplan') return textfalt('kursplan', 'Klistra in text från kursplanen', 'Lärandemål, innehåll och kurslitteratur') +
      filzon('kursplan', 'Eller som fil', 'PDF eller bild', false) +
      '<div class="falt"><label for="kursplanlank">Eller länk</label><input id="kursplanlank" type="url" data-lank="kursplan" value="' + esc(L.kursplan) + '" placeholder="https://"></div>';
    if (s.id === 'schema') return '<div class="falt"><label for="tentadatum">Tentadatum</label><input id="tentadatum" type="date" data-text="tentadatum" value="' + esc(k.tentadatum) + '" style="max-width:240px"><span class="hj">Ger en nedräkning på Start om den slås på i Inställningar.</span></div>' +
      filzon('schema', 'Schema (valfritt)', 'PDF eller skärmbild av schemat', false);
    if (s.id === 'info') return textfalt('info', 'Klistra in text från kurssidan', 'Kursinformation, upplägg, examination') +
      filzon('info', 'Kursinformation som filer', 'Kurs-PM, föreläsningsplan, instruktioner', true) +
      '<div class="falt"><label for="infolank">Länk till kurssidan</label><input id="infolank" type="url" data-lank="info" value="' + esc(L.info) + '" placeholder="https://"></div>' +
      filzon('ovrigt', 'Övrigt material', 'Allt som inte passar något annat steg: tillämpningar, ordlistor, föreläsningsanteckningar, formelsamlingar. Bygget avgör hur varje fil används.', true);
    if (s.id === 'val') {
      var fig = I.figur === '3d' ? '3d' : 'platta';
      return '<div class="falt"><span class="etikett">Figurer</span><div class="tva" role="radiogroup" aria-label="Figurer">' +
        '<button type="button" class="val" role="radio" aria-checked="' + (fig === 'platta') + '" data-figur="platta"><span class="figbild" data-figbild="platta"></span><b>Platta</b><span>Figurerna ritas från en vinkel.</span></button>' +
        '<button type="button" class="val" role="radio" aria-checked="' + (fig === '3d') + '" data-figur="3d"><span class="figbild" data-figbild="3d"><span class="tips">Dra för att vrida</span></span><b>3D, går att vrida</b><span>För rummet: plan, linjer och ytor går att vrida.</span></button></div></div>' +
        '<div class="vaxlar">' + vaxel('ledtrad', 'Ledtrådsknapp i uppgifterna', 'En knapp som ger nästa lilla steg, inte svaret.') +
        vaxel('plan', 'Nedräkning till tentan', 'Dagar kvar till tentan, överst på Start.' + (U.giltigtDatum(k.tentadatum) ? '' : ' Kräver tentadatum.')) + '</div>';
    }
    return '';
  }
  // Bygget: knapp, uppskattning och framsteg live ur bygg/<kurs> (docs/BYGGKORNING.md).
  // Variant B (kort 6.6/05, BESLUT 2026-12-09): läget till vänster (Nu med stegmätare, Detaljer under), det man kan
  // göra till höger (huvudknappen och vad varje val betyder; Kön medan bygget pågår), kapitelmärkena i rubrikraden.
  // Innehållet ur U.byggVy; skiss docs/forslag/byggruta/skiss-2.html, inventering docs/forslag/byggruta/inventering.md.
  // Utfällningens öppna läge per kurs, så att den står kvar genom omritningarna (live och var 60:e sekund).
  var detaljerOppna = {};
  document.addEventListener('toggle', function (e) { var d = e.target; if (d.classList && d.classList.contains('byggdetaljer')) detaljerOppna[d.getAttribute('data-kurs')] = d.open; }, true);
  var BIK = {
    klocka: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', moln: '<path d="M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6.1 11.1 3.5 3.5 0 0 0 7 18z"/>',
    gnista: '<path d="M12 3l1.8 5.4L19 10l-5.2 1.6L12 17l-1.8-5.4L5 10l5.2-1.6z"/>', spara: '<path d="M5 12l4 4 10-10"/>',
    lista: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>', pil: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    om: '<path d="M20 11a8 8 0 1 0-2.3 6.3"/><path d="M20 5v6h-6"/>',
    nu: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/>', vik: '<path d="M9 6l6 6-6 6"/>', ut: '<path d="M14 5h5v5M19 5l-8 8M18 14v5H5V6h5"/>',
    video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3"/>', bok: '<path d="M4 5h6a2 2 0 0 1 2 2v12a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v12a2 2 0 0 1 2-2h6z"/>'
  };
  var INNEHALLIKON = ['bok', 'spara'];
  function bik(n, kl) { return '<svg class="i' + (kl ? ' ' + kl : '') + '" viewBox="0 0 24 24" aria-hidden="true">' + BIK[n] + '</svg>'; }
  function bchips(lista) { return lista && lista.length ? '<span class="chips">' + lista.map(function (c) { return '<span class="chip' + (c.stil ? ' ' + c.stil : '') + '">' + (c.ikon ? bik(c.ikon) : '') + esc(c.text) + '</span>'; }).join('') + '</span>' : ''; }
  function blockrubrik(ikon, text) { return '<div class="blockrubrik">' + bik(ikon) + esc(text) + '</div>'; }
  var MARKETIKETT = { klar: 'byggt', byggs: 'byggs nu', iko: 'i kö', patur: 'står på tur', avbrot: 'stannade', '': 'inte byggt' };
  function byggRuta(k) {
    var id = vy.id, b = bygg[id], bl = U.byggLage(b, Date.now(), byggSett[id]), u = U.uppskattning(k, !!(b && b.portal), b);
    var ko = byggko[id], portal = U.portalLank(id, b, portaler[id]);
    var v = U.byggVy(b, bl, ko, { u: u, nu: Date.now(), sett: byggSett[id], pakopplat: !!byggConf, kanKo: !!(mcp && byggConf), kanBygga: U.kanBygga(k), omBygg: omBygg[id] });
    if (omBygg[id] != null && !(v.gor && v.gor.omval)) delete omBygg[id]; // läget har bytts
    var marken = v.marken ? '<div class="kapmarken" aria-label="Kapitel">' + v.marken.map(function (m) {
      var inre = (m.lage === 'klar' ? '✓ ' : m.lage === 'avbrot' ? '! ' : '') + esc(m.nr), kl = 'kapmarke' + (m.lage ? ' ' + m.lage : '');
      return '<span class="' + kl + '" title="Kapitel ' + esc(m.nr) + ' ' + MARKETIKETT[m.lage] + '">' + inre + '</span>';
    }).join('') + '</div>' : '';
    var lank = function (text, stil) { return !portal ? '' : '<a class="knapp ' + stil + '" href="' + esc(portal.href) + '"' + utat(portal) + '>' + esc(text) + (portal.inne ? '' : bik('ut')) + '</a>'; };
    // Nu: ikon och rubrik, innehållet vid första bygget, stegmätaren, chips, videolänken och Öppna portalen
    var ikon = v.ton === 'nu' ? '<i class="snurr"></i>' : v.ton === 'klar' ? '✓' : v.ton === 'fel' ? esc(v.ikon) : v.ton === 'vila' ? bik('bok') : '';
    var m = v.mater, mater = m ? '<div class="segment" role="img" aria-label="Steg ' + m.nr + ' av ' + m.av + '" style="grid-template-columns:repeat(' + m.av + ',1fr)">' + m.steg.map(function (s) { return '<i class="' + (s.lage === 'fel' ? 'stopp' : s.lage) + '" title=""' + esc(s.namn) + '"' + (s.lage === 'kor' ? ' style="--del:' + Math.round(m.del * 100) + '%"' : '') + '></i>'; }).join('') + '</div>' +
      bchips([{ text: 'Steg ' + m.nr + ' av ' + m.av, stil: 'stark' }, { text: m.namn }].concat(m.text ? [{ text: m.text }] : [])) : '';
    // .videorad har ingen egen stil; klassen är krok för proven (tests/ui/uppstart.js)
    var video = v.video && portal ? '<span class="chips videorad"><a class="chip lankchip" href="' + esc(U.lankTill(portal, v.video.hash)) + '"' + utat(portal) + '>' + bik('video') + esc(v.video.text) + '</a></span>' : '';
    var nu = '<div class="block nu t-' + v.ton + '" role="status">' + blockrubrik(v.ton === 'vila' ? 'pil' : 'nu', v.rubrik) +
      '<div class="lage"><span class="lageikon t-' + v.ton + '" aria-hidden="true">' + ikon + '</span><span class="titel">' + esc(v.titel) + '</span></div>' +
      (v.innehall.length ? '<div class="innehall">' + v.innehall.map(function (x, i) { return '<span>' + bik(INNEHALLIKON[i] || 'lista') + esc(x) + '</span>'; }).join('') + '</div>' : '') +
      mater + bchips(v.chips) + (video && !v.video.iDetaljer ? video : '') +
      (v.portal && portal ? '<div>' + lank('Öppna portalen', v.portal === 'sek' ? 'sek liten' : 'prim') + '</div>' : '') + '</div>';
    // Höger: blocket med huvudknappen (Nästa steg, Plugga under tiden, Gör så här:) och Kön
    var hoger = '';
    if (v.gor) hoger += '<div class="block gor t-' + v.ton + '">' + blockrubrik(v.gor.omval ? 'om' : 'pil', v.gor.rubrik) +
      // Bygg om ett kapitel, utfällt (kort 6.6/07): välj kapitel, sedan Bygg om. Inget startar på själva valet.
      (v.gor.omval ? '<span class="fraga">Vilket kapitel?</span><div class="omval" role="group" aria-label="Vilket kapitel?">' + v.gor.omval.map(function (x) {
        return '<button type="button" data-omkap="' + esc(x.nr) + '" aria-pressed="' + x.vald + '" aria-label="Kapitel ' + esc(x.nr) + '">' + esc(x.nr) + '</button>';
      }).join('') + '</div>' : '') + v.gor.val.map(function (x) {
      var kn = x.vad === 'omval' ? '<button type="button" class="knapp ' + x.stil + '" data-omoppna>' + bik('om') + esc(x.text) + '</button>'
        : x.vad === 'bygg' ? '<button type="button" class="knapp ' + x.stil + '" data-bygg="grund"' + (x.kapitel ? ' data-kapitel="' + esc(x.kapitel.join(',')) + '"' : '') + (x.om ? ' data-om' : '') + (x.av ? ' disabled' : '') + '>' + esc(x.text) + '</button>'
        : lank(x.text, x.stil);
      if (x.avbryt) return '<div class="byggval">' + bchips(x.chips) + kn + '<button type="button" class="knapp sek" data-omavbryt>' + esc(x.avbryt) + '</button></div>';
      return '<div class="byggval">' + kn + bchips(x.chips) + '</div>';
    }).join('') + '</div>';
    if (v.ko) hoger += '<div class="block ko">' + blockrubrik('lista', 'Kön') + v.ko.rader.map(function (r, i) {
      return '<div class="korad"><span class="nr" aria-hidden="true">' + (i + 1) + '</span><span><span class="namn">' + esc(r.namn) + '</span> ' + bchips([{ text: r.text }]) + '</span><button type="button" class="knapp sek liten" data-kobort="' + esc(r.typ + ':' + r.nr) + '">Ta bort ur kön</button></div>';
    }).join('') + (v.ko.lagg ? '<div class="val"><button type="button" class="knapp ' + v.ko.lagg.stil + '" data-kolagg="' + esc(v.ko.lagg.nr) + '">' + esc(v.ko.lagg.text) + '</button>' + bchips([{ text: v.ko.lagg.efter }]) + '</div>' : '') + '</div>';
    var vanster = nu + byggDetaljer(b, bl, id, v.video && v.video.iDetaljer ? video : '');
    return '<div class="byggruta" id="byggruta"><div class="rubrikrad"><b>Bygga portalen</b>' + marken + '</div>' +
      '<div class="spalter' + (hoger ? '' : ' en') + '"><div class="vanster">' + vanster + '</div>' + (hoger ? '<div class="hoger">' + hoger + '</div>' : '') + '</div></div>';
  }
  // Detaljer: stegen, de senaste loggraderna, felet, vad portalen har och videon vid fel (bakom utfällningen; kort
  // 6.6/05). Kapitlen står i märkena och starttiden i loggen, så de blir chips bara när de annars inte syns.
  // Ett steg som stannat har klassen stopp, inte fel: den allmänna .fel är felrutan nere i hörnet.
  function byggDetaljer(b, bl, id, video) {
    if (!b || bl === 'ingen') return '';
    var st = b.steg || {}, visaSteg = bl === 'kor' || bl === 'startar' || Object.keys(st).length, logg = (b.logg || []).slice(-4).reverse(), klar = bl === 'klar' || bl === 'vantar';
    var ord = b.ordning && b.ordning.length ? b.ordning : U.BYGGORDNING, kl = U.kapitelLage(b);
    var delar = klar && !(bl === 'klar' && kl && !U.byggVal(b, bl)) ? U.delarRader(kl ? { tentor: (b.delar || {}).tentor, blad: (b.delar || {}).blad } : b.delar) : [];
    var fel = bl === 'fel' && b.fel ? b.fel : '';
    if (!visaSteg && !logg.length && !delar.length && !fel && !video) return '';
    var summa = (klar && visaSteg ? [{ text: ord.filter(function (s) { return st[s] && (st[s].lage === 'klar' || st[s].lage === 'hoppad'); }).length + ' av ' + ord.length + ' steg' }] : [])
      .concat(b.startad && !klar && bl !== 'startar' && (b.logg || []).length > 4 ? [{ ikon: 'klocka', text: 'startade ' + U.klocka(b.startad) }] : []);
    var ikon = { klar: '✓', kor: '', fel: '!', hoppad: '–', vantar: '' }, h = '';
    if (visaSteg) h += '<div><h4>Steg</h4><ol class="byggsteg">' + ord.map(function (sid) {
      var x = st[sid] || { lage: 'vantar' }, l = bl === 'tyst' && x.lage === 'kor' ? 'fel' : x.lage;
      return '<li class="' + esc(l === 'fel' ? 'stopp' : l) + '"><span class="bi" aria-hidden="true">' + (l === 'kor' ? '<i class="snurr"></i>' : ikon[l] || '') + '</span><span><b>' + esc(U.BYGGSTEG[sid] || sid) + '</b>' + (x.text ? '<span class="dampad"> · ' + esc(x.text) + '</span>' : '') + '</span></li>';
    }).join('') + '</ol></div>';
    if (logg.length) h += '<div><h4>Senaste händelserna</h4><ul class="bygglogg">' + logg.map(function (r) { return '<li><span class="mono">' + esc(U.klocka(r.t)) + '</span>' + esc(r.text) + '</li>'; }).join('') + '</ul></div>';
    if (fel) h += '<div><h4>Felet</h4><div class="felkod">' + esc(fel) + '</div></div>';
    if (delar.length) h += '<div class="delar"><h4>Portalen har</h4>' + bchips(delar.map(function (d) { return { text: d }; })) + '</div>';
    if (video) h += '<div><h4>Video</h4>' + video + '</div>';
    return '<details class="byggdetaljer" data-kurs="' + esc(id) + '"' + (detaljerOppna[id] ? ' open' : '') + '><summary>' + bik('vik', 'pil') + 'Detaljer' + bchips(summa) + '</summary><div class="detaljinnehall">' + h + '</div></details>';
  }
  var MCPFEL = { server_not_connected: 'Connectorn Claude Code Remote är inte tillagd. Lägg till den under Inställningar → Connectors och försök igen.',
    needs_reauth: 'Claude Code Remote behöver anslutas igen under Inställningar → Connectors.', not_in_manifest: 'Sidan fick inte tillåtelse att starta bygget.',
    not_granted: 'Sidan fick inte tillåtelse att använda Claude Code Remote.', consent_required: 'Tillåt sidan att använda Claude Code Remote och försök igen.',
    rate_limited: 'För många försök just nu. Vänta en stund.', tool_error: 'Bygget kunde inte startas.' };
  // Bygg om ett kapitel är utfällt, per kurs: '' innan ett kapitel är valt, annars kapitlet (kort 6.6/07); bara under besöket.
  var omBygg = {};
  function stangOmBygg() { delete omBygg[vy.id]; ljud('av'); render(false); fokusera('[data-omoppna]'); }
  // om = gör om kapitlets innehåll (Bygg om, BESLUT 2026-12-22); utan om görs inget som redan är byggt om.
  function startaBygg(del, kapitel, om) {
    var id = vy.id, b = bygg[id] || {};
    delete omBygg[id];
    if (!mcp || !byggConf) { visaFel('Bygget kan bara startas när sidan är öppen i Claude.'); return; }
    var start = { status: 'startar', del: del, startad: nu(), uppdaterad: nu(), kapitel: kapitel && kapitel.length ? kapitel : null, delar: b.delar || null, ordning: b.ordning || [], steg: {}, logg: (b.logg || []).concat([{ t: nu(), text: 'Bygget startat från Mina kurser.' }]).slice(-60), portal: b.portal || null, fel: null, sammanfattning: null, videoforslag: null, om: !!om };
    bygg[id] = start; ljud('klar'); render(false);
    db.doc('bygg/' + id).set(start).then(function () {
      return mcp.callTool('Claude Code Remote', 'fire_trigger', { trigger_id: byggConf.trigger, text: JSON.stringify(Object.assign({ sida: byggConf.sida, kurs: id, del: del, motor: byggConf.motor, modell_skriv: byggConf.modell || 'sonnet' }, start.kapitel ? { kapitel: start.kapitel } : {}, om ? { om: true } : {})) });
    }).catch(function (e) {
      var t = MCPFEL[e && e.code] || 'Bygget kunde inte startas (' + ((e && e.code) || 'okänt fel') + ').';
      var f = Object.assign({}, start, { status: 'fel', fel: t, uppdaterad: nu() });
      bygg[id] = f; db.doc('bygg/' + id).set(f).catch(function () {});
      ljud('av'); visaFel(t); render(false);
    });
  }
  // Ny kurs på en sida (kort 6.7/02, BESLUT 2026-12-05): namn, släppzon, fem delar som fälls ut på plats och byggrutan.
  // Utfällda delar per kurs, bara under besöket. En del som visats utfälld står kvar så tills man fäller ihop den eller
  // släpper filer i den samlade zonen, så att Gamla tentor inte stängs mitt i en uppladdning.
  var oppenNu = {}, hashTillampad = null;
  var UNDERRUBRIK = { kursplan: 'Kursplan', schema: 'Tentadatum och schema', info: 'Kursinformation och övrigt material' };
  function delOppen(id, d) {
    var o = oppenNu[id] = oppenNu[id] || {};
    if (o[d.id] === undefined && d.oppen) o[d.id] = true;
    return o[d.id] !== undefined ? o[d.id] : d.oppen;
  }
  // Frågor i en del (kort 01): bara när det finns ett riktigt val.
  function fragaHtml(f) {
    if (f.typ === 'bok') return '<div class="kontroll" role="group" aria-label="Kursböcker"><span><b>' + f.antal + ' filer ligger som kursböcker.</b> Hör de till samma bok?</span>' +
      '<button type="button" class="knapp sek liten" data-bokja>Ja, samma bok</button><button type="button" class="knapp sek liten" data-bokflera="' + f.antal + '">Olika böcker</button></div>';
    return '';
  }
  function delHtml(k, d) {
    var o = delOppen(vy.id, d), inre = d.steg.map(function (st) {
      var s = STEG[stegIndex(st)];
      return '<div class="delgrupp">' + (d.steg.length > 1 ? '<h3>' + esc(UNDERRUBRIK[st]) + '</h3>' : '') + stegInnehall(s, k) + '</div>';
    }).join('');
    return '<section class="kdel' + (o ? ' oppen' : '') + '" id="del-' + d.id + '"><button type="button" class="delrad" data-kdel="' + d.id + '" aria-expanded="' + o + '" aria-controls="delinre-' + d.id + '">' +
      '<span class="m ' + d.lage + '" aria-hidden="true">' + (d.lage === 'klart' ? '✓' : d.lage === 'kolla' ? '!' : '') + '</span>' +
      '<span class="t"><b>' + esc(d.namn) + '</b><span data-delrad="' + d.id + '">' + esc((d.fragor.length ? d.fragor.length + (d.fragor.length === 1 ? ' fråga · ' : ' frågor · ') : '') + d.rad) + '</span></span><span class="pil" aria-hidden="true">›</span></button>' +
      '<div class="delinre" id="delinre-' + d.id + '">' + d.fragor.map(fragaHtml).join('') + inre + '</div></section>';
  }
  function renderKurs() {
    var k = kurser[vy.id];
    // en kurs som märkts som borttagen visas som en kurs som saknas (kort 6.6/04)
    if (!k || k.borttagen) return lage === 'laddar' ? '<p class="dampad">Laddar …</p>' : '<div class="tom"><b>Kursen finns inte.</b><a class="knapp sek" href="#">Till Mina kurser</a></div>';
    var mal = vy.steg ? U.delForSteg(vy.steg) : null;
    if (mal && mal !== 'bygg' && hashTillampad !== location.hash) { oppenNu[vy.id] = oppenNu[vy.id] || {}; oppenNu[vy.id][mal] = true; }
    hashTillampad = location.hash;
    return '<div class="ensida"><a class="liten tillbaka" href="#">← Mina kurser</a><section class="kortyta"><div class="kortinre" id="kortinre">' +
      '<div class="sidhuvud"><h1 tabindex="-1">' + esc(k.namn || 'Ny kurs') + '</h1>' + tabortLank(vy.id) + '</div>' +
      (fraga === vy.id ? '<div class="bekrafta" role="group" aria-label="Ta bort ' + esc(k.namn || 'Ny kurs') + '"><h3>Ta bort ' + esc(k.namn || 'Ny kurs') + '?</h3>' + fragInnehall(vy.id) + '</div>' : '') +
      stegInnehall(STEG[0], k) +
      '<div class="dellista">' + U.delar(k).map(function (d) { return delHtml(k, d); }).join('') + '</div>' +
      byggRuta(k) + '</div></section></div>';
  }
  // Delarnas markering och rad utan att rita om fälten (fokus och markör ligger kvar).
  function uppdateraNav() {
    var k = kurser[vy.id]; if (!k || vy.vy !== 'kurs') return;
    U.delar(k).forEach(function (d) {
      var r = document.querySelector('[data-delrad="' + d.id + '"]'), m = document.querySelector('#del-' + d.id + ' .m');
      if (r) r.textContent = (d.fragor.length ? d.fragor.length + (d.fragor.length === 1 ? ' fråga · ' : ' frågor · ') : '') + d.rad;
      if (m) { m.className = 'm ' + d.lage; m.textContent = d.lage === 'klart' ? '✓' : d.lage === 'kolla' ? '!' : ''; }
    });
    var b = document.querySelector('[data-bygg]'); if (b && !b.hasAttribute('data-kapitel') && !b.hasAttribute('data-om')) b.disabled = !byggConf || !U.kanBygga(k);
  }

  /* ---------- Rita ---------- */
  // Knappar utan id (ta bort kurs, kort 6.6/04; Bygg om ett kapitel, kort 6.6/07): fokus hittas igen med data-attributet.
  function fokusKnapp() {
    var ae = document.activeElement, sel = null;
    if (ae && mainEl.contains(ae)) ['data-mer', 'data-angra', 'data-tabort', 'data-avbryt', 'data-gra', 'data-omoppna', 'data-omkap', 'data-omavbryt'].forEach(function (n) { if (!sel && ae.hasAttribute(n)) sel = '[' + n + (ae.getAttribute(n) ? '="' + ae.getAttribute(n) + '"' : '') + ']'; });
    return sel;
  }
  // Bara byggrutan, när bygget rapporterar eller tiden går; fokus i den står kvar.
  function ritaByggruta() {
    var br = document.getElementById('byggruta'); if (!br || vy.vy !== 'kurs' || !kurser[vy.id]) return false;
    var sel = br.contains(document.activeElement) ? fokusKnapp() : null, t = document.createElement('div');
    t.innerHTML = byggRuta(kurser[vy.id]); br.replaceWith(t.firstChild); if (sel) fokusera(sel);
    return true;
  }
  function render(bytte) {
    vy = las(location.hash);
    if (visaPortal(bytte)) return;
    var fokus = document.activeElement && document.activeElement.id, pos = fokus && document.activeElement.selectionStart;
    var fknapp = fokus ? null : fokusKnapp();
    mainEl.innerHTML = vy.vy === 'kurs' ? renderKurs() : vy.vy === 'villkor' ? renderVillkor() : renderLista() + '<p class="villkorlank"><a class="lank" href="#villkor">Integritet och villkor</a><button type="button" class="lank" data-rapport>Fel eller förslag?</button></p>';
    figurbilder();
    document.title = vy.vy === 'kurs' && kurser[vy.id] && !kurser[vy.id].borttagen ? (kurser[vy.id].namn || 'Ny kurs') + ' · Mina kurser' : vy.vy === 'villkor' ? 'Integritet och villkor · Mina kurser' : 'Mina kurser';
    if (bytte) {
      var k = document.getElementById('kortinre') || mainEl;
      var h1 = mainEl.querySelector('h1'); if (h1) h1.focus({ preventScroll: true });
      var mal = vy.vy === 'kurs' && vy.steg ? U.delForSteg(vy.steg) : null, mEl = mal && document.getElementById(mal === 'bygg' ? 'byggruta' : 'del-' + mal);
      if (mEl) mEl.scrollIntoView({ block: 'start', behavior: lugn() ? 'auto' : 'smooth' }); else window.scrollTo(0, 0);
      var forsta = mainEl.querySelector('#kortinre input[type=text]'); if (forsta && !forsta.value && !mEl) forsta.focus();
      if (fokusEfter) { fokusera(fokusEfter); fokusEfter = null; }
    } else if (fknapp) fokusera(fknapp);
    else if (fokus) { var e = document.getElementById(fokus); if (e) { e.focus(); try { if (pos != null) e.setSelectionRange(pos, pos); } catch (x) { /* datum */ } } }
  }
  // Figurvalet visar samma exempelfigur i båda korten: låst i det platta, vickande och vridbar i 3D (kort 6.7/03).
  var EXEMPELFIGUR = { axlar: true, objekt: [{ typ: 'plan', normal: [0.5, -0.8, 1], punkt: [0, 0, 0], etikett: 'π' },
    { typ: 'linje', punkt: [0, 0, 0], riktning: [1, -0.6, 1.1], etikett: 'L' }, { typ: 'punkt', p: [0, 0, 0], etikett: 'P' }] };
  function figurbilder() {
    if (!window.Figur3D) return;
    mainEl.querySelectorAll('[data-figbild]').forEach(function (el) {
      var tre = el.getAttribute('data-figbild') === '3d';
      try { window.Figur3D.montera(el, EXEMPELFIGUR, { hojd: 150, skala: 0.3, vinkel: [0.6, 0.7], last: !tre, vicka: tre, tyst: true }); } catch (e) { el.remove(); }
    });
  }
  /* ---------- Kursen i samma fönster (BESLUT 2026-12-23) ---------- */
  // Kursens sida kurs.html i en ram. Den får kursens data, sin del av databasen och vägen tillbaka genom window.__kurs
  // (sida/app.js). Ramen ligger kvar gömd när man går till Mina kurser, så att kursen står där man lämnade den; den
  // byts när en annan kurs öppnas eller när ett bygge har gjort ny data.
  var portalEl = document.getElementById('portal'), sidaEl = document.querySelector('.sida'), oppen = null, ramlos = false;
  function stangPortal(raderas) { if (!oppen) return; if (oppen.db) oppen.db.stang(raderas); portalEl.textContent = ''; oppen = null; }
  function portalClaude(o) {
    var use = function (n) { return window.claude.use(n); };
    return { use: function (n) {
      if (n === 'db') return use('db').then(function (d) { if (!d) return null; o.db = U.portalDb(d, o.id); if (oppen !== o) o.db.stang(); return o.db; });
      if (n === 'sample') return use('sample').then(U.portalSample);
      if (n === 'mcp') return use('mcp').then(function (m) { return m ? { callTool: function (s, v, x) { return m.callTool(s, v, U.ren(x)); } } : null; });
      return Promise.resolve(null);
    } };
  }
  function fonsterKlass(el) {
    el.classList.toggle('utan-titelrad', document.documentElement.classList.contains('utan-titelrad')); el.classList.toggle('utan-ram', ramlos);
  }
  // Ger true när vyn är en portal (då ritas inget annat).
  function visaPortal(bytte) {
    var ar = vy.vy === 'portal', p = ar && portaler[vy.id], finns = ar && U.harPortal(p) && !(kurser[vy.id] || {}).borttagen;
    portalEl.hidden = !finns; sidaEl.inert = finns; document.documentElement.classList.toggle('iportal', finns);
    if (!ar) return false;
    if (!finns) {
      if (bytte && oppen && oppen.id === vy.id) stangPortal();
      document.title = 'Mina kurser';
      mainEl.innerHTML = lage === 'laddar' || (lage === 'ok' && !portalerLasta) ? '<p class="dampad">Öppnar kursen …</p>'
        : '<a class="liten tillbaka" href="#">← Mina kurser</a><div class="tom"><b>Portalen finns inte här.</b><span>Kursen kan vara borttagen eller inte byggd än.</span></div>';
      return true;
    }
    if (oppen && oppen.fel && bytte) stangPortal();
    if (oppen && oppen.id === vy.id && (oppen.data === p.data || !bytte)) {
      if (!oppen.ram) return true;
      document.title = oppen.titel;
      if (bytte) { if (vy.inre) oppen.ram.contentWindow.location.hash = vy.inre; oppen.ram.focus(); }
      return true;
    }
    stangPortal();
    var o = oppen = { id: vy.id, data: p.data, inre: vy.inre, titel: (kurser[vy.id] || {}).namn || 'Kurs', ram: null, db: null };
    document.title = o.titel;
    portalEl.innerHTML = '<div class="sida"><p class="dampad">Öppnar kursen …</p></div>';
    fetch('/_blob/' + o.data).then(function (r) { if (!r.ok) throw new Error('svar ' + r.status); return r.text(); }).then(function (text) {
      if (oppen !== o) return;
      JSON.parse(text);
      window.__kurs = { id: o.id, data: text, claude: portalClaude(o), fonsterKlass: fonsterKlass,
        titel: function (t) { o.titel = t; if (oppen === o && !portalEl.hidden) document.title = t; },
        tillbaka: function (h) { location.hash = h || '#'; },
        // Claude öppnar bara webblänkar som klickas i det yttre fönstret, aldrig i ramen
        oppna: function (url) {
          var l = document.createElement('a'); l.href = url; l.target = '_blank'; l.rel = 'noopener'; l.hidden = true;
          document.body.appendChild(l); l.click(); l.remove();
        } };
      var f = document.createElement('iframe'); f.title = o.titel; f.src = 'kurs.html' + o.inre;
      o.ram = f; portalEl.textContent = ''; portalEl.appendChild(f);
      f.addEventListener('load', function () { if (oppen === o && !portalEl.hidden) f.focus(); });
    }).catch(function () {
      if (oppen !== o) return;
      o.fel = true;
      portalEl.innerHTML = '<div class="sida"><a class="liten tillbaka" href="#">← Mina kurser</a><div class="tom"><b>Kursen kunde inte öppnas.</b><span>Kontrollera anslutningen och försök igen.</span><button type="button" class="knapp prim" data-portaligen>Försök igen</button></div></div>';
    });
    return true;
  }

  /* ---------- Windows-fönstret utan titelrad (BESLUT 2026-12-23) ---------- */
  var skrivbord = null, foreStor = null, lagra = { las: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, skriv: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* privat läge */ } } };
  function provaRam(klick, forsok) {
    return U.utanRam(skrivbord, lagra, klick).then(function (l) {
      ramlos = l === 'borta'; document.documentElement.classList.toggle('utan-ram', ramlos);
      if (oppen && oppen.ram && oppen.ram.contentDocument) fonsterKlass(oppen.ram.contentDocument.documentElement);
      document.getElementById('utanram').hidden = l !== 'fraga';
      if (l === 'okand' && forsok < 3) setTimeout(function () { provaRam(false, forsok + 1); }, 3000);
    });
  }
  // Fönstret syns igen: ikonen vid klockan behövs inte längre
  var gomt = 0;
  function framme() { if (gomt && Date.now() - gomt > 500 && document.visibilityState === 'visible') { gomt = 0; skrivbord.tray.remove().catch(function () {}); } }
  document.addEventListener('visibilitychange', framme); window.addEventListener('focus', framme);
  function ikonBild() { // märket överst på sidan, 64 px
    var c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 64; x.scale(64 / 24, 64 / 24); x.translate(-2, -2);
    x.fillStyle = '#2F5BD3'; x.beginPath(); x.roundRect(2, 2, 24, 24, 7); x.fill();
    x.strokeStyle = '#FFFFFF'; x.lineWidth = 2.2; x.lineCap = 'round'; x.stroke(new Path2D('M9 9h10M9 14h10M9 19h6'));
    return c.toDataURL('image/png');
  }
  function fonsterKnapp(vad) {
    var w = skrivbord && skrivbord.window, s = window.screen; if (!w) return;
    if (vad === 'min') { w.hide().catch(function () {}); return; }
    if (vad === 'stang') {
      slutfor(); gomt = 0;
      U.gomFonster(skrivbord, ikonBild()).then(function () { gomt = Date.now(); }).catch(function () { visaFel('Krysset behöver ikonen vid klockan. Tryck Alt + mellanslag, välj Permissions och tillåt den.'); });
      return;
    }
    w.getBounds().then(function (b) {
      var r = U.storaFonstret(b, { x: s.availLeft || 0, y: s.availTop || 0, width: s.availWidth, height: s.availHeight }, foreStor);
      foreStor = r.minns; return w.setBounds(r.till);
    }).catch(function () {});
  }
  function gaTill(steg) {
    var ny = '#k-' + vy.id + '/' + steg;
    if (location.hash === ny) { hashTillampad = null; render(true); } else location.hash = ny;
  }
  var fokusEfter = null;
  window.addEventListener('hashchange', function () {
    // en annan kurs öppnas: raden "är borttagen" försvinner och kursen raderas (kort 6.6/04)
    var ny = las(location.hash); if (ny.vy === 'kurs') slutfor(ny.id);
    meny = null; fraga = null;
    render(true);
  });

  /* ---------- Filer ---------- */
  var pdfLib = null;
  function laddaPdfLib() {
    if (pdfLib) return pdfLib;
    pdfLib = new Promise(function (res, rej) { var s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js'; s.crossOrigin = 'anonymous'; s.integrity = 'sha512-z8IYLHO8bTgFqj+yrPyIJnzBDf7DDhWwiEsk4sY+Oe6J2M+WQequeGS7qioI5vT6rXgVRb4K1UVQC5ER7MKzKQ=='; s.onload = function () { res(window.PDFLib); }; s.onerror = function () { pdfLib = null; rej(new Error('pdf-lib')); }; document.head.appendChild(s); });
    return pdfLib;
  }
  // En PDF över gränsen delas i delar; en del som ändå blir för stor delas igen.
  function delaPdf(fil, uppdatera) {
    return laddaPdfLib().then(function (P) { return fil.arrayBuffer().then(function (buf) { return P.PDFDocument.load(buf, { ignoreEncryption: true }); }).then(function (doc) {
      var ut = [];
      function del(fran, till) {
        return P.PDFDocument.create().then(function (ny) {
          var idx = []; for (var i = fran; i <= till; i++) idx.push(i);
          return ny.copyPages(doc, idx).then(function (sidor) { sidor.forEach(function (s) { ny.addPage(s); }); return ny.save(); });
        }).then(function (bytes) {
          if (bytes.length > U.MAX && till > fran) { var mitt = Math.floor((fran + till) / 2); return del(fran, mitt).then(function () { return del(mitt + 1, till); }); }
          if (bytes.length > U.MAX) throw { code: 'too_large' };
          ut.push({ bytes: bytes, fran: fran, till: till }); uppdatera('Delar upp … ' + ut.length);
        });
      }
      // bokmärken och sidnummer följer inte med delarna: läses här och sparas på första delen
      var struktur = null;
      try { struktur = window.PdfStruktur ? window.PdfStruktur.pdfStruktur(P, doc) : null; } catch (e) { struktur = null; }
      return U.delaPlan(doc.getPageCount(), fil.size).reduce(function (p, r) { return p.then(function () { return del(r[0], r[1]); }); }, Promise.resolve()).then(function () { return { delar: ut, sidor: doc.getPageCount(), struktur: struktur }; });
    }); });
  }
  var FELTEXT = { too_large: 'För stor (högst 20 MB per fil).', unsupported_type: 'Filtypen tas inte emot. Spara som PDF eller bild först.', quota_or_state: 'Lagringen är full för den här sidan.', not_granted: 'Uppladdning kräver behörighet att redigera sidan.', invalid_request: 'Filen kunde inte läsas.', store_unavailable: 'Lagringen svarar inte just nu. Försök igen.' };
  function laggTill(grupp, lista, extra) {
    var id = vy.id;
    Array.prototype.forEach.call(lista, function (fil) {
      var t = U.filtyp(fil.name), p = { tmp: Math.random().toString(36).slice(2), namn: fil.name, text: 'Laddar upp …' };
      laddar[grupp] = (laddar[grupp] || []).concat([p]);
      var rita = function () { if (vy.id === id) render(false); };
      if (!t.ok) { p.fel = 'Tas inte emot. ' + t.tips; rita(); return; }
      if (fil.size > U.MAX && t.ext !== 'pdf') { p.fel = FELTEXT.too_large; rita(); return; }
      rita();
      var upp = function (blob, namn, del) {
        return assets.upload(blob, { type: t.typ }).then(function (r) { var x = { id: r.id, namn: namn, storlek: r.sizeBytes, typ: r.contentType, tillagd: nu() }; if (extra) Object.keys(extra).forEach(function (n) { x[n] = extra[n]; }); if (del) { x.delAv = p.tmp; x.sidor = del; } return x; });
      };
      var jobb = fil.size > U.MAX ? delaPdf(fil, function (x) { p.text = x; rita(); }).then(function (r) {
        var n = r.delar.length;
        return r.delar.reduce(function (pr, d, i) { return pr.then(function (acc) { p.text = 'Laddar upp del ' + (i + 1) + ' av ' + n + ' …'; rita();
          return upp(new Blob([d.bytes], { type: 'application/pdf' }), fil.name, 's. ' + (d.fran + 1) + '–' + (d.till + 1)).then(function (x) {
            if (i === 0 && r.struktur) { x.bokmarken = r.struktur.bokmarken; x.sidnummer = r.struktur.sidnummer; x.toppar = r.struktur.toppar || []; }
            return acc.concat([x]); }); }); }, Promise.resolve([]));
      }) : upp(fil, fil.name).then(function (x) { return [x]; });
      jobb.then(function (nya) {
        andra(id, function (k) { k.filer = k.filer || {}; k.filer[grupp] = (k.filer[grupp] || []).concat(nya); if (k.hoppat) delete k.hoppat[STEG_FOR[grupp]]; }, true);
        laddar[grupp] = laddar[grupp].filter(function (x) { return x !== p; });
        ljud('fil'); rita();
      }).catch(function (e) {
        if (window.console) console.warn('uppladdning', e);
        if ((laddar[grupp] || []).indexOf(p) < 0) laddar[grupp] = (laddar[grupp] || []).concat([p]); p.fel = FELTEXT[e && e.code] || (e && e.message === 'pdf-lib' ? 'Delningen av PDF:en kunde inte laddas. Försök igen.' : 'Uppladdningen misslyckades.'); ljud('av'); rita(); });
    });
  }
  var STEG_FOR = { tentor: 'tentor', bok: 'bok', lektioner: 'bok', kursplan: 'kursplan', schema: 'schema', info: 'info', ovrigt: 'info' };
  function flytta(fran, i, till) {
    var id = vy.id, f = ((kurser[id].filer || {})[fran] || [])[i]; if (!f || !till) return;
    var ids = (f.delAv ? kurser[id].filer[fran].filter(function (x) { return x.delAv === f.delAv; }) : [f]).map(function (x) { return x.id; });
    andra(id, function (k) {
      var med = k.filer[fran].filter(function (x) { return ids.indexOf(x.id) >= 0; });
      k.filer[fran] = k.filer[fran].filter(function (x) { return ids.indexOf(x.id) < 0; });
      k.filer[till] = (k.filer[till] || []).concat(med.map(function (x) { delete x.provtenta; delete x.osaker; return x; }));
      if (k.hoppat) delete k.hoppat[STEG_FOR[till]];
    }, true);
    ljud('klick'); render(false);
    sparEl.textContent = 'Flyttad till ' + U.GRUPPER.filter(function (g) { return g[0] === till; })[0][1];
  }
  function taBort(grupp, i) {
    var id = vy.id, f = ((kurser[id].filer || {})[grupp] || [])[i]; if (!f) return;
    var bort = f.delAv ? kurser[id].filer[grupp].filter(function (x) { return x.delAv === f.delAv; }) : [f];
    var bortId = bort.map(function (x) { return x.id; });
    andra(id, function (k) { k.filer[grupp] = k.filer[grupp].filter(function (x) { return bortId.indexOf(x.id) < 0; }); }, true);
    ljud('av'); render(false);
    if (assets) bort.forEach(function (x) { assets.delete(x.id).catch(function () { /* filen ligger kvar i lagret; städas senare */ }); });
  }


  /* ---------- Samlad släppzon med hjul (FORBATTRINGAR 15, BESLUT 2026-11-11) ---------- */
  var HJULNAMN = { tentor: 'Tentor', bok: 'Kursbok', lektioner: 'Lektionsblad', kursplan: 'Kursplan', schema: 'Schema', info: 'Kursinfo', ovrigt: 'Övrigt' };
  var sorterat = {}; // per kurs, bara under besöket: { text, ej: [namn] }
  function osakraKvar(k) { var n = 0; U.GRUPPER.forEach(function (g) { ((k.filer || {})[g[0]] || []).forEach(function (f, i, l) { if (f.osaker && !(f.delAv && i > 0 && l[i - 1].delAv === f.delAv)) n++; }); }); return n; }
  function sorteringsRuta(k) {
    var s = sorterat[vy.id], kvar = osakraKvar(k), text = s ? s.text : (kvar && k.sortering ? k.sortering : '');
    if (!text && !kvar) return '';
    return '<div class="sortrad" role="status"><span><b>' + esc(text || (kvar + (kvar === 1 ? ' osäker fil' : ' osäkra filer'))) + '</b>' +
      (kvar ? '<span>Osäkra filer ligger i Övrigt material tills de flyttas eller behålls.</span>' : '<span>Fel sorterade filer flyttas med Flytta … i steget.</span>') +
      (s && s.ej.length ? '<span class="felt">Tas inte emot: ' + esc(s.ej.join(', ')) + '. Spara som PDF eller bild först.</span>' : '') + '</span>' +
      (kvar ? '<button type="button" class="knapp sek liten" data-ga="info">Granska</button>' : '') + '</div>';
  }
  function samladZon(k) {
    if (k.samladDold) return '<p class="samlad-visa"><button type="button" class="lank" data-samlad-visa>Visa den samlade släppzonen</button></p>';
    return '<div class="falt samlad"><span class="etikett">Alla filer på en gång <span class="svag">(valfritt)</span></span>' +
      '<label class="slapp" data-samlad><input type="file" data-samlad-fil multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.md,.csv,.json,application/pdf,image/*"' + (assets ? '' : ' disabled') + '>' +
      '<b>' + (assets ? 'Släpp kursens filer här' : 'Uppladdning kräver att sidan är öppen i Claude') + '</b><span class="mus">Ett hjul visas under draget: släpp i mitten för att sortera filerna in i delarna nedan, eller på en del för att lägga alla där. PDF, bilder och textfiler.</span><span class="peka">Tryck för att välja filer. De sorteras in i delarna nedan.</span></label>' +
      sorteringsRuta(k) + '<div class="samlad-fot"><button type="button" class="lank" data-samlad-dolj>Dölj</button></div></div>';
  }
  // Gissad grupp per fil. Osäkra PDF:er läses med pdf-lib (sidantal, bokmärken, titel) innan de hamnar i Övrigt.
  function gissa(fil) {
    var g = U.gissaGrupp(fil.name);
    if (!g.osaker || U.filtyp(fil.name).ext !== 'pdf') return Promise.resolve(g);
    return laddaPdfLib().then(function (P) { return fil.arrayBuffer().then(function (b) { return P.PDFDocument.load(b, { ignoreEncryption: true, updateMetadata: false }); }).then(function (doc) {
      var bm = 0; try { bm = ((window.PdfStruktur && window.PdfStruktur.pdfStruktur(P, doc)) || {}).bokmarken.length || 0; } catch (e) { bm = 0; }
      var titel = ''; try { titel = doc.getTitle() || ''; } catch (e) { titel = ''; }
      return U.gissaGrupp(fil.name, { sidor: doc.getPageCount(), bokmarken: bm, titel: titel });
    }); }).catch(function () { return g; });
  }
  function sortera(filer) {
    if (!assets || !filer.length) return;
    var id = vy.id, ej = filer.filter(function (f) { return !U.filtyp(f.name).ok; }).map(function (f) { return f.name; });
    var ok = filer.filter(function (f) { return U.filtyp(f.name).ok; });
    sorterat[id] = { text: 'Sorterar ' + ok.length + (ok.length === 1 ? ' fil …' : ' filer …'), ej: ej }; oppenNu[id] = {}; render(false);
    Promise.all(ok.map(gissa)).then(function (gs) {
      var per = {}, osakra = 0, grupper = {};
      gs.forEach(function (g, i) { var n = g.grupp + (g.osaker ? '|o' : ''); (grupper[n] = grupper[n] || []).push(ok[i]); per[g.grupp] = (per[g.grupp] || 0) + 1; if (g.osaker) osakra++; });
      var text = ok.length ? U.sorteringsrad(per, osakra) : '';
      sorterat[id] = { text: text, ej: ej };
      if (osakra) andra(id, function (k) { k.sortering = text; }, true);
      Object.keys(grupper).forEach(function (n) { var d = n.split('|'); laggTill(d[0], grupper[n], d[1] ? { osaker: true } : null); });
      if (!ok.length) render(false);
    });
  }
  function slappTill(grupp, filer) {
    var ej = filer.filter(function (f) { return !U.filtyp(f.name).ok; }).map(function (f) { return f.name; });
    var n = filer.length - ej.length, g = U.GRUPPER.filter(function (x) { return x[0] === grupp; })[0][1];
    sorterat[vy.id] = { text: n + (n === 1 ? ' fil' : ' filer') + ' till ' + g, ej: ej };
    laggTill(grupp, filer.filter(function (f) { return U.filtyp(f.name).ok; }));
  }
  var hjul = null; // { el, cx, cy, traff, n }
  function hjulHtml(antal) {
    var H = U.HJUL, C = 190, rm = (H.R_IN + H.R_UT) / 2, n = U.GRUPPER.length, iri = '<defs><linearGradient id="iri" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="380" y2="380" gradientTransform="rotate(-30 190 190)">' +
      ['#ff6b9d', '#ffb36b', '#ffe66b', '#7dffb0', '#6bd5ff', '#8a7bff', '#e07bff', '#ff6b9d'].map(function (c, i) { return '<stop offset="' + (i / 7).toFixed(3) + '" stop-color="' + c + '"/>'; }).join('') + '</linearGradient></defs>';
    var skugga = '<svg class="skugga" viewBox="0 0 380 380" width="380" height="380">' + U.GRUPPER.map(function (g, i) { var a = U.hjulVinklar(n, i); return '<path d="' + U.hjulSektor(H.R_IN, H.R_UT, a[0], a[1], C) + '"/>'; }).join('') + '<path d="M' + (C - H.NAV) + ' ' + C + 'a' + H.NAV + ' ' + H.NAV + ' 0 1 0 ' + 2 * H.NAV + ' 0a' + H.NAV + ' ' + H.NAV + ' 0 1 0 ' + -2 * H.NAV + ' 0"/></svg>';
    return skugga + U.GRUPPER.map(function (g, i) {
      var a = U.hjulVinklar(n, i), m = (a[0] + a[1]) / 2 * Math.PI / 180, x = C + rm * Math.cos(m), y = C - rm * Math.sin(m), d = U.hjulSektor(H.R_IN, H.R_UT, a[0], a[1], C);
      return '<div class="del" data-del="' + i + '" style="transform-origin:' + x.toFixed(1) + 'px ' + y.toFixed(1) + 'px;--ut-x:' + (6 * Math.cos(m)).toFixed(2) + 'px;--ut-y:' + (-6 * Math.sin(m)).toFixed(2) + 'px">' +
        '<div class="glas" style="clip-path:path(\'' + d + '\')"></div><svg viewBox="0 0 380 380" width="380" height="380">' + (i === 0 ? iri : '') + '<path d="' + d + '"/></svg>' +
        '<span class="hjultext" style="left:' + x.toFixed(1) + 'px;top:' + y.toFixed(1) + 'px">' + esc(HJULNAMN[g[0]]) + '</span></div>';
    }).join('') + '<div class="nav"><div class="glas"></div><svg viewBox="0 0 380 380" width="380" height="380"><circle cx="190" cy="190" r="' + (H.NAV - 0.5) + '"/></svg>' +
      '<span class="hjultext"><b>Sortera</b><span>' + (antal ? antal + (antal === 1 ? ' fil' : ' filer') : 'filerna') + '</span></span></div>';
  }
  function antalIDrag(dt) { var n = 0; try { Array.prototype.forEach.call(dt.items || [], function (x) { if (x.kind === 'file') n++; }); } catch (e) { n = 0; } return n; }
  function oppnaHjul(e) {
    var r = 190, vw = window.innerWidth, vh = window.innerHeight;
    var cx = Math.min(Math.max(e.clientX || vw / 2, r + 8), vw - r - 8), cy = Math.min(Math.max(e.clientY || vh / 2, r + 8), vh - r - 8);
    if (vw < 2 * r + 16) cx = vw / 2;
    var el = document.createElement('div'); el.className = 'hjul'; el.setAttribute('aria-hidden', 'true');
    el.style.left = (cx - r) + 'px'; el.style.top = (cy - r) + 'px'; el.innerHTML = hjulHtml(antalIDrag(e.dataTransfer));
    document.body.appendChild(el); hjul = { el: el, cx: cx, cy: cy, traff: -1, n: U.GRUPPER.length, sett: Date.now() };
    var z = document.querySelector('[data-samlad]'); if (z) z.classList.add('over');
  }
  function stangHjul() { if (!hjul) return; hjul.el.remove(); hjul = null; var z = document.querySelector('[data-samlad]'); if (z) z.classList.remove('over'); }
  function siktaHjul(e) {
    var h = U.hjulTraff(e.clientX - hjul.cx, e.clientY - hjul.cy, hjul.n); hjul.sett = Date.now();
    if (h === hjul.traff) return;
    hjul.traff = h;
    Array.prototype.forEach.call(hjul.el.querySelectorAll('.del'), function (d) { d.classList.toggle('traff', Number(d.getAttribute('data-del')) === h); });
    hjul.el.querySelector('.nav').classList.toggle('traff', h === -2);
  }
  function harFiler(e) { var t = e.dataTransfer && e.dataTransfer.types; return !!t && Array.prototype.indexOf.call(t, 'Files') >= 0; }
  document.addEventListener('dragenter', function (e) {
    if (hjul || !harFiler(e) || !assets) return;
    if (e.target.closest && e.target.closest('[data-samlad]')) { e.preventDefault(); oppnaHjul(e); siktaHjul(e); }
  });
  document.addEventListener('dragover', function (e) { if (!hjul) return; e.preventDefault(); try { e.dataTransfer.dropEffect = 'copy'; } catch (x) { /* skrivskyddad i vissa webbläsare */ } siktaHjul(e); });
  document.addEventListener('dragleave', function (e) { if (hjul && !e.relatedTarget) { var t = hjul.sett; setTimeout(function () { if (hjul && hjul.sett === t) stangHjul(); }, 80); } });
  document.addEventListener('drop', function (e) {
    if (!hjul) return;
    e.preventDefault(); e.stopPropagation(); siktaHjul(e);
    var h = hjul.traff, filer = Array.prototype.slice.call(e.dataTransfer.files || []); stangHjul();
    if (!filer.length) return;
    if (h === -2) { ljud('klick'); sortera(filer); } else if (h >= 0) { ljud('klick'); slappTill(U.GRUPPER[h][0], filer); }
  }, true);

  /* ---------- Händelser ---------- */
  function nyKurs() {
    slutfor();
    var id = U.nyttId('kurs');
    kurser[id] = { namn: '', skapad: nu(), filer: {}, lankar: {}, hoppat: {}, besokt: {}, installningar: { figur: 'platta', ledtrad: true, plan: true } };
    nya[id] = true; spara(id, true); ljud('klick'); location.hash = '#k-' + id + '/kurs';
  }
  // Byggets Detaljer (<details>): klicket på summary fångas och open sätts här, så att höjden glider; toggle-händelsen
  // kommer som förut när open ändras. Läget sparas direkt, så att en omritning under glidningen inte öppnar igen.
  document.addEventListener('click', function (e) {
    var s = e.target.closest && e.target.closest('summary'); if (!s || e.defaultPrevented || e.target.closest('a,button')) return;
    var d = s.parentNode; if (!d || d.tagName !== 'DETAILS' || d.querySelector(':scope > summary') !== s) return;
    e.preventDefault();
    var o = d.__glidKlar ? true : !d.open; if (d.classList.contains('byggdetaljer')) detaljerOppna[d.getAttribute('data-kurs')] = o;
    fall(d, o, function (x) { d.open = x; }, function () { return hojdTill(d, s); }, ':scope > :not(summary)');
  });
  document.addEventListener('click', function (e) {
    // klick utanför menyn stänger den (utan att rita om: länken som klickades ska fungera)
    if (meny != null && !(e.target.closest && e.target.closest('.meny,[data-mer]'))) stangMeny(false);
    var t = e.target.closest('button,a'); if (!t) return;
    if (t.hasAttribute('data-fonster')) { fonsterKnapp(t.getAttribute('data-fonster')); return; }
    if (t.id === 'utanram') { provaRam(true, 0); return; }
    if (t.hasAttribute('data-portaligen')) { render(true); return; }
    if (t.hasAttribute('data-mer')) { var mid = t.getAttribute('data-mer'); if (meny === mid) { stangMeny(true); return; } meny = mid; fraga = null; ljud('mjuk'); render(false); fokusera('.meny button'); return; }
    if (t.hasAttribute('data-tabort')) { var tid = t.getAttribute('data-tabort'); slutfor(); meny = null; fraga = tid; ljud('klick'); render(false); fokusera('[data-avbryt]'); return; }
    if (t.hasAttribute('data-avbryt')) { ljud('av'); stangFraga(); return; }
    if (t.hasAttribute('data-bekrafta')) { markera(t.getAttribute('data-bekrafta')); return; }
    if (t.hasAttribute('data-angra')) { angra(t.getAttribute('data-angra')); return; }
    if (t.hasAttribute('data-ny')) { if (!db) { visaFel('Sidan behöver vara öppen i Claude.'); return; } nyKurs(); return; }
    if (t.hasAttribute('data-ga')) { ljud('mjuk'); gaTill(t.getAttribute('data-ga')); return; }
    if (t.hasAttribute('data-bokja')) { andra(vy.id, function (k) { k.filer.bok = U.slaIhopBocker(k.filer.bok || [], U.nyttId('bok')); delete k.bokSvar; }, true); ljud('klar'); render(false); return; }
    if (t.hasAttribute('data-bokflera')) { var bn = Number(t.getAttribute('data-bokflera')); andra(vy.id, function (k) { k.bokSvar = { flera: bn }; }, true); ljud('klick'); render(false); return; }
    if (t.hasAttribute('data-kdel')) {
      var did = t.getAttribute('data-kdel'), sek = t.closest('.kdel'), ar = t.getAttribute('aria-expanded') !== 'true'; // inte klassen: den står kvar medan delen glider ihop
      oppenNu[vy.id] = oppenNu[vy.id] || {}; oppenNu[vy.id][did] = ar;
      t.setAttribute('aria-expanded', ar); ljud(ar ? 'mjuk' : 'av');
      fall(sek, ar, function (o) { sek.classList.toggle('oppen', o); }, function () { return hojdTill(sek, t); }, '.delinre');
      if (ar && did === 'val') { sek.querySelectorAll('[data-figbild]').forEach(function (el) { el.querySelectorAll('canvas').forEach(function (c) { c.remove(); }); }); figurbilder(); }
      return;
    }
    if (t.hasAttribute('data-vaxel')) {
      var n = t.getAttribute('data-vaxel');
      andra(vy.id, function (k) { k.installningar = k.installningar || {}; k.installningar[n] = n === 'ledtrad' ? k.installningar.ledtrad === false : !k.installningar[n]; }, true);
      ljud(t.getAttribute('aria-checked') === 'true' ? 'av' : 'klick'); render(false); return;
    }
    if (t.hasAttribute('data-figur')) { var fg = t.getAttribute('data-figur'); andra(vy.id, function (k) { k.installningar = k.installningar || {}; k.installningar.figur = fg; }, true); ljud('klick'); render(false); return; }
    if (t.hasAttribute('data-behall')) { var bh = t.getAttribute('data-behall').split('|'), bf = ((kurser[vy.id].filer || {})[bh[0]] || [])[Number(bh[1])]; if (!bf) return;
      andra(vy.id, function (k) { k.filer[bh[0]].forEach(function (x) { if (x.id === bf.id || (bf.delAv && x.delAv === bf.delAv)) delete x.osaker; }); }, true); ljud('klick'); render(false); return; }
    if (t.hasAttribute('data-samlad-dolj')) { andra(vy.id, function (k) { k.samladDold = true; }, true); ljud('mjuk'); render(false); return; }
    if (t.hasAttribute('data-samlad-visa')) { andra(vy.id, function (k) { delete k.samladDold; }, true); ljud('klick'); render(false); return; }
    if (t.hasAttribute('data-kolagg')) { var ka = byggko[vy.id] || { poster: [] }; ka = { poster: (ka.poster || []).concat([{ typ: 'kapitel', nr: t.getAttribute('data-kolagg') }]) }; byggko[vy.id] = ka; db.doc('byggko/' + vy.id).set(ka).catch(function () { visaFel('Kön kunde inte sparas.'); }); render(false); return; }
    if (t.hasAttribute('data-kobort')) { var kb_ = t.getAttribute('data-kobort').split(':'), kx = byggko[vy.id] || { poster: [] }; kx = { poster: (kx.poster || []).filter(function (p) { return !(p.typ === kb_[0] && String(p.nr) === kb_[1]); }) }; byggko[vy.id] = kx; db.doc('byggko/' + vy.id).set(kx).catch(function () {}); render(false); return; }
    if (t.hasAttribute('data-omoppna')) { omBygg[vy.id] = ''; ljud('klick'); render(false); fokusera('[data-omkap]'); return; }
    if (t.hasAttribute('data-omkap')) { var onr = t.getAttribute('data-omkap'); omBygg[vy.id] = onr; ljud('klick'); render(false); fokusera('[data-omkap="' + onr + '"]'); return; }
    if (t.hasAttribute('data-omavbryt')) { stangOmBygg(); return; }
    if (t.hasAttribute('data-bygg')) { startaBygg(t.getAttribute('data-bygg'), t.hasAttribute('data-kapitel') ? t.getAttribute('data-kapitel').split(',') : null, t.hasAttribute('data-om')); return; }
    if (t.hasAttribute('data-bort')) { var b = t.getAttribute('data-bort').split('|'); taBort(b[0], Number(b[1])); return; }
    if (t.hasAttribute('data-avfard')) { var a = t.getAttribute('data-avfard').split('|'); laddar[a[0]] = (laddar[a[0]] || []).filter(function (x) { return x.tmp !== a[1]; }); render(false); return; }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (meny != null) { e.preventDefault(); stangMeny(true); } else if (fraga != null) { e.preventDefault(); stangFraga(); }
    else if (vy && omBygg[vy.id] != null) { e.preventDefault(); stangOmBygg(); }
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.hasAttribute('data-samlad-fil')) { sortera(Array.prototype.slice.call(t.files)); t.value = ''; return; }
    if (t.hasAttribute('data-fil')) { laggTill(t.getAttribute('data-fil'), t.files); t.value = ''; return; }
    if (t.hasAttribute('data-flytta')) { var fl = t.getAttribute('data-flytta').split('|'); flytta(fl[0], Number(fl[1]), t.value); return; }
    if (t.hasAttribute('data-prov')) { var i = Number(t.getAttribute('data-prov')), v = t.checked; andra(vy.id, function (k) { k.filer.tentor[i].provtenta = v; }); ljud('klick'); return; }
    // datumfältet ritas inte om medan det skrivs i (change kommer för varje del av datumet)
    if (t.id === 'tentadatum') { var d = t.value; andra(vy.id, function (k) { k.tentadatum = d || null; if (d && k.hoppat) delete k.hoppat.schema; }); uppdateraNav(); }
  });
  document.addEventListener('input', function (e) {
    var t = e.target, id = vy.id; if (!id || !kurser[id]) return;
    if (t.hasAttribute('data-text') && t.type !== 'date') {
      var f = t.getAttribute('data-text'), v = t.value;
      andra(id, function (k) { k[f] = v; });
      if (f === 'namn') { var h1n = mainEl.querySelector('h1'); if (h1n) h1n.textContent = v.trim() || 'Ny kurs'; uppdateraNav(); }
      return;
    }
    if (t.hasAttribute('data-textfalt')) {
      var tn = t.getAttribute('data-textfalt'), tv = t.value.slice(0, U.MAXTEXT);
      andra(id, function (k) { k.text = k.text || {}; k.text[tn] = tv; if (tv.trim() && k.hoppat) delete k.hoppat[tn]; });
      var ti = document.getElementById('textinfo-' + tn); if (ti) ti.textContent = tv ? antalTecken(tv.length) : '';
      uppdateraNav(); return;
    }
    if (t.hasAttribute('data-lank')) { var n = t.getAttribute('data-lank'), lv = t.value.trim(); andra(id, function (k) { k.lankar = k.lankar || {}; k.lankar[n] = lv; if (lv && k.hoppat) delete k.hoppat[n === 'canvas' ? 'info' : n]; }); uppdateraNav(); return; }
    if (t.hasAttribute('data-videor')) {
      var r = U.videolankar(t.value);
      andra(id, function (k) { k.lankar = k.lankar || {}; k.lankar.videor = r.ok; k.videofel = r.fel; if (r.ok.length && k.hoppat) delete k.hoppat.videor; });
      var fe = document.getElementById('videofel'); if (fe) fe.textContent = r.fel.length ? 'Inte YouTube och sparas inte: ' + r.fel.join(', ') : 'YouTube: videor, spellistor eller kanaler.';
      uppdateraNav();
    }
  });
  // Dra och släpp på filzonerna
  ['dragenter', 'dragover'].forEach(function (ev) { document.addEventListener(ev, function (e) { var z = e.target.closest && e.target.closest('[data-slapp]'); if (z) { e.preventDefault(); z.classList.add('over'); } }); });
  ['dragleave', 'drop'].forEach(function (ev) { document.addEventListener(ev, function (e) { var z = e.target.closest && e.target.closest('[data-slapp]'); if (z) z.classList.remove('over'); }); });
  document.addEventListener('drop', function (e) {
    var z = e.target.closest && e.target.closest('[data-slapp]'); if (!z) return;
    e.preventDefault(); if (!assets) return;
    laggTill(z.getAttribute('data-slapp'), e.dataTransfer.files);
  });

  /* ---------- Start: rita direkt, koppla databasen och fillagret när de svarar ---------- */
  render(true);
  // Utan titelrad i Claude-appen på macOS (BESLUT 2026-12-10): eget anrop, så att resten av starten inte väntar.
  if (window.claude && window.claude.use) Promise.resolve().then(function () { return window.claude.use('desktop'); })
    .then(function (d) { skrivbord = d; provaRam(false, 0); return U.utanTitelrad(d, lagra); })
    .then(function (ja) { if (!ja) return; document.documentElement.classList.add('utan-titelrad'); if (oppen && oppen.ram && oppen.ram.contentDocument) fonsterKlass(oppen.ram.contentDocument.documentElement); }).catch(function () {});
  (async function () {
    try {
      if (!window.claude || !window.claude.use) { lage = 'saknas'; render(false); return; }
      var r = await Promise.all([window.claude.use('db'), window.claude.use('assets'), window.claude.use('mcp')]);
      db = r[0]; assets = r[1]; mcp = r[2];
      if (!db) { lage = 'saknas'; render(false); return; }
      // byggets inställningar (uppgiftens id och motorns länk) skrivs en gång när mallen kopplas på
      db.doc('installning/bygg').onSnapshot(function (s) { byggConf = U.byggKoppling((s.exists && s.data()) || null); render(false); }, function () {});
      if (db.collection) db.collection('byggko').onSnapshot(function (snap) {
        if (snap.metadata && snap.metadata.hasPendingWrites) return;
        snap.docs.forEach(function (d) { byggko[d.id] = JSON.parse(JSON.stringify(d.data() || {})); });
        if (vy.vy === 'kurs') render(false);
      }, function () {});
      db.collection('bygg').onSnapshot(function (snap) {
        if (snap.metadata && snap.metadata.hasPendingWrites) return;
        snap.docs.forEach(function (d) { var ny = JSON.stringify(d.data() || {}); if (bygg[d.id] && JSON.stringify(bygg[d.id]) !== ny) byggSett[d.id] = Date.now(); bygg[d.id] = JSON.parse(ny); });
        var aktiv = document.activeElement;
        if (ritaByggruta()) {
          var t = document.createElement('div');
          // länken "Ta bort kursen" blir grå eller går igen när bygget startar eller blir klart
          var tl = document.getElementById('tabortlank'); if (tl) { var hadeFokus = tl.contains(aktiv); t.innerHTML = tabortLank(vy.id); tl.replaceWith(t.firstChild); if (hadeFokus) fokusera('#tabortlank button'); }
        }
        else if (!aktiv || !/^(INPUT|TEXTAREA)$/.test(aktiv.tagName)) render(false);
      }, function () {});
      // kurserna som ligger här (BESLUT 2026-12-23)
      db.collection('portaler').onSnapshot(function (snap) {
        if (snap.metadata && snap.metadata.hasPendingWrites) return;
        portaler = {}; snap.docs.forEach(function (d) { portaler[d.id] = JSON.parse(JSON.stringify(d.data() || {})); }); portalerLasta = true;
        var a = document.activeElement; if (!a || !/^(INPUT|TEXTAREA)$/.test(a.tagName)) render(false);
      }, function () { portalerLasta = true; render(false); });
      // tiden går: "inget hörts på ett tag" ska synas utan ny data
      setInterval(ritaByggruta, 60000);
      var vakt = setTimeout(function () { if (lage === 'laddar') { lage = 'fel'; visaFel('Kurserna kunde inte läsas. Ladda om sidan.'); } }, 10000);
      db.collection('kurser').onSnapshot(function (snap) {
        clearTimeout(vakt);
        if (snap.metadata && snap.metadata.hasPendingWrites) return;
        // databasen lämnar ut skrivskyddade objekt; sidan arbetar på en egen kopia
        // en kurs som den här fliken just tagit bort ritas inte tillbaka av en äldre skrivning utan märket
        snap.docs.forEach(function (d) { if (!smutsig[d.id]) { var x = JSON.parse(JSON.stringify(d.data() || {})); if (markt[d.id] && !x.borttagen) x.borttagen = markt[d.id]; kurser[d.id] = x; } });
        // kurser som tagits bort på en annan enhet
        Object.keys(kurser).forEach(function (id) { if (!snap.docs.some(function (d) { return d.id === id; }) && !smutsig[id]) delete kurser[id]; });
        var forst = lage === 'laddar'; lage = 'ok';
        // kurser som togs bort när sidan stängdes; färska märken kan vara en annan flik som visar Ångra
        if (forst) U.attRadera(kurser, Date.now()).forEach(radera);
        var aktiv = document.activeElement;
        if (forst || !aktiv || !/^(INPUT|TEXTAREA)$/.test(aktiv.tagName)) render(forst);
      }, function () { clearTimeout(vakt); lage = 'fel'; visaFel('Kurserna kunde inte läsas. Ladda om sidan.'); });
    } catch (e) { lage = 'saknas'; render(false); }
  })();
})();
