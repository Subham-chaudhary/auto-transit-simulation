// Where does a jam on the full map begin? Follows every full road to what holds up its front. node root.js load cfg [from to]
const World2=require('./world2.js'),Meso=require('./meso.js'),M=require('./micro2.js');const W=World2.build({seed:1,scale:1}),m=new Meso(W,{seed:1});
const load=+process.argv[2],o=JSON.parse(process.argv[3]||'{}'),x=+(process.argv[4]||10),y=+(process.argv[5]||60);W.cities.forEach((c,i)=>m.setTarget(i,Math.round(c.target*load)));m.fill();m.step(600);
const H=new M.Hybrid(W,m,o),V=H.V,E=V.edges,S=H.sim,a=V.places[x],b=V.places[y];const live=M.chain(V,[a.node,b.node],{vmax:33,pen:e=>1/Math.max(.12,m.edgeSpeedRatio(e.id))});S.startTrip('car',live,[b.node]);let d=null;S.onArrive=l=>d=l;H.follow();
const T=['local','urban','city','bypass','state','national','ramp'];
for(let t=0;t<+(process.argv[6]||1500)&&!d;t+=.5){for(let i=0;i<3;i++)H.step(i<2?.2:.1);H.follow();
 if(Math.abs(t%150)<.01){const root={},look=(k,n)=>{let e=E[k];for(let i=0;i<40;i++){ // front car of the fullest lane
    const fr=e.q.map(q=>q[q.length-1]).filter(c=>c&&!c.haz&&e.L-c.s<25&&c.v<1).sort((p,q)=>q.still-p.still)[0];if(!fr)return'moving front '+T[W.etier[e.id]]+' '+e.id;const nx=fr.r[fr.i+1];const nd=V.nodes[e.b];
    if(nx===undefined)return'no next road';if(fr.dead)return'wreck';if(!S.active.has(nx))return(S.full(nx)?'FAR ROAD FULL ':'far road open ')+T[W.etier[nx]]+' '+nx+' node '+e.b;
    if(fr.byWhy==='room'){e=E[nx];continue}return(fr.halt?fr.byWhy:'rolling')+' node '+e.b+' deg'+nd.deg+(nd.sig?' lights':'')+' from '+T[W.etier[e.id]]+' '+e.id}return'RING of full roads'};
  let full=0;for(const k of S.active){const e=E[k];let u=0;for(const q of e.q)for(const c of q)if(!c.haz)u+=c.half>=0?1.8:c.k.len+3;if(u>.7*e.L*e.lanes){full++;const r=look(k);root[r]=(root[r]||0)+1}}
  console.log('t',t,'cars',S.cars.length,'roads',S.active.size,'full',full,'inject',m.stats.injected,'|',Object.entries(root).sort((p,q)=>q[1]-p[1]).slice(0,7).map(r=>r[1]+'x '+r[0]).join(' ; '))}}
console.log(d?'arrived '+d.t.toFixed(0):'not there');
