// Browser test: every level at desktop and phone widths, plain-word commands, settings (with a stand-in layer list) and Claude (with a stand-in).
// node t_ui.js [folder for screenshots]   (run sh build2.sh first)
const{chromium}=require('playwright'),path=require('path');const OUT=process.argv[2]||'/tmp/shots';require('fs').mkdirSync(OUT,{recursive:true});
// stands in for layers.js in this test only; skipped when the page was built with the real one
const STUB=()=>{const S={car:new Map(),bubble:new Map(),road:new Map(),city:new Map()},k=x=>x&&typeof x==='object'?JSON.stringify([x.m,x.edge,x.node]):String(x);
 const def={headway:.6,hear:250,speed:1,aeb:false,junction:'agree'};
 const get=(l,key)=>S[l].get(k(key))||{};
 window.Layers={attach:H=>({SETTINGS:[{id:'headway',name:'Gap behind a car it hears',help:'Seconds behind the car in front.',unit:'s',type:'range',min:.3,max:2,step:.1,levels:['car','bubble','road','city']},
   {id:'hear',name:'Radio range',help:'How far messages carry.',unit:'m',type:'range',min:0,max:500,step:25,levels:['car','bubble','road','city']},
   {id:'speed',name:'Speed limit',help:'Share of the posted limit.',unit:'',type:'range',min:.3,max:1.3,step:.05,levels:['car','road','city']},
   {id:'aeb',name:'Automatic emergency braking',help:'',unit:'',type:'switch',levels:['car','bubble','road','city']},
   {id:'junction',name:'Who decides who crosses first',help:'',unit:'',type:'choice',options:['agree','box','signals'],levels:['road','city']}],
  own:get,effective:(l,key)=>Object.fromEntries(Object.entries(def).map(([id,v])=>{const o=get(l,key)[id];return[id,o!==undefined?{value:o,from:l}:{value:v,from:'default'}]})),
  set(l,key,p){const o={...get(l,key)};for(const[i,v]of Object.entries(p)){if(v===null)delete o[i];else o[i]=v}S[l].set(k(key),o)},clear(l,key){S[l].delete(k(key))},changed:()=>[]})}};
(async()=>{const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist']});const er=[],bad=[];
 const check=(name,v)=>{console.log((v?'ok   ':'FAIL ')+name);if(!v)bad.push(name)};
 const url='file://'+path.join(__dirname,'index.html');
 const open=async(o,stub=true)=>{const p=await b.newPage(o);p.on('pageerror',e=>er.push(e.stack.slice(0,500)));p.on('console',m=>{if(m.type()==='error'&&!/ERR_|Failed to load/.test(m.text()))er.push('C '+m.text().slice(0,300))});
  if(stub)await p.addInitScript(STUB);
  await p.addInitScript(()=>{window.claude={use:async()=>{const f=()=>{};f.json=async q=>{window.__asked=q;return{actions:[{do:'set_speed',kmh:30},{do:'pull_over'},{do:'explode'},{do:'go_to',place:'<img src=x onerror=alert(1)>'}]}};return f}}});
  await p.goto(url);await p.waitForFunction(()=>window.__lab&&document.getElementById('load').hidden,null,{timeout:180000});await p.waitForTimeout(1500);return p};
 const txt=async(p,s)=>(await p.innerText(s)).replace(/\n+/g,' | ').slice(0,600);
 const followOne=p=>p.evaluate(()=>{const L=__lab,m=L.meso;const id=[...m.cState].findIndex((s,i)=>s===1&&m.vtype[i]===0&&m.cHome[i]===0&&L.W.ecity[m.cEdge[i]]===0&&L.W.zoneCity[m.cDest[i]]!==0);L.setFocus({m:id,c:null});document.querySelector('#tabs [data-t=car]').click()});
 const tab=(p,t)=>p.click(`#tabs [data-t=${t}]`),part=(p,l,x)=>p.click(`#v-${l} .parts [data-part=${x}]`);
 const talk=async(p,l,t)=>{await p.fill('#in-'+l,t);await p.press('#in-'+l,'Enter');await p.waitForTimeout(700);return txt(p,`#say-${l} output`)};
 const shot=async(p,n)=>{await p.waitForTimeout(900);await p.screenshot({path:OUT+'/'+n+'.png'})};
 // small targets and sideways scroll
 const audit=async(p,n)=>{const r=await p.evaluate(()=>{const small=[...document.querySelectorAll('button,select,input:not([type=checkbox])')].filter(e=>e.offsetParent&&!e.closest('.mv')&&(e.getBoundingClientRect().height<43.5||e.getBoundingClientRect().width<43.5)).map(e=>(e.id||e.textContent).slice(0,30)+' '+Math.round(e.getBoundingClientRect().width)+'x'+Math.round(e.getBoundingClientRect().height));const a=document.querySelector('aside');return{small:small.slice(0,8),wide:document.documentElement.scrollWidth-innerWidth,aside:a.scrollWidth-a.clientWidth}});check(n+' 44px targets '+r.small.join('; '),!r.small.length);check(n+' no sideways scroll',r.wide<=0&&r.aside<=0)};

 for(const[tag,o]of[['d',{viewport:{width:1280,height:800}}],['m',{viewport:{width:400,height:800},colorScheme:'dark'}]]){
  const p=await open(o);await shot(p,tag+'0plan');await audit(p,tag+' plan');
  await p.click('[data-x="20"]');await followOne(p);await p.waitForTimeout(3000);
  console.log(' ',await txt(p,'#v-car'));await shot(p,tag+'1car');await audit(p,tag+' car now');
  let r=await talk(p,'car','slow down and stop at the side');console.log(' ',r);check(tag+' two commands understood',/Slowing to .*then stopping at the side/i.test(r));
  await p.click('#say-car .un');r=await txt(p,'#say-car output');check(tag+' undo',/Undone/.test(r));
  r=await talk(p,'car','go to the station');console.log(' ',r);check(tag+' go to place',/Heading to/.test(r));
  r=await talk(p,'car','move somewhere quiet');console.log(' ',r);check(tag+' claude answer checked',/Slowing to 30|Setting speed to 30/.test(r)&&!(await p.$('#say-car img')));
  await part(p,'car','act');await shot(p,tag+'2caract');await audit(p,tag+' car actions');
  await part(p,'car','set');await shot(p,tag+'3carset');await audit(p,tag+' car settings');
  const has=await p.$('#s-car-headway');check(tag+' car settings listed',!!has);
  if(has){await p.fill('#s-car-headway','1.2');await p.waitForTimeout(500);check(tag+' own setting shown',/Set here/.test(await txt(p,'#set-car')));await p.click('#set-car .set[data-id=headway] .from button');check(tag+' reset',!/Set here/.test(await txt(p,'#set-car')))}
  await part(p,'car','now');await tab(p,'bubble');await p.waitForTimeout(3000);console.log(' ',await txt(p,'#v-bubble'));await shot(p,tag+'4bubble');await audit(p,tag+' bubble');
  const n=await p.$$eval('#bmem .mem',l=>l.length);check(tag+' bubble members '+n,n>0);
  if(n){const was=await txt(p,'#bhead');await p.evaluate(()=>document.querySelector('#bmem .mem').click());await p.waitForTimeout(1200);check(tag+' follow a member',was!==await txt(p,'#bhead'))}
  await tab(p,'car');await p.click('#crumbs [data-k=road]');await p.waitForTimeout(1500);console.log(' ',await txt(p,'#v-road'));await shot(p,tag+'5road');await audit(p,tag+' road now');
  r=await talk(p,'road','close this road');check(tag+' close road',/Closing/.test(r));await p.waitForTimeout(500);check(tag+' closure listed',/Road closed/.test(await txt(p,'#rnowbox')));
  r=await talk(p,'road','open it');check(tag+' open road',/Opened/.test(r));
  r=await talk(p,'road','set the limit to 30');console.log(' ',r);
  await part(p,'road','act');await shot(p,tag+'6roadact');await audit(p,tag+' road actions');await part(p,'road','now');
  // tap a road on the map
  await tab(p,'city');await p.click('#cpick [data-c="0"]');await p.waitForTimeout(1500);
  r=await talk(p,'city','busy traffic in Uljhan');check(tag+' city command',/busy traffic in Uljhan/i.test(r));
  await p.click('#cpick [data-c=all]');await p.waitForTimeout(6000);console.log(' ',await txt(p,'#dash'));await shot(p,tag+'7city');await audit(p,tag+' city now');
  if(tag==='d'){check('wide dashboard open',await p.isVisible('#wide'));await p.evaluate(()=>document.querySelector('#widebody').scrollTop=520);await shot(p,'d8dash');await p.evaluate(()=>document.querySelector('#widebody').scrollTop=2000);await shot(p,'d9dash')}
  else{await p.evaluate(()=>document.querySelector('#dtab').scrollIntoView({block:'center'}));await shot(p,'m8dash')}
  await part(p,'city','set');await shot(p,tag+'10cityset');await audit(p,tag+' city settings');
  await part(p,'city','act');await audit(p,tag+' city actions');await part(p,'city','now');
  // tapping: zoomed out picks a city, zoomed in picks a road
  await tab(p,'plan');await p.click('#go');await p.waitForTimeout(2000);console.log(' ',await txt(p,'#v-car'));check(tag+' own trip on Car',await p.isVisible('#trip'));await shot(p,tag+'11own');
  r=await talk(p,'car','40 km/h');check(tag+' own car speed',/40 km\/h/.test(r));
  await tab(p,'ride');await p.click('#rfind');await p.waitForTimeout(3000);check(tag+' rides',(await txt(p,'#rtaxi')).length>5);
  await tab(p,'car');await part(p,'car','act');await p.click('#crec');await p.waitForTimeout(8000);await p.click('#crec');await p.waitForTimeout(1500);check(tag+' replay opens',await p.isVisible('#rp'));await shot(p,tag+'12replay');await p.click('#rpx');
  await p.click('#fit');await tab(p,'road');await p.waitForTimeout(1500);
  const box=await p.locator('#gl').boundingBox();const pt=await p.evaluate(()=>{const c=__lab.W.cities[1];const s=__lab.R.toScreen(c.x,c.y);return[s.x,s.y]});
  await p.mouse.click(box.x+pt[0],box.y+pt[1]);await p.waitForTimeout(800);check(tag+' tap a city',await p.evaluate(()=>__lab.sel.tab==='city'&&__lab.sel.city===1));
  console.log('PERF',JSON.stringify(await p.evaluate(()=>__lab.perf)));await p.close()}
 const q=await open({viewport:{width:720,height:800}},false);await followOne(q);await q.waitForTimeout(2000);await part(q,'car','set');await shot(q,'s1nolayers');await audit(q,'720');await tab(q,'city');await part(q,'city','set');await shot(q,'s2nolayers');
 console.log('ERRORS',er.length,[...new Set(er)].slice(0,6));console.log('FAILED',bad.length,bad);await b.close()})().catch(e=>{console.log('TEST STOP',e.message.slice(0,800));process.exit(1)});
