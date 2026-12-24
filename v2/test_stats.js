// node test_stats.js [check|cost] [scale] [load]
// check: same seed with and without Stats gives the same run; a closure and lossy radio; the queries answer sensibly.
// cost: time of a step with and without Stats (full map).
const World2=require('./world2.js'),Meso=require('./meso.js'),M=require('./micro2.js'),SL=require('./streetlife.js'),Stats=require('./stats.js');
const mode=process.argv[2]||'check',scale=+(process.argv[3]||(mode==='cost'?1:.1)),load=+(process.argv[4]||(mode==='cost'?.32:.4));
let fails=0;const ok=(c,msg)=>{if(!c){fails++;console.log('FAIL',msg)}};
const W=World2.build({seed:1,scale});SL.apply(W);
function make(stats){const m=new Meso(W,{seed:1});const H=new M.Hybrid(W,m,{loss:.3,burst:4,junction:'agree'});W.cities.forEach((c,i)=>m.setTarget(i,Math.round(c.target*load)));SL.attach(H);
 const ST=stats?Stats.attach(H):null;m.fill();
 // a closely viewed area: every road within 700 m of the first city's centre
 const c=W.cities[0],Z=new Set();for(let e=0;e<W.E;e++){const x=(W.nx[W.ea[e]]+W.nx[W.eb[e]])/2,y=(W.ny[W.ea[e]]+W.ny[W.eb[e]])/2;if(Math.hypot(x-c.x,y-c.y)<700)Z.add(e)}H.setZone(Z);return{m,H,ST}}
function busiest(m){let b=-1,n=0;for(let e=0;e<W.E;e++)if(W.ecity[e]===0&&!m.micro[e]&&W.etier[e]>=2&&m.onEdge[e]>n)n=m.onEdge[e],b=e;return b}
function act(x,k){const{m,H,ST}=x;if(k===900){const e=busiest(m);x.h=H.sim.addHazard(e,W.eL[e]/2,'close');H.close(x.h);ST&&ST.mark('Closed a road')}
 if(k===2400){H.sim.clearHazard(x.h);H.open(x.h);ST&&ST.mark('Reopened it')}}
const print=x=>{const{m,H}=x;let s=0;for(let e=0;e<W.E;e++)s=(Math.imul(s,31)+m.onEdge[e])|0;return JSON.stringify([s,m.count,m.stats,H.sim.st,H.sim.cars.length,H.sim.cars.reduce((a,c)=>a+c.s,0),m.rs])};
if(mode==='cost'){
 // alternate short blocks of the two runs so that a busy machine slows both alike
 const A=make(false),B=make(true);console.log('vehicles',A.m.count,'roads',W.E,'detailed cars',A.H.sim.cars.length);
 // processor time, not clock time, so other work on the machine matters less
 let ta=0,tb=0;const run=(x,n)=>{const t=process.cpuUsage();for(let k=0;k<n;k++)x.H.step(.2);const d=process.cpuUsage(t);return d.user+d.system};
 run(A,100);run(B,100);const rel=[];for(let i=0;i<40;i++){let a,b;if(i&1){b=run(B,25);a=run(A,25)}else{a=run(A,25);b=run(B,25)}ta+=a;tb+=b;rel.push(b/a)}
 rel.sort((a,b)=>a-b);ok(print(A)===print(B),'runs differ');
 console.log('without',(ta/1e3/1000).toFixed(2),'ms of processor time per step; with',(tb/1e3/1000).toFixed(2),'; median block ratio',rel[20].toFixed(3),'; total ratio',(tb/ta).toFixed(3));
}else{
 const A=make(false),B=make(true);const N=4500;
 {const x=make(true);x.H.step(.2);ok(x.ST.summary().now.vehicles>x.m.count*.9,'figures at once when attached before fill')}
 for(let k=0;k<N;k++){act(A,k);A.H.step(.2)}for(let k=0;k<N;k++){act(B,k);B.H.step(.2)}
 ok(print(A)===print(B),'a run with Stats differs from one without');
 const ST=B.ST,s=ST.summary('all',900);console.log(JSON.stringify(s,(k,v)=>typeof v==='number'?Math.round(v*100)/100:v));
 const kinds={};for(const e of ST.events({limit:1e9}))kinds[e.type]=(kinds[e.type]||0)+1;console.log('events',JSON.stringify(kinds),'dropped',JSON.stringify(ST.dropped));
 ok(kinds.closure>=1&&kinds.reopened>=1,'closure and reopening logged');ok(B.H.sim.st.crash>0,'crashes happened');ok(kinds.crash===B.H.sim.st.crash,'every crash logged '+kinds.crash+' / '+B.H.sim.st.crash);
 ok(s.detailedKm>0&&s.detailedKm<s.km*.5,'detailed km is a small part '+s.detailedKm+' of '+s.km);
 const all=ST.summary('all',{from:0,to:1e9});ok(all.crashes===B.H.sim.st.crash,'crash total in buckets');ok(Math.abs(all.crashRate-all.crashes*1000/all.detailedKm)<1e-9,'rate uses detailed km');
 let by=0;for(const c of[...ST.cities.map(c=>c.id),-1])by+=ST.summary(c,{from:0,to:1e9}).km;ok(Math.abs(by-all.km)<1e-3,'cities add up');
 const far=ST.summary(3,{from:0,to:1e9});ok(far.crashRate===null&&far.detailedKm===0,'no rate where nothing was simulated in detail');
 ok(ST.series('speed','all',3600,60).length>=15,'series');ok(ST.series('vehicles',0,3600,900).length>=1,'quarter hours');
{const driven=B.m.stats.metres/1000+all.detailedKm;console.log('vehicle km',Math.round(all.km),'engine count',Math.round(driven));ok(Math.abs(all.km-driven)/driven<.2,'vehicle km')}
 ok(Math.abs(all.vehicles-B.m.count)/B.m.count<.15,'vehicle count '+all.vehicles+' vs '+B.m.count);
 const w=ST.worstRoads(5);console.log('worst',w.map(r=>r.road+' '+r.lostHours.toFixed(1)+'h '+(r.speed|0)+'/'+(r.free|0)));ok(w.length===5,'worst roads');
 const r=ST.road(w[0].edge);ok(r.points!==undefined,'road');for(let k=0;k<900;k++)B.H.step(.2);const r2=ST.road(w[0].edge);console.log('road',r2.road,r2.sections,'sections',r2.points.length,'points, max flow',Math.max(...r2.points.map(p=>p.flow))|0,'max density',Math.max(...r2.points.map(p=>p.density))|0);ok(r2.points.length>0,'diagram points');
 console.log('jams now',ST.jams().length,'ended',ST.pastJams().length,JSON.stringify(ST.jams().slice(0,2)));
 ok(ST.junction(W.eb[w[0].edge]).approaches.length>0,'junction');
 const cmp=ST.compare(ST.marks[0]);ok(cmp.enough,'compare');console.log('compare speed',cmp.diff.speed);
 ok(ST.exportRows().length>10&&ST.exportRows('events').length>1,'export');
 console.log(fails?fails+' failed':'all passed');
}
process.exit(fails?1:0);
