// node --test tests/*.test.js — innehåll utifrån: länkar och figurens vitlista (säkerhet 2026-12-22).
const test = require('node:test');
const assert = require('node:assert');
const L = require('../sida/logik.js');
const U = require('../uppstart/logik.js');

test('sakerLank släpper bara igenom artefakter på claude.ai, lika i båda sidorna', () => {
  for (const f of [L.sakerLank, U.sakerLank]) {
    assert.equal(f('https://claude.ai/artifact/PrOv1234'), 'https://claude.ai/artifact/PrOv1234');
    assert.equal(f('https://claude.ai/code/artifact/a-b'), 'https://claude.ai/code/artifact/a-b');
    for (const x of ['javascript:alert(1)', 'https://claude.ai.exempel.se/artifact/x', 'http://claude.ai/artifact/x', 'https://claude.ai/artifact/x"onclick', ' https://claude.ai/artifact/x', '', null, undefined, {}]) assert.equal(f(x), null, String(x));
  }
});

test('figurens attribut: samma regler som bygget', () => {
  for (const [n, v] of [['d', 'M0 0 L1 1'], ['transform', 'translate(10, 5) rotate(-30)'], ['marker-end', 'url(#pil-M1)'], ['aria-label', 'vektorn (1, 2)'], ['fill', '#2F5BD3']]) assert.ok(L.svgAttribut(n, v), n);
  for (const [n, v] of [['onload', 'x'], ['style', 'fill:red'], ['href', '#x'], ['xlink:href', '#x'], ['fill', 'url(https://x.se)'], ['fill', 'u\\72 l(x)'], ['marker-end', 'url(https://x.se)'], ['transform', 'url(#x)']]) assert.ok(!L.svgAttribut(n, v), n + '=' + v);
  assert.ok(L.svgElement('path', 'http://www.w3.org/2000/svg', null) && L.svgElement('path', null, null));
  assert.ok(!L.svgElement('script', 'http://www.w3.org/2000/svg', null) && !L.svgElement('title', 'http://www.w3.org/1999/xhtml', null));
});
