// Smuggelprovet (säkerhet 2026-12-22): lägger HTML, skriptlänkar och skadliga figurer i vart och ett av kursdatans fält
// och öppnar alla vyer. Inget får bli element eller länkar i sidan. Nya fält i testkursen provas av sig själva.
// Körs: node tests/ui/smuggel.js portal <utmapp> | node tests/ui/smuggel.js uppstart <utmapp>   (NODE_PATH som de andra)
const { chromium } = require('playwright'); const path = require('path'), fs = require('fs');
const H = require('./hjalp');
const which = process.argv[2], UT = path.resolve(process.argv[3] || (which === 'portal' ? 'dist' : 'dist-uppstart'));
const FIGURER = ['<svg viewBox="0 0 9 9" xmlns="http://www.w3.org/2000/svg" onload="window.__kord=1"><script>window.__kord=1</script><path d="M0 0" onclick="x"/><foreignObject><xss-m xmlns="http://www.w3.org/1999/xhtml"/></foreignObject><a href="javascript:x"><text>a</text></a></svg>',
  '<svg viewBox="0 0 9 9"><style>*{fill:url(https://x.test/a)}</style><image href="https://x.test/a"/><title>&lt;/title&gt;&lt;img src=x onerror=window.__kord=1&gt;</title><text>&lt;xss-m&gt;</text></svg>', '<img src=x onerror="window.__kord=1">', '<svg><xss-m>'];
const P='"\'><xss-m>';
// samla nyckelvagar
function vagar(o,p,ut){ if(Array.isArray(o)) o.forEach(x=>vagar(x,p+'[]',ut)); else if(o&&typeof o==='object'){const idkeys=/(uppgifter|sidbilder|avsnitt|bild|datum)$/.test(p); Object.keys(o).forEach(k=>vagar(o[k],p+'.'+(idkeys&&/\d/.test(k)?'*':k),ut));} else ut.add(p); return ut; }
function mut(o,p,mal,f){ if(Array.isArray(o)) return o.map(x=>mut(x,p+'[]',mal,f)); if(o&&typeof o==='object'){const idkeys=/(uppgifter|sidbilder|avsnitt|bild|datum)$/.test(p); const r={}; for(const k in o) r[k]=mut(o[k],p+'.'+(idkeys&&/\d/.test(k)?'*':k),mal,f); return r;} return p===mal?f(o):o; }
const kolla=()=>{const u=[];if(window.__kord)u.push('KORD: skript kördes');const o=document.querySelector('figure script,figure foreignObject,figure style,figure image,figure a,figure img,figure [onload],figure [onclick]');if(o)u.push('FIGUR: '+o.outerHTML.slice(0,160));if(document.querySelector('xss-m'))u.push('HTML: '+document.querySelector('xss-m').parentElement.outerHTML.slice(0,160));document.querySelectorAll('[href]').forEach(e=>{for(const a of ['href','src']){const v=(e.getAttribute(a)||'').trim();if(/^javascript:/i.test(v))u.push('JS-lank: '+e.outerHTML.slice(0,160));}});return u;};
(async()=>{
 const b=await chromium.launch(); const rapp={}, kras={};
 let jobb=[], ut, html;
 if(which==='portal'){ ut=UT; html=fs.readFileSync(ut+'/index.html','utf8');
  const m=html.match(/<script[^>]*id="kursdata"[^>]*>([\s\S]*?)<\/script>/); const D=JSON.parse(m[1]);
  D.karna.metoder[0].figur=D.karna.metoder[0].figur||'<svg viewBox="0 0 1 1"></svg>';
  [...vagar(D,'D',new Set())].forEach(v=>{ jobb.push([v+' (tillagg)',D,v,x=>typeof x==='string'?x+P:P]); jobb.push([v+' (js)',D,v,()=>'javascript:alert(1)']); });
  FIGURER.forEach((x,i)=>jobb.push(['figur '+(i+1),D,'D.karna.metoder[].figur',()=>x]));
  // nycklarna är också innehåll: uppgifternas nummer, sidnumren och avsnitten
  const nyckel=(namn,g)=>{const D3=JSON.parse(JSON.stringify(D));const o=g(D3),k=Object.keys(o)[0];o[k+P]=o[k];jobb.push(['nyckel '+namn,D3,'-',x=>x]);};
  nyckel('uppgifter',d=>d.uppgifter);nyckel('sidbilder',d=>d.struktur.sidbilder);if(D.kurstext&&D.kurstext.avsnitt)nyckel('kurstext',d=>d.kurstext.avsnitt);
  console.log('prov',jobb.length);
  const ko=jobb.slice(); 
  await Promise.all([1,2,3,4,5,6,7,8].map(async()=>{ const c=await b.newContext(); const pg=await c.newPage(); let fel=[]; pg.on('pageerror',e=>fel.push(String(e).slice(0,100)));
   await pg.route('**/*',r=>{const u=r.request().url(); if(u.startsWith('http://x.test/index')) return r.fulfill({contentType:'text/html',body:pg.__h}); return r.fulfill({status:404,body:''});});
   while(ko.length){const [namn,D0,v,f]=ko.shift(); fel=[]; const D2=mut(D0,'D',v,f);
    const h=html.replace(m[1],()=>JSON.stringify(D2).replace(/</g,'\\u003c')); pg.__h=H.skal(h,H.latsas('Svar '+P+' $x$'));
    await pg.goto('http://x.test/index'); let vy=[]; try{vy=H.vyer(D2)}catch(e){}; if(H.vyer(D0).join()!==vy.join()) vy=vy.concat(H.vyer(D0));
    const res=await pg.evaluate(async({vy,k})=>{const kolla=eval('('+k+')');const r=[];const w=ms=>new Promise(s=>setTimeout(s,ms));await w(40);for(const x of [...new Set(vy)]){location.hash=x;await w(12);kolla().forEach(u=>r.push([x,u]));for(const n of ['aflik','flik'])for(let i=1;i<document.querySelectorAll('[data-'+n+']').length;i++){document.querySelectorAll('[data-'+n+']')[i].click();kolla().forEach(u=>r.push([x+' flik '+i,u]));}}
      location.hash='#sok';await w(15);const s=document.getElementById('sokfalt');if(s)for(const q of ['a','e','1']){s.value=q;s.dispatchEvent(new Event('input',{bubbles:true}));await w(8);kolla().forEach(u=>r.push(['#sok',u]));}return r;},{vy,k:kolla.toString()}).catch(e=>[['krasch',String(e).slice(0,100)]]);
    res.forEach(([x,u])=>{ if(x==='krasch') kras[namn]=u; else (rapp[namn]=rapp[namn]||{})[u]=x;}); if(fel.length) kras[namn]=fel[0];
   }})); }
 else { ut=UT; html=fs.readFileSync(ut+'/index.html','utf8'); const nu=new Date().toISOString();
  const kurs={namn:'A',kod:'B',skapad:nu,uppdaterad:nu,tentadatum:'2027-01-10',steg:'info',termin:'VT',figur:'3d',filer:[{id:'a1',namn:'tenta.pdf',typ:'tentor',steg:'tentor',storlek:10,sidor:3}],tentor:{filer:[{id:'a1',namn:'t 2024-01-02.pdf',storlek:10,sidor:3,url:'/_blob/a1'}],text:'x'},bok:{filer:[{id:'a2',namn:'b.pdf',storlek:10,sidor:3,del:'1'}],text:'x'},videor:{lankar:['https://youtu.be/dQw4w9WgXcQ'],text:'x'},installningar:{figur:'3d',videosok:true},info:{text:'x',filer:[]}};
  const by=(st)=>({status:st,del:'grund',kapitel:['2'],startad:nu,uppdaterad:nu,ordning:['motor','hamta'],steg:{motor:{lage:'klar',text:'t'},hamta:{lage:'fel',text:'u'}},logg:[{t:nu,text:'l'}],portal:'https://claude.ai/artifact/p',fel:'fel',sammanfattning:'s',delar:{klar:false,kapitel:[1,3],tentor:[1,2],blad:[0,1],kapitel_lista:[{nr:'1',klar:true},{nr:'2',klar:false}]},ko_portal:[{typ:'kapitel',nr:'2'}],videoforslag:{kapitel:'1',antal:3}});
  for(const st of ['klar','kör','fel']){const D={kurser:kurs,bygg:by(st),byggko:{poster:[{typ:'kapitel',nr:'2'}]}}; [...vagar(D,'D',new Set())].forEach(v=>{jobb.push([st+' '+v+' (tillagg)',D,v,x=>typeof x==='string'?x+P:P]);jobb.push([st+' '+v+' (js)',D,v,()=>'javascript:alert(1)']);});}
  console.log('prov',jobb.length); const ko=jobb.slice();
  await Promise.all([1,2,3,4,5,6,7,8].map(async()=>{const c=await b.newContext();const pg=await c.newPage();let fel=[];pg.on('pageerror',e=>fel.push(String(e).slice(0,100)));
   await pg.route('**/*',r=>r.request().url().startsWith('http://x.test/index')?r.fulfill({contentType:'text/html',body:H.skal(html,H.latsas())}):r.fulfill({status:404,body:''}));
   while(ko.length){const [namn,D0,v,f]=ko.shift();fel=[];const D2=mut(D0,'D',v,f);
    await pg.goto('http://x.test/index');await pg.evaluate(()=>{sessionStorage.clear()});
    await pg.evaluate((d)=>{sessionStorage.setItem('__lager',JSON.stringify({'installning/bygg':{trigger:'t',sida:'https://claude.ai/artifact/s',motor:'https://claude.ai/artifact/m'},'kurser/k1':d.kurser,'bygg/k1':d.bygg,'byggko/k1':d.byggko}))},D2);
    await pg.goto('http://x.test/index#k-k1');await pg.reload();
    const res=await pg.evaluate(async({k})=>{const kolla=eval('('+k+')');const r=[];const w=ms=>new Promise(s=>setTimeout(s,ms));await w(60);for(const x of ['#','#k-k1','#k-k1/tentor','#k-k1/bok','#k-k1/videor','#k-k1/info','#k-k1/klart']){location.hash=x;await w(25);document.querySelectorAll('[data-kdel]:not([aria-expanded=true]),[data-meny],[data-omoppna]').forEach(e=>e.click());await w(25);kolla().forEach(u=>r.push([x,u]));}return r;},{k:kolla.toString()}).catch(e=>[['krasch',String(e).slice(0,100)]]);
    res.forEach(([x,u])=>{if(x==='krasch')kras[namn]=u;else(rapp[namn]=rapp[namn]||{})[u]=x;}); if(fel.length)kras[namn]=fel[0];}})); }
 for(const k in rapp){console.log('FEL:',k); Object.entries(rapp[k]).slice(0,2).forEach(([u,x])=>console.log('   ',x,u));}
 for(const k in kras) console.log('SIDFEL:',k,kras[k]);
 const n=Object.keys(rapp).length+Object.keys(kras).length; console.log(n?n+' fel':'ok, 0 fel');
 await b.close(); process.exit(n?1:0);
})();
