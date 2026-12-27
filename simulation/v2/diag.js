const World2=require('./world2.js'),Meso=require('./meso.js'),M=require('./micro2.js');
const W=World2.build({seed:1,scale:.1});const m=new Meso(W,{seed:1});W.cities.forEach((c,i)=>m.setTarget(i,Math.round(c.target*.4)));m.fill();m.step(300);
const H=new M.Hybrid(W,m,{}),V=H.V,E=V.edges;const C={},St={};let shown=0;const o=H.sim.crash;
H.sim.crash=function(a,b,w){const e=E[a.e],age=c=>H.sim.t-c.t0<4?'new':'old';const t=[w.includes('junction')?'J':'R',e.t,'lanes'+e.lanes,'rev'+(e.rev>=0),a.s<30?'start':a.s>e.L-30?'end':'mid','back '+age(a),'front '+(b.dead?'dead':age(b)),'heard'+this.link(a,b),'bAnn'+(b.cool>3?'justmoved':'')].join(' ');C[t]=(C[t]||0)+1;
 if(shown++<6)console.log(H.sim.t.toFixed(1),t,'a',a.s.toFixed(0),a.v.toFixed(1),'b',b.s.toFixed(0),b.v.toFixed(1),'L',e.L.toFixed(0));return o.call(this,a,b,w)};
const a=V.places[3],b=V.places[100],alt=M.alternatives(V,[a.node,b.node],33);H.sim.startTrip('car',alt[0].r,[b.node]);let d=null;H.sim.onArrive=l=>d=l;H.follow();const mode={};
for(let k=0;k<12000&&!d;k++){H.step(.1);if(k%5===0)H.follow();const c=H.sim.me;if(c&&c.v<1){const e=E[c.e],L=H.sim.lead(c,c.lane);const t=[e.t,c.dead?'dead':'',c.halt?'halt':'',c.hold?'hold':'',c.uturn?'ut':'',L&&L.gap<10?(L.o.haz?'haz':L.o.dead?'deadcar':'queue'):'free',e.L-c.s<20?'atEnd':''].join(' ');mode[t]=(mode[t]||0)+.1}}
console.log(Object.entries(C).sort((a,b)=>b[1]-a[1]).slice(0,15).map(x=>x[1]+' '+x[0]).join('\n'));console.log('my waiting seconds',mode);
// slip road crossings at ground level
