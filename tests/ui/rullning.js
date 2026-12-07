// Rullningstest (pluggvy 12): inga rutor med lodrät rullning som inte ska ha det, och rutor som rullar i sidled
// klipper inte sitt innehåll upptill eller nedtill och har en diskret list. Alla vyer i testkursen, dator och telefon,
// Pluggvyn med alla flikar och hela exemplet, #regler, chatten med svar (brett, högt, två långa), och sidvisaren öppen.
// Sidan som helhet får inte bli bredare än fönstret. Undantagen ska fortfarande rulla där de behöver (prövas i två vyer).
// Bredder: 1280, 1100 och 1038 (dator; kring 1040–1100 är uppgiftschattens skrivrad smalast), 390, 360 och 320 (telefon).
// Dessutom ett svep över skrivradens bredd (240–420 px) som inte beror på sidans layout.
// Mina kurser (uppstartssidan) har inga rullande rutor och prövas inte här.
// Körs: node tests/ui/rullning.js <utmapp med index.html>   (bygg först med bygg/bygg.py)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const http = require('http');

const UT = path.resolve(process.argv[2] || 'dist');
const kt = fs.readFileSync(path.join(__dirname, 'klicktest.js'), 'utf8');
// Samma låtsas-claude som klicktestet, läst ur dess källtext: skört, och faller med ett tydligt fel om LATSAS byter form där.
const traff = kt.match(/const LATSAS = (`[\s\S]*?`);/);
if (!traff) throw new Error('rullning.js: hittar inte `const LATSAS = `...`;` i tests/ui/klicktest.js');
const LATSAS = eval(traff[1]);
const SKAL = (innehall) => '<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light}body{margin:0}</style></head><body>' + innehall + '</body></html>';

// Ytor som ska rulla lodrätt, med skäl.
const UNDANTAG = [
  ['nav.meny', 'menyn är fäst i fönstrets höjd på datorn och rullar själv'],
  ['.bubblor', 'chattens meddelandelista har en högsta höjd och rullar när samtalet blir långt'],
  ['.vbild', 'sidvisaren (boksidan eller tentans original i stort format) rullar som i dag'],
  ['#chattfalt', 'skrivrutan rullar när den egna texten blir längre än rutan (men inte när den är tom)'],
];
// Ett chattsvar med breda och höga formler, för läget "chatten med bred formel": ett $$-block på egna rader (blir
// .texblock), $$ mitt i ett stycke (ingen .texblock) och en lång formel i texten.
const MATRIS5 = '\\begin{pmatrix} ' + [1, 2, 3, 4, 5].map((i) => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((j) => 'a_{' + i + j + '}').join(' & ')).join(' \\\\ ') + ' \\end{pmatrix}';
const BRETT_SVAR = 'Totalmatrisen blir\n$$\n' + MATRIS5 + '\n$$\nStäll upp $$\\begin{pmatrix} a_{11} & a_{12} & a_{13} & a_{14} & a_{15} & a_{16} & a_{17} & a_{18} \\\\ a_{21} & a_{22} & a_{23} & a_{24} & a_{25} & a_{26} & a_{27} & a_{28} \\\\ a_{31} & a_{32} & a_{33} & a_{34} & a_{35} & a_{36} & a_{37} & a_{38} \\end{pmatrix}$$ ' +
  'och sedan $$\\cos\\theta = \\frac{\\vek{u} \\bullet \\vek{v}}{|\\vek{u}|\\,|\\vek{v}|} = \\frac{u_1v_1 + u_2v_2 + u_3v_3 + u_4v_4 + u_5v_5}{\\sqrt{u_1^2 + u_2^2 + u_3^2 + u_4^2 + u_5^2}\\,\\sqrt{v_1^2 + v_2^2 + v_3^2 + v_4^2 + v_5^2}}$$ ' +
  'där $u_1v_1 + u_2v_2 + u_3v_3 + u_4v_4 + u_5v_5 + u_6v_6 + u_7v_7 + u_8v_8 + u_9v_9$ är summan.';
// Ett långt svar (många stycken), två i rad: listan ska rulla, bubblorna ska inte krympa och klippa texten.
const LANGT_SVAR = Array.from({ length: 14 }, (_, i) => 'Stycke ' + (i + 1) + ': räkna skalärprodukten $\\vek{u} \\bullet \\vek{v}$ och jämför med längderna.').join('\n\n');
// Låter testet byta låtsas-claudes svar (window.__svar) utan att ändra klicktestets LATSAS.
const BYT_SVAR = `(function(){ var c; Object.defineProperty(window, 'claude', { configurable: true, get: function(){ return c; }, set: function(v){
  c = { use: function(n){ return v.use(n).then(function(f){ if (n !== 'sample') return f; return function(t, o){ if (!window.__svar) return f(t, o); var s = window.__svar; if (o && o.onText) o.onText({ text: s, delta: '' }); return Promise.resolve({ text: s, truncated: false }); }; }); } }; } }); })();`;

// Körs i sidan. Fel ges som [element, mått] så att samma ruta i flera vyer blir ett fel.
// - lodrat: element som kan rulla lodrätt utan att vara undantag, och en tom skrivruta där platshållaren inte får plats;
// - klipper: rutor som bara rullar i sidled (overflow-y hidden) men vars innehåll är högre än rutan;
// - tjock: rutor i sidled utan tunn list;
// - helaRutan: rutor som rullar i sidled i sin helhet för att en display-formel i dem är bred;
// - bredd: dokumentet är bredare än fönstret (hela sidan rullar i sidled).
function granska(undantag) {
  const namn = (e) => {
    const d = []; let x = e;
    while (x && x !== document.body && d.length < 3) { d.unshift(x.tagName.toLowerCase() + (x.id ? '#' + x.id : '') + (typeof x.className === 'string' && x.className.trim() ? '.' + x.className.trim().split(/\s+/).slice(0, 2).join('.') : '')); x = x.parentElement; }
    return d.join(' > ');
  };
  const lodrat = [], klipper = [], tjock = [], helaRutan = [], bredd = [];
  const de = document.documentElement;
  if (de.scrollWidth > innerWidth + 1) bredd.push(['dokumentet', de.scrollWidth + '/' + innerWidth + ' px']);
  for (const e of document.querySelectorAll('body *')) {
    const s = getComputedStyle(e);
    if (s.display === 'none' || !e.getClientRects().length) continue;
    const undan = undantag.some((u) => e.matches(u));
    if (e.matches('textarea') && !e.value && e.scrollHeight > e.clientHeight + 1) lodrat.push([namn(e), 'tom men platshållaren får inte plats, ' + e.scrollHeight + '/' + e.clientHeight]);
    if (/auto|scroll/.test(s.overflowY) && !undan) lodrat.push([namn(e), 'overflow-y ' + s.overflowY + ', ' + e.scrollHeight + '/' + e.clientHeight]);
    if (/auto|scroll/.test(s.overflowX) && !undan) {
      if (s.scrollbarWidth !== 'thin') tjock.push([namn(e), 'scrollbar-width ' + s.scrollbarWidth]);
      if (s.overflowY === 'hidden' && e.scrollHeight > e.clientHeight + 2) klipper.push([namn(e), 'innehållet ' + e.scrollHeight + ' px i ' + e.clientHeight + ' px']);
      // En bred formel rullar själv, inte hela rutan med texten runt omkring.
      if (e.scrollWidth > e.clientWidth + 1 && [...e.querySelectorAll('.katex-display')].some((d) => getComputedStyle(d).overflowX === 'visible' && d.scrollWidth > d.clientWidth + 1)) helaRutan.push([namn(e), '']);
    }
  }
  return { lodrat, klipper, tjock, helaRutan, bredd };
}
// Körs i sidan: undantaget sel rullar lodrätt i vyn (overflow-y auto och innehållet högre än rutan). Ger fel som text.
function rullar(sel) {
  const e = document.querySelector(sel);
  if (!e) return sel + ' saknas';
  const y = getComputedStyle(e).overflowY;
  return y === 'auto' && e.scrollHeight > e.clientHeight + 1 ? '' : sel + ' rullar inte (overflow-y ' + y + ', ' + e.scrollHeight + '/' + e.clientHeight + ' px)';
}

(async () => {
  const html = fs.readFileSync(path.join(UT, 'index.html'), 'utf8');
  const server = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split('?')[0]);
    if (u === '/' || u === '/index.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(SKAL('<script>' + LATSAS + '</script>' + html)); return; }
    const p = path.join(UT, u);
    if (p.startsWith(UT) && fs.existsSync(p) && fs.statSync(p).isFile()) { res.writeHead(200); res.end(fs.readFileSync(p)); return; }
    res.writeHead(404); res.end();
  }).listen(0);
  const bas = 'http://localhost:' + server.address().port + '/';
  const browser = await chromium.launch();
  let ok = 0, fel = 0;
  const kolla = (villkor, text) => { if (villkor) ok++; else { fel++; console.log('FEL:', text); } };

  for (const [w, h] of [[1280, 860], [1100, 860], [1038, 860], [390, 844], [360, 780], [320, 700]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    const sidfel = [];
    page.on('pageerror', (e) => sidfel.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.googleapis|ERR_|Failed to load resource/.test(m.text())) sidfel.push(m.text()); });
    await page.addInitScript(BYT_SVAR);
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await page.goto(bas); await page.waitForSelector('main h1');
    const D = await page.evaluate(() => JSON.parse(document.getElementById('kursdata').textContent));
    const klicka = async (sel) => { if (await page.$(sel)) { await page.click(sel); await page.waitForTimeout(120); } };
    // Chattsvaret är klart när skrivrutan går att använda igen.
    const svar = async (text, gor) => {
      const n = await page.evaluate((x) => { window.__svar = x; return document.querySelectorAll('.bubbla.assistant').length; }, text);
      await gor();
      await page.waitForFunction((n) => document.querySelectorAll('.bubbla.assistant').length > n && !document.getElementById('chattfalt').disabled, n);
      await page.evaluate(() => { window.__svar = null; });
    };
    const fraga = async (text) => { await page.fill('#chattfalt', 'Varför?'); await svar(text, () => page.press('#chattfalt', 'Enter')); };
    // Vyerna som i tests/ui/varianter.js, plus lägen inne i vyerna (flikar, hela exemplet, chatt, sidvisare).
    // [hash, gör (väntar själv tills vyn är klar), beskrivning, undantag som ska rulla i vyn]
    const vyer = [['#start'], ['#karna'], ['#regler'], ['#tentor'], ['#sok', async () => { await page.fill('#sokfalt', 'vektor'); await page.waitForTimeout(120); }]];
    for (const f of ['ej', 'hjalp', 'tentor', 'stjarna']) vyer.push(['#start', () => klicka('[data-filter="' + f + '"]'), 'filter ' + f]);
    ((D.karna || {}).metoder || []).forEach((o) => {
      for (const f of ['steg', 'las', 'titta', 'ova', 'tenta']) vyer.push(['#k-' + o.id, () => klicka('[data-flik="' + f + '"]'), 'flik ' + f]);
      vyer.push(['#k-' + o.id, async () => { await klicka('[data-flik="steg"]'); await klicka('[data-exalla]'); }, 'hela exemplet']); // fallkorten (.fkb) och svaret
    });
    ((D.tentor || {}).tentor || []).forEach((t) => t.uppgifter.forEach((u) => vyer.push(['#t-' + t.id + '-' + u.nr])));
    D.struktur.kapitel.forEach((k) => { vyer.push(['#kap-' + k.nr]); k.avsnitt.forEach((a) => vyer.push(['#a-' + a.nr])); });
    Object.keys(D.uppgifter || {}).forEach((nr) => vyer.push(['#u-' + nr]));
    vyer.push(['#a-1.2', () => svar(null, () => page.click('[data-chattfraga]')), 'chatten med svar']);
    vyer.push(['#u-1.2', () => svar(BRETT_SVAR, () => page.click('[data-chattsnabb="ledtrad"]')), 'chatten med bred formel']);
    vyer.push(['#u-1.4', () => svar(null, () => page.click('[data-chattsnabb="ledtrad"]')), 'chatten med svar']);
    vyer.push(['#u-1.3', async () => { await svar(LANGT_SVAR, () => page.click('[data-chattsnabb="ledtrad"]')); await fraga(LANGT_SVAR); }, 'chatten med två långa svar', '.bubblor']);
    vyer.push(['#a-1.2', async () => { await page.click('[data-sida="4"]'); await page.waitForFunction(() => { const i = document.querySelector('.vbild img'); return i && i.complete && i.naturalHeight; }); }, 'sidvisaren', '.vbild']);

    const funna = new Map(); // fel (slag och element) → vyer och mått
    const notera = (slag, lista, vy) => lista.forEach(([el, matt]) => { const k = slag + ': ' + el; if (!funna.has(k)) funna.set(k, []); const v = funna.get(k); if (!v.length || v[v.length - 1][0] !== vy) v.push([vy, matt]); });
    for (const [hash, gor, beskr, ska] of vyer) {
      await page.keyboard.press('Escape').catch(() => {});
      if (await page.evaluate((x) => location.hash === x, hash)) { await page.evaluate(() => { location.hash = '#tentor'; }); await page.waitForTimeout(60); }
      await page.evaluate((x) => { location.hash = x; }, hash); await page.waitForTimeout(120);
      if (gor) await gor();
      const r = await page.evaluate(granska, UNDANTAG.map((u) => u[0]));
      const vy = hash + (beskr ? ' (' + beskr + ')' : '');
      if (ska) { const f = await page.evaluate(rullar, ska); if (f) notera('undantag rullar inte', [[ska, f]], vy); }
      notera('rullar lodrätt', r.lodrat, vy); notera('klipper i höjdled', r.klipper, vy); notera('tjock list', r.tjock, vy);
      notera('bred formel drar hela rutan i sidled', r.helaRutan, vy); notera('sidan bredare än fönstret', r.bredd, vy);
    }
    // Svep som inte beror på sidans layout: skrivraden i #u-1.2 sätts till var 4:e bredd 240–420 px, och den tomma
    // skrivrutan (uppgiftschattens långa platshållare) ska aldrig rulla. Prövar gränserna i mall.html (@container skriv).
    await page.evaluate(() => { location.hash = '#u-1.2'; }); await page.waitForTimeout(120);
    const svep = await page.evaluate(async () => {
      const f = document.getElementById('chattform'), t = document.getElementById('chattfalt'), ut = [];
      if (!f || !t || !t.classList.contains('uppg')) return ['hittar inte uppgiftschattens skrivruta'];
      t.value = '';
      for (let b = 240; b <= 420; b += 4) {
        f.style.cssText = 'width:' + b + 'px;flex:none';
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        if (t.scrollHeight > t.clientHeight + 1) ut.push(b + ' px (' + t.scrollHeight + '/' + t.clientHeight + ')');
      }
      f.style.cssText = '';
      return ut;
    });
    kolla(!svep.length, w + ' px: tom skrivruta i uppgiftschatten rullar inte vid skrivradsbredd 240–420 px' + (svep.length ? ': ' + svep.join(', ') : ''));
    for (const [k, v] of funna) kolla(false, w + ' px: ' + k + ' i ' + v.length + ' vyer, t.ex. ' + v.slice(0, 3).map(([vy, m]) => vy + (m ? ' [' + m + ']' : '')).join(', '));
    kolla(!funna.size, w + ' px: ' + vyer.length + ' vyer utan rutor som rullar i onödan eller klipper');
    kolla(!sidfel.length, w + ' px: inga sidfel (' + sidfel.slice(0, 3).join(' | ') + ')');
    await page.close();
  }
  console.log('Undantag som får rulla lodrätt: ' + UNDANTAG.map((u) => u[0] + ' (' + u[1] + ')').join('; '));
  console.log(ok + ' ok, ' + fel + ' fel');
  await browser.close(); server.close();
  process.exit(fel ? 1 : 0);
})();
