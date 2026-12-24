const World2=require('./world2.js'),Meso=require('./meso.js'),M=require('./micro2.js');
const W=World2.build({seed:1,scale:.1});const m=new Meso(W,{seed:1});W.cities.forEach((c,i)=>m.setTarget(i,Math.round(c.target*.4)));m.fill();m.step(300);
const C={};let shown=0;
for(const[x,y]of[[80,20],[5,160]]){const H=new M.Hybrid(W,m,{}),V=H.V,E=V.edges,S=H.sim;const o=S.crash;S.crash=function(a,b,w){const e=E[a.e];if(shown++<8)console.log('CR',this.t.toFixed(0),e.t,e.lanes,'a',a.s.toFixed(0),a.v.toFixed(1),'lat',a.lat.toFixed(1),'cool',a.cool.toFixed(1),(this.t-a.t0).toFixed(0),'b',b.s.toFixed(0),b.v.toFixed(1),'cool',b.cool.toFixed(1),(this.t-b.t0).toFixed(0),b.dead,'L',e.L.toFixed(0));return o.call(this,a,b,w)};
const a=V.places[x],b=V.places[y],alt=M.alternatives(V,[a.node,b.node],33);S.startTrip('car',alt[0].r,[b.node]);let d=null;S.onArrive=l=>d=l;H.follow();
for(let k=0;k<20000&&!d;k++){H.step(.1);if(k%5===0)H.follow();if(k%10===0)for(const c of S.cars)if(c.still>60&&!c.dg){c.dg=1;const e=E[c.e],L=S.lead(c,c.lane),n=V.nodes[e.b],nx=c.r[c.i+1];if(L&&L.gap<12&&L.o.k&&L.o.k.len)continue;
 const f=nx!==undefined?E[nx]:null,z=f&&S.active.has(nx)?f.q[Math.min(c.lane,f.lanes-1)][0]:null,me={i:c.e,o:nx,l:c.lane,ol:f?Math.min(c.lane,f.lanes-1):0};
 const cl=[...n.claims].filter(([q,v])=>S.crosses(n,me,v)).map(([q,v])=>q.e===v.i?(q.still>30?'holder stuck before line':'holder coming'):(q.still>30?'holder stuck inside':'holder inside'));
 const t=[e.t,'left'+(e.L-c.s<20?'<20':'far'),c.halt?'halt':'',c.dead?'dead':'',c.fin?'fin':'',nx===undefined?'NOROUTE':S.active.has(nx)?(z&&z.s-z.k.len<c.k.len+4?'exit occupied':'exit clear'):'to queue engine'+(S.full(nx)?' full':m.waitHead[nx]>=0?' others waiting':''),cl.join(','),f&&f.id===e.rev?'uturn':''].join(' | ');C[t]=(C[t]||0)+1}}
console.log(d?d.t:'NO',S.st.removed);S.endTrip();H.setZone(new Set())}
console.log(Object.entries(C).sort((a,b)=>b[1]-a[1]).slice(0,22).map(x=>x[1]+' '+x[0]).join('\n'));
