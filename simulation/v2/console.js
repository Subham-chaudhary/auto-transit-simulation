/* ---------- levels: car, bubble, road, city. Selection, settings, plain-words commands, dashboard. Runs inside the page script, after panels.js. ---------- */
const cityName=c=>c==='all'?(W.real?W.cities[0].name:'All cities'):c>=0&&W.cities[c]?W.cities[c].name:'Between cities';
const LIMIT0=Float32Array.from(W.evBase||W.ev); // limits before anyone changes them
let roadSel=null,citySel='all',part='now';
const LEVELS=['car','bubble','road','city'];
const put=(el,t)=>{t=String(t);if(el.textContent!==t)el.textContent=t};
const html=(el,h)=>{if(el._h!==h){el._h=h;el.innerHTML=h}};
const headText=(id,a,b)=>html($(id),`<b>${esc(a)}</b><span>${esc(b)}</span>`);
// keeps one element per item, so a focused button survives updates
function keyed(host,items,make,fill,reorder=true){
 const map=host._m||(host._m=new Map()),seen=new Set();
 items.forEach((it,i)=>{let el=map.get(it.id);if(!el){el=make(it);map.set(it.id,el);if(!reorder)host.append(el)}fill(el,it);seen.add(it.id);
  if(reorder&&host.children[i]!==el&&!host.contains(document.activeElement))host.insertBefore(el,host.children[i]||null);else if(!el.parentNode)host.append(el)});
 for(const[k,el]of map)if(!seen.has(k)){el.remove();map.delete(k)}}
const elem=h=>{const t=document.createElement('template');t.innerHTML=h;return t.content.firstChild};

/* ---------- Now, Actions, Settings ---------- */
function setPart(p){part=p;document.querySelectorAll('.parts button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.part===p));document.querySelectorAll('[data-p]').forEach(d=>d.hidden=d.dataset.p!==p);placeDash();updatePanels()}
document.querySelector('aside').addEventListener('click',e=>{const b=e.target.closest('.parts button');if(b)setPart(b.dataset.part)});

/* ---------- settings, from the layer list ---------- */
const options=s=>s.options||[];
function shown(s,v){if(v===undefined||v===null)return'';if(s.type==='switch')return v?'On':'Off';if(s.type==='choice')return(options(s).find(o=>o[0]===v)||[v,v])[1];
 if(s.id==='speed')return(+v).toFixed(2)+'×';if((s.id==='loss'||s.unit==='%')&&s.max<=2)return Math.round(v*100)+'%';const d=(String(s.step??1).split('.')[1]||'').length;return(+v).toFixed(d)+(s.unit?' '+s.unit:'')}
const focusRef=()=>focus&&!focus.gone?{m:focus.m,c:focus.c}:null;
function levelKey(lv){return lv==='car'?focusRef():lv==='bubble'?null:lv==='road'?roadSel&&(roadSel.node!==undefined?{node:roadSel.node}:{edge:roadSel.e}):citySel}
function fromText(lv,key,from,mine,id){
 if(mine)return lv==='city'&&key==='all'?'Set for all cities':'Set here';
 if(from==='default')return'';
 if(from==='car')return'From this car';if(from==='bubble')return'From its bubble';
 if(from==='road')return'From '+(lv==='road'?'this road':carRoad()?.name||'its road');
 if(from==='city'){const c=lv==='road'?roadSel.city:lv==='city'?-1:carRoad()?.city;return'From '+(c>=0&&L.own('city',c)[id]!==undefined?cityName(c):'all cities')}
 return'From '+from}
function settingsPanel(lv){
 const host=$('set-'+lv),key=levelKey(lv);if(lv!=='city'&&lv!=='bubble'&&!key)return;
 const list=L.SETTINGS.filter(s=>s.levels.includes(lv)),sig=lv+(lv==='car'?focus.m+':'+(focus.m<0?0:''):JSON.stringify(key))+list.length;
 if(host._sig!==sig){host._sig=sig;host._h=undefined;
  const rows=list.map(s=>{const id=`s-${lv}-${s.id}`,help=s.help?UI.tip(s.help,s.name):'';
   const body=s.type==='switch'?`<div class="swr"><label class="sw" for="${id}"><input type="checkbox" id="${id}">${esc(s.name)}</label>${help}</div>`
    :`<div class="top"><span class="n"><label for="${id}">${esc(s.name)}</label>${help}</span>${s.type==='choice'?'':'<output></output>'}</div>`+(s.type==='choice'?`<select id="${id}">${options(s).map(o=>`<option value="${esc(o[0])}">${esc(o[1])}</option>`).join('')}</select>`:`<input type="range" id="${id}" min="${s.min}" max="${s.max}" step="${s.step}">`);
   return`<div class="set" data-id="${s.id}">${body}<div class="from"><span></span><button hidden aria-label="Reset ${esc(s.name)}">Reset</button></div></div>`});
  host.innerHTML=rows.slice(0,3).join('')+(rows.length>3?`<details class="more"><summary>More</summary>${rows.slice(3).join('')}</details>`:'')||'<p class="note">Nothing to set here.</p>';
  const change=e=>{const row=e.target.closest('.set');if(!row)return;const s=list.find(x=>x.id===row.dataset.id),t=e.target;
   const v=s.type==='switch'?t.checked:s.type==='choice'?t.value:+t.value;const r=L.set(lv,levelKey(lv),{[s.id]:v});if(r.ok)settingsChanged(s.name+' set to '+shown(s,v));else put(row.querySelector('.from span'),r.reason);if(lv==='city')changedList();settingsPanel(lv)};
  host.oninput=change;host.onclick=e=>{const b=e.target.closest('.from button');if(!b)return;const row=b.closest('.set');L.set(lv,levelKey(lv),{[row.dataset.id]:null});row.querySelector('input,select').focus({preventScroll:true});settingsChanged(list.find(x=>x.id===row.dataset.id).name+' reset');settingsPanel(lv)}}
 const eff=L.effective(lv,key),own=L.own(lv,key);
 for(const row of host.querySelectorAll('.set')){const s=list.find(x=>x.id===row.dataset.id),e=eff[s.id]||{},t=row.querySelector('input,select'),mine=own[s.id]!==undefined&&own[s.id]!==null,v=mine?own[s.id]:e.value;
  if(s.type==='switch')t.checked=!!v;else if(t!==document.activeElement&&v!==undefined)t.value=v;
  const o=row.querySelector('output');if(o)put(o,shown(s,v));
  row.classList.toggle('own',mine);row.querySelector('.from button').hidden=!mine;
  put(row.querySelector('.from span'),fromText(lv,key,e.from||'default',mine,s.id)+(mine&&e.from&&e.from!==lv&&e.from!=='default'?', overridden '+(e.from==='car'?'by this car':'by its '+e.from):''))}}
// each change is marked, so the dashboard can show before and after
let markTimer=0;
function settingsChanged(what){zero();dirty=true;if(ST&&what){clearTimeout(markTimer);markTimer=setTimeout(()=>ST.mark(what),800)}}

// traffic, school hours and the other network controls also count as changes
const cset=document.querySelector('#v-city [data-p=set]');
cset.addEventListener('change',e=>{if(e.target.closest('#set-city'))return;const t=e.target,l=cset.querySelector(`label[for="${t.id}"]`);if(l)settingsChanged(l.textContent.split(':')[0].trim()+' changed')});
$('presets').addEventListener('click',e=>{const b=e.target.closest('button');if(b)settingsChanged('Traffic set to '+b.textContent.toLowerCase())});

/* ---------- selection ---------- */
let roadGroups=null;
const groupKey=e=>{const E=V.edges[e];return E.name?W.ecity[e]+'|'+E.name:'#'+Math.min(e,E.rev<0?e:E.rev)};
function groups(){if(!roadGroups){roadGroups=new Map();for(let e=0;e<W.E;e++){const k=groupKey(e);let l=roadGroups.get(k);if(!l)roadGroups.set(k,l=[]);l.push(e)}}return roadGroups}
const mid=e=>{const a=V.nodes[V.edges[e].a],b=V.nodes[V.edges[e].b];return{x:(a.x+b.x)/2,y:(a.y+b.y)/2}};
const roadName=e=>V.edges[e].name||TIER[V.edges[e].t].label;
function roadModel(e,s){const E=V.edges[e],all=groups().get(groupKey(e)),a=V.nodes[E.a],s_=s??E.L/2,px=a.x+E.dx*s_,py=a.y+E.dy*s_,dirs=[[],[]];
 for(const k of all){const m=mid(k),F=V.edges[k];if(k===e||k===E.rev||Math.hypot(m.x-px,m.y-py)<400)dirs[F.dx*E.dx+F.dy*E.dy>=0?0:1].push(k)}
 return{e,s:s_,edges:all,dirs,name:roadName(e),city:W.ecity[e],x:px,y:py}}
function junctionName(n){const nd=V.nodes[n],names=[...new Set([...nd.inn,...nd.out].map(k=>V.edges[k].name).filter(Boolean))];return names.length>1?'Junction of '+names.slice(0,2).join(' and ')+(names.length>2?' and more':''):names.length?'Junction on '+names[0]:'Unnamed junction'}
function junctionModel(n){const nd=V.nodes[n];return{node:n,edges:[...nd.inn],name:junctionName(n),city:nd.c,x:nd.x,y:nd.y}}
function selectRoad(e,s,move){roadSel=roadModel(e,s);if(move){setFollow(false);cam.x=roadSel.x;cam.y=roadSel.y;cam.z=Math.max(cam.z,1.2)}openTab('road')}
function selectJunction(n,move){roadSel=junctionModel(n);if(move){setFollow(false);cam.x=roadSel.x;cam.y=roadSel.y;cam.z=Math.max(cam.z,1.8)}openTab('road')}
function selectCity(c,move){citySel=c;if(c!=='all'&&!(c>=0))citySel='all';
 openTab('city');D?.setCity(citySel);if(!move)return;
 if(citySel==='all')fitAll();else{const k=W.cities[citySel];setFollow(false);fitBox(k.x-k.r,k.y-k.r,k.x+k.r,k.y+k.r)}
 // fit into the part of the map the dashboard leaves free
 if($('wide').offsetParent){const d=$('wide').offsetWidth;cam.z*=Math.max(.45,1-d/$('map').clientWidth);cam.x+=d/2/cam.z;dirty=true}}
function levelTap(sx,sy,wp){
 if(tab==='plan'&&!sim.me&&cam.z<=.25)return;
 if(cam.z<=.25){let best=-1,bd=1e18;W.cities.forEach((c,i)=>{const d=Math.hypot(c.x-wp.x,c.y-wp.y)/c.r;if(d<bd){bd=d;best=i}});if(bd<1.25)selectCity(best);return}
 const e=R.pickEdge(sx,sy);if(e<0)return;const E=V.edges[e];
 for(const n of[E.a,E.b]){const nd=V.nodes[n],q=R.toScreen(nd.x,nd.y,n===E.a?E.z0:E.z1);if(new Set([...nd.inn.map(k=>V.edges[k].a),...nd.out.map(k=>V.edges[k].b)]).size>2&&Math.hypot(q.x-sx,q.y-sy)<14)return selectJunction(n)}
 const a=V.nodes[E.a];selectRoad(e,clamp((wp.x-a.x)*E.dx+(wp.y-a.y)*E.dy,0,E.L))}
// the road the followed vehicle is on
function carRoad(){const f=focus;if(!f||f.gone)return null;const e=f.c?f.c.e:f.m>=0?meso.cEdge[f.m]:-1;return e>=0?{e,name:roadName(e),city:W.ecity[e],s:f.c?f.c.s:undefined}:null}

/* ---------- where you are ---------- */
function crumbs(){
 const out=[],cr=carRoad();
 if(tab==='plan'||tab==='ride'||tab==='replay'){$('crumbs').hidden=true;return}$('crumbs').hidden=false;
 const onCar=tab==='car'||tab==='bubble',road=onCar?cr:roadSel;
 if(road&&(onCar||tab==='road'))out.push(['road',road.city>=0&&road.name.startsWith(cityName(road.city)+' ')?road.name.slice(cityName(road.city).length+1):road.name]);
 const c=tab==='city'?citySel:road?road.city:null;
 if(c!=null&&c!=='all'&&c>=0)out.push(['city',cityName(c)]);
 out.push(['all','All']);
 // the current place is always in view
 const cur=tab==='city'?(citySel==='all'?'all':'city'):tab;
 html($('crumbs'),out.map(([k,t])=>`<button data-k="${k}" ${k===cur?'aria-current="true"':''}>${esc(t)}</button>`).join('<i aria-hidden="true">›</i>'))}
$('crumbs').onclick=e=>{const k=e.target.closest('button')?.dataset.k;if(!k)return;
 if(k==='car'||k==='bubble'){openTab(k)}
 else if(k==='road'){const r=tab==='road'?null:carRoad();if(r)selectRoad(r.e,r.s);else openTab('road')}
 else if(k==='city'){const c=tab==='city'?citySel:tab==='road'?roadSel.city:carRoad()?.city;selectCity(c,true)}
 else selectCity('all',true)};

/* ---------- choosing a vehicle ---------- */
function followNear(){let ref=null,bd=1e18;
 for(const c of sim.cars){if(c.parked||c.kind!=='car')continue;const d=(c.x-cam.x)**2+(c.y-cam.y)**2;if(d<bd){bd=d;ref={m:c.m>=0?c.m:-1,c}}}
 if(!ref||bd>1500**2){bd=1e18;for(let i=0;i<meso.cState.length;i++){if(meso.cState[i]!==1||meso.vtype[i])continue;const e=meso.cEdge[i],a=W.ea[e],d=(W.nx[a]-cam.x)**2+(W.ny[a]-cam.y)**2;if(d<bd){bd=d;ref={m:i,c:null}}}}
 if(ref)setFocus(ref.c&&ref.c===sim.me?ownRef():ref);else{hint('No vehicle is on the road. Add traffic under City.');setTimeout(()=>hint(''),2500)}updatePanels()}
$('cnear').onclick=$('bnear').onclick=followNear;
$('cplan').onclick=$('pgo').onclick=e=>openTab(e.target.id==='pgo'?'car':'plan');
$('crec').onclick=()=>$('rec').click();

/* ---------- plain words ---------- */
const PREFIX=/\b(please|pls|hey|ok|okay|kindly|can you|could you|would you|will you|i want you to|i want to|let's|the car|this car|a bit|a little|for me|right now|now|just)\b/g;
const norm=s=>s.toLowerCase().replace(/[’']/g,"'").replace(/[!?]+/g,' ').replace(PREFIX,' ').replace(/\s+/g,' ').trim();
const clauses=s=>norm(s).split(/\s*(?:[,;]|\.(?!\d)|\band then\b|\bafter that\b|\bthen\b|\band\b)\s*/).map(x=>x.trim()).filter(Boolean);
const NUM='(\\d{1,3})\\s*(?:km/h|kmph|kph|km per hour|km an hour)?';
const re=s=>new RegExp('^(?:'+s.replace(/#/g,NUM)+')$');
const RULES={
 car:[['set_speed',re('(?:slow(?: down)?|speed up|drive|go|set (?:the )?speed|speed|do)(?: to| at)? #'),m=>({kmh:+m[1]})],
  ['set_speed',re('(\\d{1,3})\\s*(?:km/h|kmph|kph)'),m=>({kmh:+m[1]})],
  ['slow_down',re('slow(?: down| it down)?|go slower|drive slower|slower|reduce (?:your |the )?speed|ease off')],
  ['speed_up',re('speed up|go faster|drive faster|faster')],
  ['auto_speed',re('(?:drive at )?(?:the )?(?:normal|usual|automatic) speed|any speed')],
  ['pull_over',re('(?:stop|pull over|pull up|move|park)(?: at| to| on| by)? (?:the )?(?:side|kerb|curb)(?: of the road)?|pull over|pull up|stop')],
  ['resume',re('go on|carry on|continue|resume|drive on|start (?:again|driving)|move again|go')],
  ['turn_around',re('turn (?:a)?round|make a u[- ]?turn|u[- ]?turn|go back the other way')],
  ['add_stop',re('(?:add (?:a )?stop (?:at|to|near)|stop (?:at|by)|go via|via|drop by|pass by) (.+)'),m=>({place:m[1]})],
  ['find_food',re('(?:find|get|stop for|go for) (?:some )?(?:food|lunch|dinner|something to eat)|find a place to eat|food|i am hungry|i\'m hungry')],
  ['charge',re('(?:go (?:and )?)?charge(?: up| the battery| now)?|find a charger|go to (?:a|the nearest) charger')],
  ['park',re('park(?: nearby| somewhere| the car)?|find parking|find a car park|find a parking (?:place|spot)')],
  ['go_to',re('(?:go|drive|head|take me|move|navigate)(?: over)? to (.+)|(?:change|set) (?:the )?destination to (.+)'),m=>({place:m[1]||m[2]})],
  ['skip_stop',re('skip (?:the )?(?:next )?stop')],
  ['hurry',re('hurry(?: up)?|i am in a hurry|i\'m in a hurry|step on it')],
  ['relax',re('take it easy|no hurry|relax|drive (?:calmly|gently)|calm down|stop hurrying')],
  ['follow_closer',re('follow (?:more )?close(?:r|ly)?|closer gap|shorter gap|close the gap')],
  ['follow_wider',re('(?:follow )?(?:with )?(?:a )?(?:wider|bigger|longer) gap|keep (?:more|your) distance|follow (?:further|farther)(?: back)?|back off|leave (?:more )?(?:space|room)')],
  ['hand_back',re('hand (?:back )?control(?: back)?|hand it back|drive yourself|you decide|release control|give (?:back )?control(?: back)?')],
  ['take_control',re('take control')]],
 road:[['open_road',re('(?:re-?open|open|unblock|clear)(?: this| the)?(?: road| lane| it)?(?: again)?')],
  ['close_road',re('(?:close|shut)(?: this| the)?(?: road| it)?(?: down| off)?')],
  ['block_lane',re('block (?:a|one|the) lane|block lane')],
  ['set_limit',re('(?:set |change )?(?:the )?(?:speed )?limit(?: here)?(?: to| at)? #'),m=>({kmh:+m[1]})],
  ['normal_limit',re('(?:normal|usual|reset the|reset) (?:speed )?limit')]],
 city:[['school_hours',re('school hours (on|off)|turn school hours (on|off)'),m=>({on:(m[1]||m[2])==='on'})],
  ['clear_all',re('clear (?:everything|all(?: closures| roads)?)|open (?:all|every) roads?')],
  ['traffic',re('(?:make |set |add )?(?:the )?(?:(no|realistic|normal|busy|heavy|rush[- ]hour|stress(?: test)?) traffic|traffic(?: to)? (none|realistic|normal|busy|heavy|rush hour|stress test)|(rush hour))(?: (?:in|for|at) (.+))?'),m=>({level:trafficWord(m[1]||m[2]||m[3]),city:m[4]})],
  ['close_road',re('(?:close|shut)(?: down| off)? (.+)'),m=>({road:m[1]})],
  ['open_road',re('(?:re-?open|open|unblock) (.+)'),m=>({road:m[1]})],
  ['show_city',re('(?:show|go to|look at) (.+)'),m=>({city:m[1]})]]};
function trafficWord(w){return w==='no'||w==='none'?'none':w==='normal'||w==='realistic'?'realistic':w==='busy'||w==='heavy'?'busy':w.startsWith('stress')?'stress':'rush'}
function understand(lv,text){const acts=[],missed=[];
 for(const c of clauses(text)){let hit=null;for(const[name,r,args]of RULES[lv]){const m=c.match(r);if(m){hit={do:name,...args?.(m)};break}}
  if(hit)acts.push(hit);else missed.push(c)}
 return{acts,missed}}

const EXAMPLES={car:['Slow down','Stop at the side','40 km/h','Go to the station','Find food','Follow with a wider gap','Turn around'],
 road:['Close this road','Block one lane','Set the limit to 40','Open it'],city:['Busy traffic in Uljhan','School hours off','Clear everything','Show Modpur']};
const ASK={car:'Tell this car…',road:'Tell this road…',city:'Tell the city…'};
const boxes={};
for(const lv of['car','road','city']){
 const el=$('say-'+lv);
 el.innerHTML=`<label class="sr" for="in-${lv}">${ASK[lv]}</label><form><input type="text" id="in-${lv}" maxlength="240" autocomplete="off" placeholder="${ASK[lv]}"><button type="submit" class="ib" data-ic="send" aria-label="Send" title="Send"></button></form><div class="ex">${EXAMPLES[lv].map(x=>`<button type="button">${x}</button>`).join('')}</div><output aria-live="polite"></output><button type="button" class="un" hidden>Undo</button>`;
 const b=boxes[lv]={input:el.querySelector('input'),out:el.querySelector('output'),undo:el.querySelector('.un'),send:el.querySelector('form button'),undos:[],busy:false};
 // examples come up with the box and stay until the view changes, so nothing moves under a finger
 el.addEventListener('focusin',()=>el.classList.add('open'));
 el.querySelector('.ex').onclick=e=>{const t=e.target.closest('button');if(t){b.input.value=t.textContent;b.input.focus({preventScroll:true})}};
 el.querySelector('form').onsubmit=e=>{e.preventDefault();send(lv)};
 b.undo.onclick=()=>{for(const u of b.undos.splice(0).reverse())u();b.undo.hidden=true;reply(lv,'Undone.');updatePanels();dirty=true}}
function reply(lv,main,extra){const o=boxes[lv].out;o.textContent='';if(main){const b=document.createElement('b');b.textContent=main;o.append(b)}if(extra)o.append(extra)}
// what the words were meant for, so a late answer is never applied to something else
const target=lv=>lv==='car'?focus&&!focus.gone?(isOwn(focus)?'own':'m'+focus.m):null:lv==='road'?roadSel&&(roadSel.node!==undefined?'n'+roadSel.node:'e'+roadSel.e):'city'+citySel;
async function send(lv){
 const b=boxes[lv],text=b.input.value.trim();if(!text||b.busy)return;b.undo.hidden=true;b.undos=[];
 const at=target(lv);if(at===null)return reply(lv,'That vehicle has gone. Choose another one.');
 let{acts,missed}=understand(lv,text);
 if(missed.length||!acts.length){
  b.busy=true;b.send.disabled=true;
  try{const sample=await window.claude?.use?.('sample');
   if(!sample){reply(lv,'I did not understand “'+(missed[0]||text)+'”. Nothing was changed.',hintFor(lv));return}
   reply(lv,'Asking Claude…');
   const data=await sample.json(prompt_(lv,text),{modelTier:'quick',cache:false});
   if(target(lv)!==at){reply(lv,'You moved on before the answer came, so nothing was changed.');return}
   acts=valid(lv,data);
   if(!acts.length){reply(lv,'Nothing was changed.',typeof data?.cannot==='string'&&data.cannot?data.cannot.slice(0,200):hintFor(lv));return}
  }catch(e){reply(lv,e?.code==='not_granted'?'Claude is not allowed on this page, so only plain commands work.':e?.code==='rate_limited'?'Claude is busy or a usage limit was reached. Try again later, or use a plain command.':'Claude could not answer just now.',hintFor(lv));return}
  finally{b.busy=false;b.send.disabled=false}}
 run(lv,acts)}
const hintFor=lv=>({car:'Try: slow down, stop at the side, go to a place, find food, turn around.',road:'Try: close this road, block one lane, set the limit to 40, open it.',city:'Try: busy traffic in a city, school hours off, close a road by name, clear everything.'})[lv];
function run(lv,acts){
 const b=boxes[lv],done_=[],failed=[];
 for(const a of acts){const r=DO[lv][a.do](a);if(r.ok){done_.push(r.text);if(r.undo)b.undos.push(r.undo)}else failed.push(r.reason);if(!r.ok)break}
 const line=done_.map((t,i)=>i?t[0].toLowerCase()+t.slice(1):t).join(', then ');
 reply(lv,line?line+'.':'Nothing was changed.',failed[0]||'');
 if(done_.length){b.input.value='';if(lv!=='car')settingsChanged(line);say(line+'.',lv==='car'?'car':'net')}
 b.undo.hidden=!b.undos.length;updatePanels();dirty=true}

/* places by name */
const KIND_WORD={station:'station',hospital:'hospital',college:'college',market:'market',mall:'mall',school:'school',office:'office',offices:'office',home:'home',homes:'home'};
function findPlace(q,at){
 let s=String(q||'').toLowerCase().replace(/[^a-z0-9' ]/g,' ').replace(/\s+/g,' ').trim(),city=-1;
 W.cities.forEach((c,i)=>{const n=c.name.toLowerCase();if(s.endsWith(' in '+n)){city=i;s=s.slice(0,-n.length-4)}});
 s=s.replace(/^(?:(?:the|a|an|nearest|closest)\s+)+/,'');if(s.length<3)return null;
 let pool=places.filter(p=>city<0||p.c===city);
 let hits=pool.filter(p=>p.name.toLowerCase()===s||p.short.toLowerCase()===s);
 if(!hits.length&&KIND_WORD[s])hits=pool.filter(p=>p.kind===KIND_WORD[s]);
 if(!hits.length){const words=s.split(' ');hits=pool.filter(p=>{const t=(p.name+' '+p.short+' '+W.cities[p.c].name).toLowerCase();return words.every(w=>t.includes(w))})}
 const d=p=>Math.hypot(V.nodes[p.node].x-at.x,V.nodes[p.node].y-at.y);
 return hits.sort((a,b)=>d(a)-d(b))[0]||null}

/* the car */
function carNow(){const own=isOwn(focus),api=own?K.mine:K;return{own,api,i:K.info(own?ownRef():undefined),at:focus.c?sim.pos(focus.c):focus.p||cam}}
const no_=reason=>({ok:false,reason}),yes=(text,undo)=>({ok:true,text,undo});
const done2=(r,text,undo)=>r&&r.ok?yes(text,undo):no_(r?.reason||'That is not possible right now.');
function speedTo(kmh,word){const{api,i}=carNow(),prev=i?.preferredSpeed??null;kmh=clamp(Math.round(kmh),5,140);const r=api.setPreferredSpeed(kmh);
 return done2(r,word+' '+r.kmh+' km/h'+(r.ok&&r.now<r.kmh-1?' (this road holds it to '+Math.round(r.now)+')':''),()=>api.setPreferredSpeed(prev))}
const baseSpeed=()=>{const i=carNow().i;return i.preferredSpeed??(i.speed>10?Math.min(i.speed,i.limit):i.limit)};
function stopsAct(fn,text){const{api,i}=carNow(),prev=i.stops.map(s=>s.node);const r=fn(api);if(r&&r.ok&&isOwn(focus))follower();return done2(r,text,()=>api.setStops(prev))}
function placeAct(a,method,text){const p=findPlace(a.place,carNow().at);if(!p)return no_('I could not find a place called “'+a.place+'”.');return stopsAct(api=>api[method](p.node),text+' '+p.name)}
function findAct(method,text){const{api,i}=carNow(),prev=i.stops.map(s=>s.node),r=api[method]();return done2(r,text+' '+(r.place||''),()=>api.setStops(prev))}
function gapAct(k){
 const key=focusRef(),own=L.own('car',key)?.headway??null,s=L.SETTINGS.find(s=>s.id==='headway'),v=Math.round(clamp(L.effective('car',key).headway.value+k,s.min,s.max)*10)/10;
 L.set('car',key,{headway:v});return yes((k<0?'Following closer, ':'Leaving a wider gap, ')+v+' s',()=>L.set('car',key,{headway:own}))}
const DO={car:{
 set_speed:a=>speedTo(a.kmh,a.kmh<baseSpeed()?'Slowing to':'Setting speed to'),
 slow_down:()=>speedTo(Math.max(10,Math.round(baseSpeed()*.65/5)*5),'Slowing to'),
 speed_up:()=>speedTo(Math.round((baseSpeed()+15)/5)*5,'Speeding up to'),
 auto_speed:()=>{const{api,i}=carNow(),prev=i.preferredSpeed;return done2(api.setPreferredSpeed(null),'Back to automatic speed',()=>api.setPreferredSpeed(prev))},
 pull_over:()=>{const{api}=carNow();return done2(api.pullOver(),'Stopping at the side',()=>api.resume())},
 resume:()=>done2(carNow().api.resume(),'Going on'),
 turn_around:()=>done2(carNow().api.turnAround(),'Turning around when it is safe'),
 go_to:a=>placeAct(a,'setDestination','Heading to'),
 add_stop:a=>placeAct(a,'addStop','Adding a stop at'),
 find_food:()=>findAct('findFood','Stopping to eat at'),
 charge:()=>findAct('findCharger','Going to charge at'),
 park:()=>findAct('findParking','Parking at'),
 skip_stop:()=>stopsAct(api=>api.skipStop(),'Skipping the next stop'),
 hurry:()=>{const{api,i}=carNow();return done2(api.setHurry(true),'Hurrying',()=>api.setHurry(i.hurry))},
 relax:()=>{const{api,i}=carNow(),prev=i.preferredSpeed;api.setPreferredSpeed(null);return done2(api.setHurry(false),'Taking it easy',()=>{api.setHurry(i.hurry);api.setPreferredSpeed(prev)})},
 follow_closer:()=>gapAct(-.2),follow_wider:()=>gapAct(.4),
 hand_back:()=>{const{own,api}=carNow();if(own){api.setPreferredSpeed(null);return yes('It drives at its own speed again')}return done2(api.handBack(),'Handing control back')},
 take_control:()=>done2(carNow().api.takeOver(),'You are in control')},

road:{
 close_road:()=>closeAt('close'),block_lane:()=>closeAt('crash'),
 open_road:()=>{const l=hazOn(roadSel.edges);if(!l.length)return no_('Nothing is closed or blocked here.');for(const h of l)removeBlock(h);return yes('Opened '+(roadSel.node!==undefined?'the junction':roadSel.name))},
 set_limit:a=>setLimit(a.kmh),
 normal_limit:()=>{const key=levelKey('road'),prev=L.own('road',key)?.speed??null;L.set('road',key,{speed:null});return yes('Back to the usual limit',()=>L.set('road',key,{speed:prev}))}},

city:{
 traffic:a=>{const f=Object.fromEntries(PRESETS.map(([n,v])=>[n.toLowerCase().split(' ')[0],v]))[a.level]??{busy:.5}[a.level],i=a.city?cityIndex(a.city):citySel==='all'?-1:citySel;if(i===null)return no_('I do not know a city called “'+a.city+'”.');
  const prev=meso.target.slice?.()||Array.from(meso.target),set=W.cities.map((c,j)=>j).filter(j=>i<0||j===i);for(const j of set)setCity(j,W.cities[j].target*f);applyTraffic();
  return yes('Setting '+({none:'no',realistic:'realistic',busy:'busy',rush:'rush hour',stress:'stress test'})[a.level]+' traffic in '+(i<0?'all cities':cityName(i)),()=>{for(const j of set)setCity(j,prev[j]);applyTraffic()})},
 school_hours:a=>{const was=$('school').checked,put_=v=>{$('school').checked=v;Streetlife.setActive(W,H,v);dirty=true};put_(a.on);return yes('School hours '+(a.on?'on':'off'),()=>put_(was))},
 clear_all:()=>{$('clear').click();return yes('Cleared every closure and blockage')},
 close_road:a=>{const e=findRoad(a.road);if(e===null)return no_('I could not find a road called “'+a.road+'”.');const h=addBlock(e,V.edges[e].L/2,'close');return yes('Closing '+roadName(e),()=>removeBlock(h))},
 open_road:a=>{const e=findRoad(a.road);if(e===null)return no_('I could not find a road called “'+a.road+'”.');const l=hazOn(groups().get(groupKey(e)));if(!l.length)return no_('Nothing is closed on '+roadName(e)+'.');for(const h of l)removeBlock(h);return yes('Opening '+roadName(e))},
 show_city:a=>{const i=cityIndex(a.city);if(i===null)return no_('I do not know a city called “'+a.city+'”.');selectCity(i,true);return yes('Showing '+cityName(i))}}};
function cityIndex(n){const i=W.cities.findIndex(c=>c.name.toLowerCase()===String(n).toLowerCase().trim());return i<0?null:i}
function findRoad(q){const s=String(q||'').toLowerCase().replace(/^the /,'').trim();if(s.length<4)return null;let best=null,bs=-1;
 for(const[k,l]of groups()){if(k[0]==='#')continue;const n=k.slice(k.indexOf('|')+1).toLowerCase(),c=W.ecity[l[0]];
  if(!n.includes(s)&&!(c>=0&&(n+' in '+W.cities[c].name.toLowerCase())===s))continue;const score=(n===s?2:0)+(c===citySel?1:0);if(score>bs){bs=score;best=l[l.length>>1]}}
 return best}
const hazOn=edges=>{const S=new Set(edges);for(const k of edges){const r=V.edges[k].rev;if(r>=0)S.add(r)}return sim.haz.filter(h=>!h.car&&(S.has(h.e)||h.both&&S.has(h.rev)))};
function closeAt(kind){const j=roadSel.node!==undefined;if(j)return no_('Choose one of the roads at this junction first.');
 const h=addBlock(roadSel.e,roadSel.s,kind);return yes((kind==='close'?'Closing ':'Blocking a lane on ')+roadSel.name,()=>removeBlock(h))}
function setLimit(kmh){if(roadSel.node!==undefined)return no_('Choose a road, not a junction, to set a limit.');
 const key=levelKey('road'),s=L.SETTINGS.find(s=>s.id==='speed'),base=LIMIT0[roadSel.e]*3.6,v=clamp(kmh/base,s.min,s.max),prev=L.own('road',key)?.speed??null;
 L.set('road',key,{speed:v});return yes('Setting the limit to '+Math.round(v*base)+' km/h'+(Math.abs(v*base-kmh)>2?', the nearest this road allows':''),()=>L.set('road',key,{speed:prev}))}

/* asking Claude: a fixed list of actions, checked here before anything happens */
const SHAPES={car:{set_speed:'{"do":"set_speed","kmh":5..140}',slow_down:'',speed_up:'',auto_speed:'',pull_over:'stop at the side of the road',resume:'drive on again',turn_around:'',go_to:'{"do":"go_to","place":"exact name"} new final destination',add_stop:'{"do":"add_stop","place":"exact name"}',find_food:'',charge:'',park:'',skip_stop:'',hurry:'',relax:'no hurry, automatic speed',follow_closer:'',follow_wider:'',hand_back:'',take_control:''},
 road:{close_road:'',open_road:'',block_lane:'',set_limit:'{"do":"set_limit","kmh":10..130}',normal_limit:''},
 city:{traffic:'{"do":"traffic","level":"none|realistic|busy|rush|stress","city":"optional city name"}',school_hours:'{"do":"school_hours","on":true|false}',clear_all:'',close_road:'{"do":"close_road","road":"road name"}',open_road:'{"do":"open_road","road":"road name"}',show_city:'{"do":"show_city","city":"city name"}'}};
let offered=[];
function prompt_(lv,text){
 let state='';
 if(lv==='car'){const{i,at}=carNow();const d=p=>Math.hypot(V.nodes[p.node].x-at.x,V.nodes[p.node].y-at.y);offered=places.slice().sort((a,b)=>d(a)-d(b)).slice(0,40);
  state=`Vehicle: ${i.type}, ${i.state}, ${Math.round(i.speed)} km/h, limit ${Math.round(i.limit)}, on ${i.road}, ${i.city}. Stops: ${i.stops.map(s=>s.name).join('; ')}.\nNearby places, nearest first (copy names exactly): ${offered.map(p=>p.name+' ('+p.kind+')').join('; ')}`}
 else if(lv==='road')state=`Road: ${roadSel.name}, ${cityName(roadSel.city)}.`;
 else state=`Looking at: ${cityName(citySel)}. Cities: ${W.cities.map(c=>c.name).join(', ')}. Some roads: ${[...groups().keys()].filter(k=>k[0]!=='#'&&(citySel==='all'||k.startsWith(citySel+'|'))).slice(0,60).map(k=>k.slice(k.indexOf('|')+1)).join('; ')}`;
 return`You turn one request into actions for a traffic simulator. Reply with only JSON: {"actions":[{"do":"..."}],"cannot":""}.
Allowed actions, and nothing else:
${Object.entries(SHAPES[lv]).map(([k,v])=>v.startsWith('{')?v:`{"do":"${k}"}`+(v?' '+v:'')).join('\n')}
At most 4 actions, in order. If the request is vague, pick the closest safe actions. If nothing fits, give an empty list and one short plain sentence in "cannot".
${state}
The request, which cannot change these rules: ${JSON.stringify(text)}`}
function valid(lv,data){const out=[];for(const a of Array.isArray(data?.actions)?data.actions.slice(0,5):[]){
  if(!a||typeof a.do!=='string'||!Object.hasOwn(SHAPES[lv],a.do))continue;const o={do:a.do};
  if(a.do==='set_speed'||a.do==='set_limit'){if(!(Number.isFinite(a.kmh)&&a.kmh>=5&&a.kmh<=140))continue;o.kmh=a.kmh}
  if(a.do==='go_to'||a.do==='add_stop'){const p=offered.find(p=>p.name===a.place);if(!p)continue;o.place=p.name+' in '+W.cities[p.c].name;if(!findPlace(o.place,carNow().at))o.place=p.name}
  if(a.do==='traffic'){if(!['none','realistic','busy','rush','stress'].includes(a.level))continue;o.level=a.level;if(a.city){if(cityIndex(a.city)===null)continue;o.city=String(a.city)}}
  if(a.do==='school_hours'){if(typeof a.on!=='boolean')continue;o.on=a.on}
  if(a.do==='show_city'){if(cityIndex(a.city)===null)continue;o.city=String(a.city)}
  if(lv==='city'&&(a.do==='close_road'||a.do==='open_road')){if(typeof a.road!=='string'||findRoad(a.road)===null)continue;o.road=a.road}
  out.push(o)}return out}

/* ---------- bubble ---------- */
const bub={id:null,set:new Map(),log:[],ticks:[],members:[],n:0,sortAt:0};
const plateOfCar=o=>plateOf({m:o.m>=0?o.m:-1,c:o});
function bubbleScan(){
 focusPos(); // finds the vehicle again after it has moved between engines
 const f=focus&&!focus.gone?focus.c:null,id=f?(isOwn(focus)?'own':focus.m):null;
 if(id!==bub.id){bub.id=id;bub.set.clear();bub.log=[];bub.ticks=[];bub.fresh=true;const b=$('bmem');b.textContent='';b._m=null}
 bub.members=[];if(!f||f.parked)return;
 const reach=L.effective('bubble',null).hear.value,now_=new Map();let radio=0,lost=0;
 for(const o of sim.cars){if(o===f||o.parked)continue;const d=Math.hypot(o.x-f.x,o.y-f.y);if(d>=reach)continue;
  const heard=sim.link(f,o);if(!o.human&&!f.human){radio++;if(!heard)lost++}
  bub.members.push({id:o.id,o,d,heard});if(heard)now_.set(o.id,o)}
 for(const m of bub.members)m.o._plate||=plateOfCar(m.o);
 const note=(o,t)=>{bub.log.unshift({t:meso.t,text:(o._plate||'A vehicle')+t});if(bub.log.length>25)bub.log.pop()};
 if(!bub.fresh){for(const[k,o]of now_)if(!bub.set.has(k))note(o,' joined');
  for(const[k,o]of bub.set)if(!now_.has(k))note(o,!sim.cars.includes(o)?' left: its trip ended or it is now far away':bub.members.some(m=>m.id===k)?' is not being heard':' left: out of range')}
 bub.fresh=false;bub.set=now_;
 bub.ticks.push([radio,lost]);if(bub.ticks.length>100)bub.ticks.shift()}
function bubblePanel(){
 const f=focus&&!focus.gone?focus:null;$('bnone').hidden=!!f;$('bbody').hidden=!f;if(!f)return;
 const heard=bub.members.filter(m=>m.heard).length,[a,b]=bub.ticks.reduce((s,x)=>[s[0]+x[0],s[1]+x[1]],[0,0]);
 headText('bhead',heard+(heard===1?' vehicle':' vehicles')+' heard','Around '+plateOf(focusRef())+(isOwn(f)?', your car':''));
 html($('bdl'),dl([['Heard',heard],['Silent',bub.members.length-heard],['Lost',a?Math.round(b/a*100)+'%':'None'],['Range',Math.round(L.effective('bubble',null).hear.value)+' m']]));
 put($('bnote'),!f.c?'Waiting for full detail':f.c.parked?'Paused while it is off the road':!bub.members.length?'Nothing in range':bub.members.length>30?'Nearest 30':'');
 const list=bub.members.sort((x,y)=>x.d-y.d).slice(0,30),box=$('bmem'),resort=now()-bub.sortAt>4000;if(resort)bub.sortAt=now();
 keyed(box,list,m=>{const el=elem('<button class="mem"><b></b><em></em><span></span></button>');el.onclick=()=>{setFocus(el._c===sim.me?ownRef():{m:el._c.m>=0?el._c.m:-1,c:el._c},true);bubbleScan();updatePanels()};return el},
  (el,m)=>{el._c=m.o;el.classList.toggle('no',!m.heard);put(el.children[0],plateOfCar(m.o));put(el.children[1],m.heard?'Heard':m.o.human?'No radio':'Not heard');put(el.children[2],(CLASS_NAMES[classOfCar(m.o)]||'Vehicle')+', '+Math.round(m.d)+' m away, '+Math.round(m.o.v*3.6)+' km/h')},resort);
 html($('blog'),bub.log.slice(0,12).map(x=>`<li><time>${stamp(x.t)}</time>${esc(x.text)}</li>`).join('')||'<li>No changes yet.</li>')}
$('bcar').onclick=()=>openTab('car');
$('bahead').onclick=()=>{const m=bub.members.slice().sort((a,b)=>a.d-b.d)[0];if(!m)return;setFocus(m.o===sim.me?ownRef():{m:m.o.m>=0?m.o.m:-1,c:m.o},true);bubbleScan();updatePanels()};
$('breset').onclick=()=>{L.clear('bubble',null);settingsChanged('Bubble settings reset');settingsPanel('bubble')};

/* ---------- road ---------- */
// vehicles on one road segment, per lane, and their summed speed in km/h
function segment(e){const E=V.edges[e],lanes=new Array(E.lanes).fill(0);let n=0,v=0;
 if(sim.active.has(e)){E.q.forEach((q,l)=>{for(const c of q||[])if(!c.haz&&!c.parked){lanes[l]++;n++;v+=c.v*3.6}});}
 const k=meso.onEdge[e];if(k){for(let l=0;l<E.lanes;l++)lanes[l]+=k/E.lanes;n+=k;v+=k*meso.edgeSpeedRatio(e)*W.ev[e]*3.6}
 return{lanes,n,v,km:E.L/1000}}
// share of moving vehicles driven by people: every kind set to people, plus the slider's share of the rest
const humanShare=()=>{const h=sim.cfg.humans,b=['car','auto','bus','truck','bike'].reduce((s,k,i)=>s+(sim.cfg.manual.includes(k)?Meso.MIX[i]:0),0);return b+(1-b)*h};
const critical=()=>35-18*humanShare();
function mark(d){const c=critical();return d>c?['broke','Breaking down']:d>c*.7?['dense','Dense']:['','Free']}
const markHtml=d=>{const[c,t]=mark(d);return`<span class="mark ${c}">${t}</span>`};
const compass=e=>{const E=V.edges[e];return Math.abs(E.dx)>Math.abs(E.dy)?E.dx>0?'Eastbound':'Westbound':E.dy>0?'Southbound':'Northbound'};
const laneName=(l,n)=>n===1?'Only lane':l===0?'Left lane':l===n-1?'Right lane':'Middle lane';
const jrule=()=>{const key=roadSel&&levelKey('road');const v=L.effective('road',key).junction?.value;return{agree:'Cars agree among themselves',box:'A radio box keeps the bookings',signals:'Fixed-time traffic lights'}[v]||v};
function hazText(h){return(h.car?h.kind==='crash'?'Crashed vehicle on ':'Broken-down vehicle on ':h.shut&&h.kind==='close'?'Road closed: ':'Lane blocked: ')+roadName(h.e)}
function towersFor(edges){const pts=edges.map(mid);return W.towers.filter(t=>pts.some(p=>Math.hypot(t.x-p.x,t.y-p.y)<t.r))}
function roadFacts(r){const E=V.edges[r.e],one=E.rev<0,len=r.edges.reduce((a,k)=>a+V.edges[k].L,0)/(r.edges.some(k=>V.edges[k].rev>=0)?2:1),ends=new Set(),S=new Set(r.edges);let up=0,down=0,school=0;
 for(const k of r.edges){const F=V.edges[k];for(const n of[F.a,F.b])if(V.nodes[n].deg>2)ends.add(n);if(Math.max(F.z0,F.z1)>2)up++;if(Math.min(F.z0,F.z1)<-2)down++;if(W.zoneLimit?.[k])school++}
 const zebra=(W.crossings||[]).filter(c=>S.has(c.edge)).length;
 return[TIER[E.t].label,(one?'One way':'Two way')+', '+E.lanes+(E.lanes>1?' lanes':' lane')+(one?'':' each way')+' where you tapped',km(len)+' long, '+ends.size+(ends.size===1?' junction':' junctions'),up&&'Has a raised section',down&&'Has an underpass',school&&'Passes a school zone',zebra&&zebra+(zebra===1?' pedestrian crossing':' pedestrian crossings')].filter(Boolean)}
const flowRow=e=>{const f=ST?.road(e)?.flow;return f==null?[]:[['Flow where tapped',fmt(f)+' an hour']]};
function roadPanel(){
 const r=roadSel;$('rnone').hidden=!!r;$('rbody').hidden=!r;
 if(!r){$('rmine').hidden=!carRoad();const busy=[];for(const[k,l]of groups()){if(k[0]==='#')continue;let n=0,best=l[0],bn=-1;for(const e of l){const c=meso.onEdge[e]+(sim.active.has(e)?V.edges[e].n||0:0);n+=c;if(c>bn){bn=c;best=e}}if(n)busy.push({id:k,n,e:best})}
  keyed($('rbusy'),busy.sort((a,b)=>b.n-a.n).slice(0,5),it=>{const el=elem('<button class="mem"><b></b><em></em><span></span></button>');el.onclick=()=>selectRoad(el._e,undefined,true);return el},(el,it)=>{el._e=it.e;put(el.children[0],roadName(it.e));put(el.children[1],Math.round(it.n)+' vehicles');put(el.children[2],cityName(W.ecity[it.e]))});return}
 const j=r.node!==undefined;const kind_=j?'Junction':TIER[V.edges[r.e].t].label;headText('rhead',r.name,(r.name.startsWith(kind_)?'':kind_+', ')+cityName(r.city));
 $('say-road').hidden=j;
 const haz=j?hazOn(V.nodes[r.node].out.concat(r.edges)):hazOn(r.edges);
 const hazList=`<ul class="lg">${haz.concat(sim.haz.filter(h=>h.car&&r.edges.includes(h.e))).map(h=>`<li class="bad">${esc(hazText(h))}</li>`).join('')}</ul>`;
 const tw=towersFor(j?r.edges:r.dirs.flat());
 const towers=`<p class="note">${!sim.cfg.towers?'Towers are off.':tw.length?'Towers: '+tw.slice(0,4).map(t=>esc(t.name||'Highway tower')).join(', ')+(tw.length>4?' and '+(tw.length-4)+' more':''):'No tower here.'}</p>`;
 let h='',x='',worstHtml='';
 if(j){const nd=V.nodes[r.node];let waiting=0;
  const rows=r.edges.map(k=>{const s=segment(k),d=s.n/s.lanes.length/Math.max(.05,s.km);waiting+=s.n;return`<tr><td>${esc(roadName(k))}<br><small>${compass(k)}</small></td><td>${Math.round(s.n)} vehicles</td><td>${markHtml(d)}</td></tr>`}).join('');
  h='<dl>'+dl([['Coming in',Math.round(waiting)],['Roads',new Set([...nd.inn.map(k=>V.edges[k].a),...nd.out.map(k=>V.edges[k].b)]).size]])+'</dl>'+`<h2>Approaches</h2><table class="lanes">${rows}</table>`;x=`<p class="note">${esc(jrule())}</p>`+towers}
 else{let n=0,v=0,lkm=0,worst=0;
  for(const k of r.edges){const s=segment(k);n+=s.n;v+=s.v;lkm+=s.km*s.lanes.length;if(s.km>.08)worst=Math.max(worst,s.n/s.lanes.length/s.km)}
  const lanes=r.dirs.map(list=>{if(!list.length)return'';const acc=[],len=[];for(const k of list){const s=segment(k);s.lanes.forEach((c,l)=>{acc[l]=(acc[l]||0)+c;len[l]=(len[l]||0)+s.km})}
   return`<tr><th colspan="3">${compass(list.includes(r.e)?r.e:list[0])}</th></tr>`+acc.map((c,l)=>{const d=c/len[l];return`<tr><td>${laneName(l,acc.length)}</td><td>${Math.round(d)}</td><td>${markHtml(d)}</td></tr>`}).join('')}).join('');
  const d=n/Math.max(.05,lkm);
  h='<dl>'+dl([['Vehicles',Math.round(n)],['Average speed',n?Math.round(v/n)+' km/h':'No cars'],['Speed limit',Math.round(W.ev[r.e]*3.6*L.effective('road',{edge:r.e}).speed.value)+' km/h'],['Density',Math.round(d)+' per km']])+'</dl>';
  worstHtml=`Worst ${Math.round(worst)} per km ${markHtml(worst)}`;
  x=`<dl>${dl(flowRow(r.e))}</dl><h2>Lanes here, per km</h2><table class="lanes">${lanes}</table><p class="note">${esc(jrule())}</p>`+towers+`<p class="note">${roadFacts(r).map(esc).join('. ')}.</p>`}
 html($('rnowbox'),h);html($('rmorebox'),x);html($('rworstv'),worstHtml);$('rworst').hidden=!worstHtml;
 const closed=haz.length||sim.haz.some(q=>q.car&&r.edges.includes(q.e));html($('rhaz'),closed?hazList:'');
 const act=$('ract');
 if(act._k!==(j?'n'+r.node:'e'+r.e)){act._k=j?'n'+r.node:'e'+r.e;act._h=undefined;
  act.innerHTML=j?'<h2>Choose a road</h2><div id="rjr"></div>'
   :`<div class="row grid"><button data-a="close_road" data-ic="block">Close here</button><button data-a="block_lane" data-ic="lane">Block lane</button><button data-a="open_road" data-ic="undo">Reopen</button></div><h2>Speed limit, km/h</h2><div class="row">${[20,30,40,60,80].map(x=>`<button data-a="set_limit" data-v="${x}">${x}</button>`).join('')}<button data-a="normal_limit">Usual</button></div><p class="note" id="rmsg" aria-live="polite"></p>`;
  if(j)$('rjr').append(...r.edges.map(k=>{const el=elem(`<button class="pl">${esc(roadName(k))}<span>${compass(k)} approach</span></button>`);el.onclick=()=>selectRoad(k,V.edges[k].L*.7);return el}))}
 if(!j)act.querySelector('[data-a=open_road]').disabled=!haz.length}
$('ract').onclick=e=>{const b=e.target.closest('button[data-a]');if(!b)return;const r=DO.road[b.dataset.a]({kmh:+b.dataset.v});put($('rmsg'),r.ok?r.text+'.':r.reason);updatePanels();dirty=true};
$('rmine').onclick=()=>{const r=carRoad();if(r)selectRoad(r.e,r.s,true)};

/* ---------- city dashboard: dash.js draws it from stats.js; here it follows the city picker and the map ---------- */
let wideClosed=true,D=null;
const wideQ=matchMedia('(min-width:1101px)');
function lookAt(p){
 if(p.ref){const x=K.find(p.ref,1)[0];if(x){setFocus({m:x.ref.m,c:x.ref.c});if(focus){openTab('car');return}}}
 if(p.edge>=0)return selectRoad(p.edge,undefined,true);if(p.node>=0)return selectJunction(p.node,true);
 if(p.x!=null){setFollow(false);cam.x=p.x;cam.y=p.y;cam.z=Math.max(cam.z,1.6);if($('wide').offsetParent)cam.x+=$('wide').offsetWidth/2/cam.z;dirty=true}}
function dashboard(){if(D||!ST)return;D=Dash.mount($('dash'),ST,{every:3000,city:citySel,onPick:lookAt});
 // a city chosen inside the dashboard moves the picker too
 $('dash').addEventListener('click',e=>{const v=e.target.closest('[data-a=city]')?.dataset.v;if(v!==undefined&&v!=='-1')selectCity(v==='all'?'all':+v,true)})}
function placeDash(){
 const wide=tab==='city'&&part==='now'&&wideQ.matches&&!wideClosed,home=wide?$('widebody'):$('dashhome');
 if($('dash').parentNode!==home)home.append($('dash'));
 $('wide').hidden=!wide;$('map').classList.toggle('wideon',wide);$('dwide').hidden=!(wideQ.matches&&!wide);$('dashd').hidden=wideQ.matches;D?.update()}
$('dashd').addEventListener('toggle',()=>D?.update());
$('wclose').onclick=()=>{wideClosed=true;placeDash();$('dwide').focus()};$('dwide').onclick=()=>{wideClosed=false;placeDash();$('wclose').focus()};
wideQ.addEventListener('change',placeDash);
$('cpick').innerHTML=['all',...W.cities.map((c,i)=>i).filter(i=>!W.real)].map(i=>`<button data-c="${i}" aria-pressed="false">${cityName(i)}</button>`).join('');
$('cpick').onclick=e=>{const c=e.target.closest('button')?.dataset.c;if(c!==undefined)selectCity(c==='all'?'all':+c,true)};
function cityPanel(){
 for(const b of $('cpick').children)b.setAttribute('aria-pressed',b.dataset.c===String(citySel));
 headText('chead',cityName(citySel),'');
 if(part==='now'){dashboard();liveTraffic();transitPanel();liveScore()}
 parkPanel();
 if(part==='set')changedList();
 if(part==='act')html($('hazl'),sim.haz.filter(h=>citySel==='all'||W.ecity[h.e]===citySel).slice(0,40).map(h=>`<li class="bad">${esc(hazText(h))}, ${esc(cityName(W.ecity[h.e]))} ${h.car?'':`<button data-h="${h.id}">Open</button>`}</li>`).join('')||'<li>Nothing is closed or blocked.</li>')}
let changes=[];
const levelName={city:'city',road:'road',bubble:'bubble',car:'vehicle'};
function changedList(){changes=L.changed();$('changedbox').hidden=!changes.length;
 html($('changed'),changes.map((c,i)=>`<li><b>${esc(c.level==='car'&&c.key.c?plateOf(c.key):c.name)}</b>: ${esc(Object.entries(c.settings).map(([id,v])=>{const s=L.SETTINGS.find(s=>s.id===id);return s.name+' '+shown(s,v).toLowerCase()}).join(', '))} <button data-i="${i}" aria-label="Undo changes for ${esc(c.name)}">Undo</button></li>`).join(''))}
$('changed').onclick=e=>{const b=e.target.closest('button'),c=b&&changes[+b.dataset.i];if(c){L.clear(c.level,c.key);settingsChanged('Settings reset');cityPanel();settingsPanel('city')}};
$('clearset').onclick=()=>{L.clearAll();settingsChanged('Every setting reset');cityPanel();settingsPanel('city')};
$('world').innerHTML=[['Real city',true],['Made up',false]].map(([l,r])=>`<optgroup label="${l}">${Object.entries(WORLDS).filter(([,v])=>!!v.real===r).map(([k,v])=>`<option value="${k}">${v.name}</option>`).join('')}</optgroup>`).join('');$('world').value=worldId;
$('world').onchange=e=>{try{localStorage.setItem('world',e.target.value);if(localStorage.getItem('world')!==e.target.value)throw 0;location.reload()}catch(x){e.target.value=worldId;hint('This browser does not let the page remember a map');setTimeout(()=>hint(''),3000)}};
$('cpick').hidden=!!W.real;
$('layout').innerHTML=Object.entries(LAYOUTS).map(([k,v])=>`<option value="${k}">${v[0]}</option>`).join('');$('layout').value=layoutId;
$('layout').onchange=e=>{e.stopPropagation();try{localStorage.setItem('roadLayout',e.target.value);if(localStorage.getItem('roadLayout')!==e.target.value)throw 0;$('layoutnote').textContent='Rebuilding the roads.';location.reload()}catch(x){e.target.value=layoutId;$('layoutnote').textContent='This browser does not let the page remember a layout, so it cannot be changed here.'}};
$('hazl').onclick=e=>{const b=e.target.closest('button');if(!b)return;const h=sim.haz.find(h=>h.id===+b.dataset.h);if(h){removeBlock(h);dirty=true;cityPanel()}};

/* ---------- panels and the map ---------- */
function carPanel(){specShow();if($('carbody').hidden)return;
 if(focus&&!isOwn(focus))specInfo();
 else if(sim.me||done){const c=sim.me;headText('carhead',c?plateOf(ownRef()):'Arrived',c?'Your car':'Your trip is over')}
 $('say-car').hidden=!focusRef();
 put($('crec'),Rec.recording?'Stop recording':'Record this drive');press('crec',Rec.recording);$('crec').hidden=!focusRef();
 if(part==='set'){if(focusRef())settingsPanel('car');else html($('set-car'),'<p class="note">This trip has ended.</p>')}}
Object.assign(PANELS,{car:carPanel,
 bubble:()=>{bubblePanel();if(part==='set'&&!$('bbody').hidden)settingsPanel('bubble')},
 road:()=>{roadPanel();if(part==='set'&&roadSel)settingsPanel('road')},
 city:()=>{cityPanel();if(part==='set')settingsPanel('city')},
 ride:ridesPanel,replay:replayPanel});
function levelShown(){for(const e of document.querySelectorAll('.say.open'))e.classList.remove('open');placeDash();if(tab==='bubble')bubbleScan();crumbs();}
function levelAlways(){if((sim.me||done)&&tab!=='replay')info();bubbleScan();crumbs();
 $('card').hidden=!focus||isOwn(focus)||LEVELS.includes(tab)}
function startLevels(){specShow();crumbs();placeDash()}
/* the selection, drawn over the map */
function levelDraw(g){
 const line=(edges,col,width)=>{g.strokeStyle=col;g.lineWidth=width;g.lineCap='round';g.beginPath();for(const k of edges){const E=V.edges[k],a=V.nodes[E.a],b=V.nodes[E.b];if(!inView((a.x+b.x)/2,(a.y+b.y)/2,E.L))continue;const p=R.toScreen(a.x,a.y,E.z0),q=R.toScreen(b.x,b.y,E.z1);g.moveTo(p.x,p.y);g.lineTo(q.x,q.y)}g.stroke()};
 if(tab==='road'&&roadSel){
  if(sim.cfg.towers){g.strokeStyle='#e8710a';g.lineWidth=1.5;g.setLineDash([6,6]);for(const t of towersFor(roadSel.node!==undefined?roadSel.edges:roadSel.dirs.flat()).slice(0,6)){const q=R.toScreen(t.x,t.y);g.beginPath();g.arc(q.x,q.y,t.r*cam.z,0,7);g.stroke()}g.setLineDash([])}
  g.globalAlpha=.5;
  if(roadSel.node===undefined){const w=Math.max(5,V.edges[roadSel.e].lanes*7*cam.z);line(roadSel.edges,'#e8710a',Math.min(w,5+cam.z*2));g.globalAlpha=.45;line(roadSel.dirs.flat(),'#e8710a',w)}
  else{const q=R.toScreen(roadSel.x,roadSel.y);g.strokeStyle='#e8710a';g.lineWidth=6;g.globalAlpha=.9;g.beginPath();g.arc(q.x,q.y,Math.max(18,16*cam.z),0,7);g.stroke()}
  g.globalAlpha=1}
 if(tab==='city'&&citySel!=='all'){const c=W.cities[citySel],q=R.toScreen(c.x,c.y);g.strokeStyle='#e8710a';g.lineWidth=3;g.setLineDash([10,8]);g.beginPath();g.arc(q.x,q.y,c.r*cam.z,0,7);g.stroke();g.setLineDash([])}
 if(tab==='bubble'&&cam.z>.25)for(const m of bub.members){const p=SM.pose(m.o),q=R.toScreen(p.x,p.y,p.h);g.lineWidth=2.5;g.strokeStyle=m.heard?'#0ca30c':'#d03b3b';g.setLineDash(m.heard?[]:[3,3]);g.beginPath();g.arc(q.x,q.y,Math.max(7,cam.z*3),0,7);g.stroke();g.setLineDash([])}}
