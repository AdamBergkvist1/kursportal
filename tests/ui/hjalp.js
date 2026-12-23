// Gemensamt för UI-testerna i tests/ui/ (pluggvy 14): låtsas-claude, html-skalet, den lilla servern och listan över vyer.
const fs = require('fs');
const path = require('path');
const http = require('http');

// Låtsas-claude som källtext för en <script>: en låtsad window.claude med db i minnet (collection), sample med
// svaret svar (i bitar som i en riktig chatt), mcp och assets. Samma beteende i alla test; bara svaret skiljer.
// Lagret överlever omladdning (sessionStorage), data() är djupfryst, och lyssnarna får en skrivning efter 5 ms,
// samlingarna först och alla samlingar. Globala hjälpare för testen: __lager, __db, __skriv, __skrivningar,
// __anrop (mcp-anrop), __skrivfel (lista med vägar vars set avvisas, t.ex. ['portal/status']), __samlingVantar (ms innan en samling svarar första gången), __samplefel (sätt för att sample ska svara med fel), __mcpfel (sätt för att mcp ska svara med fel), __fragor (sample-anrop), __svar (se sample),
// __uppladdat och __borttaget (assets), __raderingar (doc:<väg> och fil:<id> i den ordning de raderades).
function latsas(svar = 'Svar.') {
  return '(' + function (svar) {
    var lager = {}, dlyss = {}, klyss = [];
    try { lager = JSON.parse(sessionStorage.getItem('__lager') || '{}'); } catch (e) {}
    function spara() { try { sessionStorage.setItem('__lager', JSON.stringify(lager)); } catch (e) {} }
    function frys(x) { if (x && typeof x === 'object') { Object.keys(x).forEach(function (k) { frys(x[k]); }); Object.freeze(x); } return x; }
    function snap(p) { var d = lager[p]; return { id: p.split('/').pop(), exists: d !== undefined, data: function () { return d && frys(JSON.parse(JSON.stringify(d))); }, metadata: { hasPendingWrites: false } }; }
    function samling(c) {
      var docs = Object.keys(lager).filter(function (p) { return p.indexOf(c + '/') === 0 && p.split('/').length === c.split('/').length + 1; }).map(snap);
      return { docs: docs, size: docs.length, empty: !docs.length, metadata: { hasPendingWrites: false } };
    }
    function meddela(p) {
      setTimeout(function () {
        klyss.forEach(function (x) { x.f(samling(x.c)); });
        (dlyss[p] || []).forEach(function (f) { f(snap(p)); });
      }, 5);
    }
    function doc(p) {
      return {
        get: function () { return Promise.resolve(snap(p)); },
        set: function (d) { if ((window.__skrivfel || []).indexOf(p) >= 0) return Promise.reject(new Error('skrivfel')); lager[p] = JSON.parse(JSON.stringify(d)); spara(); window.__skrivningar = (window.__skrivningar || 0) + 1; meddela(p); return Promise.resolve(); },
        onSnapshot: function (f) { (dlyss[p] = dlyss[p] || []).push(f); setTimeout(function () { f(snap(p)); }, 0); return function () {}; },
        delete: function () { delete lager[p]; spara(); window.__raderingar.push('doc:' + p); meddela(p); return Promise.resolve(); },
      };
    }
    var db = {
      doc: doc,
      collection: function (c) { return { get: function () { return Promise.resolve(samling(c)); }, onSnapshot: function (f) { klyss.push({ c: c, f: f }); setTimeout(function () { f(samling(c)); }, window.__samlingVantar || 0); return function () {}; } }; },
    };
    window.__anrop = [];
    var mcp = { callTool: function (server, tool, input) { window.__anrop.push({ server: server, tool: tool, input: input }); return window.__mcpfel ? Promise.reject({ code: window.__mcpfel }) : Promise.resolve({ payload: { ok: true } }); } };
    // Svaret är svar, eller window.__svar när testet har satt den (då hela svaret på en gång). Med __svar satt
    // registreras frågan inte i __fragor (som rullningstestets gamla omslag).
    function sample(turer, opt) {
      if (window.__samplefel) return Promise.reject({ code: window.__samplefel }); // __samplefel: svaret kommer aldrig
      if (window.__svar) { var s = window.__svar; if (opt && opt.onText) opt.onText({ text: s, delta: '' }); return Promise.resolve({ text: s, truncated: false }); }
      window.__fragor = (window.__fragor || []).concat([turer]);
      return new Promise(function (res) { var i = 0; var t = setInterval(function () { i += 12; if (opt && opt.onText) opt.onText({ text: svar.slice(0, i), delta: '' }); if (i >= svar.length) { clearInterval(t); res({ text: svar, truncated: false }); } }, 10); });
    }
    var nr = 0; window.__uppladdat = []; window.__borttaget = []; window.__raderingar = [];
    var assets = {
      upload: function (b, x) { var id = ('a' + (++nr)).padEnd(32, '0'); window.__uppladdat.push({ id: id, storlek: b.size, typ: x && x.type }); return Promise.resolve({ id: id, url: '/_blob/' + id, sizeBytes: b.size, contentType: (x && x.type) || b.type }); },
      delete: function (id) { window.__borttaget.push(id); window.__raderingar.push('fil:' + id); return Promise.resolve({ deleted: true }); },
      list: function () { return Promise.resolve({ assets: [], usage: {} }); },
    };
    var tjanster = { db: db, sample: sample, mcp: mcp, assets: assets };
    window.__lager = lager;
    window.__db = db;
    window.__skriv = function (p, d) { return doc(p).set(d); };
    // desktop: null som i en vanlig flik, eller window.__desktop när testet har satt det (låtsat appfönster).
    window.claude = { use: function (n) { return Promise.resolve(n === 'desktop' ? window.__desktop || null : tjanster[n] || null); } };
  } + ')(' + JSON.stringify(svar).replace(/</g, '\\u003c') + ');'; // <: ett </script> i svaret bryter inte sidan
}

// Chattsvaret i klicktestet och rullningstestet (därför här och inte i klicktest.js): en formel, sidhänvisning,
// video och en lista.
const CHATTSVAR = 'Börja med $\\vek{u} \\bullet \\vek{v}$ och se s. 5 och video V1 1:30.\n\n- steg ett\n- steg två';

// Html-skalet runt portalens index.html; med latsas (källtext) läggs låtsas-claude först i sidan.
const skal = (html, latsas) => '<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light}body{margin:0}</style></head><body>' +
  (latsas ? '<script>' + latsas + '</script>' : '') + html + '</body></html>';

// Den lilla servern: / (och /index.html) ger portalen i skalet med låtsas-claude, /ren portalen utan låtsas-claude,
// övriga filer ur utmappen. Ger { server, bas, html }, bas med / på slutet.
function startaServer(utmapp, latsas) {
  const html = fs.readFileSync(path.join(utmapp, 'index.html'), 'utf8');
  const sida = (res, body) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(body); };
  const server = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split('?')[0]);
    if (u === '/' || u === '/index.html') return sida(res, skal(html, latsas));
    if (u === '/ren') return sida(res, skal(html));
    const p = path.join(utmapp, u);
    if (p.startsWith(utmapp) && fs.existsSync(p) && fs.statSync(p).isFile()) { res.writeHead(200, /\.html$/.test(p) ? { 'content-type': 'text/html; charset=utf-8' } : {}); res.end(fs.readFileSync(p)); return; }
    res.writeHead(404); res.end();
  }).listen(0);
  return { server, bas: 'http://localhost:' + server.address().port + '/', html };
}

// Alla vyer i en kurs (D = kursdata): start, kärnan, regler, tentor, sök, varje metod, tentauppgift, kapitel,
// avsnitt och uppgift, i den ordningen.
function vyer(D) {
  const h = ['#start', '#karna', '#regler', '#tentor', '#sok'];
  ((D.karna || {}).metoder || (D.karna || {}).operationer || []).forEach((o) => h.push('#k-' + o.id));
  ((D.tentor || {}).tentor || []).forEach((t) => t.uppgifter.forEach((u) => h.push('#t-' + t.id + '-' + u.nr)));
  D.struktur.kapitel.forEach((k) => { h.push('#kap-' + k.nr); k.avsnitt.forEach((a) => h.push('#a-' + a.nr)); });
  Object.keys(D.uppgifter || {}).forEach((nr) => h.push('#u-' + nr));
  return h;
}

// Ett låtsat appfönster (desktop.d.ts) för page.addInitScript: macOS, fönstret har titelrad tills setOptions anropas,
// och svarar applied "now". Anropen hamnar i window.__fonster. lov = tillåtelsen overlay (Windows).
function latsasDesktop(plattform = 'darwin', lov = 'granted') {
  return '(' + function (plattform, lov) {
    var ram = { x: 100, y: 50, width: 1280, height: 860 };
    var nu = {}; window.__fonster = [];
    window.__desktop = {
      install: { state: function () { return Promise.resolve('installed'); } },
      permissions: { state: function () { return Promise.resolve(lov); }, request: function (l) { lov = 'granted'; var r = {}; l.forEach(function (n) { r[n] = lov; }); return Promise.resolve(r); } },
      tray: { set: function (o) { window.__ikon = o; window.__fonster.push('ikon'); return Promise.resolve(true); }, remove: function () { window.__fonster.push('ikon bort'); return Promise.resolve(); } },
      os: { platform: function () { return Promise.resolve(plattform); } },
      window: {
        getOptions: function () { window.__fonster.push('get'); return Promise.resolve({ options: nu, applied: nu }); },
        setOptions: function (o) { window.__fonster.push(JSON.stringify(o)); nu = o; return Promise.resolve({ applied: 'now', reloading: false, options: o }); },
        hide: function () { window.__fonster.push('hide'); return Promise.resolve(); },
        show: function () { window.__fonster.push('show'); window.dispatchEvent(new Event('focus')); return Promise.resolve(); },
        getBounds: function () { return Promise.resolve(ram); },
        setBounds: function (b) { window.__fonster.push('bounds ' + b.width); ram = b; return Promise.resolve(); },
      },
    };
  } + ')(' + JSON.stringify(plattform) + ',' + JSON.stringify(lov) + ');';
}

module.exports = { latsas, CHATTSVAR, skal, startaServer, vyer, latsasDesktop };
