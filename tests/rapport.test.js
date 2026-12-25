// Körs: node --test tests/rapport.test.js
const test = require('node:test');
const assert = require('node:assert');
const R = require('../sida/rapport.js');

test('kursinnehåll i felets text stryks', () => {
  assert.equal(R.rensaFel('Unexpected token \'N\', ..."m "Nollrummet" är en"... is not valid JSON'), "Unexpected token 'N', ...\"…\"... is not valid JSON");
  assert.equal(R.rensaFel('Fel vid “Sats 4.2 säger” här'), 'Fel vid "…" här');
  assert.ok(!/hemlig/.test(R.rensaFel('avbruten "hemlig text utan slut')));
  assert.equal(R.rensaFel("Cannot read properties of null (reading 'titel')"), "Cannot read properties of null (reading 'titel')");
  assert.equal(R.rensaFel("fel i 'en hel mening ur boken'"), "fel i '…'");
  assert.equal(R.rensaFel('Failed https://x.se/a?nyckel=1 nu'), 'Failed (länk) nu');
  assert.equal(R.rensaFel('a'.repeat(500)).length, 160);
});
test('felkoden har fil och rad men ingen adress', () => {
  assert.equal(R.felkod({ message: 'x is not defined', filename: 'https://a.b/hemligt/kurs.html?q=1', lineno: 5, colno: 7 }), 'x is not defined (kurs.html:5:7)');
  assert.equal(R.felkod({ message: 'x', filename: 'about:srcdoc med text', lineno: 2 }), 'x (sidan:2:0)');
  assert.equal(R.felkod(null), 'okänt fel');
});
test('webbläsaren', () => {
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) ';
  assert.equal(R.webblasare(mac + 'Chrome/143.0.0.0 Safari/537.36'), 'Chrome 143, Mac');
  assert.equal(R.webblasare('Mozilla/5.0 (Windows NT 10.0) Chrome/143.0 Safari/537.36 Edg/144.0'), 'Edge 144, Windows');
  assert.equal(R.webblasare('Mozilla/5.0 (Macintosh) AppleWebKit/605 Version/19.1 Safari/605'), 'Safari 19, Mac');
  assert.equal(R.webblasare(''), 'okänd');
});
test('rapporten går att skicka utan att skriva något', () => {
  const f = R.fakta({ sida: 'Uppgift 1.2', version: 'abc1234', ua: '', fel: 'x' });
  assert.equal(R.rapportText('fel', '  ', f), 'Fel i Kursportal\n\nSida: Uppgift 1.2\nVersion: abc1234\nWebbläsare: okänd\nFelkod: x');
  assert.match(R.rapportText('forslag', 'Större text', f), /^Förslag i Kursportal\n\nStörre text\n\nSida/);
});
test('ärendelänken är kodad och hålls kort, också med emoji', () => {
  const f = R.fakta({ sida: 'Start', version: 'v', ua: '' });
  const u = new URL(R.arendeLank('fel', 'a&b=c #1\nrad två', f));
  assert.equal(u.searchParams.get('title'), 'Fel: a&b=c #1');
  assert.match(u.searchParams.get('body'), /a&b=c #1\nrad två/);
  assert.ok(R.arendeLank('fel', '😀'.repeat(4000), f).length < 6000);
  assert.equal(new URL(R.arendeLank('bra', '', f)).searchParams.get('title'), 'Bra: Start');
});
