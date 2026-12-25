// Better junctions and highway connections. Rewrites the typed-array world before the engines exist.
//   Infra.apply(W,{roundabouts,turnLanes,ramps,grade}) -> W   (after World2.build and Streetlife.apply)
//     roundabouts {where,lanes:1|2,bypass}      turnLanes {where,length:100}
//     ramps       {where,twoLane,longer:250,separate}    grade {where,z:6|-5}
//     where: 'highway' (ramp or highway meets a city road) | 'slips' (flyover slip roads meet the cross road) |
//            'big' (arterial junctions) | a node id | an array of those. {max:n} limits how many are built.
//     Every junction is changed on its own and undone if the new roads would cross, overlap or not fit.
//   Infra.find(W,where) -> node ids          Infra.tune(meso) -> capacities for the queue engine
// Added to W: nodeKind (1 ring entry point, 2 ring exit point, 3/5 pure split, 6 merge without lights),
//   ringEdge (ring number+1), bay (1 = widened approach, the car picks its lane on entering), rings, infra {built,skipped}.
// Ring priority needs the engine change in micro2.js; micro2.js treats a ring as ordinary junctions.
(function(){
'use strict';
const KMH=1/3.6,CELL=200;
const RING=1,EXIT=2,SPLIT=3,DIVERGE=5,MERGE=6;

function segNear(ax,ay,bx,by,cx,cy,dx,dy){
 const rx=bx-ax,ry=by-ay,sx=dx-cx,sy=dy-cy,den=rx*sy-ry*sx;
 if(Math.abs(den)>1e-9){const t=((cx-ax)*sy-(cy-ay)*sx)/den,u=((cx-ax)*ry-(cy-ay)*rx)/den;if(t>=0&&t<=1&&u>=0&&u<=1)return[0,t,u]}
 let best=[1e18,0,0];
 const pt=(px,py,x0,y0,vx,vy)=>{let k=((px-x0)*vx+(py-y0)*vy)/(vx*vx+vy*vy||1);k=k<0?0:k>1?1:k;return[Math.hypot(px-x0-vx*k,py-y0-vy*k),k]};
 let p=pt(ax,ay,cx,cy,sx,sy);if(p[0]<best[0])best=[p[0],0,p[1]];
 p=pt(bx,by,cx,cy,sx,sy);if(p[0]<best[0])best=[p[0],1,p[1]];
 p=pt(cx,cy,ax,ay,rx,ry);if(p[0]<best[0])best=[p[0],p[1],0];
 p=pt(dx,dy,ax,ay,rx,ry);if(p[0]<best[0])best=[p[0],p[1],1];
 return best}

// ---------------- an editable copy of the world ----------------
function edit(W){
 const X=Array.from(W.nx),Y=Array.from(W.ny),Z=W.nz?Array.from(W.nz):X.map(()=>0),C=Array.from(W.ncity),K=W.nodeKind?Array.from(W.nodeKind):X.map(()=>0),
  ZO=W.zoneOf?Array.from(W.zoneOf):X.map(()=>-1),adj=X.map(()=>[]),roads=[],hash=new Map();
 let tx=null;
 const ck=(i,j)=>(i+5000)*20000+(j+5000);
 const cells=(x0,y0,x1,y1,f)=>{for(let i=Math.floor(Math.min(x0,x1)/CELL);i<=Math.floor(Math.max(x0,x1)/CELL);i++)for(let j=Math.floor(Math.min(y0,y1)/CELL);j<=Math.floor(Math.max(y0,y1)/CELL);j++)f(ck(i,j))};
 const insert=r=>{adj[r.a].push(r);adj[r.b].push(r);r.dead=false;if(!r.hashed){r.hashed=true;cells(X[r.a],Y[r.a],X[r.b],Y[r.b],k=>{let l=hash.get(k);if(!l)hash.set(k,l=[]);l.push(r)})}};
 const detach=r=>{r.dead=true;adj[r.a].splice(adj[r.a].indexOf(r),1);adj[r.b].splice(adj[r.b].indexOf(r),1)};
 const G={X,Y,Z,C,K,ZO,adj,roads,
  node(x,y,z,c,zone){X.push(Math.fround(x));Y.push(Math.fround(y));Z.push(z||0);C.push(c);K.push(0);ZO.push(zone??-1);adj.push([]);return X.length-1},
  road(o){const r={t:2,nm:-1,ow:false,lf:1,lb:1,v:50*KMH,zl:0,orig:-1,s0:0,s1:0,ring:0,bf:0,bb:0,o0:0,o1:0,...o,hashed:false};roads.push(r);insert(r);if(tx)tx.added.push(r);return r},
  rm(r){detach(r);if(tx)tx.removed.push(r)},
  len:r=>Math.hypot(X[r.b]-X[r.a],Y[r.b]-Y[r.a]),
  other:(r,n)=>r.a===n?r.b:r.a,
  // cut r at d metres from node `from`; returns [new node, piece touching `from`, far piece]
  split(r,from,d){const L=G.len(r),f=(from===r.a?d:L-d)/L,a=r.a,b=r.b,s=r.s0+(r.s1-r.s0)*f,o=r.o0+(r.o1-r.o0)*f;
   const n=G.node(X[a]+(X[b]-X[a])*f,Y[a]+(Y[b]-Y[a])*f,Z[a]+(Z[b]-Z[a])*f,C[a]===C[b]?C[a]:C[from],ZO[from]);
   G.rm(r);const p=G.road({...r,b:n,s1:s,o1:o}),q=G.road({...r,a:n,s0:s,o0:o});return[n,from===a?p:q,from===a?q:p]},
  begin(){tx={n:X.length,added:[],removed:[],kinds:[]}},
  kind(n,k){if(tx)tx.kinds.push([n,K[n]]);K[n]=k},
  set(r,key,v){if(tx)(tx.sets||(tx.sets=[])).push([r,key,r[key]]);r[key]=v},
  commit(){tx=null},
  rollback(){const t=tx;tx=null;for(const[r,k,v]of(t.sets||[]).reverse())r[k]=v;
   const born=new Set(t.added);for(const r of t.added)if(!r.dead)detach(r);for(const r of t.removed)if(!born.has(r))insert(r);
   for(const[n,k]of t.kinds.reverse())K[n]=k;
   for(const a of[X,Y,Z,C,K,ZO,adj])a.length=t.n;
   for(const l of hash.values())for(let i=l.length-1;i>=0;i--)if(born.has(l[i]))l.splice(i,1)},
  near(x0,y0,x1,y1,f){const seen=new Set();cells(x0,y0,x1,y1,k=>{const l=hash.get(k);if(l)for(const r of l)if(!r.dead&&!seen.has(r)){seen.add(r);f(r)}})},
  // would road f cross or run into a road it does not share a point with?
  clash(f,clear=2.5){let bad=false;const x0=X[f.a],y0=Y[f.a],x1=X[f.b],y1=Y[f.b];
   G.near(Math.min(x0,x1)-clear,Math.min(y0,y1)-clear,Math.max(x0,x1)+clear,Math.max(y0,y1)+clear,q=>{
    if(bad||q===f||q.a===f.a||q.a===f.b||q.b===f.a||q.b===f.b)return;
    const p=segNear(x0,y0,x1,y1,X[q.a],Y[q.a],X[q.b],Y[q.b]);
    if(p[0]<clear&&Math.abs(Z[f.a]+(Z[f.b]-Z[f.a])*p[1]-(Z[q.a]+(Z[q.b]-Z[q.a])*p[2]))<4.5)bad=true});
   return bad}};
 for(let e=0;e<W.E;e++){const r=W.erev[e];if(r>=0&&r<e)continue;
  G.road({a:W.ea[e],b:W.eb[e],t:W.etier[e],nm:W.ename[e],ow:r<0,lf:W.elanes[e],lb:r<0?0:W.elanes[r],v:W.evBase?W.evBase[e]:W.ev[e],zl:W.zoneLimit?W.zoneLimit[e]:0,
   orig:e,s0:0,s1:W.eL[e],ring:W.ringEdge?W.ringEdge[e]:0,bf:W.bay?W.bay[e]:0,bb:W.bay&&r>=0?W.bay[r]:0,o0:W.eoff0?W.eoff0[e]:0,o1:W.eoff1?W.eoff1[e]:0})}
 return G;
}

// the road leaving J along r, followed through points where nothing else joins
function chain(G,J,r){const out=[];let n=J,q=r,len=0;
 for(let k=0;k<40;k++){out.push({r:q,from:n,d:len});len+=G.len(q);n=G.other(q,n);
  if(G.adj[n].length!==2||G.K[n]||n===J||len>800)break;const next=G.adj[n][0]===q?G.adj[n][1]:G.adj[n][0];
  if(next.ow!==q.ow||next.ow&&(next.a===n)!==(q.a===G.other(q,n))||next.ring)break;q=next}
 return{seg:out,len,end:n,in:!r.ow||r.b===J,out:!r.ow||r.a===J,r}}
// point d metres along a chain: [x,y,z,segment index]
function along(G,ch,d){let i=0;while(i<ch.seg.length-1&&ch.seg[i+1].d<=d)i++;
 const s=ch.seg[i],a=s.from,b=G.other(s.r,a),f=Math.min(1,(d-s.d)/G.len(s.r));
 return[G.X[a]+(G.X[b]-G.X[a])*f,G.Y[a]+(G.Y[b]-G.Y[a])*f,G.Z[a]+(G.Z[b]-G.Z[a])*f,i]}
// the node d metres along the chain (an existing one if within 4 m), with the pieces before it
function cut(G,ch,d){const i=along(G,ch,d)[3],s=ch.seg[i],L=G.len(s.r),k=d-s.d,head=ch.seg.slice(0,i).map(s=>s.r);
 // never leave a piece shorter than about 12 m: move to the node that is already there
 if(k<13&&i)return{n:s.from,head,tail:ch.seg.slice(i)};
 if(k>L-13&&i<ch.seg.length-1)return{n:G.other(s.r,s.from),head:head.concat(s.r),tail:ch.seg.slice(i+1)};
 const[n,near,far]=G.split(s.r,s.from,Math.min(k,Math.max(L/2,L-13)));return{n,head:head.concat(near),tail:[{r:far,from:n,d:s.d+k},...ch.seg.slice(i+1)]}}
const recut=(G,J,tail,n)=>{const d0=tail[0]?.d??0;return{seg:tail.map(s=>({...s,d:s.d-d0})),len:tail.reduce((t,s)=>t+G.len(s.r),0),n}};
// the chain from P again after it was cut
function rejoin(G,P,q){let n=P,d=0;const seg=[];for(const r of[...q.head,...q.tail.map(s=>s.r)]){seg.push({r,from:n,d});d+=G.len(r);n=G.other(r,n)}return{seg,len:d,n:P}}
// lanes and direction flags of piece r, for traffic driving towards node `to` end of it
const toward=(r,to)=>r.b===to?'f':'b';

// ---------------- which junctions ----------------
function find(W,where){
 const G=W.__G||edit(W),out=[],list=Array.isArray(where)?where:[where];
 const ich=W.interchanges||[],sep=new Set((W.separations||[]).map(s=>s.node));
 for(const w of list){
  if(typeof w==='number'){out.push(w);continue}
  for(let n=0;n<G.X.length;n++){const a=G.adj[n];if(a.length<3||G.Z[n]!==0||G.K[n]||a.some(r=>r.ring))continue;
   const main=a.filter(r=>r.t>=2&&r.t!==6).length,hw=a.some(r=>r.t===4||r.t===5),ramp=a.some(r=>r.t===6);
   if(w==='highway'){if(a.some(r=>r.t===5))continue;
    if(ramp&&!sep.has(n)&&ich.some(q=>Math.hypot(q.x-G.X[n],q.y-G.Y[n])<300)||hw&&a.some(r=>r.t<4))out.push(n)}
   else if(w==='slips'){if(sep.has(n)&&ramp)out.push(n)}
   else if(w==='big'){if(!ramp&&!hw&&!sep.has(n)&&main>=3&&G.C[n]>=0)out.push(n)}
   else if(w==='all'){if(!a.some(r=>r.t===5))out.push(n)}}}
 return[...new Set(out)];
}

// ---------------- the four changes ----------------
function roundabout(G,J,o,info){
 const L=o.lanes===2?2:1,arms=G.adj[J].map(r=>chain(G,J,r));
 if(arms.length<3||arms.length>6||G.Z[J]!==0)return'not 3 to 6 roads';
 if(arms.some(a=>a.r.t===5||a.r.ring))return'highway itself';
 if(!arms.some(a=>a.in)||!arms.some(a=>a.out))return'one way only';
 let why='roads too short or too close in angle';
 const jx=G.X[J],jy=G.Y[J];
 for(const R of o.radius?[o.radius]:L===1?[18,22,26,30]:[25,30,35]){
  const D=R+24;if(arms.some(a=>a.len<D+26))continue;
  const dl=Math.max(Math.asin((L===1?6:8)/R),6.4/R),apart=2*Math.asin(12.6/(2*R)),TAU=6.283185307;
  arms.forEach(a=>{const p=along(G,a,D);a.z=p[2];a.th=a.nat=(Math.atan2(p[1]-jy,p[0]-jx)+TAU)%TAU;a.half=a.in&&a.out?dl:0});
  if(arms.some(a=>Math.abs(a.z)>.01))continue;
  // spread arms that arrive too close together; a one-way ramp can be bent round, a two-way road only a little
  const ring0=arms.slice().sort((a,b)=>a.th-b.th);
  for(let it=0;it<200;it++)for(let k=0;k<ring0.length;k++){const a=ring0[k],b=ring0[(k+1)%ring0.length],short=a.half+b.half+apart+.005-(((b.th-a.th)%TAU+TAU)%TAU||0);
   if(short>0&&short<TAU/2){const wa=a.half?1:4,wb=b.half?1:4;a.th-=short*wa/(wa+wb);b.th+=short*wb/(wa+wb)}}
  const off=a=>Math.abs(Math.atan2(Math.sin(a.th-a.nat),Math.cos(a.th-a.nat)));
  if(arms.some(a=>off(a)>(a.half?.3:1.1)||!a.half&&off(a)>.12&&a.len<D+55))continue;
  const stops=[];
  // angle grows clockwise on screen; keeping left, a car leaves before it reaches the matching entry
  arms.forEach((a,i)=>{if(a.half)stops.push({th:a.th-dl,i,kind:'exit'},{th:a.th+dl,i,kind:'entry'});else stops.push({th:a.th,i,kind:a.in?'entry':'exit'})});
  for(const s of stops)s.th=(s.th%TAU+TAU)%TAU;
  stops.sort((a,b)=>a.th-b.th);
  const gap=(p,q)=>((q.th-p.th)%6.283185307+6.283185307)%6.283185307;
  if(stops.some((s,k)=>2*R*Math.sin(gap(s,stops[(k+1)%stops.length])/2)<12.3)){why='arms too close in angle';continue}
  const mine=new Set();for(const a of arms)for(const s of a.seg)if(s.d<D)mine.add(s.r);
  let hit=false;const foot=R+L*1.75+3;
  G.near(jx-foot,jy-foot,jx+foot,jy+foot,r=>{if(mine.has(r)||Math.abs(G.Z[r.a])>4.4&&Math.abs(G.Z[r.b])>4.4)return;if(segNear(jx,jy,jx,jy,G.X[r.a],G.Y[r.a],G.X[r.b],G.Y[r.b])[0]<foot)hit=true});
  if(hit||o.lots.some(l=>Math.hypot(l.x-jx,l.y-jy)<foot+Math.min(l.w,l.h)/2)){why='something else is in the way';continue}
  G.begin();
  const c=G.C[J],zone=G.ZO[J],ring=info.rings.length+1,fresh=[],v=Math.min(30,Math.sqrt(2.6*R)*3.6)*KMH;
  const at=(th,rad=R)=>G.node(jx+Math.cos(th)*rad,jy+Math.sin(th)*rad,0,c,zone);
  // arms: cut back to the splitter P, D metres out
  for(const a of arms){const bend=!a.half&&off(a)>.12,q=cut(G,a,bend?Math.min(a.len-10,D+75):D);a.P=q.n;for(const r of q.head)G.rm(r);a.rest=recut(G,J,q.tail,q.n);
   if(bend){const m=q.tail[0]?.r||q.head[q.head.length-1],P=G.node((G.X[q.n]+jx+Math.cos(a.th)*R)/2,(G.Y[q.n]+jy+Math.sin(a.th)*R)/2,0,c,zone),base={t:m.t,nm:m.nm,ow:true,lf:m.lf,lb:0,v:Math.min(m.v,30*KMH)};
    const f=G.road(a.in?{...base,a:q.n,b:P}:{...base,a:P,b:q.n});fresh.push(f);a.P=P;a.rest={seg:[{r:f,from:P,d:0},...a.rest.seg.map(s=>({...s,d:s.d+G.len(f)}))],len:a.rest.len+G.len(f),n:P}}}
  for(const s of stops){s.n=at(s.th);G.kind(s.n,s.kind==='entry'?RING:EXIT)}
  stops.forEach((s,k)=>{const t=stops[(k+1)%stops.length],d=gap(s,t),parts=Math.max(1,Math.min(Math.floor(d*R/12.6),Math.ceil(d/.62)));
   let prev=s.n;for(let q=1;q<=parts;q++){const n=q===parts?t.n:at(s.th+d*q/parts);fresh.push(G.road({a:prev,b:n,t:2,nm:o.name,ow:true,lf:L,lb:0,v,ring}));prev=n}});
  for(const s of stops){const a=arms[s.i],near=a.rest.seg[0].r,P=a.P,inL=a.in?near[toward(near,P)==='f'?'lf':'lb']:0,outL=a.out?near[toward(near,P)==='f'?'lb':'lf']:0;
   const common={t:a.r.t,nm:a.r.nm,ow:true,lb:0,v:Math.min(a.r.v,30*KMH)};
   if(s.kind==='entry'){s.lanes=L===2?2:1;fresh.push(G.road({...common,a:P,b:s.n,lf:s.lanes}))}
   else fresh.push(G.road({...common,a:s.n,b:P,lf:L===2&&outL>1?2:1}));
   if(s.kind==='entry'){a.inL=inL;a.entry=s.lanes}}
  if(fresh.some(f=>G.clash(f))){G.rollback();why='new roads would cross others';continue}
  G.commit();
  // free left turn past the ring
  let byp=0;
  if(o.bypass)for(let k=0;k<stops.length;k++){const s=stops[k],t=stops[(k+1)%stops.length];if(s.kind!=='entry'||t.kind!=='exit'||s.i===t.i)continue;
   const a=arms[s.i],b=arms[t.i],sep=((b.th-a.th)%6.283185307+6.283185307)%6.283185307;if(sep<.8||sep>2.4||a.rest.len<70||b.rest.len<45)continue;
   G.begin();const qa=cut(G,a.rest,55),qb=cut(G,b.rest,30);
   if(qa.n===a.P||qb.n===b.P||G.K[qa.n]||G.K[qb.n]){G.rollback();continue}
   const x0=G.X[qa.n],y0=G.Y[qa.n],x1=G.X[qb.n],y1=G.Y[qb.n],cx=jx+(Math.cos(a.th)+Math.cos(b.th))*(D+30)*.46,cy=jy+(Math.sin(a.th)+Math.sin(b.th))*(D+30)*.46,add=[];
   const parts=Math.max(1,Math.min(4,Math.floor(Math.hypot(x1-x0,y1-y0)/17)));
   let prev=qa.n;for(let q=1;q<=parts;q++){const u=q/parts,w=1-u,n=q===parts?qb.n:G.node(w*w*x0+2*w*u*cx+u*u*x1,w*w*y0+2*w*u*cy+u*u*y1,0,c,zone);add.push(G.road({a:prev,b:n,t:6,ow:true,lf:1,lb:0,v:25*KMH}));prev=n}
   if(add.some(f=>G.len(f)<12||G.clash(f,4)||segNear(jx,jy,jx,jy,G.X[f.a],G.Y[f.a],G.X[f.b],G.Y[f.b])[0]<foot+2)){G.rollback();continue}
   G.kind(qa.n,DIVERGE);G.kind(qb.n,MERGE);G.commit();byp++;
   a.rest=rejoin(G,a.P,qa);b.rest=rejoin(G,b.P,qb)}
  // splitters; widen a narrower approach so both ring lanes are fed
  for(const a of arms){const P=a.P;
   if(!a.in){G.kind(P,SPLIT);continue}
   G.kind(P,a.inL>a.entry?MERGE:SPLIT);
   if(L===2&&a.inL===1){const d=Math.min(30,a.rest.len-8);if(d>=14&&!a.rest.seg.some(s=>s.d<d-13&&G.K[G.other(s.r,s.from)])){const q=cut(G,a.rest,d);let to=P;for(const r of q.head){const k=toward(r,to);G.set(r,k==='f'?'lf':'lb',2);G.set(r,k==='f'?'bf':'bb',1);to=G.other(r,to)}a.rest=chain(G,P,q.head[0])}}}
  info.rings.push({x:jx,y:jy,r:R,lanes:L,city:c,z:0});
  info.built.push({type:'roundabout',x:jx,y:jy,r:R,lanes:L,arms:arms.length,bypass:byp,node:J});
  return null;
 }
 return why;
}

function turnLanes(G,J,o,info){
 const arms=G.adj[J].map(r=>chain(G,J,r));if(arms.length<3)return'not a junction';
 let done=0;
 for(const a of arms){if(!a.in||a.r.t===5||a.r.ring)continue;const r=a.r,k0=toward(r,J);if(r[k0==='f'?'bf':'bb']||r[k0==='f'?'lf':'lb']>2)continue;
  const d=Math.min(o.length||100,a.len-18);if(d<40)continue;
  G.begin();const q=cut(G,a,d);let to=J;
  for(const s of q.head){const k=toward(s,to),key=k==='f'?'lf':'lb';G.set(s,key,s[key]+1);G.set(s,k==='f'?'bf':'bb',1);to=G.other(s,to)}
  G.commit();done++}
 if(!done)return'approaches too short';
 info.built.push({type:'turnLanes',x:G.X[J],y:G.Y[J],arms:done,node:J});return null;
}

function ramps(G,J,o,info){
 const arms=G.adj[J].map(r=>chain(G,J,r)),exits=arms.filter(a=>a.r.ow&&a.r.t===6&&a.r.b===J);
 if(!exits.length)return'no ramp arrives here';
 const made={type:'ramps',x:G.X[J],y:G.Y[J],node:J,twoLane:0,longer:0,separate:0};
 for(const a of exits){
  // the whole ramp, back to where it left its road
  const pieces=[];let n=J,r=a.r;
  for(let k=0;k<20;k++){pieces.push(r);n=r.a;const prev=G.adj[n].filter(q=>q.ow&&q.t===6&&q.b===n);if(G.adj[n].some(q=>!(q.ow&&q.t===6))||prev.length!==1||G.adj[n].length!==2)break;r=prev[0]}
  const S=n;
  if(o.twoLane){for(const p of pieces)p.lf=Math.max(p.lf,2);made.twoLane++}
  if(o.longer){
   const first=pieces[pieces.length-1],hw=G.adj[S].filter(q=>q.t>=4&&q.t<6);
   // the highway side that traffic for this ramp arrives from: the one behind the ramp's first piece
   const k=first.b,dx=G.X[k]-G.X[S],dy=G.Y[k]-G.Y[S];
   const up=hw.find(q=>(G.X[G.other(q,S)]-G.X[S])*dx+(G.Y[G.other(q,S)]-G.Y[S])*dy<0);
   if(up){const ch=chain(G,S,up);if(ch.len>o.longer+40){
    G.begin();const q=cut(G,ch,o.longer),U=q.n,ux=(G.X[S]-G.X[U]),uy=(G.Y[S]-G.Y[U]),l=Math.hypot(ux,uy),lx=uy/l,ly=-ux/l,m=G.node(G.X[S]+lx*17,G.Y[S]+ly*17,G.Z[S],G.C[S],G.ZO[S]),
     b=G.node(G.X[U]+ux*.25+lx*15,G.Y[U]+uy*.25+ly*15,G.Z[U],G.C[U],G.ZO[U]),
     base={t:6,nm:first.nm,ow:true,lf:first.lf,lb:0,v:first.v};
    G.rm(first);const add=[G.road({...base,a:U,b:b}),G.road({...base,a:b,b:m}),G.road({...base,a:m,b:k})];
    if(add.some(f=>G.clash(f,6)))G.rollback();else{G.commit();made.longer++}}}}
  if(o.separate&&arms.some(x=>x.r.ow&&x.r.t===6&&x.r.a===J)){
   const last=a.r,k=last.a,kx=G.X[k]-G.X[J],ky=G.Y[k]-G.Y[J];
   const through=arms.filter(x=>!x.r.ow&&x.len>95).sort((p,q)=>{const c=x=>{const m=G.other(x.r,J),vx=G.X[m]-G.X[J],vy=G.Y[m]-G.Y[J];return(vx*kx+vy*ky)/Math.hypot(vx,vy)};return c(q)-c(p)})[0];
   if(through){G.begin();const q=cut(G,through,70);G.rm(last);const f=G.road({...last,b:q.n,orig:-1});
    if(G.clash(f,5))G.rollback();else{G.commit();made.separate++}}}
 }
 if(!made.twoLane&&!made.longer&&!made.separate)return'no room';
 info.built.push(made);return null;
}

function grade(G,J,o,info){
 if(G.Z[J]!==0)return'already off the ground';
 const all=G.adj[J],arms=all.map(r=>chain(G,J,r)),z=o.z||6;
 if(arms.length<3||all.some(r=>r.t===6||r.t===5))return'has ramps already';
 const ang=a=>{const m=G.other(a.r,J);return[(G.X[m]-G.X[J])/G.len(a.r),(G.Y[m]-G.Y[J])/G.len(a.r)]};
 let pair=null,best=0;
 for(let i=0;i<arms.length;i++)for(let j=0;j<i;j++){const a=ang(arms[i]),b=ang(arms[j]),w=arms[i].r.lf+arms[j].r.lf+arms[i].r.t+arms[j].r.t;
  if(!arms[i].r.ow&&!arms[j].r.ow&&a[0]*b[0]+a[1]*b[1]<-.985&&w>best){best=w;pair=[arms[i],arms[j]]}}
 if(!pair)return'no straight road through';
 // walk each side out to about 270 m, through side streets, staying straight
 const sides=[];
 for(const a of pair){const u=ang(a),pieces=[],stops=[];let n=J,r=a.r,d=0;
  for(;;){const m=G.other(r,n),L=G.len(r);
   if(d+L>330){pieces.push({r,n,d,cut:270-d});d=270;break}
   pieces.push({r,n,d});d+=L;n=m;if(d>=235)break;
   const next=G.adj[n].find(q=>q!==r&&!q.ow&&(()=>{const o=G.other(q,n),l=G.len(q);return((G.X[o]-G.X[n])*u[0]+(G.Y[o]-G.Y[n])*u[1])/l>.985})());
   if(!next)return'through road too short';
   stops.push({m:n,d});r=next}
  sides.push({u,pieces,stops,L:d,end:n})}
 if(sides.some(s=>s.stops.some(m=>m.d<55||G.K[m.m]||G.adj[m.m].some(q=>q.t===6||q.t===5||q.t===3&&!s.pieces.some(p=>p.r===q)))))return'side road too close';
 G.begin();
 const c=G.C[J],zone=G.ZO[J],fresh=[],deck=[],proto=pair[0].r;
 const link=(a,b,p)=>{const r=G.road({...p,a,b,orig:-1,zl:0});if(G.len(r)<25)r.short=true;fresh.push(r);return r};
 const through=new Set();for(const s of sides)for(const p of s.pieces)through.add(p.r);
 for(const s of sides){
  const last=s.pieces[s.pieces.length-1];
  if(last.cut){const[n,near,far]=G.split(last.r,last.n,last.cut);s.end=n;through.delete(last.r);through.add(near)}
  const dx=-s.u[0],dy=-s.u[1],lx=dy,ly=-dx,p=s.end,flat=Math.max(45,s.L-180);
  const U=G.node(G.X[J]-dx*flat,G.Y[J]-dy*flat,z,c,zone);deck.push(U);
  const offs=s.stops.map(m=>[1,-1].map(sg=>G.node(G.X[J]-dx*m.d+lx*19*sg,G.Y[J]-dy*m.d+ly*19*sg,0,c,zone)));
  const sj=[1,-1].map(sg=>G.node(G.X[J]-dx*38+lx*19*sg,G.Y[J]-dy*38+ly*19*sg,0,c,zone));
  s.slips={p,U,offs,sj,lx,ly};
  s.cross=s.stops.map(m=>G.adj[m.m].filter(q=>!through.has(q)));
 }
 const seen=new Set();for(const r of through)G.rm(r);
 const slip={t:6,nm:-1,ow:true,lf:1,lb:0,v:40*KMH};
 sides.forEach((s,i)=>{const{p,U,offs,sj,lx,ly}=s.slips;
  link(p,U,proto);
  const inb=[p,...offs.map(o=>o[0]).reverse(),sj[0],J],outb=[J,sj[1],...offs.map(o=>o[1]),p];
  for(const path of[inb,outb])for(let k=1;k<path.length;k++)link(path[k-1],path[k],slip);
  s.stops.forEach((m,k)=>{for(const q of s.cross[k]){const o=G.other(q,m.m),side=(G.X[o]-G.X[m.m])*lx+(G.Y[o]-G.Y[m.m])*ly,n=offs[k][side>0?0:1];
   G.rm(q);const r=q.a===m.m?link(n,o,q):link(o,n,q);r.short=false}})});
 link(deck[0],deck[1],proto);
 if(fresh.some(f=>f.short||G.clash(f))){G.rollback();return'new roads would cross others'}
 G.commit();
 info.built.push({type:'grade',x:G.X[J],y:G.Y[J],z,node:J});return null;
}

// ---------------- back to typed arrays ----------------
function zebraIndex(W,crossings){
 const E=W.E,erev=W.erev,start=new Int32Array(E+1);
 for(const c of crossings){start[c.edge+1]++;const r=erev[c.edge];if(r>=0)start[r+1]++}
 for(let e=0;e<E;e++)start[e+1]+=start[e];
 const n=start[E],s0=new Float32Array(n),s1=new Float32Array(n),mid=new Uint8Array(n),id=new Int32Array(n),used=new Uint8Array(E);
 const put=(e,s,c,i)=>{let k=start[e]+used[e]++;const a=s-c.depth/2;
  for(;k>start[e]&&s0[k-1]>a;k--){s0[k]=s0[k-1];s1[k]=s1[k-1];mid[k]=mid[k-1];id[k]=id[k-1]}
  s0[k]=a;s1[k]=s+c.depth/2;mid[k]=c.mid?1:0;id[k]=i};
 for(let i=0;i<crossings.length;i++){const c=crossings[i],r=erev[c.edge];put(c.edge,c.s,c,i);if(r>=0)put(r,W.eL[c.edge]-c.s,c,i)}
 return{start,s0,s1,mid,n:id};
}

function emit(W,G,info){
 const{X,Y,Z,C,K,ZO,adj}=G,old={E:W.E,erev:W.erev,eL:W.eL,nx:W.nx,ny:W.ny};
 const newId=new Int32Array(X.length).fill(-1),order=[];
 for(let n=0;n<X.length;n++)if(adj[n].length){newId[n]=order.length;order.push(n)}
 const N=order.length,pick=(a,T)=>T.from(order,n=>a[n]);
 const nx=pick(X,Float32Array),ny=pick(Y,Float32Array),nz=pick(Z,Float32Array),ncity=pick(C,Int8Array),nodeKind=pick(K,Uint8Array),zoneOf=pick(ZO,Int16Array);
 const live=G.roads.filter(r=>!r.dead);let E=0;for(const r of live)E+=r.ow?1:2;
 const ea=new Int32Array(E),eb=new Int32Array(E),eL=new Float32Array(E),ev=new Float32Array(E),elanes=new Uint8Array(E),etier=new Uint8Array(E),erev=new Int32Array(E),
  ename=new Int16Array(E),ecity=new Int8Array(E),ez0=new Float32Array(E),ez1=new Float32Array(E),evBase=new Float32Array(E),zoneLimit=new Float32Array(E),ringEdge=new Uint16Array(E),bay=new Uint8Array(E),off0=new Float32Array(E),off1=new Float32Array(E);
 let k=0;const pieces=new Map();
 const put=(a,b,r,lanes,rev,by)=>{ea[k]=a;eb[k]=b;eL[k]=Math.hypot(nx[b]-nx[a],ny[b]-ny[a]);evBase[k]=r.v;zoneLimit[k]=r.zl;ev[k]=r.zl&&W.schoolsActive?Math.min(r.zl,r.v):r.v;
  elanes[k]=lanes;etier[k]=r.t;erev[k]=rev;ename[k]=r.nm;ecity[k]=ncity[a]===ncity[b]?ncity[a]:-1;ez0[k]=nz[a];ez1[k]=nz[b];ringEdge[k]=r.ring;bay[k]=by;if(r.ow){off0[k]=r.o0;off1[k]=r.o1}k++};
 for(const r of live){const a=newId[r.a],b=newId[r.b],f=k;r.id=f;
  if(r.ow)put(a,b,r,r.lf,-1,r.bf);else{put(a,b,r,r.lf,f+1,r.bf);put(b,a,r,r.lb,f,r.bb)}
  if(r.orig>=0){let l=pieces.get(r.orig);if(!l)pieces.set(r.orig,l=[]);l.push(r)}}
 const csr=key=>{const start=new Int32Array(N+1),list=new Int32Array(E);for(let e=0;e<E;e++)start[key[e]+1]++;for(let i=0;i<N;i++)start[i+1]+=start[i];const pos=start.slice(0,N);for(let e=0;e<E;e++)list[pos[key[e]]++]=e;return[start,list]};
 const[outStart,outList]=csr(ea),[inStart,inList]=csr(eb);
 // where is position s of old road e now?
 const where=(e,s)=>{const back=old.erev[e]>=0&&old.erev[e]<e,f=back?old.erev[e]:e,x=back?old.eL[e]-s:s;
  for(const r of pieces.get(f)||[])if(x>=r.s0-.01&&x<=r.s1+.01){const local=Math.max(0,Math.min(eL[r.id],x-r.s0));return back?(r.ow?null:{edge:r.id+1,s:eL[r.id]-local}):{edge:r.id,s:local}}
  return null};
 // nodes that lost all their roads hand over to the nearest ground node
 const flat=[];for(let n=0;n<N;n++)if(nz[n]===0&&!nodeKind[n])flat.push(n);
 const moved=new Map(),node=o=>{if(o<0)return o;if(newId[o]>=0)return newId[o];let b=moved.get(o);if(b!==undefined)return b;let m=1e18;
  for(const n of flat){if(W.ncity[o]!==ncity[n])continue;const d=(nx[n]-old.nx[o])**2+(ny[n]-old.ny[o])**2;if(d<m){m=d;b=n}}
  moved.set(o,b??0);return b??0};
 const places=(W.places||[]).map(p=>({...p,node:node(p.node)})),lots=(W.lots||[]).map(l=>({...l,node:node(l.node)}));
 const interchanges=(W.interchanges||[]).map(q=>({...q,node:node(q.node)})),separations=(W.separations||[]).map(q=>({...q,node:node(q.node)}));
 for(const b of info.built)if(b.type==='grade')separations.push({x:b.x,y:b.y,city:C[b.node],node:node(b.node),z:b.z});
 const zoneNode=W.zoneNode?Int32Array.from(W.zoneNode,o=>{const n=node(o);return n}):undefined;
 let drives=W.drives;
 if(drives){const de=[],ds=[],dd=[],dl=[];for(let i=0;i<drives.n;i++){const p=where(drives.edge[i],drives.s[i]);if(!p||etier[p.edge]!==0)continue;de.push(p.edge);ds.push(p.s);dd.push(drives.side[i]);dl.push(drives.len[i])}
  drives={n:de.length,edge:Int32Array.from(de),s:Float32Array.from(ds),side:Int8Array.from(dd),len:Float32Array.from(dl)}}
 let crossings=W.crossings;
 if(crossings){crossings=[];for(const c of W.crossings){const p=where(c.edge,c.s);if(!p||p.s<c.depth/2||p.s>eL[p.edge]-c.depth/2)continue;crossings.push({...c,edge:p.edge,s:p.s,node:c.node<0?-1:node(c.node)})}}
 let schools=W.schools;
 if(schools)schools=W.schools.map(s=>({...s,node:node(s.node),edges:[]}));
 if(schools)for(let e=0;e<E;e++)if(zoneLimit[e]){const mx=(nx[ea[e]]+nx[eb[e]])/2,my=(ny[ea[e]]+ny[eb[e]])/2;let b=null,m=1e18;for(const s of schools){const d=(s.gx-mx)**2+(s.gy-my)**2;if(d<m){m=d;b=s}}b?.edges.push(e)}
 Object.assign(W,{N,E,nx,ny,nz,ncity,ea,eb,eL,ev,elanes,etier,erev,ename,ecity,ez0,ez1,outStart,outList,inStart,inList,places,lots,interchanges,separations,drives,nodeKind,ringEdge,bay,rings:info.rings});
 if(W.eoff0){W.eoff0=off0;W.eoff1=off1}
 if(W.realBus)W.realBus={...W.realBus,lines:W.realBus.lines.map(l=>({...l,way:l.way.map(node)}))};
 if(zoneNode){W.zoneOf=zoneOf;W.zoneNode=zoneNode}
 if(W.crossings){W.crossings=crossings;W.schools=schools;W.evBase=evBase;W.zoneLimit=zoneLimit;W.zebra=zebraIndex(W,crossings)}
 let x0=1e18,y0=1e18,x1=-1e18,y1=-1e18;for(let i=0;i<N;i++){x0=Math.min(x0,nx[i]);y0=Math.min(y0,ny[i]);x1=Math.max(x1,nx[i]);y1=Math.max(y1,ny[i])}
 W.bounds={x0,y0,x1,y1};
}

function apply(W,opts={}){
 const G=edit(W),info={built:[],skipped:{},rings:(W.rings||[]).slice()},lots=W.lots||[];
 let name=W.names.indexOf('Circle');if(name<0&&opts.roundabouts){name=W.names.length;W.names=W.names.concat('Circle')}
 // order matters: the biggest change first, each junction gets only one of ring and fly-over
 const taken=new Set();W.__G=G;
 const run=(key,fn,exclusive)=>{const o=opts[key];if(!o)return;const list=find(W,o.where??'highway');let n=0;
  for(const J of list){if(n>=(o.max??1e9))break;if(exclusive&&taken.has(J)||!G.adj[J]?.length)continue;
   const why=fn(G,J,{...o,lots,name},info);if(why){const k=key+': '+why;info.skipped[k]=(info.skipped[k]||0)+1}else{n++;if(exclusive)taken.add(J)}}};
 try{run('grade',grade,true);run('ramps',ramps);run('roundabouts',roundabout,true);run('turnLanes',turnLanes,true)}
 finally{delete W.__G}
 emit(W,G,info);
 W.infra={built:info.built,skipped:info.skipped};
 return W;
}

// Queue engine capacities. Places where roads only part lose nothing; the ring takes what the give-way rule allows
// (entry shares set from bench_infra.js); a widened approach adds half a lane, not a whole one.
function tune(meso,o={}){
 const W=meso.W,entry=o.entry??.6;
 if(!W.nodeKind)return meso;
 for(let e=0;e<W.E;e++){const k=W.nodeKind[W.eb[e]],lanes=W.elanes[e];
  if(k===SPLIT||k===DIVERGE||k===EXIT)meso.headway[e]=2/lanes;
  else if(k===RING)meso.headway[e]=2/(lanes*(W.ringEdge[e]?.9:entry));
  else if(W.bay[e])meso.headway[e]*=lanes/(lanes-.5)}
 return meso;
}

const Infra={apply,find,tune};
if(typeof module!=='undefined')module.exports=Infra;
if(typeof window!=='undefined')window.Infra=Infra;else if(typeof self!=='undefined')self.Infra=Infra;
})();
