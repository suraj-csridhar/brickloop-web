// Homes page: how much of the screen the pinned bars take while the list scrolls, at phone, tablet and laptop sizes.
// Usage: serve the repo (python3 -m http.server 8765), then node tests/browser/homes-scroll.mjs <screenshot folder>
// Needs puppeteer. The database is not asked: config.js is replaced with previewOnly, so the bundled sample homes show.
import puppeteer from 'puppeteer';
import fs from 'fs';
const out = process.argv[2] || '/tmp/shots/before';
const sizes = [[390,844,'390',true],[430,932,'430',true],[844,390,'390land',true],[768,1024,'768',true],[1280,720,'1280x720',false],[1440,900,'1440',false]];
const b = await puppeteer.launch({headless:'shell', args:['--no-sandbox']});
fs.mkdirSync(out,{recursive:true});
const rows=[];
for (const [w,h,n,mob] of sizes) {
  const p = await b.newPage();
  await p.setViewport({width:w,height:h,deviceScaleFactor:mob?2:1,isMobile:mob,hasTouch:mob});
  await p.setRequestInterception(true);
  p.on('request', r => { const u=r.url(); if (u.includes('supabase.co')||u.includes('jsdelivr')||u.includes('esm.sh')) return r.abort(); if (/\/config\.js/.test(u)) return r.respond({status:200, contentType:'application/javascript', body:"window.BL_CONFIG={previewOnly:true,analytics:false,consentVersion:'x',url:'https://example.invalid',key:'x'};"}); r.continue(); });
  p.on('pageerror', e=>console.log('ERR',n,e.message));
  await p.goto('http://localhost:8765/#/homes',{waitUntil:'networkidle2',timeout:30000}).catch(e=>console.log('goto',e.message));
  await new Promise(r=>setTimeout(r,1200));
  const top = await p.evaluate(()=>Math.round(document.querySelector('#hres').getBoundingClientRect().top+scrollY));
  await p.screenshot({path:`${out}/homes-${n}-top.png`});
  const measures=[];
  for (const [label, dir] of [['down',1],['up',-1]]) {
    const r = await p.evaluate(async (dir) => {
      const hres = document.querySelector('#hres');
      const y0 = hres.getBoundingClientRect().top + scrollY;
      const mid = y0 + Math.min(hres.offsetHeight*0.4, 900);
      // scroll in steps so scroll-direction logic sees real scrolling
      const target = dir>0 ? mid : mid - 300;
      const start = dir>0 ? mid - 600 : mid;
      window.scrollTo(0, start); await new Promise(r=>setTimeout(r,250));
      for (let i=1;i<=6;i++){ window.scrollTo(0, start + (target-start)*i/6); await new Promise(r=>setTimeout(r,60)); }
      await new Promise(r=>setTimeout(r,500));
      const bands=[]; const info=[];
      for (const el of document.querySelectorAll('body *')) {
        const cs = getComputedStyle(el);
        if ((cs.position==='sticky'||cs.position==='fixed') && cs.display!=='none' && cs.visibility!=='hidden' && +cs.opacity>0.05) {
          const b = el.getBoundingClientRect();
          // a sticky element counts only when it is actually stuck (not scrolling in flow)
          if (b.height>0 && b.bottom>0 && b.top<innerHeight && b.width>innerWidth*0.5) { bands.push([Math.max(0,b.top),Math.min(innerHeight,b.bottom)]); info.push((el.className||el.tagName)+':'+Math.round(b.top)+'-'+Math.round(b.bottom)); }
        }
      }
      bands.sort((a,b)=>a[0]-b[0]); let covered=0, cur=null;
      for (const bd of bands){ if(!cur||bd[0]>cur[1]){ if(cur) covered+=cur[1]-cur[0]; cur=[...bd]; } else cur[1]=Math.max(cur[1],bd[1]); }
      if(cur) covered+=cur[1]-cur[0];
      return {covered:Math.round(covered), pctHeader:Math.round(1000*covered/innerHeight)/10, pctHomes:Math.round(1000*(innerHeight-covered)/innerHeight)/10, info};
    }, dir);
    await p.screenshot({path:`${out}/homes-${n}-scroll-${label}.png`});
    measures.push([label,r]);
  }
  rows.push({size:`${w}x${h}`, listStartsAt: top, listStartsScreens: +(top/h).toFixed(2), ...Object.fromEntries(measures.map(([l,r])=>[l, `${r.pctHomes}% homes (${r.covered}px bars: ${r.info.join(', ')})`]))});
  await p.close();
}
console.log(JSON.stringify(rows,null,1));
await b.close();
