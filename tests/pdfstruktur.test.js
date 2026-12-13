// node --test tests/*.test.js — bokens bokmärken och sidnummer läses i webbläsaren innan en stor PDF delas,
// eftersom delarna tappar dem (PLAN 3.7: bok uppladdad i delar). Jämförs mot det Python-sidan (bok.py) läser.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const PDFLib = require('pdf-lib');
const S = require('../uppstart/pdfstruktur.js');

const BOK = path.join(__dirname, 'fixtur', 'bok', 'testbok.pdf');

function pythonsSvar(pdf) {
  const kod = 'import sys, json; sys.path.insert(0, "bygg"); import bok, pypdf; r = pypdf.PdfReader(sys.argv[1]); print(json.dumps({"bokmarken": bok._bokmarken(r), "sidnummer": bok._sidnummer(r), "toppar": sorted([[t, i, v] for (t, i), v in bok._toppar(r).items()])}))';
  return JSON.parse(execFileSync('python3', ['-c', kod, pdf], { cwd: path.join(__dirname, '..') }).toString());
}

test('bokmärken och sidnummer som bok.py läser dem', async () => {
  const doc = await PDFLib.PDFDocument.load(fs.readFileSync(BOK));
  const s = S.pdfStruktur(PDFLib, doc);
  const py = pythonsSvar(BOK);
  assert.ok(s.bokmarken.length >= 8, 'testboken har kapitel, avsnitt och Uppgifter');
  assert.deepStrictEqual(s.bokmarken, py.bokmarken);
  assert.deepStrictEqual(s.sidnummer, py.sidnummer);
  // var avsnitten börjar på sidan, samma som bok.py läser (kort karta-b1x/03): sparas för delade böcker
  assert.ok(s.toppar.length >= 8, 'testbokens mål har överkant');
  const sorterad = (x) => x.slice().sort((a, b) => (a[0] + a[1]).localeCompare(b[0] + b[1]) || a[1] - b[1]);
  assert.deepStrictEqual(sorterad(s.toppar).map((x) => [x[0], x[1]]), sorterad(py.toppar).map((x) => [x[0], x[1]]));
  py.toppar.forEach((x) => { const j = s.toppar.find((y) => y[0] === x[0] && y[1] === x[1]); assert.ok(Math.abs(j[2] - x[2]) < 0.001, x[0]); });
});

test('sidetiketter: romerska blir ordningen, siffror följer etiketten', async () => {
  const doc = await PDFLib.PDFDocument.create();
  for (let i = 0; i < 5; i++) doc.addPage();
  const { PDFName, PDFNumber } = PDFLib;
  const ctx = doc.context;
  const nums = ctx.obj([0, ctx.obj({ S: PDFName.of('r') }), 2, ctx.obj({ S: PDFName.of('D'), St: PDFNumber.of(7) })]);
  doc.catalog.set(PDFName.of('PageLabels'), ctx.obj({ Nums: nums }));
  assert.deepStrictEqual(S.pdfStruktur(PDFLib, doc).sidnummer, [1, 2, 7, 8, 9]);
});

test('utan bokmärken: tomt, inget fel', async () => {
  const doc = await PDFLib.PDFDocument.create();
  doc.addPage();
  assert.deepStrictEqual(S.pdfStruktur(PDFLib, doc), { bokmarken: [], sidnummer: [1], toppar: [] });
});
