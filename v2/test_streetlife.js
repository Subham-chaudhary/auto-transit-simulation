// node test_streetlife.js            checks (data, limits, crossings in the detailed engine at 0.2 s steps)
// node test_streetlife.js measure    traffic effect of school zones at 12% and 30% load, 3 seeds (slow)
const World2=require('./world2.js'),Meso=require('./meso.js'),M=require('./micro2.js'),S=require('./streetlife.js');
let fails=0;const ok=(c,m)=>{console.log((c?'ok   ':'FAIL ')+m);if(!c)fails++};
const world=()=>World2.build({seed:1,scale:1});
const engine=(W,load,seed)=>{const m=new Meso(W,{seed});W.cities.forEach((c,i)=>m.setTarget(i,Math.round(c.target*load)));m.fill();return m};

function data(){
 const W=world(),t=performance.now();S.apply(W);console.log('apply',Math.round(performance.now()-t),'ms');
 const W2=S.apply(world());
 ok(JSON.stringify(W.crossings)===JSON.stringify(W2.crossings)&&JSON.stringify(W.schools)===JSON.stringify(W2.schools),'same world, same crossings and schools');
 for(const c of W.cities){const s=W.schools.filter(q=>q.city===c.id),x=W.crossings.filter(k=>W.ecity[k.edge]===c.id);
  console.log('    ',c.name.padEnd(9),'schools',s.length,'(big',s.filter(q=>q.big).length+')','crossings',x.length,'(mid-block',x.filter(k=>k.mid).length+')')}
 ok(W.crossings.every(c=>W.etier[c.edge]<=2&&W.ez0[c.edge]===0&&W.ez1[c.edge]===0),'no crossing on highway, bypass, ramp, flyover or underpass');
 ok(W.crossings.every(c=>c.s-c.depth/2>0&&c.s+c.depth/2<W.eL[c.edge]),'every crossing lies inside its road');
 const Z=W.zebra;let overlap=0;for(let e=0;e<W.E;e++)for(let k=Z.start[e]+1;k<Z.start[e+1];k++)if(Z.s0[k]<Z.s1[k-1])overlap++;
 ok(!overlap,'no two crossings overlap ('+overlap+')');
 const V=M.microView(W);let inside=0;
 for(const c of W.crossings)if(!c.mid){const e=V.edges[c.edge],n=V.nodes[c.node],d=(e.b===c.node?e.L-c.s:c.s)-c.depth/2;if(d<n.sb)inside++}
 ok(!inside,'junction crossings are behind the old stop position ('+inside+')');
 ok(W.schools.every(q=>q.edges.length&&W.places.some(p=>p.kind==='school'&&p.short===q.name&&p.city===q.city)),'every school has zone roads and a place');
 const zoneEdges=[...W.zoneLimit.keys()].filter(e=>W.zoneLimit[e]);
 ok(zoneEdges.every(e=>Math.abs(W.ev[e]*3.6-(W.etier[e]?30:20))<.1),'limits are 20 on local streets and 30 on city roads ('+zoneEdges.length+' roads)');
 const m=engine(W,.05,1),H={meso:m},e=zoneEdges[0],on=m.ff[e];
 for(let i=0;i<50;i++)m.step(1);const before=m.count;
 S.setActive(W,H,false);const off=m.ff[e];ok(off<on&&W.ev[e]===W.evBase[e],'school hours off restores the old limit');
 for(let i=0;i<50;i++)m.step(1);S.setActive(W,H,true);ok(m.ff[e]===on,'school hours on again');
 for(let i=0;i<100;i++)m.step(1);let q=0;for(let k=0;k<W.E;k++)q+=m.onEdge[k];ok(q===m.count&&Math.abs(m.count-before)<before*.05,'no queued car lost by switching ('+m.count+')');
}

// run the detailed engine on a patch of streets and count cars standing on stripes
function patch(attach,care,ci){
 const W=S.apply(world()),m=engine(W,.3,1);m.step(200);
 const H=new M.Hybrid(W,m,{}),E=H.V.edges,Z=W.zebra;
 if(attach){S.attach(H);H.sim.cfg.crossingCare=care}
 const sch=W.schools.filter(q=>q.city===ci&&q.big)[0],set=new Set();
 for(let e=0;e<W.E;e++)if(Math.hypot(W.nx[W.ea[e]]-sch.gx,W.ny[W.ea[e]]-sch.gy)<600&&W.etier[e]<=2)set.add(e);
 H.setZone(set);
 let on=0,still=0,vn=0,moved=0,peak=0;const s=H.sim,done0=s.st.done;
 for(let k=0;k<3000;k++){H.step(.2);
  if(k===1500&&attach){S.setActive(W,H,false)}if(k===1800&&attach)S.setActive(W,H,true);
  peak=Math.max(peak,s.cars.length);
  for(const c of s.cars){
   if(k%5===0){moved+=c.v;vn++}
   for(let j=Z.start[c.e];j<Z.start[c.e+1];j++){
    const a=Z.s0[j],b=Z.s1[j],over=c.s>a+.3&&c.s-c.k.len<b-.3;
    if(k%5===0&&over){if(c.v<.3&&!c.dead)on++;}
   }
   if(k%5===0&&c.v<.3)still++;
  }
 }
 let q=0;for(let e=0;e<W.E;e++)q+=m.onEdge[e];
 return{standingOnStripes:on,standing:still,meanKmh:+(moved/vn*3.6).toFixed(1),peak,trips:s.st.done-done0,crash:s.st.crash,removed:s.st.removed,conserved:q+m.inMicro===m.count}
}

// one car, empty road: how fast does it go over a mid-block crossing on a faster road?
function lone(){
 const W=S.apply(world()),H=new M.Hybrid(W,new Meso(W,{seed:1}),{}),E=H.V.edges,s=H.sim;S.attach(H);
 const c=W.crossings.find(k=>k.mid&&E[k.edge].L>90&&E[k.edge].v*3.6>39&&!W.zoneLimit[k.edge]),e=E[c.edge];
 const over=care=>{s.cars.length=0;s.cfg.crossingCare=care;s.active=new Set([e.id]);const car=s.spawn('car',[e.id],[],false);car.v=e.v;let v=null;
  for(let i=0;i<200&&v===null&&s.cars.length;i++){s.step(.2);if(car.s>=c.s)v=car.v*3.6}return v};
 const a=over(false),b=over(true);
 ok(a>36&&b<32&&b>25,'mid-block crossing taken at about 30 with care on ('+a.toFixed(0)+' -> '+b.toFixed(0)+' km/h)');
}

function detailed(){
 lone();let before=0,after=0;
 for(const ci of[0,4]){
  const a=patch(false,false,ci),b=patch(true,true,ci);before+=a.standingOnStripes;after+=b.standingOnStripes;
  console.log('     city',ci,'without',JSON.stringify(a));console.log('     city',ci,'with   ',JSON.stringify(b));
  ok(b.standingOnStripes<a.standingOnStripes,'city '+ci+': fewer cars standing on stripes ('+a.standingOnStripes+' -> '+b.standingOnStripes+' samples)');
  ok(b.conserved&&b.removed<=a.removed+10,'city '+ci+': no cars lost or stuck');
 }
 ok(after<before*.35,'both cities together keep the stripes clear ('+before+' -> '+after+')');
}

function measure(){
 const W=S.apply(world());
 for(const load of (process.argv[3]||".12,.3").split(",").map(Number)){const sum=[{},{}];
  for(const seed of[1,2,3])for(const on of[1,0]){
   S.setActive(W,null,!!on);
   const m=engine(W,load,seed),t0=new Float32Array(m.cap).fill(-1),via=new Uint8Array(m.cap),r={all:0,n:0,zt:0,zn:0,len:0,sec:0};
   const push=m._push,rel=m._release,spawn=m._spawn,pop=m._pop;let rec=false;
   m._spawn=function(c,init){const before=this.nFree,got=spawn.call(this,c,init);if(got&&!init){const car=this.freeCars[before-1];t0[car]=this.t;via[car]=0}return got};
   m._push=function(car,e,t){if(W.zoneLimit[e])via[car]=1;return push.call(this,car,e,t)};
   m._release=function(car){if(rec&&t0[car]>=0){const d=this.t-t0[car];r.all+=d;r.n++;if(via[car]){r.zt+=d;r.zn++}}t0[car]=-1;return rel.call(this,car)};
   m._pop=function(e){const car=this.head[e];if(rec&&W.zoneLimit[e]&&this.cEnter[car]>600){r.len+=W.eL[e];r.sec+=Math.max(.2,this.t-this.cEnter[car])}return pop.call(this,e)};
   for(let k=0;k<600;k++)m.step(1);rec=true;for(let k=0;k<1200;k++)m.step(1);
   const s=sum[on];for(const k in r)s[k]=(s[k]||0)+r[k];
   console.log('     seed',seed,'zones',on?'on ':'off','load',load*100+'%','trip',(r.all/r.n).toFixed(1),'through zone',(r.zt/r.zn).toFixed(1),'zone speed',(r.len/r.sec*3.6).toFixed(1));
  }
  for(const on of[0,1]){const s=sum[on];console.log('load',load*100+'%','zones',on?'on ':'off','| trip',(s.all/s.n).toFixed(1),'s (',s.n,'trips )','| trips through a zone',(s.zt/s.zn).toFixed(1),'s',(100*s.zn/s.n).toFixed(1)+'%','| speed on zone roads',(s.len/s.sec*3.6).toFixed(1),'km/h')}
 }
}

if(process.argv[2]==='measure')measure();else{data();detailed()}
process.exit(fails?1:0);
