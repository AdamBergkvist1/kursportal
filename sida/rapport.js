// "Fel eller förslag?": rutan där en rapport kopieras, och kortet när sidan kraschar (BESLUT 2026-12-25).
// Används av både portalen och Mina kurser. Claude blockerar anrop härifrån, så "Skicka rapporten" öppnar Adams
// Google-formulär med texten ifylld (BESLUT 2026-12-25). Användaren trycker Skicka där; att kopiera är reserven.
(function (root) {
  'use strict';
  var VERSION = '@VERSION@'; // sätts av bygg.rapport_js
  var FORMULAR = 'https://docs.google.com/forms/d/e/1FAIpQLSd9oXg2PqVZDVlVareGVWYD5N9v7VmEpzG4KzxEoSfz1aClkQ/viewform', FALT = 'entry.694027637';
  var TYPER = [['fel', 'Något är fel', 'Fel'], ['forslag', 'Förslag', 'Förslag'], ['bra', 'Det här är bra', 'Bra']];

  // Felets text utan kursinnehåll. Webbläsaren citerar ibland det den läste ("… is not valid JSON"): allt mellan
  // första och sista dubbla citattecknet stryks, och enkla citat behålls bara när de är ett kodnamn.
  function rensaFel(t) {
    t = String(t == null ? '' : t).replace(/\s+/g, ' ');
    var a = t.search(/["“”«]/);
    if (a >= 0) { var b = Math.max(t.lastIndexOf('"'), t.lastIndexOf('”'), t.lastIndexOf('“'), t.lastIndexOf('»')); t = t.slice(0, a) + '"…"' + (b > a ? t.slice(b + 1) : ''); }
    t = t.replace(/(['`‘])(.*?)(['`’])/g, function (m, x, inre) { return /^[A-Za-z_$][\w$.]{0,40}$/.test(inre) ? m : "'…'"; });
    return t.replace(/\b(?:https?|blob|file|data):\S+/g, '(länk)').trim().slice(0, 160);
  }
  function felkod(e) {
    var fil = String((e && e.filename) || '').split(/[?#]/)[0].split('/').pop();
    if (!/^[\w.-]{1,40}$/.test(fil)) fil = 'sidan';
    return (rensaFel(e && e.message) || 'okänt fel') + (e && e.lineno ? ' (' + fil + ':' + e.lineno + ':' + (e.colno || 0) + ')' : '');
  }
  function webblasare(ua) {
    ua = String(ua || '');
    var m = /(Edg|Firefox|Chrome)\/(\d+)/.exec(ua.replace(/Chrome(?=.*Edg\/)/, '')) || /(Version)\/(\d+).*Safari/.exec(ua);
    var os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '';
    return (m ? ({ Edg: 'Edge', Version: 'Safari' }[m[1]] || m[1]) + ' ' + m[2] : 'okänd') + (os ? ', ' + os : '');
  }
  function fakta(o) {
    var r = [['Sida', String(o.sida || 'okänd').slice(0, 60)], ['Version', o.version || VERSION], ['Webbläsare', webblasare(o.ua)]];
    if (o.fel) r.push(['Felkod', o.fel]);
    return r;
  }
  function namn(typ) { return (TYPER.filter(function (t) { return t[0] === typ; })[0] || TYPER[0])[2]; }
  function rapportText(typ, skrivet, rader) {
    skrivet = String(skrivet || '').trim();
    return namn(typ) + ' i Kursportal\n\n' + (skrivet ? skrivet + '\n\n' : '') + rader.map(function (r) { return r[0] + ': ' + r[1]; }).join('\n');
  }
  // Webbadressen kapas, så att den inte blir för lång. Hela texten går alltid att kopiera.
  function formularLank(typ, skrivet, rader) {
    var kort = String(skrivet || '').trim(), n = 1500;
    while (encodeURIComponent(kort = Array.from(kort).slice(0, n).join('')).length > 4500) n = Math.floor(n * 0.7);
    return FORMULAR + '?usp=pp_url&' + FALT + '=' + encodeURIComponent(rapportText(typ, kort, rader));
  }

  var IKON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/></svg>';
  var CSS = '.rapport{border:0;border-radius:18px;padding:0;width:560px;max-width:calc(100vw - 24px);max-height:calc(100vh - 24px);background:var(--yta);color:var(--text);box-shadow:0 24px 70px rgba(20,20,19,.25)}.rapport::backdrop{background:rgba(31,35,40,.35)}' +
    '.rapport .inre2{padding:22px 26px 24px;display:flex;flex-direction:column;gap:16px}.rapport .rtopp{display:flex;justify-content:space-between;align-items:center;gap:12px}.rapport h2{font-size:21px;margin:0}' +
    '.rapport .rstang{width:44px;height:44px;margin:-6px -12px -6px 0;border:0;border-radius:10px;background:none;color:var(--svag);font-size:22px;cursor:pointer}.rapport .rstang:hover{background:var(--yta2)}' +
    '.rapport .rtyper{display:flex;flex-wrap:wrap;gap:8px}.rapport .rtyper button{min-height:44px;padding:0 18px;border-radius:22px;border:1px solid #D6D6D0;background:var(--yta);cursor:pointer}.rapport .rtyper button[aria-pressed="true"]{background:var(--accent-ljus);border-color:var(--accent-kant);color:var(--accent-mork);font-weight:600}' +
    '.rapport label{display:block;font-weight:600;margin-bottom:6px}.rapport label span{font-weight:400;color:var(--svag)}.rapport textarea{display:block;width:100%;min-height:64px;padding:10px 12px;border:1px solid #D6D6D0;border-radius:10px;background:var(--yta);resize:vertical}' +
    '.rapport .rmed{background:var(--yta2);border:1px solid var(--linje);border-radius:12px;padding:12px 16px;font-size:14px}.rapport dl{display:grid;grid-template-columns:92px minmax(0,1fr);gap:3px 12px;margin:6px 0 8px}.rapport dt{color:var(--svag)}.rapport dd{margin:0;overflow-wrap:anywhere}.rapport .rmed p,.rapport .rnot{font-size:14px;color:var(--dampad)}' +
    '.rapport .rknappar{display:flex;flex-wrap:wrap;gap:10px}.rapport .rklar{background:#F1FAF4;border:1px solid #BFE0CC;color:#14573A;border-radius:12px;padding:10px 14px;font-size:15px}.rapport [hidden]{display:none}' +
    '.fel.krasch{width:380px;max-width:calc(100vw - 32px);padding:14px 16px;border:1px solid #F1C7C8;box-shadow:0 6px 20px rgba(0,0,0,.08)}.krasch p{color:var(--text2,var(--text));margin:4px 0 12px}.krasch div{display:flex;gap:8px}';

  function starta(o) {
    var d = document, ruta = null, kort = null, senast = '', typ = 'fel';
    var st = d.createElement('style'); st.textContent = CSS; d.head.appendChild(st);
    function rader() { return fakta({ sida: o.sida(), ua: navigator.userAgent, fel: typ === 'fel' ? senast : '' }); }
    function q(s) { return ruta.querySelector(s); }
    function rita() {
      var r = rader(), dl = q('dl'); dl.textContent = '';
      r.forEach(function (x) { x.forEach(function (t, i) { var e = d.createElement(i ? 'dd' : 'dt'); e.textContent = t; dl.appendChild(e); }); });
      Array.prototype.forEach.call(ruta.querySelectorAll('[data-rtyp]'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-rtyp') === typ)); });
      q('[data-rskicka]').href = formularLank(typ, q('textarea').value, r);
      q('.rklar').hidden = true; q('.rsjalv').hidden = true;
    }
    function kopiera() {
      var t = rapportText(typ, q('textarea').value, rader());
      var klar = function (ok) {
        q('.rklar').textContent = ok ? 'Kopierat. Klistra in i ett meddelande till den som delade Kursportal.' : 'Det gick inte att kopiera automatiskt. Markera och kopiera texten här:';
        q('.rklar').hidden = false;
        if (!ok) { var s = q('.rsjalv'); s.value = t; s.hidden = false; s.focus(); s.select(); }
      };
      try { navigator.clipboard.writeText(t).then(function () { klar(true); }, function () { klar(false); }); } catch (e) { klar(false); }
    }
    function bygg() {
      ruta = d.createElement('dialog'); ruta.className = 'rapport'; ruta.setAttribute('aria-labelledby', 'rapportrubrik');
      ruta.innerHTML = '<div class="inre2"><div class="rtopp"><h2 id="rapportrubrik">Fel eller förslag?</h2><button type="button" class="rstang" data-rstang aria-label="Stäng">×</button></div>' +
        '<div class="rtyper" role="group" aria-label="Vad gäller det?">' + TYPER.map(function (t) { return '<button type="button" data-rtyp="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>' +
        '<div><label for="rapporttext">Beskriv kort <span>(valfritt)</span></label><textarea id="rapporttext" rows="2" maxlength="4000"></textarea></div>' +
        '<div class="rmed"><b>Det här följer med</b><dl></dl><p>Kursens namn, böcker, tentor, svar och chattar läggs inte till.</p></div>' +
        '<div class="rklar" role="status" hidden></div><textarea class="rsjalv" readonly hidden rows="5" aria-label="Rapporten"></textarea>' +
        '<div class="rknappar"><a class="knapp prim" data-rskicka target="_blank" rel="noopener noreferrer">Skicka rapporten ↗</a><button type="button" class="knapp sek" data-rkopiera>Kopiera i stället</button></div>' +
        '<p class="rnot">Ett Google-formulär öppnas med rapporten ifylld. Den skickas till Kursportals utvecklare först när du trycker Skicka där.</p></div>';
      d.body.appendChild(ruta);
      // sidans egna lyssnare (genvägar, klick, sökfältet) ska inte se det som händer i rutan
      ['click', 'keydown', 'input', 'change'].forEach(function (n) { ruta.addEventListener(n, function (e) { e.stopPropagation(); }); });
      ruta.addEventListener('click', function (e) {
        var t = e.target.closest ? e.target.closest('button') : null;
        var l = e.target.closest ? e.target.closest('[data-rskicka]') : null;
        if (l) {
          if (o.oppna) { e.preventDefault(); o.oppna(l.href); } // i Mina kurser: Claude öppnar inga länkar från kursens ram
          q('.rklar').textContent = 'Formuläret öppnas i webbläsaren. Tryck Skicka där.'; q('.rsjalv').hidden = true; q('.rklar').hidden = false;
          return;
        }
        if (e.target === ruta || (t && t.hasAttribute('data-rstang'))) { ruta.close(); return; }
        if (!t) return;
        if (t.hasAttribute('data-rtyp')) { typ = t.getAttribute('data-rtyp'); rita(); }
        else if (t.hasAttribute('data-rkopiera')) kopiera();
      });
      q('#rapporttext').addEventListener('input', rita);
    }
    function oppna() {
      if (!ruta) bygg();
      if (ruta.open) return;
      typ = 'fel'; q('#rapporttext').value = ''; rita(); ruta.showModal();
      q('[data-rtyp="fel"]').focus();
    }
    function stangKort() { if (kort) { kort.remove(); kort = null; } }
    function krasch(e) {
      if (/ResizeObserver loop/.test((e && e.message) || '')) return; // webbläsarens egen notis, inget är trasigt
      senast = felkod(e);
      if (kort) return; // ett kort räcker, också när samma fel kommer många gånger
      kort = d.createElement('div'); kort.className = 'fel krasch'; kort.setAttribute('role', 'alert');
      kort.innerHTML = '<b>Något gick fel på sidan</b><p>Ladda om sidan om något ser konstigt ut.</p><div><button type="button" class="knapp prim liten" data-rapport>Rapportera felet</button><button type="button" class="knapp sek liten" data-rbort>Stäng</button></div>';
      d.body.appendChild(kort);
    }
    root.addEventListener('error', krasch);
    d.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-rapport],[data-rbort]') : null; if (!t) return;
      if (t.hasAttribute('data-rapport')) oppna();
      if (kort && kort.contains(t)) stangKort();
    });
  }

  var Rapport = { rensaFel: rensaFel, felkod: felkod, webblasare: webblasare, fakta: fakta, rapportText: rapportText, formularLank: formularLank, starta: starta, IKON: IKON };
  if (typeof module !== 'undefined' && module.exports) module.exports = Rapport; else root.Rapport = Rapport;
})(typeof window !== 'undefined' ? window : this);
