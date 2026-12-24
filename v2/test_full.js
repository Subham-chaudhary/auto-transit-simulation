const World2=require('./world2.js'),Meso=require('./meso.js'),M=require('./micro2.js');
const W=World2.build({seed:1,scale:1});const only=process.argv[3];
for(const load of (process.argv[2]||'.15,.5').split(',').map(Number)){const m=new Meso(W,{seed:1});W.cities.forEach((c,i)=>m.setTarget(i,Math.round(c.target*load)));m.fill();m.step(600);
 const count=()=>{let q=0;for(let e=0;e<W.E;e++)q+=m.onEdge[e];return q+m.inMicro};
 const R={};
 for(const[x,y]of JSON.parse(process.argv[3]||'[[0,45],[10,60],[150,200],[290,330]]')){const H=new M.Hybrid(W,m,{}),V=H.V,E=V.edges,S=H.sim,a=V.places[x],b=V.places[y];let t=Date.now();const alt=M.alternatives(V,[a.node,b.node],33);const tr=Date.now()-t;const live=M.chain(V,[a.node,b.node],{vmax:33,pen:e=>1/Math.max(.12,m.edgeSpeedRatio(e.id))});let lt=0;for(const k of live)lt+=E[k].L/E[k].v/Math.max(.12,m.edgeSpeedRatio(k));
  const o=S.crash,cr={};S.crash=function(p,q,w){const e=E[p.e],k=(w.includes('junction')?'J ':'R ')+e.t+(p.s<30?' start':p.s>e.L-30?' end':' mid')+(this.t-p.t0<5||this.t-q.t0<5?' new':'')+(q.dead?' dead':'');cr[k]=(cr[k]||0)+1;return o.call(this,p,q,w)};
  S.startTrip('car',live,[b.node]);let d=null;S.onArrive=l=>d=l;H.follow();let peak=0,k=0;t=Date.now();const lim=Math.max(6000,lt*22);
  for(;k<lim&&!d;k++){H.step(.1);if(k%5===0)H.follow();peak=Math.max(peak,S.cars.length);if(k%10===0)for(const c of S.cars)if(c.still>90&&!c.dg){c.dg=1;const e=E[c.e],L=S.lead(c,c.lane);if(L&&L.gap<12&&L.o.k&&L.o.k.len)continue;const n=V.nodes[e.b],nx=c.r[c.i+1],T=n.turn;const why=[e.t,c.dead?'dead':'',c.fin&&nx===undefined?'fin':nx===undefined?'noroute':S.active.has(nx)?'in':'out'+(S.full(nx)?'Full':m.waitHead[nx]>=0?'Wait':''),c.halt?'halt':'nohalt',T?(T.i===c.e?'myturn':'otherturn'):'noturn','claims'+n.claims.size,n.claims.has(c)?'mine':'','left'+Math.min(20,Math.round(e.L-c.s))].join(' ');R[why]=(R[why]||0)+1}}
  console.log('load',load,'cars',m.count,'|',a.short,'->',b.short,(S.left?live.reduce((q,k)=>q+E[k].L,0)/1000:0).toFixed(1)+'km','routes',alt.length,tr+'ms','free',alt[0].t.toFixed(0),'live est',lt.toFixed(0),'took',d?d.t.toFixed(0):'NO','| detailed',peak,'crash',S.st.crash,JSON.stringify(cr),'stuck',S.st.removed,'cons',count()===m.count,'xreal',(k*.1/((Date.now()-t)/1000)).toFixed(0));
  S.endTrip();H.setZone(new Set())}
 console.log(Object.entries(R).sort((a,b)=>b[1]-a[1]).slice(0,8))}
