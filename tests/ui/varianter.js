// Varianttest: kursen byggd som om delar hoppats över i uppstarten (tests/varianter.py).
// Varje vy i varje variant öppnas på datorbredd och telefonbredd. Räknar sidfel, trasig text
// ("undefined", "NaN"), tomma vyer och sidledes scroll, och kontrollerar varje variants tomlägen.
// Körs: node tests/ui/varianter.js [utmapp]
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');

const UT = path.resolve(process.argv[2] || 'dist-varianter');
execFileSync('python3', [path.join(__dirname, '..', 'varianter.py'), UT], { stdio: 'inherit' });
const SKAL = (x) => '<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1"><style>body{margin:0}</style></head><body>' + x + '</body></html>';
const LATSAS = `(function(){ var lager={}, lyss={};
  function snap(p){ var d=lager[p]; return { exists: d!==undefined, data: function(){ return d && JSON.parse(JSON.stringify(d)); }, metadata:{hasPendingWrites:false} }; }
  function doc(p){ return { get: function(){ return Promise.resolve(snap(p)); }, set: function(d){ lager[p]=JSON.parse(JSON.stringify(d)); (lyss[p]||[]).forEach(function(f){ f(snap(p)); }); return Promise.resolve(); },
    onSnapshot: function(f){ (lyss[p]=lyss[p]||[]).push(f); setTimeout(function(){ f(snap(p)); },0); return function(){}; } }; }
  function sample(t,o){ return Promise.resolve({ text: 'Se s. 1.', truncated:false }); }
  window.claude = { use: function(n){ return Promise.resolve(n==='db'?{doc:doc}:n==='sample'?sample:null); } }; })();`;

// Vad varje variant ska visa (tomlägen och val).
const FORVANTAT = {
  utan_tentor: [['#start', (t, nav) => !/Tentakärnan|Gamla tentor/.test(nav) && !/Bara tentor/.test(t)]],
  utan_bok: [['#a-1.1', (t) => !/^Läs$/m.test(t) && !/^Räkna$/m.test(t)], ['#start', /Gamla tentor/], ['#sok', null]],
  utan_videor: [['#a-1.2', (t) => !/^Titta$/m.test(t)], ['#k-M1', /Räkna vinkeln/]],
  utan_sidbilder: [['#u-1.3', /s\. 6/], ['#t-26-01-15-1', (t) => !/i originalet/.test(t)]],
  bara_bok: [['#kap-1', (t) => /^Avsnitt/m.test(t) && !/Ny idé|Knyter ihop/.test(t)], ['#a-1.2', (t) => !/Bygger på|Används i/.test(t)], ['#start', (t, nav) => !/Tentakärnan|Gamla tentor/.test(nav)]],
  bara_tentor: [['#start', /Gamla tentor/], ['#tentor', /Uppgift 1/]],
  minimal: [['#start', (t, nav) => /Inga uppgifter inlästa/.test(t) && !/Tentakärnan|Gamla tentor/.test(nav)], ['#a-1.1', (t) => !/^(Läs|Titta|Räkna|Tentakärnan)$/m.test(t)]],
  andra_val: [['#start', /\d+ dagar till tentan · mån 1 jun/], ['#u-1.4', (t) => !/Ledtråd/.test(t)], ['#t-26-01-15-1', (t) => !/Ledtråd/.test(t)], ['#k-M1', (t, nav, harCanvas) => harCanvas]],
};

(async () => {
  const varianter = fs.readdirSync(UT).filter((n) => !n.startsWith('_') && fs.existsSync(path.join(UT, n, 'index.html')));
  const browser = await chromium.launch();
  let ok = 0, fel = 0;
  const kolla = (v, t) => { if (v) ok++; else { fel++; console.log('FEL:', t); } };
  for (const namn of varianter) {
    const mapp = path.join(UT, namn), html = fs.readFileSync(path.join(mapp, 'index.html'), 'utf8');
    const server = http.createServer((req, res) => {
      const u = decodeURIComponent(req.url.split('?')[0]);
      if (u === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(SKAL('<script>' + LATSAS + '</script>' + html)); return; }
      const p = path.join(mapp, u);
      if (p.startsWith(mapp) && fs.existsSync(p) && fs.statSync(p).isFile()) { res.writeHead(200); res.end(fs.readFileSync(p)); return; }
      res.writeHead(404); res.end();
    }).listen(0);
    const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    const sidfel = [];
    page.on('pageerror', (e) => sidfel.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|ERR_|Failed to load/.test(m.text())) sidfel.push(m.text()); });
    page.on('response', (r) => { if (r.status() === 404 && !/favicon/.test(r.url())) sidfel.push('saknas: ' + r.url()); });
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await page.goto('http://localhost:' + server.address().port + '/'); await page.waitForTimeout(300);
    const D = await page.evaluate(() => JSON.parse(document.getElementById('kursdata').textContent));
    const hashar = ['#start', '#karna', '#regler', '#tentor', '#sok'];
    ((D.karna || {}).metoder || (D.karna || {}).operationer || []).forEach((o) => hashar.push('#k-' + o.id));
    ((D.tentor || {}).tentor || []).forEach((t) => t.uppgifter.forEach((u) => hashar.push('#t-' + t.id + '-' + u.nr)));
    D.struktur.kapitel.forEach((k) => { hashar.push('#kap-' + k.nr); k.avsnitt.forEach((a) => hashar.push('#a-' + a.nr)); });
    Object.keys(D.uppgifter || {}).forEach((nr) => hashar.push('#u-' + nr));
    let trasiga = [], tomma = [];
    for (const h of hashar) {
      await page.evaluate((x) => { location.hash = x; }, h); await page.waitForTimeout(60);
      if (h === '#start') for (const f of ['ej', 'hjalp', 'tentor', 'stjarna', 'alla']) { if (await page.$('[data-filter="' + f + '"]')) { await page.click('[data-filter="' + f + '"]'); await page.waitForTimeout(20); } }
      if (/^#k-/.test(h)) for (const f of ['las', 'titta', 'ova', 'tenta', 'steg']) { await page.click('[data-flik="' + f + '"]'); await page.waitForTimeout(20); }
      if (h === '#sok') { await page.fill('#sokfalt', 'vektor'); await page.waitForTimeout(40); }
      const t = await page.innerText('#main');
      if (/undefined|NaN|\[object|null\b/.test(t)) trasiga.push(h + ': ' + (t.match(/.{0,30}(undefined|NaN|\[object|null\b).{0,30}/) || [''])[0]);
      if (t.trim().length < 12) tomma.push(h);
    }
    kolla(!trasiga.length, namn + ': ingen trasig text (' + trasiga.join(' | ') + ')');
    kolla(!tomma.length, namn + ': inga tomma vyer (' + tomma.join(', ') + ')');
    for (const [h, f] of FORVANTAT[namn] || []) {
      await page.evaluate((x) => { location.hash = x; }, h); await page.waitForTimeout(60);
      const t = await page.innerText('#main'), nav = await page.innerText('nav'), harCanvas = !!(await page.$('canvas.figur3d'));
      kolla(!f || (typeof f === 'function' ? f(t, nav, harCanvas) : f.test(t)), namn + ': ' + h + ' visar rätt (' + String(f) + ')');
    }
    // meny in och ut, chatten utan hjälpknappar
    await page.click('#menyknapp'); await page.waitForTimeout(40); await page.click('#menyknapp'); await page.waitForTimeout(40);
    await page.setViewportSize({ width: 390, height: 844 });
    const breda = [];
    for (const h of hashar) {
      await page.evaluate((x) => { location.hash = x; }, h); await page.waitForTimeout(30);
      const b = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (b > 1) breda.push(h + ' ' + b + 'px');
    }
    kolla(!breda.length, namn + ': ingen sidledes scroll på telefon (' + breda.join(', ') + ')');
    kolla(!sidfel.length, namn + ': inga sidfel (' + sidfel.slice(0, 5).join(' | ') + ')');
    console.log(namn + ': ' + hashar.length + ' vyer');
    await page.close(); server.close();
  }
  console.log(ok + ' ok, ' + fel + ' fel');
  await browser.close();
  process.exit(fel ? 1 : 0);
})();
