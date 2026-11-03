// Bokens bokmärken och tryckta sidnummer ur en PDF, med pdf-lib. Läses innan en stor bok delas,
// eftersom delarna inte får med bokmärken och sidetiketter. Samma form som bygg/bok.py läser:
//   bokmarken: [[nivå, titel, pdf-index]], sidnummer: [tryckt sidnummer per PDF-sida]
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
      if (d instanceof P.PDFArray) { var r = d.get(0); return r instanceof P.PDFRef && index.has(r.toString()) ? index.get(r.toString()) : null; }
      return null;
    }
    var bokmarken = [];
    function ga(post, niva, varv) {
      while (post && varv.n++ < 5000) {
        var o = las(post);
        if (!o) break;
        var sida = o.get(N.of('Dest')) ? mal(o.get(N.of('Dest'))) : o.get(N.of('A')) ? mal(o.get(N.of('A'))) : null;
        if (sida !== null) bokmarken.push([niva, text(o.get(N.of('Title'))).trim(), sida]);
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
    return { bokmarken: bokmarken, sidnummer: sidnummer };
  }

  var PdfStruktur = { pdfStruktur: pdfStruktur };
  if (typeof module !== 'undefined' && module.exports) module.exports = PdfStruktur; else root.PdfStruktur = PdfStruktur;
})(this);
