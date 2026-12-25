// Browser test: every level at desktop and phone widths, plain-word commands, settings and Claude (with a stand-in).
// node t_ui.js [folder for screenshots]   (run sh build2.sh first)
const{chromium}=require('playwright'),path=require('path');const OUT=process.argv[2]||'/tmp/shots';require('fs').mkdirSync(OUT,{recursive:true});
const er=[];(async()=>{const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist']});const bad=[];
 const check=(name,v)=>{console.log((v?'ok   ':'FAIL ')+name);if(!v)bad.push(name)};
 const url='file://'+path.join(__dirname,'index.html');
 const open=async o=>{const p=await b.newPage(o);p.on('pageerror',e=>er.push(e.stack.slice(0,500)));p.on('console',m=>{if(m.type()==='error'&&!/ERR_|Failed to load/.test(m.text()))er.push('C '+m.text().slice(0,300))});
  await p.addInitScript(()=>{try{if(!localStorage.getItem('world'))localStorage.setItem('world','test')}catch(e){}window.claude={use:async()=>{const f=()=>{};f.json=async q=>{window.__asked=q;return{actions:[{do:'set_speed',kmh:30},{do:'pull_over'},{do:'explode'},{do:'go_to',place:'<img src=x onerror=alert(1)>'}]}};return f}}});
  await p.goto(url);await p.waitForFunction(()=>window.__lab&&document.getElementById('load').hidden,null,{timeout:180000});await p.waitForTimeout(1500);return p};
 const txt=async(p,s)=>(await p.innerText(s)).replace(/\n+/g,' | ').slice(0,600);
 const followOne=p=>p.evaluate(()=>{const L=__lab,m=L.meso;const id=[...m.cState].findIndex((s,i)=>s===1&&m.vtype[i]===0&&m.cHome[i]===0&&L.W.ecity[m.cEdge[i]]===0&&L.W.zoneCity[m.cDest[i]]!==0);L.setFocus({m:id,c:null});document.querySelector('#tabs [data-t=car]').click()});
 // open every "More", so that everything behind one is checked too
 const openAll=p=>p.evaluate(()=>document.querySelectorAll('details').forEach(d=>d.open=true));
 const tab=async(p,t)=>{await p.click(`#tabs [data-t=${t}]`);await openAll(p)},part=async(p,l,x)=>{await p.click(`#v-${l} .parts [data-part=${x}]`);await p.waitForTimeout(400);await openAll(p)};
 // every "i": shown by pointer, keyboard or tap, described for screen readers, on screen, closed by Escape
 const tips=async(p,tag,touch)=>{const sel='.tipb:visible',n=await p.locator(sel).count();check(tag+' has tips '+n,n>0);let off=0,bare=0;
  for(let i=0;i<Math.min(n,6);i++){const t=p.locator(sel).nth(i);await t.scrollIntoViewIfNeeded();await p.waitForTimeout(100);if(touch)await t.tap();else await t.focus().then(()=>p.keyboard.press('Shift+Tab')).then(()=>p.keyboard.press('Tab'));await p.waitForTimeout(150);
   const r=await t.evaluate(b=>{const x=document.getElementById('tipbox'),q=x.getBoundingClientRect(),d=document.getElementById(b.getAttribute('aria-describedby'));return{on:!x.hidden&&x.textContent===d?.textContent,in:q.left>=0&&q.top>=0&&q.right<=innerWidth&&q.bottom<=innerHeight}});
   if(!r.on)bare++;if(!r.in)off++;await p.keyboard.press('Escape');if(await p.isVisible('#tipbox'))bare++}
  check(tag+' tips open, match and close',!bare);check(tag+' tips stay on screen',!off);
  if(!touch){const t=p.locator(sel).first();await t.scrollIntoViewIfNeeded();await t.hover();await p.waitForTimeout(200);check(tag+' tip on hover',await p.isVisible('#tipbox'));await p.mouse.move(700,400);await p.waitForTimeout(400);check(tag+' tip leaves with the pointer',!(await p.isVisible('#tipbox')))}
  else{const t=p.locator(sel).first();await t.tap();await t.tap();check(tag+' second tap closes a tip',!(await p.isVisible('#tipbox')))}};
 const wide=async(p,n)=>{const r=await p.evaluate(()=>{const a=document.querySelector('aside');return Math.max(document.documentElement.scrollWidth-innerWidth,a.scrollWidth-a.clientWidth)});check(n+' no sideways scroll '+r,r<=0)};
 const talk=async(p,l,t)=>{await p.fill('#in-'+l,t);await p.press('#in-'+l,'Enter');await p.waitForTimeout(700);return txt(p,`#say-${l} output`)};
 const shot=async(p,n)=>{await p.waitForTimeout(900);await p.screenshot({path:OUT+'/'+n+'.png'})};
 // small targets and sideways scroll
 const audit=async(p,n)=>{const r=await p.evaluate(()=>{const small=[...document.querySelectorAll('button,select,input:not([type=checkbox])')].filter(e=>e.offsetParent&&!e.closest('.mv')&&(e.getBoundingClientRect().height<43.5||e.getBoundingClientRect().width<43.5)).map(e=>(e.id||e.textContent).slice(0,30)+' '+Math.round(e.getBoundingClientRect().width)+'x'+Math.round(e.getBoundingClientRect().height));const a=document.querySelector('aside');return{small:small.slice(0,8),wide:document.documentElement.scrollWidth-innerWidth,aside:a.scrollWidth-a.clientWidth}});check(n+' 44px targets '+r.small.join('; '),!r.small.length);check(n+' no sideways scroll',r.wide<=0&&r.aside<=0)};

 for(const[tag,o]of[['d',{viewport:{width:1280,height:800}}],['m',{viewport:{width:400,height:800},colorScheme:'dark'}]]){
  const p=await open(tag==='m'?{...o,hasTouch:true}:o);await shot(p,tag+'0plan');await audit(p,tag+' plan');
  await p.click('[data-x="20"]');await followOne(p);await p.waitForTimeout(3000);
  console.log(' ',await txt(p,'#v-car'));await shot(p,tag+'1car');await audit(p,tag+' car now');
  let r=await talk(p,'car','slow down and stop at the side');console.log(' ',r);check(tag+' two commands understood',/Slowing to .*then stopping at the side/i.test(r));
  await p.click('#say-car .un');r=await txt(p,'#say-car output');check(tag+' undo',/Undone/.test(r));
  r=await talk(p,'car','follow with a wider gap');check(tag+' wider gap',/wider gap/.test(r));
  r=await talk(p,'car','go to the station');console.log(' ',r);check(tag+' go to place',/Heading to/.test(r));
  r=await talk(p,'car','move somewhere quiet');console.log(' ',r);check(tag+' claude answer checked',/Slowing to 30|Setting speed to 30/.test(r)&&!(await p.$('#say-car img')));
  await part(p,'car','act');await shot(p,tag+'2caract');await audit(p,tag+' car actions');
  await part(p,'car','set');await shot(p,tag+'3carset');await audit(p,tag+' car settings');await tips(p,tag,tag==='m');
  const has=await p.$('#s-car-headway');check(tag+' car settings listed',!!has);
  if(has){await p.fill('#s-car-headway','1.2');await p.waitForTimeout(500);const row='#set-car .set[data-id=headway]';check(tag+' own setting shown',/Set here/.test(await txt(p,row)));await p.click(row+' .from button');check(tag+' reset',!/Set here/.test(await txt(p,row)))}
  await shot(p,tag+'3carset');
  await part(p,'car','now');r=await talk(p,'car','go on');await p.waitForFunction(()=>{const c=__lab.focus&&__lab.focus.c;return c&&!c.parked},null,{timeout:90000}).catch(()=>console.log('   still at the side'));await tab(p,'bubble');await p.waitForTimeout(3000);console.log(' ',await txt(p,'#v-bubble'));await shot(p,tag+'4bubble');await audit(p,tag+' bubble');
  const n=await p.$$eval('#bmem .mem',l=>l.length);check(tag+' bubble members '+n,n>0);
  if(n){const was=await txt(p,'#bhead');await p.evaluate(()=>document.querySelector('#bmem .mem').click());await p.waitForTimeout(1200);check(tag+' follow a member',was!==await txt(p,'#bhead'))}
  await followOne(p);await p.waitForTimeout(1500);await p.click('#crumbs [data-k=road]');await p.waitForTimeout(1500);console.log(' ',await txt(p,'#v-road'));await shot(p,tag+'5road');await audit(p,tag+' road now');
  r=await talk(p,'road','close this road');check(tag+' close road',/Closing/.test(r));await p.waitForTimeout(500);check(tag+' closure listed',/Road closed/.test(await txt(p,'#rhaz')));
  r=await talk(p,'road','open it');check(tag+' open road',/Opened/.test(r));
  // closing a one-way road must not stop the clock
  await p.evaluate(()=>{const V=__lab.H.V;__lab.selectRoad((i=>i>=0?i:V.edges.findIndex(e=>e.rev<0))(V.edges.findIndex(e=>e.rev<0&&__lab.H.sim.active.has(e.id))),undefined,true)});await p.waitForTimeout(500);await talk(p,'road','close this road');const f0=await p.evaluate(()=>[__lab.perf.frames,__lab.meso.t]);await p.waitForTimeout(2500);check(tag+' clock runs with a one-way road closed',await p.evaluate(f=>__lab.perf.frames>f[0]&&__lab.meso.t>f[1],f0));await talk(p,'road','open it');
  r=await talk(p,'road','set the limit to 30');console.log(' ',r);await p.waitForTimeout(500);check(tag+' limit shown',/Speed limit \| 30 km/.test(await txt(p,'#rnowbox')));r=await talk(p,'road','normal limit');
  await part(p,'road','act');await shot(p,tag+'6roadact');await audit(p,tag+' road actions');await part(p,'road','now');
  // tap a road on the map
  await tab(p,'city');await p.click('#cpick [data-c="0"]');await p.waitForTimeout(1500);
  r=await talk(p,'city','busy traffic in Uljhan');check(tag+' city command',/busy traffic in Uljhan/i.test(r));
  await part(p,'city','set');await p.fill('#s-city-hear','150');await p.waitForTimeout(600);check(tag+' changed list',/Rekhapur/.test(await txt(p,'#changed')));await p.evaluate(()=>document.querySelector('#changedbox').scrollIntoView());await shot(p,tag+'13changed');await p.click('#clearset');await p.waitForTimeout(600);check(tag+' undo all',!(await p.isVisible('#changedbox')));await part(p,'city','now');
  await p.click('#cpick [data-c=all]');if(tag==='d'){await p.click('#dwide');await openAll(p)}await p.waitForTimeout(6000);console.log(' ',await txt(p,'#dash'));await shot(p,tag+'7city');await audit(p,tag+' city now');
  console.log('DASH update ms',await p.evaluate(()=>{const t=performance.now();document.querySelector('#dash [data-r=period]').dispatchEvent(new Event('change'));return Math.round(performance.now()-t)}));
  if(tag==='d'){check('wide dashboard open',await p.isVisible('#wide'));await p.evaluate(()=>document.querySelector('#widebody').scrollTop=620);await shot(p,'d8dash');await p.evaluate(()=>document.querySelector('#widebody').scrollTop=9000);await shot(p,'d9dash');
   await p.click('#dash [data-a=city] >> nth=0');await p.waitForTimeout(800);check('city picked in dashboard',await p.evaluate(()=>__lab.sel.city!=='all'));await p.click('#cpick [data-c=all]')}
  else{await p.evaluate(()=>document.querySelector('#dash [data-r=cities]').scrollIntoView({block:'center'}));await shot(p,'m8dash')}
  await part(p,'city','set');await shot(p,tag+'10cityset');await audit(p,tag+' city settings');
  await part(p,'city','act');await audit(p,tag+' city actions');await part(p,'city','now');
  // tapping: zoomed out picks a city, zoomed in picks a road
  await tab(p,'plan');await p.click('#go');await p.waitForTimeout(2000);console.log(' ',await txt(p,'#v-car'));check(tag+' own trip on Car',await p.isVisible('#trip'));await shot(p,tag+'11own');
  r=await talk(p,'car','40 km/h');check(tag+' own car speed',/40 km\/h/.test(r));
  await tab(p,'ride');await p.click('#rfind');await p.waitForTimeout(3000);check(tag+' rides',(await txt(p,'#rtaxi')).length>5);
  await tab(p,'car');await part(p,'car','act');await p.click('#crec');await p.waitForTimeout(8000);await p.click('#crec');const rp=await p.waitForSelector('#rp',{state:'visible',timeout:30000}).then(()=>true,()=>false);check(tag+' replay opens',rp);if(!rp)console.log('  ',await txt(p,'#log'),await txt(p,'#v-car'),await p.evaluate(()=>JSON.stringify([__lab.Rec.recording,__lab.perf])));await shot(p,tag+'12replay');if(rp)await p.click('#rpx');
  await p.click('#fit');await tab(p,'road');await p.waitForTimeout(1500);
  const box=await p.locator('#gl').boundingBox();const pt=await p.evaluate(()=>{const c=__lab.W.cities[1];const s=__lab.R.toScreen(c.x,c.y);return[s.x,s.y]});
  await p.mouse.click(box.x+pt[0],box.y+pt[1]);await p.waitForTimeout(800);check(tag+' tap a city',await p.evaluate(()=>__lab.sel.tab==='city'&&__lab.sel.city===1));
  console.log('PERF',JSON.stringify(await p.evaluate(()=>__lab.perf)));await p.close()}
 // the phone sheet: three heights, by button, keys and drag, always leaving some map
 const s_=await open({viewport:{width:400,height:800},hasTouch:true});
 const hs=()=>s_.evaluate(()=>[document.getElementById('app').dataset.sheet,document.querySelector('aside').offsetHeight,document.getElementById('map').offsetHeight]);
 let h=await hs();check('sheet starts at half '+h,h[0]==='half');await s_.click('#grab');h=await hs();check('sheet full by button, map still seen '+h,h[0]==='full'&&h[2]>=120);await shot(s_,'sheet-full');
 await s_.click('#grab');h=await hs();check('sheet peek '+h,h[0]==='peek'&&h[1]<=152);await shot(s_,'sheet-peek');await s_.press('#grab','ArrowUp');check('sheet arrow key',(await hs())[0]==='half');
 const g_=await s_.locator('#grab').boundingBox();await s_.mouse.move(200,g_.y+10);await s_.mouse.down();await s_.mouse.move(200,80,{steps:5});await s_.mouse.up();check('sheet drag up',(await hs())[0]==='full');
 await s_.close();
 for(const width of[360,400,720,1280]){const p=await open({viewport:{width,height:800}});await wide(p,width+' trip');await followOne(p);await p.waitForTimeout(800);
  for(const[t,parts]of[['car',['now','act','set']],['bubble',['now','act','set']],['road',['now','act','set']],['city',['now','act','set']],['ride',[]],['replay',[]],['plan',[]]]){if(t==='road')await p.click('#crumbs [data-k=road]').catch(()=>tab(p,t));else await tab(p,t);await p.waitForTimeout(500);await openAll(p);
   for(const x of parts){await p.evaluate(a=>document.querySelector(`#v-${a[0]} .parts [data-part=${a[1]}]`).click(),[t,x]);await p.waitForTimeout(500);await openAll(p);await wide(p,width+' '+t+' '+x)}if(!parts.length)await wide(p,width+' '+t)}
  await p.close()}
 const q=await open({viewport:{width:720,height:800}});await followOne(q);await q.waitForTimeout(2000);await part(q,'car','set');await shot(q,'s1');await audit(q,'720');await tab(q,'city');await part(q,'city','set');await shot(q,'s2');
 console.log('ERRORS',er.length,[...new Set(er)].slice(0,6));console.log('FAILED',bad.length,bad);await b.close()})().catch(e=>{console.log('TEST STOP',e.message.slice(0,800),[...new Set(er)].slice(0,5));process.exit(1)});
