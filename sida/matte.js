// Matte i portalen: KaTeX för $…$, matriser med radoperationer som i kompendiet (ring vid raden
// man tar från, pil till raden man lägger till), stegformat för genomräknade exempel och
// formatering av Claudes svar. Ren funktion av text: inga DOM-anrop. Fungerar i node och webbläsare.
// Porterat från linjar-algebra-1ma350/portal/sida/logik.js (2026-11-02).
(function (root) {
  'use strict';

  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // Pilar ur PDF-text (⃗v eller v⃗) blir *v*.
  function stadaPilar(t) {
    return String(t).replace(/⃗\s*([A-Za-zÅÄÖåäö0-9]+)/g, '*$1*').replace(/([A-Za-zÅÄÖåäö0-9])⃗/g, '*$1*').replace(/⃗/g, '');
  }

  /* ---------- KaTeX ---------- */
  var KATEX_MAKRON = {};
  // Vektorer som i boken: \vek{u} → \vec{u}, \vek{AB} → \overrightarrow{AB}.
  function vekTillPil(latex) {
    return String(latex).replace(/\\vek\{([^{}]*)\}/g, function (m, x) {
      return x.replace(/\s/g, '').length === 1 ? '\\vec{' + x + '}' : '\\overrightarrow{' + x + '}';
    });
  }
  function tex(latex, block) {
    latex = vekTillPil(latex);
    var k = typeof katex !== 'undefined' ? katex : (root && root.katex);
    if (k) {
      var src = /\\d?frac/.test(latex) ? '\\displaystyle ' + latex : String(latex);   // bråk i full storlek
      try { return k.renderToString(src, { throwOnError: false, strict: false, displayMode: !!block, macros: KATEX_MAKRON }); } catch (e) { /* som text nedan */ }
    }
    return '<span class="tex">' + escHtml(latex) + '</span>';
  }
  function vektorHtml(namn) {
    return '<span class="vektor">' + tex('\\vek{' + String(namn).replace(/&#39;/g, "'") + '}') + '</span>';
  }

  // Under strömning: dölj matte som inte är färdigskriven ännu.
  function utanOppenMatte(t) {
    t = String(t);
    var dd = t.split('$$').length - 1;
    if (dd % 2 === 1) t = t.slice(0, t.lastIndexOf('$$'));
    var enkla = t.replace(/\$\$[^$]*\$\$/g, '').split('$').length - 1;
    if (enkla % 2 === 1) t = t.slice(0, t.lastIndexOf('$'));
    return t;
  }

  /* ---------- Radoperationer och matriser ---------- */
  function radop(s) {
    s = String(s).replace(/&lt;-&gt;|<->/g, '↔').replace(/\s+/g, ' ').trim();
    var m = /^r(\d+) ?↔ ?r(\d+)$/.exec(s);
    if (m) return { typ: 'byt', a: +m[1], b: +m[2] };
    m = /^r(\d+) ?([+−-]) ?(.*?) ?·? ?r(\d+)$/.exec(s);
    if (m) {
      var k = m[3].replace(/^\((.*)\)$/, '$1').trim() || '1';
      if (m[2] !== '+') k = /^[−-][^ ]*$/.test(k) ? k.replace(/^[−-]/, '') : / /.test(k) ? '−(' + k + ')' : '−' + k;
      return { typ: 'add', mal: +m[1], fran: +m[4], k: k.replace(/-/g, '−') };
    }
    m = /^(.+?) ?·? ?r(\d+)$/.exec(s);
    if (m) return { typ: 'mult', rad: +m[2], k: m[1].replace(/^\((.*)\)$/, '$1').replace(/-/g, '−') };
    return null;
  }
  var RADH = 26, MPAD = 4;
  function radopSvg(ops, nRader) {
    var delar = [], y = function (r) { return MPAD + RADH * (r - 1) + RADH / 2; };
    var ring = function (x, yy, k) {
      var w = Math.max(18, 7 * String(k).length + 10);
      return '<rect x="' + (x - w / 2) + '" y="' + (yy - 9) + '" width="' + w + '" height="18" rx="9" fill="#fff" stroke="#2F5BD3" stroke-width="1.4"/>' +
        '<text x="' + x + '" y="' + (yy + 4) + '" text-anchor="middle" font-size="11" font-weight="600" fill="#1E3F9E">' + escHtml(k) + '</text>';
    };
    var x0 = 12;
    ops.forEach(function (o) {
      var w = o.typ === 'byt' ? 18 : Math.max(18, 7 * String(o.k).length + 10), x = x0 + w / 2;
      if (o.typ === 'add') {
        delar.push('<path d="M' + x + ' ' + y(o.fran) + ' V' + y(o.mal) + ' H3" fill="none" stroke="#1F2328" stroke-width="1.2"/><path d="M2 ' + y(o.mal) + ' l6 -3.5 v7 z" fill="#1F2328"/>' + ring(x, y(o.fran), o.k));
      } else if (o.typ === 'mult') {
        delar.push(ring(x, y(o.rad), o.k));
      } else {
        delar.push('<path d="M3 ' + y(o.a) + ' H' + x + ' V' + y(o.b) + ' H3" fill="none" stroke="#1F2328" stroke-width="1.2"/><path d="M2 ' + y(o.a) + ' l6 -3.5 v7 z M2 ' + y(o.b) + ' l6 -3.5 v7 z" fill="#1F2328"/>');
      }
      x0 += w + 6;
    });
    var bredd = x0 + 2, h = MPAD * 2 + RADH * nRader;
    return '<svg class="radop" width="' + bredd + '" height="' + h + '" viewBox="0 0 ' + bredd + ' ' + h + '" aria-hidden="true" font-family="Public Sans, sans-serif">' + delar.join('') + '</svg>';
  }
  function radopText(o) {
    return o.typ === 'add' ? o.k + '·rad ' + o.fran + ' till rad ' + o.mal : o.typ === 'mult' ? 'rad ' + o.rad + ' gånger ' + o.k : 'byt rad ' + o.a + ' och ' + o.b;
  }
  function utanYttreParentes(x) {
    x = x.trim();
    if (x.charAt(0) !== '(' || x.charAt(x.length - 1) !== ')') return x;
    for (var i = 0, d = 0; i < x.length; i++) {
      if (x.charAt(i) === '(') d++; else if (x.charAt(i) === ')') { d--; if (d === 0 && i < x.length - 1) return x; }
    }
    return x.slice(1, -1).trim();
  }
  // Matriscell med bråk (10/7, −1/7, (a + 1)/2) ritas som bråk.
  function mcell(c) {
    var delar = c.split('/');
    if (delar.length !== 2 || !delar[0].trim() || !delar[1].trim() || /[^0-9a-zA-Z+\-−·() ²³\/]/.test(c)) return c;
    var t = delar[0].trim(), tecken = '';
    if (/^[−-]/.test(t) && !/^[−-]\(.*\)$/.test(t.slice(1))) { tecken = '-'; t = t.slice(1).trim(); }
    var latex = function (x) { return utanYttreParentes(x).replace(/−/g, '-').replace(/·/g, '\\cdot ').replace(/²/g, '^2').replace(/³/g, '^3'); };
    return tex(tecken + '\\tfrac{' + latex(t) + '}{' + latex(delar[1]) + '}');
  }
  // [[1, 2], [3, 4]] och [[1, 2 | 3], …], eventuellt följda av {radoperationer}. Körs på escapad text.
  function matriser(t) {
    return t.replace(/\[\[(.+?)\]\](?:\{([^{}]*)\})?/g, function (m, inre, opstr) {
      var rader = inre.split(/\],\s*\[/);
      var mat = '<span class="matris" role="img" aria-label="matris">' + rader.map(function (r) {
        var d = r.split('|'), v = d[0].split(/,\s*/).map(function (c) { return '<span>' + mcell(c.trim()) + '</span>'; }).join('');
        var h = d.length > 1 ? d[1].split(/,\s*/).map(function (c, i) { return '<span' + (i === 0 ? ' class="mhl"' : '') + '>' + mcell(c.trim()) + '</span>'; }).join('') : '';
        return '<span class="mrad">' + v + h + '</span>';
      }).join('') + '</span>';
      if (opstr == null) return mat;
      var ops = opstr.split(';').map(radop);
      if (ops.some(function (o) { return !o; })) return mat + '{' + opstr + '}';
      return '<span class="mledd" title="' + escHtml(ops.map(radopText).join(', ')) + '">' + mat + radopSvg(ops, rader.length) + '</span>';
    });
  }

  /* ---------- Text med matte ---------- */
  var SIDA_RE = /\bs\. (\d{1,4})(–\d{1,4})?/g;
  // ctx (valfritt): { harSida(n) } – sidhänvisningar blir knappar som öppnar sidvisaren.
  function inlineText(t, ctx) {
    t = matriser(escHtml(t));
    t = t.replace(/\*\*((?:[^*]|\*[^\s*]{1,6}\*)+?)\*\*/g, '<b>$1</b>');
    t = t.replace(/(^|[^*\w])\*([^\s*]{1,6})\*(?![*\w])/g, function (m, f, v) { return f + vektorHtml(v); });
    t = t.replace(/(\w)\*([A-Za-z][A-Za-z0-9]?)\*(?![*\w])/g, function (m, f, v) { return f + vektorHtml(v); });
    t = t.replace(/(^|[^*\w])\*([^*\s](?:[^*]*[^*\s])?)\*(?![*\w])/g, '$1<em>$2</em>');
    t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
    if (ctx && ctx.harSida) {
      t = t.replace(SIDA_RE, function (m, n) { return ctx.harSida(Number(n)) ? '<button type="button" class="sidlank" data-sida="' + n + '">' + m + '</button>' : m; });
    }
    return t.replace(/∥|‖|\|\|/g, '<span class="norm">||</span>');
  }
  function inline(t, ctx) {
    var matte = [];
    t = String(t == null ? '' : t).replace(/\$\$([^$\n]+?)\$\$/g, function (m, x) { matte.push([x, true]); return '' + (matte.length - 1) + ''; });
    t = t.replace(/\$([^$\n]+?)\$/g, function (m, x) { matte.push([x, false]); return '' + (matte.length - 1) + ''; });
    t = inlineText(t, ctx);
    return matte.length ? t.replace(/(\d+)/g, function (m, i) { return tex(matte[+i][0], matte[+i][1]); }) : t;
  }

  // Claudes svar: stycken, listor, rubriker, kod och $$-block.
  function formatSvar(text, ctx) {
    var rader = stadaPilar(String(text).replace(/\r/g, '')).split('\n'), ut = [], i = 0;
    var arPunkt = function (r) { return /^\s*[-•]\s+|^\s*\*\s+/.test(r); };
    var arNummer = function (r) { return /^\s*\d+[.)]\s+/.test(r); };
    var arRubrik = function (r) { return /^\s*#{1,6}\s+/.test(r); };
    var arKod = function (r) { return /^\s*```/.test(r); };
    var arLinje = function (r) { return /^\s*(---+|\*\*\*+)\s*$/.test(r); };
    while (i < rader.length) {
      var r = rader[i];
      if (!r.trim() || arLinje(r)) { i++; continue; }
      if (/^\s*\$\$/.test(r)) {
        var blk = r.trim().slice(2); i++;
        while (!/\$\$\s*$/.test(blk) && i < rader.length) blk += ' ' + rader[i++].trim();
        ut.push('<div class="texblock">' + tex(blk.replace(/\$\$\s*$/, '').trim(), true) + '</div>');
        continue;
      }
      if (arKod(r)) {
        var kod = []; i++;
        while (i < rader.length && !arKod(rader[i])) kod.push(rader[i++]);
        i++;
        ut.push('<pre>' + escHtml(kod.join('\n')) + '</pre>');
        continue;
      }
      if (arRubrik(r)) { ut.push('<h4 class="svrubrik">' + inline(r.replace(/^\s*#{1,6}\s+/, ''), ctx) + '</h4>'); i++; continue; }
      if (arPunkt(r) || arNummer(r)) {
        var ordnad = arNummer(r), punkter = [];
        while (i < rader.length) {
          var x = rader[i];
          if (ordnad ? arNummer(x) : arPunkt(x)) { punkter.push([x.replace(/^\s*(\d+[.)]|[-•*])\s+/, '')]); i++; continue; }
          if (x.trim() && /^\s{2,}/.test(x) && punkter.length && !arKod(x)) { punkter[punkter.length - 1].push(x.trim()); i++; continue; }
          if (!x.trim()) {
            var j = i; while (j < rader.length && !rader[j].trim()) j++;
            if (j < rader.length && (ordnad ? arNummer(rader[j]) : arPunkt(rader[j]))) { i = j; continue; }
          }
          break;
        }
        ut.push((ordnad ? '<ol>' : '<ul>') + punkter.map(function (p) { return '<li>' + p.map(function (s) { return inline(s, ctx); }).join('<br>') + '</li>'; }).join('') + (ordnad ? '</ol>' : '</ul>'));
        continue;
      }
      var stycke = [];
      while (i < rader.length && rader[i].trim() && !arKod(rader[i]) && !arRubrik(rader[i]) && !arPunkt(rader[i]) && !arNummer(rader[i]) && !arLinje(rader[i]) && !/^\s*\$\$/.test(rader[i])) stycke.push(rader[i++].trim());
      ut.push('<p>' + stycke.map(function (s) { return inline(s, ctx); }).join('<br>') + '</p>');
    }
    return ut.join('');
  }

  /* ---------- Genomräknade exempel: stegformat och fallkort ---------- */
  var UTFALL = { en: 'En lösning', oandl: 'Oändligt många', ingen: 'Ingen lösning' };
  function ledVidLika(t) {
    var ut = [], d = 0, start = 0;
    for (var i = 0; i < t.length; i++) {
      var c = t.charAt(i);
      if (c === '{') d++; else if (c === '}') d--;
      else if (c === '=' && d === 0) { ut.push(t.slice(start, i).trim()); start = i + 1; }
    }
    ut.push(t.slice(start).trim());
    return ut;
  }
  function rakningHtml(rader, f, klass) {
    return '<div class="' + klass + '">' + rader.map(function (r) {
      if (r.text != null) return '<span class="rtext">' + f(r.text) + '</span>';
      return ledVidLika(r.h).map(function (led, i) {
        return '<span class="rl">' + (i === 0 && r.etikett ? f(r.etikett) : '') + '</span><span class="rv">' + (i === 0 ? tex(r.v) : '') + '</span><span class="req">=</span><span class="rh">' + tex(led) + '</span>';
      }).join('');
    }).join('') + '</div>';
  }
  function fallHtml(fall, f) {
    return '<div class="fallrad">' + fall.map(function (x) {
      var u = UTFALL[x.utfall] ? x.utfall : 'oklar';
      return '<div class="fk ' + u + '"><div class="fkh">' + tex(x.villkor) + '</div>' +
        (x.rad ? '<div class="fkr"><span class="fketikett">raden blir</span><span>' + f(x.rad) + '</span></div>' : '') +
        '<div class="fkb">' + (x.rader && x.rader.length ? rakningHtml(x.rader, f, 'eqg') : '') + (x.text ? '<div>' + f(x.text) + '</div>' : '') + '</div>' +
        (UTFALL[x.utfall] ? '<div class="fktag">' + UTFALL[x.utfall] + '</div>' : '') + '</div>';
    }).join('') + '</div>';
  }
  function exSteg(x, f) {
    var h = '<div class="exgor">' + f(x.gor != null ? x.gor : (x.text || '')) + '</div>';
    if (x.kedja) h += '<div class="exkedja">' + f(x.kedja) + '</div>';
    if (x.rakning && x.rakning.length) h += '<div class="exrakning"><div class="exetikett">Räkning</div>' + rakningHtml(x.rakning, f, 'rgrid') + '</div>';
    if (x.fall && x.fall.length) h += fallHtml(x.fall, f);
    if (x.varning) h += '<div class="exvarning">⚠ ' + f(x.varning) + '</div>';
    if (x.varfor) h += '<details class="exvarfor"><summary>Varför?</summary><div>' + f(x.varfor) + '</div></details>';
    return h;
  }
  function svarTabell(rader, f) {
    return '<table class="svtab"><tr><th>Fall</th><th>Lösning</th></tr>' + rader.map(function (r) {
      return '<tr><td>' + tex(r.villkor) + '</td><td>' + f(r.losning) + '</td></tr>';
    }).join('') + '</table>';
  }

  var Matte = { escHtml: escHtml, stadaPilar: stadaPilar, tex: tex, vekTillPil: vekTillPil, utanOppenMatte: utanOppenMatte,
    radop: radop, radopText: radopText, matriser: matriser, inline: inline, formatSvar: formatSvar,
    ledVidLika: ledVidLika, rakningHtml: rakningHtml, fallHtml: fallHtml, exSteg: exSteg, svarTabell: svarTabell, UTFALL: UTFALL };
  if (typeof module !== 'undefined' && module.exports) module.exports = Matte; else root.Matte = Matte;
})(this);
