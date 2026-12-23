// 3D-figurer som går att vrida (Adam 2026-11-02, val 6). Ritas på canvas utan bibliotek.
// Figuren beskrivs i karna.json som figur3d: {"objekt": [...], "axlar": true}. Objekt:
//   {"typ": "plan", "normal": [a,b,c], "punkt": [x,y,z], "etikett": "π"}
//   {"typ": "vektor", "fran": [x,y,z] (valfri), "till": [x,y,z], "etikett": "n"}
//   {"typ": "linje", "punkt": [x,y,z], "riktning": [a,b,c], "etikett": "L"}
//   {"typ": "punkt", "p": [x,y,z], "etikett": "P"}
// Rena funktioner (planHorn, projicera, omfang) testas i tests/figur3d.test.js.
(function (root) {
  'use strict';
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function mul(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function kryss(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function norm(a) { var l = Math.sqrt(dot(a, a)) || 1; return mul(a, 1 / l); }

  // Fyra hörn av en kvadrat i planet, centrerad i punkten, med halva sidan s.
  function planHorn(normal, punkt, s) {
    var n = norm(normal), hjalp = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    var u = norm(kryss(n, hjalp)), v = kryss(n, u);
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (c) { return add(punkt, add(mul(u, c[0] * s), mul(v, c[1] * s))); });
  }
  // Största avståndet från origo bland figurens punkter, för att skala figuren.
  function omfang(f) {
    var m = 1;
    (f.objekt || []).forEach(function (o) {
      var p = o.typ === 'plan' ? [o.punkt] : o.typ === 'vektor' ? [o.fran || [0, 0, 0], o.till] : o.typ === 'linje' ? [o.punkt] : [o.p];
      p.forEach(function (x) { if (x) m = Math.max(m, Math.sqrt(dot(x, x))); });
    });
    return m;
  }
  // Vrid (yaw runt z, pitch runt x) och projicera med lite perspektiv. Ger [x, y, djup] i pixlar.
  function projicera(p, yaw, pitch, skala, mitt) {
    var x1 = p[0] * Math.cos(yaw) - p[1] * Math.sin(yaw), y1 = p[0] * Math.sin(yaw) + p[1] * Math.cos(yaw);
    var y2 = y1 * Math.cos(pitch) - p[2] * Math.sin(pitch), z2 = y1 * Math.sin(pitch) + p[2] * Math.cos(pitch);
    var d = 8 / (8 + y2);
    return [mitt[0] + x1 * skala * d, mitt[1] - z2 * skala * d, y2];
  }
  // Vinkeln när figuren vickar av sig själv (uppstartens figurval, kort 6.7/03): sinus runt grundvinkeln.
  function vickaYaw(bas, ms) { return bas + Math.sin(ms / 1400) * 0.55; }
  function ren(t) { return String(t || '').replace(/\$/g, '').replace(/\\vek\{(\w+)\}|\\mathbf\{(\w+)\}/g, '$1$2').replace(/\\pi/g, 'π').replace(/\\/g, ''); }

  var FARG = { plan: ['rgba(47,91,211,0.13)', '#2F5BD3'], vektor: ['#B45309', '#1F7A4D', '#7C3AED', '#A3262A'], linje: '#1F2328', punkt: '#1F2328', axel: '#B9B9B1' };

  // Ritar figuren i elementet och gör den vridbar. Returnerar en funktion som ritar om.
  // opt (valfritt): hojd (fast höjd i px), last (går inte att vrida), vicka (vickar tills den dras i),
  // tyst (ingen egen tabbstopp, för en figur inuti en knapp), vinkel ([yaw, pitch]), skala (andel av höjden).
  function montera(el, f, opt) {
    opt = opt || {};
    var cv = document.createElement('canvas'), cx = cv.getContext('2d');
    cv.className = 'figur3d' + (opt.last ? ' last' : '');
    if (opt.tyst) cv.setAttribute('aria-hidden', 'true');
    else { cv.tabIndex = 0; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Figur i 3D. Dra eller använd piltangenterna för att vrida.'); }
    el.appendChild(cv);
    var yaw = opt.vinkel ? opt.vinkel[0] : 0.65, pitch = opt.vinkel ? opt.vinkel[1] : 0.4, drar = null, flytt = 0, raf = 0, R = omfang(f), dpr = Math.min(window.devicePixelRatio || 1, 2);
    function storlek() { var w = el.clientWidth || 400, h = opt.hojd || Math.round(Math.min(360, Math.max(240, w * 0.62))); cv.width = w * dpr; cv.height = h * dpr; cv.style.height = h + 'px'; }
    function P(p) { return projicera(p, yaw, pitch, Math.min(cv.width, cv.height) * (opt.skala || 0.36) / R, [cv.width / 2, cv.height / 2]); }
    function linje(a, b, farg, bredd, streck) { var p = P(a), q = P(b); cx.beginPath(); cx.setLineDash((streck || []).map(function (x) { return x * dpr; })); cx.moveTo(p[0], p[1]); cx.lineTo(q[0], q[1]); cx.strokeStyle = farg; cx.lineWidth = bredd * dpr; cx.stroke(); cx.setLineDash([]); }
    function text(p, t, farg) { cx.font = '600 ' + 15 * dpr + 'px "Public Sans", system-ui, sans-serif'; cx.fillStyle = farg; cx.fillText(ren(t), p[0] + 7 * dpr, p[1] - 6 * dpr); }
    function rita() {
      cx.clearRect(0, 0, cv.width, cv.height);
      var A = R * 1.25;
      if (f.axlar !== false) [[[A, 0, 0], 'x'], [[0, A, 0], 'y'], [[0, 0, A], 'z']].forEach(function (a) { linje([0, 0, 0], a[0], FARG.axel, 1.2, [4, 4]); var p = P(a[0]); cx.font = 13 * dpr + 'px "Public Sans", sans-serif'; cx.fillStyle = '#8A8A82'; cx.fillText(a[1], p[0] + 4 * dpr, p[1]); });
      var ordning = ['plan', 'linje', 'vektor', 'punkt'], vi = 0;
      ordning.forEach(function (typ) {
        (f.objekt || []).filter(function (o) { return o.typ === typ; }).forEach(function (o) {
          if (typ === 'plan') {
            var h = planHorn(o.normal, o.punkt, R * 0.95).map(P);
            cx.beginPath(); h.forEach(function (q, i) { if (i) cx.lineTo(q[0], q[1]); else cx.moveTo(q[0], q[1]); }); cx.closePath();
            cx.fillStyle = o.farg || FARG.plan[0]; cx.fill(); cx.strokeStyle = FARG.plan[1]; cx.lineWidth = 1.8 * dpr; cx.stroke();
            if (o.etikett) text(h[1], o.etikett, FARG.plan[1]);
          } else if (typ === 'linje') {
            var r = mul(norm(o.riktning), R * 1.3);
            linje(sub(o.punkt, r), add(o.punkt, r), o.farg || FARG.linje, 2);
            if (o.etikett) text(P(add(o.punkt, r)), o.etikett, o.farg || FARG.linje);
          } else if (typ === 'vektor') {
            var fr = o.fran || [0, 0, 0], farg = o.farg || FARG.vektor[vi++ % FARG.vektor.length], a = P(fr), b = P(o.till);
            linje(fr, o.till, farg, 3);
            var vin = Math.atan2(b[1] - a[1], b[0] - a[0]), s = 11 * dpr;
            cx.beginPath(); cx.moveTo(b[0], b[1]); cx.lineTo(b[0] - s * Math.cos(vin - 0.4), b[1] - s * Math.sin(vin - 0.4)); cx.lineTo(b[0] - s * Math.cos(vin + 0.4), b[1] - s * Math.sin(vin + 0.4)); cx.closePath(); cx.fillStyle = farg; cx.fill();
            if (o.etikett) text(b, o.etikett, farg);
          } else {
            var q = P(o.p); cx.beginPath(); cx.arc(q[0], q[1], 4 * dpr, 0, 7); cx.fillStyle = o.farg || FARG.punkt; cx.fill();
            if (o.etikett) text(q, o.etikett, o.farg || FARG.punkt);
          }
        });
      });
    }
    function stoppaVick() { if (raf) { cancelAnimationFrame(raf); raf = 0; el.classList.add('vriden'); } }
    if (!opt.last) {
      cv.addEventListener('pointerdown', function (e) { drar = [e.clientX, e.clientY]; flytt = 0; cv.setPointerCapture(e.pointerId); });
      cv.addEventListener('pointermove', function (e) {
        if (!drar) return;
        // Flyttas figuren i sidan under draget (vyn ritas om) tappas greppet om pekaren: ta det igen, eller släpp om knappen är uppe.
        if (!e.buttons) { drar = null; return; }
        if (!cv.hasPointerCapture(e.pointerId)) cv.setPointerCapture(e.pointerId);
        flytt += Math.abs(e.clientX - drar[0]) + Math.abs(e.clientY - drar[1]); if (flytt > 3) stoppaVick(); yaw += (e.clientX - drar[0]) * 0.01; pitch = Math.max(-1.45, Math.min(1.45, pitch + (e.clientY - drar[1]) * 0.01)); drar = [e.clientX, e.clientY]; rita();
      });
      cv.addEventListener('pointerup', function () { drar = null; });
      // Ett drag ska inte räknas som klick på det som omger figuren (figurvalet i uppstarten); ett rent klick gör det.
      cv.addEventListener('click', function (e) { if (flytt > 3) { e.stopPropagation(); e.preventDefault(); } });
      cv.addEventListener('keydown', function (e) {
        var d = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.12], ArrowDown: [0, 0.12] }[e.key];
        if (!d) return; e.preventDefault(); e.stopPropagation(); stoppaVick(); yaw += d[0]; pitch = Math.max(-1.45, Math.min(1.45, pitch + d[1])); rita();
      });
    }
    storlek(); rita();
    var lugn = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (opt.vicka && !opt.last && !lugn) {
      var bas = yaw, t0 = performance.now();
      (function steg(ts) { if (!cv.isConnected && ts - t0 > 1000) { raf = 0; return; } yaw = vickaYaw(bas, ts - t0); rita(); raf = requestAnimationFrame(steg); })(t0);
    }
    return function () { storlek(); rita(); };
  }

  var Figur3D = { vickaYaw: vickaYaw, planHorn: planHorn, projicera: projicera, omfang: omfang, ren: ren, montera: montera };
  if (typeof module !== 'undefined' && module.exports) module.exports = Figur3D; else root.Figur3D = Figur3D;
})(this);
