// Klicktest av portalen med Playwright och en låtsad window.claude (db i minnet, sample med fast svar).
// Körs: node tests/ui/klicktest.js <utmapp med index.html>   (bygg först med bygg/bygg.py)
// Räknar sidfel; varje kontroll skriver ok/FEL. Avslutar med exit 1 om något fel finns.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { latsas, CHATTSVAR, skal, startaServer, latsasDesktop } = require('./hjalp');

const UT = path.resolve(process.argv[2] || 'dist');
const LATSAS = latsas(CHATTSVAR);

(async () => {
  const { server, bas, html } = startaServer(UT, LATSAS);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  const sidfel = [];
  page.on('pageerror', (e) => sidfel.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.googleapis|ERR_|Failed to load resource/.test(m.text())) sidfel.push(m.text()); });
  page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  let ok = 0, fel = 0;
  const kolla = (villkor, text) => { if (villkor) { ok++; } else { fel++; console.log('FEL:', text); } };
  const gaTill = async (h) => { await page.evaluate((x) => { location.hash = x; }, h); await page.waitForTimeout(120); };
  const text = () => page.evaluate(() => document.getElementById('main').innerText);
  // Väntar tills den glidande utfällningen är klar (BESLUT 2026-12-10), före ett klick på något som just kom fram.
  const glidKlar = () => page.waitForFunction(() => !document.getAnimations().some((a) => a.playState === 'running' && a.effect && a.effect.getKeyframes().some((k) => k.height)), null, { timeout: 2000 });

  await page.goto(bas);
  await page.waitForTimeout(400);

  // Start
  let t = await text();
  kolla(/Start/.test(t) && /Börja här/.test(t), 'start visar Börja här');
  kolla((await page.$$('.ovrad')).length === 3, 'tre rader i överblicken (2 kapitel + tentor)');
  kolla((await page.$$('.rutnat .ruta')).length === 6, 'första kapitlet utfällt med 6 rutor (bokens och lektionens)');
  await page.click('[data-filter="tentor"]'); await page.waitForTimeout(80);
  kolla((await page.$$('.ovrad')).length === 1, 'filtret Bara tentor');
  await page.click('[data-filter="alla"]'); await page.waitForTimeout(80);
  await page.click('.ovrad:nth-child(2) .ovhuv'); await page.waitForTimeout(80);
  kolla((await page.$$('.rutnat')).length === 2, 'kapitel 2 fälls ut');

  // Meny
  kolla((await page.$$('nav .nl')).length >= 5, 'menyn har Start, Tentakärnan, Gamla tentor och kapitlen');

  // Tentakärnan
  await gaTill('#karna');
  t = await text();
  kolla(/Tentakärnan/.test(t) && /M1/.test(t) && /M3/.test(t), 'Tentakärnan listar metoderna');
  kolla(/Räkneregler/.test(t), 'räknereglerna finns');
  kolla(!(await page.$('#metoddetalj')) && (await page.$$('a.metodrad')).length === 4, 'Metodlistan ensam, utan pluggvy (pluggvy 07)');
  kolla(await page.$('[data-karnaordning="vikt"][aria-pressed="true"]') && !(await page.$('.metodlista .metodgrupp')), 'förvalt: efter vikt, utan grupprubriker');
  kolla((await page.$$('.metodrad .metodvikt .matare.vikt i')).length === 4, 'en stapel per metod');
  // Metodlistan som kort (pluggvy 10): id-etikett, namn, lösta tentauppgifter med mätare, kap vid Efter vikt, vikt med stapel
  const radText = (id) => page.$eval('a.metodrad[href="#k-' + id + '"]', (a) => a.innerText.replace(/\s+/g, ' ').trim());
  kolla((await page.$$('a.metodrad > .pill')).length === 4 && /^M1 Räkna vinkeln/.test(await radText('M1')), 'id som etikett före namnet');
  kolla(await page.evaluate(() => { const x = [...document.querySelectorAll('a.metodrad .metodnamn')].map((e) => e.getBoundingClientRect().left); return /^46px /.test(getComputedStyle(document.querySelector('a.metodrad')).gridTemplateColumns) && x.every((l) => Math.abs(l - x[0]) < 1); }), 'id-kolumnen fast 46px: namnen i linje');
  const matBredd = (id) => page.$eval('a.metodrad[href="#k-' + id + '"] .metodsub .matare i', (i) => i.style.width);
  const viktBredd = (id) => page.$eval('a.metodrad[href="#k-' + id + '"] .metodvikt .matare.vikt i', (i) => i.style.width);
  let r1 = await radText('M1'), r3 = await radText('M3'), r2, r4 = await radText('M4');
  kolla(/0 av 1 tentauppgift löst · kap 1/.test(r1) && (await page.$$('a.metodrad .metodsub .matare i')).length === 3 && await matBredd('M1') === '0%', 'mätare (tom) och "0 av 1 tentauppgift löst" med kap (' + r1 + ')');
  kolla(/0 av 2 tentauppgifter lösta · kap 2/.test(r3), 'plural: "0 av 2 tentauppgifter lösta" (' + r3 + ')');
  kolla(await page.$eval('a.metodrad[href="#k-M1"] .metodtext', (e) => /· kap\u00a01$/.test(e.textContent) && !!e.querySelector('.metodkap')), '"· kap N" i samma textföljd som texten, kap&nbsp;N');
  kolla(/0,7 vikt$/.test(r1) && /0,0 vikt$/.test(r4), 'vikten som tal med stapel');
  kolla(await viktBredd('M1') === '100%' && await viktBredd('M4') === '0%', 'viktstapeln: tyngsta full, M4 tom');
  const sub4 = await page.$eval('a.metodrad[href="#k-M4"] .metodsub', (e) => e.innerText.replace(/\s+/g, ' ').trim());
  kolla(!/tentauppgift/i.test(r4) && sub4 === 'kap 2', 'byggt kapitel utan tentauppgifter: ingen mätare, ingen ensam "· kap" (' + sub4 + ')');
  await gaTill('#t-26-01-15-1'); await page.click('[data-lost="hjalp"]'); await page.waitForTimeout(80);
  await gaTill('#karna');
  r1 = await radText('M1'); r3 = await radText('M3');
  kolla(/1 av 1 tentauppgift löst/.test(r1) && await matBredd('M1') === '100%', 'löst med hjälp räknas som löst, mätaren full (' + r1 + ')');
  kolla(/1 av 2 tentauppgifter lösta/.test(r3) && await matBredd('M3') === '50%', 'samma uppgift i en annan metod: 1 av 2, halv mätare (' + r3 + ')');
  // Delad tentauppgift (M2 och M3 delar 26-01-15 nr 2): markeringen syns på båda.
  await gaTill('#t-26-01-15-2'); await page.click('[data-lost="sjalv"]'); await page.waitForTimeout(80);
  await gaTill('#karna');
  r2 = await radText('M2'); r3 = await radText('M3');
  kolla(/1 av 1 tentauppgift löst/.test(r2) && /2 av 2 tentauppgifter lösta/.test(r3), 'delad tentauppgift räknas på båda metoderna (' + r2 + ' | ' + r3 + ')');
  await gaTill('#k-M3'); await page.click('[data-flik="tenta"]'); await page.waitForTimeout(60);
  const pv3 = (await page.innerText('#metoddetalj .pvlosta')).trim();
  kolla(pv3 === '2 av 2 tentauppgifter lösta' && await page.$eval('#metoddetalj .pvlosta .matare i', (i) => i.style.width) === '100%', 'Tenta-fliken: alla lösta, mätaren full (' + pv3 + ')');
  // Två uppgifter ur samma tenta: tentan räknas en gång i vikten (M3 finns på 1 av 1 tentor).
  const ch3 = (await page.innerText('#metoddetalj .mchips')).replace(/\s+/g, ' ');
  kolla(/1 av 1 tentor/.test(ch3), 'M3: två uppgifter ur samma tenta, "1 av 1 tentor" (' + ch3 + ')');
  await gaTill('#t-26-01-15-2'); await page.click('[data-lost="ej"]'); await page.waitForTimeout(80);
  await gaTill('#karna');
  r2 = await radText('M2'); r3 = await radText('M3');
  kolla(/0 av 1 tentauppgift löst/.test(r2) && /1 av 2 tentauppgifter lösta/.test(r3), 'delad tentauppgift ångrad (' + r2 + ' | ' + r3 + ')');
  await gaTill('#k-M1'); await page.click('[data-flik="tenta"]'); await page.waitForTimeout(60);
  kolla(/^1 av 1 tentauppgift löst$/.test((await page.innerText('#metoddetalj .pvlosta')).trim()) && await page.$('#metoddetalj .pvpanel .ikon-hjalp') !== null, 'Tenta-fliken: hur många som är lösta, och status per uppgift');
  await gaTill('#t-26-01-15-1'); await page.click('[data-lost="ej"]'); await page.waitForTimeout(80);
  await gaTill('#karna');
  r1 = await radText('M1'); r3 = await radText('M3');
  kolla(/0 av 1 tentauppgift löst/.test(r1) && await matBredd('M1') === '0%' && /0 av 2 tentauppgifter lösta/.test(r3), 'markeringen borttagen: 0 av 1 igen (' + r1 + ' | ' + r3 + ')');
  await page.click('[data-karnaordning="amne"]'); await page.waitForTimeout(150);
  kolla((await page.$$('.metodlista .metodgrupp')).length === 2 && await page.evaluate(() => localStorage.getItem('kursportal-karna-ordning')) === 'amne', 'per ämne: grupperna och valet sparas');
  kolla(!(await page.$('.metodlista .metodkap')) && !(await page.$('a.metodrad[href="#k-M4"] .metodsub')), 'per ämne: utan kap, och M4 utan underrad');
  await page.click('[data-karnaordning="vikt"]'); await page.waitForTimeout(150);
  kolla(!(await page.$('.metodlista .metodgrupp')), 'tillbaka till efter vikt');
  await page.click('a.metodrad[href="#k-M2"]'); await page.waitForTimeout(150);
  kolla(/Radreducera totalmatrisen/.test(await page.innerText('#metoddetalj')), 'M2 visas');
  kolla(!(await page.$('.metodlista')), 'Pluggvyn tar hela ytan: listan syns inte');
  kolla(/av 1 tentor/.test(await page.innerText('#metoddetalj .mchips')), 'chipsen visar antal tentor');
  kolla(/^M2 · avsnitt/.test(await page.innerText('#metoddetalj .pill')) && await page.$('#metoddetalj .pvhuvud [data-stj]') !== null, 'id och avsnitt som etikett, stjärna i huvudkortet');
  kolla((await page.$$('#metoddetalj .seg [role="tab"]')).length === 5 && (await page.$$('#metoddetalj .seg .ic')).length === 5 && (await page.$$('#metoddetalj .seg .n')).length === 5, 'segmentreglaget: fem flikar med ikon och antal');
  kolla(await page.$('#metoddetalj .uppdrag .gs .giv') !== null && !(await page.$('#metoddetalj .pvpanel .gs')), 'Uppdraget ovanför flikarna, inte i Steg');
  kolla(/Radreducera totalmatrisen/.test(await page.evaluate(() => document.title)), 'flikens titel visar metoden');
  kolla(await page.$('#metoddetalj .matris') !== null, 'exemplets matris ritas');
  await page.click('[data-exsteg="M2"]'); await page.waitForTimeout(80);
  kolla(/Svar:/.test(await page.innerText('#metoddetalj')), 'nästa steg visar till slut svaret');
  for (const fl of ['las', 'titta', 'ova', 'tenta']) {
    await page.click('[data-flik="' + fl + '"]'); await page.waitForTimeout(60);
    kolla((await page.getAttribute('[data-flik="' + fl + '"]', 'aria-selected')) === 'true', 'fliken ' + fl);
  }
  kolla(/Tenta 26-01-15/.test(await page.innerText('#metoddetalj')), 'fliken Tenta visar tentauppgiften');
  {
    const g = await page.innerText('#metoddetalj .pvgrannar'), m = /(\d) av 4/.exec(g), plats = m && +m[1];
    const nasta = await page.$('#metoddetalj .pvgrannar a[aria-label^="Nästa"]'), fore = await page.$('#metoddetalj .pvgrannar a[aria-label^="Föregående"]');
    kolla(plats && (plats === 1) === !fore && (plats === 4) === !nasta, 'plats ' + g.replace(/\s+/g, ' ') + ': pilar bara inåt');
    const ga = nasta || fore, mal = await ga.getAttribute('href');
    await ga.click(); await page.waitForTimeout(150);
    kolla(await page.evaluate(() => location.hash) === mal && (await page.getAttribute('[data-flik="steg"]', 'aria-selected')) === 'true', 'nästa/föregående byter metod och nollställer fliken');
    // gå längs listan från första till sista
    await gaTill('#karna'); const ordning = await page.$$eval('a.metodrad', (a) => a.map((x) => x.getAttribute('href')));
    await gaTill(ordning[0]); const sett = [ordning[0]];
    for (let i = 0; i < 5; i++) { const n = await page.$('#metoddetalj .pvgrannar a[aria-label^="Nästa"]'); if (!n) break; await n.click(); await page.waitForTimeout(120); sett.push(await page.evaluate(() => location.hash)); }
    kolla(JSON.stringify(sett) === JSON.stringify(ordning), 'nästa följer listans ordning (' + sett.join(' ') + ')');
    await page.click('#metoddetalj .tillb'); await page.waitForTimeout(150);
    kolla(await page.evaluate(() => location.hash) === '#karna' && await page.$('.metodlista') !== null, '← Alla metoder öppnar Metodlistan');
    await page.goBack(); await page.waitForTimeout(150);
    kolla(await page.evaluate(() => location.hash) === ordning[ordning.length - 1], 'webbläsarens bakåt går tillbaka till metoden');
  }
  await gaTill('#k-K2');
  kolla(/^M2 /.test(await page.innerText('#metoddetalj .pill')), 'gammal länk #k-K2 öppnar M2 (pluggvy 13)');
  await gaTill('#k-M3');
  await page.click('[data-exalla="M3"]'); await page.waitForTimeout(80);
  kolla(await page.evaluate(() => [...document.querySelectorAll('#metoddetalj .rgrid, #metoddetalj .exkedja, #metoddetalj .fkb')].every((e) => getComputedStyle(e).overflowY === 'hidden' && e.scrollHeight - e.clientHeight <= 1 || e.scrollHeight <= e.clientHeight)), 'inga lodräta rullister i exemplets räkningar');
  kolla(await page.$('#metoddetalj .fk.ingen') !== null && await page.$('#metoddetalj .svtab') !== null, 'fallkort och svarstabell i M3');
  await page.click('#metoddetalj [data-stj]'); await page.waitForTimeout(60);
  kolla(await page.$('#metoddetalj [data-stj][aria-pressed="true"]'), 'stjärnmärk en metod');
  // ★ i Metodlistans rad (pluggvy 10): syns efter stjärnmärkning, försvinner när den tas bort.
  await gaTill('#karna');
  kolla(await page.$('a.metodrad[href="#k-M3"] .metodnamn .stjm') !== null && (await page.$$('a.metodrad .stjm')).length === 1, '★ på den stjärnmärkta metodens rad i Metodlistan');
  await gaTill('#k-M3'); await page.click('#metoddetalj [data-stj]'); await page.waitForTimeout(60);
  await gaTill('#karna');
  kolla(!(await page.$('a.metodrad .stjm')), 'stjärnan borttagen: ingen ★ i Metodlistan');
  // Stjärnan på M3 sätts tillbaka: Start-filtret "stjarna" (.stjgrupp med M3) och "stjärnan sparad" (stjarnor['op:M3']) längre ned behöver den.
  await gaTill('#k-M3'); await page.click('#metoddetalj [data-stj]'); await page.waitForTimeout(60);
  kolla(await page.$('#metoddetalj [data-stj][aria-pressed="true"]'), 'stjärnmärkt igen');

  // Steg pedagogiskt uppdelat (pluggvy 08): tidslinje, varför/fallgrop vid steget, Därför hopfällt, exemplets kort, Börja om
  const stegKoll = async (bredd) => {
    // Sparningen av vyloggen (1,5 s) får låtsas-databasen att rita om allt; den ska vara klar före fokusproven nedan.
    await gaTill('#karna'); await gaTill('#k-M1'); await page.waitForTimeout(1600);
    const sk = await page.evaluate(() => {
      const k = document.querySelector('#metoddetalj .pvpanel .stegkort'); if (!k) return null;
      const li = [...k.querySelectorAll('ol.tl > li')];
      return { rubrik: k.querySelector('.sh h2').textContent, antal: li.length, nr: li.map((l) => l.querySelector('.nr').textContent).join(''),
        v: li.map((l) => !!l.querySelector('.stegruta.varfor')), f: li.map((l) => !!l.querySelector('.stegruta.fallgrop')), vtext: (li[0].querySelector('.stegruta.varfor') || {}).textContent || '',
        fkatex: !!(li[1] && li[1].querySelector('.stegruta.fallgrop .katex')),
        sist: [...k.children].slice(-2).map((e) => e.textContent), misstag: k.querySelectorAll(':scope > .stegruta.fallgrop.stor').length,
        misstagLi: k.querySelectorAll(':scope > .stegruta.fallgrop.stor li').length, alla: k.textContent, linje: getComputedStyle(li[0], '::before').width };
    });
    kolla(sk && sk.rubrik === 'Gör så här' && sk.antal === 3 && sk.nr === '123' && sk.linje === '2px', bredd + ': kortet Gör så här med numrerad tidslinje');
    kolla(sk && sk.v.join() === 'true,false,false' && sk.f.join() === 'false,true,false' && /Varför: Skalärprodukten/.test(sk.vtext), bredd + ': varför och fallgrop vid sitt steg, text-steg utan');
    kolla(sk && sk.fkatex, bredd + ': matten i fallgropsrutan ritas (KaTeX)');
    kolla(sk && /^Vanliga misstag:\s*Att glömma att dela med båda längderna\.\s*Att svara i grader/.test(sk.sist[1]) && sk.misstag === 1 && sk.misstagLi === 2 && !/Vanligaste|Vanligt misstag/.test(sk.alla), bredd + ': vanliga misstag i en ruta sist i kortet, båda i en lista (Adam 2026-12-08)');
    kolla(await page.$eval('#metoddetalj [data-dfor]', (b) => b.getAttribute('aria-expanded')) === 'false' && !/Formeln är Sats 1\.3/.test(await page.innerText('#metoddetalj')), bredd + ': Därför fungerar det hopfällt från början');
    kolla(await page.$('#metoddetalj .dfor .sh > h2 > button[data-dfor]') !== null && await page.$('#metoddetalj .dfor .sh > .shkalla button.kalla[data-sida]') !== null, bredd + ': Därför: fällknappen i en h2, källknappen i rubrikraden även hopfällt');
    await page.click('#metoddetalj [data-dfor]'); await page.waitForTimeout(80);
    kolla(await page.evaluate(() => document.activeElement && document.activeElement.hasAttribute('data-dfor')), bredd + ': Därför: fokus kvar på fällknappen');
    kolla(await page.$eval('#metoddetalj [data-dfor]', (b) => b.getAttribute('aria-expanded')) === 'true' && /Formeln är Sats 1\.3/.test(await page.innerText('#metoddetalj .dfor')) && await page.$('#metoddetalj .dfor button.kalla[data-sida]') !== null, bredd + ': Därför fälls ut med text och källknapp');
    kolla(await page.$eval('#metoddetalj [data-dfor]', (b) => { const id = b.getAttribute('aria-controls'), m = id && document.getElementById(id); return !!m && m.closest('.dfor') !== null; }), bredd + ': Därför: aria-controls pekar på den utfällda texten');
    await page.click('#metoddetalj .dfor button.kalla'); await page.waitForTimeout(300);
    kolla(await page.evaluate(() => !document.getElementById('visare').hidden), bredd + ': källknappen öppnar boksidan');
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    kolla(await page.$('#metoddetalj section.kort.ex .sh h2') !== null && await page.$('#metoddetalj .ex .lagen [aria-pressed="true"]') !== null && await page.$('#metoddetalj .ex .uppg') !== null, bredd + ': exemplet i eget kort med lägen och uppgift');
    // Börja om i läget Steg för steg
    await page.click('[data-exalla="M1"]'); await page.waitForTimeout(80); await glidKlar();
    kolla(await page.$('#metoddetalj .ex .svar') !== null && await page.$('[data-exom="M1"]') !== null && !(await page.$('[data-exsteg="M1"]')), bredd + ': alla steg visade: svar och ↺ Börja om');
    kolla(await page.$('#metoddetalj .ex .svar .katex') !== null, bredd + ': svaret i exemplet ritas (KaTeX)');
    await page.click('[data-exom="M1"]'); await page.waitForTimeout(80);
    kolla(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-exsteg') === 'M1'), bredd + ': Börja om: fokus på Nästa steg');
    kolla((await page.$$('#metoddetalj .exsteg:not(.dolt)')).length === 1 && await page.$('[data-exsteg="M1"]') !== null && await page.$('[data-exlage="M1|visa"][aria-pressed="true"]') !== null, bredd + ': Börja om i Steg för steg: första steget igen, samma läge');
    // Börja om i läget Öva två sista
    await page.click('[data-exlage="M1|2"]'); await page.waitForTimeout(60);
    kolla(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-exlage') === 'M1|2'), bredd + ': byte av läge: fokus på det valda läget');
    await page.click('[data-exsteg="M1"]'); await page.waitForTimeout(60); await page.click('[data-exsteg="M1"]'); await page.waitForTimeout(60);
    kolla(await page.$('[data-exom="M1"]') !== null, bredd + ': öva två sista: Börja om när allt visas');
    await page.click('[data-exom="M1"]'); await page.waitForTimeout(80);
    kolla((await page.$$('#metoddetalj .exsteg:not(.dolt)')).length === 1 && await page.$('#metoddetalj .exsteg.dolt') !== null && await page.$('[data-exlage="M1|2"][aria-pressed="true"]') !== null && !(await page.$('#metoddetalj .ex .svar')), bredd + ': Börja om i Öva två sista: två steg dolda igen, samma läge');
    await page.click('[data-exalla="M1"]'); await page.waitForTimeout(80); await glidKlar();
    const rull = await page.evaluate(() => {
      const r = [...document.querySelectorAll('#metoddetalj .pvpanel *')].filter((e) => { const c = getComputedStyle(e); return /auto|scroll/.test(c.overflowX) || /auto|scroll/.test(c.overflowY); });
      return { lodrat: r.filter((e) => e.scrollHeight - e.clientHeight > 1 && getComputedStyle(e).overflowY !== 'hidden').map((e) => e.className), sidled: r.filter((e) => e.scrollWidth - e.clientWidth > 1).length };
    });
    kolla(rull.lodrat.length === 0, bredd + ': ingen lodrät list i Steg (' + rull.lodrat.join(' ') + ')');
    if (bredd === '390') kolla(rull.sidled >= 1, '390: den breda formeln rullar i sidled i sin ruta');
    const br = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    kolla(br <= 1, bredd + ': Steg inte bredare än skärmen (' + br + ' px)');
    await page.click('[data-exlage="M1|visa"]'); await page.waitForTimeout(60);
  };
  await stegKoll('dator');
  await page.setViewportSize({ width: 390, height: 844 }); await stegKoll('390'); await page.setViewportSize({ width: 1280, height: 860 });
  // Därför fälls ihop vid byte av metod: fäll ut, byt metod och tillbaka, kontrollera hopfällt
  await gaTill('#k-M1');
  if (await page.$eval('#metoddetalj [data-dfor]', (b) => b.getAttribute('aria-expanded')) === 'false') { await page.click('#metoddetalj [data-dfor]'); await page.waitForTimeout(80); }
  kolla(await page.$eval('#metoddetalj [data-dfor]', (b) => b.getAttribute('aria-expanded')) === 'true', 'Därför utfällt före metodbytet');
  await gaTill('#k-M2'); await gaTill('#k-M1');
  kolla(await page.$eval('#metoddetalj [data-dfor]', (b) => b.getAttribute('aria-expanded')) === 'false' && !/Formeln är Sats 1\.3/.test(await page.innerText('#metoddetalj')), 'ny metod: Därför fungerar det hopfällt igen');

  // Gamla tentor och tentauppgift
  await gaTill('#tentor');
  kolla(/Uppgift 1/.test(await text()), 'tentalistan');
  await gaTill('#t-26-01-15-2');
  t = await text();
  kolla(/Tenta 26-01-15/.test(t) && await page.$('.uhuvud [data-tur="klar"]') !== null, 'tentauppgiftsvyn: Klar? i rubrikraden');
  await page.click('[data-lost="sjalv"]'); await page.waitForTimeout(120);
  kolla(await page.$('[data-lost="sjalv"][aria-pressed="true"]'), 'markera löst själv');
  // Kvittensen (designidé 1, BESLUT 2026-12-10): saklig rad under rubrikraden, bock, linje som fylls, role=status.
  const kvitt = () => page.evaluate(() => { const k = document.querySelector('.uhuvud + .kvittens'), i = k && k.querySelector('i'); return k && { text: k.textContent.replace(/\s+/g, ' ').trim(), roll: k.getAttribute('role'), hj: k.classList.contains('hj'), bock: (k.querySelector('.bock') || {}).textContent, linje: i ? i.getBoundingClientRect().width / k.getBoundingClientRect().width : -1, h: i ? i.getBoundingClientRect().height : 0 }; });
  let kv = await kvitt();
  kolla(kv && kv.text === '✓Sparad som löst själv. 1 löst idag, 1 själv.' && kv.roll === 'status' && !kv.hj && kv.bock === '✓', 'kvittens efter Löst själv: "Sparad som löst själv. 1 löst idag, 1 själv.", role=status (' + JSON.stringify(kv) + ')');
  kolla(kv && kv.linje > 0.02 && kv.linje < 0.98 && kv.h === 3, 'kvittensens linje (3 px) fylls med en övergång, inte direkt (andel ' + (kv && kv.linje) + ')');
  await page.waitForTimeout(800);
  kolla(((await kvitt()) || {}).linje > 0.99, 'kvittensens linje fylld efter 700 ms');
  await page.click('.uhuvud [data-stj]'); await page.waitForTimeout(80);
  kolla(/Sparad som löst själv/.test(((await kvitt()) || {}).text), 'kvittensen står kvar när stjärnan trycks');
  await page.click('[data-lost="hjalp"]'); await page.waitForTimeout(120);
  kv = await kvitt();
  kolla(kv && kv.text === '◐Sparad som löst med hjälp. 1 löst idag.' && kv.hj, 'omarkering till Löst med hjälp: orange kvittens (' + JSON.stringify(kv) + ')');
  kolla(await page.$$eval('.kvittens', (x) => x.length) === 1, 'bara en kvittensrad');
  kolla(await page.$eval('.kvittens.hj', (k) => getComputedStyle(k).color) === 'rgb(122, 58, 6)', 'kvittensen vid Löst med hjälp har hjälpfärgen');
  await page.click('[data-lost="ej"]'); await page.waitForTimeout(80);
  kolla(await page.$('.kvittens') === null, 'Ångra tar bort kvittensen');
  await page.click('[data-lost="sjalv"]'); await page.waitForTimeout(80);
  await page.click('.uhuvud [data-stj]'); await page.waitForTimeout(60);
  await gaTill('#t-26-01-15-1'); await gaTill('#t-26-01-15-2');
  kolla(await page.$('.kvittens') === null && await page.$('[data-lost="sjalv"][aria-pressed="true"]'), 'kvittensen står inte kvar när vyn byts');
  kolla(await page.evaluate(() => { const a = document.querySelector('nav .tillkurser'), m = document.querySelector('nav .marke'); return !!a && !!m && a.getAttribute('href') === 'https://claude.ai/artifact/MinaKurserTest1' && a.target === '_top' && /Mina kurser/.test(a.textContent) && a.getBoundingClientRect().bottom <= m.getBoundingClientRect().top + 1; }), 'raden Mina kurser står ovanför kursnamnet och leder till Mina kurser');
  kolla(await page.evaluate(() => { const m = document.querySelector('nav a.marke'); return !!m && m.getAttribute('href') === '#start'; }), 'kursnamnet leder till Start');

  // Kapitel med kartan som en rad per avsnitt (B1x)
  await gaTill('#kap-1');
  t = await text();
  kolla(/^Avsnitt/m.test(t) && /Knyter ihop tidigare avsnitt/.test(t) && /Skalärprodukten och vinklar\./.test(t) && !/på en bild|Begrepp/.test(t), 'kapitlet: rubriken Avsnitt, teckenförklaring och meningar, inga begrepp');
  kolla(await page.$$eval('.kartlista .avsrad .typprick', (x) => x.length) === 2, 'en typprick per avsnitt');
  await gaTill('#kap-2');
  t = await text();
  kolla(/knyter ihop 1\.1 \+ 2\.1/.test(t), 'knyt-raden namnger avsnitten');
  await page.click('.knytord a[href="#a-1.1"]'); await page.waitForTimeout(120);
  kolla((await page.evaluate(() => location.hash)) === '#a-1.1', 'länken i knyt-raden går till avsnittet, inte till raden');
  await gaTill('#kap-1/b-skalar');
  kolla(/Kapitel 1 · /.test(await text()), 'gammal begreppslänk öppnar kapitlet');

  // Extra-avsnitt: rutan ger skälet (kursplanen), inte tentorna
  await gaTill('#a-2.3');
  t = await text();
  kolla(/tas inte upp i kursplanen eller läsanvisningen/.test(t) && !/förekommer på tentorna/.test(t), 'extra-avsnittets ruta säger varför');

  // Avsnitt: status, sidvisare, chatt
  await gaTill('#a-1.2');
  t = await text();
  kolla(/Skalärprodukt/.test(t) && /Läs/.test(t) && /Titta/.test(t) && /Räkna/.test(t), 'avsnittet');
  // Flikarna (BESLUT 2026-12-22, variant A): samma mönster som Pluggvyn, Läs öppen först
  const aflik = async (f) => { await page.click('[data-aflik="' + f + '"]'); await page.waitForTimeout(80); return page.innerText('#avspanel'); };
  kolla(await page.innerText('.avsom') === 'Skalärprodukten och vinklar.' && JSON.stringify(await page.$$eval('.vagruta', (v) => v.map((x) => x.querySelector('.vagnamn').textContent + ':' + [...x.querySelectorAll('a')].map((l) => l.getAttribute('href')).join()))) === '["Bygger på:#a-1.1","Används i:#a-2.1"]', 'huvudkortet: mening, bygger på, används i');
  kolla(await page.$$eval('.avsnittvy [role="tab"]', (l) => l.map((x) => x.getAttribute('data-aflik') + (x.getAttribute('aria-selected') === 'true' ? '*' : '')).join()) === 'las*,titta,rakna,tenta,fraga', 'fem flikar, Läs vald');
  kolla(await page.$('.pvhuvud a[href="#kap-1"]') !== null, 'huvudkortet leder till kapitlet');
  t = await aflik('titta');
  kolla(/1:30 Formeln/.test(t) && !/Overifierad/.test(t), 'bara verifierade videotider');
  t = await aflik('tenta');
  kolla(/Så prövas avsnitt 1\.2 på tentan/.test(t) && /Metoder att kunna/.test(t) && await page.$('#avspanel .metk a[href="#k-M1"]') !== null, 'Tenta säger vad den visar och leder till metoden');
  kolla(await page.$$eval('#avspanel .rutnat.tentor a.ruta', (l) => l.length > 0 && l.every((x) => /^#t-/.test(x.getAttribute('href')) && /uppgift \d/.test(x.textContent))), 'Tenta: tentauppgifterna där avsnittet behövs');
  await page.focus('[data-aflik="tenta"]'); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(60);
  kolla(await page.evaluate(() => document.activeElement.getAttribute('data-aflik')) === 'fraga' && await page.$('#chattfalt') !== null, 'pil höger går till nästa flik med fokus');
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(60);
  kolla(await page.getAttribute('[data-aflik="las"]', 'aria-selected') === 'true', 'från sista fliken till den första');
  await aflik('fraga'); await page.fill('#chattfalt', 'Halvskriven'); await aflik('las'); await aflik('fraga');
  kolla(await page.inputValue('#chattfalt') === 'Halvskriven', 'en påbörjad fråga ligger kvar när fliken byts');
  await page.fill('#chattfalt', ''); await aflik('rakna');
  await page.click('#avspanel a.ruta'); await page.waitForTimeout(150); await page.click('#bakpil'); await page.waitForTimeout(200);
  kolla(await page.getAttribute('[data-aflik="rakna"]', 'aria-selected') === 'true', 'tillbaka från uppgiften: Räkna är kvar');
  await aflik('las');
  await page.click('[data-status="osaker"]'); await page.waitForTimeout(80);
  kolla(await page.$('nav .prick.osaker'), 'status syns i menyn');
  await page.click('[data-sida="4"]'); await page.waitForTimeout(150);
  kolla(await page.isVisible('#visare img'), 'sidvisaren öppnas');
  const bildOk = await page.evaluate(() => { const i = document.querySelector('#visare img'); return i.complete && i.naturalWidth > 0; });
  kolla(bildOk, 'sidbilden laddas');
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(80);
  kolla(/s\. 5/.test(await page.innerText('#visare .vhuv')), 'pil höger går till nästa sida');
  await page.keyboard.press('Escape'); await page.waitForTimeout(80);
  kolla(await page.isHidden('#visare'), 'Esc stänger sidvisaren');
  await aflik('fraga');
  kolla(/skrivs av AI.*kursboken/.test(await page.innerText('#chatt .ainot')), 'chatten är märkt som AI (avsnitt)');
  await page.click('[data-chattfraga]'); await page.waitForTimeout(700);
  t = await page.innerText('#chatt');
  kolla(/Börja med/.test(t), 'frågerutan svarar');
  kolla(await page.$('#chatt .katex') !== null, 'svaret ritar matte');
  const fraga = await page.evaluate(() => JSON.stringify(window.__fragor[window.__fragor.length - 1]));
  kolla(/Definition 1.2/.test(fraga), 'frågan har avsnittets rutor');

  // Uppgiftsvy med ledtråd
  await gaTill('#u-1.4');
  t = await text();
  kolla(/Uppgift 1.4/.test(t) && /Facit, s\. 13/.test(t) && await page.$('.uhuvud [data-tur="klar"]') !== null, 'uppgiftsvyn: växel till facit och Klar? i rubrikraden');
  kolla(await page.$('#uppgtext') === null, 'uppgiftens text visas inte när boksidan finns (DESIGN.md 1)');
  kolla(/skrivs av AI.*facit/.test(await page.innerText('#chatt .ainot')), 'chatten är märkt som AI (uppgift)');
  await page.click('[data-chattsnabb="ledtrad"]'); await page.waitForTimeout(700);
  kolla(/ledtråd/i.test(await page.innerText('#chatt')), 'ledtrådsknappen skickar en fråga');
  const sparat = await page.evaluate(() => window.__lager['samtal/u-1.4']);
  kolla(sparat && sparat.meddelanden.length === 2, 'samtalet sparas');
  kolla(await page.$('#chatt .kallrad [data-sida="5"]') !== null, 'raden I svaret har sidan');
  kolla(/Skalärprodukt och vinklar · 1:30/.test(await page.innerText('#chatt .kallrad')), 'raden I svaret har videon med tid');
  kolla(await page.$('.hjalpnot') !== null && await page.$('.klar .hj.foreslagen') !== null, 'chatten räknas som hjälp och Klar? påminner');
  await page.click('[data-chattrensa]'); await page.waitForTimeout(100);
  kolla((await page.$$('#chatt .bubbla')).length === 0, 'Börja om tömmer chatten');
  kolla((await page.evaluate(() => window.__lager['samtal/u-1.4'].meddelanden.length)) === 0, 'Börja om tömmer det sparade samtalet');
  await page.click('#chattvaxla'); await page.waitForTimeout(80);
  kolla(await page.$('#chatt') === null && await page.$('.delad.utanchatt') !== null, 'Dölj chatten');
  await page.reload(); await page.waitForTimeout(400);
  kolla(await page.$('#chatt') === null, 'chatten förblir dold efter omladdning');
  kolla(await page.evaluate(() => { const f = document.querySelector('#chattvaxla'), r = document.querySelector('.uhuvud'), k = document.querySelector('.klar .knapp'); if (!f || !r || !k || !r.contains(f)) return false; const a = getComputedStyle(f), b = getComputedStyle(k); return /Visa chatten/.test(f.textContent) && f.getAttribute('aria-expanded') === 'false' && f.querySelector('svg') && a.height === b.height && a.borderRadius === b.borderRadius && a.writingMode === 'horizontal-tb'; }), 'Visa chatten står i rubrikraden, i samma stil som Klar?, med ikon för panelen');
  await page.click('#chattvaxla'); await page.waitForTimeout(80);
  kolla(await page.$('#chatt') !== null, 'Visa chatten');
  kolla(await page.evaluate(() => { const f = document.querySelector('#chattvaxla'), r = document.querySelector('.chattkort .chatthuvud'), k = document.querySelector('.klar .knapp'); if (!f || !r || !k || !r.contains(f)) return false; const a = getComputedStyle(f), b = getComputedStyle(k); return /Dölj chatten/.test(f.textContent) && f.getAttribute('aria-expanded') === 'true' && f.querySelector('svg') && a.height === b.height && a.borderRadius === b.borderRadius; }), 'Dölj chatten står i chattens rubrikrad, i samma stil som Visa chatten');
  await page.click('[data-lost="hjalp"]'); await page.waitForTimeout(80);
  await gaTill('#start');
  kolla(/Fortsätt där du var/.test(await text()), 'fortsätt där du var efter besök');
  kolla(await page.$('.nedrakning') === null, 'ingen nedräkning när reglaget är av (testkursen)');
  kolla(await page.$('.ruta.hjalp'), 'uppgift löst med hjälp syns på Start');

  // Sök
  await page.keyboard.press('/'); await page.waitForTimeout(150);
  await page.fill('#sokfalt', 'skalär'); await page.waitForTimeout(100);
  t = await text();
  kolla(/Tentakärnan/.test(t) && /^Avsnitt$/m.test(t) && !/Begrepp|begrepp/.test(t), 'sök hittar i flera grupper, utan begrepp');

  // Funktioner från 1MA350 (docs/FUNKTIONER.md)
  await page.keyboard.press('Escape');
  await gaTill('#start');
  await page.keyboard.press('Control+k'); await page.waitForTimeout(150);
  kolla(await page.evaluate(() => location.hash) === '#sok', 'Cmd/Ctrl+K öppnar sök');
  await page.fill('#sokfalt', 'koordinatvis'); await page.waitForTimeout(100);
  kolla(/Kursbokens text/.test(await text()) && await page.$('.sokbok .utdrag'), 'sök i kursbokens text med utdrag');
  await gaTill('#start');
  t = await text();
  kolla(/Att repetera/.test(t) && /1\.2 Skalärprodukt/.test(t), 'Att repetera visar osäkra avsnitt');
  await page.click('[data-filter="stjarna"]'); await page.waitForTimeout(80);
  kolla(await page.$('.stjgrupp a[href="#k-M3"]') !== null, 'stjärnmärkta metoder på Start');
  await page.click('[data-filter="alla"]'); await page.waitForTimeout(60);
  kolla(/0\/2/.test(await page.innerText('nav')), 'menyn visar avsnitt du kan per kapitel');
  kolla((await page.$$('nav .navs')).length === 0, 'inga kapitel utfällda på Start');
  await page.click('[data-kapvaxla="1"]'); await page.waitForTimeout(60);
  kolla((await page.$$('nav .navs')).length === 1 && /1\.1/.test(await page.innerText('nav .navs')), 'pilen fäller ut kapitel 1');
  await page.click('[data-kapvaxla="2"]'); await page.waitForTimeout(60);
  kolla((await page.$$('nav .navs')).length === 1 && /2\.1/.test(await page.innerText('nav .navs')), 'ett kapitel i taget');
  await page.click('[data-kapvaxla="2"]'); await page.waitForTimeout(60);
  kolla((await page.$$('nav .navs')).length === 0, 'pilen fäller ihop');
  await page.click('#menyknapp'); await page.waitForTimeout(260);
  kolla(await page.$('.app.menyinfalld') !== null && (await page.evaluate(() => document.getElementById('meny').getBoundingClientRect().width)) < 80, 'menyn fälls in');
  kolla(await page.$('nav .kapnr a[href="#kap-2"]') !== null, 'infälld meny har kapitlen');
  await page.reload(); await page.waitForTimeout(400);
  kolla(await page.$('.app.menyinfalld') !== null, 'menyn förblir infälld efter omladdning');
  await page.click('#menyknapp'); await page.waitForTimeout(260);
  kolla(await page.$('.app.menyinfalld') === null && /Kursen/i.test(await page.innerText('nav')), 'menyn fälls ut');
  // övningslägen
  await gaTill('#k-M2');
  await page.click('[data-exlage="M2|1"]'); await page.waitForTimeout(60);
  kolla(await page.$('#metoddetalj .exsteg.dolt') !== null && !/Svar:/.test(await page.innerText('#metoddetalj')), 'Öva sista steget döljer steget och svaret');
  await page.click('[data-exsteg="M2"]'); await page.waitForTimeout(60);
  kolla(/Svar:/.test(await page.innerText('#metoddetalj')), 'Visa steget visar svaret');
  await page.click('[data-exlage="M2|3"]'); await page.waitForTimeout(60);
  kolla((await page.$$('#metoddetalj .exsteg:not(.dolt)')).length === 0, 'Öva hela döljer alla steg');
  // uppgiftsvy med bokens sida, facit, grannar
  await gaTill('#u-1.3');
  kolla(await page.evaluate(() => { const i = document.querySelector('.bokbild img'); return !!i && i.complete && i.naturalWidth > 0; }), 'bokens sida syns i uppgiftsvyn');
  kolla(await page.$('.grannar a[href="#u-1.4"]') !== null, 'nästa uppgift i avsnittet');
  await page.waitForTimeout(500);
  kolla(await page.$('.bokbild.still') === null, 'uppgiften öppnas: bilden rullar och markeringen animeras en gång, inte två');
  await page.click('[data-uvy="facit"]'); await page.waitForTimeout(80);
  kolla(/sida-013/.test(await page.getAttribute('.bokbild img', 'src')), 'Facit visar facitsidan');
  await page.click('[data-uvy="uppgift"]'); await page.waitForTimeout(80);
  kolla(await page.$('.bokbild.still') !== null, 'tillbaka till uppgiften: står redan rätt, ingen ny animation');
  await page.click('[data-uvy="facit"]'); await page.waitForTimeout(80);
  kolla(await page.$('.bokbild.still') !== null, 'facit igen: ingen ny animation');
  kolla(await page.$('.hjalpnot') !== null, 'facitsidan räknas som hjälp');
  await gaTill('#u-L1.1');
  await page.click('details[data-hjalp] summary'); await page.waitForTimeout(80);
  kolla(await page.$('.hjalpnot') !== null && await page.$('details[data-hjalp][open]') !== null, 'Visa facit (uppgift utan facitsida) räknas som hjälp och förblir öppet');
  // tentabilder
  await gaTill('#t-26-01-15-1');
  kolla(await page.$('.grannar a[href="#t-26-01-15-2"]') !== null, 'nästa tentauppgift');
  kolla(await page.evaluate(() => { const i = document.querySelector('.bildruta img'); return !!i && i.complete && i.naturalWidth > 0; }), 'tentauppgiften i originalet');
  await page.click('[data-uvy="facit"]'); await page.waitForTimeout(80);
  kolla(/-l\.png/.test(await page.getAttribute('.bildruta img', 'src')), 'växeln visar lösningen i originalet');
  await page.click('.bildruta .bokbild'); await page.waitForTimeout(100);
  kolla(/Originalet/.test(await page.innerText('#visare')), 'originalet öppnas stort');
  await page.keyboard.press('Escape'); await page.waitForTimeout(60);

  // Läs först och tomma flikar (pluggvy 09)
  await gaTill('#k-M1'); await page.click('[data-flik="las"]'); await page.waitForTimeout(80);
  kolla(/Läs först/i.test(await page.innerText('#metoddetalj .pvpanel')) && JSON.stringify(await page.$$eval('#metoddetalj .lasf .lask b', (b) => b.map((x) => x.textContent))) === '["Sats 1.3"]', 'Läs först: varför-källan Sats 1.3');
  kolla(await page.$eval('[data-lasalla]', (b) => b.getAttribute('aria-expanded')) === 'false' && /Resten av avsnitt 1\.2 \(1 ruta\)/.test(await page.innerText('[data-lasalla]')) && await page.$('#metoddetalj .pvpanel a[href="#a-1.2"]') !== null && await page.$('#lasrest-M1') === null && !/Definition 1\.2/.test(await page.innerText('#metoddetalj .pvpanel')), 'resten hopfällt med antal; avsnittslänken med sidor syns ändå');
  kolla(await page.$eval('[data-lasalla]', (b) => b.getAttribute('aria-controls')) === 'lasrest-M1', 'Läs: fällknappen styr resten (aria-controls)');
  await page.click('[data-lasalla]'); await page.waitForTimeout(80);
  kolla(await page.$eval('[data-lasalla]', (b) => b.getAttribute('aria-expanded')) === 'true' && await page.$('#metoddetalj .pvpanel a[href="#a-1.2"]') !== null &&
    JSON.stringify(await page.$$eval('#lasrest-M1 .chip', (c) => c.map((x) => x.textContent))) === '["Definition 1.2 · Skalärprodukt"]' && await page.$('#lasrest-M1 a') === null, 'utfällt: resten som chips, utan dubbletter och utan textlänkar');
  await page.click('#lasrest-M1 .chip[data-sida="4"]'); await page.waitForTimeout(150);
  kolla(!(await page.$eval('#visare', (v) => v.hidden)) && /4/.test(await page.innerText('#visare')), 'chipet öppnar boksidan');
  await page.keyboard.press('Escape'); await page.waitForTimeout(60);
  await page.click('#metoddetalj .lasf .lask'); await page.waitForTimeout(150);
  kolla(!(await page.$eval('#visare', (v) => v.hidden)) && /5/.test(await page.innerText('#visare')), 'Läs först öppnar boksidan');
  await page.keyboard.press('Escape'); await page.waitForTimeout(60);
  kolla(/^1$/.test((await page.innerText('#metoddetalj .seg [data-flik="las"] .n')).trim()), 'Läs-fliken räknar Läs först');
  await gaTill('#k-M2'); await gaTill('#k-M1'); await page.click('[data-flik="las"]'); await page.waitForTimeout(80);
  kolla(await page.$eval('[data-lasalla]', (b) => b.getAttribute('aria-expanded')) === 'false', 'Läs fälls ihop igen vid byte av metod');
  await gaTill('#k-M3'); await page.click('[data-flik="titta"]'); await page.waitForTimeout(60);
  kolla(/Inga videor kopplade\./.test(await page.innerText('#metoddetalj .pvpanel .pvtom')) && !(await page.$('#metoddetalj .pvpanel [data-bygg]')), 'Titta verkligen tom: kort text utan knapp');

  // Adams val 2026-11-02: tillbaka, lektionsuppgifter, direkt till satsen, 3D
  await gaTill('#k-M1');
  await page.click('[data-flik="ova"]'); await page.waitForTimeout(60);
  await page.click('#metoddetalj a.ruta[href="#u-1.4"]'); await page.waitForTimeout(200);
  kolla(/Tillbaka till M1/.test(await page.getAttribute('#bakpil', 'title') || ''), 'tillbaka-pilen visar vart den leder');
  await page.click('#bakpil'); await page.waitForTimeout(200);
  kolla(await page.evaluate(() => location.hash) === '#k-M1', 'tillbaka-pilen går till förra vyn');
  kolla(await page.$('#metoddetalj canvas.figur3d') !== null, '3D-figuren ritas när metoden bara har en 3D-figur');
  const pix = () => page.evaluate(() => document.querySelector('canvas.figur3d').toDataURL().length);
  const fore = await pix(); const cb = await (await page.$('canvas.figur3d')).boundingBox();
  await page.mouse.move(cb.x + 80, cb.y + 80); await page.mouse.down(); await page.mouse.move(cb.x + 200, cb.y + 120, { steps: 4 }); await page.mouse.up();
  kolla(await pix() !== fore, '3D-figuren går att vrida');
  // Statusen sparas strax efter att en vy öppnats, och då ritas den om: vridningen ligger kvar och ett drag avbryts inte.
  const figbild = () => page.evaluate(() => document.querySelector('canvas.figur3d').toDataURL());
  const spara = async () => { await page.evaluate(() => window.__skriv('portal/status', JSON.parse(JSON.stringify(window.__lager['portal/status'] || {})))); await page.waitForTimeout(120); };
  const vriden = await figbild(); await spara();
  kolla(await figbild() === vriden, '3D-figurens vridning ligger kvar när vyn ritas om');
  const cb2 = await (await page.$('canvas.figur3d')).boundingBox();
  await page.mouse.move(cb2.x + 80, cb2.y + 80); await page.mouse.down(); await page.mouse.move(cb2.x + 100, cb2.y + 80, { steps: 2 }); await spara();
  const mitti = await figbild(); await page.mouse.move(cb2.x + 160, cb2.y + 80, { steps: 3 });
  kolla(await figbild() !== mitti, 'ett pågående drag i 3D-figuren fortsätter när vyn ritas om');
  await page.mouse.move(cb2.x + 160, cb2.y - 200); await page.mouse.up(); const slappt = await figbild();
  await page.mouse.move(cb2.x + 60, cb2.y + 60, { steps: 3 });
  kolla(await figbild() === slappt, '3D-figuren släpps även när musen släpps utanför den efter en omritning');
  await gaTill('#a-1.2');
  t = await aflik('rakna');
  kolla(/Börja med de här/.test(t) && /Lektion 1/.test(t) && await page.$('a.ruta[href="#u-L1.1"]') !== null, 'lektionsuppgifterna som egen grupp under Räkna');
  await gaTill('#u-L1.1');
  kolla(/Lektion 1/i.test(await text()) && await page.$('.grannar a[href="#u-L1.2"]') !== null, 'lektionsuppgiften med grannar inom lektionen');
  kolla(await page.evaluate(() => { const i = document.querySelector('.bokbild img'); return !!i && i.complete && i.naturalWidth > 0; }), 'lektionsuppgiften som bild');
  await gaTill('#u-1.4'); await page.waitForTimeout(300);
  kolla(await page.evaluate(() => /translateY\(-\d/.test(document.querySelector('.bbinre').style.transform)), 'bokens sida flyttas så att uppgiften syns');
  kolla(await page.$('.bokbild .markering') !== null, 'uppgiften markeras på sidan');
  await gaTill('#a-2.2');
  await page.click('button.lask[data-sida="10"]'); await page.waitForTimeout(800);
  kolla(await page.$('#visare .markering') !== null && (await page.evaluate(() => document.querySelector('#visare .vbild').scrollTop)) > 100, 'sidvisaren går direkt till satsen');
  // Markeringen täcker inte texten (BESLUT 2026-12-22): skenet är borta efter svepet, kvar är streck i sidans kanter
  await page.waitForTimeout(1200);
  const mk = await page.evaluate(() => { const m = document.querySelector('#visare .markering'), c = getComputedStyle(m), s = getComputedStyle(m, '::before'), b = m.getBoundingClientRect(); return { bak: c.backgroundColor, skugga: c.boxShadow, topp: c.borderTopWidth, kant: c.borderLeftWidth + ' ' + c.borderRightWidth, sken: new DOMMatrix(s.transform).m41 >= b.width - 8 }; });
  kolla(mk.bak === 'rgba(0, 0, 0, 0)' && mk.skugga === 'none' && mk.topp === '0px' && mk.kant === '3px 3px' && mk.sken, 'markeringen: bara streck i kanterna när skenet svept förbi (' + JSON.stringify(mk) + ')');
  await page.keyboard.press('Escape'); await page.waitForTimeout(60);
  // kort karta-b1x/04: Läs → Kursboken öppnar sidan där avsnittet börjar (pos i struktur.json), markerad
  const vis = () => page.evaluate(() => { const m = document.querySelector('#visare .markering'), v = document.querySelector('#visare .vbild'); return { m: m ? m.style.top : null, top: v ? v.scrollTop : -1, sida: (document.querySelector('#visare b') || {}).textContent }; });
  await page.click('[data-tur="las"] button.knapp[data-sida="10"]'); await page.waitForTimeout(800);
  let vv = await vis();
  kolla(vv.sida === 'Kursboken, s. 10' && vv.m === '42%' && vv.top > 50, 'Kursboken öppnas där avsnittet börjar (' + JSON.stringify(vv) + ')');
  await page.keyboard.press('Escape'); await page.waitForTimeout(60);
  await gaTill('#a-1.2');
  await aflik('las');
  await page.click('[data-tur="las"] button.knapp[data-sida="4"]'); await page.waitForTimeout(800);
  vv = await vis();
  kolla(vv.sida === 'Kursboken, s. 4' && vv.m === null && vv.top === 0, 'avsnitt utan startposition: sidans överkant, som förut (' + JSON.stringify(vv) + ')');
  await page.keyboard.press('Escape'); await page.waitForTimeout(60);

  // Status sparas i db
  await page.waitForTimeout(1700);
  const st = await page.evaluate(() => window.__lager['portal/status']);
  kolla(st && st.avsnitt && st.avsnitt['1.2'] && st.avsnitt['1.2'].s === 'osaker', 'status sparad');
  kolla(st && st.losta && st.losta['t-26-01-15-2'] && st.losta['1.4'] && st.losta['1.4'].hjalp, 'lösta sparade');
  kolla(st && st.logg && st.logg.length >= 5, 'användningsloggen sparas');
  kolla(st && st.stjarnor && st.stjarnor['op:M3'], 'stjärnan sparad');
  kolla(st && st.hjalp && st.hjalp['1.4'] && st.hjalp['1.3'] && st.hjalp['L1.1'], 'hjälpen sparad');

  // Rundtur
  await gaTill('#u-1.3');
  await page.click('#hjalp'); await page.waitForTimeout(400);
  kolla(await page.isVisible('.turkort') && /av/.test(await page.innerText('.turkort .steg')), 'rundturen öppnas med steg');
  const forstaSteg = await page.innerText('#turrubrik');
  await page.click('[data-turknapp="fram"]'); await page.waitForTimeout(400);
  kolla((await page.innerText('#turrubrik')) !== forstaSteg, 'Nästa går till nästa del');
  kolla(await page.evaluate(() => { const r = document.querySelector('.turram').getBoundingClientRect(); return r.width > 20 && r.height > 20; }), 'ramen pekar på en del av sidan');
  await page.keyboard.press('Escape'); await page.waitForTimeout(60);
  kolla(!(await page.$('.turkort')), 'Escape avslutar rundturen');
  // Avsnittets rundtur öppnar fliken den berättar om, och förklarar Tenta (Adam 2026-12-22)
  await gaTill('#a-1.2'); await page.click('[data-aflik="las"]'); await page.click('#hjalp'); await page.waitForTimeout(200);
  const tursteg = [];
  while (await page.$('.turkort') && tursteg.length < 9) {
    tursteg.push(await page.innerText('#turrubrik') + ':' + await page.$eval('#avspanel', (e) => e.getAttribute('data-tur')));
    if (/^Tenta:/.test(tursteg[tursteg.length - 1])) kolla(/Så prövas just det här avsnittet på tentan/.test(await page.innerText('.turkort')), 'rundturen förklarar Tenta');
    await page.click('[data-turknapp="fram"]'); await page.waitForTimeout(120);
  }
  kolla(tursteg.join() === 'Hur det går:las,Läs:las,Titta:titta,Räkna:rakna,Tenta:tenta,Fråga:fraga', 'avsnittets rundtur öppnar flikarna i tur och ordning (' + tursteg.join() + ')');
  // handtaget följer menykanten under hela animationen, åt båda hållen (Adam 2026-11-06)
  const mat = () => page.evaluate(() => new Promise((klar) => {
    let max = 0; const t0 = performance.now();
    document.getElementById('menyknapp').click();
    (function m() {
      const b = document.getElementById('menyknapp').getBoundingClientRect(), k = document.getElementById('meny').getBoundingClientRect();
      max = Math.max(max, Math.abs(b.left - (k.right - 1)));
      if (performance.now() - t0 < 500) requestAnimationFrame(m); else klar(max);
    })();
  }));
  const in_ = await mat(), ut = await mat();
  // menyn ändrar bredd mjukt åt båda hållen, inte bara vid utfällning (Adam 2026-11-28)
  const bredder = () => page.evaluate(() => new Promise((klar) => {
    const m = document.getElementById('meny'), fore = m.getBoundingClientRect().width, set = new Set(); const t0 = performance.now();
    document.getElementById('menyknapp').click();
    (function f() { set.add(Math.round(m.getBoundingClientRect().width)); if (performance.now() - t0 < 400) requestAnimationFrame(f); else klar({ fore, efter: m.getBoundingClientRect().width, mellan: [...set].filter((b) => b > Math.min(fore, m.getBoundingClientRect().width) + 4 && b < Math.max(fore, m.getBoundingClientRect().width) - 4).length }); })();
  }));
  const bIn = await bredder(), bUt = await bredder();
  kolla(bIn.efter < bIn.fore && bIn.mellan >= 3 && bUt.efter > bUt.fore && bUt.mellan >= 3, 'menyn animeras vid infällning och utfällning (mellanlägen ' + bIn.mellan + ' och ' + bUt.mellan + ')');
  kolla(in_ < 4 && ut < 4, 'handtaget följer menykanten under animationen (avvek ' + Math.round(in_) + ' och ' + Math.round(ut) + ' px)');
  // menyknappen mitt på menyns kant (DESIGN.md 7)
  kolla(await page.evaluate(() => { const b = document.getElementById('menyknapp').getBoundingClientRect(), m = document.getElementById('meny').getBoundingClientRect(); return Math.abs(b.left - m.right) < 3 && b.height > 2 * b.width && Math.abs(b.top + b.height / 2 - innerHeight / 2) < 3; }), 'menyknappen är ett lodrätt handtag mitt på menyns kant');
  await page.evaluate(() => window.scrollTo(0, 400)); await page.waitForTimeout(60);
  kolla(await page.evaluate(() => { const b = document.getElementById('menyknapp').getBoundingClientRect(); return Math.abs(b.top + b.height / 2 - innerHeight / 2) < 3; }), 'menyknappen följer med när man rullar');

  // Flytande meny (BESLUT 2026-12-25): så hög som innehållet, centrerad i höjdled, stilla när ett kapitel fälls ut
  {
    const pm = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
    pm.on('pageerror', (e) => sidfel.push('flytande meny: ' + e));
    await pm.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await pm.goto(bas + '#start'); await pm.waitForTimeout(600);
    const m = () => pm.evaluate(() => { const n = document.getElementById('meny'), r = n.getBoundingClientRect(), p = document.querySelector('[data-kapvaxla="1"]'); return { topp: r.top, botten: innerHeight - r.bottom, h: r.height, rullar: n.scrollHeight > n.clientHeight + 1, pil: p && p.getBoundingClientRect().top, sida: document.documentElement.scrollWidth > innerWidth }; });
    const a = await m();
    kolla(Math.abs(a.topp - a.botten) <= 2 && a.topp > 30 && !a.rullar, 'menyn är centrerad och så hög som innehållet (' + JSON.stringify(a) + ')');
    await pm.click('[data-kapvaxla="1"]'); await pm.waitForTimeout(600);
    const b = await m();
    kolla(b.h > a.h && Math.abs(b.pil - a.pil) <= 1, 'kapitelpilen står still när kapitlet fälls ut (' + a.pil + ' och ' + b.pil + ')');
    await pm.click('nav.meny a[href="#karna"]'); await pm.waitForTimeout(600);
    const c = await m();
    kolla(Math.abs(c.topp - c.botten) <= 2, 'nästa sidbyte centrerar menyn igen (' + JSON.stringify(c) + ')');
    await pm.click('#menyknapp'); await pm.waitForTimeout(600);
    const d = await m();
    kolla(Math.abs(d.topp - d.botten) <= 2, 'infälld meny är centrerad (' + JSON.stringify(d) + ')');
    await pm.click('#menyknapp'); await pm.setViewportSize({ width: 760, height: 380 }); await pm.waitForTimeout(600);
    const e = await m();
    kolla(e.topp >= 13 && e.botten >= 13 && e.rullar && !e.sida, 'lågt fönster: menyn ryms och rullar inuti (' + JSON.stringify(e) + ')');
    await pm.setViewportSize({ width: 390, height: 844 }); await pm.waitForTimeout(400);
    kolla(await pm.evaluate(() => { const n = document.getElementById('meny'), r = n.getBoundingClientRect(); return getComputedStyle(n).position === 'static' && r.top + scrollY === 0 && r.width === innerWidth; }), 'mobilbredd: menyn ligger överst som förut');
    const kapSyns = () => pm.evaluate(() => { const l = document.querySelector('[data-kaplista]'); return !!l && l.offsetHeight > 0; });
    const lank = await pm.$$eval('nav.meny .mlankar .nl', (e) => e.map((x) => x.getBoundingClientRect().top));
    kolla(!(await kapSyns()) && new Set(lank).size === 1, 'mobilbredd: kapitlen ligger bakom Kapitel och länkarna på en rad');
    await pm.click('[data-kapvisa]'); kolla(await kapSyns(), 'mobilbredd: Kapitel visar listan');
    await pm.click('nav.meny a[href="#kap-1"]'); await pm.waitForTimeout(200);
    kolla(!(await kapSyns()) && await pm.evaluate(() => location.hash === '#kap-1'), 'mobilbredd: listan stängs när ett kapitel väljs');
    // många kapitel: bara listan rullar, Start och Fel eller förslag? ligger kvar och den aktiva raden syns
    await pm.setViewportSize({ width: 1280, height: 640 }); await pm.goto(bas + '#start'); await pm.waitForTimeout(400);
    const lang = await pm.evaluate(() => {
      const l = document.querySelector('[data-kaplista]'), g = l.firstElementChild; for (let i = 0; i < 20; i++) l.appendChild(g.cloneNode(true));
      const n = document.getElementById('meny'), r = n.getBoundingClientRect(), s = n.querySelector('.mlankar').getBoundingClientRect(), t = n.querySelector('.tyck').getBoundingClientRect();
      return { rullar: l.scrollHeight > l.clientHeight, inne: s.top > r.top && t.bottom <= r.bottom, panel: n.scrollHeight <= n.clientHeight + 1 };
    });
    kolla(lang.rullar && lang.inne && lang.panel, 'många kapitel: bara kapitellistan rullar (' + JSON.stringify(lang) + ')');
    await pm.close();
  }

  // Byte av metod i Pluggvyn: överst och fliken Steg (pluggvy 07); reglaget fäst överst vid rullning
  await page.setViewportSize({ width: 1280, height: 360 });
  await gaTill('#k-M3'); await page.click('[data-exalla="M3"]'); await page.waitForTimeout(80);
  await page.evaluate(() => window.scrollTo(0, document.querySelector('#metoddetalj .seg').getBoundingClientRect().top + scrollY + 120)); await page.waitForTimeout(80);
  kolla(await page.evaluate(() => scrollY > 0 && Math.abs(document.querySelector('#metoddetalj .seg').getBoundingClientRect().top) <= 1), 'reglaget står kvar överst vid rullning');
  await page.$eval('#metoddetalj .pvgrannar a', (a) => a.click()); await page.waitForTimeout(300);
  kolla(await page.evaluate(() => window.scrollY) === 0 && (await page.getAttribute('[data-flik="steg"]', 'aria-selected')) === 'true', 'ny metod: överst och fliken Steg');
  await gaTill('#start'); kolla(await page.evaluate(() => window.scrollY) === 0, 'annan vy: överst');
  await page.setViewportSize({ width: 390, height: 844 });
  await gaTill('#k-M3');
  kolla(await page.evaluate(() => [...document.querySelectorAll('#metoddetalj .seg .n')].every((e) => getComputedStyle(e).display === 'none')), 'telefon: flikarna utan antal');
  for (const fl of ['steg', 'las', 'titta', 'ova', 'tenta']) {
    await page.click('[data-flik="' + fl + '"]'); await page.waitForTimeout(60);
    const bred = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    kolla(bred <= 1, 'telefon: fliken ' + fl + ' inte bredare än skärmen (' + bred + ' px)');
  }
  await page.click('#metoddetalj .tillb'); await page.waitForTimeout(150);
  kolla(await page.$('.metodlista') !== null, 'telefon: ← Alla metoder');
  kolla(await page.evaluate(() => [...document.querySelectorAll('a.metodrad, a.metodrad > *')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth; })), 'telefon: Metodlistans kort och deras delar ryms på skärmen');
  await page.setViewportSize({ width: 1280, height: 860 });

  // Alla vyer på telefonbredd: ingen sidledes scroll
  await page.setViewportSize({ width: 390, height: 844 });
  for (const h of ['#start', '#karna', '#k-M3', '#tentor', '#t-26-01-15-1', '#kap-1', '#a-2.1', '#u-2.2', '#sok']) {
    await gaTill(h);
    const bred = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    kolla(bred <= 1, 'ingen sidledes scroll på telefon i ' + h + ' (' + bred + ' px)');
  }

  // Varningarna på Start (kort 6.7/05): utan koppling, hopfälld rad och reservtext
  await gaTill('#start');
  kolla(await page.$eval('.vradhuv', (b) => b.getAttribute('aria-expanded')) === 'false', 'varningsraden hopfälld från början');
  kolla(/2 saker att kontrollera: tentadatum och tentans upplägg/.test(await page.innerText('.vradhuv')), 'raden säger antal och ämnen');
  kolla(!(await page.isVisible('.vpost')), 'varningarna dolda när raden är hopfälld');
  await page.click('.vradtext'); await page.waitForTimeout(300);
  kolla(await page.$eval('.vradhuv', (b) => b.getAttribute('aria-expanded')) === 'true' && await page.isVisible('.vpost'), 'raden fälls ut vid tryck på texten');
  kolla(/Rättas i Mina kurser → Kursinformation/.test(await page.innerText('.vrad')), 'utan koppling: reservtext för kursinformationen');
  kolla(!/från en annan kurs/.test(await text().then((x) => x.split('Om kursen')[0])), 'upplysning om en tenta visas inte på Start');
  kolla(await page.$eval('.omkursen', (d) => !d.open) && /Testkursen är påhittad/.test(await page.$eval('.omkursen', (d) => d.textContent)), 'Om kursen hopfälld med upplysningen');
  kolla((await page.$$('.varning')).length === 0, 'inga gamla gula rutor på Start');
  await gaTill('#a-1.1'); await gaTill('#start');
  kolla(await page.$eval('.vradhuv', (b) => b.getAttribute('aria-expanded')) === 'false', 'raden hopfälld igen efter att ha lämnat Start');

  // Med koppling: knapp till rätt steg i Mina kurser
  const p3 = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p3.on('pageerror', (e) => sidfel.push('koppling: ' + e));
  await p3.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await p3.addInitScript(() => { if (!sessionStorage.getItem('__lager')) sessionStorage.setItem('__lager', JSON.stringify({ 'installning/bygg': { trigger: 'trig_x', sida: 'https://claude.ai/artifact/MinaKurserTest1', kurs: 'kurs-ab1', motor: 'https://claude.ai/artifact/MotorTest1' } })); });
  await p3.goto(bas + '#start'); await p3.waitForTimeout(500);
  await p3.click('.vradhuv'); await p3.waitForTimeout(300);
  const lank = await p3.$eval('.vpost a.knapp', (a) => [a.getAttribute('href'), a.getAttribute('target'), a.textContent]);
  kolla(lank[0] === 'https://claude.ai/artifact/MinaKurserTest1#k-kurs-ab1/info' && lank[1] === '_top' && /Lägg till kursinformation/.test(lank[2]), 'knappen öppnar Kursinformation i Mina kurser: ' + lank.join(' '));
  kolla(await p3.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'smal skärm: inget skärs av');

  // Tentadatumet väljs i portalen (ticket 02): först ett misslyckat sparande, sedan ett lyckat
  kolla(/Använd 15 januari/.test(await p3.innerText('.vrad')) && /Behåll 13 februari/.test(await p3.innerText('.vrad')), 'datumvarningen har Använd/Behåll');
  await p3.evaluate(() => window.claude.use('db').then((db) => { const o = db.doc; db.doc = (x) => { const d = o(x); if (x === 'portal/val') d.set = () => Promise.reject(new Error('nej')); return d; }; window.__aterstall = () => { db.doc = o; }; }));
  await p3.click('[data-vdatum="2027-01-15"]'); await p3.waitForTimeout(200);
  kolla(/Det gick inte att spara/.test(await p3.innerText('body')) && /2 saker/.test(await p3.innerText('.vradhuv')), 'misslyckat sparande: felmeddelande och varningen kvar');
  await p3.evaluate(() => window.__aterstall());
  await p3.click('[data-vdatum="2027-01-15"]'); await p3.waitForTimeout(200);
  kolla(/^1 sak att kontrollera: tentans upplägg/.test(await p3.innerText('.vradhuv')), 'valt datum: raden räknar ner');
  kolla(await p3.evaluate(() => window.__lager['portal/val'].tentadatum.datum) === '2027-01-15', 'valet sparat i portal/val');
  kolla(await p3.$eval('.vradhuv', (b) => b.getAttribute('aria-expanded')) === 'true', 'raden förblir utfälld efter valet');
  await p3.reload(); await p3.waitForTimeout(500);
  kolla(/^1 sak/.test(await p3.innerText('.vradhuv')), 'valet gäller efter omladdning');

  // Metod i ett kapitel som inte är byggt (pluggvy 09): fixturens M4 i 2.3 utan innehåll, kapitel 2 inte inläst enligt
  // statusdokumentet, obesvarade videoförslag i 2.3 (ett också i 2.2). Byggknappens flöde (bekräfta, startad) prövas i underbygget.js.
  const lagerM4 = { 'installning/bygg': { trigger: 'trig_x', sida: 'https://claude.ai/artifact/MinaKurserTest1', kurs: 'kurs-ab1', motor: 'https://claude.ai/artifact/MotorTest1' },
    'innehall/status': { klar: false, kapitel: [1, 2], tentor: [1, 1], blad: [0, 0] },
    'innehall/videor-kap2': { typ: 'videor', kapitel: '2', sokt: '2026-12-01T10:00:00Z', videor: [
      { id: 'forslag0091', titel: 'Påhittat förslag ett', kanal: 'Kanal', avsnitt: ['2.3'], skal: 'Passar.', langd: '5:00', kalla: 'webb', foreslagen: '2026-12-01T10:00:00Z' },
      { id: 'forslag0092', titel: 'Påhittat förslag två', kanal: 'Kanal', avsnitt: ['2.2', '2.3'], skal: 'Passar.', langd: '6:00', kalla: 'webb', foreslagen: '2026-12-01T10:00:00Z' }] } };
  for (const w of [1280, 390]) {
    const p4 = await browser.newPage({ viewport: { width: w, height: 844 } });
    p4.on('pageerror', (e) => sidfel.push('obyggt ' + w + ': ' + e));
    await p4.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await p4.addInitScript((l) => { if (!sessionStorage.getItem('__lager')) sessionStorage.setItem('__lager', JSON.stringify(l)); }, lagerM4);
    await p4.goto(bas + '#karna'); await p4.waitForTimeout(600);
    // Metodlistan i ett obyggt kapitel (pluggvy 10; Adam 2026-12-07): M4 och M2 väntar båda på kapitlet, också M2 med tentauppgifter.
    const rad4 = (id) => p4.$eval('a.metodrad[href="#k-' + id + '"]', (a) => a.innerText.replace(/\s+/g, ' ').trim());
    const t4 = await rad4('M4'), t2 = await rad4('M2');
    kolla(/Tentauppgifterna kommer när kapitel 2 byggs · kap 2/.test(t4) && !(await p4.$('a.metodrad[href="#k-M4"] .metodsub .matare')), w + ': Metodlistan: M4 i obyggt kapitel utan tentauppgifter (' + t4 + ')');
    kolla(/Tentauppgifterna kommer när kapitel 2 byggs/.test(t2) && !/löst/.test(t2) && !(await p4.$('a.metodrad[href="#k-M2"] .metodsub .matare')), w + ': Metodlistan: M2 i obyggt kapitel med tentauppgifter säger också att de kommer (Adam 2026-12-07) (' + t2 + ')');
    kolla(await p4.evaluate(() => document.documentElement.scrollWidth - window.innerWidth) <= 1, w + ': Metodlistan inte bredare än skärmen');
    await p4.goto(bas + '#k-M4'); await p4.waitForTimeout(400);
    const panel = () => p4.innerText('#metoddetalj .pvpanel'), bred = () => p4.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const knapp = async () => ((await p4.$$eval('#metoddetalj .pvpanel [data-bygg]', (b) => b.map((x) => x.textContent.trim()))).join('|'));
    kolla(/Påhittad metod utan innehåll/.test(await p4.innerText('#metoddetalj h1')), w + ': M4 öppnas');
    if (w > 500) kolla(JSON.stringify(await p4.$$eval('#metoddetalj .seg .n', (n) => n.map((x) => x.textContent))) === '["–","–","2","–","–"]', w + ': flikarna: – för det som kommer med kapitlet (' + await p4.$$eval('#metoddetalj .seg .n', (n) => n.map((x) => x.textContent).join(' ')) + ')');
    kolla(await p4.$('#metoddetalj .seg [title]') === null, w + ': flikraden har inga title-attribut');
    kolla(/Kapitel 2 är inte inläst än\./.test(await panel()) && await knapp() === 'Bygg kapitel 2 nu' && await p4.$('#metoddetalj .pvpanel .pvtom .ic') !== null, w + ': Steg: samma tomruta med ikon och knappen Bygg kapitel 2 nu');
    for (const fl of ['ova', 'tenta']) {
      await p4.click('[data-flik="' + fl + '"]'); await p4.waitForTimeout(80);
      kolla(/Innehållet kommer när kapitel 2 byggs\./.test(await panel()) && await knapp() === 'Bygg kapitel 2 nu' && !/Inga/.test(await panel()), w + ': ' + fl + ': kommer när kapitel 2 byggs, med byggknappen');
      kolla(await bred() <= 1, w + ': ' + fl + ' inte bredare än skärmen');
    }
    await p4.click('[data-flik="titta"]'); await p4.waitForTimeout(80);
    kolla(/2 videoförslag till avsnitt 2\.3 väntar på svar\./.test(await panel()) && JSON.stringify(await p4.$$eval('#metoddetalj .pvpanel a[data-tittai]', (a) => a.map((x) => x.getAttribute('href')))) === '["#a-2.3"]', w + ': Titta: antal förslag (varje en gång) och länk till avsnittet');
    kolla(await bred() <= 1, w + ': Titta inte bredare än skärmen');
    await p4.click('#metoddetalj .pvpanel a[href="#a-2.3"]'); await p4.waitForTimeout(400);
    kolla(await p4.evaluate(() => location.hash === '#a-2.3' && document.querySelector('[data-aflik="titta"]').getAttribute('aria-selected') === 'true' && document.querySelectorAll('#avspanel .vforslag').length === 2), w + ': länken öppnar Titta på avsnittssidan');
    await p4.goto(bas + '#k-M4'); await p4.waitForTimeout(400);
    await p4.click('[data-flik="las"]'); await p4.waitForTimeout(80);
    kolla(/Innehållet kommer när kapitel 2 byggs\./.test(await p4.innerText('#metoddetalj .pvpanel .pvtom')) && await knapp() === 'Bygg kapitel 2 nu' && await p4.$('#metoddetalj .pvpanel a[href="#a-2.3"]') !== null, w + ': Läs utan rutor i obyggt kapitel: kommer när kapitel 2 byggs, med byggknappen och avsnittet (Adam 2026-12-08)');
    await p4.close();
  }

  // Förslag i två avsnitt (granskning 09): M4 kopplad till 2.2 och 2.3 genom ett karna-dokument, förslag i båda.
  {
    const karna = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'fixtur', 'kurs', 'karna.json'), 'utf8'));
    karna.metoder.forEach((o) => { if (o.id === 'M4') o.avsnitt = ['2.2', '2.3']; });
    const p5 = await browser.newPage({ viewport: { width: 1280, height: 844 } });
    p5.on('pageerror', (e) => sidfel.push('två avsnitt: ' + e));
    await p5.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await p5.addInitScript((l) => { if (!sessionStorage.getItem('__lager')) sessionStorage.setItem('__lager', JSON.stringify(l)); }, Object.assign({ 'innehall/karna': { typ: 'karna', karna } }, lagerM4));
    await p5.goto(bas + '#k-M4'); await p5.waitForTimeout(600); await p5.click('[data-flik="titta"]'); await p5.waitForTimeout(80);
    kolla(/2 videoförslag till avsnitt 2\.2 och 2\.3 väntar på svar\./.test(await p5.innerText('#metoddetalj .pvpanel')) &&
      JSON.stringify(await p5.$$eval('#metoddetalj .pvpanel a[data-tittai]', (a) => a.map((x) => x.getAttribute('href')))) === '["#a-2.2","#a-2.3"]', 'Titta: förslag i två avsnitt, en länk per avsnitt');
    await p5.click('[data-flik="las"]'); await p5.waitForTimeout(80);
    kolla(!/har inga satser/.test(await p5.innerText('#metoddetalj .pvpanel')), 'Läs: avsnitt 2.2 har en ruta, så inget tomläge');
    await p5.close();
  }

  // Kvittensen utan rörelse (prefers-reduced-motion): linjen är full direkt.
  {
    const pr = await browser.newPage({ viewport: { width: 1280, height: 844 }, reducedMotion: 'reduce' });
    pr.on('pageerror', (e) => sidfel.push('kvittens lugn: ' + e));
    await pr.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await pr.goto(bas + '#u-1.3'); await pr.waitForTimeout(500);
    await pr.click('[data-lost="sjalv"]'); await pr.waitForTimeout(40);
    kolla(await pr.evaluate(() => { const k = document.querySelector('.kvittens'), i = k && k.querySelector('i'); return !!i && i.getBoundingClientRect().width >= k.getBoundingClientRect().width - 3 && getComputedStyle(i).transitionDuration === '0s'; }), 'kvittensen vid reducerad rörelse: linjen full direkt, ingen övergång');
    await pr.click('[data-lost="ej"]'); await pr.waitForTimeout(40);
    await pr.close();
  }

  // Premiumgranskningen 13 dec, fynd 1: misslyckas sparningen byter kvittensen till Inte sparad med Försök igen,
  // och felet står kvar tills en sparning lyckats. Fynd 3: chattfelet har Försök igen som skickar samma fråga.
  {
    const pf = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    pf.on('pageerror', (e) => sidfel.push('sparfel: ' + e));
    await pf.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await pf.goto(bas + '#u-1.3'); await pf.waitForTimeout(500);
    const kv = () => pf.evaluate(() => { const k = document.querySelector('.uhuvud + .kvittens'); return k && { text: k.textContent.replace(/\s+/g, ' ').trim(), ej: k.classList.contains('ejsparad'), roll: k.getAttribute('role'), igen: (k.querySelector('[data-sparigen]') || {}).textContent || null, linje: !!k.querySelector('i') }; });
    const felrutor = () => pf.$$eval('body > .fel', (x) => x.map((e) => e.textContent));
    await pf.evaluate(() => { window.__skrivfel = ['portal/status']; });
    await pf.click('[data-lost="sjalv"]'); await pf.waitForTimeout(250);
    let k = await kv();
    kolla(k && k.ej && k.text === '!Inte sparad som löst själv än. Försök igen' && k.igen === 'Försök igen' && k.roll === 'status' && !k.linje, 'skrivningen avvisas: kvittensen säger Inte sparad, med Försök igen (' + JSON.stringify(k) + ')');
    kolla(await pf.$('.klar [data-lost="ej"]') !== null && await pf.$('[data-lost="sjalv"][aria-pressed="true"]') !== null, 'Ångra och markeringen Löst själv finns kvar när sparningen misslyckats');
    kolla(JSON.stringify(await felrutor()) === '["Det gick inte att spara. Försök igen om en stund."]', 'felet visas en gång');
    await pf.waitForTimeout(6300);
    kolla((await felrutor()).length === 1 && (await kv() || {}).ej, 'felet och Inte sparad står kvar efter 6 s');
    await pf.click('.kvittens [data-sparigen]'); await pf.waitForTimeout(200);
    kolla((await felrutor()).length === 1 && (await kv() || {}).ej, 'Försök igen när databasen fortfarande avvisar: samma läge, ett fel');
    kolla(await pf.evaluate(() => !window.__lager['portal/status']), 'inget sparat än');
    await pf.evaluate(() => { window.__skrivfel = []; });
    await pf.click('.kvittens [data-sparigen]'); await pf.waitForTimeout(200);
    k = await kv();
    kolla(k && !k.ej && k.text === '✓Sparad som löst själv. 1 löst idag, 1 själv.' && k.linje && !k.igen, 'Försök igen sparar: vanlig kvittens igen (' + JSON.stringify(k) + ')');
    kolla((await felrutor()).length === 0, 'felet försvinner när sparningen lyckats');
    kolla(await pf.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-lost')) === 'sjalv', 'fokus till Löst själv när Försök igen försvunnit');
    kolla(await pf.evaluate(() => !!((window.__lager['portal/status'] || {}).losta || {})['1.3']), 'Löst själv sparat i portal/status');
    // Misslyckas igen och lyckas med en vanlig sparning (stjärnan, efter 1,5 s): felet går bort, kvittensen tillbaka
    await pf.evaluate(() => { window.__skrivfel = ['portal/status']; });
    await pf.click('[data-lost="hjalp"]'); await pf.waitForTimeout(200);
    kolla(((await kv()) || {}).text === '!Inte sparad som löst med hjälp än. Försök igen', 'Löst med hjälp som inte sparats: egen text');
    await pf.evaluate(() => { window.__skrivfel = []; });
    await pf.click('.uhuvud [data-stj]'); await pf.waitForTimeout(1800);
    k = await kv();
    kolla(k && !k.ej && k.text === '◐Sparad som löst med hjälp. 1 löst idag.' && (await felrutor()).length === 0, 'en annan sparning som lyckas: kvittensen och felet rättas (' + JSON.stringify(k) + ')');
    await pf.click('[data-lost="ej"]'); await pf.waitForTimeout(80);
    kolla(await pf.$('.kvittens') === null, 'Ångra tar bort kvittensen som förut');

    // Chattfelet: Försök igen skickar samma fråga; hjälp räknas först när svaret kommit, och en gång
    await pf.evaluate(() => { location.hash = '#u-1.4'; }); await pf.waitForTimeout(300);
    const hjalp = () => pf.evaluate(() => (window.__lager['portal/status'] || {}).hjalp || {});
    await pf.evaluate(() => { window.__samplefel = 'network'; });
    await pf.fill('#chattfalt', 'Hur börjar man?'); await pf.keyboard.press('Enter'); await pf.waitForTimeout(300);
    const bubblor = () => pf.$$eval('#chatt .bubbla', (x) => x.map((b) => b.textContent.replace(/\s+/g, ' ').trim()));
    kolla(JSON.stringify(await bubblor()) === '["Hur börjar man?","Svaret kunde inte hämtas. Försök igen.Försök igen"]' && await pf.$('#chatt .bubbla:last-child [data-chattigen]') !== null, 'chattfelet har knappen Försök igen (' + JSON.stringify(await bubblor()) + ')');
    kolla(await pf.$('#chatt [data-chattrensa]') !== null && await pf.$('#chatt button.prim') !== null, 'Börja om och Skicka finns kvar vid chattfelet');
    kolla(await pf.$('.hjalpnot') === null && !(await hjalp())['1.4'], 'chattfelet räknas inte som hjälp');
    await pf.click('[data-chattigen]'); await pf.waitForTimeout(300);
    kolla((await bubblor()).length === 2 && await pf.$('.hjalpnot') === null && !(await hjalp())['1.4'], 'Försök igen som misslyckas igen: en fråga och ett fel, ingen hjälp');
    await pf.evaluate(() => { window.__samplefel = null; window.__fragor = []; });
    await pf.click('[data-chattigen]'); await pf.waitForTimeout(800);
    const b = await bubblor(), fr = await pf.evaluate(() => JSON.stringify(window.__fragor));
    kolla(b.length === 2 && b[0] === 'Hur börjar man?' && /^Börja med/.test(b[1]) && await pf.$('[data-chattigen]') === null, 'Försök igen skickar samma fråga och svaret ersätter felet (' + JSON.stringify(b) + ')');
    kolla(/Hur börjar man\?/.test(fr) && !/kunde inte hämtas/.test(fr) && JSON.parse(fr).length === 1, 'frågan till Claude: samma fråga, utan felet i historiken');
    const hj = await hjalp();
    kolla(await pf.$('.hjalpnot') !== null && Object.keys(hj).length === 1 && !!hj['1.4'], 'svaret som kom räknas som hjälp, en gång (' + JSON.stringify(hj) + ')');
    kolla(await pf.evaluate(() => window.__lager['samtal/u-1.4'].meddelanden.length) === 2, 'det sparade samtalet har frågan och svaret, inte felet');
    await pf.close();
  }

  // Räknereglernas vy (pluggvy 11): raden i Metodlistan → egen vy (#regler) → metod via "Används i" → tillbaka.
  // Fixturens regler: två ämnen, fyra att kunna och en övrig; tre med "används i", en utan (gamla portaler).
  for (const w of [1280, 390]) {
    const p6 = await browser.newPage({ viewport: { width: w, height: 844 } });
    p6.on('pageerror', (e) => sidfel.push('regler ' + w + ': ' + e));
    await p6.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    const bred = () => p6.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await p6.goto(bas + '#karna'); await p6.waitForTimeout(600);
    kolla(await p6.evaluate(() => { const r = document.querySelector('.metodlista > a.rknapp[href="#regler"]'); return !!r && r.nextElementSibling && r.nextElementSibling.matches('a.metodrad'); }), w + ': raden Räkneregler att kunna står före metoderna');
    kolla(/^Räkneregler att kunna Regler som metoderna räknar med, per ämne 4$/.test((await p6.innerText('a.rknapp')).replace(/\s+/g, ' ').trim()), w + ': raden har namn, förklaring och antal regler att kunna (' + (await p6.innerText('a.rknapp')).replace(/\s+/g, ' ') + ')');
    kolla(!(await p6.$('.metodlista details')) && !(await p6.$('.metodlista .katex')), w + ': inga regler kvar i själva listan');
    await p6.click('a.rknapp'); await p6.waitForTimeout(400);
    kolla(await p6.evaluate(() => location.hash) === '#regler' && (await p6.innerText('#main h1')).trim() === 'Räkneregler att kunna', w + ': raden öppnar vyn med egen adress');
    kolla(/^Räkneregler att kunna · /.test(await p6.title()), w + ': flikens titel (' + await p6.title() + ')');
    kolla(/Tentakärnan/.test(await p6.innerText('nav .nl.aktiv')), w + ': menyn visar Tentakärnan som vald');
    kolla((await p6.innerText('.rvy header p')).trim() === 'Regler som metoderna räknar med. Tryck på en metod för att öppna den.', w + ': ingressen som skissen');
    kolla(await p6.$('.rvy .pvnav a.tillb[href="#karna"]') !== null && /← Alla metoder/.test(await p6.innerText('.rvy .pvnav')), w + ': ← Alla metoder');
    kolla(JSON.stringify(await p6.$$eval('.rvy .rblock > h2', (h) => h.map((x) => x.textContent))) === '["Vektorer","Linjära ekvationssystem"]', w + ': ämnesblock i datans ordning');
    const pos = await p6.$$eval('.rvy .rblock', (b) => b.map((x) => { const r = x.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.bottom)]; }));
    if (w > 500) kolla(pos[0][1] === pos[1][1] && pos[1][0] > pos[0][0], w + ': ämnesblocken två och två bredvid varandra (' + JSON.stringify(pos) + ')');
    else kolla(pos[0][0] === pos[1][0] && pos[1][1] >= pos[0][2], w + ': ämnesblocken under varandra (' + JSON.stringify(pos) + ')');
    kolla((await p6.$$('.rvy .rruta')).length === 4 && (await p6.$$('.rvy .rruta .rformel .katex')).length === 4, w + ': reglerna att kunna, var och en med formeln i KaTeX');
    // Regelrutorna i ämnet Linjära ekvationssystem (block 2), i datans ordning
    const ruta = (i) => p6.evaluate((i) => { const r = document.querySelectorAll('.rvy .rblock')[1].querySelectorAll('.rruta')[i]; return r ? { anv: [...r.querySelectorAll('.ranv a.metodlank')].map((a) => a.getAttribute('href')), ranv: !!r.querySelector('.ranv'), kalla: !!r.querySelector('button.kalla[data-sida]') } : null; }, i);
    const r1 = await ruta(0), r2 = await ruta(1);
    kolla(r1 && JSON.stringify(r1.anv) === '["#k-M2","#k-M3"]' && r1.kalla, w + ': regel med "Används i" M2 M3 och källknapp');
    kolla(r2 && !r2.ranv && r2.kalla, w + ': regel utan fältet visas utan raden "Används i"');
    kolla(await p6.$eval('.rvy a.metodlank[href="#k-M2"]', (a) => a.title) === 'Radreducera totalmatrisen och läs av lösningen', w + ': metodlänken har metodens namn som title');
    kolla(await bred() <= 1, w + ': regelvyn inte bredare än skärmen');
    await p6.click('.rvy .rruta button.kalla'); await p6.waitForTimeout(300);
    kolla(await p6.evaluate(() => !document.getElementById('visare').hidden), w + ': källknappen öppnar boksidan');
    await p6.keyboard.press('Escape'); await p6.waitForTimeout(150);
    // Visa alla: resten under "Övriga regler", samma knapp döljer dem igen
    kolla(await p6.$eval('[data-allaregler]', (b) => b.textContent + '|' + b.getAttribute('aria-expanded')) === 'Visa alla 5 regler|false', w + ': Visa alla 5 regler');
    await p6.click('[data-allaregler]'); await p6.waitForTimeout(150);
    kolla((await p6.$$('.rvy .rruta')).length === 5 && (await p6.innerText('.rvy h2.rovriga')).toLowerCase() === 'övriga regler' && await p6.$eval('[data-allaregler]', (b) => b.textContent + '|' + b.getAttribute('aria-expanded')) === 'Dölj de övriga|true', w + ': Visa alla visar den övriga regeln');
    kolla(await p6.evaluate(() => document.activeElement && document.activeElement.hasAttribute('data-allaregler')), w + ': fokus kvar på knappen');
    kolla(await bred() <= 1, w + ': med alla regler inte bredare än skärmen');
    await p6.click('[data-allaregler]'); await p6.waitForTimeout(150);
    kolla((await p6.$$('.rvy .rruta')).length === 4, w + ': Dölj de övriga');
    // Metod via "Används i", sedan webbläsarens bakåt
    await p6.click('.rvy a.metodlank[href="#k-M2"]'); await p6.waitForTimeout(400);
    kolla(await p6.evaluate(() => location.hash) === '#k-M2' && /Radreducera totalmatrisen/.test(await p6.innerText('#metoddetalj h1')), w + ': "Används i" öppnar metoden i Pluggvyn');
    kolla(await p6.getAttribute('#bakpil', 'title') === 'Tillbaka till Räkneregler att kunna', w + ': bakåtpilen leder till räknereglerna (' + await p6.getAttribute('#bakpil', 'title') + ')');
    await p6.goBack(); await p6.waitForTimeout(400);
    kolla(await p6.evaluate(() => location.hash) === '#regler' && (await p6.innerText('#main h1')).trim() === 'Räkneregler att kunna', w + ': bakåt till räknereglerna');
    await p6.click('.rvy a.tillb'); await p6.waitForTimeout(400);
    kolla(await p6.evaluate(() => location.hash) === '#karna' && (await p6.$$('a.metodrad')).length === 4, w + ': ← Alla metoder till Metodlistan');
    await p6.goBack(); await p6.waitForTimeout(400);
    kolla(await p6.evaluate(() => location.hash) === '#regler' && await p6.$('.rvy') !== null, w + ': bakåt igen till räknereglerna');
    await p6.close();
  }
  // Räkneregler i ovanliga kurser (pluggvy 11): bara övriga regler, och inga regler alls. Testkursens data ändrad i sidan.
  {
    const medRegler = (f) => html.replace(/(<script id="kursdata" type="application\/json">)([\s\S]*?)(<\/script>)/, (m, a, d, b) => { const D = JSON.parse(d); f(D.karna.regler); return a + JSON.stringify(D).replace(/</g, '\\u003c') + b; });
    const p7 = await browser.newPage({ viewport: { width: 1280, height: 844 } });
    p7.on('pageerror', (e) => sidfel.push('regler varianter: ' + e));
    await p7.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    const variant = bas + 'regelvariant.html';
    let sida = '';
    await p7.route(/regelvariant\.html/, (r) => r.fulfill({ contentType: 'text/html', body: skal(sida, LATSAS) }));
    sida = medRegler((R) => R.forEach((r) => { r.karna = false; }));
    await p7.goto(variant + '?a#karna'); await p7.waitForTimeout(500);
    kolla((await p7.innerText('a.rknapp .rkantal')).trim() === '5', 'bara övriga regler: raden visar alla 5, inte 0');
    await p7.click('a.rknapp'); await p7.waitForTimeout(300);
    kolla((await p7.$$('.rvy .rruta')).length === 5 && !(await p7.$('[data-allaregler]')) && !(await p7.$('.rvy h2.rovriga')), 'bara övriga regler: alla visas direkt, utan knappen och utan rubriken Övriga');
    sida = medRegler((R) => R.splice(0));
    await p7.goto(variant + '?b#regler'); await p7.waitForTimeout(500);
    kolla((await p7.innerText('#main .rvy')).replace(/\s+/g, ' ').trim() === '← Alla metoder Räkneregler att kunna Kursen har inga räkneregler.', 'inga regler: #regler säger bara att kursen saknar dem (' + (await p7.innerText('#main .rvy')).replace(/\s+/g, ' ') + ')');
    await p7.goto(variant + '?c#karna'); await p7.waitForTimeout(400);
    kolla(!(await p7.$('a.rknapp')), 'inga regler: ingen rad i Metodlistan');
    await p7.close();
  }

  // Utan claude: sidan fungerar ändå
  // Glidande utfällning (designidé 2, BESLUT 2026-12-10): höjden glider (FLIP) och det nya tonar in, på alla ställen
  // som fälls ut och in; fokus och rullningsläget står kvar; ingenting vid reducerad rörelse.
  {
    const hojd = () => document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.getKeyframes().some((k) => k.height)).map((a) => { const t = a.effect.target; return (t.tagName.toLowerCase() + '.' + t.className).trim() + ':' + a.effect.getTiming().duration; });
    const tona = () => document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.getKeyframes().some((k) => k.opacity !== undefined)).length;
    for (const lugn of [false, true]) {
      const pu = await browser.newPage(Object.assign({ viewport: { width: 1280, height: 844 } }, lugn ? { reducedMotion: 'reduce' } : {}));
      pu.on('pageerror', (e) => sidfel.push('utfällning ' + lugn + ': ' + e));
      await pu.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
      // Varje animation av höjden loggas när den startar (oberoende av hur snabbt provet hinner titta).
      await pu.addInitScript(() => { const a = Element.prototype.animate; window.__glidLogg = []; Element.prototype.animate = function (k, o) { if (Array.isArray(k) && k.some((x) => x.height)) window.__glidLogg.push((this.tagName.toLowerCase() + '.' + this.className).trim() + ':' + (o && o.duration)); return a.apply(this, arguments); }; });
      const efter = async (sel, mal, text) => {
        await pu.evaluate(() => { window.__glidLogg = []; });
        await pu.click(sel); await pu.waitForTimeout(30);
        const a = await pu.evaluate(() => window.__glidLogg);
        if (lugn) kolla(a.length === 0, 'reducerad rörelse: ' + text + ' utan animation (' + a + ')');
        else kolla(a.some((x) => x.startsWith(mal) && /:(280|420)$/.test(x)), text + ': höjden glider (' + a + ')');
        await pu.waitForTimeout(450);
        kolla((await pu.evaluate(hojd)).length === 0, text + ': animationen är klar efter 450 ms');
      };
      await pu.goto(bas + '#start'); await pu.waitForTimeout(500);
      await efter('[data-kapvaxla="1"]', 'div.kapgrupp', 'menyns kapitel fälls ut');
      kolla((await pu.$$('nav .navs')).length === 1 && await pu.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-kapvaxla') === '1'), 'kapitlet utfällt, fokus kvar på pilen');
      await efter('[data-kapvaxla="2"]', 'div.kapgrupp', 'ett annat kapitel');
      await efter('[data-kapvaxla="2"]', 'div.kapgrupp', 'menyns kapitel fälls ihop');
      kolla((await pu.$$('nav .navs')).length === 0, 'kapitlet ihopfällt');
      if (await pu.$('[data-oppna]')) await efter('[data-oppna]', 'div.ovrad', 'översiktens rad');
      if (await pu.$('details.omkursen summary')) await efter('details.omkursen summary', 'details.omkursen', 'Om kursen');
      await pu.evaluate(() => { location.hash = '#regler'; }); await pu.waitForTimeout(150);
      await efter('[data-allaregler]', 'div.pluggvy', 'Visa alla regler');
      kolla(await pu.evaluate(() => document.activeElement && document.activeElement.hasAttribute('data-allaregler')) && /Dölj/.test(await pu.innerText('[data-allaregler]')), 'Visa alla regler: utfällt, fokus kvar');
      await pu.evaluate(() => { location.hash = '#k-M1'; }); await pu.waitForTimeout(150);
      await pu.waitForTimeout(300);
      const y0 = await pu.evaluate(() => { const b = document.querySelector('#metoddetalj [data-dfor]'); b.scrollIntoView({ block: 'center' }); return Math.round(b.getBoundingClientRect().top); });
      await pu.click('#metoddetalj [data-dfor]'); await pu.waitForTimeout(30);
      if (!lugn) kolla(await pu.evaluate(tona) > 0, 'Därför: det nya tonar in');
      await pu.waitForTimeout(450);
      const dl = await pu.evaluate(() => [document.activeElement && document.activeElement.hasAttribute('data-dfor'), Math.round(document.querySelector('#metoddetalj [data-dfor]').getBoundingClientRect().top)]);
      kolla(dl[0] && Math.abs(dl[1] - y0) < 1, 'Därför: fokus kvar och knappen står still på skärmen (' + lugn + ' ' + y0 + ' ' + dl + ')');
      await efter('#metoddetalj [data-dfor]', 'section.kort dfor', 'Därför fälls ihop');
      await efter('[data-exsteg="M1"]', 'section.kort ex', 'exemplets Nästa steg');
      await pu.click('[data-flik="las"]'); await pu.waitForTimeout(80);
      await efter('[data-lasalla]', 'div.pvpanel', 'Läs: Resten av avsnitt');
      await pu.evaluate(() => { location.hash = '#u-L1.1'; }); await pu.waitForTimeout(150);
      await efter('details[data-hjalp] summary', 'details', 'Visa facit');
      kolla(await pu.$('details[data-hjalp][open]') !== null && await pu.$('.hjalpnot') !== null, 'Visa facit: öppet och räknas som hjälp (toggle som förut)');
      await pu.click('details[data-hjalp] summary'); await pu.waitForTimeout(30);
      if (!lugn) kolla(await pu.$('details[data-hjalp][open]') !== null, 'Visa facit fälls ihop: innehållet syns tills höjden glidit klart');
      await pu.waitForTimeout(450);
      kolla(await pu.$('details[data-hjalp][open]') === null, 'Visa facit ihopfällt');
      await pu.focus('details[data-hjalp] summary'); await pu.keyboard.press('Enter'); await pu.waitForTimeout(450);
      kolla(await pu.$('details[data-hjalp][open]') !== null && await pu.evaluate(() => document.activeElement.tagName === 'SUMMARY'), 'tangentbordet: Enter på summary fäller ut, fokus kvar');
      await pu.keyboard.press('Space'); await pu.waitForTimeout(450);
      kolla(await pu.$('details[data-hjalp][open]') === null, 'tangentbordet: mellanslag fäller ihop');
      await pu.evaluate(() => { location.hash = '#t-26-01-15-1'; }); await pu.waitForTimeout(150);
      if (await pu.$('details.original summary')) await efter('details.original summary', 'details.original', 'Originalet');
      await pu.close();
    }
  }

  // Appen utan titelrad (designidé 6, BESLUT 2026-12-10): låtsat appfönster på macOS, på Windows och i en vanlig flik.
  {
    const FONSTER = '{"titleBarStyle":"hiddenInset","trafficLightPosition":{"x":16,"y":16},"dragHeight":40}';
    const lage = () => ({
      klass: document.documentElement.classList.contains('utan-titelrad'), fonster: window.__fonster || null,
      remsa: (() => { const r = document.querySelector('.dragremsa'), c = getComputedStyle(r), b = r.getBoundingClientRect(); return { syns: c.display !== 'none', fast: c.position === 'fixed', h: b.height, w: b.width, drag: c.getPropertyValue('-webkit-app-region') || c.getPropertyValue('app-region'), pe: c.pointerEvents }; })(),
      luft: getComputedStyle(document.documentElement).getPropertyValue('--menytopp').trim(),
      menyTopp: document.querySelector('nav.meny').getBoundingClientRect().top,
      forstaKlick: Math.min.apply(null, Array.from(document.querySelectorAll('nav.meny a, nav.meny button, main a, main button')).filter((x) => x.offsetParent).map((x) => x.getBoundingClientRect().top)),
      utanNoDrag: Array.from(document.querySelectorAll('a, button, input, summary')).filter((x) => x.offsetParent && !/no-drag/.test(getComputedStyle(x).getPropertyValue('-webkit-app-region') + getComputedStyle(x).getPropertyValue('app-region'))).length,
    });
    const pd = await browser.newPage({ viewport: { width: 1280, height: 844 } });
    pd.on('pageerror', (e) => sidfel.push('utan titelrad: ' + e));
    await pd.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await pd.addInitScript(latsasDesktop('darwin'));
    await pd.goto(bas + '#start'); await pd.waitForTimeout(500);
    let x = await pd.evaluate(lage);
    kolla(x.klass && JSON.stringify(x.fonster) === JSON.stringify(['get', FONSTER, 'get']), 'appfönster på macOS: getOptions, setOptions en gång med exakt samma alternativ, klassen när applied bekräftar (' + JSON.stringify(x.fonster) + ')');
    kolla(x.remsa.syns && x.remsa.fast && x.remsa.h === 40 && x.remsa.w === 1280 && /drag/.test(x.remsa.drag) && !/no-drag/.test(x.remsa.drag) && x.remsa.pe === 'none', 'dragremsan: fast överst, 40 px, app-region drag (' + JSON.stringify(x.remsa) + ')');
    kolla(x.menyTopp >= 46 && x.forstaKlick >= 40, 'luft för trafikljusen: menyn börjar minst 46 px ner, inget klickbart under remsan (' + x.menyTopp + ', ' + x.forstaKlick + ')');
    kolla(x.utanNoDrag === 0, 'allt klickbart är no-drag (' + x.utanNoDrag + ' utan)');
    await pd.click('nav.meny a[href="#karna"]'); await pd.waitForTimeout(150);
    kolla(await pd.evaluate(() => location.hash) === '#karna', 'menyn går att klicka med remsan på plats');
    await pd.click('#menyknapp'); await pd.waitForTimeout(250);
    kolla(await pd.evaluate(() => document.querySelector('nav.meny').getBoundingClientRect().top) >= 46, 'infälld meny: samma luft för trafikljusen');
    await pd.click('#menyknapp'); await pd.waitForTimeout(250);
    await pd.close();
    const pw = await browser.newPage({ viewport: { width: 1280, height: 844 } });
    pw.on('pageerror', (e) => sidfel.push('windows: ' + e));
    await pw.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await pw.addInitScript(latsasDesktop('win32'));
    await pw.goto(bas + '#start'); await pw.waitForTimeout(500);
    x = await pw.evaluate(lage);
    kolla(!x.klass && JSON.stringify(x.fonster) === '[]' && !x.remsa.syns && x.luft === '14px', 'Windows: inget setOptions, ingen klass, som i dag');
    await pw.close();
    x = await page.evaluate(lage);
    kolla(!x.klass && x.fonster === null && !x.remsa.syns && x.luft === '14px', 'vanlig flik (desktop null): ingen klass, ingen remsa, som i dag');
  }

  // Sömmar (premium 13 dec, fynd 6–8): menyns mått med ordet avsnitt, ett mönster för nästa, raden vid okänd länk.
  {
    await page.setViewportSize({ width: 1280, height: 860 });
    await gaTill('#start');
    const antal = await page.$$eval('nav.meny .nantal', (e) => e.map((x) => ({ t: x.textContent, h: x.getBoundingClientRect().height, r: x.getBoundingClientRect().right, nav: x.closest('nav').getBoundingClientRect().right })));
    kolla(antal.length === 2 && antal.every((x) => /^\d+\/\d+ avsnitt$/.test(x.t)), 'menyn: siffran säger avsnitt (' + antal.map((x) => x.t).join(', ') + ')');
    kolla(antal.every((x) => x.h < 24 && x.r <= x.nav), 'menyn: siffran på en rad, inom menyn');
    kolla(await page.$eval('nav.meny .nantal', (e) => e.title) === 'Avsnitt du kan', 'menyn: förklaringen finns kvar');
    await gaTill('#k-M2');
    const g = await page.$$eval('#metoddetalj .pvgrannar a', (a) => a.map((x) => x.textContent));
    kolla(JSON.stringify(g) === JSON.stringify(['← M1', 'M3 →']), 'Pluggvyn: föregående och nästa med pil som uppgiftsvyn (' + g.join(' | ') + ')');
    kolla(!/[›‹]/.test(await page.innerText('#metoddetalj .pvnav')), 'Pluggvyn: inga vinklar för bläddring');
    kolla(await page.$('#metoddetalj .tillb') !== null && await page.$('#bakpil') !== null, 'Pluggvyn: båda tillbaka-knapparna kvar');
    const rad = () => page.$eval('#main', (m) => { const r = m.querySelector('.okandlank'); return r ? r.textContent : null; });
    for (const h of ['#finns-inte', '#u-99.9', '#a-9.9', '#k-M99', '#t-26-01-15-9']) {
      await gaTill(h);
      kolla(await rad() === 'Sidan finns inte längre. Här är Start.' && await page.$eval('#main h1', (e) => e.textContent) === 'Start', h + ': Start med raden överst');
    }
    kolla(await page.$eval('#inre', (e) => !!(e.querySelector('.okandlank').compareDocumentPosition(e.querySelector('h1')) & Node.DOCUMENT_POSITION_FOLLOWING)), 'raden står före rubriken');
    await page.click('nav.meny a[href="#kap-1"]'); await page.waitForTimeout(150);
    kolla(await rad() === null && /Kapitel 1/.test(await page.innerText('#main h1')), 'raden försvinner när man går vidare');
    for (const h of ['#start', '#k-K1', '#u-1.4']) { await gaTill(h); kolla(await rad() === null, h + ': ingen rad'); }
    await gaTill('#finns-inte'); await gaTill('');
    kolla(await rad() === null, 'tom hash: ingen rad');
    await page.goto(bas + '#finns-inte'); await page.waitForTimeout(400);
    kolla(await rad() === 'Sidan finns inte längre. Här är Start.', 'okänd länk vid start av sidan: raden syns');
  }

  // Fokus ligger kvar när samma vy ritas om av databasen (nattkörningen 21 dec): vyloggen sparas 1,5 s efter ett vybyte,
  // och svaret ritar om menyn och vyn utan att någon tryckt på något.
  {
    const omritad = async (h, valj, vad) => {
      await gaTill('#sok'); await gaTill(h);
      if (valj) await page.evaluate((s) => document.querySelector(s).focus(), valj);
      const m = await page.evaluateHandle(() => document.querySelector('#main .inre'));
      const vem = () => page.evaluate(() => { const e = document.activeElement; return e.tagName + '|' + (e.getAttribute('href') || e.getAttribute('data-exlage') || e.getAttribute('data-oppna') || e.textContent.slice(0, 40)); });
      const fore = await vem();
      await page.waitForFunction((x) => !x.isConnected, m, { timeout: 4000 });
      const efter = await vem();
      kolla(fore === efter && !/^BODY/.test(efter), vad + ': fokus kvar när vyn ritas om (' + fore + ' blev ' + efter.slice(0, 60) + ')');
    };
    await omritad('#k-M1', '[data-exlage="M1|2"]', 'Pluggvyn');
    await omritad('#karna', 'a.metodrad[href="#k-M2"]', 'Metodlistan');
    await omritad('#start', '.ovrad:nth-child(2) .ovhuv', 'Start');
    await omritad('#start', 'nav.meny a[href="#kap-1"]', 'menyn');
    await omritad('#a-1.1', null, 'rubriken efter ett vybyte');
  }

  const p2 = await browser.newPage();
  p2.on('pageerror', (e) => sidfel.push('utan claude: ' + e));
  await p2.goto(bas + 'ren'); await p2.waitForTimeout(300);
  kolla(/Start/.test(await p2.innerText('#main')), 'sidan ritas utan claude');
  await p2.goto(bas + 'ren#u-99.9'); await p2.waitForTimeout(300);
  kolla(await p2.$('.okandlank') !== null, 'utan claude: en uppgift som inte finns ger Start med raden');

  kolla(sidfel.length === 0, 'inga sidfel: ' + sidfel.join(' | '));
  console.log(ok + ' ok, ' + fel + ' fel');
  await browser.close(); server.close();
  process.exit(fel ? 1 : 0);
})();
