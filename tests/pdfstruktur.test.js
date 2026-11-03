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
  const kod = 'import sys, json; sys.path.insert(0, "bygg"); import bok, pypdf; r = pypdf.PdfReader(sys.argv[1]); print(json.dumps({"bokmarken": bok._bokmarken(r), "sidnummer": bok._sidnummer(r)}))';
  return JSON.parse(execFileSync('python3', ['-c', kod, pdf], { cwd: path.join(__dirname, '..') }).toString());
}

test('bokmärken och sidnummer som bok.py läser dem', async () => {
  const doc = await PDFLib.PDFDocument.load(fs.readFileSync(BOK));
  const s = S.pdfStruktur(PDFLib, doc);
  const py = pythonsSvar(BOK);
  assert.ok(s.bokmarken.length >= 8, 'testboken har kapitel, avsnitt och Uppgifter');
  assert.deepStrictEqual(s.bokmarken, py.bokmarken);
  assert.deepStrictEqual(s.sidnummer, py.sidnummer);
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
  assert.deepStrictEqual(S.pdfStruktur(PDFLib, doc), { bokmarken: [], sidnummer: [1] });
});
