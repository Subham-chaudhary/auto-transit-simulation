/* ---------- add-on panels: spectate and control, rides, replay, parking, layers. Runs inside the page script. ---------- */
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const plateOf=ref=>(ref&&ref.m>=0&&T.info(ref)?.plate)||K.plate(ref);
const press=(id,v)=>$(id).setAttribute('aria-pressed',!!v);
const tell=(r,good)=>{if(r&&r.ok){if(good)say(good);return true}say((r&&r.reason)||'That is not possible right now.','bad');return false};
const openTab=t=>$('tabs').querySelector(`[data-t=${t}]`).click();

/* spectate */
let specMode='';
function specShow(){const on=!!focus&&!isOwn(focus),own=!on&&(!!sim.me||done);$('spec').hidden=$('sact').hidden=!on;$('trip').hidden=$('tact').hidden=!own;$('carnone').hidden=on||own;$('carbody').hidden=!on&&!own;
 $('planbusy').hidden=!sim.me;$('plan').hidden=!!sim.me||!!picking;$('card').hidden=!on||LEVELS.includes(tab)}
function specStart(ref){const r=K.spectate(ref);if(!r.ok){say(r.reason,'bad');return false}H.follow(1800);lastFollow=sim.t;specMode='';specRoutes=[];$('slog').innerHTML='';return true}
let specRoutes=[];
function specInfo(){
 if(!focus||isOwn(focus))return;const i=K.info(),nx=K.nextTrip&&K.nextTrip();
 $('snext').hidden=!nx||!!K.spectated;if(nx)$('snext').textContent='Follow its next trip, to '+nx.to;
 if(!i||!K.spectated){headText('carhead','Trip ended','');$('sto').textContent='';$('sdl').innerHTML=$('sdl2').innerHTML=$('smore').textContent='';$('sctl').hidden=true;$('stake').hidden=true;return}
 const bus=focus.m>=0&&T.info({m:focus.m,c:null}),tx=focus.m>=0&&TX.isFleet(focus.m)?TX.occupancy(focus.m):null;
 headText('carhead',bus?bus.plate:i.number,(bus?'Bus '+bus.name:tx?(tx==='free'?'Free taxi':'Taxi with a passenger'):i.type)+', '+i.state+(i.waiting?': '+i.waiting:'')+'.');
 html($('sdl'),dl([['Time left',i.timeLeft==null?'Unknown':two(i.timeLeft)],['Distance left',i.distanceLeft==null?'Unknown':km(i.distanceLeft)],['Speed',Math.round(i.speed)+' km/h'],['Battery',Math.round((i.battery||0)*100)+'%'],...(bus?[['Passengers',bus.passengers+' of '+bus.capacity],['Next stop',esc(bus.nextStop)]]:[])]));
 html($('sdl2'),dl([['Limit here',Math.round(i.limit)+' km/h'],['Behind schedule',mins(Math.max(0,bus?bus.lateSeconds:i.delay||0))]]));
 $('sto').textContent=i.destination?'To '+i.destination:'';
 $('smore').textContent=[(i.road&&i.road!=='unnamed road'?i.road+', ':'')+(i.city||'between cities'),i.origin&&'From '+i.origin,i.following?'Behind '+(i.following.number||i.following.plate||i.following)+(i.following.gap!=null?', '+Math.round(i.following.gap)+' m ahead':''):'','Hears '+i.hearsCount+' vehicles'].filter(Boolean).join('. ')+'.';
 $('stake').hidden=!!bus;$('stake').textContent=i.controlled?'Hand back control':'Take control';$('sctl').hidden=!i.controlled||!!bus;
 if(i.controlled){press('shurry',i.hurry);$('spull').textContent=/side/.test(i.state)?'Drive on':'Pull over';
  const key=i.stops.map(s=>s.node).join();if(key!==$('sstops').dataset.k){$('sstops').dataset.k=key;$('sstops').innerHTML=i.stops.map((s,j)=>`<div class="stop3"><b>${j===i.stops.length-1?'P':j+1}</b><span>${esc(s.name)}</span><button data-up="${j}" aria-label="Move ${esc(s.name)} up" ${j?'':'disabled'}>▲</button><button data-rm="${j}" aria-label="Remove ${esc(s.name)}" ${i.stops.length>1?'':'disabled'}>×</button></div>`).join('')}}
 const d=(i.decisions||[]).slice(-8).reverse().map(x=>`<li>${esc(x.text||x)}</li>`).join('');if($('slog').dataset.h!==d){$('slog').dataset.h=d;$('slog').innerHTML=d||'<li>No decisions yet</li>'}}
$('stake').onclick=()=>{const c=K.info()?.controlled;if(tell(c?K.handBack():K.takeOver()))say(c?'It decides for itself again.':'You are in control of this vehicle now.');specInfo()};
$('sstop').onclick=()=>{setFocus(null);if(sim.me){setFocus(ownRef(),true)}specShow()};
$('snext').onclick=()=>{const r=K.acceptNextTrip();if(tell(r)){const s=K.spectated;setFocus({m:s.m,c:s.c},true,true)}};
$('spull').onclick=()=>{const side=/side/.test(K.info()?.state||'');tell(side?K.resume():K.pullOver());specInfo()};
$('sturn').onclick=()=>tell(K.turnAround(),'It will turn around as soon as that is safe.');
$('shurry').onclick=()=>{tell(K.setHurry(!K.info().hurry));specInfo()};
$('sskip').onclick=()=>tell(K.skipStop());
for(const[id,fn]of[['sfood','findFood'],['scharge','findCharger'],['spark','findParking']])$(id).onclick=()=>{const r=K[fn]();if(tell(r))say('Added '+r.place+'.')};
$('sadd').onclick=()=>{specMode='add';hint('Tap the map to add a stop')};$('sdest').onclick=()=>{specMode='dest';hint('Tap the map to set the destination')};
$('sspeed').oninput=e=>{const v=+e.target.value,auto=v<=5;$('sspeedv').textContent=auto?'automatic':v+' km/h';K.setPreferredSpeed(auto?null:v)};
$('sstops').onclick=e=>{const b=e.target.closest('button');if(!b)return;tell(b.dataset.rm!==undefined?K.removeStop(+b.dataset.rm):K.moveStop(+b.dataset.up,+b.dataset.up-1));specInfo()};
$('sroutes').onclick=()=>{const r=K.routes(3);if(!tell(r))return;const l=r.routes||r.choices||[];$('srl').innerHTML=l.map((x,j)=>`<button class="rt" data-r="${j}"><strong>${two(x.minutes*60)}</strong><strong>${km(x.km*1000)}</strong><span>${esc(x.via||'')}</span><span></span></button>`).join('')||'<p class="note">Only one way leads there.</p>'};
$('srl').onclick=e=>{const b=e.target.closest('button');if(b&&tell(K.setRoute(+b.dataset.r),'New route set.'))$('srl').innerHTML=''};
K.onEvent=(type,text)=>{if(text)say(text,/crash|towed/i.test(text)?'bad':'car')};
// own car
$('mpull').onclick=()=>{const side=/side/.test(K.info(ownRef())?.state||'');tell(side?K.mine.resume():K.mine.pullOver(),side?'Joining the road again when there is a gap.':'Pulling over at the side of the road.')};
$('mturn').onclick=()=>tell(K.mine.turnAround(),'Turning around as soon as that is safe.');
$('mspeed').oninput=e=>{const v=+e.target.value,auto=v<=5;$('mspeedv').textContent=auto?'automatic':v+' km/h';K.mine.setPreferredSpeed(auto?null:v)};
// find by number
$('fq').oninput=()=>{const q=$('fq').value.trim(),l=q.length>1?K.find(q,8):[];$('fl').innerHTML=l.map((x,i)=>`<button class="pl" data-i="${i}">${esc(x.plate)}<span>${CLASS_NAMES[x.type]||esc(x.type)}, ${esc(x.city)}</span></button>`).join('')||(q.length>1?'<p class="note">No vehicle on the road has that number.</p>':'');$('fl').onclick=e=>{const b=e.target.closest('button');if(b)setFocus({m:l[+b.dataset.i].ref.m,c:l[+b.dataset.i].ref.c})}};

/* rides */
let plans=[],journey=null,ride=null;
const ends=()=>[stops[0],stops[stops.length-1]];
const legText=l=>l.mode==='walk'?'walk '+mins(l.time):(l.mode==='metro'?'metro ':'bus ')+l.number;
function rideHead(){const[a,b]=ends();$('rfrom').textContent=full(a)+' → '+full(b)}
$('rfind').onclick=()=>{$('rplans').innerHTML='<p class="note">Looking…</p>';setTimeout(()=>{const[a,b]=ends();plans=T.plan(a,b);
 $('rplans').innerHTML=plans.map((p,i)=>`<button class="rt" data-i="${i}"><strong>${two(p.eta)}</strong><span>${mins(p.range[0])} to ${mins(p.range[1])}</span><span class="legs">${p.legs.map(l=>`<b data-ic="${l.mode==='walk'?'walk':l.mode==='metro'?'road':'bus'}">${esc(l.mode==='walk'?mins(l.time):l.number)}</b>`).join('')}</span><span>Car ${mins(p.drive)}</span></button>`).join('')||'<p class="note">No bus or metro connects these places.</p>';
 const q=['taxi','auto'].map(k=>[k,TX.quote(a,b,k)]);$('rtaxi').innerHTML=q.map(([k,x])=>`<button class="rt" data-k="${k}"><strong>${k==='taxi'?'Taxi':'Auto-rickshaw'}</strong><strong>₹${x.price}</strong><span>${x.waitS==null?'None free':'Here in '+mins(x.waitS)+(forYou(x.waitS)?'<small>'+forYou(x.waitS)+'</small>':'')}</span><span>Ride ${mins(x.rideS)}</span></button>`).join('')},30)};
$('rplans').onclick=e=>{const b=e.target.closest('button');if(!b)return;journey=T.startJourney(plans[+b.dataset.i]);$('rplans').innerHTML='';$('rlog').innerHTML='';logRide('Journey started.');for(const x of journey.events)logRide(x.text)};
$('rtaxi').onclick=e=>{const b=e.target.closest('button');if(!b)return;const[a,c]=ends(),r=TX.requestRide(a,c,{kind:b.dataset.k});if(!r)return logRide('No taxi can serve this trip.');ride={id:r.id,last:''};$('rtaxi').innerHTML='';logRide('Booked for about ₹'+r.price+'.')};
const logRide=t=>{const l=document.createElement('li'),s=document.createElement('time');s.textContent=stamp(sim.t);l.append(s,t);$('rlog').prepend(l)};
T.onEvent=e=>logRide(e.text);
const RS={waiting:'Looking for a free one.',coming:'It is on its way to you.',arrived:'It is here. Getting in.',riding:'On the way.',done:'Ride finished.',cancelled:'Ride cancelled.','gave up':'Nobody was free in time.'};
let rideSeen='';
const rideRef=()=>journey&&journey.ref()||ride&&TX.status(ride.id)?.ref||null;
$('rwatch').onclick=()=>{const r=rideRef();if(r){setFocus(r)}else if(journey){const p=journey.position;setFollow(false);cam.x=p.x;cam.y=p.y;cam.z=Math.max(cam.z,1.5);dirty=true}};
$('rstop').onclick=()=>{if(journey)journey.cancel();if(ride)TX.cancel(ride.id);journey=ride=null;logRide('Stopped.');ridesPanel()};
$('hold').onchange=e=>{T.setControl({holding:e.target.checked});T.resetStats()};$('bprio').onchange=e=>{T.setControl({priority:e.target.checked});T.resetStats()};
function ridesPanel(){rideHead();const live=journey&&!['arrived','cancelled','stranded'].includes(journey.state),st=ride&&TX.status(ride.id);
 $('rwatch').hidden=!live&&!(st&&st.ref);$('rstop').hidden=!live&&!(st&&!['done','cancelled','gave up'].includes(st.status));
 if(st&&st.status!==ride.last){ride.last=st.status;logRide((RS[st.status]||st.status)+(st.ref&&st.status==='coming'?' Number '+plateOf(st.ref)+'.':''))}
 html($('rnow'),live?esc({walking:'Walking',waiting:'Waiting for '+(journey.leg?.number||''),riding:'Riding '+(journey.leg?.number||'')}[journey.state]||''):st&&st.etaS!=null&&!['done','cancelled'].includes(st.status)?(st.status==='riding'?'Arriving in ':'Here in ')+two(st.etaS):'');
}
function transitPanel(){const s=T.stats(),o=s.overall,x=TX.stats();$('rstats').innerHTML=dl([['Buses on time',Math.round(o.onTime*100)+'%'],['Average delay',mins(Math.max(0,o.delay))],['Average wait',mins(o.wait)],['Passengers carried',fmt(o.carried)],['Left behind, bus full',fmt(o.leftBehind)],['Measured for',mins(s.seconds)],['Free taxis',fmt(x.free)],['Average taxi wait',mins(x.waitAvg)]])}

/* replay */
const recs=[];let RP=null,rpClosed=null;
const recName=r=>r.name||'Recording';
function recList(){$('reclist').innerHTML=recs.map((r,i)=>`<button class="pl" data-i="${i}">${esc(recName(r))}<span>${mins(r.n/5)}</span></button>`).join('')||'<p class="note">No recordings yet.</p>'}
async function savedList(){try{const l=await Rec.list();$('savedlist').innerHTML=l.map(x=>`<button class="pl" data-id="${esc(x.id)}">${esc(x.name)}<span>Saved, ${Math.round((x.size||0)/1024)} kB</span></button>`).join('')}catch(e){}}
async function keep(r){if(!r||!r.n)return say('Nothing to save yet. Follow a vehicle or start a trip first.','bad');recs.unshift(r);recList();try{await Rec.save(r);savedList()}catch(e){}openReplay(r)}
$('rec').onclick=()=>{if(Rec.recording){const r=Rec.stop();press('rec',false);$('rec').textContent='Record';keep(r);return}
 if(!focus){hint('Start a trip or tap a vehicle first');setTimeout(()=>hint(''),2500);return}
 Rec.start(isOwn(focus)?null:{m:focus.m,c:focus.c});press('rec',true);$('rec').textContent='Stop recording'};
$('bbox').onclick=()=>keep(Rec.blackbox());$('cbox').onclick=()=>keep(Rec.crashBox);
$('reclist').onclick=e=>{const b=e.target.closest('button');if(b)openReplay(recs[+b.dataset.i])};
$('savedlist').onclick=async e=>{const b=e.target.closest('button');if(!b)return;const id=isNaN(b.dataset.id)?b.dataset.id:+b.dataset.id;try{openReplay(await Rec.load(id))}catch(x){say('That recording could not be opened.','bad')}};
let wasPaused=false;
function openReplay(r){if(!RP)wasPaused=paused;RP=Recorder.play(r);if(!paused)$('pause').click();$('rp').hidden=false;$('rpt').max=RP.duration;const types=[...new Set(r.events.map(e=>e.type))].sort();$('rpf').innerHTML='<option value="">All events</option>'+types.map(t=>`<option>${esc(t)}</option>`).join('');$('why').hidden=true;setFollow(false);cam.z=Math.max(cam.z,2.2);rpEvents();rpSeek(0);openTabQuiet('replay')}
const openTabQuiet=t=>{if(tab!==t)openTab(t)};
function closeReplay(){RP=null;$('rp').hidden=true;if(!wasPaused&&paused)$('pause').click();dirty=true}
$('rpx').onclick=closeReplay;
let rpHits=[];
function rpEvents(){const f={};if($('rpf').value)f.type=$('rpf').value;const q=$('rpq').value.trim();if(q)f.text=q;rpHits=RP.events(f);
 $('rpe').innerHTML=rpHits.slice(0,250).map((e,i)=>`<li class="${/crash|near miss|lost/.test(e.type)?'bad':''}"><button data-i="${i}"><time>${stamp(e.t)}</time>${esc(e.text)}</button></li>`).join('')||'<li>No event matches.</li>';$('rpn').textContent=fmt(rpHits.length)+' events'+(rpHits.length>250?', the first 250 are shown':'')}
$('rpf').onchange=rpEvents;$('rpq').oninput=rpEvents;
$('rpe').onclick=e=>{const b=e.target.closest('button');if(!b)return;const ev=rpHits[+b.dataset.i];rpSeek(ev.t);const y=RP.why(ev);$('why').hidden=!y||!/crash|near miss/.test(ev.type);if(y)$('why').innerHTML='<b>Why did this happen?</b><p>'+esc(y.summary||y.text||'')+'</p>'+(y.events||y.chain||[]).slice(-12).map(x=>`<div class="note">${stamp(x.t)} ${esc(x.text)}</div>`).join('')};
function rpSeek(t){RP.seek(t);dirty=true}
$('rpt').oninput=e=>{RP.pause();rpSeek(+e.target.value)};$('rpp').onclick=()=>{RP.playing?RP.pause():RP.play();dirty=true};$('rpb').onclick=()=>{RP.pause();RP.step(-1);dirty=true};$('rpn1').onclick=()=>{RP.pause();RP.step(1);dirty=true};
$('rps').onchange=e=>RP.speed=+e.target.value;
function replayTick(ms){if(!RP)return;if(RP.playing){RP.tick(ms/1000);dirty=true}$('rpt').value=RP.time;$('rpc').textContent=stamp(RP.time)+' of '+stamp(RP.duration);$('rpp').textContent=RP.playing?'Pause':'Play'}
function replayState(base){const a=RP.at(RP.time);if(a.followed){cam.x=a.followed.x;cam.y=a.followed.y}base.cars=a.cars;base.cam=cam;base.clusters=[];base.bubble=a.bubble;base.route=[];base.alts=[];base.markers=[];base.hazards=[];return base}
function replayPanel(){$('cbox').hidden=!Rec.crashBox;const f=Rec.followed;$('recwho').textContent=Rec.recording?'Recording '+(f?plateOf(f.c&&f.c.mine?ownRef():f):''):f?'Ready: '+plateOf(f.c&&f.c.mine?ownRef():f):'Choose a vehicle first'}

/* parking and charging */
const facs=PK.facilities;
$('pkf').innerHTML='<option value="">Choose a car park or charger</option>'+W.cities.map((c,i)=>`<optgroup label="${c.name}">`+facs.filter(f=>f.city===i&&f.kind!=='roadside bays').map(f=>`<option value="${f.id}">${esc(f.name)}</option>`).join('')+'</optgroup>').join('');
$('pkm').onchange=e=>{PK.setMode(e.target.value);PK.resetStats()};
const fac=()=>$('pkf').value===''?null:facs[+$('pkf').value];
$('pkf').onchange=()=>{const f=fac();if(f){setFollow(false);cam.x=f.x;cam.y=f.y;cam.z=Math.max(cam.z,1.2);dirty=true}parkPanel()};
$('pko').onclick=()=>{const f=fac();if(f)PK.setOpen(f.id,!f.open);parkPanel()};$('pkb').onclick=()=>{const f=fac();if(f)PK.addBays(f.id,10);parkPanel()};$('pkx').onclick=()=>{const f=fac();if(f)f.brokenFast+f.brokenNormal?PK.repair(f.id):PK.breakCharger(f.id,f.fast+f.normal);parkPanel()};
$('school').onchange=e=>{Streetlife.setActive(W,H,e.target.checked);dirty=true};
function parkPanel(){const o=PK.overview(),f=fac();$('pkact').hidden=!f;
 if(f){$('pko').textContent=f.open?'Close it':'Open it';$('pkx').hidden=!(f.fast+f.normal);$('pkx').textContent=f.brokenFast+f.brokenNormal?'Repair chargers':'Break its chargers';$('pkt').textContent=(f.open?'':'Closed. ')+f.occupied+' of '+f.bays+' bays taken'+(f.fast+f.normal?', '+(f.busyFast+f.busyNormal)+' of '+(f.fast+f.normal)+' chargers in use, '+f.queue.length+' waiting':'')+'.'}
 $('pkl').innerHTML=dl([['Bays taken',fmt(o.occupied)+' of '+fmt(o.bays)],['Charging now',fmt(o.charging)+' of '+fmt(o.chargers)],['Looking for a place',fmt(o.searching)],['Average search',mins(o.averageSearchSeconds||0)],['Waiting to charge',fmt(o.queued)],['Average charger wait',mins(o.averageChargeWaitSeconds||0)]])}

/* layers */
const inView=(x,y,m=0)=>Math.abs(x-cam.x)<w/2/cam.z+m&&Math.abs(y-cam.y)<h/2/cam.z+m;
function drawLines(g,mode,only){for(const l of T.lines){if(only&&l!==only)continue;if((l.mode==='metro')!==(mode==='metro'))continue;g.strokeStyle=l.color;g.globalAlpha=mode==='metro'?.95:.7;g.lineWidth=mode==='metro'?5:2.5;g.lineJoin='round';for(const pl of T.geometry(l)){g.beginPath();for(let i=0;i<pl.length;i++){const q=R.toScreen(pl[i][0],pl[i][1]);i?g.lineTo(q.x,q.y):g.moveTo(q.x,q.y)}g.stroke()}}
 g.globalAlpha=1;if(cam.z>.12)for(const s of T.stops){if(only&&T.lines[s.line]!==only)continue;if((T.lines[s.line].mode==='metro')!==(mode==='metro')||!inView(s.x,s.y))continue;const q=R.toScreen(s.x,s.y),r=cam.z>.6?5:3;g.fillStyle='#fff';g.strokeStyle=T.lines[s.line].color;g.lineWidth=2;g.beginPath();g.arc(q.x,q.y,r,0,7);g.fill();g.stroke()}
 if(mode==='metro')for(const t of T.trains){const p=T.trainPosition(t);if(!p||!inView(p.x,p.y))continue;const q=R.toScreen(p.x,p.y);g.fillStyle=t.line.color;g.strokeStyle='#fff';g.lineWidth=2;g.beginPath();g.roundRect(q.x-9,q.y-6,18,12,4);g.fill();g.stroke()}}
function drawFacs(g,charge){if(cam.z<.1)return;for(const f of facs){const isC=f.kind==='charging station';if(isC!==charge||f.kind==='roadside bays'&&cam.z<.7||!inView(f.x,f.y))continue;const q=R.toScreen(f.x,f.y),full_=isC?(f.busyFast+f.busyNormal)/Math.max(1,f.fast+f.normal-f.brokenFast-f.brokenNormal):f.occupied/Math.max(1,f.bays),r=cam.z>.4?10:6;
  g.fillStyle=!f.open?'#6b7280':full_>.9?'#b3261e':isC?'#0b7a4b':'#1558e0';g.beginPath();g.roundRect(q.x-r,q.y-r,r*2,r*2,4);g.fill();g.strokeStyle='#fff';g.lineWidth=1.5;g.stroke();g.fillStyle='#fff';
  if(r>8){if(isC){g.beginPath();g.moveTo(q.x+1,q.y-7);g.lineTo(q.x-4,q.y+1);g.lineTo(q.x,q.y+1);g.lineTo(q.x-1,q.y+7);g.lineTo(q.x+4,q.y-1);g.lineTo(q.x,q.y-1);g.fill()}else{g.font='800 13px Overpass,sans-serif';g.textAlign='center';g.fillText('P',q.x,q.y+5)}}}}
LAYERS.push({id:'bus',name:'Bus lines and stops',on:false,draw:g=>drawLines(g,'bus')},...(W.real?[]:[{id:'metro',name:'Metro',on:true,draw:g=>drawLines(g,'metro')}]),{id:'park',name:'Car parks',on:false,draw:g=>drawFacs(g,false)},{id:'charge',name:'Charging stations',on:false,draw:g=>drawFacs(g,true)},
 {id:'walker',name:'My journey',on:true,draw(g){if(!journey||['arrived','cancelled'].includes(journey.state))return;const p=journey.position;if(!p)return;const q=R.toScreen(p.x,p.y);g.fillStyle='#e8710a';g.strokeStyle='#fff';g.lineWidth=3;g.beginPath();g.arc(q.x,q.y,9,0,7);g.fill();g.stroke()}});
buildLayers();
recList();savedList();rideHead();

/* real city: time of day, bus times, credits */
const hhmm=s=>{s=Math.floor(((s%86400)+86400)%86400/60);return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')};
let btDir=0,btLine=null,btKey='';
function busTimes(){ // next departures of the chosen route
 if(!T.real||!btLine)return;const tt=T.timetable(btLine)[btDir],now_=T.clock(),l=tt.times,next=[...l.filter(x=>x.t>=now_),...l].slice(0,4),key=btLine.id+'|'+btDir+'|'+Math.floor(now_/60);if(key===btKey)return;btKey=key;
 $('btn').innerHTML=l.length?`<div>${next.map(x=>`<b>${hhmm(x.t)}</b>`).join('')}</div><p class="note">${l.length} a day, first ${hhmm(l[0].t)}, last ${hhmm(l[l.length-1].t)}</p>`:'<p class="note">No times published</p>';
 for(const b of $('btd').children)b.setAttribute('aria-pressed',+b.dataset.d===btDir);
 $('bts').innerHTML=tt.stops.map(s=>`<li><span>${esc(s.name)}</span><span>${s.after<60?'':'+'+Math.round(s.after/60)+' min'}</span></li>`).join('');
 $('bta').textContent=l.map(x=>hhmm(x.t)).join(', ')}
function busPick(l){btLine=l;btDir=0;btKey='';$('btd').innerHTML=l.dirs.map((d,i)=>`<button data-d="${i}" aria-pressed="${!i}">To ${esc(d.to)}</button>`).join('');busTimes();dirty=true}
if(T.real){
 $('bt').hidden=$('credit').hidden=$('clock').hidden=$('todbox').hidden=false;
 $('credit').innerHTML='© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors, CRUT'+UI.tip('Real: roads, lanes where mapped, one-ways, flyovers, names, hospitals, colleges, bus departure times (CRUT, August 2025). Estimated or invented: how much traffic there is, houses, car parks, chargers, food stops, schools, crossings and radio towers.','what is real on this map');
 $('btl').innerHTML=T.lines.map(l=>`<option value="${l.id}">${esc(l.number)}: ${esc(l.dirs[0].from)} to ${esc(l.dirs[0].to)}</option>`).join('');$('btl').onchange=e=>busPick(T.lines[+e.target.value]);busPick(T.lines[0]);
 $('btd').onclick=e=>{const b=e.target.closest('button');if(b){btDir=+b.dataset.d;btKey='';busTimes()}};
 LAYERS.push({id:'busone',name:'Chosen bus route',on:true,draw:g=>{if(tab==='ride'&&btLine&&!journey&&!layer('bus'))drawLines(g,'bus',btLine)}});buildLayers();
 const tick=()=>{const c=hhmm(T.clock());if($('clock').textContent!==c)$('clock').textContent=c;if(tab==='ride')busTimes()};tick();setInterval(tick,300);
 $('tod').value=hhmm(T.clock());$('tod').onchange=e=>{const[a,b]=e.target.value.split(':').map(Number);if(!(a>=0))return;T.setClock(a*60+b);btKey='';tick();say('It is '+e.target.value+' now. Buses follow the timetable from here.','net');dirty=true}}
/* names of areas and squares on the real map: the best known first, then as many as fit */
if(W.realStops){const first=['Patia Square','Jagamara','Khandagiri Square','Jaydev Vihar','Rasulgarh Square','Master Canteen','Baramunda ISBT','Airport','AIIMS','Infocity','Vani Vihar Square','Lingaraj Temple','Kalinga Nagar','Damana Square','Chandrasekharpur','Pokhariput','Dumduma','KIIT Square','Kalpana Square','Sundarpada','VSS Nagar','Mancheswar Station','Palasuni','Pahal','Patrapada','Tamando','Gadakana','Acharya Vihar Square','CRP Square','AG Square','Nayapalli','Saheed Nagar','Laxmi Sagar','Rajmahal Square','Ghatikia','Dhauli Square','Rokat'],at=new Map();
 for(const[n,x,y]of W.realStops){const o=at.get(n);o?o.push([x,y]):at.set(n,[[x,y]])}
 const list=[...new Set([...first.filter(n=>at.has(n)),...at.keys()])].map((n,i)=>{const l=at.get(n);return{n,x:l.reduce((s,p)=>s+p[0],0)/l.length,y:l.reduce((s,p)=>s+p[1],0)/l.length,big:i<first.length}});
 LAYERS.push({id:'areas',name:'Area names',on:true,draw(g){if(cam.z>.6)return;const used=[];g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';const dark=isDark();
  for(const p of list){if(!p.big&&cam.z<.09||!inView(p.x,p.y))continue;const q=R.toScreen(p.x,p.y);g.font=(p.big?'800 14':'600 13')+'px Overpass,system-ui,sans-serif';const a=g.measureText(p.n).width/2+8;if(used.some(u=>Math.abs(u.x-q.x)<u.a+a&&Math.abs(u.y-q.y)<24))continue;used.push({x:q.x,y:q.y,a});g.lineWidth=4;g.strokeStyle=dark?'#10181cdd':'#ffffffdd';g.fillStyle=dark?'#eaf1ec':'#14201a';g.strokeText(p.n,q.x,q.y);g.fillText(p.n,q.x,q.y);if(used.length>40)break}}});buildLayers()}
