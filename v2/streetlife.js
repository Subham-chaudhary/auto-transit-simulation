// Streetlife: zebra crossings and school zones. No pedestrians.
//   Streetlife.apply(W)          after World2.build, before the engines. Deterministic.
//   Streetlife.attach(H)         after new Hybrid(...): keeps crossings clear and slows for mid-block ones.
//   Streetlife.setActive(W,H,on) school hours on or off, during a run. H may be null (data only).
// Data added to W:
//   crossings [{edge,s,node,signal:false,mid,depth}]  s = centre of the stripes along `edge`; node = the junction, or -1 mid-block
//   zebra {start Int32[E+1], s0,s1 Float32, mid Uint8, n Int32 crossing index}  the same, per directed edge, in driving order
//   schools [{name,node,x,y,city,big,radius,edges,w,h,rot,gx,gy}]  x,y = campus centre, gx,gy = gate on the road
//   zoneLimit Float32[E] (0 = none, m/s), evBase Float32[E] (limits without school zones), schoolsActive
//   places: one entry of kind 'school' per school (with x,y of the campus)
// Hooks used by attach: sim.want (speed target, and picks the stop point), sim.idm (holds at that point),
//   sim.junctions (gives a junction booking back when the far side has no room past the zebra), H.step (care setting).
(function(){
'use strict';
const KMH=1/3.6,SMALL=20*KMH,BIG=30*KMH,VC=30*KMH,VS=(VC*.93)**2,CELL=128; // VS: aim a little low, cars brake late
function rng(s){return()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const isRoad=(W,e)=>W.etier[e]<=2&&W.ez0[e]===0&&W.ez1[e]===0&&W.ecity[e]>=0;
const offs=(W,e)=>W.eoff0?Math.max(Math.abs(W.eoff0[e]),Math.abs(W.eoff1[e])):0;
const halfWidth=(W,e)=>(W.erev[e]<0?W.elanes[e]*1.75:W.elanes[e]*3.5)+offs(W,e);

// every road once (not per direction), binned by the cells its bounding box touches
function grid(W){
 const{nx,ny,ea,eb,erev,E}=W,b=W.bounds,x0=b.x0-500,y0=b.y0-500,cols=Math.ceil((b.x1-x0+500)/CELL),rows=Math.ceil((b.y1-y0+500)/CELL);
 const start=new Int32Array(cols*rows+1),each=f=>{for(let e=0;e<E;e++){if(erev[e]>=0&&erev[e]<e)continue;const a=ea[e],c=eb[e];
  const i1=(Math.max(nx[a],nx[c])-x0)/CELL|0,j1=(Math.max(ny[a],ny[c])-y0)/CELL|0;
  for(let j=(Math.min(ny[a],ny[c])-y0)/CELL|0;j<=j1;j++)for(let i=(Math.min(nx[a],nx[c])-x0)/CELL|0;i<=i1;i++)f(j*cols+i,e)}};
 each(k=>start[k+1]++);for(let i=0;i<cols*rows;i++)start[i+1]+=start[i];
 const list=new Int32Array(start[cols*rows]),pos=start.slice();each((k,e)=>list[pos[k]++]=e);
 return{near(x,y,r,f){const i0=Math.max(0,(x-r-x0)/CELL|0),i1=Math.min(cols-1,(x+r-x0)/CELL|0),j1=Math.min(rows-1,(y+r-y0)/CELL|0);
  for(let j=Math.max(0,(y-r-y0)/CELL|0);j<=j1;j++)for(let i=i0;i<=i1;i++)for(let q=start[j*cols+i];q<start[j*cols+i+1];q++)if(f(list[q])===false)return false;
  return true}};
}

// does the oriented rectangle stay clear of every road (and its verge)?
function clearOfRoads(W,G,x,y,w,h,rot,gap){
 const c=Math.cos(rot),s=Math.sin(rot);
 return G.near(x,y,Math.hypot(w,h)/2+20,e=>{
  const a=W.ea[e],b=W.eb[e],half=(W.etier[e]===6?3:halfWidth(W,e))+gap;
  const ax=(W.nx[a]-x)*c+(W.ny[a]-y)*s,ay=-(W.nx[a]-x)*s+(W.ny[a]-y)*c,bx=(W.nx[b]-x)*c+(W.ny[b]-y)*s,by=-(W.nx[b]-x)*s+(W.ny[b]-y)*c;
  let lo=0,hi=1;
  let d=bx-ax,m=w/2+half;
  if(Math.abs(d)<1e-9){if(Math.abs(ax)>m)return true}else{const u=(-m-ax)/d,v=(m-ax)/d;lo=Math.max(lo,Math.min(u,v));hi=Math.min(hi,Math.max(u,v))}
  d=by-ay;m=h/2+half;
  if(Math.abs(d)<1e-9){if(Math.abs(ay)>m)return true}else{const u=(-m-ay)/d,v=(m-ay)/d;lo=Math.max(lo,Math.min(u,v));hi=Math.min(hi,Math.max(u,v))}
  return lo>hi});
}

const FIRST=['Saraswati','Gyan Jyoti','Little Lotus','Bright Future','Vidya Niketan','Nalanda','New Horizon','Sunrise','Green Valley','Ekta','Pragati','Deepshikha','Aryabhata','Sunflower','Navjyoti','Sharda','Morning Star','Blue Bells','Gurukul','Maitri','Kiran','Tarang','Udaan','Sankalp','Ankur','Prerna','Chetana','Sadbhavna','Lotus Valley','Silver Oak','Banyan Tree','Kadamba'];
const SMALL_END=['Primary School','Public School','Vidyalaya','Bal Mandir','Shishu Vihar','Middle School','Nursery School','English School'];
const BIG_END=['High School','Senior Secondary School','International School','Model School','Vidyapeeth','Academy'];

function findSchools(W,G,R){
 const{nx,ny,ea,eb,eL,etier,erev,E}=W,out=[],taken=W.lots.map(l=>({x:l.x,y:l.y,r:Math.hypot(l.w,l.h)/2}));
 const byCity=W.cities.map(()=>[]);
 for(let e=0;e<E;e++)if((erev[e]<0||erev[e]>e)&&isRoad(W,e))byCity[W.ecity[e]].push(e);
 for(const c of W.cities){if(c.outside)continue;
  // built-up area: 200 m cells that hold an ordinary street
  const built=new Set(),small=[],big=[],all=[];
  for(const e of byCity[c.id]){
   built.add(((nx[ea[e]]-c.x+1e5)/200|0)*4096+((ny[ea[e]]-c.y+1e5)/200|0));
   if(eL[e]<60)continue;all.push(e);if(etier[e]===0)small.push(e);else big.push(e)}
  const want=Math.max(2,Math.round(built.size*.04/2)),wantBig=Math.max(1,Math.round(want*.2)),used=new Set(),mine=[];
  const place=(pool,isBig,count,sizes)=>{let got=0;
   for(let tries=0;got<count&&tries<count*120&&pool.length;tries++){
    const e=pool[R()*pool.length|0],a=ea[e],b=eb[e],L=eL[e],dx=(nx[b]-nx[a])/L,dy=(ny[b]-ny[a])/L;
    const gx=(nx[a]+nx[b])/2,gy=(ny[a]+ny[b])/2,apart=tries<count*40?600:tries<count*80?450:300;
    if(mine.some(s=>Math.hypot(s.gx-gx,s.gy-gy)<apart))continue;
    let found=null;
    for(const[w,h]of sizes){const off=halfWidth(W,e)+5+h/2;
     for(const side of R()<.5?[1,-1]:[-1,1]){const x=gx+dy*off*side,y=gy-dx*off*side,rad=Math.hypot(w,h)/2;
      // local x runs along the road and local +y points back to it
      const rot=Math.atan2(dy,dx)+(side>0?0:Math.PI);
      if(taken.some(t=>Math.hypot(t.x-x,t.y-y)<(t.r+rad)*.85)||!clearOfRoads(W,G,x,y,w,h,rot,3))continue;
      found={x,y,w,h,rot};break}
     if(found)break}
    if(!found)continue;
    let nm;do nm=FIRST[R()*FIRST.length|0]+' '+(isBig?BIG_END:SMALL_END)[R()*(isBig?BIG_END:SMALL_END).length|0];while(used.has(nm));used.add(nm);
    const s={name:nm,node:R()<.5?a:b,x:found.x,y:found.y,city:c.id,big:isBig,radius:isBig?220:120,edges:[],w:found.w,h:found.h,rot:found.rot,gx,gy,front:e};
    mine.push(s);taken.push({x:s.x,y:s.y,r:Math.hypot(s.w,s.h)/2});got++}
   return got};
  place(big,true,wantBig,[[104,66],[88,56],[74,48],[60,40]]);
  place(small,false,want-wantBig,[[58,40],[48,32],[38,28],[30,22]]);
  for(const s of mine){out.push(s);W.places.push({node:s.node,name:W.real?s.name:c.name+' '+s.name,short:s.name,city:c.id,kind:'school',x:s.x,y:s.y})}
 }
 return out;
}

function limits(W,G,schools){
 const zl=new Float32Array(W.E),{nx,ny,ea,eb,erev}=W;
 for(const s of schools){
  const set=new Set([s.front]);
  G.near(s.gx,s.gy,s.radius,e=>{if(!isRoad(W,e))return;const a=ea[e],b=eb[e];
   if(Math.hypot((nx[a]+nx[b])/2-s.gx,(ny[a]+ny[b])/2-s.gy)<s.radius)set.add(e)});
  for(const e of set)for(const k of[e,erev[e]]){if(k<0)continue;s.edges.push(k);const v=W.etier[k]===0?SMALL:BIG;if(!zl[k]||v<zl[k])zl[k]=v}
  s.edges.sort((a,b)=>a-b);delete s.front;
 }
 return zl;
}

// same trim the map uses for where a junction's surface ends on each arm
function junctionEnd(W,arms,v,e){
 const{nx,ny,ea,eb}=W,o=ea[e]===v?eb[e]:ea[e],ax=nx[o]-nx[v],ay=ny[o]-ny[v],al=Math.hypot(ax,ay)||1,hw=halfWidth(W,e);let t=0;
 for(let i=0;i<arms.length;i++){const q=arms[i];if(q===e)continue;
  const p=ea[q]===v?eb[q]:ea[q],bx=nx[p]-nx[v],by=ny[p]-ny[v],l=al*(Math.hypot(bx,by)||1),hq=halfWidth(W,q),c=(ax*bx+ay*by)/l,sn=Math.abs(ax*by-ay*bx)/l;
  if(sn<.2){if(c>0)t=Math.max(t,hq*2);continue}
  t=Math.max(t,clamp((hq+hw*Math.abs(c))/sn,hq,hq*2.5+hw))}
 return t+1;
}

function findCrossings(W,G,schools){
 const{N,E,nx,ny,ea,eb,eL,etier,erev,elanes,outStart,outList,inStart,inList}=W,out=[];
 const busy=new Uint8Array(E),PULL={station:1,market:1,hospital:1,college:1,mall:1};
 // nearest suitable road to a point
 const nearest=(x,y,r,ok)=>{let best=-1,bd=r*r;G.near(x,y,r,e=>{if(!isRoad(W,e)||!ok(e))return;const a=ea[e],b=eb[e],dx=nx[b]-nx[a],dy=ny[b]-ny[a],t=clamp(((x-nx[a])*dx+(y-ny[a])*dy)/(dx*dx+dy*dy||1),.2,.8),d=(x-nx[a]-dx*t)**2+(y-ny[a]-dy*t)**2;if(d<bd){bd=d;best=e}});return best};
 for(const p of W.places)if(PULL[p.kind]){const x=nx[p.node],y=ny[p.node];G.near(x,y,160,e=>{if(isRoad(W,e)&&Math.hypot((nx[ea[e]]+nx[eb[e]])/2-x,(ny[ea[e]]+ny[eb[e]])/2-y)<160){busy[e]=1;if(erev[e]>=0)busy[erev[e]]=1}})}
 const have=new Uint8Array(E);
 const add=(e,s,node,depth)=>{out.push({edge:e,s,node,signal:false,mid:node<0,depth});have[e]=1;if(erev[e]>=0)have[erev[e]]=1};
 // junction arms
 const arms=[];
 for(let v=0;v<N;v++){
  if(W.ncity[v]<0||W.nz[v]!==0)continue;
  const nIn=inStart[v+1]-inStart[v],nOut=outStart[v+1]-outStart[v];
  if(!(nIn>2||nOut>2||(nOut===1&&nIn>1)||(nIn===1&&nOut>1)))continue;
  arms.length=0;let widest=1,main=0;
  for(let q=outStart[v];q<outStart[v+1];q++)arms.push(outList[q]);
  for(let q=inStart[v];q<inStart[v+1];q++){const e=inList[q];if(erev[e]<0)arms.push(e)}
  if(arms.length<3)continue;
  for(const e of arms){widest=Math.max(widest,elanes[e]);if(etier[e]>=1&&etier[e]<=3)main++}
  for(const e of arms){
   const t=etier[e];if(!isRoad(W,e))continue;
   const h=Math.imul(v+1,2654435761)^Math.imul(e+1,40503),r=((h>>>7)&1023)/1024;
   if(t===0?!(busy[e]&&r<.5):!(main>=3||busy[e]||r<.2))continue;
   const into=eb[e]===v?e:erev[e]; // the direction driving into the junction, when there is one
   const k=into>=0?into:e,L=eL[k],depth=t===2?4:3;
   const near=Math.max(widest*3.5+1.3,junctionEnd(W,arms,v,e)-.4);
   if(2*(near+depth)+12>L||near>widest*3.5+7)continue; // short road or very skew arm: no room to wait between stripes
   add(k,eb[k]===v?L-near-depth/2:near+depth/2,v,depth)}
 }
 // mid-block: outside schools, then stations, markets, hospitals, colleges and malls
 const mid=(e,depth)=>{if(e<0||have[e]||eL[e]<46)return;add(e,eL[e]/2,-1,depth)};
 for(const s of schools)mid(nearest(s.gx,s.gy,30,e=>eL[e]>=46),s.big?4:3);
 for(const p of W.places)if(PULL[p.kind])mid(nearest(nx[p.node],ny[p.node],90,e=>eL[e]>=60&&!have[e]),3);
 return out;
}

function index(W,crossings){
 const E=W.E,erev=W.erev,start=new Int32Array(E+1);
 for(const c of crossings){start[c.edge+1]++;const r=erev[c.edge];if(r>=0)start[r+1]++}
 for(let e=0;e<E;e++)start[e+1]+=start[e];
 const n=start[E],s0=new Float32Array(n),s1=new Float32Array(n),mid=new Uint8Array(n),id=new Int32Array(n),used=new Uint8Array(E);
 const put=(e,s,c,i)=>{let k=start[e]+used[e]++;const a=s-c.depth/2; // keep each road's list in driving order
  for(;k>start[e]&&s0[k-1]>a;k--){s0[k]=s0[k-1];s1[k]=s1[k-1];mid[k]=mid[k-1];id[k]=id[k-1]}
  s0[k]=a;s1[k]=s+c.depth/2;mid[k]=c.mid?1:0;id[k]=i};
 for(let i=0;i<crossings.length;i++){const c=crossings[i],r=erev[c.edge];put(c.edge,c.s,c,i);if(r>=0)put(r,W.eL[c.edge]-c.s,c,i)}
 return{start,s0,s1,mid,n:id};
}

function apply(W){
 if(W.crossings)return W;
 const R=rng((W.seed||1)*65537+29);
 // a plain copy of what the searches read: W has had so many fields added that reading it in a loop is slow
 const T={N:W.N,E:W.E,nx:W.nx,ny:W.ny,nz:W.nz,ncity:W.ncity,ea:W.ea,eb:W.eb,eL:W.eL,etier:W.etier,erev:W.erev,elanes:W.elanes,ecity:W.ecity,ez0:W.ez0,ez1:W.ez1,
  outStart:W.outStart,outList:W.outList,inStart:W.inStart,inList:W.inList,bounds:W.bounds,lots:W.lots,places:W.places,cities:W.cities};
 const G=grid(T);
 W.evBase=Float32Array.from(W.ev);
 W.schools=findSchools(T,G,R);
 W.zoneLimit=limits(T,G,W.schools);
 W.crossings=findCrossings(T,G,W.schools);
 W.zebra=index(T,W.crossings);
 W.schoolsActive=false;
 setActive(W,null,true);
 return W;
}

// queue engine: free-flow time of a road including what its crossings cost
function freeTime(W,e,care){
 const v=W.ev[e],Z=W.zebra;let t=Math.max(.2,W.eL[e]/v);
 for(let k=Z.start[e];k<Z.start[e+1];k++){
  if(!Z.mid[k])t+=.2; // the stop line sits a few metres further back
  else if(care&&v>VC)t+=(v-VC)**2/(2*v)*(1/1.5+1/1.8);
 }
 return t;
}
function retime(W,H,edges){
 const m=H.meso,care=!H.sim||H.sim.cfg.crossingCare!==false;
 for(const e of edges){
  if(H.V)H.V.edges[e].v=W.ev[e];
  if(!m)continue;
  const t=Math.fround(freeTime(W,e,care)),d=t-m.ff[e];if(!d)continue;
  m.ff[e]=t;m.obs[e]=Math.max(t,m.obs[e]+d);m._weights(e,e+1); // cars already on the road keep their arrival time
 }
}
function setActive(W,H,on){
 on=!!on;const edges=[];
 for(let e=0;e<W.E;e++){const z=W.zoneLimit[e];if(!z)continue;W.ev[e]=on?Math.min(z,W.evBase[e]):W.evBase[e];edges.push(e)}
 W.schoolsActive=on;
 if(H)retime(W,H,edges);
}

function attach(H){
 if(H.streetlife)return H.streetlife;
 const W=H.W,Z=W.zebra,s=H.sim,E=H.V.edges,N=H.V.nodes;
 if(s.cfg.crossingCare===undefined)s.cfg.crossingCare=true;
 const zebraRoads=[];for(let e=0;e<W.E;e++)if(Z.start[e+1]>Z.start[e]||W.zoneLimit[e])zebraRoads.push(e);
 let care=s.cfg.crossingCare;retime(W,H,zebraRoads);

 // where a car waits at the end of road e: before the zebra if the junction arm has one, else the usual setback
 const lineAt=e=>{for(let k=Z.start[e.id+1]-1;k>=Z.start[e.id];k--)if(!Z.mid[k]&&Z.s0[k]>e.L/2)return e.L-(e.L-Z.s0[k])-.9;return e.L-N[e.b].sb};
 // would this car have to stand with part of itself between a and b (metres from the start of road e)?
 const jammed=(c,L,a,b,ahead)=>{if(!L||L.o.v>=4)return false;const stop=c.s+L.gap-3-ahead;return stop>a-.5&&stop-c.k.len<b+.3};
 // room already promised to cars crossing the junction into the same lane ahead of this one
 const promised=(c,n,nx)=>{let t=0;const mine=n.claims.get(c),ol=Math.min(c.lane,E[nx].lanes-1);
  for(const[k,q]of n.claims){if(k===c)break;if(q.o===nx&&q.ol===(mine?mine.ol:ol)&&k.e!==nx)t+=k.k.len+3}return t};
 // nearest place this car has to hold back at so that it never stands on stripes; Infinity = none
 const holdPoint=(c,e)=>{
  let hold=Infinity,L;const s0=c.s,len=c.k.len,leader=()=>L===undefined?(L=s.lead(c,c.lane)):L;
  for(let k=Z.start[e.id];k<Z.start[e.id+1];k++){
   const a=Z.s0[k],b=Z.s1[k];if(a-s0<-1.5||a-s0>60)continue;
   if(!Z.mid[k]){if(a>e.L/2&&(c.halt||jammed(c,leader(),a,b,0)))hold=Math.min(hold,a-.9)}
   else if(jammed(c,leader(),a,b,0))hold=Math.min(hold,a-.8)}
  const nx=c.r[c.i+1];
  if(nx!==undefined&&e.L-s0<60)for(let k=Z.start[nx];k<Z.start[nx+1];k++){
   const a=Z.s0[k],b=Z.s1[k],far=a>E[nx].L/2;if(a>60||(!Z.mid[k]&&far))continue;
   if(jammed(c,leader(),e.L+a,e.L+b,promised(c,N[e.b],nx)))hold=Math.min(hold,Z.mid[k]&&a>len+2?e.L+a-.8:lineAt(e))} // no room past it: wait before the junction
  return hold;
 };

 const want=s.want,idm=s.idm,junctions=s.junctions;
 s.want=function(c,e){
  let v=want.call(this,c,e);c.zd=undefined;
  const nx=c.r[c.i+1],left=e.L-c.s;
  if(nx!==undefined&&W.zoneLimit[nx]&&E[nx].v<e.v)v=Math.min(v,Math.sqrt(E[nx].v**2+3*Math.max(0,left))); // ease down before a school zone
  if(this.cfg.crossingCare){
   for(let k=Z.start[e.id];k<Z.start[e.id+1];k++)if(Z.mid[k]&&c.s<Z.s1[k])v=Math.min(v,Math.sqrt(VS+2*Math.max(0,Z.s0[k]-c.s-4)));
   if(nx!==undefined&&left<60)for(let k=Z.start[nx];k<Z.start[nx+1];k++)if(Z.mid[k])v=Math.min(v,Math.sqrt(VS+2*Math.max(0,left+Z.s0[k]-4)));
  }
  if(c.still<60){ // after a minute standing, moving matters more than a clear crossing
   const d=holdPoint(c,e)-c.s;
   if(d<Infinity&&d>-1.5&&c.v*c.v/7<=d+1)c.zd=d;
  }
  return v;
 };
 s.idm=function(c,v0,gap,vl){
  const a=idm.call(this,c,v0,gap,vl);
  return c.zd===undefined?a:Math.min(a,idm.call(this,c,v0,Math.max(.3,c.zd+3),0)); // 3 = standing gap, so the front stops at the point
 };
 if(junctions)s.junctions=function(){
  junctions.call(this);
  for(const c of this.cars){
   if(c.parked||c.still>=60)continue;const e=E[c.e],nx=c.r[c.i+1];if(nx===undefined||Z.start[nx]===Z.start[nx+1])continue;
   const n=N[e.b];if(e.L-c.s>40||!n.claims.has(c)||c.v*c.v/7>lineAt(e)-c.s+1||c.s>lineAt(e)+1.5)continue;
   let L;for(let k=Z.start[nx];k<Z.start[nx+1];k++){
    if(Z.mid[k]||Z.s0[k]>E[nx].L/2)continue;
    if(L===undefined)L=this.lead(c,c.lane);
    if(jammed(c,L,e.L+Z.s0[k],e.L+Z.s1[k],promised(c,n,nx))){n.claims.delete(c);c.cl.delete(n);c.halt=true;break}}
  }
 };
 const step=H.step;
 H.step=function(dt){if(s.cfg.crossingCare!==care){care=s.cfg.crossingCare;retime(W,H,zebraRoads)}return step.call(this,dt)};
 return H.streetlife={setActive:on=>setActive(W,H,on),setCare:on=>{s.cfg.crossingCare=!!on}};
}

const Streetlife={apply,attach,setActive};
if(typeof module!=='undefined')module.exports=Streetlife;
if(typeof window!=='undefined')window.Streetlife=Streetlife;else if(typeof self!=='undefined')self.Streetlife=Streetlife;
})();
