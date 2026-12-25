// World2: six cities and the highways between them, generated from a seed. See CONTRACT.md.
// EXTRA FIELDS beyond the contract:
//   W.nz Float32[N]        node height (ez0/ez1 are exactly the heights of the end nodes)
//   W.names                string table used by ename (also: W.N, W.E)
//   W.Z                    number of zones
//   W.drives.n             number of driveways
//   W.interchanges[{x,y,city,node}]   highway-over-ring interchanges (node = ring node under the deck)
//   W.separations[{x,y,city,node,z}]  arterial flyovers (z=+6) and underpasses (z=-5); node = ground junction
//   W.bounds {x0,y0,x1,y1}
//   W.seed, W.scale
//   W.fixes               local/urban roads removed by the final crossing safety net (normally 0)
(function(){
'use strict';
const KMH=1/3.6;
const SPEED=[25,40,50,70,80,100,40], LANES=[1,1,2,2,2,3,1];
function rng(s){return()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}

// x,y in km at scale 1. k: radius = k*sqrt(target); gap: local street spacing
const CITY=[
 {name:'Rekhapur',kind:'planned',target:80000,x:0, y:0, k:19.9,gap:135},
 {name:'Chaukhat',kind:'planned',target:60000,x:34,y:-3,k:19.9,gap:135},
 {name:'Adhgarh', kind:'semi',   target:70000,x:66,y:3, k:21.6,gap:135},
 {name:'Modpur',  kind:'semi',   target:50000,x:7, y:31,k:21.6,gap:135},
 {name:'Uljhan',  kind:'organic',target:40000,x:39,y:29,k:20.2,gap:116},
 {name:'Bhulpur', kind:'organic',target:20000,x:70,y:34,k:20.2,gap:116}];
const HIGHWAYS=[[0,1,5,'NH 16'],[1,2,5,'NH 16'],[0,3,5,'NH 55'],[1,4,5,'NH 57'],[3,4,4,'SH 9'],[4,5,4,'SH 12'],[2,5,4,'SH 15']];

// closest approach of two segments: returns [dist,t,u]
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

function build(opt){
 const seed=(opt&&opt.seed)??1, scale=(opt&&opt.scale)??1, R=rng(seed*7919+17), sq=Math.sqrt(scale);
 const X=[],Y=[],Z=[],C=[],adj=[],roads=[],names=[],nameId=new Map();
 const name=s=>{if(s==null)return-1;let i=nameId.get(s);if(i===undefined){i=names.length;names.push(s);nameId.set(s,i)}return i};
 const node=(x,y,c,z)=>{X.push(Math.fround(x));Y.push(Math.fround(y));Z.push(z||0);C.push(c);adj.push([]);return X.length-1};
 const CELL=200,hash=new Map(),cellKey=(i,j)=>(i+5000)*20000+(j+5000);
 const cells=(x0,y0,x1,y1,f)=>{for(let i=Math.floor(Math.min(x0,x1)/CELL);i<=Math.floor(Math.max(x0,x1)/CELL);i++)for(let j=Math.floor(Math.min(y0,y1)/CELL);j<=Math.floor(Math.max(y0,y1)/CELL);j++)f(cellKey(i,j))};
 const road=(a,b,t,nm,ow)=>{const id=roads.length;roads.push({a,b,t,nm:nm??-1,ow:!!ow,dead:false});adj[a].push(id);adj[b].push(id);
  cells(X[a],Y[a],X[b],Y[b],k=>{let l=hash.get(k);if(!l)hash.set(k,l=[]);l.push(id)});return id};
 const kill=id=>{const r=roads[id];if(r.dead)return;r.dead=true;adj[r.a].splice(adj[r.a].indexOf(id),1);adj[r.b].splice(adj[r.b].indexOf(id),1)};
 const other=(id,n)=>roads[id].a===n?roads[id].b:roads[id].a;
 const roadBetween=(a,b)=>adj[a].find(i=>other(i,a)===b);
 // would a segment conflict (cross or touch with <4.5 m height difference) with an existing road?
 function blocked(x0,y0,z0,x1,y1,z1,n0,n1,skip){
  let hit=false;
  cells(x0-2,y0-2,x1+2,y1+2,k=>{if(hit)return;const l=hash.get(k);if(!l)return;for(const id of l){const r=roads[id];if(r.dead||(skip&&skip.has(id)))continue;
   if(r.a===n0||r.b===n0||r.a===n1||r.b===n1)continue;
   const p=segNear(x0,y0,x1,y1,X[r.a],Y[r.a],X[r.b],Y[r.b]);
   if(p[0]<1&&Math.abs(z0+(z1-z0)*p[1]-(Z[r.a]+(Z[r.b]-Z[r.a])*p[2]))<4.5){hit=true;return}}});
  return hit}
 const free=(a,b,skip)=>!blocked(X[a],Y[a],Z[a],X[b],Y[b],Z[b],a,b,skip);

 const interchanges=[],separations=[],restorable=[];
 const cities=CITY.map((c,i)=>({id:i,name:c.name,kind:c.kind,x:(c.x+(R()-.5)*3)*1000*sq,y:(c.y+(R()-.5)*3)*1000*sq,r:Math.round(c.k*Math.sqrt(c.target*scale)),target:Math.round(c.target*scale),gap:c.gap}));

 // choose city rotation so that highway directions line up with the four main axes
 const links=cities.map(()=>[]);
 HIGHWAYS.forEach(([p,q,t],h)=>{for(const[a,b]of[[p,q],[q,p]])links[a].push({h,t,ang:Math.atan2(cities[b].y-cities[a].y,cities[b].x-cities[a].x)})});
 const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
 for(const c of cities){let best=1e9;
  for(let s=0;s<90;s++){const rot=s*Math.PI/180-Math.PI/4;const L=links[c.id];
   (function rec(i,used,cost,pick){if(cost>=best)return;if(i===L.length){best=cost;c.rot=rot;L.forEach((l,j)=>l.axis=pick[j]);return}
    for(let q=0;q<4;q++)if(!(used>>q&1)){const d=wrap(L[i].ang-rot-q*Math.PI/2);rec(i+1,used|1<<q,cost+d*d,[...pick,q])}})(0,0,0,[])}}

 const gate=HIGHWAYS.map(()=>({})); // gate[h][city]={node,dx,dy}

 for(const c of cities){
  const planned=c.kind==='planned',semi=c.kind==='semi',organic=c.kind==='organic',ringed=!organic;
  const s=c.gap,r=c.r,cr=Math.cos(c.rot),sr=Math.sin(c.rot), toW=(u,v)=>[c.x+u*cr-v*sr,c.y+u*sr+v*cr];       // city frame -> world
  const AXIS=[[1,0],[0,1],[-1,0],[0,-1]];
  const gates=links[c.id].map(l=>({h:l.h,t:l.t,q:l.axis,ax:AXIS[l.axis],ix:ringed&&l.t===5}));
  const along=(g,u,v)=>[u*g.ax[0]+v*g.ax[1],-u*g.ax[1]+v*g.ax[0]]; // (outward distance, sideways)
  const inFoot=(u,v,m)=>gates.some(g=>{if(!ringed)return false;const[a,b]=along(g,u,v);return g.ix?a>r-475-m&&Math.abs(b)<138+m:false});
  // smooth warp makes roads wind
  const amp=planned?0:semi?55:85,wl=semi?2100:1500,ph=[R()*7,R()*7,R()*7,R()*7];
  const warp=(u,v)=>{if(!amp)return[u,v];let w=1;
   for(const g of gates){const[a,b]=along(g,u,v);if(a>0)w=Math.min(w,Math.max(0,(Math.abs(b)-200)/600))}
   if(semi)w*=Math.min(1,Math.max(0,(Math.hypot(u,v)/r-.4)/.25));
   return[u+w*amp*(Math.sin(v*6.283/wl+ph[0])+.4*Math.sin((u+v)*6.283/(wl*.8)+ph[1])),v+w*amp*(Math.sin(u*6.283/wl+ph[2])+.4*Math.sin((u-v)*6.283/(wl*.8)+ph[3]))]};
  // ---- street lattice
  const M=Math.ceil(r/s)+1,id=new Map(),key=(i,j)=>(i+500)*2000+(j+500),at=(i,j)=>id.get(key(i,j));
  const lineT=i=>organic?0:((i%8)+8)%8===0?2:i%4===0?1:0;
  const lim=ringed?r-110:r, edgeWob=[R()*7,R()*7];
  for(let i=-M;i<=M;i++)for(let j=-M;j<=M;j++){
   let u=i*s,v=j*s;const d=Math.hypot(u,v),an=Math.atan2(v,u);
   const bound=organic?r*(1+.09*Math.sin(3*an+edgeWob[0])+.06*Math.sin(7*an+edgeWob[1])):lim;
   if(d>bound)continue;
   if(inFoot(u,v,0))continue;
   const rough=planned?.06:semi?(d<.55*r?.07:.22):.21;
   const onI=!organic&&lineT(i)===2,onJ=!organic&&lineT(j)===2;
   u+=(R()-.5)*2*rough*s*(onI?0:1);v+=(R()-.5)*2*rough*s*(onJ?0:1);
   const[wu,wv]=warp(u,v),p=toW(wu,wv);const n=node(p[0],p[1],c.id);id.set(key(i,j),n)}
  // organic arterials and collectors: winding walks outwards from the centre
  const walkT=new Map(),pk=(a,b)=>a<b?a*1e6+b:b*1e6+a;
  if(organic){
   const walk=(i,j,ang,t,nm)=>{for(let k=0;k<400;k++){const di=Math.cos(ang),dj=Math.sin(ang),hor=R()<Math.abs(di)/(Math.abs(di)+Math.abs(dj));
     const ni=i+(hor?Math.sign(di):0),nj=j+(hor?0:Math.sign(dj)),a=at(i,j),b=at(ni,nj);if(a===undefined||b===undefined)break;
     const q=pk(a,b),o=walkT.get(q);if(!o||o[0]<t)walkT.set(q,[t,nm]);i=ni;j=nj;ang+=(R()-.5)*.09}};
   const na=r>2500?5:4,a0=R()*7;
   for(let k=0;k<na;k++)walk(0,0,a0+k*6.283/na,2,name(c.name+' '+['Station Road','Old Fort Road','Bazaar Road','Temple Road','Canal Road'][k]));
   for(let k=0;k<na*3;k++){const a=R()*6.283,d=(.2+.55*R())*r/s;walk(Math.round(Math.cos(a)*d),Math.round(Math.sin(a)*d),a+(R()<.5?1.57:-1.57),1,-1)}}
  // lattice roads
  const ART=['Janpath','Nehru Marg','Gandhi Marg','Sachivalaya Marg','Vivekananda Marg','Tagore Marg','Subhash Marg','Ashoka Marg','Kalinga Marg','Utkal Marg','Sardar Patel Road','Ambedkar Marg'];
  const artName=(i,dir)=>name(c.name+' '+ART[(((i/8)|0)*2+dir+24)%12]);
  for(const[k,n]of id){const i=Math.floor(k/2000)-500,j=k%2000-500;
   for(const[ni,nj,line,dir]of[[i+1,j,j,0],[i,j+1,i,1]]){const m=at(ni,nj);if(m===undefined)continue;
    let t=lineT(line),nm=t===2?artName(line,dir):-1;
    if(organic){const o=walkT.get(pk(n,m));if(o){t=o[0];nm=o[1]}}
    const d=Math.hypot(i*s,j*s)/r;
    let drop=organic?(t===0?.2:0):planned?(t===0?.1:0):d<.55?(t===0?.08:0):[.27,.12,.07][t];
    if(R()<drop){restorable.push([n,m,t,nm]);continue}
    road(n,m,t,nm)}}
  // a few diagonals in irregular areas
  if(!planned)for(const[k,n]of id){const i=Math.floor(k/2000)-500,j=k%2000-500,flip=R()<.5;
   if(R()>(organic?.07:Math.hypot(i*s,j*s)>.6*r?.05:0))continue;
   const a=flip?at(i+1,j):n,b=flip?at(i,j+1):at(i+1,j+1);
   if(a!==undefined&&b!==undefined&&free(a,b))road(a,b,0,-1)}

  // ---- ring road, highway gates
  if(ringed){
   const ringName=name(c.name+' Ring Road'),ring=[];   // {an,node}
   const angOf=(u,v)=>(Math.atan2(v,u)+6.283185307)%6.283185307;
   const ringNode=an=>{const p=toW(Math.cos(an)*r,Math.sin(an)*r),n=node(p[0],p[1],c.id);ring.push({an:(an+6.283185307)%6.283185307,n});return n};
   // semi cities: an arc of the ring was never built, away from national highways
   let gap0=0,gapW=0;
   if(semi){gapW=1.7+R()*.4;let best=-1;for(let k=0;k<72;k++){const mid=k*.0873;let d=9;for(const g of gates){const dd=Math.abs(wrap(mid-g.q*Math.PI/2))-(g.ix?0:.6);d=Math.min(d,dd)}d+=R()*.05;if(d>best){best=d;gap0=mid}}}
   const inGap=an=>semi&&Math.abs(wrap(an-gap0))<gapW/2;
   const clear=165/r;
   const nearGate=an=>gates.some(g=>Math.abs(wrap(an-g.q*Math.PI/2))<(g.ix?clear:100/r));
   // gates
   for(const g of gates){const a0=g.q*Math.PI/2,[au,av]=g.ax;
    // innermost lattice node on the axis
    const lastOnAxis=max=>{for(let k=Math.floor(max/s);k>=0;k--){const n=at(au*k,av*k);if(n!==undefined)return[n,k*s]}return null};
    const P=(u,side,z)=>{ // u: distance inward from ring, side: left of inbound travel
      const idx=-au,idy=-av,lx=idy,ly=-idx; const q=toW(au*(r-u)+lx*side,av*(r-u)+ly*side);return node(q[0],q[1],c.id,z)};
    if(g.ix){
     const hw=name(HIGHWAYS[g.h][3]);
     const I=P(440,0,0),D2=P(360,0,3),U2=P(275,0,6),U1=P(-275,0,6),D1=P(-360,0,3),O=P(-445,0,0);
     for(const[a,b]of[[I,D2],[D2,U2],[U2,U1],[U1,D1],[D1,O]])road(a,b,5,hw);
     const l=lastOnAxis(r-475);road(I,l[0],2,artName(0,g.q&1));
     // left of inbound travel is +side
     const da=Math.asin(135/r),idx=-au,idy=-av,lx=idy,ly=-idx;
     const sideSign=Math.sign(wrap(angOf(au*r+lx*135,av*r+ly*135)-a0));
     const QL=ringNode(a0+sideSign*da),QR=ringNode(a0-sideSign*da),K=ringNode(a0);
     const chainOW=pts=>{for(let i=1;i<pts.length;i++)road(pts[i-1],pts[i],6,-1,true)};
     chainOW([D1,P(-250,48,1.6),P(-110,108,.3),QL]);
     chainOW([QL,P(110,108,.3),P(250,48,1.6),D2]);
     chainOW([D2,P(250,-48,1.6),P(110,-108,.3),QR]);
     chainOW([QR,P(-110,-108,.3),P(-250,-48,1.6),D1]);
     interchanges.push({x:X[K],y:Y[K],city:c.id,node:K});
     gate[g.h][c.id]={node:O,dx:au*cr-av*sr,dy:au*sr+av*cr}
    }else{
     const K=ringNode(a0),l=lastOnAxis(r-130);road(K,l[0],2,artName(0,g.q&1));
     gate[g.h][c.id]={node:K,dx:au*cr-av*sr,dy:au*sr+av*cr}}}
   // main streets reach out to the ring
   const ringPts=[];
   for(const[k,n]of id){const i=Math.floor(k/2000)-500,j=k%2000-500;
    for(const[di,dj,line]of[[1,0,j],[-1,0,j],[0,1,i],[0,-1,i]]){const t=lineT(line);if(!t)continue;
     let beyond=false;for(let q=1;q<=3;q++)if(at(i+di*q,j+dj*q)!==undefined)beyond=true;if(beyond)continue;
     const u=i*s,v=j*s,p=u*di+v*dj,h=p*p-(u*u+v*v)+r*r;if(h<0)continue;const len=-p+Math.sqrt(h),an=angOf(u+di*len,v+dj*len);
     if(len>480||inGap(an)||nearGate(an)||inFoot(u+di*len,v+dj*len,30))continue;
     ringPts.push({an,n,t})}}
   ringPts.sort((a,b)=>b.t-a.t||a.an-b.an);
   for(const p of ringPts){
    let m=ring.find(q=>Math.abs(wrap(q.an-p.an))*r<95),made=false;
    if(!m){const pos=toW(Math.cos(p.an)*r,Math.sin(p.an)*r);const n=node(pos[0],pos[1],c.id);m={an:p.an,n};made=true}
    const len=Math.hypot(X[m.n]-X[p.n],Y[m.n]-Y[p.n]);
    if(len>30&&len<600&&!nearGate(m.an)&&free(p.n,m.n)){road(p.n,m.n,p.t,-1);if(made)ring.push(m)}}
   // fill the ring with intermediate nodes and join it up
   ring.sort((a,b)=>a.an-b.an);
   const full=[];
   for(let k=0;k<ring.length;k++){const a=ring[k],b=ring[(k+1)%ring.length],d=(b.an-a.an+6.283185307)%6.283185307;full.push(a);
    const parts=Math.ceil(d*r/190);
    if(!nearGate(a.an+d/2))for(let q=1;q<parts;q++){const an=(a.an+d*q/parts)%6.283185307,p=toW(Math.cos(an)*r,Math.sin(an)*r);full.push({an,n:node(p[0],p[1],c.id)})}}
   for(let k=0;k<full.length;k++){const a=full[k],b=full[(k+1)%full.length],d=(b.an-a.an+6.283185307)%6.283185307;
    if(inGap(a.an+d/2))continue;
    if(free(a.n,b.n))road(a.n,b.n,3,ringName)}
  }else{
   for(const g of gates){const a=c.rot+g.q*Math.PI/2,dx=Math.cos(a),dy=Math.sin(a);let best=null,bm=-1e18;
    for(const[,n]of id){if(!adj[n].length)continue;const px=X[n]-c.x,py=Y[n]-c.y,m=px*dx+py*dy-.9*Math.abs(px*dy-py*dx);if(m>bm){bm=m;best=n}}
    gate[g.h][c.id]={node:best,dx,dy,org:true}}
  }

  // ---- grade separations where arterials cross
  if(!organic){
   const want=planned?[.42,.22]:[.2,.14];
   const cand=[];for(let i=-M;i<=M;i+=1)for(let j=-M;j<=M;j+=1)if(lineT(i)===2&&lineT(j)===2&&Math.hypot(i*s,j*s)<r-420&&at(i,j)!==undefined)cand.push([i,j,R()]);
   cand.sort((a,b)=>a[2]-b[2]);
   let nf=Math.max(1,Math.round(cand.length*want[0])),nu=Math.max(1,Math.round(cand.length*want[1]));
   for(const[i,j]of cand){if(nf+nu<=0)break;
    const z=nf>0&&(nu<=0||separations.length%3!==2)?6:-5;
    if(separate(c,id,at,i,j,z,R()<.5)||separate(c,id,at,i,j,z,false)||separate(c,id,at,i,j,z,true)){z>0?nf--:nu--}}
  }
 }

 // Flyover (+6) or underpass (-5): road A through junction (i,j) leaves the ground; one-way slip roads on the left serve the junction.
 function separate(c,id,at,i,j,z,vert){
  const J=at(i,j),di=vert?0:1,dj=vert?1:0;
  if(Z[J]!==0||adj[J].some(e=>roads[e].t===6))return false;
  const sides=[];
  for(const sg of[1,-1]){const m=at(i+sg*di,j+sg*dj),p=at(i+sg*di*2,j+sg*dj*2);if(m===undefined||p===undefined)return false;
   if(adj[m].some(e=>roads[e].t===6||roads[e].t===3||roads[e].t===5)||adj[p].some(e=>Z[other(e,p)]!==0))return false;
   const L=Math.hypot(X[J]-X[p],Y[J]-Y[p]);if(L<225||L>360)return false;
   sides.push({m,p,L})}
  if(adj[J].filter(e=>{const o=other(e,J);return o!==sides[0].m&&o!==sides[1].m}).length<1)return false;
  // remove the old road pieces (kept so we can roll back)
  const removed=[],added=[],firstNode=X.length;
  const rm=e=>{const r=roads[e];removed.push(r);kill(e)};
  const add=(a,b,t,nm,ow)=>{const e=road(a,b,t,nm,ow);added.push(e);return e};
  let aName=-1;
  for(const sd of sides){for(const[a,b]of[[J,sd.m],[sd.m,sd.p]]){const e=roadBetween(a,b);if(e!==undefined){aName=roads[e].nm;rm(e)}}}
  const cross=sides.map(sd=>adj[sd.m].slice().map(e=>({o:other(e,sd.m),r:roads[e],e})));
  for(const l of cross)for(const q of l)rm(q.e);
  let ok=true;
  const link=(a,b,t,nm,ow)=>{if(!ok)return;if(Math.hypot(X[a]-X[b],Y[a]-Y[b])<28||!free(a,b)){ok=false;return}add(a,b,t,nm,ow)};
  const deck=[];
  sides.forEach((sd,k)=>{
   const{m,p,L}=sd,dx=(X[J]-X[p])/L,dy=(Y[J]-Y[p])/L,lx=dy,ly=-dx; // heading to J, l = left of travel
   const flat=Math.max(45,L-180);
   const U=node(X[J]-dx*flat,Y[J]-dy*flat,c.id,z);deck.push(U);
   const md=(X[J]-X[m])*dx+(Y[J]-Y[m])*dy;
   const sm=[1,-1].map(sg=>node(X[J]-dx*md+lx*19*sg,Y[J]-dy*md+ly*19*sg,c.id));
   const sj=[1,-1].map(sg=>node(X[J]-dx*38+lx*19*sg,Y[J]-dy*38+ly*19*sg,c.id));
   link(p,U,2,aName);
   link(p,sm[0],6,-1,true);link(sm[0],sj[0],6,-1,true);link(sj[0],J,6,-1,true);
   link(J,sj[1],6,-1,true);link(sj[1],sm[1],6,-1,true);link(sm[1],p,6,-1,true);
   for(const q of cross[k]){const side=(X[q.o]-X[m])*lx+(Y[q.o]-Y[m])*ly;link(sm[side>0?0:1],q.o,q.r.t,q.r.nm)}});
  link(deck[0],deck[1],2,aName);
  if(!ok){added.forEach(kill);for(let n=firstNode;n<X.length;n++)C[n]=-2;
   for(const r of removed)road(r.a,r.b,r.t,r.nm,r.ow);return false}
  separations.push({x:X[J],y:Y[J],city:c.id,node:J,z});return true}

 // ---- highways across the countryside
 const hwTowers=[];
 HIGHWAYS.forEach(([p,q,t,nm],h)=>{
  const A=gate[h][p],B=gate[h][q],ax=X[A.node],ay=Y[A.node],bx=X[B.node],by=Y[B.node],D=Math.hypot(bx-ax,by-ay);
  const k=D*.3,c1x=ax+A.dx*k,c1y=ay+A.dy*k,c2x=bx+B.dx*k,c2y=by+B.dy*k,n=Math.max(4,Math.round(D/(380*Math.max(.5,sq))));
  const wob=(R()<.5?-1:1)*(300+R()*500)*sq,nn=name(nm);
  let prev=A.node,dist=0;
  for(let i=1;i<=n;i++){const u=i/n,v=1-u;let m=B.node;
   if(i<n){const w=Math.sin(Math.PI*u)**2*Math.sin(u*9.4)*wob;
    m=node(v*v*v*ax+3*v*v*u*c1x+3*v*u*u*c2x+u*u*u*bx-(by-ay)/D*w,v*v*v*ay+3*v*v*u*c1y+3*v*u*u*c2y+u*u*u*by+(bx-ax)/D*w,-1)}
   road(prev,m,t,nn);
   if(t===5){dist+=Math.hypot(X[m]-X[prev],Y[m]-Y[prev]);if(dist>2400*Math.max(.5,sq)&&i<n){hwTowers.push({x:X[m]+40,y:Y[m]-60,r:1500,name:nm+' tower '+(hwTowers.length+1)});dist=0}}
   prev=m}
  // organic entrances: carry an arterial from the gate to the centre
  for(const[ci,g]of[[p,A],[q,B]])if(g.org){const c=cities[ci];let cur=g.node;const seen=new Set();
   for(let s=0;s<300;s++){seen.add(cur);let best,bd=1e18,be;for(const e of adj[cur]){const o=other(e,cur);if(C[o]!==ci||seen.has(o))continue;const d=Math.hypot(X[o]-c.x,Y[o]-c.y);if(d<bd){bd=d;best=o;be=e}}
    if(best===undefined||Math.hypot(X[cur]-c.x,Y[cur]-c.y)<200)break;if(roads[be].t<2){roads[be].t=2;roads[be].nm=nn}cur=best}}});

 // organic main roads wind rather than zigzag: relax their bends where nothing gets in the way
 for(let it=0;it<5;it++)for(let n=0;n<X.length;n++){const c=C[n];if(c<0||cities[c].kind!=='organic')continue;
  const main=adj[n].filter(e=>roads[e].t>0);if(main.length!==2||main.some(e=>roads[e].t>2))continue;
  const a=other(main[0],n),b=other(main[1],n),ox=X[n],oy=Y[n];
  X[n]=Math.fround(ox+((X[a]+X[b])/2-ox)*.6);Y[n]=Math.fround(oy+((Y[a]+Y[b])/2-oy)*.6);
  if(adj[n].every(e=>{const o=other(e,n);return Math.hypot(X[n]-X[o],Y[n]-Y[o])>34&&free(n,o,new Set([e]))}))
   for(const e of adj[n]){const o=other(e,n);cells(X[n],Y[n],X[o],Y[o],k=>{let l=hash.get(k);if(!l)hash.set(k,l=[]);l.push(e)})}
  else{X[n]=ox;Y[n]=oy}}

 // ---- safety net: any remaining conflicting pair loses its smaller road
 let fixes=0;
 for(let e=0;e<roads.length;e++){const r=roads[e];if(r.dead||r.t>=2)continue;
  if(!r.ow&&Math.hypot(X[r.a]-X[r.b],Y[r.a]-Y[r.b])<26){kill(e);continue}
  if(!free(r.a,r.b,new Set([e]))){kill(e);fixes++}}
 // tidy: drop most dead-end local stubs, restore dropped streets that join separate pieces
 const par=new Int32Array(X.length).map((_,i)=>i),find=i=>{while(par[i]!==i)i=par[i]=par[par[i]];return i};
 for(const r of roads)if(!r.dead)par[find(r.a)]=find(r.b);
 for(const[a,b,t,nm]of restorable)if(C[a]>=0&&C[b]>=0&&adj[a].length&&adj[b].length&&find(a)!==find(b)&&Z[a]===0&&Z[b]===0&&free(a,b)){road(a,b,t,nm);par[find(a)]=find(b)}
 for(let pass=0;pass<4;pass++)for(let n=0;n<X.length;n++)if(adj[n].length===1){const e=adj[n][0];if(roads[e].t<=1&&!roads[e].ow&&(pass<1?R()<.7:R()<.35))kill(e)}

 // main streets that end nowhere are trimmed back to the last junction
 for(let pass=0;pass<5;pass++)for(let n=0;n<X.length;n++)if(adj[n].length===1){const e=adj[n][0];if(roads[e].t<=2&&!roads[e].ow&&roads[e].t>0)kill(e)}

 // ---- keep the largest strongly connected component
 const keep=largestSCC(X.length,roads,adj);
 const newId=new Int32Array(X.length).fill(-1);
 // order nodes by city for memory locality
 const order=[];for(let n=0;n<X.length;n++)if(keep[n])order.push(n);
 const N=order.length;order.forEach((o,i)=>newId[o]=i);
 const nx=new Float32Array(N),ny=new Float32Array(N),nz=new Float32Array(N),ncity=new Int8Array(N);
 order.forEach((o,i)=>{nx[i]=X[o];ny[i]=Y[o];nz[i]=Z[o];ncity[i]=C[o]});
 const live=roads.filter(r=>!r.dead&&newId[r.a]>=0&&newId[r.b]>=0);
 let E=0;for(const r of live)E+=r.ow?1:2;
 const ea=new Int32Array(E),eb=new Int32Array(E),eL=new Float32Array(E),ev=new Float32Array(E),elanes=new Uint8Array(E),etier=new Uint8Array(E),erev=new Int32Array(E),
  ename=new Int16Array(E),ecity=new Int8Array(E),ez0=new Float32Array(E),ez1=new Float32Array(E);
 let k=0;
 const emit=(a,b,r,rev)=>{ea[k]=a;eb[k]=b;eL[k]=Math.hypot(nx[b]-nx[a],ny[b]-ny[a]);ev[k]=SPEED[r.t]*KMH;elanes[k]=LANES[r.t];etier[k]=r.t;erev[k]=rev;ename[k]=r.nm;
  ecity[k]=ncity[a]===ncity[b]?ncity[a]:-1;ez0[k]=nz[a];ez1[k]=nz[b];k++};
 for(const r of live){const a=newId[r.a],b=newId[r.b];if(r.ow)emit(a,b,r,-1);else{const f=k;emit(a,b,r,f+1);emit(b,a,r,f)}}
 const csr=key=>{const start=new Int32Array(N+1),list=new Int32Array(E);for(let e=0;e<E;e++)start[key[e]+1]++;for(let i=0;i<N;i++)start[i+1]+=start[i];const pos=start.slice(0,N);for(let e=0;e<E;e++)list[pos[key[e]]++]=e;return[start,list]};
 const[outStart,outList]=csr(ea),[inStart,inList]=csr(eb);
 const W={seed,scale,N,E,nx,ny,nz,ncity,ea,eb,eL,ev,elanes,etier,erev,ename,ecity,ez0,ez1,outStart,outList,inStart,inList,names,
  cities:cities.map(({id,name,kind,x,y,r,target})=>({id,name,kind,x,y,r,target}))};
 W.interchanges=interchanges.filter(q=>newId[q.node]>=0).map(q=>({...q,node:newId[q.node]}));
 W.separations=separations.filter(q=>newId[q.node]>=0).map(q=>({...q,node:newId[q.node]}));
 let x0=1e18,y0=1e18,x1=-1e18,y1=-1e18;for(let i=0;i<N;i++){x0=Math.min(x0,nx[i]);y0=Math.min(y0,ny[i]);x1=Math.max(x1,nx[i]);y1=Math.max(y1,ny[i])}
 W.bounds={x0,y0,x1,y1};
 zones(W,scale);
 amenities(W,rng(seed*104729+5));
 W.towers=[];
 for(const c of W.cities){const tr=1100,step=tr*1.55;let n=0;
  for(let row=-8;row<=8;row++)for(let col=-8;col<=8;col++){const x=(col+(row&1)*.5)*step,y=row*step*.866;if(Math.hypot(x,y)>Math.max(0,c.r-tr*.35))continue;
   W.towers.push({x:c.x+x,y:c.y+y,r:tr,name:c.name+' tower '+(++n)})}}
 W.towers.push(...hwTowers);
 W.fixes=fixes;
 return W}

// iterative Kosaraju over the live roads
function largestSCC(n,roads,adj){
 const out=i=>adj[i].map(e=>{const r=roads[e];return r.a===i?r.b:r.ow?-1:r.a}).filter(v=>v>=0);
 const inn=i=>adj[i].map(e=>{const r=roads[e];return r.b===i?r.a:r.ow?-1:r.b}).filter(v=>v>=0);
 const seen=new Uint8Array(n),order=[];
 for(let s=0;s<n;s++){if(seen[s])continue;seen[s]=1;const st=[[s,out(s),0]];
  while(st.length){const f=st[st.length-1];if(f[2]<f[1].length){const v=f[1][f[2]++];if(!seen[v]){seen[v]=1;st.push([v,out(v),0])}}else{order.push(f[0]);st.pop()}}}
 const comp=new Int32Array(n).fill(-1),size=[];
 for(let i=n-1;i>=0;i--){const s=order[i];if(comp[s]>=0)continue;const id=size.length;size.push(0);const st=[s];comp[s]=id;
  while(st.length){const u=st.pop();size[id]++;for(const v of inn(u))if(comp[v]<0){comp[v]=id;st.push(v)}}}
 let best=0;for(let i=1;i<size.length;i++)if(size[i]>size[best])best=i;
 const keep=new Uint8Array(n);for(let i=0;i<n;i++)keep[i]=comp[i]===best?1:0;return keep}

function zones(W,scale){
 const zoneOf=new Int16Array(W.N).fill(-1),zoneNode=[],zoneCity=[],base=[90,75,85,65,60,40];
 const per=W.cities.map(()=>[]);for(let i=0;i<W.N;i++)if(W.ncity[i]>=0)per[W.ncity[i]].push(i);
 for(const c of W.cities){const ids=per[c.id],K=Math.min(ids.length,c.zones||Math.max(8,Math.round(base[c.id]*Math.min(1,scale))));
  const d=new Float64Array(ids.length).fill(1e18),cx=[],cy=[];let far=0;
  for(let k=0;k<K;k++){const x=W.nx[ids[far]],y=W.ny[ids[far]];cx.push(x);cy.push(y);let m=-1;
   for(let i=0;i<ids.length;i++){const dx=W.nx[ids[i]]-x,dy=W.ny[ids[i]]-y,q=dx*dx+dy*dy;if(q<d[i])d[i]=q;if(d[i]>m){m=d[i];far=i}}}
  const asg=new Int32Array(ids.length);
  for(let it=0;it<7;it++){
   for(let i=0;i<ids.length;i++){const x=W.nx[ids[i]],y=W.ny[ids[i]];let b=0,m=1e18;for(let k=0;k<K;k++){const dx=x-cx[k],dy=y-cy[k],q=dx*dx+dy*dy;if(q<m){m=q;b=k}}asg[i]=b}
   if(it===6)break;
   const sx=new Float64Array(K),sy=new Float64Array(K),n=new Int32Array(K);
   for(let i=0;i<ids.length;i++){sx[asg[i]]+=W.nx[ids[i]];sy[asg[i]]+=W.ny[ids[i]];n[asg[i]]++}
   for(let k=0;k<K;k++)if(n[k]){cx[k]=sx[k]/n[k];cy[k]=sy[k]/n[k]}}
  const best=new Array(K).fill(-1),bd=new Array(K).fill(1e18);
  for(let i=0;i<ids.length;i++){const k=asg[i],n=ids[i];if(W.nz[n]!==0)continue;const q=Math.hypot(W.nx[n]-cx[k],W.ny[n]-cy[k]);if(q<bd[k]){bd[k]=q;best[k]=n}}
  const map=new Array(K).fill(-1);
  for(let k=0;k<K;k++)if(best[k]>=0){map[k]=zoneNode.length;zoneNode.push(best[k]);zoneCity.push(c.id)}
  for(let i=0;i<ids.length;i++){let z=map[asg[i]];if(z<0){let m=1e18;for(let k=0;k<K;k++)if(map[k]>=0){const q=Math.hypot(W.nx[ids[i]]-cx[k],W.ny[ids[i]]-cy[k]);if(q<m){m=q;z=map[k]}}}zoneOf[ids[i]]=z}}
 W.zoneOf=zoneOf;W.zoneNode=Int32Array.from(zoneNode);W.zoneCity=Int8Array.from(zoneCity);W.Z=zoneNode.length}

// places, car parks, driveways
function amenities(W,R){
 const{nx,ny,nz,ea,eb,eL,etier,elanes}=W,pick=a=>a[Math.floor(R()*a.length)];
 const CELL=120,grid=new Map(),ck=(i,j)=>(i+9000)*40000+(j+9000);
 for(let e=0;e<W.E;e++){if(W.erev[e]>=0&&W.erev[e]<e)continue;const a=ea[e],b=eb[e];
  for(let i=Math.floor((Math.min(nx[a],nx[b])-20)/CELL);i<=Math.floor((Math.max(nx[a],nx[b])+20)/CELL);i++)
   for(let j=Math.floor((Math.min(ny[a],ny[b])-20)/CELL);j<=Math.floor((Math.max(ny[a],ny[b])+20)/CELL);j++){const k=ck(i,j);let l=grid.get(k);if(!l)grid.set(k,l=[]);l.push(e)}}
 const lots=[];
 function lotFits(x,y,w,h,rot){
  const c=Math.cos(rot),s=Math.sin(rot),rad=Math.hypot(w,h)/2;
  for(const l of lots)if(Math.hypot(l.x-x,l.y-y)<rad+Math.hypot(l.w,l.h)/2)return false;
  for(let i=Math.floor((x-rad-20)/CELL);i<=Math.floor((x+rad+20)/CELL);i++)for(let j=Math.floor((y-rad-20)/CELL);j<=Math.floor((y+rad+20)/CELL);j++)
   for(const e of grid.get(ck(i,j))||[]){const a=ea[e],b=eb[e],half=(etier[e]===6?3:elanes[e]*(W.erev[e]<0?1.75:3.5)+1)+(W.eoff0?Math.max(Math.abs(W.eoff0[e]),Math.abs(W.eoff1[e])):0);
    // segment in the lot's frame against the lot grown by half the road width
    const ax=(nx[a]-x)*c+(ny[a]-y)*s,ay=-(nx[a]-x)*s+(ny[a]-y)*c,bx=(nx[b]-x)*c+(ny[b]-y)*s,by=-(nx[b]-x)*s+(ny[b]-y)*c;
    let t0=0,t1=1,hit=true;
    for(const[p,d,m]of[[ax,bx-ax,w/2+half],[ay,by-ay,h/2+half]]){
     if(Math.abs(d)<1e-9){if(Math.abs(p)>m)hit=false}else{let u=(-m-p)/d,v=(m-p)/d;if(u>v){const q=u;u=v;v=q}t0=Math.max(t0,u);t1=Math.min(t1,v)}}
    if(hit&&t0<=t1)return false}
  return true}
 const PLACES={market:['market','Bazaar','Haat','Mandi'],hospital:['hospital','Nursing Home','clinic'],college:['college','Institute','Polytechnic'],
  mall:['mall','City Centre','Plaza'],office:['tech park','Collectorate office','business centre','post office'],food:['dhaba','sweets','tiffin house','cafe','biryani house'],
  charge:['charging station','EV point'],parking:['parking'],home:['apartments','enclave','residency','quarters'],station:['station','bus stand']};
 const COUNT={market:6,station:3,hospital:5,college:4,mall:4,office:8,food:10,charge:6,parking:10,home:14};
 const A=['Shanti','Ganga','Laxmi','Gandhi','Nehru','Saraswati','Ashok','Kamal','Chandan','Surya','Durga','Vijay','Tulsi','Amrit','Janaki','Raghunath','Malati','Kesari','Neelam','Indira','Basanti','Mahavir'];
 const B={semi:['Nagar','Vihar','Colony','Enclave','Puram','Bagh'],organic:['Ganj','Mohalla','Tola','Chowk','Galli','Sahi','Pura']};
 const places=[];
 for(const c of W.cities){
  if(c.outside)continue;
  const nodes=[],edges=[];
  for(let n=0;n<W.N;n++)if(W.ncity[n]===c.id&&nz[n]===0){let ok=true;for(let q=W.outStart[n];q<W.outStart[n+1];q++)if(etier[W.outList[q]]>2)ok=false;
   for(let q=W.inStart[n];q<W.inStart[n+1];q++)if(etier[W.inList[q]]>2)ok=false;if(ok)nodes.push(n)}
  for(let e=0;e<W.E;e++)if(W.ecity[e]===c.id&&etier[e]<=1&&e<W.erev[e]&&eL[e]>70&&W.ez0[e]===0&&W.ez1[e]===0)edges.push(e);
  // named areas
  const areas=[];
  if(c.areas)for(const a of c.areas)areas.push(a);
  const na=c.areas?0:Math.max(5,Math.min(30,Math.round(c.r*c.r/1.1e6)));
  const used=new Set();
  for(let tries=0;areas.length<na&&tries<4000;tries++){const n=pick(nodes);if(areas.every(a=>Math.hypot(a.x-nx[n],a.y-ny[n])>c.r*1.2/Math.sqrt(na))||tries>2500){
    let nm;if(c.kind==='planned')nm='Sector '+(areas.length+1);else{do nm=pick(A)+' '+pick(B[c.kind]);while(used.has(nm));used.add(nm)}areas.push({x:nx[n],y:ny[n],name:nm})}}
  const areaOf=(x,y)=>{let b=areas[0],m=1e18;for(const a of areas){const d=Math.hypot(a.x-x,a.y-y);if(d<m){m=d;b=a}}return b.name};
  const names=new Set();
  const big=[80000,60000,70000,50000,40000].includes(Math.round(c.target/W.scale));
  const total=Object.values(COUNT).reduce((a,b)=>a+b),mult=big?1:.45;
  const add=(kind,node,x,y)=>{let short,full,k=0;const area=areaOf(x,y);
   do{const w=pick(PLACES[kind]);short=area+' '+w+(k>6?' '+(k-5):'');full=c.name+' '+short;k++}while(names.has(full));
   if(kind==='station'&&!names.has(c.name+' Junction station')){short='Junction station';full=c.name+' '+short}
   names.add(full);places.push({node,name:full,short,city:c.id,kind})};
  for(const kind in COUNT){if(c.only&&!c.only[kind])continue;const want=c.only?c.only[kind]:Math.max(1,Math.round(COUNT[kind]*mult));let got=0;
   const needLot=kind==='parking'||kind==='mall'||(kind==='charge');
   for(let tries=0;got<want&&tries<800;tries++){
    if(needLot){const e=pick(edges);if(e===undefined)break;const a=ea[e],b=eb[e],dx=(nx[b]-nx[a])/eL[e],dy=(ny[b]-ny[a])/eL[e];
     const w=Math.min(eL[e]*.55,36+R()*30),h=22+R()*14,off=elanes[e]*3.5+4+h/2,side=R()<.5?1:-1;
     const x=(nx[a]+nx[b])/2+dy*off*side,y=(ny[a]+ny[b])/2-dx*off*side,rot=Math.atan2(dy,dx);
     if(!lotFits(x,y,w,h,rot))continue;
     const node=R()<.5?a:b;lots.push({x,y,w,h,rot,node,cap:Math.floor(w*h/22),city:c.id});add(kind,node,x,y);got++}
    else{const n=pick(nodes);add(kind,n,nx[n],ny[n]);got++}}}
  // extra car parks beside streets
  for(let q=0,got=0;q<1500&&got<Math.round(c.r/90);q++){const e=pick(edges);if(e===undefined)break;const a=ea[e],b=eb[e],dx=(nx[b]-nx[a])/eL[e],dy=(ny[b]-ny[a])/eL[e];
   const w=Math.min(eL[e]*.5,30+R()*20),h=18+R()*10,off=elanes[e]*3.5+4+h/2,side=R()<.5?1:-1,x=(nx[a]+nx[b])/2+dy*off*side,y=(ny[a]+ny[b])/2-dx*off*side,rot=Math.atan2(dy,dx);
   if(lotFits(x,y,w,h,rot)){lots.push({x,y,w,h,rot,node:a,cap:Math.floor(w*h/22),city:c.id});got++}}}
 W.places=places;W.lots=lots;
 // driveways on local streets
 const de=[],ds=[],dd=[],dl=[];
 for(let e=0;e<W.E;e++)if(etier[e]===0&&e<W.erev[e]&&W.ez0[e]===0&&W.ez1[e]===0)
  for(let s=14+R()*20;s<eL[e]-14;s+=28+R()*36){de.push(e);ds.push(s);dd.push(R()<.5?1:-1);dl.push(4+R()*7)}
 W.drives={n:de.length,edge:Int32Array.from(de),s:Float32Array.from(ds),side:Int8Array.from(dd),len:Float32Array.from(dl)}}

const World2={build,zones,amenities,rng};
if(typeof module!=='undefined')module.exports=World2;
if(typeof window!=='undefined')window.World2=World2;else if(typeof self!=='undefined')self.World2=World2;
})();
