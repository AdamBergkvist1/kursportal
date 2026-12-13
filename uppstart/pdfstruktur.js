// Bokens bokmärken och tryckta sidnummer ur en PDF, med pdf-lib. Läses innan en stor bok delas,
// eftersom delarna inte får med bokmärken och sidetiketter. Samma form som bygg/bok.py läser:
//   bokmarken: [[nivå, titel, pdf-index]], sidnummer: [tryckt sidnummer per PDF-sida],
//   toppar: [[titel, pdf-index, överkant som andel av sidans höjd]] för mål med /XYZ-överkant (kort karta-b1x/03)
(function (root) {
  'use strict';

  function pdfStruktur(P, doc) {
    var N = P.PDFName, sidor = doc.getPages(), index = new Map();
    sidor.forEach(function (s, i) { index.set(s.ref.toString(), i); });
    var kat = doc.catalog;
    function las(x) { return x instanceof P.PDFRef ? doc.context.lookup(x) : x; }
    function text(x) { x = las(x); return x && x.decodeText ? x.decodeText() : x ? String(x) : ''; }
    // namngivna mål (hyperref): katalogens Names/Dests-träd eller den äldre Dests-ordboken
    var namn = null;
    function namnTrad(nod, ut) {
      nod = las(nod); if (!nod) return;
      var lista = las(nod.get(N.of('Names')));
      if (lista) for (var i = 0; i + 1 < lista.size(); i += 2) ut[text(lista.get(i))] = lista.get(i + 1);
      var barn = las(nod.get(N.of('Kids')));
      if (barn) for (var j = 0; j < barn.size(); j++) namnTrad(barn.get(j), ut);
    }
    function mal(d) {
      d = las(d);
      if (!d) return null;
      if (d instanceof P.PDFString || d instanceof P.PDFHexString || d instanceof P.PDFName) {
        if (!namn) {
          namn = {};
          var nn = las(kat.get(N.of('Names')));
          if (nn && nn.get(N.of('Dests'))) namnTrad(nn.get(N.of('Dests')), namn);
          var gamla = las(kat.get(N.of('Dests')));
          if (gamla && gamla.entries) gamla.entries().forEach(function (e) { namn[e[0].decodeText ? e[0].decodeText() : e[0].asString().replace(/^\//, '')] = e[1]; });
        }
        var nyckel = d instanceof P.PDFName ? d.asString().replace(/^\//, '') : d.decodeText();
        return mal(namn[nyckel]);
      }
      if (d instanceof P.PDFDict) return mal(d.get(N.of('D')));
      if (d instanceof P.PDFArray) {
        var r = d.get(0); if (!(r instanceof P.PDFRef && index.has(r.toString()))) return null;
        var i = index.get(r.toString()), typ = d.get(1), top = d.size() > 3 ? las(d.get(3)) : null;
        senasteTopp = null;
        if (typ instanceof P.PDFName && typ.asString() === '/XYZ' && top instanceof P.PDFNumber) {
          var box = sidor[i].getMediaBox();
          senasteTopp = Math.round(Math.min(1, Math.max(0, 1 - (top.asNumber() - box.y) / box.height)) * 10000) / 10000;
        }
        return i;
      }
      return null;
    }
    var bokmarken = [], toppar = [], senasteTopp = null;
    function ga(post, niva, varv) {
      while (post && varv.n++ < 5000) {
        var o = las(post);
        if (!o) break;
        senasteTopp = null;
        var sida = o.get(N.of('Dest')) ? mal(o.get(N.of('Dest'))) : o.get(N.of('A')) ? mal(o.get(N.of('A'))) : null;
        if (sida !== null) {
          bokmarken.push([niva, text(o.get(N.of('Title'))).trim(), sida]);
          if (senasteTopp !== null) toppar.push([text(o.get(N.of('Title'))).trim(), sida, senasteTopp]);
        }
        if (o.get(N.of('First'))) ga(o.get(N.of('First')), niva + 1, varv);
        post = o.get(N.of('Next'));
      }
    }
    var outl = las(kat.get(N.of('Outlines')));
    if (outl && outl.get(N.of('First'))) ga(outl.get(N.of('First')), 0, { n: 0 });
    // sidetiketter (talträdet PageLabels): bara rena siffror räknas, annars sidans ordning
    var antal = sidor.length, sidnummer = [], intervall = [];
    function talTrad(nod) {
      nod = las(nod); if (!nod) return;
      var nums = las(nod.get(N.of('Nums')));
      if (nums) for (var i = 0; i + 1 < nums.size(); i += 2) intervall.push([las(nums.get(i)).asNumber(), las(nums.get(i + 1))]);
      var barn = las(nod.get(N.of('Kids')));
      if (barn) for (var j = 0; j < barn.size(); j++) talTrad(barn.get(j));
    }
    talTrad(kat.get(N.of('PageLabels')));
    intervall.sort(function (a, b) { return a[0] - b[0]; });
    for (var i = 0; i < antal; i++) {
      var iv = null;
      intervall.forEach(function (x) { if (x[0] <= i) iv = x; });
      var nr = i + 1;
      if (iv) {
        var stil = iv[1].get(N.of('S')), pre = iv[1].get(N.of('P')), st = iv[1].get(N.of('St'));
        var arDecimal = stil && stil.asString() === '/D' && !(pre && text(pre));
        if (arDecimal) nr = (st ? las(st).asNumber() : 1) + (i - iv[0]);
      }
      sidnummer.push(nr);
    }
    return { bokmarken: bokmarken, sidnummer: sidnummer, toppar: toppar };
  }

  var PdfStruktur = { pdfStruktur: pdfStruktur };
  if (typeof module !== 'undefined' && module.exports) module.exports = PdfStruktur; else root.PdfStruktur = PdfStruktur;
})(this);
