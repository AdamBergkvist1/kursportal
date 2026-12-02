// node --test tests/*.test.js — rena delar av 3D-figurerna
const test = require('node:test');
const assert = require('node:assert');
const F = require('../sida/figur3d.js');

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

test('planets hörn ligger i planet och bildar en kvadrat', () => {
  for (const [n, p] of [[[0, 0, 1], [0, 0, 0]], [[1, 2, 2], [1, 0, 0]], [[1, 0, 0], [0, 3, 0]]]) {
    const h = F.planHorn(n, p, 2);
    assert.strictEqual(h.length, 4);
    h.forEach((c) => assert.ok(Math.abs(dot(n, sub(c, p))) < 1e-9, 'hörnet ligger i planet'));
    const sida = (a, b) => Math.hypot(...sub(a, b));
    for (let i = 0; i < 4; i++) assert.ok(Math.abs(sida(h[i], h[(i + 1) % 4]) - 4) < 1e-9, 'sidan är 2s');
  }
});

test('projektion: origo hamnar i mitten, vridning ändrar bilden', () => {
  assert.deepStrictEqual(F.projicera([0, 0, 0], 0.5, 0.3, 100, [200, 150]).slice(0, 2), [200, 150]);
  const a = F.projicera([1, 0, 0], 0, 0, 100, [0, 0]), b = F.projicera([1, 0, 0], Math.PI / 2, 0, 100, [0, 0]);
  assert.ok(Math.abs(a[0] - 100) < 1e-9 && Math.abs(b[0]) < 1e-9);
  assert.ok(F.projicera([0, 0, 1], 0, 0, 100, [0, 0])[1] < 0, 'uppåt i z är uppåt på skärmen');
});

test('omfång och etiketter', () => {
  assert.strictEqual(F.omfang({ objekt: [{ typ: 'vektor', till: [3, 4, 0] }, { typ: 'punkt', p: [0, 0, 1] }] }), 5);
  assert.strictEqual(F.omfang({ objekt: [] }), 1);
  assert.strictEqual(F.ren('$\\vek{n}$'), 'n');
  assert.strictEqual(F.ren('$\\pi$'), 'π');
});

test('vickning: börjar i grundvinkeln, stannar inom ±0,55 och rör sig', () => {
  assert.strictEqual(F.vickaYaw(0.6, 0), 0.6);
  const v = [];
  for (let t = 0; t < 10000; t += 50) v.push(F.vickaYaw(0.6, t));
  v.forEach((y) => assert.ok(Math.abs(y - 0.6) <= 0.55 + 1e-9));
  assert.ok(Math.max(...v) - Math.min(...v) > 0.9, 'svänger fram och tillbaka');
});
