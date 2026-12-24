const S=require('./sim.js');const W=S.buildWorld();
console.log('nodes',W.nodes.length,'edges',W.edges.length);
{const seen=new Set([0]),st=[0];while(st.length)for(const e of W.nodes[st.pop()].out){const b=W.edges[e].b;if(!seen.has(b)){seen.add(b);st.push(b)}}console.log('connected',seen.size===W.nodes.length)}
const P=n=>W.places.find(p=>p.name===n).node;
const pts=[P('Rekhapur Railway station'),P('Uljhan Market')];
const alt=S.alternatives(W,pts,120*S.KMH);alt.forEach(a=>console.log(a.via,(a.L/1000).toFixed(1)+'km',(a.t/60).toFixed(1)+'min'));
let few=0;for(let i=0;i<W.places.length;i++)for(let j=0;j<i;j++){const k=S.alternatives(W,[W.places[i].node,W.places[j].node],33).length;if(k<2)few++}console.log('place pairs with <2 routes',few,'of',28*27/2);
function run(n,act,stops=pts.slice(1),cfg={}){const s=new S.Sim(W,5,cfg);console.log(JSON.stringify(cfg));for(const x of W.nodes)x.claims.clear();s.log=m=>msgs.push(m);const msgs=[];s.seed(n);if(n)for(let i=0;i<1500;i++)s.step(.2);
 const r=S.chain(W,[pts[0],...stops],{vmax:33});const free=S.measure(W,r,33).t;s.startTrip('car',r,stops);let hits=0,done=null;s.onArrive=l=>done=l;const T=Date.now();let k=0;
 for(;k<20000&&!done;k++){if(act)act(s,k);s.step(.2);
  if(k%5==0)for(const e of W.edges){const by={};for(const c of s.cars)if(c.e===e.id&&!c.parked)(by[c.lane]||=[]).push(c);for(const l in by){by[l].sort((a,b)=>a.s-b.s);for(let i=1;i<by[l].length;i++)if(by[l][i].s-by[l][i].k.len<by[l][i-1].s-.5){hits++;if(hits<4){const f=c=>[c.id,c.kind,c.s.toFixed(1),c.v.toFixed(1),c.i,c.t0.toFixed(0),c.cool.toFixed(1),c.lat.toFixed(1)].join('/');console.log('  OV t',s.t.toFixed(1),e.t,e.lanes,l,f(by[l][i]),f(by[l][i-1]))}}}}}
 console.log(n,'cars | free',free.toFixed(0),'took',done&&done.t.toFixed(0),'overlaps',hits,JSON.stringify(s.st),'ms/step',((Date.now()-T)/k).toFixed(2),'still',s.cars.filter(c=>c.still>30).length);console.log('   ',[...new Set(msgs)].slice(0,9).join('\n    '));if(!done){const m=s.me;console.log('STUCK',m.e,m.s,m.v,m.halt,m.hold,m.uturn,m.stops,W.edges[m.e].L)}}
run(0);run(80);run(250);
run(0,null,[P('Modpur Market'),P('Uljhan Market')]);
const ahead=(kind,min)=>(s,k)=>{if(k!==300)return;let d=0;for(let i=s.me.i;i<s.me.r.length;i++){if(d>min){s.addHazard(s.me.r[i],W.edges[s.me.r[i]].L/2,kind);return}d+=W.edges[s.me.r[i]].L}};
run(250,ahead('close',900));run(250,ahead('crash',900));run(0,ahead('close',0));

for(const c of [{tie:false},{loss:.3},{junction:'signals'},{humans:.5},{towers:false,hear:100}])run(250,null,undefined,c);
run(600);run(600,null,undefined,{junction:'signals'});

console.log('--- battery');run(0,(s,k)=>{if(k===50)s.me.bat=.1});
run(0,(s,k)=>{if(k===50)s.me.bat=.03;if(k===2500&&s.me.dead)s.rescue(s.me)},undefined,{autoCharge:false});
console.log('--- food');run(100,(s,k)=>{if(k===400){const b=s.bestStop(s.me,W.food);console.log(b.name);s.me.stay=60;s.addStop(s.me,b.node)}});
console.log('--- hurry');run(250,(s,k)=>{if(s.me)s.me.prio=true});run(250,(s,k)=>{if(s.me)s.me.prio=true},undefined,{rush:1});
