// Delar en PDF som Mina kurser gör (uppstart/app.js delaPdf): sidorna kopieras med pdf-lib, och
// bokmärken och sidnummer läses först med uppstart/pdfstruktur.js och läggs på första delen.
//   node tests/provkurs/dela.js <bok.pdf> <utmapp> <filnamn> <antal delar>   -> JSON med filposterna
const fs = require('fs');
const path = require('path');
const PDFLib = require('pdf-lib');
const S = require('../../uppstart/pdfstruktur.js');

(async () => {
  const [pdf, ut, namn, antal] = process.argv.slice(2);
  const doc = await PDFLib.PDFDocument.load(fs.readFileSync(pdf));
  const struktur = S.pdfStruktur(PDFLib, doc);
  const n = doc.getPageCount(), k = Number(antal), poster = [];
  for (let d = 0; d < k; d++) {
    const fran = Math.floor((d * n) / k), till = Math.floor(((d + 1) * n) / k) - 1;
    const ny = await PDFLib.PDFDocument.create();
    const idx = []; for (let i = fran; i <= till; i++) idx.push(i);
    (await ny.copyPages(doc, idx)).forEach((s) => ny.addPage(s));
    const fil = namn.replace(/\.pdf$/, '') + ' (del ' + (d + 1) + ').pdf';
    fs.writeFileSync(path.join(ut, fil), await ny.save());
    const p = { namn, fil, delAv: 'bok-provkurs', sidor: 's. ' + (fran + 1) + '–' + (till + 1) };
    if (d === 0) { p.bokmarken = struktur.bokmarken; p.sidnummer = struktur.sidnummer; }
    poster.push(p);
  }
  process.stdout.write(JSON.stringify(poster));
})();
