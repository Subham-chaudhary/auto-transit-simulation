// node v2/test_recorder.js        steps of 0.2 s (20x), world scale .1
const World2=require('./world2.js'),Meso=require('./meso.js'),M=require('./micro2.js'),Recorder=require('./recorder.js');
const DT=.2,build=World2.build||World2.World2.build,W=build({seed:1,scale:.1});
let fails=0;const check=(ok,text)=>{if(!ok)fails++;console.log((ok?'ok   ':'FAIL ')+text)};
function setup({cfg={},load=.4,ai=3,bi=100,attach=true}={}){const m=new Meso(W,{seed:1});W.cities.forEach((c,i)=>m.setTarget(i,Math.round(c.target*load)));m.fill();m.step(300);
 const H=new M.Hybrid(W,m,cfg),V=H.V,a=V.places[ai],b=V.places[bi],route=M.alternatives(V,[a.node,b.node],33)[0].r;
 const R=attach?Recorder.attach(H):null;H.sim.startTrip('car',route,[b.node]);H.follow();
 let k=0;return{H,R,m,step(){H.step(DT);if(++k%3===0)H.follow()},run(sec){for(let i=0;i<Math.round(sec/DT);i++)this.step()}}}
const snapshot=s=>s.H.sim.cars.map(c=>[c.id,c.e,c.lane,c.s,c.v,c.halt?1:0,c.dead?1:0].join()).join(';')+'|'+JSON.stringify(s.H.sim.st)+s.m.count+','+s.m.inMicro;

const only=process.argv[2];
// 1. recording changes nothing
if(!only){const cfg={loss:.2},a=setup({cfg,attach:false}),b=setup({cfg});b.R.start(null);let diff=-1;
 for(let i=0;i<3000&&diff<0;i++){a.step();b.step();if(snapshot(a)!==snapshot(b))diff=i}
 check(diff<0,'run with recorder is identical to run without for 600 s, loss .2'+(diff<0?'':' (differs at step '+diff+')')+', crashes '+a.H.sim.st.crash)}

// 2. positions, save and load, size over 10 minutes
if(!only){const s=setup({load:.4}),R=s.R;s.run(90);R.start(null);const truth=[];let cars=0,n=0;
 for(let i=0;i<3000;i++){s.step();const me=s.H.sim.me;if(!me)break;const near=s.H.sim.cars.filter(o=>o===me||(o.x-me.x)**2+(o.y-me.y)**2<9e4);cars+=near.length;n++;
  if(i%10===0)truth.push({sim:s.H.sim.t,list:near.map(c=>({plate:c.mine?'Your car':'Car '+c.id,x:c.x,y:c.y,v:c.v}))})}
 const rec=R.stop(),bytes=rec.encode(),back=Recorder.decode(bytes),P=Recorder.play(back);let worst=0,missing=0,total=0;
 for(const t of truth){const f=P.at(Math.floor(t.sim*5+1e-6)/5-rec.k0/5),by=new Map(f.vehicles.map(v=>[v.plate,v]));for(const c of t.list){total++;const v=by.get(c.plate);if(!v){missing++;continue}worst=Math.max(worst,Math.hypot(v.x-c.x,v.y-c.y))}}
 const perVeh=cars/n,samples=back.chunks.reduce((a,c)=>a+c.b.length,0),at40=bytes.length*(40/perVeh)*(600/rec.duration);
 check(missing===0&&worst<.1,'round trip: worst position error '+(worst*100).toFixed(1)+' cm over '+total+' checks, '+missing+' missing');
 console.log('     recorded '+rec.duration.toFixed(0)+' s, '+perVeh.toFixed(1)+' vehicles in bubble on average, '+rec.vehicles.length+' seen, '+rec.events.length+' events');
 console.log('     size '+(bytes.length/1e3).toFixed(0)+' kB (samples '+(samples/1e3).toFixed(0)+' kB); scaled to 40 vehicles and 600 s: '+(at40/1e6).toFixed(2)+' MB');
 check(at40<1.5e6,'under 1.5 MB for 10 minutes with 40 vehicles');
 const counts={};for(const e of P.events())counts[e.type]=(counts[e.type]||0)+1;console.log('     events',JSON.stringify(counts));
 check(back.events.length===rec.events.length&&back.events.every((e,i)=>e.text===rec.events[i].text),'event log survives save and load');
 check(rec.toJSON().events.length===rec.events.length,'toJSON has every event');
 // player
 const plate=P.vehicles[back.followed].plate,f=P.seek(30);check(f.cars.n>0&&f.cars.data.length>=f.cars.n*8&&f.bubble.r>0,'player frame has '+f.cars.n+' cars and '+f.bubble.links.length/3+' radio links');
 P.seek(10);P.step(1);check(Math.abs(P.time-10.2)<1e-9,'step moves one sample');P.speed=4;P.play();P.tick(1);check(Math.abs(P.time-14.2)<1e-9,'playback speed');
 const first=P.events({plate})[0];check(!first||P.next(first.t-.01,{plate}).id<=first.id,'next and previous event');
 const se=P.series(plate);check(se.t.length>0&&se.speed.length===se.gap.length,'speed and gap series, '+se.t.length+' points')}

// 3. black box holds the last minute
if(!only){const s=setup({});s.run(200);const b=s.R.blackbox();check(b.duration>=59&&b.duration<=71,'black box holds '+b.duration.toFixed(0)+' s without recording, '+(b.encode().length/1e3).toFixed(0)+' kB');
 check(b.events.every(e=>e.st>=b.k0/5-.3),'black box events are all inside it')}

// 4. saving (no IndexedDB here, so memory)
(async()=>{if(!only){const s=setup({});s.R.start(null);s.run(20);const rec=s.R.stop(),id=await s.R.save(rec,'test'),l=await s.R.list(),r=await s.R.load(id);
 check(l.length===1&&l[0].name==='test'&&l[0].size>0&&r.n===rec.n,'save, list and load');await s.R.remove(id);check((await s.R.list()).length===0,'remove');}
 if(only!=='cost')crashes();if(only!=='crashes')cost();console.log(fails?fails+' failed':'all passed');process.exitCode=fails?1:0})();

// 5. heavy message loss: crashes and their why-chain
function crashes(){const tally={total:0,unheard:0,named:0,near:0,boxes:0},seen=new Set();let shown=0;
 for(const[ai,bi,load]of[[3,100,.7],[80,20,.7],[5,160,.7],[40,7,.7]]){const s=setup({cfg:{loss:.2},ai,bi,load});s.R.start(null);for(let i=0;i<3000&&s.H.sim.me;i++)s.step();
  if(s.R.crashBox)tally.boxes++;const P=Recorder.play(s.R.stop().encode());
  for(const e of P.events({type:'crash'})){const w=P.why(e);tally.total++;const never=/never heard/.test(e.data.where);if(never){tally.unheard++;if(w.cause==='lost messages'||w.cause==='out of radio range')tally.named++}
   const kind=never?'n':/too close/.test(e.data.where)?'c':'r';if(!seen.has(kind)&&shown<3){seen.add(kind);shown++;console.log('     why: '+w.summary.slice(0,420))}}
  tally.near+=P.events({type:'near miss'}).length}
 console.log('     loss .2:',JSON.stringify(tally));
 check(tally.total>0,'crashes happened near the followed car');
 check(tally.named===tally.unheard,'why-chain names lost messages or range in '+tally.named+' of '+tally.unheard+' crashes where cars never heard each other')}

// 6. added time per step: three identical runs taking turns in short slices, CPU time, so a busy machine affects all alike
function cost(){const cpu=()=>{const u=process.cpuUsage();return(u.user+u.system)/1000};
 const runs=[0,1,2].map(mode=>{const s=setup({load:.4,attach:mode>0});if(mode===2)s.R.start(null);s.run(60);return{s,all:[],det:[],d:0}});
 for(const o of runs){const sim=o.s.H.sim,orig=sim.step;sim.step=function(dt){const t=process.hrtime.bigint();orig.call(this,dt);o.d+=Number(process.hrtime.bigint()-t)/1e6}}
 for(let r=0;r<60;r++)for(let q=0;q<3;q++){const o=runs[(r+q)%3],t=cpu();o.d=0;o.s.run(5);o.all.push(cpu()-t);o.det.push(o.d)}
 const med=(k,i)=>runs[i][k].map((v,j)=>v/runs[0][k][j]).sort((a,b)=>a-b)[30],pc=v=>((v-1)*100).toFixed(1)+'%';
 const base=runs[0].det.reduce((a,b)=>a+b,0)/1500;
 console.log('     detailed step '+base.toFixed(2)+' ms (clock time) with '+runs[0].s.H.sim.cars.length+' detailed cars; whole step '+(runs[0].all.reduce((a,b)=>a+b,0)/1500).toFixed(2)+' ms CPU');
 console.log('     of the detailed step: black box adds '+pc(med('det',1))+', recording adds '+pc(med('det',2)));
 console.log('     of the whole step (with the queue engine), CPU time: black box adds '+pc(med('all',1))+', recording adds '+pc(med('all',2)));
 check(med('det',2)<1.10,'recording adds under 10% per step');check(med('det',1)<1.035,'black box adds about 3% per step')}
