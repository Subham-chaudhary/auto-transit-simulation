// Full-size trips. node test_full.js [load] [trips json] [options json]
// options: cfg keys for the detailed engine, step (s), humans, ...
const World2=require('./world2.js'),Meso=require('./meso.js'),M=require('./micro2.js');
const W=require('./world.js')();
const load=+(process.argv[2]||.15),trips=JSON.parse(process.argv[3]||'[[0,45],[10,60],[150,200],[290,330]]'),o=JSON.parse(process.argv[4]||'{}'),dt=o.step||.2;delete o.step;
const m=new Meso(W,{seed:1});W.cities.forEach((c,i)=>m.setTarget(i,Math.round(c.target*load)));m.fill();m.step(600);
const count=()=>{let q=0;for(let e=0;e<W.E;e++)q+=m.onEdge[e];return q+m.inMicro};
for(let[x,y]of trips){const at=n=>typeof n==='number'?n:W.places.findIndex(p=>p.short===n);x=at(x);y=at(y);const H=new M.Hybrid(W,m,o),V=H.V,E=V.edges,S=H.sim,a=V.places[x],b=V.places[y];
 const live=M.chain(V,[a.node,b.node],{vmax:33,pen:e=>1/Math.max(.12,m.edgeSpeedRatio(e.id))});let lt=0,len=0;for(const k of live){lt+=E[k].L/E[k].v/Math.max(.12,m.edgeSpeedRatio(k));len+=E[k].L}
 const crash=S.crash,cr={};S.crash=function(p,q,w){const e=E[p.e],k=(w.includes('junction')?'J ':'R ')+e.t+(p.s<30?' start':p.s>e.L-30?' end':' mid');cr[k]=(cr[k]||0)+1;if(process.env.CR){const f=c=>{const e=E[c.e],n=V.nodes[e.b],q=[...c.cl].map(n=>n.claims.get(c));return[c.e,'L'+e.L.toFixed(0),'s'+c.s.toFixed(0),'v'+c.v.toFixed(1),'lane'+c.lane+'/'+e.lanes,'age'+(this.t-c.t0).toFixed(0),c.halt?'halt':'',c.fol?'fol'+c.fol.gap.toFixed(0):'',q.map(q=>'claim '+q.i+'>'+q.o).join(),'next'+c.r[c.i+1],'deg'+n.deg,'sb'+n.sb,'from'+e.a,'to'+e.b].join(' ')};console.log(this.t.toFixed(1),w.slice(25,75),'\n   ',f(p),'\n   ',f(q))}return crash.call(this,p,q,w)};
 S.startTrip('car',live,[b.node]);let d=null;S.onArrive=l=>d=l;H.follow();let peak=0,t=0,next=0,sec=0,why={};const wall=Date.now(),lim=Math.max(1500,lt*8);
 while(t<lim&&!d){H.step(dt);t+=dt;if(t>=next){next+=.5;H.follow()}peak=Math.max(peak,S.cars.length);
  if(t>=sec){sec+=10;for(const c of S.cars)if(c.still>90&&!c.dg){c.dg=1;const e=E[c.e],L=S.lead(c,c.lane);if(L&&L.gap<12&&L.o.k&&L.o.k.len)continue;const n=V.nodes[e.b],nx=c.r[c.i+1];
    const k=[c.dead?'dead':'',nx===undefined?'noroute':S.active.has(nx)?'in':'out'+(S.full(nx)?'Full':''),c.halt?'halt':'',c.fol?'fol':'',c.uturn?'uturn':'',c.hold?'hold':'',n.turn?(S.sameRoad(n.turn.i,c.e)?'myturn':'otherturn'):'','claims'+n.claims.size,n.claims.has(c)?'mine':'','left'+Math.min(30,Math.round(e.L-c.s)),'deg'+n.deg].join(' ');why[k]=(why[k]||0)+1}}}
 console.log('load',load,'|',a.short,'->',b.short,(len/1000).toFixed(1)+'km live est',lt.toFixed(0),'took',d?d.t.toFixed(0)+' ('+(d.t/lt).toFixed(1)+'x)':'NO','| detailed peak',peak,'still there',S.cars.length,'| crash',S.st.crash,JSON.stringify(cr),'stuck removed',S.st.removed,'detoured',S.st.detours,'merged',H.stat.merged,'squeezed',H.stat.squeezed,'cars conserved',count()===m.count,'xreal',(t/((Date.now()-wall)/1000)).toFixed(0));
 if(o.why||process.env.WHY)console.log(Object.entries(why).sort((a,b)=>b[1]-a[1]).slice(0,10));
 S.endTrip();H.setZone(new Set())}
