s=open('page.html').read()
def r(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a[:90]); s=s.replace(a,b)
r("driving itself between cities</p>","driving itself between cities</p>") if False else None
r("<p>Phase 1: one car, driving itself between cities</p></header>","<p>Your car, the cars around it, and the network above them</p></header>\n<nav class=\"row\" id=\"tabs\"><button data-t=\"t1\" aria-pressed=\"true\">Trip</button><button data-t=\"t2\" aria-pressed=\"false\">Traffic</button><button data-t=\"t3\" aria-pressed=\"false\">Experiments</button></nav>\n<div id=\"t1\">")
r("""plan another</button>
</section></aside>""","""plan another</button>
</section></div>
<div id="t2" hidden>
 <h2>Cars on the road</h2>
 <label for="all">Everywhere: <b id="allv"></b> cars</label><input type="range" id="all" min="0" max="500" step="10" value="150">
 <label for="area">One road or city (or tap it on the map)</label><select id="area"></select>
 <label for="an">Extra cars there: <b id="anv">0</b></label><input type="range" id="an" min="0" max="200" step="10" value="0">
 <div id="areas" class="note"></div>
 <h2>Make something happen</h2><div class="row"><button data-m="close" aria-pressed="false">Close a road</button><button data-m="crash" aria-pressed="false">Block a lane</button><button id="ahead">Block road ahead of me</button><button id="clear">Clear everything</button></div>
 <p class="note">Tap a marker on the map to remove it.</p>
 <h2>Right now</h2><dl id="live"></dl>
 <h2>Network alerts</h2><ul id="net" class="lg"></ul>
</div>
<div id="t3" hidden>
 <h2>Radio between cars</h2>
 <label for="hear">Range: <b id="hearv"></b></label><input type="range" id="hear" min="0" max="500" step="25">
 <label for="loss">Messages lost: <b id="lossv"></b></label><input type="range" id="loss" min="0" max="50" step="1">
 <h2>Who is on the road</h2>
 <label for="humans">Human drivers, no radio: <b id="humansv"></b></label><input type="range" id="humans" min="0" max="100" step="10">
 <label for="rush">Others also in a hurry: <b id="rushv"></b></label><input type="range" id="rush" min="0" max="100" step="10">
 <h2>Rules</h2><div id="sw"></div>
 <h2>Detours</h2>
 <label for="spread">Randomness in route choice: <b id="spreadv"></b></label><input type="range" id="spread" min="0" max="100" step="10">
 <label for="delay">Age of tower traffic info: <b id="delayv"></b></label><input type="range" id="delay" min="1" max="180" step="1">
 <button id="reset" style="width:100%;margin-top:12px">Back to normal settings</button>
 <h2>Score since last change</h2><dl id="score"></dl>
</div></aside>""")
r("#log{list-style","#tabs{margin:-16px -16px 16px;padding:10px 16px;border-bottom:1px solid var(--line);gap:6px;position:sticky;top:0;background:var(--panel);z-index:1}\n.sw{display:flex;align-items:center;gap:12px;min-height:44px;font-size:16px;color:var(--ink);margin:0;cursor:pointer}.sw input{width:22px;height:22px;accent-color:var(--sign);flex:none}\n.lg,#log{list-style")
s=s.replace("#log li{","#log li,.lg li{").replace("#log time{","#log time,.lg time{")
r("sim.seed(0);","sim.seed(150);")
r("const say=(m,c)=>{const l=","const say=(m,c)=>{const box=c==='net'?$('net'):$('log'),l=")
r("$('log').prepend(l);while($('log').children.length>30)$('log').lastChild.remove()};","box.prepend(l);while(box.children.length>30)box.lastChild.remove()};")
r("sim.log=say;","sim.log=(m,c)=>{say(m,c);if(c==='net'&&sim.me&&/^(The|Cars)/.test(m))say(m)};")
r("sim.endTrip();for(const h of sim.haz.slice())sim.clearHazard(h);adding","sim.endTrip();adding")
r("brought the battery to 25%.')","sorted it out. Back on the road.')")
r(" if(pick>=0){"," if(tab!=='t1'){tapMap(x,y);return}\n if(pick>=0){")
r("let C={};","""let tab='t1',mode='',selA='';
$('tabs').onclick=e=>{const t=e.target.dataset.t;if(!t)return;tab=t;for(const b of $('tabs').children){const on=b.dataset.t===t;b.setAttribute('aria-pressed',on);$(b.dataset.t).hidden=!on}setMode('');hint(t==='t2'?'Tap a road or city to set its traffic':'');dirty=true};
const roads=[...new Set(W.edges.filter(e=>e.name).map(e=>e.name))],an=k=>k[0]==='c'?W.cities[+k.slice(1)].name+' streets':k;
$('area').innerHTML='<option value="">Choose a road or city</option><optgroup label="Highways and bypasses">'+roads.map(n=>`<option>${n}</option>`).join('')+'</optgroup><optgroup label="Cities">'+W.cities.map(c=>`<option value="c${c.id}">${c.name} streets</option>`).join('')+'</optgroup>';
function pickA(k){selA=k;$('area').value=k;const n=k?sim.area(k).target:0;$('an').value=n;$('anv').textContent=n;$('an').disabled=!k;dirty=true}
$('area').onchange=e=>pickA(e.target.value);$('an').oninput=e=>{if(selA){sim.setTraffic(selA,+e.target.value);$('anv').textContent=e.target.value;areas()}};
function areas(){const l=[...(sim.areas||new Map()).values()].filter(a=>a.key!=='all'&&a.target);$('areas').textContent=l.length?'Set now: '+l.map(a=>an(a.key)+' '+a.target).join(', '):''}
const allv=()=>{$('allv').textContent=$('all').value;sim.seed(+$('all').value)};$('all').oninput=allv;allv();pickA('');
function setMode(m){mode=m;document.querySelectorAll('[data-m]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===m));hint(m==='close'?'Tap a road to close it':m==='crash'?'Tap a road to block one lane':tab==='t2'?'Tap a road or city to set its traffic':'')}
document.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>setMode(mode===b.dataset.m?'':b.dataset.m));
function nearEdge(x,y){let b=null,m=1e18;for(const E of W.edges){const A=W.nodes[E.a],u=Math.max(0,Math.min(E.L,(x-A.x)*E.dx+(y-A.y)*E.dy)),px=A.x+E.dx*u,py=A.y+E.dy*u,side=(x-px)*E.dy-(y-py)*E.dx,d=(px-x)**2+(py-y)**2-(side>0?1:0);if(d<m)m=d,b={E,u,d}}return b}
function tapMap(x,y){const hz=sim.haz.find(q=>!q.car&&Math.hypot(q.x-x,q.y-y)*cam.z<20);if(hz){sim.clearHazard(hz);say('A blockage was cleared.','net');dirty=true;return}
 const n=nearEdge(x,y);if(mode){if(Math.sqrt(Math.max(0,n.d))*cam.z>30)return;sim.addHazard(n.E.id,n.u,mode);say((mode==='close'?'Closed: ':'Lane blocked: ')+(n.E.name||TIER[n.E.t].label.toLowerCase())+'.','net');setMode('');dirty=true;return}
 if(tab!=='t2')return;if(n.E.name&&Math.sqrt(Math.max(0,n.d))*cam.z<18)pickA(n.E.name);else{const c=W.cities.find(c=>Math.hypot(c.x-x,c.y-y)<760);if(c)pickA('c'+c.id)}}
$('clear').onclick=()=>{for(const h of sim.haz.slice())if(!h.car)sim.clearHazard(h);for(const c of sim.cars.slice())if(c.dead&&!c.mine)sim.drop(c);say('Everything is cleared.','net');dirty=true};
$('ahead').onclick=()=>{const c=sim.me;if(!c){say('Start a trip first, then block the road ahead of it.','net');return}let d=-c.s;for(let i=c.i;i<c.r.length-1;i++){const E=W.edges[c.r[i]];if(d+E.L/2>700||i===c.r.length-2){sim.addHazard(E.id,E.L/2,'close');say('Closed a road on your route: '+(E.name||'city street')+'.','net');return}d+=E.L}};
let S0={},s0t=0,dist=0,secs=0;const zero=()=>{S0={...sim.st};s0t=sim.t;dist=secs=0};
const R={hear:[v=>v,v=>v?v+' m':'off'],loss:[v=>v/100,v=>v+'%'],humans:[v=>v/100,v=>v+'%'],rush:[v=>v/100,v=>v+'%'],spread:[v=>v/100,v=>v+'%'],delay:[v=>v,v=>v+' s']},SWS=[['tie','Tie-break rule for gaps'],['towers','Roadside towers'],['cameras','Backup cameras, 90 m ahead'],['aeb','Automatic emergency braking'],['lights','Traffic lights instead of car-to-car agreement']];
$('sw').innerHTML=SWS.map(([k,l])=>`<label class="sw" for="sw-${k}"><input type="checkbox" id="sw-${k}">${l}</label>`).join('');
function showCfg(){for(const k in R){const v=sim.cfg[k],raw=k==='hear'||k==='delay'?v:Math.round(v*100);$(k).value=raw;$(k+'v').textContent=R[k][1](raw)}for(const[k]of SWS)$('sw-'+k).checked=k==='lights'?sim.cfg.junction==='signals':sim.cfg[k]}
for(const k in R)$(k).oninput=e=>{sim.cfg[k]=R[k][0](+e.target.value);$(k+'v').textContent=R[k][1](+e.target.value);if(k==='humans'||k==='rush')for(const c of sim.cars)if(!c.mine){c.human=hash(c.id,77)<sim.cfg.humans;c.prio=hash(c.id,78)<sim.cfg.rush}zero()};
for(const[k]of SWS)$('sw-'+k).onchange=e=>{if(k==='lights')sim.cfg.junction=e.target.checked?'signals':'agree';else sim.cfg[k]=e.target.checked;zero()};
$('reset').onclick=()=>{Object.assign(sim.cfg,CFG);for(const c of sim.cars)if(!c.mine)c.human=c.prio=false;showCfg();zero()};showCfg();zero();
const dl=a=>a.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
function stats(){const mv=sim.cars.filter(c=>!c.parked),v=mv.length?mv.reduce((a,c)=>a+c.v,0)/mv.length:0,D=k=>sim.st[k]-S0[k];
 if(tab==='t2')$('live').innerHTML=dl([['Cars driving',mv.length],['Average speed',Math.round(v/KMH)+' km/h'],['Charging or stopped',sim.cars.length-mv.length],['Your car can hear',sim.me?sim.bubble(sim.me).length+' cars':'No trip yet']]);
 if(tab==='t3')$('score').innerHTML=dl([['Crashes',D('crash')],['Average speed',secs?Math.round(dist/secs/KMH)+' km/h':'0 km/h'],['Blind junction entries',D('unsafe')],['Tie-breaks used',D('ties')],['Trips finished',D('done')],['Time running',mins(sim.t-s0t)]])}
let C={};""")
# drawing
r(" const s=!$('plan').hidden?stops:",""" if(selA&&tab==='t2'){g.strokeStyle=C.bad;g.lineWidth=3;if(selA[0]==='c'){const c=W.cities[+selA.slice(1)];g.beginPath();g.arc(sx(c.x),sy(c.y),800*z,0,7);g.stroke()}else{g.globalAlpha=.55;g.lineWidth=Math.max(7,12*z);g.beginPath();for(const e of sim.area(selA).es){const a=W.nodes[e.a],b=W.nodes[e.b];g.moveTo(sx(a.x),sy(a.y));g.lineTo(sx(b.x),sy(b.y))}g.stroke();g.globalAlpha=1}}
 if(sim.cfg.towers&&z>.05&&tab!=='t1'||z>.3&&sim.cfg.towers)for(const t of W.towers){const x=sx(t.x),y=sy(t.y);if(tab==='t3'){g.strokeStyle=C.mute;g.globalAlpha=.5;g.lineWidth=1;g.beginPath();g.arc(x,y,t.r*z,0,7);g.stroke();g.globalAlpha=1}g.strokeStyle=C.ink;g.lineWidth=2;g.beginPath();g.moveTo(x-5,y+8);g.lineTo(x,y-7);g.lineTo(x+5,y+8);g.moveTo(x-3,y+2);g.lineTo(x+3,y+2);g.stroke();g.beginPath();g.arc(x,y-8,5,-.8,.8);g.moveTo(x-3.5,y-4.4);g.arc(x,y-8,5,2.34,3.94);g.stroke()}
 if(me&&!me.parked&&z>.12){const p=sim.pos(me),x=sx(p.x),y=sy(p.y),R=sim.cfg.hear*z;g.fillStyle=C.route;g.globalAlpha=.1;g.beginPath();g.arc(x,y,R,0,7);g.fill();g.globalAlpha=.55;g.strokeStyle=C.route;g.lineWidth=1.5;g.stroke();g.beginPath();for(const o of sim.bubble(me)){const q=sim.pos(o);g.moveTo(x,y);g.lineTo(sx(q.x),sy(q.y))}g.stroke();g.globalAlpha=1}
 for(const c of sim.cars){if(c.mine||c.parked)continue;const p=sim.pos(c),x=sx(p.x),y=sy(p.y);if(x<-20||y<-20||x>w+20||y>h+20)continue;g.fillStyle=c.dead?C.bad:c.human?C.mute:C.ink;if(z<.9){const q=z<.12?1.7:3;g.beginPath();g.arc(x,y,q,0,7);g.fill()}else{g.save();g.translate(x,y);g.rotate(Math.atan2(p.dy,p.dx));const L=c.k.len*z,B=c.k.w*z;g.beginPath();g.roundRect(-L,-B/2,L,B,B*.25);g.fill();if(c.ann&&c.ann.t>0){g.fillStyle=C.r4;g.fillRect(-L,c.ann.to>c.lane?B/2-2:-B/2,L,3)}g.restore()}}
 for(const q of sim.haz){const x=sx(q.x),y=sy(q.y);g.fillStyle=C.bad;g.strokeStyle=C.panel;g.lineWidth=2;g.beginPath();g.arc(x,y,z<.12&&q.car?5:11,0,7);g.fill();g.stroke();if(z<.12&&q.car)continue;g.beginPath();if(q.kind==='close'){g.moveTo(x-6,y);g.lineTo(x+6,y)}else{g.moveTo(x-4,y-4);g.lineTo(x+4,y+4);g.moveTo(x+4,y-4);g.lineTo(x-4,y+4)}g.lineWidth=3;g.stroke()}
 const s=!$('plan').hidden?stops:""")
r("$('van').hidden=!c.dead}","$('van').hidden=!c.dead;$('van').textContent=c.hit?'Tow and repair':'Send charging van'}")
r("c.dead?'Battery flat'","c.hit?'Crashed':c.dead?'Battery flat'")
r("if(sim.me&&!paused){acc+=d*speed;while(acc>=.1){sim.step(.1);acc-=.1}dirty=true}","if(!paused&&(sim.me||sim.cars.length||[...sim.areas.values()].some(a=>a.target))){acc+=d*speed;const st=speed>5?.2:.1,T0=performance.now();while(acc>=st){sim.step(st);acc-=st;for(const c of sim.cars)if(!c.parked){dist+=c.v*st;secs+=st}if(performance.now()-T0>30)acc=0}dirty=true}")
r("if(t-hud>200&&!$('trip').hidden){hud=t;info()}","if(t-hud>250){hud=t;if(!$('trip').hidden)info();if(tab!=='t1')stats()}")
r("fitTrip();requestAnimationFrame(frame);","fitTrip();for(let i=0;i<300;i++)sim.step(.2);zero();requestAnimationFrame(frame);")
r("Looks like a road map with a trip planner beside it, similar to a maps app. Phase 1 covers one car.","Set the traffic on any road or city, close roads, and change radio range, lost messages, human drivers and junction rules to see what breaks. Looks like a road map with a planner beside it, similar to a maps app.")
r("An interactive map simulation of self-driving cars across seven made-up cities.","An interactive map simulation of self-driving cars that talk to each other, across seven made-up cities.")
open('page.html','w').write(s)
