/* ---------- driving by hand, people crossing, and being a pedestrian yourself. Runs inside the page script, after console.js. ---------- */
// driving
let wheelAt=0,hudSeen='';
function takeWheel(){if(journeyLive())pfollow=false;const r=DR.start();if(!r.ok)return say(r.reason,'bad');setFocus(ownRef(),true);sp(1);if(paused)$('pause').click();cam.z=Math.max(cam.z,4);setFollow(true);$('hud').hidden=false;$('gl').focus({preventScroll:true});say('You are driving. Keys: W A S D, Q E.');UI.sheet('peek');wheelText();dirty=true}
function wheelText(){$('wheel').textContent=DR.active?'Auto drive':'Drive myself';$('hsafe').setAttribute('aria-pressed',DR.safe)}
DR.onStop=()=>{UI.sheet('half');$('hud').hidden=true;wheelText();if(sim.me)say('The car drives itself again.')};
DR.onEvent=t=>say(t);
$('wheel').onclick=()=>DR.active?DR.stop():takeWheel();$('hoff').onclick=()=>DR.stop();
$('hsafe').onclick=()=>{DR.safe=!DR.safe;wheelText();say(DR.safe?'Safety help on: the car still brakes for vehicles, people and booked junctions.':'Safety help off: nothing brakes for you now.')};
$('hu').onclick=()=>DR.uturn();
$('godrive').onclick=()=>{$('go').click();if(sim.me)takeWheel()};
const PADS={tl:()=>DR.turn('left'),tr:()=>DR.turn('right'),ll:()=>DR.lane(-1),lr:()=>DR.lane(1)};
for(const b of document.querySelectorAll('.hudkeys button')){const k=b.dataset.d;
 if(PADS[k]){b.onclick=()=>{PADS[k]();wheel(true)};continue}
 const set=v=>e=>{e.preventDefault();DR.press(k,v);b.classList.toggle('down',v);if(v)try{b.setPointerCapture(e.pointerId)}catch(x){}};
 b.onpointerdown=set(true);b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>{DR.press(k,false);b.classList.remove('down')};b.oncontextmenu=e=>e.preventDefault()}
const DKEYS={ArrowUp:'go',KeyW:'go',ArrowDown:'brake',KeyS:'brake',Space:'brake',ArrowLeft:'ll',KeyA:'ll',ArrowRight:'lr',KeyD:'lr',KeyQ:'tl',KeyE:'tr',KeyU:'u'};
const typing=e=>/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)&&e.target.type!=='range';
addEventListener('keydown',e=>{if(!DR.active||typing(e)||e.ctrlKey||e.metaKey||e.altKey)return;const k=DKEYS[e.code];if(!k)return;if(e.code==='Space'&&e.target.tagName==='BUTTON'&&!e.target.closest('#hud'))return;
 e.preventDefault();e.stopPropagation();if(k==='go'||k==='brake'){DR.press(k,true);document.querySelector(`[data-d=${k}]`).classList.add('down')}else if(!e.repeat){k==='u'?DR.uturn():PADS[k]();wheel(true)}},true);
addEventListener('keyup',e=>{const k=DKEYS[e.code];if(k==='go'||k==='brake'){DR.press(k,false);document.querySelector(`[data-d=${k}]`).classList.remove('down')}if(DR.active&&e.code==='Space'&&!typing(e)){e.preventDefault()}},true);
addEventListener('blur',()=>{for(const k of['go','brake']){DR.press(k,false);document.querySelector(`[data-d=${k}]`).classList.remove('down')}});
const dist_=m=>m>=950?km(m):Math.max(0,Math.round(m/10)*10)+' m';
function wheel(force){
 if(!DR.active){if(!$('hud').hidden){$('hud').hidden=true;wheelText()}return}
 const s=DR.status();if(!s)return;
 $('hv').textContent=Math.round(s.kmh);$('hv').parentNode.classList.toggle('over',s.over);$('hl').textContent=s.limit;
 const p=PE.waitingFor(sim.me),g=s.guide;
 const head=s.dead?'The car cannot move':s.uturn?'Turning around':g?'Turn '+g.dir+(g.dist<25?' now':' in '+dist_(g.dist)):s.left<400?'Your stop is in '+dist_(s.left):'Keep going for '+dist_(s.left);
 let m='';if(p)m=(p.told?'A car ahead says people are crossing in ':'People crossing in ')+dist_(p.d);
 else if(s.wrongLane)m='Move to the '+s.wrongLane+' lane to turn '+s.going;
 else if(s.junction!==null&&s.junction<90)m=(s.clear?'Clear to go ':'Others have booked this junction, ')+(s.clear?(s.going&&s.going!=='back'?s.going:'ahead'):'wait');
 else if(s.over)m='You are over the limit';else if(sim.t-(DR.msgAt||-99)<4&&DR.msg)m=DR.msg;else m=s.name+(s.lanes>1?', lane '+(s.lane+1)+' of '+s.lanes:'');
 if($('hg').textContent!==head)$('hg').textContent=head;if($('hm').textContent!==m)$('hm').textContent=m;
 for(const[k,d]of[['tl','left'],['tr','right']]){const b=document.querySelector(`[data-d=${k}]`),on=s.blink===d;if((b.getAttribute('aria-pressed')==='true')!==on)b.setAttribute('aria-pressed',on)}}

// standing at a stop: go on whenever you like
function parkedOne(){const own=sim.me&&(!focus||isOwn(focus)),c=own?sim.me:focus&&focus.c;return c&&c.parked&&!c.dead&&(c.mine||c.ctl)?{c,own}:null}
function contPanel(){const p=RP?null:parkedOne();$('contbox').hidden=!p;if(!p)return;const{c}=p,side=c.ctl&&c.ctl.pulled,left=(c.stay||15)-c.dwell;
 const t=side?'Standing at the side of the road':c.charge?(c.queue?'Waiting for a free charger':'Charging, '+Math.round(c.bat*100)+'%'):'Stopped at '+full(c.stops[0])+(left>0&&left<1e5?', leaves in '+mins(left)+(forYou(left)?' ('+forYou(left)+')':''):'');
 if($('conttext').textContent!==t)$('conttext').textContent=t}
$('cont').onclick=()=>{const p=parkedOne();if(!p)return;const o=p.own?K.mine:K,side=p.c.ctl&&p.c.ctl.pulled;p.c.dwell=1e6;if(tell(side?o.resume():o.skipStop()))say('Continuing the journey as soon as the road is clear.')};

// people crossing
let pedSaid=-99;PE.onEvent=t=>{if(sim.t-pedSaid>6){pedSaid=sim.t;say(t,'net')}};
$('pedl').onchange=e=>{PE.setLevel(+e.target.value);ST.mark('People crossing: '+e.target.selectedOptions[0].text.toLowerCase());dirty=true};$('pedt').onchange=e=>{PE.tell=e.target.checked;PE.reset();ST.mark(PE.tell?'Vehicles tell each other about people':'Vehicles keep people to themselves')};
function pedPanel(){const s=PE.stats;$('pedn').innerHTML=dl([['Crossed safely',fmt(s.crossed)],['Hit by a vehicle',fmt(s.hits)],['Times a vehicle gave way',fmt(s.yields)],['Warned before seeing them',fmt(s.told)]])}
const CLOTH=['#c0392b','#1f6fb5','#7b3fa0','#0f8a6d','#d07a12','#3b4a57','#b83273','#5d7a1f'],SKIN=['#8d5a3a','#a9704a','#c48a62','#6f4429'];
// one small standing person; feet at x,y
function figure(g,x,y,s,id,step,own){
 const sw=step?Math.sin(step)*.16*s:0;g.lineCap='round';
 g.fillStyle='#0004';g.beginPath();g.ellipse(x,y,.24*s,.1*s,0,0,7);g.fill();
 g.strokeStyle='#26303a';g.lineWidth=.13*s;g.beginPath();g.moveTo(x-.05*s,y-.45*s);g.lineTo(x-.05*s-sw,y);g.moveTo(x+.05*s,y-.45*s);g.lineTo(x+.05*s+sw,y);g.stroke();
 g.strokeStyle=own?'#e8710a':CLOTH[id%8];g.lineWidth=.3*s;g.beginPath();g.moveTo(x,y-.72*s);g.lineTo(x,y-.5*s);g.stroke();
 g.fillStyle=SKIN[id%4];g.beginPath();g.arc(x,y-.98*s,.15*s,0,7);g.fill()}
const manH=()=>clamp(cam.z*2.6,7,30);
function drawPeople(g){
 if(cam.z<1.1)return;const s=manH(),t=sim.t*7;
 PE.each((x,y,h_,st,dx,dy,id)=>{if(!inView(x,y,5))return;const q=R.toScreen(x,y,h_);figure(g,q.x,q.y,s,id,st==='wait'?0:t+id,false)});
 // people at bus stops, and the vehicles that hold back for someone crossing
 for(const p of T.stops){if(!(p.wait>=1)||!inView(p.x,p.y,20)||T.lines[p.line].mode==='metro')continue;const n=Math.min(8,Math.round(p.wait));for(let i=0;i<n;i++){const q=R.toScreen(p.x+(i%4-1.5)*1.1,p.y+(i>3?1.2:0));figure(g,q.x,q.y,s,p.id+i*3,0,false)}}
 if(cam.z>1.8)for(const c of sim.cars){if(!c.pg||c.parked||c.v>7)continue;const p=SM.pose(c);if(!inView(p.x,p.y,5))continue;const q=R.toScreen(p.x,p.y,p.h),r=clamp(cam.z*1.5,7,11);
  g.fillStyle=c.pt0?'#0b5a3a':'#1558e0';g.strokeStyle='#fff';g.lineWidth=1.5;g.beginPath();g.arc(q.x,q.y-r*1.2,r,0,7);g.fill();g.stroke();
  if(c.pt0){g.beginPath();g.arc(q.x,q.y-r*.95,r*.3,-2.4,-.7);g.moveTo(q.x-r*.52,q.y-r*1.5);g.arc(q.x,q.y-r*.95,r*.72,-2.4,-.75);g.stroke()}else figure(g,q.x,q.y-r*.62,r*1.15,2,1.4,false)}}
LAYERS.push({id:'people',name:'People on foot',on:true,draw:drawPeople});buildLayers();

// you, on foot
let pfollow=false,legLines=null,legKey=null,skip=null,footState='';
const journeyLive=()=>!!journey&&!['arrived','cancelled','stranded'].includes(journey.state);
const personPos=()=>pfollow&&journeyLive()?journey.position:null;
function showMe(){if(!journeyLive())return;if(focus)setFocus(null);pfollow=true;cam.z=Math.max(cam.z,3);const p=journey.position;cam.x=p.x;cam.y=p.y;setFollow(true);dirty=true}
const plansClick=$('rplans').onclick;$('rplans').onclick=e=>{const had=journey;plansClick(e);if(journey&&journey!==had){$('rtaxi').innerHTML='';footState='';UI.sheet('peek');showMe()}};
$('rwatch').onclick=()=>{if(journeyLive())showMe();else{const r=rideRef();if(r)setFocus(r)}};$('footme').onclick=showMe;
// the piece of a line between two of its stops
function rideLine(l){const L_=T.lines[l.line],geo=T.geometry(L_),pts=geo[l.mode==='metro'?0:l.from.dir]||geo[0],at=s=>{let b=0,m=1e18;pts.forEach((p,i)=>{const d=(p[0]-s.x)**2+(p[1]-s.y)**2;if(d<m){m=d;b=i}});return b},a=at(l.from),b=at(l.to);const cut=a<=b?pts.slice(a,b+1):pts.slice(b,a+1).reverse();return[[l.from.x,l.from.y],...cut,[l.to.x,l.to.y]]}
function buildLegs(){const c=journey.choice;if(legKey===c)return;legKey=c;let at={x:V.nodes[c.fromNode].x,y:V.nodes[c.fromNode].y};legLines=c.legs.map(l=>{if(l.mode==='walk'){const to=l.to?{x:l.to.x,y:l.to.y}:{x:V.nodes[l.toNode].x,y:V.nodes[l.toNode].y},p=T.footpath(at,to).pts.map(p=>[p.x,p.y]);at=to;return{walk:true,p:Smooth.round(p,6)}}at={x:l.to.x,y:l.to.y};return{color:l.color,p:Smooth.round(rideLine(l),10)}});
 $('footsteps').innerHTML=c.legs.map(l=>`<i style="flex:${Math.max(.6,Math.sqrt((l.time+(l.wait||0))/60)).toFixed(2)};--c:${l.mode==='walk'?'#e8710a':l.color}"></i>`).join('')}
function endSkip(){if(!skip)return;const p=skip.speed;skip=null;sp(p);$('footskip').textContent='Skip ahead'}
$('footskip').onclick=()=>{if(skip)return endSkip();if(!journeyLive())return;skip={key:journey.state+journey.index,speed};sp(20);if(paused)$('pause').click();$('footskip').textContent='Stop skipping'};
$('footpass').onclick=()=>{journey.letGo(!journey.passing);footPanel()};$('footoff').onclick=()=>{journey.getOff(!journey.leaving);footPanel()};
const near1=s=>s<60?'less than a minute':mins(s);
function footPanel(){const on=journeyLive()&&!RP&&!DR.active;$('foot').hidden=!on||!$('contbox').hidden;if(!journeyLive()){pfollow=false;endSkip();return}
 buildLegs();const j=journey,l=j.leg,n=l&&l.number,what=l&&l.mode==='metro'?'Metro':'Bus';let a='',b='';
 const eta=sec=>forYou(sec)?' ('+forYou(sec)+')':'';
 if(j.state==='walking'){a='Walking to '+(l.to?l.to.name:full(l.toNode));b=near1(j.due)+' to go'+eta(j.due)+(l.to?'. Then '+(j.choice.legs[j.index+1]?.mode==='metro'?'metro ':'bus ')+(j.choice.legs[j.index+1]?.number||''):'')}
 else if(j.state==='waiting'){const w=Math.round(l.from.wait);a=what+' '+n+(j.due<40?' is arriving':' in '+near1(j.due));b=(j.due>=40&&forYou(j.due)?forYou(j.due)+'. ':'')+'At '+l.from.name+(w>=1?' with '+w+(w===1?' other':' others'):'')+(j.passing?'. Letting this one go':'')}
 else if(j.state==='riding'){const q=j.nextStop(),v=j.vehicle,k=j.stopsLeft();a='On '+(l.mode==='metro'?'metro ':'bus ')+n+' to '+l.to.name;b=(j.leaving?'Getting off at '+(q?q.name:'the next stop'):'Next: '+(q?q.name:'')+(k>1?', '+k+' stops to go':', your stop'))+(v&&v.load!==undefined?'. '+v.load+' people on board':'')}
 if($('foothead').textContent!==a)$('foothead').textContent=a;if($('footsub').textContent!==b)$('footsub').textContent=b;
 [...$('footsteps').children].forEach((e,i)=>{e.className=(i<j.index?'on':i===j.index?'on now':'')});
 $('footpass').hidden=j.state!=='waiting';$('footpass').textContent=j.passing?'Take the next one':'Let it go';$('footoff').hidden=j.state!=='riding';$('footoff').textContent=j.leaving?'Stay on':'Get off next';$('footme').hidden=pfollow&&follow;
 if(skip&&(skip.key!==j.state+j.index||j.state==='waiting'&&j.due<20||j.state==='riding'&&j.stopsLeft()<=1&&j.due===-1))endSkip()}
const wl=LAYERS.find(l=>l.id==='walker');wl.draw=g=>{if(!journeyLive())return;buildLegs();
 legLines.forEach((l,i)=>{if(i<journey.index)return;g.lineCap=g.lineJoin='round';const run=()=>{g.beginPath();l.p.forEach((p,k)=>{const q=R.toScreen(p[0],p[1]);k?g.lineTo(q.x,q.y):g.moveTo(q.x,q.y)});g.stroke()};
  if(l.walk){g.strokeStyle='#fff';g.lineWidth=7;g.setLineDash([.1,11]);run();g.strokeStyle='#e8710a';g.lineWidth=5;run();g.setLineDash([])}else{g.globalAlpha=.85;g.strokeStyle='#fff';g.lineWidth=8;run();g.strokeStyle=l.color;g.lineWidth=5;run();g.globalAlpha=1}});
 const p=journey.position;if(!p)return;const q=R.toScreen(p.x,p.y),riding=journey.state==='riding';g.fillStyle='#e8710a40';g.strokeStyle='#e8710a';g.lineWidth=2.5;g.beginPath();g.ellipse(q.x,q.y,16,9,0,0,7);g.fill();g.stroke();
 figure(g,q.x,q.y-(riding?10:0),Math.max(22,manH()*1.25),1,journey.state==='walking'?sim.t*7:0,true)};

// keep what is followed clear of the panel that lies over the map
const viewShift=()=>!$('hud').hidden?($('hud').offsetHeight)*.45:!$('foot').hidden&&h<520?-$('foot').offsetHeight*.45:0;
let streetAt=0;
function streetTick(t){if(DR.active)wheel();if(t-streetAt<250)return;streetAt=t;contPanel();footPanel();if(tab==='city')pedPanel();PE.watch=focus&&focus.c}
function streetDraw(g){if(!DR.active)return;const c=sim.me,k=c&&c.r[c.i+1];if(k===undefined)return; // the way you are about to take
 const seg=(id,lat)=>{const x=V.edges[id],a=V.nodes[x.a],l=Math.min(lat,x.lanes-1);const o=x.rev<0?((x.lanes-1)/2-l)*3.5:(x.lanes-1-l+.5)*3.5;return Smooth.setSeg(Smooth.seg(),a.x,a.y,x.dx,x.dy,x.L,x.z0,x.z1,o+(x.o0||0),o+(x.o1||0))};
 const e=V.edges[c.e],f=V.edges[k],pts=Smooth.chain([seg(c.e,c.lat),seg(k,c.lat)],5,Math.max(0,e.L-22),Math.min(30,f.L*.7)),n=pts.length,s=DR.status();
 g.strokeStyle=s&&s.clear===false?'#c8362c':'#fff';g.globalAlpha=.9;g.lineWidth=clamp(cam.z*.9,3,8);g.lineCap=g.lineJoin='round';g.beginPath();let q,m;for(let i=0;i<n;i+=3){m=q;q=R.toScreen(pts[i],pts[i+1],pts[i+2]);i?g.lineTo(q.x,q.y):g.moveTo(q.x,q.y)}g.stroke();
 if(m){const an=Math.atan2(q.y-m.y,q.x-m.x),r=clamp(cam.z*3,8,20);g.beginPath();g.moveTo(q.x-r*Math.cos(an-.6),q.y-r*Math.sin(an-.6));g.lineTo(q.x,q.y);g.lineTo(q.x-r*Math.cos(an+.6),q.y-r*Math.sin(an+.6));g.stroke()}g.globalAlpha=1}
wheelText();
