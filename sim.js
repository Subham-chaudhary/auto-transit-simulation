// Core simulation: map, routing, cars. No drawing in here, so it also runs in Node.
const KMH=1/3.6, HEAR=300;
const TIER={
 national:{v:100,lanes:3,label:'National highway'}, state:{v:80,lanes:2,label:'State highway'},
 bypass:{v:70,lanes:2,label:'Bypass'}, city:{v:50,lanes:2,label:'City road'},
 urban:{v:40,lanes:1,label:'Urban road'}, local:{v:25,lanes:1,label:'Local road'}};
const VEH={
 car:{name:'Car',vmax:120,a:2.2,len:4.4,w:1.9}, auto:{name:'Auto-rickshaw',vmax:50,a:1.3,len:2.8,w:1.4},
 bus:{name:'Bus',vmax:80,a:1.1,len:11,w:2.5}, truck:{name:'Truck',vmax:70,a:.9,len:9,w:2.5}};
function rng(s){return()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const hash=(a,b)=>{let h=Math.imul(a+1,73856093)^Math.imul(b+1,19349663);h=Math.imul(h^h>>>13,1274126177);return((h^h>>>16)>>>0)/4294967296};

function buildWorld(){
 const R=rng(11),nodes=[],edges=[],cities=[],towers=[];
 const N=(x,y,c)=>{nodes.push({id:nodes.length,x,y,c,out:[],inn:[],claims:new Map()});return nodes.length-1};
 const has=(a,b)=>nodes[a].out.find(e=>edges[e].b===b);
 const link=(a,b,t,name,lanes)=>{const A=nodes[a],B=nodes[b],L=Math.hypot(B.x-A.x,B.y-A.y);
  for(const[p,q]of[[a,b],[b,a]]){const P=nodes[p],Q=nodes[q],e={id:edges.length,a:p,b:q,t,name,L,lanes:lanes||TIER[t].lanes,v:TIER[t].v*KMH,dx:(Q.x-P.x)/L,dy:(Q.y-P.y)/L,q:[],n:0};
   edges.push(e);nodes[p].out.push(e.id);nodes[q].inn.push(e.id)}
  edges[edges.length-1].rev=edges.length-2;edges[edges.length-2].rev=edges.length-1};
 const near=(c,x,y,f)=>{let b=-1,d=1e9;for(const n of nodes)if(n.c===c.id&&(!f||f(n))){const k=Math.hypot(n.x-x,n.y-y);if(k<d)d=k,b=n.id}return b};
 const spec=[['Rekhapur','planned',2000,2200],['Adhgarh','semi',5900,1500],['Chaukhat','planned',9800,2100],['Modpur','semi',3000,6300],
  ['Uljhan','organic',7000,5100],['Galiyana','organic',10700,6000],['Bhulpur','organic',6700,8500]];
 for(const[name,kind,x,y]of spec){
  const c={id:cities.length,name,kind,x,y,ring:[]};cities.push(c);
  if(kind!=='organic'){
   const g=[],S=160,tier=i=>i===3?'city':i===1||i===5?'urban':'local',semi=kind==='semi';
   for(let i=0;i<7;i++)for(let j=0;j<7;j++){const k=semi&&i!==3&&j!==3?55:semi?16:0;g.push(N(x+(i-3)*S+(R()-.5)*2*k,y+(j-3)*S+(R()-.5)*2*k,c.id))}
   const rank={local:0,urban:1,city:2};
   for(let i=0;i<7;i++)for(let j=0;j<7;j++){
    // semi-planned: some local streets were never built, and the outer urban road is missing
    const drop=t=>semi&&t==='local'&&R()<.3; const T=k=>semi&&k===5?'local':tier(k);
    if(i<6&&!drop(T(j)))link(g[i*7+j],g[(i+1)*7+j],T(j));
    if(j<6&&!drop(T(i)))link(g[i*7+j],g[i*7+j+1],T(i))}
   for(const id of g)if(!nodes[id].out.length){const o=near(c,nodes[id].x,nodes[id].y,n=>n.out.length);link(id,o,'local')}
   const from=semi?(name==='Adhgarh'?0:4):0,cnt=semi?5:8,r=850;
   for(let k=0;k<cnt;k++){const a=(from+k)*Math.PI/4;c.ring.push(N(x+Math.cos(a)*r,y+Math.sin(a)*r,c.id))}
   for(let k=0;k<cnt-1+(semi?0:1);k++){ // two short sections per arc keep the ring round
    const p=c.ring[k],q=c.ring[(k+1)%cnt],a=(from+k+.5)*Math.PI/4,m=N(x+Math.cos(a)*r,y+Math.sin(a)*r,c.id);link(p,m,'bypass',name+' bypass');link(m,q,'bypass',name+' bypass')}
   const gate=[g[6*7+3],g[3*7+6],g[3],g[3*7]];c.gates=gate;
   for(let k=0;k<cnt;k++){const w=(from+k)%8;if(w%2===0)link(c.ring[k],gate[w/2],'city')}
  }else{
   const pts=[];let guard=0;while(pts.length<46&&guard++<6000){const a=R()*6.283,r=620*Math.sqrt(R()),p=[x+Math.cos(a)*r*1.1,y+Math.sin(a)*r*.9];if(pts.every(q=>Math.hypot(p[0]-q[0],p[1]-q[1])>105))pts.push(p)}
   const id=pts.map(p=>N(p[0],p[1],c.id));
   for(let i=0;i<pts.length;i++)for(let j=0;j<i;j++){const mx=(pts[i][0]+pts[j][0])/2,my=(pts[i][1]+pts[j][1])/2,r=Math.hypot(pts[i][0]-mx,pts[i][1]-my);
    if(pts.every((p,k)=>k===i||k===j||Math.hypot(p[0]-mx,p[1]-my)>=r)&&(r<95||R()<.75))link(id[i],id[j],'local')}
  }
  // join any stray pieces
   {const id=nodes.filter(n=>n.c===c.id).map(n=>n.id);for(;;){const seen=new Set([id[0]]),st=[id[0]];while(st.length)for(const e of nodes[st.pop()].out)if(!seen.has(edges[e].b)){seen.add(edges[e].b);st.push(edges[e].b)}
    const o=id.filter(i=>!seen.has(i));if(!o.length)break;let best=[1e9];for(const i of o)for(const j of seen){const d=Math.hypot(nodes[i].x-nodes[j].x,nodes[i].y-nodes[j].y);if(d<best[0])best=[d,i,j]}link(best[1],best[2],'local')}}
  c.mid=near(c,x,y);towers.push({x:x+40,y:y-60,r:1150,name});
 }
 const W={nodes,edges,cities,towers};
 const up=(a,b,t)=>{const p=path(W,a,b,{});if(p)for(const e of p)for(const k of[e,edges[e].rev]){const E=edges[k];if(E.t==='local'||(E.t==='urban'&&t==='city')){E.t=t;E.v=TIER[t].v*KMH;E.lanes=1}}};
 const hw=[[0,1,'national','NH 1',-.12],[1,2,'national','NH 1',-.1],[0,3,'national','NH 2',.12],[3,4,'national','NH 3',.1],[4,5,'national','NH 3',-.1],[2,5,'national','NH 4',-.12],
  [0,4,'state','SH 7',-.08],[1,4,'state','SH 9',.1],[3,6,'state','SH 12',.12],[6,5,'state','SH 15',.12],[4,6,'state','SH 9',.1]];
 for(const[p,q,t,name,bend]of hw){const A=cities[p],B=cities[q];
  const att=(C,D)=>{const d=Math.hypot(D.x-C.x,D.y-C.y),ux=(D.x-C.x)/d,uy=(D.y-C.y)/d;const cand=C.kind==='organic'?nodes.filter(n=>n.c===C.id).map(n=>n.id):[...C.ring,...C.gates];
   let b=-1,m=-1e9;for(const i of cand){const n=nodes[i],s=(n.x-C.x)*ux+(n.y-C.y)*uy-Math.abs((n.x-C.x)*uy-(n.y-C.y)*ux)*.8;if(s>m)m=s,b=i}return b};
  const a=att(A,B),b=att(B,A),P=nodes[a],Q=nodes[b],dx=Q.x-P.x,dy=Q.y-P.y,cx=(P.x+Q.x)/2-dy*bend*2,cy=(P.y+Q.y)/2+dx*bend*2,k=Math.max(3,Math.round(Math.hypot(dx,dy)/450));
  let prev=a;for(let i=1;i<=k;i++){const u=i/k,v=1-u;const n=i===k?b:N(v*v*P.x+2*u*v*cx+u*u*Q.x,v*v*P.y+2*u*v*cy+u*u*Q.y,-1);link(prev,n,t,name);
   if(t==='national'&&i===Math.floor(k/2))towers.push({x:nodes[n].x+30,y:nodes[n].y-50,r:900,name});prev=n}
  for(const[C,g]of[[A,a],[B,b]])if(C.kind==='organic')up(g,C.mid,'city')}
 for(const c of cities)if(c.kind==='organic')for(const k of[0,2.1,4.2])up(near(c,c.x+Math.cos(k)*500,c.y+Math.sin(k)*500),c.mid,'urban');
 W.places=[];for(const c of cities)for(const[nm,dx,dy]of[['Market',0,0],['Railway station',-430,170],['Hospital',330,-330],['College',330,330]])
  W.places.push({node:near(c,c.x+dx,c.y+dy,n=>Math.hypot(n.x-c.x,n.y-c.y)<760),name:c.name+' '+nm,short:nm,c:c.id});
 // chargers and restaurants
 W.stations=[];W.food=[];for(const c of cities){const f=n=>Math.hypot(n.x-c.x,n.y-c.y)<760;
  for(const[nm,dx,dy]of[['Charging station',-300,-300],['Highway charger',480,60]].slice(0,c.kind==='organic'?1:2)){const s={node:near(c,c.x+dx,c.y+dy,f),name:c.name+' '+nm.toLowerCase(),short:nm,c:c.id,bays:3};W.stations.push(s);W.places.push({...s,kind:'charge'})}
  for(const[nm,dx,dy]of[['Dhaba',-160,330],['Cafe',170,-170]]){const s={node:near(c,c.x+dx,c.y+dy,f),name:c.name+' '+nm.toLowerCase(),short:nm,c:c.id};W.food.push(s);W.places.push({...s,kind:'food'})}}
 for(const n of nodes){n.deg=n.out.length;n.sig=n.deg>2&&n.out.filter(k=>edges[k].t!=='local').length>1}
 return W}

// Shortest path by time. o: vmax, pen(edge)->multiplier, bad(edge)->true if shut
function path(W,a,b,o){const{nodes,edges}=W,n=nodes.length,D=new Float64Array(n).fill(1e18),F=new Int32Array(n).fill(-1),H=[[0,a]];D[a]=0;
 while(H.length){const top=H[0],l=H.pop();if(H.length){let i=0;for(;;){let c=2*i+1;if(c>=H.length)break;if(c+1<H.length&&H[c+1][0]<H[c][0])c++;if(H[c][0]>=l[0])break;H[i]=H[c];i=c}H[i]=l}
  const[d,u]=top;if(d>D[u])continue;if(u===b)break;
  for(const k of nodes[u].out){const e=edges[k];if(o.bad&&o.bad(e))continue;if(o.ban===k)continue;const c=d+(e.L/Math.min(e.v,o.vmax||99)+(nodes[e.b].deg>2?2.5:0))*(o.pen?o.pen(e):1);
   if(c<D[e.b]){D[e.b]=c;F[e.b]=k;let i=H.length;H.push(0);while(i){const p=i-1>>1;if(H[p][0]<=c)break;H[i]=H[p];i=p}H[i]=[c,e.b]}}}
 if(D[b]>1e17)return null;const r=[];for(let u=b;u!==a;u=edges[F[u]].a)r.push(F[u]);return r.reverse()}
function chain(W,pts,o){let r=[];for(let i=1;i<pts.length;i++){if(pts[i]===pts[i-1])continue;const p=path(W,pts[i-1],pts[i],o);if(!p)return null;r=r.concat(p)}return r}
function measure(W,r,vmax){let t=0,L=0;const via={};for(const k of r){const e=W.edges[k];L+=e.L;t+=e.L/Math.min(e.v,vmax)+(W.nodes[e.b].deg>2?2.5:0);if(e.name)via[e.name]=(via[e.name]||0)+e.L}
 const v=Object.entries(via).sort((a,b)=>b[1]-a[1]).slice(0,2).map(x=>x[0]);return{r,t,L,via:v.length?'via '+v.join(' and '):'via city streets'}}
function alternatives(W,pts,vmax,bad){const used=new Map(),out=[];
 for(let i=0;i<9&&out.length<3;i++){const r=chain(W,pts,{vmax,bad,pen:e=>1+.45*(used.get(e.id)||0)});if(!r||!r.length)break;
  for(const k of r)for(const j of[k,W.edges[k].rev])used.set(j,(used.get(j)||0)+1);
  const m=measure(W,r,vmax),S=new Set(r);
  if(out.every(o=>{let s=0;for(const k of o.r)if(S.has(k))s+=W.edges[k].L;return s/Math.min(o.L,m.L)<.72})&&(!out.length||m.t<out[0].t*2))out.push(m)}
 return out.sort((a,b)=>a.t-b.t)}

// Everything you can experiment with.
const CFG={hear:300,   // radio range between cars, metres
 loss:0,               // chance that two cars cannot hear each other during a given second
 tie:true,             // cars wanting the same gap apply the shared tie-break rule
 towers:true,          // roadside towers broadcast closures and how busy roads are
 spread:.4,            // randomness each car adds to route choice, so detours do not all match
 delay:5,              // age of the tower's busy-road information, seconds
 junction:'agree',     // 'agree': cars settle crossing order; 'box': a radio box at each junction keeps the bookings; 'signals': fixed-time lights
 rush:0,               // share of other vehicles that also ask for priority
 autoCharge:true,      // cars go and charge before they run out
 range:45,             // kilometres on a full battery (small, to suit this small map)
 memory:false,         // keep tracking a car for 3 s after its last message instead of forgetting it at once
 cameras:false,        // backup eyes: cars also see 90 m ahead without radio. Off = the network is all they have
 aeb:false,            // automatic emergency braking. Off = ordinary brakes only
 humans:0};            // share of other vehicles driven by people, with no radio
const SIGHT=90;        // what cameras or eyes cover without any radio
class Sim{
 constructor(W,seed=5,cfg={}){this.W=W;this.cfg={...CFG,...cfg};for(const n of W.nodes)n.claims.clear();this.R=rng(seed);this.t=0;this.cars=[];this.haz=[];this.target=0;this.nid=1;this.me=null;this.log=()=>{};
  this.st={gaps:0,ties:0,unsafe:0,slots:0,reroutes:0,removed:0,done:0,crash:0,msgs:0,charged:0,flat:0,yields:0};this.risks=[];this.crashes=[]}
 pos(c){const e=this.W.edges[c.e],lat=(e.lanes-1-c.lat+.5)*3.5;return{x:this.W.nodes[e.a].x+e.dx*c.s+e.dy*lat,y:this.W.nodes[e.a].y+e.dy*c.s-e.dx*lat,dx:e.dx,dy:e.dy}}
 link(a,b){ // can a hear b right now?
  if(a.human||b.human||b.haz)return false;const c=this.cfg;if(c.loss){let heard=false;for(let k=0;k<(c.memory?3:1)&&!heard;k++)heard=hash(Math.min(a.id,b.id)*131+Math.floor(this.t)-k,Math.max(a.id,b.id))>=c.loss;if(!heard)return false}
  const p=this.pos(a),q=this.pos(b);return(p.x-q.x)**2+(p.y-q.y)**2<c.hear*c.hear}
 inTower(x,y){if(!this.cfg.towers)return;return this.W.towers.find(t=>(t.x-x)**2+(t.y-y)**2<t.r*t.r)}
 blocks(h,e){return h.shut&&(h.e===e.id||(h.both&&h.rev===e.id))}
 // speed this car aims for. Priority cars may go 25% over the limit.
 bubble(c){return this.cars.filter(o=>o!==c&&!o.parked&&this.link(c,o))}
 want(c,e){return Math.min(e.v*(c.prio?1.25:1),c.k.vmax*KMH)}
 left(c){let L=this.W.edges[c.e].L-c.s;for(let i=c.i+1;i<c.r.length;i++)L+=this.W.edges[c.r[i]].L;return L} // metres to go
 // cheapest place to fit in before the next stop: detour time, plus expected wait at a full charger
 bestStop(c,list,charge){const{W}=this,o={vmax:c.k.vmax*KMH,bad:e=>this.haz.some(h=>c.know.has(h.id)&&this.blocks(h,e))},from=W.edges[c.e].b;let b=null,m=1e18;const p=this.pos(c),tw=this.inTower(p.x,p.y);
  for(const s of list){const n=W.nodes[s.node];if(Math.hypot(n.x-p.x,n.y-p.y)>(charge?5500:1e9))continue;const x=path(W,from,s.node,o);if(!x)continue;const a=measure(W,x,o.vmax);
   if(charge&&a.L>c.bat*this.cfg.range*900)continue;const y=path(W,s.node,c.stops[0],o);if(!y)continue;
   const t=a.t+measure(W,y,o.vmax).t+(charge&&tw?Math.max(0,this.busy(s)-s.bays+1)*50:0);if(t<m)m=t,b=s}return b}
 busy(s){return this.cars.filter(c=>c.stops[0]===s.node&&c.charge).length}
 addStop(c,node,opt={}){const old=c.stops.slice();c.stops=[node,...c.stops];if(opt.charge)c.charge=true;c.hold=false;if(this.reroute(c))return true;c.stops=old;if(opt.charge)c.charge=false;return false}
 battery(c){ // checked once a second
  if(c.dead||c.parked)return;const need=this.left(c)*1.25+1200,have=c.bat*this.cfg.range*1000;
  if(this.cfg.autoCharge&&!c.charge&&have<need&&this.t>(c.tryAt||0)&&!c.human){c.tryAt=this.t+20;const s=this.bestStop(c,this.W.stations,true);
   if(s&&this.addStop(c,s.node,{charge:true})&&c.mine)this.log('Battery will not last the trip. Added a stop at '+s.name+(this.busy(s)>s.bays?', which has a queue.':', which has a free bay.'),'route')}
  if(c.bat<=0){c.dead=true;this.st.flat++;if(c.mine)this.log('Battery is flat. Your car stopped and warned every car behind it.','bad')}}
 crash(a,b,where){this.st.crash++;const mine=a.mine||b.mine;for(const c of[a,b]){if(c.dead)continue;c.dead=true;c.v=0;c.hit=true;c.towAt=c.mine?0:this.t+120}
  const w=this.pos(a);this.crashes.push({t:this.t,x:w.x,y:w.y,mine});this.log(mine?'Crash. You and car '+(a.mine?b.id:a.id)+' '+where:'Two cars '+where,mine?'bad':'net')}
 rescue(c){if(c.hit){c.hit=false;c.dead=false;if(c.deadH){this.clearHazard(c.deadH);c.deadH=null}c.safe=this.t+15;return}
c.bat=.25;c.dead=false;if(c.deadH){this.clearHazard(c.deadH);c.deadH=null}c.tryAt=0}
 addHazard(eid,s,kind){const e=this.W.edges[eid],shut=kind==='close'||e.lanes<2;
  const h={id:this.nid++,e:eid,rev:e.rev,s:Math.max(12,Math.min(e.L-12,s)),kind,shut,both:kind==='close',told:kind==='close',lane:0};
  h.x=this.W.nodes[e.a].x+e.dx*h.s;h.y=this.W.nodes[e.a].y+e.dy*h.s;this.haz.push(h);return h}
 clearHazard(h){this.haz=this.haz.filter(x=>x!==h)}
 spawn(kind,route,stops,mine){const c={id:this.nid++,kind,k:VEH[kind],e:route[0],r:route,i:0,s:VEH[kind].len+1,v:0,lane:0,lat:0,cool:0,wait:0,stops,know:new Set(),mine,still:0,t0:this.t,bat:mine?1:.35+.65*this.R(),dist:0,dwell:0,chk:this.R()*30,yieldTo:null};if(!mine&&hash(c.id,77)<this.cfg.humans)c.human=true;if(!mine&&hash(c.id,78)<this.cfg.rush)c.prio=true;this.cars.push(c);return c}
 startTrip(kind,route,stops){this.endTrip();const e0=this.W.edges[route[0]];if(e0.q[0])for(const o of e0.q[0].slice())if(!o.haz&&o.s<60)this.drop(o);this.me=this.spawn(kind,route.slice(),stops.slice(),true);this.gaps0={won:0,lost:0};return this.me}
 endTrip(){if(this.me){this.drop(this.me);this.me=null}}
 drop(c){if(c.deadH)this.clearHazard(c.deadH);const i=this.cars.indexOf(c);if(i>=0)this.cars.splice(i,1);for(const n of this.W.nodes)n.claims.delete(c)}
 // Traffic is set per area: 'all', a city ('c3') or a named road ('NH 1'). Each area only looks after its own cars.
 area(key){this.areas||=new Map();let a=this.areas.get(key);if(a)return a;const{W}=this,city=key[0]==='c'&&W.cities[+key.slice(1)];
  const es=key==='all'?W.edges:city?W.edges.filter(e=>W.nodes[e.a].c===city.id&&W.nodes[e.b].c===city.id):W.edges.filter(e=>e.name===key),ns=[...new Set(es.map(e=>e.b))];
  const inA=new Set(es.map(e=>e.id));let ends=ns;if(!city&&key!=='all'){ends=ns.filter(n=>W.nodes[n].out.filter(k=>inA.has(k)).length===1);if(!ends.length)ends=ns}
  a={key,es,ends,inA,target:0,n:0};this.areas.set(key,a);return a}
 setTraffic(key,n){this.area(key).target=n}
 seed(n){this.setTraffic('all',n)}
 vehicle(){const u=this.R();return u<.62?'car':u<.8?'auto':u<.9?'bus':'truck'}
 traffic(){const{W,R}=this;if(!this.areas)return;for(const a of this.areas.values())a.n=0;
  for(const c of this.cars.slice())if(c.area){if(c.area.n>=c.area.target)this.drop(c);else c.area.n++}
  for(const A of this.areas.values())for(let k=0;A.n<A.target&&k<12;k++){
   const e=A.es[R()*A.es.length|0],to=A.ends[R()*A.ends.length|0],kind=this.vehicle(),K=VEH[kind],id=this.nid;if(to===e.b||to===e.a||e.L<70)continue;
   const s=25+R()*(e.L-60),v=Math.min(e.v,K.vmax*KMH)*.7,room=e.v*3.5+15;
   if(!e.q[0]||e.q[0].some(o=>Math.abs(o.s-s)<room))continue;
   if(W.nodes[e.a].inn.some(k=>{const f=W.edges[k];return f.q[0]&&f.q.some(q=>q.some(o=>f.L-o.s+s<room))}))continue;
   if(this.haz.some(h=>this.blocks(h,e)))continue;
   const p=path(W,e.b,to,{vmax:K.vmax*KMH,pen:x=>(1+this.cfg.spread*hash(id,x.id>>1))*(A.key==='all'||A.inA.has(x.id)?1:3),bad:x=>x.id===e.rev||this.cfg.towers&&this.haz.some(h=>h.told&&this.blocks(h,x))});if(!p||!p.length||p.some((k,j)=>k===W.edges[j?p[j-1]:e.id].rev))continue;
   const c=this.spawn(kind,[e.id,...p],[to],false);c.s=s;c.v=v;c.area=A;A.n++;e.q[0].push(c);e.q[0].sort((a,b)=>a.s-b.s)}}
 lead(c,lane){ // nearest thing ahead in that lane, following the car's own route
  const{edges}=this.W,e=edges[c.e],R=Math.max(SIGHT,this.cfg.hear);
  for(const o of e.q[lane])if(o!==c&&o.s>c.s&&this.knows(c,o,o.s-c.s))return{gap:o.s-o.k.len-c.s,v:o.v,o};
  if(this.atStop(c))return null;let d=e.L-c.s,l=lane;
  for(let j=c.i+1;j<c.r.length&&d<R;j++){const f=edges[c.r[j]];l=Math.min(l,f.lanes-1);for(const o of f.q[l]){if(d+o.s>R+20)break;if(o!==c&&this.knows(c,o,d+o.s))return{gap:d+o.s-o.k.len,v:o.v,o}}d+=f.L}
  return null}
 knows(c,o,d){if(o.haz)return d<Math.max(SIGHT,c.human?0:this.cfg.hear);if((c.human||this.cfg.cameras)&&d<SIGHT)return true;return this.link(c,o)}
 atStop(c){return c.stops.length&&this.W.edges[c.e].b===c.stops[0]}
 idm(c,v0,gap,vl){const a=c.k.a,b=2.5,T=c.human?1.6:.9,s=3+Math.max(0,c.v*T+c.v*(c.v-vl)/(2*Math.sqrt(a*b)));return a*(1-(c.v/v0)**4-(s/Math.max(gap,.3))**2)}
 crosses(n,p,q){if(p.i===q.i)return p.o===q.o&&p.l!==q.l&&p.ol===q.ol;if(p.o===q.o)return true;
  const E=this.W.edges,ang=(k,out)=>{const e=E[k],s=out?1:-1;return Math.atan2(e.dy*s,e.dx*s)+(out?-.12:.12)};
  const a=ang(p.i),m=x=>((x-a)%6.28319+6.28319)%6.28319,b=m(ang(p.o,1)),x=m(ang(q.i)),y=m(ang(q.o,1));return(x<b)!==(y<b)}
 reroute(c,why){const{W}=this,e=W.edges[c.e],known=x=>this.haz.some(h=>c.know.has(h.id)&&this.blocks(h,x));
  const pen=x=>(1+(c.mine?0:this.cfg.spread*hash(c.id,x.id>>1)))*(1+(this.cfg.towers&&!c.human?1.5*Math.min(1,(x.nd||0)*14/(x.L*x.lanes)):0));
  // a car that already agreed its way through the next junction keeps that promise
  const nx=W.nodes[e.b].claims.has(c)&&c.r[c.i+1]!==undefined?[c.r[c.i+1]]:[],from=nx.length?W.edges[nx[0]].b:e.b;
  const o={vmax:c.k.vmax*KMH,pen,bad:known,ban:(nx.length?W.edges[nx[0]]:e).rev},r=chain(W,[from,...c.stops],o)||chain(W,[from,...c.stops],{...o,ban:-1});
  if(!r)return false;c.r=[c.e,...nx,...r];c.i=0;this.st.reroutes++;if(c.mine&&why)this.log(why,'route');return true}
 hear(c){ // hazards: heard from cars or seen within 300 m, or from a tower
  const p=this.pos(c),tw=c.human?null:this.inTower(p.x,p.y),far=c.human?SIGHT:Math.max(this.cfg.cameras?SIGHT:0,this.cfg.hear);
  for(const h of this.haz){if(h.car===c)continue;const close=(h.x-p.x)**2+(h.y-p.y)**2<far*far;
   if(close&&tw&&!h.told){h.told=true;h.via=tw.name}
   if(c.know.has(h.id)||!(close||(tw&&h.told)))continue;c.know.add(h.id);
   const hit=h.shut&&c.r.some((k,i)=>i>=c.i&&this.blocks(h,this.W.edges[k])&&!(i===c.i&&(k===h.e?c.s>h.s:c.s>this.W.edges[k].L-h.s)));
   const src=tw&&h.told&&!close?'The '+tw.name+' tower says':'Cars nearby say';
   if(hit)c.need=src;else if(c.mine)this.log(src+(h.shut?' a road is shut on ':' a lane is blocked on ')+(this.W.edges[h.e].name||'a city street')+(c.r.slice(c.i).includes(h.e)?', on your route. Your car will move over.':'. It is not on your route.'),'net')}
  if(c.need){const e=this.W.edges[c.e],onIt=this.haz.find(h=>c.know.has(h.id)&&this.blocks(h,e)&&(h.e===c.e?h.s:e.L-h.s)>c.s);
   if(onIt)c.uturn=true;
   else if(this.reroute(c,c.need+' a road on your route is shut. Your car picked another way.')){c.need=null;c.hold=false}
   else{if(!c.hold&&c.mine)this.log('No open road reaches your destination. Waiting for one to open.','route');c.hold=true}}
  else if(!c.mine&&tw&&this.t>c.chk){c.chk=this.t+30+this.R()*30;if(this.R()<.3)this.reroute(c)}}
 step(dt){const{W}=this,E=W.edges;this.t+=dt;
  for(const e of E){e.n=0;for(let l=0;l<e.lanes;l++)(e.q[l]||=[]).length=0}
  for(const c of this.cars)if(!c.parked){const e=E[c.e];e.q[c.lane].push(c);e.n++}
  for(const h of this.haz){const put=(id,s)=>{const e=E[id];for(let l=0;l<e.lanes;l++)if(h.shut||l===h.lane)e.q[l].push({s:s+4,v:0,k:{len:8},haz:h})};put(h.e,h.s);if(h.both)put(h.rev,E[h.rev].L-h.s)}
  for(const e of E)for(const q of e.q)if(q.length>1)q.sort((a,b)=>a.s-b.s);
  if(this.t>=(this.nextInfo||0)){this.nextInfo=this.t+this.cfg.delay;for(const e of E)e.nd=e.n}
  this.traffic();
  const tick=Math.floor(this.t)!==Math.floor(this.t-dt);if(tick)for(const c of this.cars.slice()){this.hear(c);if(this.cars.length)this.battery(c)}
  this.lanes(dt);this.junctions();
  const gone=[];
  for(const c of this.cars){const e=E[c.e];
   if(c.parked){ // off the road at a stop
    c.dwell+=dt;let ok=c.dwell>(c.stay||15);
    if(c.charge){const s=this.W.stations.find(s=>s.node===c.stops[0]),inBay=this.cars.filter(o=>o.parked&&o.charge&&o.stops[0]===s.node&&o.pt<c.pt).length<s.bays;if(inBay)c.bat=Math.min(1,c.bat+dt/100);ok=c.bat>=.8;c.queue=!inBay}
    if(ok&&e.q.every(q=>q.every(o=>o.s<e.L-45||o.haz))){c.parked=false;if(c.charge){this.st.charged++;c.charge=false}c.dwell=0;c.stay=0;c.stops.shift();c.s=e.L-.5;c.v=0;this.reroute(c);if(c.mine)this.log('Back on the road.','route');e.q[c.lane].push(c)}
    continue}
   c.bat-=c.v*dt*(.6+.4*(c.v/22)**2)/(this.cfg.range*1000);
   if(c.dead&&c.v<.1&&!c.deadH){c.deadH=this.addHazard(c.e,c.s,c.hit?'crash':'flat');c.deadH.lane=c.lane;c.deadH.car=c;if(!c.mine)c.towAt=this.t+180}
   if(c.dead&&c.towAt&&this.t>c.towAt){if(c.hit){gone.push(c);this.st.done--;continue}this.rescue(c);c.towAt=0}
   let v0=this.want(c,e),a=this.idm(c,v0,1e6,0);
   const L=this.lead(c,c.lane);if(L)a=Math.min(a,this.idm(c,v0,L.gap,L.v));
   if(c.yieldTo){const g=c.yieldTo.s-c.yieldTo.k.len-c.s;if(c.yieldTo.e===c.e&&c.yieldTo.lane!==c.lane&&g>0)a=Math.min(a,Math.max(-2.5,this.idm(c,v0,g,c.yieldTo.v)));c.yieldTo=null}
   const end=e.L-c.s,stop=this.atStop(c),nx=E[c.r[c.i+1]];
   if(c.halt||(stop&&(c.mine||c.stops.length>1)))a=Math.min(a,this.idm(c,v0,end+1.5,0)); // hold at the line
   if(nx&&!stop){const dot=e.dx*nx.dx+e.dy*nx.dy,vt=dot>.9?nx.v:dot>.5?9:dot>-.5?6:3.5,lim=Math.sqrt(vt*vt+2*2*Math.max(0,end-2));if(c.v>lim)a=Math.min(a,-Math.min(4,(c.v-lim)*2+1))}
   if(this.cfg.junction==='box'&&!c.human&&nx&&!stop&&W.nodes[e.b].deg>2&&!W.nodes[e.b].claims.has(c)){const h=Math.max(20,this.cfg.hear),lim=Math.sqrt(4*(h-14)+4*Math.max(0,end-h)); // slow enough to stop once the box is in range
    if(c.v>lim)a=Math.min(a,-Math.min(3.5,(c.v-lim)*2+.5))}
   if(c.uturn||c.hold||c.dead)a=Math.min(a,-2.5);
   c.v=Math.max(0,c.v+Math.max(this.cfg.aeb?-8:-4,a)*dt);c.s+=c.v*dt;c.dist+=c.v*dt;c.lat+=Math.max(-dt/1.6,Math.min(dt/1.6,c.lane-c.lat));if(c.cool>0)c.cool-=dt;
   c.still=c.v<.3?c.still+dt:0;
   if(c.uturn&&c.v<1){const r=E[e.rev],s=e.L-c.s+c.k.len;if(s<r.L-1&&r.q[r.lanes-1].every(o=>o.s-o.k.len>s+4||o.s<s-c.k.len-6)){
     const old=[c.e,c.s,c.lane,c.r,c.i];c.e=r.id;c.s=s;c.lane=c.lat=r.lanes-1;c.r=[r.id];c.i=0;c.uturn=false;r.q[c.lane].push(c);r.q[c.lane].sort((a,b)=>a.s-b.s);
     if(this.reroute(c,c.need+' this road is shut ahead. Your car turned around.'))c.need=null;else c.hold=true;continue}}
   if(stop&&(c.mine||c.stops.length>1)&&end<4&&c.v<.6){
     if(c.stops.length===1){c.arrived=true;gone.push(c);continue}
     c.parked=true;c.pt=this.t;c.dwell=0;c.v=0;for(const n of this.W.nodes)n.claims.delete(c);const q=e.q[c.lane],k=q.indexOf(c);if(k>=0)q.splice(k,1);
     if(c.mine)this.log(c.charge?'Pulled in to charge.':'Pulled over at a stop. The road behind stays clear.','route');continue}
   while(c.s>=E[c.e].L){const len=E[c.e].L;
    if(this.atStop(c)&&c.stops.length===1&&!c.mine){gone.push(c);break}
    if(c.r[c.i+1]===undefined){c.s=len-.1;c.v=0;break}
    c.s-=len;c.i++;c.e=c.r[c.i];c.lane=Math.min(c.lane,E[c.e].lanes-1);c.lat=Math.min(c.lat,E[c.e].lanes-1)}
   if(!c.mine&&!c.dead&&c.still>120){gone.push(c);this.st.removed++;this.st.done--}
  }
  // did anyone actually hit anyone?
  for(const e of E)for(const q of e.q)for(let i=1;i<q.length;i++){const b=q[i-1],f=q[i];if(b.haz||f.haz||b.e!==e.id||f.e!==e.id||b.lane!==f.lane||b.parked||f.parked)continue;
   const g=f.s-f.k.len-b.s;if(g<0&&f.s>=b.s&&!(b.dead&&f.dead)){const dv=b.v-f.v;b.s=Math.max(.1,f.s-f.k.len-.3);if(dv>1.4&&!(f.safe>this.t||b.safe>this.t))this.crash(b,f,'collided on '+(e.name||'a '+TIER[e.t].label.toLowerCase())+'. Nobody braked in time.');else b.v=Math.min(b.v,f.v)}}
  this.risks=this.risks.filter(k=>{if(this.t>k.t||k.a.dead||k.b.dead)return false;const p=this.pos(k.a),q=this.pos(k.b);if((p.x-q.x)**2+(p.y-q.y)**2<9&&k.a.v+k.b.v>2){this.crash(k.a,k.b,'collided at a junction. They never heard each other.');return false}return true});
  for(const c of gone){this.st.done++;if(c.mine){this.last={t:this.t-c.t0,dist:c.dist};this.me=null;this.onArrive?.(this.last)}this.drop(c)}}
 // Gaps. Each car announces the gap it wants for one second before moving; everyone applies the same tie-break: closest to the gap, then lower ID.
 lanes(dt){const E=this.W.edges,want=[];
  for(const c of this.cars){const e=E[c.e];const was=c.ann;c.ann=null;if(e.lanes<2||c.uturn)continue;
   if(c.parked||c.dead)continue;const v0=this.want(c,e),L=this.lead(c,c.lane),must=L&&L.o.haz&&!L.o.haz.shut&&L.gap<HEAR;
   if(c.cool>0&&!must)continue;const end=e.L-c.s;if(this.W.nodes[e.b].claims.has(c)&&!must)continue;if((end<30||c.s<c.k.len+25)&&!must)continue;
   let to=-1;
   if(must)to=c.lane+1<e.lanes?c.lane+1:c.lane-1;
   else if(L&&L.gap<Math.max(40,c.v*5)&&L.v<v0*.85&&L.v>1){for(const l of[c.lane+1,c.lane-1])if(l>=0&&l<e.lanes){const M=this.lead(c,l);if(!M||M.gap>L.gap+25||(M.v>L.v+2&&M.gap>15)){to=l;break}}}
   else if(c.lane+1<e.lanes&&!c.prio&&e.q[c.lane].some(o=>o.prio&&o.s<c.s&&c.s-o.s<150&&this.link(c,o))){to=c.lane+1;c.gave=true}
   else if(c.lane>0){const M=this.lead(c,c.lane-1);if(!M||(M.gap>120&&!M.o.haz)||(M.gap>60&&M.v>=v0*.97&&!M.o.haz))to=c.lane-1}
   if(to<0)continue;
   let F=null,B=null;for(const o of e.q[to]){if(!this.knows(c,o,Math.abs(o.s-c.s)))continue;if(o.s>=c.s){if(!F)F=o}else B=o}
   const fg=F?F.s-F.k.len-c.s:1e3,bg=B?c.s-c.k.len-B.s:1e3;
   const ok=fg>3+c.v*.5+Math.max(0,c.v-(F?F.v:0))*1.5&&bg>3+(B?B.v*.5+Math.max(0,B.v-c.v)*2:0);
   if(!ok){if(must&&B&&!B.haz&&bg<60&&this.knows(B,c,bg)){B.yieldTo=c}continue}
   const mid=c.prio?c.s:F&&B?(F.s-F.k.len+B.s)/2+c.k.len/2:c.s;c.ann={to,t:was&&was.to===to?was.t+dt:0};want.push({c,to,e:c.e,d:Math.abs(mid-c.s)})}
  want.sort((a,b)=>a.d-b.d||a.c.id-b.c.id);const won=[];
  for(const w of want){const x=won.find(o=>o.e===w.e&&(o.to===w.to)&&Math.abs(o.c.s-w.c.s)<Math.max(o.c.k.len,w.c.k.len)+4+Math.max(o.c.v,w.c.v)*.6+Math.abs(o.c.v-w.c.v)*2.5);
   if(x){if(this.cfg.tie&&this.link(w.c,x.c)){this.st.ties++;w.c.cool=2;w.c.ann=null;
     if(w.c.mine){this.gaps0.lost++;this.log('Car '+x.c.id+' wanted the same gap and was closer. You let it go first.','gap')}else if(x.c.mine){this.gaps0.won++;this.log('Car '+w.c.id+' wanted the same gap. You were closer, so you went first.','gap')}continue}
    if(w.c.ann.t>=1&&x.c.ann.t>=1){this.st.unsafe++;if(w.c.mine||x.c.mine)this.log('Unsafe: you and car '+(w.c.mine?x.c.id:w.c.id)+' moved into the same gap.','bad')}}
   won.push(w)}
  for(const{c,to,e}of won){if(c.ann.t<(c.human?.4:1))continue;c.ann=null;const q=E[e].q;q[c.lane].splice(q[c.lane].indexOf(c),1);c.lane=to;this.W.nodes[E[e].b].claims.delete(c);q[to].push(c);q[to].sort((a,b)=>a.s-b.s);c.cool=5;this.st.gaps++;if(c.gave){c.gave=false;this.st.yields++}if(c.mine&&to>0)this.log('Told the cars behind you, then moved out to pass.','gap')}}
 hearsBox(c,n,d){const l=this.cfg.loss;return d<=this.cfg.hear&&!(l&&hash(c.id*131+Math.floor(this.t),n.id+9e5)<l)}
 // Junctions. Cars agree crossing order among themselves: earliest arrival first, longest wait breaks ties.
 junctions(){const{edges:E,nodes:N}=this.W,ask=new Map();
  for(const c of this.cars){if(c.parked)continue;const e=E[c.e],p=N[e.a];if(p.claims.has(c)&&c.s>c.k.len+5)p.claims.delete(c);
   c.halt=false;const n=N[e.b],nx=c.r[c.i+1];
   if(nx===e.rev&&n.deg<3&&e.L-c.s<30&&n.inn.some(k=>k!==c.e&&E[k].q.some(q=>q.some(o=>!o.haz&&E[k].L-o.s<300&&this.knows(c,o,E[k].L-o.s)))))c.halt=true; // turning round mid-highway: wait for a clear road
   if(nx===undefined||this.atStop(c)||(n.deg<3&&E[nx].lanes>=e.lanes))continue;
   const d=e.L-c.s;if(n.claims.has(c))continue;if(d>c.v*c.v/4+14)continue;
   if(!ask.has(n))ask.set(n,[]);ask.get(n).push({c,d,i:c.e,o:nx,l:c.lane,ol:Math.min(c.lane,E[nx].lanes-1),eta:d/Math.max(c.v,3)-c.wait-(c.prio?6:0)})}
  for(const[n,l]of ask){l.sort((a,b)=>a.eta-b.eta||a.c.id-b.c.id);
   for(const m of l){const c=m.c,f=E[m.o],ln=Math.min(c.lane,f.lanes-1),z=f.q[ln][0];
    const behind=l.some(o=>o!==m&&o.i===m.i&&o.c.lane===c.lane&&o.d<m.d&&o.c.halt!==false)||l.some(o=>o!==m&&o.i===m.i&&o.c.lane===c.lane&&o.d<m.d&&!n.claims.has(o.c));
    const room=!z||z.s-z.k.len>c.k.len+4||(z.v>4&&z.s-z.k.len>4);
    let clash=false,miss=null;for(const[k,q]of n.claims)if(this.crosses(n,m,q)){if(m.i!==q.i&&k.v>1&&!this.link(c,k)&&this.cfg.junction==='agree'&&!(c.human||k.human)&&m.d>8){miss=k;continue}clash=true;break}
    if(this.cfg.junction==='signals'&&n.sig){const ph=(this.t+n.id*7)%46,ax=Math.abs(E[m.i].dx)>Math.abs(E[m.i].dy)?0:23;if(ph<ax||ph>ax+19)clash=true}
    if(this.cfg.junction==='box'&&!c.human&&!this.hearsBox(c,n,m.d))clash=true; // no answer from the box means stop, never go
    if(c.human&&c.wait>0&&c.wait<1.5)clash=true; // people take a moment to start
    if(!behind&&room&&!clash){if(miss){this.st.unsafe++;this.risks.push({a:c,b:miss,t:this.t+8});if(c.mine||miss.mine)this.log('Unsafe: you and car '+(c.mine?miss.id:c.id)+' entered a junction together without hearing each other.','bad')}n.claims.set(c,{i:m.i,o:m.o,l:m.l,ol:m.ol});c.wait=0;this.st.slots++}
    else{c.halt=true;if(m.d<20)c.wait+=.2}}}}
}
if(typeof module!=='undefined')module.exports={buildWorld,path,chain,alternatives,measure,Sim,VEH,TIER,KMH,HEAR,CFG};
