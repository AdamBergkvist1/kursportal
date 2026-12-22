// Jämför alla vyer (BFS över #-länkar) mellan två byggen av en portal: sidfel, sidledes scroll på 390 px och vilka vyer som skiljer.
// Användning: NODE_PATH=$(npm root -g) node verktyg/jamfor-vyer.js <gammal.html> <ny.html>
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs');
const [gammal, ny] = process.argv.slice(2);
async function vyer(fil, b, w) {
  const html = fs.readFileSync(fil, 'utf8');
  const s = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(html); }).listen(0);
  const p = await b.newPage({ viewport: { width: w, height: 900 } }); const fel = []; p.on('pageerror', (e) => fel.push(String(e)));
  await p.route(/fonts\.(googleapis|gstatic)/, (r) => r.abort());
  await p.goto('http://localhost:' + s.address().port + '/#start'); await p.waitForTimeout(800);
  const sedda = new Map(), ko = ['#start']; let bred = [];
  while (ko.length && sedda.size < 600) {
    const h = ko.shift(); if (sedda.has(h)) continue;
    await p.evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(60);
    const t = await p.evaluate(() => (document.getElementById('main') || document.body).innerText);
    sedda.set(h, t);
    if (w < 500) { const d = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (d > 1) bred.push(h); }
    // Flikarna (avsnittet och Pluggvyn): öppna var och en, så att länkarna och bredden bakom dem kommer med.
    const flikar = await p.evaluate(() => [...document.querySelectorAll('[role="tab"]')].map((x) => x.hasAttribute('data-aflik') ? '[data-aflik="' + x.getAttribute('data-aflik') + '"]' : '[data-flik="' + x.getAttribute('data-flik') + '"]').reverse());
    for (const f of flikar) {
      await p.evaluate((s) => document.querySelector(s).click(), f);
      if (w < 500 && await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) > 1) bred.push(h + f);
      for (const l of await p.$$eval('#main a[href^="#"]', (a) => a.map((x) => x.getAttribute('href')))) if (!sedda.has(l) && l.length > 1) ko.push(l);
    }
    for (const l of await p.$$eval('a[href^="#"]', (a) => a.map((x) => x.getAttribute('href')))) if (!sedda.has(l) && l.length > 1) ko.push(l);
  }
  s.close(); await p.close(); return { sedda, fel, bred };
}
(async () => {
  const b = await chromium.launch();
  for (const w of [1280, 390]) {
    const a = await vyer(gammal, b, w), n = await vyer(ny, b, w);
    const olika = [...a.sedda.keys()].filter((h) => a.sedda.get(h) !== n.sedda.get(h));
    console.log(w + 'px: vyer', a.sedda.size, '/', n.sedda.size, '| sidfel', a.fel.length, '/', n.fel.length, n.fel.slice(0, 2), '| bred', n.bred.length, '| olika:', olika.join(' '));
    if (olika.includes('#start')) { const ra = n.sedda.get('#start').split('\n').slice(0, 3).join(' | '); console.log('  ny start:', ra); }
  }
  await b.close();
})();
