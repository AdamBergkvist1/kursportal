// Mina kurser och uppstarten. Svaren sparas i artefaktens databas (kurser/<id>), filerna i fillagret (assets).
// Bygget startas från byggrutan (docs/BYGGKORNING.md); kopplades på i steg 3 av planen (BESLUT 2026-11-02).
(function () {
  'use strict';
  var U = window.Uppstart, STEG = U.STEG;
  var mainEl = document.getElementById('main'), sparEl = document.getElementById('sparlage');
  var db = null, assets = null, mcp = null, byggConf = null, bygg = {}, byggko = {}, byggSett = {}, lage = 'laddar', kurser = {}, vy = las(location.hash), forraSteg = null;
  var laddar = {}, aktuelltSteg = null; // pågående uppladdningar per grupp: [{tmp, namn, storlek, fel?}]

  /* ---------- Hjälpare ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function las(h) {
    var m = /^#k-([a-z0-9-]+)(?:\/([a-z]+))?$/.exec(String(h || ''));
    return m ? { vy: 'kurs', id: m[1], steg: m[2] && STEG.some(function (s) { return s.id === m[2]; }) ? m[2] : null } : { vy: 'lista' };
  }
  function lugn() { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
  function visaFel(t) { var e = document.createElement('div'); e.className = 'fel'; e.setAttribute('role', 'alert'); e.textContent = t; document.body.appendChild(e); setTimeout(function () { e.remove(); }, 6000); }
  window.addEventListener('error', function (e) { visaFel('Fel på sidan: ' + (e.message || 'okänt')); });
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
  var kor = {}, timer = {}, smutsig = {};
  function spara(id, direkt) {
    clearTimeout(timer[id]); smutsig[id] = (smutsig[id] || 0) + 1;
    sparEl.textContent = 'Sparar …';
    var nr = smutsig[id];
    timer[id] = setTimeout(function () {
      var data = JSON.parse(JSON.stringify(kurser[id])); data.uppdaterad = nu();
      kor[id] = (kor[id] || Promise.resolve()).then(function () { return db.doc('kurser/' + id).set(data); })
        .then(function () { if (smutsig[id] === nr) { smutsig[id] = 0; sparEl.textContent = 'Sparat'; } })
        .catch(function () { sparEl.textContent = ''; visaFel('Det gick inte att spara. Försök igen om en stund.'); });
    }, direkt ? 0 : 700);
  }
  function andra(id, f, direkt) { var k = JSON.parse(JSON.stringify(kurser[id] || {})); f(k); kurser[id] = k; spara(id, direkt); }

  /* ---------- Kurslistan ---------- */
  function kursLage(k, id) {
    var b = bygg[id], bl = U.byggLage(b, Date.now(), byggSett[id]);
    if (bl === 'kor' || bl === 'startar' || bl === 'vantar') return ['redo', 'Bygger …'];
    if (b && b.portal) return ['byggd', bl === 'fel' ? 'Byggd, senaste bygget avbröts' : 'Byggd'];
    if (bl === 'fel' || bl === 'tyst') return ['upp', 'Bygget avbröts'];
    // Redo när kursen har namn och kursbok eller tentor (Ny kurs på en sida, kort 6.7/02). Före: alla nio steg besökta.
    return U.kanBygga(k) && (U.lage(k, 'tentor') === 'klart' || U.lage(k, 'bok') === 'klart') ? ['redo', 'Redo att bygga'] : ['upp', 'Uppstart'];
  }
  function renderLista() {
    var ids = Object.keys(kurser).sort(function (a, b) { return String(kurser[b].uppdaterad || '').localeCompare(String(kurser[a].uppdaterad || '')); });
    var h = '<div class="topp"><h1 tabindex="-1">Mina kurser</h1>' + (ids.length ? '<button type="button" class="knapp prim" data-ny>+ Ny kurs</button>' : '') + '</div>';
    if (lage === 'saknas') return h + '<div class="tom"><b>Sidan behöver vara öppen i Claude.</b><span>Kurserna sparas i sidans databas, som bara finns där.</span></div>';
    if (lage === 'laddar') return h + '<p class="dampad">Laddar kurserna …</p>';
    if (!ids.length) return h + '<div class="tom"><b>Inga kurser än.</b><span>Uppstarten tar några minuter: tentor, kursbok, videor och några val. Allt utom kursnamnet går att hoppa över.</span><button type="button" class="knapp prim" data-ny>+ Ny kurs</button></div>';
    return h + '<div class="kurser">' + ids.map(function (id) {
      var k = kurser[id], l = kursLage(k, id), s = U.sammanfattning(k), portal = (bygg[id] || {}).portal;
      return '<article class="kurskort"><div class="rad1"><div><h2>' + esc(k.namn || 'Ny kurs') + '</h2><div class="liten svag">' + esc([k.kod, k.larosate].filter(Boolean).join(' · ') || ' ') + '</div></div><span class="lagetagg ' + l[0] + '">' + l[1] + '</span></div>' +
        '<div class="prickar" aria-label="' + s.filter(function (x) { return x.lage === 'klart'; }).length + ' av ' + s.length + ' steg klara">' + s.map(function (x) { return '<i class="' + x.lage + '" title="' + esc(x.etikett) + '"></i>'; }).join('') + '</div>' +
        (k.tentadatum ? '<div class="liten dampad">Tenta ' + esc(k.tentadatum) + '</div>' : '') +
        '<div class="knappar">' + (portal ? '<a class="knapp prim liten" href="' + esc(portal) + '" target="_blank" rel="noopener">Öppna portalen</a>' : '') +
        '<a class="knapp ' + (portal ? 'sek' : 'prim') + ' liten" href="#k-' + esc(id) + (l[1] === 'Uppstart' ? '' : '/klart') + '">' + (l[1] === 'Uppstart' ? 'Fortsätt uppstarten' : l[0] === 'redo' && l[1] !== 'Bygger …' ? 'Visa uppstarten' : 'Visa bygget') + '</a></div></article>';
    }).join('') + '</div>';
  }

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
  // Ny kurs på en sida har en kort rad per del i stället för formatrutorna (Adam 2026-12-05, kort 6.7/02).
  function format() { return ''; }
  function stegInnehall(s, k) {
    var L = k.lankar || {}, I = k.installningar || {};
    if (s.id === 'kurs') return '<div class="falt"><label for="namn">Kursnamn</label><input id="namn" type="text" data-text="namn" autocomplete="off" value="' + esc(k.namn) + '" placeholder="Till exempel Linjär algebra II"></div>' +
      '<div class="tva"><div class="falt"><label for="kod">Kurskod <span class="svag">(valfri)</span></label><input id="kod" type="text" data-text="kod" autocomplete="off" value="' + esc(k.kod) + '" placeholder="1MA351"></div>' +
      '<div class="falt"><label for="larosate">Lärosäte <span class="svag">(valfritt)</span></label><input id="larosate" type="text" data-text="larosate" autocomplete="off" value="' + esc(k.larosate) + '" placeholder="Uppsala universitet"></div></div>' + samladZon(k);
    if (s.id === 'tentor') return format('<b>Bäst:</b> en PDF per tenta, med lösningar om de finns. Gärna flera år. Bilder (foto eller skärmbild) fungerar också. Word-filer sparas som PDF först.') +
      filzon('tentor', 'Tentor och lösningar', 'PDF eller bilder, högst 20 MB per fil. Större PDF:er delas automatiskt.', true) +
      '<p class="liten dampad">Markera provtentor: de sparas till sist och används aldrig i exemplen, så att de går att göra som en riktig tenta.</p>' +
      (U.lage(k, 'tentor') !== 'klart' && U.GRUPPER.some(function (g) { return ((k.filer || {})[g[0]] || []).length; }) ? '<div class="varning"><b>Utan tentor</b> byggs ingen Tentakärna och inga Gamla tentor. Provtentor, gamla duggor eller examinatorns beskrivning av tentan fungerar också, och kan läggas till här.</div>' : '');
    if (s.id === 'bok') return format('<b>Bäst:</b> kursboken eller kompendiet som PDF med text (inte inskannad), med facit. Stora filer delas automatiskt. Lektionsblad och övningsblad blir egna uppgifter i portalen, med samma status och chatt som bokens.') +
      filzon('bok', 'Kursbok eller kompendium', 'PDF, gärna med facit i samma fil', true) + filzon('lektioner', 'Lektionsblad och övningsblad (valfritt)', 'PDF eller bilder', true);
    if (s.id === 'videor') return format('<b>Bäst:</b> länkar till kursens egna videor eller spellistor på YouTube, en per rad. Saknas sådana går det att låta portalen leta upp videor per avsnitt; förslagen godkänns innan de läggs in.') +
      '<div class="falt"><label for="videolankar">Länkar till videor eller spellistor</label><textarea id="videolankar" data-videor placeholder="https://www.youtube.com/playlist?list=…">' + esc((L.videor || []).join('\n')) + '</textarea><span class="hj" id="videofel">' + (k.videofel && k.videofel.length ? 'Inte YouTube och sparas inte: ' + esc(k.videofel.join(', ')) : 'YouTube: videor, spellistor eller kanaler.') + '</span></div>' +
      '<div class="vaxlar">' + vaxel('videosok', 'Sök videor per avsnitt', 'Förslag på korta videor till varje avsnitt, att godkänna eller ta bort.') + vaxel('intuition', 'Intuitionsserie', 'En serie som bygger förståelse, till exempel 3Blue1Brown, kopplad till avsnitten där den passar.') + '</div>';
    if (s.id === 'kursplan') return format('<b>Två sätt:</b> kopiera texten från kursplanen och klistra in den nedan, eller spara sidan som PDF (Skriv ut → Spara som PDF) och ladda upp den. Lärandemål och innehåll räcker. Står de på kurssidan går det också att klistra in dem där, i steget Kursinformation.') +
      textfalt('kursplan', 'Klistra in text från kursplanen', 'Lärandemål, innehåll och kurslitteratur') +
      filzon('kursplan', 'Eller som fil', 'PDF eller bild', false) +
      '<div class="falt"><label for="kursplanlank">Eller länk</label><input id="kursplanlank" type="url" data-lank="kursplan" value="' + esc(L.kursplan) + '" placeholder="https://"></div>';
    if (s.id === 'schema') return '<div class="falt"><label for="tentadatum">Tentadatum</label><input id="tentadatum" type="date" data-text="tentadatum" value="' + esc(k.tentadatum) + '" style="max-width:240px"><span class="hj">Ger en nedräkning på Start om den slås på i Inställningar.</span></div>' +
      filzon('schema', 'Schema (valfritt)', 'PDF eller skärmbild av schemat', false);
    if (s.id === 'info') return format('<b>Två sätt:</b> kopiera texten från kurssidan och klistra in den nedan, eller spara sidan som PDF (Skriv ut → Spara som PDF) och ladda upp den. Bygget plockar ut tentadatum, poänggränser, bonusregler, upplägget och lärandemålen.') +
      textfalt('info', 'Klistra in text från kurssidan', 'Kursinformation, upplägg, examination') +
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
    // klart
    var sm = U.sammanfattning(k);
    return '<ul class="summa">' + sm.map(function (x) {
      // hela raden är en knapp till steget (Adam 2026-11-03)
      return '<li><button type="button" class="summarad" data-ga="' + x.id + '" data-rikt="-1" aria-label="Gå till ' + esc(x.etikett) + '"><span class="m ' + x.lage + '" aria-hidden="true"></span><b>' + esc(x.etikett) + '</b><span class="liten ' + (x.lage === 'klart' ? 'svag' : 'dampad') + '">' + { klart: 'Tillagt', hoppat: 'Överhoppat', tomt: 'Inte gjort' }[x.lage] + ' <span class="pil" aria-hidden="true">›</span></span>' +
        (x.foljd ? '<span class="f">' + esc(x.foljd) + '</span>' : '') + '</button></li>';
    }).join('') + '</ul>' +
      byggRuta(k);
  }
  // Bygget: knapp, uppskattning och framsteg live ur bygg/<kurs> (docs/BYGGKORNING.md)
  function byggRuta(k) {
    var id = vy.id, b = bygg[id], bl = U.byggLage(b, Date.now(), byggSett[id]), u = U.uppskattning(k, !!(b && b.portal));
    if (bl === 'vantar') return byggRutaPaTur(b);
    // Klart: Öppna kursen blir huvudknappen längst ner, så länken uppe till höger behövs inte (kort 6.7/04).
    var oppna = bl === 'klar' && b && b.portal ? '<a class="knapp prim" href="' + esc(b.portal) + '" target="_blank" rel="noopener">Öppna kursen</a>' : '';
    var h = '<div class="byggruta" id="byggruta"><div class="rubrikrad"><b>Bygga portalen</b>' + (b && b.portal && !oppna ? '<a class="knapp sek liten" href="' + esc(b.portal) + '" target="_blank" rel="noopener">Öppna portalen</a>' : '') + '</div>';
    var vr = U.videoRad(b, bl);
    if (vr && b.portal) h += '<div class="videorad"><span>' + esc(vr.text) + '</span> · <a href="' + esc(b.portal + vr.hash) + '" target="_blank" rel="noopener">Öppna portalen</a></div>';
    if (bl === 'kor' || bl === 'startar' || ((bl === 'fel' || bl === 'tyst' || bl === 'klar') && b && b.steg && Object.keys(b.steg).length)) h += byggSteg(b, bl);
    if (bl === 'klar') h += '<div class="byggklar">✓ ' + esc(b.sammanfattning || 'Grunden är byggd.') + '</div>';
    if (bl === 'fel') h += '<div class="varning"><b>Bygget avbröts.</b> ' + esc(b.fel || '') + ' Det som redan är gjort sparas; ett nytt försök fortsätter där det slutade.</div>';
    if (bl === 'tyst') h += '<div class="varning">Inget har hörts från bygget på ett tag. Det kan ha stannat. Ett nytt försök fortsätter där det slutade.</div>';
    if (bl === 'kor' || bl === 'startar') {
      // Kön (BESLUT 2026-11-30): ett bygge i taget, nästa startar av sig självt när det här är klart
      var ko = byggko[id], kk = mcp && byggConf ? U.koKapitel(b, ko) : null, kp = (ko && ko.poster) || [];
      if (kp.length) h += '<div class="rad">' + kp.map(function (p) { return '<span class="liten dampad">I kö: ' + (p.typ === 'avsnitt' ? 'avsnitt ' : 'kapitel ') + esc(p.nr) + '</span><button type="button" class="lank" data-kobort="' + esc(p.typ + ':' + p.nr) + '">Ta bort ur kön</button>'; }).join('') + '</div>';
      if (kk) h += '<div class="rad"><button type="button" class="knapp sek liten" data-kolagg="' + esc(kk) + '">Bygg kapitel ' + esc(kk) + ' · lägg i kö</button><span class="liten svag">Startar när bygget som pågår är klart.</span></div>';
      return h + '<span class="liten svag">Bygget pågår i molnet och fortsätter även om sidan stängs.</span></div>';
    }
    if (!byggConf) return h + '<span class="liten dampad">Grunden byggs först: kapitel, avsnitt, satser, uppgifter, tentor och blad. Sedan Tentakärnan ett kapitel i taget.</span><div><button type="button" class="knapp prim" disabled>Bygg grunden</button></div><span class="liten svag">Bygget är inte påkopplat för den här sidan.</span></div>';
    var val = U.byggVal(b, bl), kl = U.kapitelLage(b);
    if (kl && bl === 'klar') {
      h += '<div class="kapmarken" aria-label="Kapitel">' + kl.lista.map(function (x) { return '<span class="kapmarke' + (x.klar ? ' klar' : '') + '">' + (x.klar ? '✓ ' : '') + esc(x.nr) + '</span>'; }).join('') + '</div>';
      var dr = U.delarRader(b.delar);
      if (dr.length) h += '<span class="liten dampad">' + dr.map(esc).join(' · ') + '</span>';
      if (!val) return h + '<span class="liten svag">Alla kapitel är byggda.</span>' + (oppna ? '<div class="rad">' + oppna + '</div>' : '') + '</div>';
    }
    var text = esc(val ? val.text : 'Bygg grunden');
    return h + (bl === 'ingen' ? '<span class="liten dampad">Grunden: kapitel, avsnitt, satser och definitioner med sida, boksidorna, bokens uppgifter med facit, ' + (u.tentor ? u.tentor + (u.tentor === 1 ? ' tenta' : ' tentor') + ' med lösningar, ' : '') + (u.blad ? u.blad + ' blad, ' : '') + 'avgränsning mot kursplanen och examinationen. Tentakärnan byggs sedan ett kapitel i taget.</span>' : '') +
      '<div class="rad">' + oppna + '<button type="button" class="knapp ' + (oppna ? 'sek' : 'prim') + '" data-bygg="grund"' + (val && val.kapitel ? ' data-kapitel="' + esc(val.kapitel.join(',')) + '"' : '') + (U.kanBygga(k) ? '' : ' disabled') + '>' + text + '</button><span class="liten dampad">Uppskattad tid: ' + U.tidText(u.minuter) + '</span></div>' +
      '<span class="liten svag">Använder din Claude-användning. Bygget körs i molnet; sidan kan stängas under tiden.</span></div>';
  }
  // Mellan två köade byggen (uppgiftskort 6.6/02, BESLUT 2026-12-01, variant B): nästa står på tur i portalens kö och
  // startar när portalen är öppen. Ingen Bygg-knapp; portalen är det enda som behövs.
  function byggRutaPaTur(b) {
    var t = U.paTur(b), kl = U.kapitelLage(b);
    return '<div class="byggruta" id="byggruta"><div class="rubrikrad"><b>Bygga portalen</b></div>' +
      (kl ? '<div class="kapmarken" aria-label="Kapitel">' + kl.lista.map(function (x) { var p = !x.klar && String(x.nr) === t.kapitel; return '<span class="kapmarke' + (x.klar ? ' klar' : p ? ' patur' : '') + '">' + (x.klar ? '✓ ' : '') + esc(x.nr) + '</span>'; }).join('') + '</div>' : '') +
      '<div class="paturrad" role="status"><span class="puls2" aria-hidden="true"></span><span><b>' + esc(t.rubrik) + '</b><span class="liten dampad">Startar av sig självt när portalen är öppen. Är den redan öppen tar det någon minut.</span></span></div>' +
      '<div class="rad"><a class="knapp prim" href="' + esc(b.portal) + '" target="_blank" rel="noopener">Öppna portalen</a></div></div>';
  }
  function byggSteg(b, bl) {
    var ord = (b.ordning && b.ordning.length ? b.ordning : U.BYGGORDNING), st = b.steg || {};
    var ikon = { klar: '✓', kor: '', fel: '!', hoppad: '–', vantar: '' };
    var h = '<ol class="byggsteg">' + ord.map(function (id) {
      var x = st[id] || { lage: 'vantar' }, l = bl === 'tyst' && x.lage === 'kor' ? 'fel' : x.lage;
      return '<li class="' + esc(l) + '"><span class="bi" aria-hidden="true">' + (l === 'kor' ? '<i class="snurr"></i>' : ikon[l] || '') + '</span><span><b>' + esc(U.BYGGSTEG[id] || id) + '</b>' + (x.text ? '<span class="liten dampad"> · ' + esc(x.text) + '</span>' : '') + '</span></li>';
    }).join('') + '</ol>';
    var logg = (b.logg || []).slice(-4).reverse();
    if (logg.length) h += '<details class="om"><summary>Senaste händelserna</summary><ul class="bygglogg">' + logg.map(function (r) { return '<li><span class="mono liten svag">' + esc(U.klocka(r.t)) + '</span> ' + esc(r.text) + '</li>'; }).join('') + '</ul></details>';
    if (b.startad && bl !== 'klar') h += '<span class="liten svag">Startade ' + esc(new Date(b.startad).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' })) + '</span>';
    return h;
  }
  var MCPFEL = { server_not_connected: 'Connectorn Claude Code Remote är inte tillagd. Lägg till den under Inställningar → Connectors och försök igen.',
    needs_reauth: 'Claude Code Remote behöver anslutas igen under Inställningar → Connectors.', not_in_manifest: 'Sidan fick inte tillåtelse att starta bygget.',
    not_granted: 'Sidan fick inte tillåtelse att använda Claude Code Remote.', consent_required: 'Tillåt sidan att använda Claude Code Remote och försök igen.',
    rate_limited: 'För många försök just nu. Vänta en stund.', tool_error: 'Bygget kunde inte startas.' };
  function startaBygg(del, kapitel) {
    var id = vy.id, b = bygg[id] || {};
    if (!mcp || !byggConf) { visaFel('Bygget kan bara startas när sidan är öppen i Claude.'); return; }
    var start = { status: 'startar', del: del, startad: nu(), uppdaterad: nu(), kapitel: kapitel && kapitel.length ? kapitel : null, delar: b.delar || null, ordning: b.ordning || [], steg: {}, logg: (b.logg || []).concat([{ t: nu(), text: 'Bygget startat från Mina kurser.' }]).slice(-60), portal: b.portal || null, fel: null, sammanfattning: null, videoforslag: null };
    bygg[id] = start; ljud('klar'); render(false);
    db.doc('bygg/' + id).set(start).then(function () {
      return mcp.callTool('Claude Code Remote', 'fire_trigger', { trigger_id: byggConf.trigger, text: JSON.stringify(Object.assign({ sida: byggConf.sida, kurs: id, del: del, motor: byggConf.motor, modell_skriv: byggConf.modell || 'sonnet' }, start.kapitel ? { kapitel: start.kapitel } : {})) });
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
    if (!k) return lage === 'laddar' ? '<p class="dampad">Laddar …</p>' : '<div class="tom"><b>Kursen finns inte.</b><a class="knapp sek" href="#">Till Mina kurser</a></div>';
    aktuelltSteg = null;
    var mal = vy.steg ? U.delForSteg(vy.steg) : null;
    if (mal && mal !== 'bygg' && hashTillampad !== location.hash) { oppenNu[vy.id] = oppenNu[vy.id] || {}; oppenNu[vy.id][mal] = true; }
    hashTillampad = location.hash;
    return '<div class="ensida"><a class="liten tillbaka" href="#">← Mina kurser</a><section class="kortyta"><div class="kortinre" id="kortinre">' +
      '<h1 tabindex="-1">' + esc(k.namn || 'Ny kurs') + '</h1>' + stegInnehall(STEG[0], k) +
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
    var b = document.querySelector('[data-bygg]'); if (b && !b.hasAttribute('data-kapitel')) b.disabled = !U.kanBygga(k);
  }
  function kollaFortsatt() {}

  /* ---------- Rita ---------- */
  function render(bytte, rikt) {
    vy = las(location.hash);
    var fokus = document.activeElement && document.activeElement.id, pos = fokus && document.activeElement.selectionStart;
    mainEl.innerHTML = vy.vy === 'kurs' ? renderKurs() : renderLista();
    figurbilder();
    document.title = vy.vy === 'kurs' && kurser[vy.id] ? (kurser[vy.id].namn || 'Ny kurs') + ' · Mina kurser' : 'Mina kurser';
    if (bytte) {
      var k = document.getElementById('kortinre') || mainEl;
      var h1 = mainEl.querySelector('h1'); if (h1) h1.focus({ preventScroll: true });
      var mal = vy.vy === 'kurs' && vy.steg ? U.delForSteg(vy.steg) : null, mEl = mal && document.getElementById(mal === 'bygg' ? 'byggruta' : 'del-' + mal);
      if (mEl) mEl.scrollIntoView({ block: 'start', behavior: lugn() ? 'auto' : 'smooth' }); else window.scrollTo(0, 0);
      var forsta = mainEl.querySelector('#kortinre input[type=text]'); if (forsta && !forsta.value && !mEl) forsta.focus();
    } else if (fokus) { var e = document.getElementById(fokus); if (e) { e.focus(); try { if (pos != null) e.setSelectionRange(pos, pos); } catch (x) { /* datum */ } } }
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
  function gaTill(steg) {
    var ny = '#k-' + vy.id + '/' + steg;
    if (location.hash === ny) { hashTillampad = null; render(true); } else location.hash = ny;
  }
  var pendingRikt = 1;
  window.addEventListener('hashchange', function () { render(true, pendingRikt); pendingRikt = 1; });

  /* ---------- Filer ---------- */
  var pdfLib = null;
  function laddaPdfLib() {
    if (pdfLib) return pdfLib;
    pdfLib = new Promise(function (res, rej) { var s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js'; s.onload = function () { res(window.PDFLib); }; s.onerror = function () { pdfLib = null; rej(new Error('pdf-lib')); }; document.head.appendChild(s); });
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
            if (i === 0 && r.struktur) { x.bokmarken = r.struktur.bokmarken; x.sidnummer = r.struktur.sidnummer; }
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
    var id = U.nyttId('kurs');
    kurser[id] = { namn: '', skapad: nu(), filer: {}, lankar: {}, hoppat: {}, besokt: {}, installningar: { figur: 'platta', ledtrad: true, plan: true } };
    spara(id, true); ljud('klick'); location.hash = '#k-' + id + '/kurs';
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('button,a'); if (!t) return;
    if (t.hasAttribute('data-ny')) { if (!db) { visaFel('Sidan behöver vara öppen i Claude.'); return; } nyKurs(); return; }
    if (t.hasAttribute('data-ga')) { ljud('mjuk'); gaTill(t.getAttribute('data-ga')); return; }
    if (t.hasAttribute('data-bokja')) { andra(vy.id, function (k) { k.filer.bok = U.slaIhopBocker(k.filer.bok || [], U.nyttId('bok')); delete k.bokSvar; }, true); ljud('klar'); render(false); return; }
    if (t.hasAttribute('data-bokflera')) { var bn = Number(t.getAttribute('data-bokflera')); andra(vy.id, function (k) { k.bokSvar = { flera: bn }; }, true); ljud('klick'); render(false); return; }
    if (t.hasAttribute('data-kdel')) {
      var did = t.getAttribute('data-kdel'), sek = t.closest('.kdel'), ar = !sek.classList.contains('oppen');
      oppenNu[vy.id] = oppenNu[vy.id] || {}; oppenNu[vy.id][did] = ar;
      sek.classList.toggle('oppen', ar); t.setAttribute('aria-expanded', ar); ljud(ar ? 'mjuk' : 'av');
      if (ar && did === 'val') { sek.querySelectorAll('[data-figbild]').forEach(function (el) { el.querySelectorAll('canvas').forEach(function (c) { c.remove(); }); }); figurbilder(); }
      return;
    }
    if (t.hasAttribute('data-vaxel')) {
      var n = t.getAttribute('data-vaxel');
      andra(vy.id, function (k) { k.installningar = k.installningar || {}; k.installningar[n] = n === 'ledtrad' ? k.installningar.ledtrad === false : !k.installningar[n]; if (k.hoppat) delete k.hoppat[aktuelltSteg]; }, true);
      ljud(t.getAttribute('aria-checked') === 'true' ? 'av' : 'klick'); render(false); return;
    }
    if (t.hasAttribute('data-figur')) { var fg = t.getAttribute('data-figur'); andra(vy.id, function (k) { k.installningar = k.installningar || {}; k.installningar.figur = fg; }, true); ljud('klick'); render(false); return; }
    if (t.hasAttribute('data-behall')) { var bh = t.getAttribute('data-behall').split('|'), bf = ((kurser[vy.id].filer || {})[bh[0]] || [])[Number(bh[1])]; if (!bf) return;
      andra(vy.id, function (k) { k.filer[bh[0]].forEach(function (x) { if (x.id === bf.id || (bf.delAv && x.delAv === bf.delAv)) delete x.osaker; }); }, true); ljud('klick'); render(false); return; }
    if (t.hasAttribute('data-samlad-dolj')) { andra(vy.id, function (k) { k.samladDold = true; }, true); ljud('mjuk'); render(false); return; }
    if (t.hasAttribute('data-samlad-visa')) { andra(vy.id, function (k) { delete k.samladDold; }, true); ljud('klick'); render(false); return; }
    if (t.hasAttribute('data-kolagg')) { var ka = byggko[vy.id] || { poster: [] }; ka = { poster: (ka.poster || []).concat([{ typ: 'kapitel', nr: t.getAttribute('data-kolagg') }]) }; byggko[vy.id] = ka; db.doc('byggko/' + vy.id).set(ka).catch(function () { visaFel('Kön kunde inte sparas.'); }); render(false); return; }
    if (t.hasAttribute('data-kobort')) { var kb_ = t.getAttribute('data-kobort').split(':'), kx = byggko[vy.id] || { poster: [] }; kx = { poster: (kx.poster || []).filter(function (p) { return !(p.typ === kb_[0] && String(p.nr) === kb_[1]); }) }; byggko[vy.id] = kx; db.doc('byggko/' + vy.id).set(kx).catch(function () {}); render(false); return; }
    if (t.hasAttribute('data-bygg')) { startaBygg(t.getAttribute('data-bygg'), t.hasAttribute('data-kapitel') ? t.getAttribute('data-kapitel').split(',') : null); return; }
    if (t.hasAttribute('data-bort')) { var b = t.getAttribute('data-bort').split('|'); taBort(b[0], Number(b[1])); return; }
    if (t.hasAttribute('data-avfard')) { var a = t.getAttribute('data-avfard').split('|'); laddar[a[0]] = (laddar[a[0]] || []).filter(function (x) { return x.tmp !== a[1]; }); render(false); return; }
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
  (async function () {
    try {
      if (!window.claude || !window.claude.use) { lage = 'saknas'; render(false); return; }
      var r = await Promise.all([window.claude.use('db'), window.claude.use('assets'), window.claude.use('mcp')]);
      db = r[0]; assets = r[1]; mcp = r[2];
      if (!db) { lage = 'saknas'; render(false); return; }
      // byggets inställningar (uppgiftens id och motorns länk) skrivs en gång när mallen kopplas på
      db.doc('installning/bygg').onSnapshot(function (s) { byggConf = (s.exists && s.data()) || null; if (byggConf && !byggConf.trigger) byggConf = null; render(false); }, function () {});
      if (db.collection) db.collection('byggko').onSnapshot(function (snap) {
        if (snap.metadata && snap.metadata.hasPendingWrites) return;
        snap.docs.forEach(function (d) { byggko[d.id] = JSON.parse(JSON.stringify(d.data() || {})); });
        if (vy.vy === 'kurs') render(false);
      }, function () {});
      db.collection('bygg').onSnapshot(function (snap) {
        if (snap.metadata && snap.metadata.hasPendingWrites) return;
        snap.docs.forEach(function (d) { var ny = JSON.stringify(d.data() || {}); if (bygg[d.id] && JSON.stringify(bygg[d.id]) !== ny) byggSett[d.id] = Date.now(); bygg[d.id] = JSON.parse(ny); });
        var br = document.getElementById('byggruta'), aktiv = document.activeElement;
        if (br && vy.vy === 'kurs' && kurser[vy.id]) { var t = document.createElement('div'); t.innerHTML = byggRuta(kurser[vy.id]); var o = document.querySelector('details.om[open]'); br.replaceWith(t.firstChild); if (o) { var n = document.querySelector('#byggruta details.om'); if (n) n.open = true; } }
        else if (!aktiv || !/^(INPUT|TEXTAREA)$/.test(aktiv.tagName)) render(false);
      }, function () {});
      // tiden går: "inget hörts på ett tag" ska synas utan ny data
      setInterval(function () { var br = document.getElementById('byggruta'); if (br && vy.vy === 'kurs' && kurser[vy.id]) { var t = document.createElement('div'); t.innerHTML = byggRuta(kurser[vy.id]); br.replaceWith(t.firstChild); } }, 60000);
      var vakt = setTimeout(function () { if (lage === 'laddar') { lage = 'fel'; visaFel('Kurserna kunde inte läsas. Ladda om sidan.'); } }, 10000);
      db.collection('kurser').onSnapshot(function (snap) {
        clearTimeout(vakt);
        if (snap.metadata && snap.metadata.hasPendingWrites) return;
        // databasen lämnar ut skrivskyddade objekt; sidan arbetar på en egen kopia
        snap.docs.forEach(function (d) { if (!smutsig[d.id]) kurser[d.id] = JSON.parse(JSON.stringify(d.data() || {})); });
        // kurser som tagits bort på en annan enhet
        Object.keys(kurser).forEach(function (id) { if (!snap.docs.some(function (d) { return d.id === id; }) && !smutsig[id]) delete kurser[id]; });
        var forst = lage === 'laddar'; lage = 'ok';
        var aktiv = document.activeElement;
        if (forst || !aktiv || !/^(INPUT|TEXTAREA)$/.test(aktiv.tagName)) render(forst);
      }, function () { clearTimeout(vakt); lage = 'fel'; visaFel('Kurserna kunde inte läsas. Ladda om sidan.'); });
    } catch (e) { lage = 'saknas'; render(false); }
  })();
})();
