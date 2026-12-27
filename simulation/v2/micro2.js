// Detailed car engine (source of truth): runs only the edges in `this.active`; the queue engine (meso.js) runs the rest.
const KMH=1/3.6, HEAR=300;
const TIER={
 national:{v:100,lanes:3,label:'National highway'}, state:{v:80,lanes:2,label:'State highway'},
 bypass:{v:70,lanes:2,label:'Bypass'}, city:{v:50,lanes:2,label:'City road'},
 urban:{v:40,lanes:1,label:'Urban road'}, local:{v:25,lanes:1,label:'Local road'}};
const VEH={
 car:{name:'Car',vmax:120,a:2.2,len:4.4,w:1.9}, auto:{name:'Auto-rickshaw',vmax:50,a:1.3,len:2.8,w:1.4},
 bus:{name:'Bus',vmax:80,a:1.1,len:11,w:2.5}, truck:{name:'Truck',vmax:70,a:.9,len:9,w:2.5}, bike:{name:'Motorcycle / scooter',vmax:80,a:2.8,len:2,w:.75}};
function rng(s){return()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const hash=(a,b)=>{let h=Math.imul(a+1,73856093)^Math.imul(b+1,19349663);h=Math.imul(h^h>>>13,1274126177);return((h^h>>>16)>>>0)/4294967296};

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
 memory:true,          // keep tracking a car for 3 s after its last message instead of forgetting it at once
 cameras:true,         // cars also see 90 m ahead without radio. Off = the network is all they have
 aeb:false,            // automatic emergency braking. Off = ordinary brakes only
 headway:.6,          // time gap to the car in front, seconds, while its radio is heard: its braking is known at once
 alone:1.2,            // time gap when it is only seen by camera or its radio has gone quiet (people keep about 1.6)
 cycle:46,             // full cycle of fixed-time lights, seconds
 burst:1,              // how long one radio dropout between two cars lasts, seconds
 lag:0,                // age of the messages cars act on, seconds
 speed:1,              // factor on the speed limit
 gps:0,                // typical error of the position a car reports, metres
 check:true,           // cameras check the radio: a car that is seen but not heard makes the others doubt it and look before crossing
 turn:30,              // longest turn one road holds a junction while others wait, seconds
 together:true,        // a queue that hears itself pulls away together, not one by one
 group:true,           // cars turning across the facing road go as a group instead of one by one
 fallback:true,        // when the radio, clock or position cannot be trusted, or people without radio are near: go back to the lights, or stop and look where there are none
 hold:0,               // share of every road ahead that is kept free: cars wait before a junction rather than fill the next road to the brim
 fair:true,            // when cars have waited 8 s, roads take 10 s turns (an on-demand virtual traffic light)
 ringGap:[3,2.4,1.6], // INFRA: seconds of clear ring needed to enter: people, self-driving by eye, network
 smart:false,          // lights that watch the queues and share out the green
 dark:false,           // power cut: every light is off
 wet:false,            // rain: longer gaps, softer braking
 humans:0,             // share of other vehicles driven by people, with no radio
 manual:[]};           // kinds always driven by people with no radio, such as ['bike','auto']; 'humans' then covers the other vehicles
const SIGHT=90;        // what cameras or eyes cover without any radio
const TURN=30;         // longest turn one road holds a junction while others wait, seconds
const STEP=.2;         // longest time step; longer ones are cut up, so results do not depend on playback speed
const reach=(x,v,a,vt)=>{if(x<=0)return 0;v=Math.max(v,.1);if(v>=vt)return x/v;const s=(vt*vt-v*v)/(2*a);return x<=s?(Math.sqrt(v*v+2*a*x)-v)/a:(vt-v)/a+(x-s)/vt};
class Sim{
 constructor(W,seed=5,cfg={}){this.W=W;this.cfg={...CFG,...cfg};this.active=new Set();this.meso=null;this.R=rng(seed);this.t=0;this.cars=[];this.haz=[];this.target=0;this.nid=1;this.me=null;this.log=()=>{};
  this.st={gaps:0,ties:0,unsafe:0,slots:0,reroutes:0,removed:0,done:0,crash:0,msgs:0,charged:0,flat:0,yields:0,detours:0};this.risks=[];this.crashes=[]}
 // the body of a vehicle as points from its front to its back, along the road it came by
 body(c){const E=this.W.edges,o=[],L=Math.max(0,c.k.len-c.k.w/2);for(let b=c.k.w/2;;b+=Math.max(.5,c.k.w/2)){const d=Math.min(b,L),x=c.s-d,k=c.r[c.i-1];if(x<0&&k!==undefined&&E[k].b===E[c.e].a){const p=E[k];o.push(this.pos({...c,e:k,s:Math.max(0,p.L+x),lat:Math.min(c.lat,p.lanes-1)}))}else if(x>=0)o.push(this.pos({...c,s:x}));if(b>=L)break}return o}
 touch(a,b){const r=(a.k.w+b.k.w)/2,B=this.body(b);return this.body(a).some(p=>B.some(q=>Math.abs(p.h-q.h)<3&&(p.x-q.x)**2+(p.y-q.y)**2<r*r))}
 pos(c){const e=this.W.edges[c.e],lat=e.rev<0?((e.lanes-1)/2-c.lat)*3.5+e.o0+(e.o1-e.o0)*c.s/e.L:(e.lanes-1-c.lat+.5)*3.5+(c.half>=0?c.half*1.7-.85:0);return{h:e.z0+(e.z1-e.z0)*c.s/e.L,x:this.W.nodes[e.a].x+e.dx*c.s+e.dy*lat,y:this.W.nodes[e.a].y+e.dy*c.s-e.dx*lat,dx:e.dx,dy:e.dy}}
 link(a,b){ // can a hear b right now?
  if(a.human||b.human||b.haz)return false;const p=a.eff||this.cfg,q=b.eff||this.cfg,far=Math.min(p.hear,q.hear);
  return(a.x-b.x)**2+(a.y-b.y)**2<far*far&&this.fresh(a,b,p,q,p.memory?3:1)}
 // did a message get through between these two in the last n seconds?
 fresh(a,b,p,q,n){const loss=Math.max(p.loss,q.loss);if(!loss)return true;const burst=Math.max(p.burst,q.burst),lo=Math.min(a.id,b.id)*131,hi=Math.max(a.id,b.id);for(let k=0;k<n;k++)if(hash(lo+Math.floor((this.t-k)/burst),hi)>=loss)return true;return false}
 // c knows that k is there: it hears it, sees it, heard it not long ago and still tracks it, or a neighbour passes it on
 aware(c,k,n,l){if(this.link(c,k)||this.sees(c,k,n))return true;const p=c.eff||this.cfg,q=k.eff||this.cfg;if(!p.fallback||c.human||k.human)return false;
  const far=Math.min(p.hear,q.hear);if((c.x-k.x)**2+(c.y-k.y)**2>=far*far)return false;if(p.memory&&this.fresh(c,k,p,q,Math.min(12,far/25)))return true;
  let i=0;for(const m of l||[]){const o=m.c;if(o===c||o===k)continue;if(++i>5)break;if(this.link(c,o)&&this.link(o,k))return true}return false}
 // extra seconds kept free around a crossing car whose position is not exactly known
 pad(c,k,n){const p=c.eff||this.cfg,q=k.eff||this.cfg;if(!p.fallback||!(p.lag||q.lag||p.gps||q.gps||p.loss||q.loss)||c.human)return 0;
  return Math.max(p.lag,q.lag)*.6+(this.sees(c,k,n)?0:2.5*Math.max(p.gps,q.gps)/Math.max(4,Math.min(c.v,k.v))+(this.link(c,k)?0:.7))}
 // a car's own judgement: can I rely on messages right now?
 poor(c){const p=c.eff||this.cfg;return p.fallback&&(c.human||c.doubt>this.t||p.lag>.5||p.gps>4)}
 inTower(x,y){if(!this.cfg.towers)return;return this.W.towers.find(t=>(t.x-x)**2+(t.y-y)**2<t.r*t.r)}
 blocks(h,e){return h.shut&&(h.e===e.id||(h.both&&h.rev===e.id))}
 // speed this car aims for. Priority cars may go 25% over the limit.
 bubble(c){return this.cars.filter(o=>o!==c&&!o.parked&&this.link(c,o))}
 want(c,e){return Math.min(e.v*((c.eff||this.cfg).speed||1)*(c.prio?1.25:1),c.k.vmax*KMH)}
 left(c){let L=this.W.edges[c.e].L-c.s;for(let i=c.i+1;i<c.r.length;i++)L+=this.W.edges[c.r[i]].L;return L} // metres to go
 // cheapest place to fit in before the next stop: detour time, plus expected wait at a full charger
 bestStop(c,list,charge){const{W}=this,o={vmax:c.k.vmax*KMH,bad:e=>this.haz.some(h=>c.know.has(h.id)&&this.blocks(h,e))},from=W.edges[c.e].b;let b=null,m=1e18;const p=this.pos(c),tw=this.inTower(p.x,p.y);
  if(charge){ // the few chargers that are closest to the way
   const z=W.nodes[c.stops[0]],D=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),far=Math.min(15000,c.bat*this.cfg.range*800);
   list=list.map(s=>({s,a:D(W.nodes[s.node],p),t:D(W.nodes[s.node],p)+D(W.nodes[s.node],z)})).filter(x=>x.a<far).sort((x,y)=>x.t-y.t).slice(0,10).map(x=>x.s)}
  for(const s of list){const x=path(W,from,s.node,o);if(!x)continue;const a=measure(W,x,o.vmax);
   if(charge&&a.L>c.bat*this.cfg.range*900)continue;const y=path(W,s.node,c.stops[0],o);if(!y)continue;
   const t=a.t+measure(W,y,o.vmax).t+(charge&&tw?Math.max(0,this.busy(s)-s.bays+1)*50:0);if(t<m)m=t,b=s}return b}
 busy(s){return this.cars.filter(c=>c.stops[0]===s.node&&c.charge).length}
 addStop(c,node,opt={}){const old=c.stops.slice();c.stops=[node,...c.stops];if(opt.charge)c.charge=true;c.hold=false;if(this.reroute(c))return true;c.stops=old;if(opt.charge)c.charge=false;return false}
 battery(c){ // checked once a second
  if(c.dead||c.parked)return;const need=this.left(c)*1.1+1000,have=c.bat*this.cfg.range*1000;
  if(this.cfg.autoCharge&&!c.charge&&have<need&&c.bat<.5&&this.t>(c.tryAt||0)&&!c.human&&!c.man){c.need2=need/(this.cfg.range*1000)+.08;c.tryAt=this.t+20;const s=this.bestStop(c,this.W.stations,true);
   if(s&&this.addStop(c,s.node,{charge:true})&&c.mine)this.log('Battery will not last the trip. Added a stop at '+s.name+(this.busy(s)>s.bays?', which has a queue.':', which has a free bay.'),'route')}
  if(c.bat<=0){c.dead=true;this.st.flat++;if(c.mine)this.log('Battery is flat. Your car stopped and warned every car behind it.','bad')}}
 crash(a,b,where){this.st.crash++;const mine=a.mine||b.mine;for(const c of[a,b]){if(c.dead)continue;c.dead=true;c.v=0;c.hit=true;c.towAt=c.mine?0:this.t+120}
  const w=this.pos(a);this.crashes.push({t:this.t,x:w.x,y:w.y,mine});this.log(mine?'Crash. You and car '+(a.mine?b.id:a.id)+' '+where:'Two cars '+where,mine?'bad':'net')}
 rescue(c){if(c.hit){c.hit=false;c.dead=false;if(c.deadH){this.clearHazard(c.deadH);c.deadH=null}c.safe=this.t+15;return}
c.bat=.25;c.dead=false;if(c.deadH){this.clearHazard(c.deadH);c.deadH=null}c.tryAt=0}
 addHazard(eid,s,kind){const e=this.W.edges[eid],shut=kind==='close'||e.lanes<2;
  const h={id:this.nid++,e:eid,rev:e.rev,s:Math.max(12,Math.min(e.L-12,s)),kind,shut,both:kind==='close'&&e.rev>=0,told:kind==='close',lane:0};
  h.x=this.W.nodes[e.a].x+e.dx*h.s;h.y=this.W.nodes[e.a].y+e.dy*h.s;this.haz.push(h);return h}
 clearHazard(h){this.haz=this.haz.filter(x=>x!==h)}
 // is this vehicle driven by a person with no radio? Never the user's own
 isHuman(c){return!c.mine&&(this.cfg.manual.includes(c.kind)||hash(c.id,77)<this.cfg.humans)}
 spawn(kind,route,stops,mine){const c={id:this.nid,half:kind==='bike'?this.nid++%2:(this.nid++,-1),kind,k:VEH[kind],e:route[0],r:route,i:0,s:VEH[kind].len+1,v:0,lane:0,lat:0,cool:0,wait:0,stops,know:new Set(),cl:new Set(),x:0,y:0,mine,still:0,t0:this.t,bat:mine?1:.35+.65*this.R(),dist:0,dwell:0,acc:0,err:(hash(this.nid,91)+hash(this.nid,92)+hash(this.nid,93)-1.5)*2,T:this.cfg.headway,chk:this.R()*30,yieldTo:null};if(this.isHuman(c))c.human=true;if(!mine&&hash(c.id,78)<this.cfg.rush)c.prio=true;this.cars.push(c);const p=this.pos(c);c.x=p.x;c.y=p.y;return c}
 startTrip(kind,route,stops){this.endTrip();const e0=this.W.edges[route[0]];for(const o of this.cars.slice())if(o.e===e0.id&&o.s<60)this.leave(o);this.me=this.spawn(kind,route.slice(),stops.slice(),true);this.gaps0={won:0,lost:0};return this.me}
 leave(c){if(c.m>=0)this.meso.finish(c.m);this.drop(c)}
 // The route of a queue-engine car comes from its own routing table, a few roads at a time.
 extend(c){const E=this.W.edges;while(!c.fin&&c.r.length-c.i<6){const last=c.r[c.r.length-1];if(!this.active.has(last))break;const k=this.meso.nextEdge(c.m,E[last].b);if(k<0){c.fin=true;break}c.r.push(k)}if(c.i>40){c.r=c.r.slice(c.i-8);c.i=8}}
 full(k){return this.meso.isFull(k)||this.meso.closed[k]}
 endTrip(){if(this.me){this.drop(this.me);this.me=null}}
 unclaim(c){for(const n of c.cl)n.claims.delete(c);c.cl.clear()}
 drop(c){if(c.deadH)this.clearHazard(c.deadH);const i=this.cars.indexOf(c);if(i>=0)this.cars.splice(i,1);this.unclaim(c);if(this.risks.length)this.risks=this.risks.filter(k=>k.a!==c&&k.b!==c)}
 // two motorcycles fit side by side in one lane: each keeps to its own half and ignores bikes in the other half
 beside(a,b){return a.half>=0&&b.half>=0&&a.half!==b.half}
 lead(c,lane){ // nearest thing ahead in that lane, following the car's own route
  const{edges}=this.W,e=edges[c.e],R=Math.max(SIGHT,(c.eff||this.cfg).hear);
  for(const o of e.q[lane])if(o!==c&&o.s>c.s&&!this.beside(c,o)&&this.knows(c,o,o.s-c.s)){const g=o.s-o.k.len-c.s;
   // a long vehicle that has just entered the next road can still hang back over the junction, nearer than the one in front
   const left=e.L-c.s,f=left<60&&edges[c.r[c.i+1]];if(f&&this.active.has(f.id)&&!this.atStop(c)){const z=f.q[Math.min(lane,f.lanes-1)][0];if(z&&z!==c&&z.s<z.k.len+4&&!this.beside(c,z)&&this.knows(c,z,left+z.s)){const h=left+z.s-z.k.len;if(h<g)return{gap:h,v:z.v,o:z}}}
   return{gap:g,v:o.v,o}}
  if(this.atStop(c))return null;let d=e.L-c.s,l=lane;
  for(let j=c.i+1;j<c.r.length&&d<R;j++){const f=edges[c.r[j]];if(!this.active.has(f.id))return j===c.i+1&&this.full(f.id)?{gap:d-1,v:0,o:{id:0,v:0,k:{len:0}}}:null;l=Math.min(l,f.lanes-1);for(const o of f.q[l]){if(d+o.s>R+20)break;if(o!==c&&!this.beside(c,o)&&this.knows(c,o,d+o.s))return{gap:d+o.s-o.k.len,v:o.v,o}}d+=f.L}
  return null}
 otherHalf(c,b){const E=this.W.edges;let d=-c.s,l=c.lane;for(let j=c.i;j<c.r.length&&d<SIGHT;j++){const f=E[c.r[j]];if(!this.active.has(f.id))return null;l=Math.min(l,f.lanes-1);for(const o of f.q[l]){if(o===c||o===b||j===c.i&&o.s<=c.s||o.half===b.half)continue;return this.knows(c,o,d+o.s)?{gap:d+o.s-o.k.len,v:o.v}:null}if(j===c.i&&this.atStop(c))return null;d+=f.L}return null}
 knows(c,o,d){const p=c.eff||this.cfg;if(o.haz)return d<Math.max(SIGHT,c.human?0:p.hear);if((c.human||p.cameras)&&d<SIGHT)return true;return this.link(c,o)}
 atStop(c){return!c.man&&c.stops.length&&this.W.edges[c.e].b===c.stops[0]}
 idm(c,v0,gap,vl){const a=c.k.a,b=this.cfg.wet?1.8:2.5,T=c.human?this.cfg.wet?2.2:1.6:c.T,s=(c.half>=0?1.5:3)+Math.max(0,c.v*T+c.v*(c.v-vl)/(2*Math.sqrt(a*b)));return a*(1-(c.v/v0)**4-(s/Math.max(gap,.3))**2)}
 crosses(n,p,q){if(p.i===q.i)return p.o===q.o&&p.l!==q.l&&p.ol===q.ol;if(p.o===q.o){const E=this.W.edges,a=E[p.i],b=E[q.i];return p.ol===q.ol||a.dx*b.dx+a.dy*b.dy<.7} // side by side into their own lanes: no conflict
 
  const E=this.W.edges,ang=(k,out)=>{const e=E[k],s=out?1:-1;return Math.atan2(e.dy*s,e.dx*s)+(out?-.12:.12)};
  const a=ang(p.i),m=x=>((x-a)%6.28319+6.28319)%6.28319,b=m(ang(p.o,1)),x=m(ang(q.i)),y=m(ang(q.o,1));return(x<b)!==(y<b)}
 reroute(c,why){const{W}=this,e=W.edges[c.e];if(c.m>=0){let keep=1;while(c.r[c.i+keep]!==undefined&&W.nodes[W.edges[c.r[c.i+keep-1]].b].claims.has(c))keep++;c.r=c.r.slice(c.i,c.i+keep);c.i=0;c.fin=false;this.extend(c);return true}
  const known=x=>this.haz.some(h=>c.know.has(h.id)&&this.blocks(h,x));
  const pen=x=>(1+(c.mine?0:this.cfg.spread*hash(c.id,x.id>>1)))*(1+(this.cfg.towers&&!c.human?1.5*Math.min(1,(x.nd||0)*14/(x.L*x.lanes)):0))*(this.live?this.live(x):1);
  // a car that already agreed its way through the next junction keeps that promise
  const nx=[];while(c.r[c.i+1+nx.length]!==undefined&&W.nodes[W.edges[nx.length?nx[nx.length-1]:c.e].b].claims.has(c))nx.push(c.r[c.i+1+nx.length]);const from=nx.length?W.edges[nx[nx.length-1]].b:e.b;
  const o={vmax:c.k.vmax*KMH,pen,bad:known,ban:(nx.length?W.edges[nx[nx.length-1]]:e).rev},r=chain(W,[from,...c.stops],o)||chain(W,[from,...c.stops],{...o,ban:-1});
  if(!r)return false;c.r=[c.e,...nx,...r];c.i=0;this.st.reroutes++;if(c.mine&&why)this.log(why,'route');return true}
 hear(c){ // hazards: heard from cars or seen within 300 m, or from a tower
  const p=this.pos(c),tw=c.human?null:this.inTower(p.x,p.y),pc=c.eff||this.cfg,far=c.human?SIGHT:Math.max(pc.cameras?SIGHT:0,pc.hear);
  for(const h of this.haz){if(h.car===c)continue;const close=(h.x-p.x)**2+(h.y-p.y)**2<far*far;
   if(close&&tw&&!h.told){h.told=true;h.via=tw.name}
   if(c.know.has(h.id)||!(close||(tw&&h.told)))continue;c.know.add(h.id);
   const hit=h.shut&&c.r.some((k,i)=>i>=c.i&&this.blocks(h,this.W.edges[k])&&!(i===c.i&&(k===h.e?c.s>h.s:c.s>this.W.edges[k].L-h.s)));
   const src=tw&&h.told&&!close?'The '+tw.name+' tower says':'Cars nearby say';
   if(hit)c.need=src;else if(c.mine)this.log(src+(h.shut?' a road is shut on ':' a lane is blocked on ')+(this.W.edges[h.e].name||'a city street')+(c.r.slice(c.i).includes(h.e)?', on your route. Your car will move over.':'. It is not on your route.'),'net')}
  if(c.man)c.need=null;
  if(c.need){const e=this.W.edges[c.e],onIt=this.haz.find(h=>c.know.has(h.id)&&this.blocks(h,e)&&(h.e===c.e?h.s:e.L-h.s)>c.s);
   if(onIt)c.uturn=true;else if(c.uturn&&!this.haz.some(h=>c.know.has(h.id)&&this.blocks(h,e))){c.uturn=false;c.need=null}
   else if(this.reroute(c,c.need+' a road on your route is shut. Your car picked another way.')){c.need=null;c.hold=false}
   else{if(!c.hold&&c.mine)this.log('No open road reaches your destination. Waiting for one to open.','route');c.hold=true}}
  }
 step(dt){if(dt>STEP+1e-9){const n=Math.ceil(dt/STEP-1e-9);for(let i=0;i<n;i++)this.step(dt/n);return}
  const{W}=this,E=W.edges;this.t+=dt;this.dt=dt; // INFRA
  const A=[];for(const k of this.active)A.push(E[k]);
  for(const e of A){e.n=0;for(let l=0;l<e.lanes;l++)(e.q[l]||=[]).length=0}
  for(const c of this.cars)if(!c.parked){const e=E[c.e];e.q[c.lane].push(c);e.n++}
  for(const h of this.haz){const put=(id,s)=>{if(!this.active.has(id))return;const e=E[id];for(let l=0;l<e.lanes;l++)if(h.shut||l===h.lane)e.q[l].push({s:s+4,v:0,k:{len:8},haz:h})};put(h.e,h.s);if(h.both)put(h.rev,E[h.rev].L-h.s)}
  for(const e of A)for(const q of e.q)if(q.length>1)q.sort((a,b)=>a.s-b.s);
  if(this.t>=(this.nextInfo||0)){this.nextInfo=this.t+this.cfg.delay;for(const e of A)e.nd=e.n}
  for(const c of this.cars)if(c.m>=0)this.extend(c);
  const tick=Math.floor(this.t)!==Math.floor(this.t-dt);if(tick)for(const c of this.cars.slice()){this.hear(c);if(c.mine)this.battery(c)}
  if((this.cfg.check||this.cfg.fallback)&&(this.cfg.cameras||this.scoped)&&(this.cfg.junction!=='signals'||this.scoped)&&Math.floor(this.t)!==Math.floor(this.t-dt))for(const c of this.cars){const pf=c.eff||this.cfg;if(c.human||c.parked||!pf.cameras)continue;if(this.cfg.fallback&&pf.loss&&!this.fresh(c,{id:9e5},pf,pf,6))c.doubt=Math.max(c.doubt||0,this.t+10); // not even the roadside beacon is heard: silence is never a green light
   const q=E[c.e].q[c.lane],i=q.indexOf(c),o=q[i+1],b=q[i-1];
    for(const k of[o,b])if(k&&!k.haz&&k.id&&Math.abs(k.s-c.s)<60&&!this.link(c,k)&&(!this.cfg.fallback||k.human||!this.fresh(c,k,c.eff||this.cfg,k.eff||this.cfg,6)||(c.eff||this.cfg).hear<60)){c.doubt=this.t+(this.cfg.fallback?60:15);break}}
  this.lanes(dt);this.junctions(dt);
  const gone=[];
  for(const c of this.cars){const e=E[c.e];
   if(c.parked){ // off the road at a stop
    c.dwell+=dt;let ok=c.dwell>(c.stay||15);
    if(c.charge){const s=this.W.stations.find(s=>s.node===c.stops[0]),inBay=this.cars.filter(o=>o.parked&&o.charge&&o.stops[0]===s.node&&o.pt<c.pt).length<s.bays;if(inBay)c.bat=Math.min(1,c.bat+dt/100);ok=c.bat>=Math.min(1,Math.max(.8,c.need2||0));c.queue=!inBay}
    if(ok&&e.q.every(q=>q.every(o=>o.s<e.L-45||o.haz))){c.parked=false;if(c.charge){this.st.charged++;c.charge=false}c.dwell=0;c.stay=0;c.stops.shift();c.s=e.L-.5;c.v=0;this.reroute(c);if(c.mine)this.log('Back on the road.','route');e.q[c.lane].push(c)}
    continue}
   c.bat-=c.v*dt*(.6+.4*(c.v/22)**2)/(this.cfg.range*1000);
   if(c.dead&&c.v<.1&&!c.deadH){c.deadH=this.addHazard(c.e,c.s,c.hit?'crash':'flat');c.deadH.lane=c.lane;c.deadH.car=c;if(!c.mine)c.towAt=this.t+180}
   if(c.dead&&c.towAt&&this.t>c.towAt){if(c.hit){gone.push(c);this.st.done--;continue}this.rescue(c);c.towAt=0}
   let v0=this.want(c,e),a=this.idm(c,v0,1e6,0);
   const L=this.lead(c,c.lane);
   // follow closely only while the car in front is heard; when it goes quiet, open the gap again, smoothly
   const net=!!L&&!c.human&&!L.o.haz&&L.o.x!==undefined&&this.link(c,L.o),cf=c.eff||this.cfg,lag=net?Math.max(cf.lag,(L.o.eff||this.cfg).lag):0,T1=net?cf.fallback?Math.max(cf.headway,Math.min(cf.alone,cf.headway+lag)):cf.headway:cf.alone,eye=cf.fallback&&cf.cameras&&L&&L.gap<SIGHT;c.T+=Math.max(-.1*dt,Math.min(.25*dt,T1-c.T));
   if(L){a=Math.min(a,this.idm(c,v0,L.gap,net&&lag&&!eye?Math.max(0,L.v-L.o.acc*lag):L.v));if(net&&L.o.acc<-1&&(!lag||L.o.accAt<this.t-lag)&&L.gap<c.v*2+5&&c.v>=L.v-1)a=Math.min(a,L.o.acc);
    else if(net&&!lag&&cf.together&&L.o.acc>.3&&c.v<=L.v+.3&&c.v<12&&L.gap>(c.half>=0?1.2:2.4)+.35*c.v)a=Math.max(a,Math.min(c.k.a,L.o.acc*.95))} // pull away together with the car in front
   // look past the one in front: it may turn off, and then the end of the queue on my own road is what matters
   if(L&&L.o.e===c.e&&e.L-c.s<80&&!this.atStop(c)){const f=E[c.r[c.i+1]];if(f&&this.active.has(f.id)){const l=Math.min(c.lane,f.lanes-1),d=e.L-c.s;for(const z of f.q[l]){if(z===c||z===L.o||this.beside(c,z))continue;if(this.knows(c,z,d+z.s))a=Math.min(a,this.idm(c,v0,d+z.s-z.k.len,z.v));break}}}
   // two motorcycles share a lane: a wider vehicle behind one of them must also mind the one in the other half
   if(L&&c.half<0&&L.o.half>=0){const o=this.otherHalf(c,L.o);if(o)a=Math.min(a,this.idm(c,v0,o.gap,o.v))}
   if(c.yieldTo){const g=c.yieldTo.s-c.yieldTo.k.len-c.s;if(c.yieldTo.e===c.e&&c.yieldTo.lane!==c.lane&&g>0)a=Math.min(a,Math.max(-2.5,this.idm(c,v0,g,c.yieldTo.v)));c.yieldTo=null}
   if(c.fol){const f=this.idm(c,v0,c.fol.gap,c.fol.v);a=Math.min(a,e.L-c.s-W.nodes[e.b].sb>c.v*c.v/5+10?Math.max(-2,f):f)}
   const end=e.L-c.s,stop=this.atStop(c),nx=E[c.r[c.i+1]];
   if(c.halt||(stop&&(c.mine||c.stops.length>1)))a=Math.min(a,this.idm(c,v0,c.halt&&nx?(end>W.nodes[e.b].sb-2?end-W.nodes[e.b].sb+(c.half>=0?1.5:3):.3):end+1.5,0)); // hold at the line
   if(c.stopAt)a=Math.min(a,this.idm(c,v0,c.stopAt+(c.half>=0?1.5:3),0));
   if(nx&&!stop){const dot=e.dx*nx.dx+e.dy*nx.dy,vt=dot>.9?nx.v:dot>.5?9:dot>-.5?6:3.5,lim=Math.sqrt(vt*vt+2*2*Math.max(0,end-2));if(c.v>lim)a=Math.min(a,-Math.min(4,(c.v-lim)*2+1))}
   const jn=W.nodes[e.b].eff||this.cfg;if(jn.junction==='box'&&!c.human&&nx&&!stop&&W.nodes[e.b].deg>2&&!W.nodes[e.b].kind&&!W.nodes[e.b].claims.has(c)){const h=Math.max(20,cf.hear),lim=Math.sqrt(4*(h-14)+4*Math.max(0,end-h)); // slow enough to stop once the box is in range
    if(c.v>lim)a=Math.min(a,-Math.min(3.5,(c.v-lim)*2+.5))}
   // radio in doubt: come to the junction slowly enough to look first
   if(jn.check&&!W.nodes[e.b].kind&&jn.junction!=='signals'&&!(jn.fallback&&W.nodes[e.b].sig)&&(jn.fallback?this.poor(c)&&!c.human:c.doubt>this.t)&&nx&&!stop&&W.nodes[e.b].deg>2){const sb=W.nodes[e.b].sb,lim=Math.sqrt(9+2*2.2*Math.max(0,end-sb-3));if(end>sb-1&&c.v>lim)a=Math.min(a,-Math.min(3.5,(c.v-lim)*2+.5))}
   if(c.uturn||c.hold||c.dead)a=Math.min(a,-2.5);if(c.ease&&c.v>3)a=Math.min(a,-3);
   if(c.pd!==undefined)a=Math.min(a,this.idm(c,v0,Math.max(.3,c.pd+(c.half>=0?1.5:3)),0)); // people crossing ahead
   if(c.man&&this.drive&&!c.dead)a=this.drive(c,a,L); // a person is driving this one
   c.acc=Math.max(cf.aeb||c.man?-8:this.cfg.wet?-3.2:-4,a);if(c.acc<-1){if(!c.hardOn){c.hardOn=true;c.accAt=this.t}}else c.hardOn=false;c.v=Math.max(0,c.v+c.acc*dt);c.s+=c.v*dt;c.dist+=c.v*dt;c.lat+=Math.max(-dt/1.6,Math.min(dt/1.6,c.lane-c.lat));if(c.cool>0)c.cool-=dt;
   c.still=c.v<.3?c.still+dt:0;
   if(c.uturn&&c.v<1&&e.rev>=0&&this.active.has(e.rev)){const r=E[e.rev],s=e.L-c.s+c.k.len;if(s<r.L-1&&r.q[r.lanes-1].every(o=>o.s-o.k.len>s+4||o.s<s-c.k.len-6-o.v*o.v/4-o.v||!this.knows(c,o,Math.abs(o.s-s)))){
     const old=[c.e,c.s,c.lane,c.r,c.i];c.e=r.id;c.s=s;c.lane=c.lat=r.lanes-1;c.r=[r.id];c.i=0;c.uturn=false;r.q[c.lane].push(c);r.q[c.lane].sort((a,b)=>a.s-b.s);
     if(this.reroute(c,c.need+' this road is shut ahead. Your car turned around.'))c.need=null;else c.hold=true;continue}}
   if(stop&&(c.mine||c.stops.length>1)&&end<4&&c.v<.6){
     if(c.stops.length===1){c.arrived=true;gone.push(c);continue}
     c.parked=true;c.pt=this.t;c.dwell=0;c.v=0;this.unclaim(c);const q=e.q[c.lane],k=q.indexOf(c);if(k>=0)q.splice(k,1);
     if(c.mine)this.log(c.charge?'Pulled in to charge.':'Pulled over at a stop. The road behind stays clear.','route');continue}
   while(c.s>=E[c.e].L){const len=E[c.e].L;
    if(this.atStop(c)&&c.stops.length===1&&!c.mine){gone.push(c);break}
    if(c.r[c.i+1]===undefined){if(c.fin){gone.push(c);break}c.s=len-.1;c.v=0;break}
    if(c.m>=0&&!this.active.has(c.r[c.i+1])){const k=c.r[c.i+1];const nn=W.nodes[E[c.e].b],go=c.v>.2&&(nn.claims.has(c)||nn.deg<3); // it was promised room and is already rolling in
     if(this.meso.inject(c.m,k)||((c.edgeWait=(c.edgeWait||0)+dt)>4||go)&&this.takeTurn(c.m,k)||(c.edgeWait>25||go)&&this.squeeze(c.m,k)){c.m=-1;c.out=true;gone.push(c);break}c.s=len-.1;c.v=0;break}
    c.s-=len;c.i++;c.e=c.r[c.i];c.lane=Math.min(c.lane,E[c.e].lanes-1);c.lat=Math.min(c.lat,E[c.e].lanes-1);
    if(E[c.e].bay&&!E[c.r[c.i-1]].bay)this.pickLane(c,E[c.e]); // INFRA
   }
   if(!c.mine&&!c.dead&&c.still>300&&!gone.includes(c)){gone.push(c);this.st.removed++;this.st.done--}
  }
  // did anyone actually hit anyone?
  for(const e of A)for(const q of e.q)for(let i=1;i<q.length;i++){const b=q[i-1];let j=i;while(j<q.length&&j<i+4&&this.beside(b,q[j]))j++;const f=q[j];if(!f||this.beside(b,f)||b.haz||f.haz||b.e!==e.id||f.e!==e.id||b.lane!==f.lane||b.parked||f.parked)continue;
   const g=f.s-f.k.len-b.s;if(g<0&&f.s>=b.s&&!(b.dead&&f.dead)){const dv=b.v-f.v;b.s=Math.max(.1,f.s-f.k.len-.3);if(dv>1.4&&!(f.safe>this.t||b.safe>this.t))this.crash(b,f,'collided on '+(e.name||'a '+TIER[e.t].label.toLowerCase())+'. Nobody braked in time.');else b.v=Math.min(b.v,f.v)}}
  this.risks=this.risks.filter(k=>{if(this.t>k.t||k.a.dead||k.b.dead)return false;const p=this.pos(k.a),q=this.pos(k.b),x=k.a.x-k.b.x,y=k.a.y-k.b.y,u=p.x-q.x-x,v=p.y-q.y-y,f=Math.max(0,Math.min(1,-(x*u+y*v)/(u*u+v*v||1)));const at=o=>Math.hypot(o.x-k.n.x,o.y-k.n.y)<k.n.sb+4; // paths cross only at the junction itself
   if((x+u*f)**2+(y+v*f)**2<((k.a.k.w+k.b.k.w)/2+k.a.k.len+k.b.k.len)**2&&at(p)&&at(q)&&k.a.v+k.b.v>2&&this.touch(k.a,k.b)){this.crash(k.a,k.b,'collided at a junction. '+(k.near?'They crossed too close together.':'They never heard each other.')+'');return false}return true});
  for(const c of this.cars){const p=this.pos(c);c.x=p.x;c.y=p.y}
  for(const c of gone){if(c.out){this.drop(c);continue}if(c.m>=0)this.meso.finish(c.m);this.st.done++;if(c.mine){this.last={t:this.t-c.t0,dist:c.dist};this.me=null;this.onArrive?.(this.last)}this.drop(c)}}
 // INFRA: entering a widened approach, take the lane for the turn (or the emptier one), if there is space beside
 pickLane(c,e){const E=this.W.edges;let i=c.i;while(i+1<c.r.length&&E[c.r[i]].bay&&E[c.r[i+1]].bay)i++;
  const a=E[c.r[i]],b=E[c.r[i+1]],side=b?a.dx*b.dy-a.dy*b.dx:0;
  const on=this.cars.filter(o=>o!==c&&o.e===e.id&&!o.parked), // cars that entered in this same step are not in the lane lists yet
   load=l=>{let t=0;for(const o of on)if(o.lane===l)t+=o.k.len+2;return t},free=l=>!on.some(o=>o.lane===l&&(o.s>=c.s?o.s-o.k.len-c.s<1.5+Math.max(0,c.v-o.v)*1.5:c.s-c.k.len-o.s<1.5+Math.max(0,o.v-c.v)*1.5));
  let best=c.lane;if(side>.5)best=e.lanes-1;else if(side<-.5)best=0;else for(let l=0;l<e.lanes;l++)if(load(l)+8<load(best))best=l;
  if(best!==c.lane&&free(best)){c.lane=c.lat=best;c.cool=5}}
 // Gaps. Each car announces the gap it wants for one second before moving; everyone applies the same tie-break: closest to the gap, then lower ID.
 lanes(dt){const E=this.W.edges,want=[];
  for(const c of this.cars){const e=E[c.e];const was=c.ann;c.ann=null;if(e.lanes<2||c.uturn)continue;
   if(c.parked||c.dead||c.man)continue;const v0=this.want(c,e),L=this.lead(c,c.lane),must=L&&L.o.haz&&!L.o.haz.shut&&L.gap<HEAR;
   if(c.cool>0&&!must)continue;const end=e.L-c.s;if(c.cl.size&&!must){let b=false;for(const n of c.cl){const q=n.claims.get(c);if(q&&this.togo(c,q)>0){b=true;break}}if(b)continue}if((end<30||c.s<c.k.len+25)&&!must)continue;
   if(must&&c.s<c.k.len+40&&this.W.nodes[e.a].inn.some(k=>this.active.has(k)&&E[k].q.some(q=>q.some(o=>!o.haz&&o.v>2&&E[k].L-o.s<60))))continue;
   // before a turn, get into the lane for it: left turns from the kerb (lane 0), right turns from the other side
   const nx=this.W.edges[c.r[c.i+1]],side=nx&&end<250&&this.W.nodes[e.b].deg>2?e.dx*nx.dy-e.dy*nx.dx:0,pref=side>.5?e.lanes-1:side<-.5?0:-1;
   let to=-1;
   if(must)to=c.lane+1<e.lanes?c.lane+1:c.lane-1;
   else if(pref>=0){if(c.lane!==pref)to=c.lane+(pref>c.lane?1:-1)}
   else if(L&&L.gap<Math.max(40,c.v*5)&&L.v<v0*.85&&L.v>1){for(const l of[c.lane+1,c.lane-1])if(l>=0&&l<e.lanes){const M=this.lead(c,l);if(!M||M.gap>L.gap+25||(M.v>L.v+2&&M.gap>15)){to=l;break}}}
   else if(c.lane+1<e.lanes&&!c.prio&&e.q[c.lane].some(o=>o.prio&&o.s<c.s&&c.s-o.s<150&&(this.link(c,o)||c.human&&c.s-o.s<60))){to=c.lane+1;c.gave=true}
   else if(c.lane>0){const M=this.lead(c,c.lane-1);if(!M||(M.gap>120&&!M.o.haz)||(M.gap>60&&M.v>=v0*.97&&!M.o.haz))to=c.lane-1}
   if(to<0)continue;
   let F=null,B=null;for(const o of e.q[to]){if(!this.knows(c,o,Math.abs(o.s-c.s)))continue;if(o.s>=c.s){if(!F)F=o}else B=o}
   const fg=F?F.s-F.k.len-c.s:1e3,bg=B?c.s-c.k.len-B.s:1e3;
   const room=(v,u)=>v>u?(v*v-u*u)/6:0,ok=fg>3+c.v*.5+Math.max(0,c.v-(F?F.v:0))*1.5&&(!F||fg>3+room(c.v,F.v))&&bg>3+(B?B.v*.5+Math.max(0,B.v-c.v)*2:0)&&(!B||bg>3+room(B.v,c.v));
   if(!ok){if(must&&B&&!B.haz&&bg<60&&this.knows(B,c,bg)){B.yieldTo=c}continue}
   const mid=c.prio?c.s:F&&B?(F.s-F.k.len+B.s)/2+c.k.len/2:c.s;c.ann={to,t:was&&was.to===to?was.t+dt:0};want.push({c,to,e:c.e,d:Math.abs(mid-c.s)})}
  want.sort((a,b)=>a.d-b.d||a.c.id-b.c.id);const won=[];
  for(const w of want){const x=won.find(o=>o.e===w.e&&(o.to===w.to)&&Math.abs(o.c.s-w.c.s)<Math.max(o.c.k.len,w.c.k.len)+4+Math.max(o.c.v,w.c.v)*.6+Math.abs(o.c.v-w.c.v)*2.5);
   if(x){if((w.c.eff||this.cfg).tie&&this.knows(w.c,x.c,Math.abs(w.c.s-x.c.s))){this.st.ties++;w.c.cool=2;w.c.ann=null;
     if(w.c.mine){this.gaps0.lost++;this.log('Car '+x.c.id+' wanted the same gap and was closer. You let it go first.','gap')}else if(x.c.mine){this.gaps0.won++;this.log('Car '+w.c.id+' wanted the same gap. You were closer, so you went first.','gap')}continue}
    if(w.c.ann.t>=1&&x.c.ann.t>=1){this.st.unsafe++;if(w.c.mine||x.c.mine)this.log('Unsafe: you and car '+(w.c.mine?x.c.id:w.c.id)+' moved into the same gap.','bad')}}
   won.push(w)}
  for(const{c,to,e}of won){if(c.ann.t<(c.human?.4:1))continue;c.ann=null;const q=E[e].q;q[c.lane].splice(q[c.lane].indexOf(c),1);c.lane=to;for(const n of c.cl){const q=n.claims.get(c);if(!q||this.togo(c,q)>0){n.claims.delete(c);c.cl.delete(n)}}q[to].push(c);q[to].sort((a,b)=>a.s-b.s);c.cool=5;this.st.gaps++;if(c.gave){c.gave=false;this.st.yields++}if(c.mine&&to>0)this.log('Told the cars behind you, then moved out to pass.','gap')}}
 // INFRA: traffic on a ring goes first. A car wishing to enter waits at the line until the next car going round is far enough
 // away (in seconds), there is room ahead, and the ring is not nearly full (so it can always empty). Needs eyes, not radio.
 giveWay(c,n,e){const E=this.W.edges,d=e.L-c.s;
  if(e.ring){ // on the ring: go, but drop behind a car that has already started to come in
   for(const k of n.in_){if(k.go!==n||E[k.e].b!==n.id){n.in_.delete(k);continue}const dk=E[k.e].L-k.s;if(dk<d&&(k.v>1||dk<2)){const g=d-dk-k.k.len;if(!c.fol||g<c.fol.gap)c.fol={gap:Math.max(.3,g),v:k.v}}}
   return}
  if(c.go===n){if(c.v>.5||d<2){n.in_.add(c);return}c.go=null;n.in_.delete(c)} // standing still: think again
  if(d>c.v*c.v/5+n.sb+10)return;
  if(this.entryClear(c,n,d)){c.go=n;n.in_.add(c);c.wait=0}else{c.halt=true;if(d<n.sb+20)c.wait+=this.dt}}
 entryClear(c,n,d){const E=this.W.edges,cf=n.eff||this.cfg,net=!c.human&&cf.junction==='agree'&&!this.poor(c),G=cf.ringGap[c.human?0:net?2:1],mine=reach(Math.max(0,d),c.v,c.k.a*.75,6);
  const L=this.lead(c,c.lane);if(L&&L.v<1&&L.gap<d+c.k.len+3)return false; // no room past the entry
  const R=this.W.rings[E[c.r[c.i+1]].ring-1];
  if(R){let used=c.k.len+2;for(const m of R.nodes)for(const o of m.in_)if(o.go===m&&o!==c&&E[o.e].b===m.id)used+=o.half>=0?(o.k.len+2)/2:o.k.len+2;for(const k of R.edges)for(const q of E[k].q||[])for(const o of q)if(!o.haz)used+=o.half>=0?(o.k.len+2)/2:o.k.len+2;if(used>R.len*.5)return false}
  // walk back round the ring from this point
  const path=[];let node=n,D=0;
  while(D<70){const k=node.inn.find(k=>E[k].ring&&this.active.has(k));if(k===undefined)break;const f=E[k];path.unshift(k);
   for(const q of f.q)for(const o of q){if(o===c||o.haz)continue;const dist=D+f.L-o.s;let on=true;for(let j=1;j<path.length;j++)if(o.r[o.i+j]!==path[j]){on=false;break} // it leaves before reaching us: its indicator says so
    if(on&&(dist<o.k.len+3||dist/Math.max(o.v,3)<mine*.5+G))return false}
   D+=f.L;node=this.W.nodes[f.a];
   if(node!==n)for(const o of node.in_)if(o.go===node&&o!==c&&E[o.e].b===node.id){const dist=D+E[o.e].L-o.s;if(dist/Math.max(o.v,4)<mine*.5+G)return false}}
  return true}
 hearsBox(c,n,d){const p=c.eff||this.cfg,l=p.loss;return d<=p.hear&&!(l&&hash(c.id*131+Math.floor(this.t),n.id+9e5)<l)}
 // Junctions. Cars settle the crossing order among themselves, from what they hear:
 //  1. A car nearing a junction BOOKS its way through. Crossing paths need separate time slots; a booked car gives its slot up if
 //     it can still stop and an earlier booking it can hear now overlaps, or if it has stopped short of the junction.
 //  2. Paths that only MEET (ramp, lane drop, two turns into one road) need no slot: the later car follows the earlier one as if it
 //     were already in front of it (zipper), and a car that has been kept waiting goes before one that has not.
 //  3. When cars have had to wait, one road and the road facing it take a TURN together, so queues leave as platoons. The turn ends
 //     when no more of its cars are coming, or after TURN seconds if others are waiting. Then the longest waiter's road goes.
 //  4. Whatever was booked, nobody drives into a junction while a crossing car it can hear is still inside.
 // Where movement p runs within 3.5 m of movement q, in metres along p (0 = the junction node, negative = before it). Null: never.
 // It comes from the map and lane positions alone, so every car works out the same answer.
 zone(n,p,q){const key=p.i+','+p.l+','+p.o+','+p.ol+','+q.i+','+q.l+','+q.o+','+q.ol;let z=n.zones.get(key);if(z!==undefined)return z;
  const E=this.W.edges,line=m=>{const out=[],h=n.sb+2,side=(k,lane,u)=>{const e=E[k],lat=e.rev<0?((e.lanes-1)/2-lane)*3.5+((u<0?e.o1:e.o0)||0):(e.lanes-1-lane+.5)*3.5;return[e.dx*u+e.dy*lat,e.dy*u-e.dx*lat]};
    for(let u=-h;u<0;u+=.5)out.push([u,...side(m.i,m.l,u)]);const a=side(m.i,m.l,0),b=side(m.o,m.ol,0);for(let f=0;f<=1;f+=.1)out.push([0,a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f]);for(let u=.5;u<=h;u+=.5)out.push([u,...side(m.o,m.ol,u)]);return out};
  const other=line(q);z=null;for(const[u,x,y]of line(p))if(other.some(o=>(o[1]-x)**2+(o[2]-y)**2<12.25)){if(!z)z=[u,u];else{z[0]=Math.min(z[0],u);z[1]=Math.max(z[1],u)}}
  n.zones.set(key,z);return z}
 // When car c, on movement m, is in the stretch z that it shares with another movement: [enters, leaves], seconds from now.
 slot(c,m,z,seen=true){const E=this.W.edges,err=seen&&this.cfg.fallback&&(c.eff||this.cfg).cameras?0:c.err*(c.eff||this.cfg).gps,e=E[m.i],f=E[m.o],dot=e.dx*f.dx+e.dy*f.dy,vt=dot>.9?Math.min(e.v,f.v):dot>.5?9:dot>-.5?6:3.5,a=c.k.a*.75;
  const w=this.togo(c,m);if(w<=0){const x=z[1]+c.k.len+1+w-err;return x<=0?[0,0]:[0,c.still>1?99:reach(x,Math.max(c.v,1.5),a,vt)]}
  const d=w-err;return[reach(d+z[0]-1,c.v,a,vt),c.still>4&&d<-z[0]?99:reach(d+z[1]+c.k.len+1,c.v,a,vt)]}
 // metres car k still has to go to the junction of its booking q; negative = it is already past it
 togo(k,q){const E=this.W.edges;if(k.e===q.i)return E[k.e].L-k.s;if(k.e===q.o)return-k.s;const r=k.r;let d=E[k.e].L-k.s;for(let j=k.i+1;j<k.i+7&&j<r.length;j++){d+=E[r[j]].L;if(r[j]===q.i)return d}
  d=-k.s;for(let j=k.i-1;j>=0&&j>k.i-9;j--){d-=E[r[j]].L;if(r[j]===q.o)return d}return-999}
 meets(p,q){return p.o===q.o&&p.ol===q.ol}
 sameRoad(i,j){const E=this.W.edges;return i===j||E[i].dx*E[j].dx+E[i].dy*E[j].dy<-.7} // the same road, or the one facing it
 overlaps(n,c,m,k,q){const y=this.zone(n,m,q),z=this.zone(n,q,m);if(!y||!z)return false;const a=this.slot(c,m,y),b=this.slot(k,q,z,this.sees(c,k,n)),g=.5+this.pad(c,k,n);return a[0]<b[1]+g&&b[0]<a[1]+g}
 inside(n,m,k,q){const z=this.zone(n,q,m);if(!z)return false;const u=-this.togo(k,q);return u>z[0]&&u<z[1]+k.k.len}
 // the road it wants has had no room for 45 s: take another way out, as a driver would (this is what undoes a ring of full roads)
 detour(c,n){if(c.mine||!(c.m>=0))return;const E=this.W.edges,e=E[c.e],was=c.r[c.i+1];
  for(const k of n.out){const f=E[k];if(k===was||k===e.rev)continue;const on=this.active.has(k),z=on?f.q[Math.min(c.lane,f.lanes-1)][0]:null;if(on?z&&z.s-z.k.len<c.k.len+n.sb+2:this.full(k))continue;
   c.r=[c.e,k];c.i=0;c.fin=false;c.still=0;this.extend(c);this.st.detours++;return}}
 sees(c,k,n){if(!(c.eff||this.cfg).cameras&&!c.human)return false;const E=this.W.edges,d=E[c.e].b===n.id?E[c.e].L-c.s:0;const u=E[k.e].b===n.id?E[k.e].L-k.s:0;if(this.cfg.fallback&&E[c.e].b===n.id&&E[k.e].b===n.id&&Math.abs(E[c.e].dx*E[k.e].dx+E[c.e].dy*E[k.e].dy)>.7)return d+u<SIGHT*1.5;if(d>60)return false;return u<(d<n.sb+6?SIGHT:n.sb+8)}
 // at an oddly angled junction the lights can show green to two roads that cross: look from the line there too
 skew(n,i){n.sk||=new Map();let v=n.sk.get(i);if(v===undefined){const E=this.W.edges,a=E[i],x=e=>Math.abs(e.dx)>Math.abs(e.dy);v=n.inn.some(k=>x(E[k])===x(a)&&Math.abs(a.dx*E[k].dx+a.dy*E[k].dy)<.7);n.sk.set(i,v)}return v}
 // smart lights: keep green while cars keep coming, 8 to 60 s, then 4 s of red for all
 smart(n){const g=n.sg||(n.sg={ax:0,at:this.t,go:this.t});if(g.tick===this.t)return;g.tick=this.t;const near=[0,0],q=[0,0];for(const i of n.inn){const e=this.W.edges[i],ax=Math.abs(e.dx)>Math.abs(e.dy)?0:1;for(const l of e.q)for(const c of l){const d=e.L-c.s-n.sb;if(d<0)continue;if(d<30)near[ax]++;if(d<90)q[ax]++}}
  const on=this.t-g.at;if(q[1-g.ax]&&on>12&&(!near[g.ax]||on>64||on>24&&q[1-g.ax]>2*q[g.ax])){g.ax=1-g.ax;g.at=this.t;g.go=this.t+4}}
 red(n,i){if(this.cfg.smart&&n.sg){const e=this.W.edges[i],ax=Math.abs(e.dx)>Math.abs(e.dy)?0:1;return n.sg.ax!==ax||this.t<n.sg.go}const e=this.W.edges[i],C=(n.eff||this.cfg).cycle,H=C/2,ph=(this.t+n.id*7)%C,ax=Math.abs(e.dx)>Math.abs(e.dy)?0:H;return ph<ax||ph>ax+H-4}
 release(n,c){n.claims.delete(c);c.cl.delete(n);if(this.risks.length)this.risks=this.risks.filter(k=>!k.near||k.a!==c&&k.b!==c)}
 // One car, one junction: check the booking it has, or ask for one. True: it may look at the junction after this one too.
 book(c,n,i,o,lane,d,first,ask,unheard,J){const E=this.W.edges,canStop=d-n.sb>c.v*c.v/7,q=n.claims.get(c),hold=()=>{if(first)c.halt=true;else c.stopAt=c.stopAt?Math.min(c.stopAt,d-n.sb):Math.max(.3,d-n.sb)};
   if(q){ // check my booking again
    if(q.i!==i||q.o!==o||q.l!==lane||(d>n.sb+.5&&c.still>3)||(canStop&&J(n).junction==='agree'&&n.sig&&n.back>this.t&&this.red(n,q.i)))this.release(n,c);
    else{let before=true;for(const[k,p]of n.claims){if(k===c){before=false;continue}
       if(!this.crosses(n,q,p)||unheard(c,q,k,p,n,n.near))continue;
       if(this.meets(q,p)){const dk=this.togo(k,p);if(dk>0&&(before?dk<d+c.k.len+1:dk<d-k.k.len-1)){const g=d-dk-k.k.len;if(!c.fol||g<c.fol.gap)c.fol={gap:g,v:k.v}}continue} // side by side, whoever booked first goes in front; clearly apart, whoever is nearer
       if(canStop&&(before||this.togo(k,p)>0&&this.togo(k,p)-n.sb<=k.v*k.v/7)&&this.overlaps(n,c,q,k,p)){this.release(n,c);break} // the one that can still stop gives way
       if(!canStop){const y=this.zone(n,q,p),z=y&&this.zone(n,p,q);if(z){const a=this.slot(c,q,y),b=this.slot(k,p,z,this.sees(c,k,n));if(a[0]>0&&a[0]<b[1]+.3&&b[0]<a[1]&&(b[0]<a[0]||b[0]===a[0]&&k.id<c.id))c.ease=true}} // too late to stop and it has become tight: whoever arrives second eases off
       if(d>n.sb-1){if(d-n.sb<c.v*c.v/6+5&&this.inside(n,q,k,p)){hold();c.by=k;c.byWhy='inside'}}
       else if(this.inside(n,q,k,p)){const y=this.zone(n,q,p),g=y?d+y[0]:-1;const w=c.half>=0?.5:2;if(g>.3&&(!c.fol||g+w<c.fol.gap)){c.fol={gap:g+w,v:0};c.by=k;c.byWhy='inside'}}} // already in the junction: stop short of the car crossing in front
     if(n.claims.has(c))return true}}
   if(d>Math.max(c.v*c.v/4+14+n.sb,!first?0:n.out.length<2?150:45))return false;
   if(!ask.has(n))ask.set(n,[]);ask.get(n).push({c,d,canStop,first,hold,i,o,l:lane,ol:Math.min(lane,E[o].lanes-1),eta:d/Math.max(c.v,3)-c.wait-(c.prio?6:0)});return!canStop}
 junctions(dt){const{edges:E,nodes:N}=this.W,ask=new Map(),J=n=>n.eff||this.cfg;
  const unheard=(c,m,k,q,n,l)=>m.i!==q.i&&k.v>1&&J(n).junction==='agree'&&!(c.human||k.human)&&!this.aware(c,k,n,l);
  for(const c of this.cars){if(c.parked)continue;const e=E[c.e];if(c.cl.size)for(const p of c.cl){const q=p.claims.get(c);if(!q||-this.togo(c,q)>c.k.len+p.sb-1)this.release(p,c)}
   c.halt=false;c.stopAt=0;c.fol=null;c.ease=false;const n=N[e.b],nx=c.r[c.i+1];
   if(nx===e.rev&&n.deg<3&&e.L-c.s<30&&n.inn.some(k=>k!==c.e&&this.active.has(k)&&E[k].q.some(q=>q.some(o=>!o.haz&&E[k].L-o.s<300&&this.knows(c,o,E[k].L-o.s)))))c.halt=true; // turning round mid-highway: wait for a clear road
   if(n.kind===2||n.kind===3||n.kind===5)continue; // INFRA: roads only part here
   if(n.kind===1){if(nx!==undefined)this.giveWay(c,n,e);continue} // INFRA: entering or passing a point on a ring
   if(nx===undefined||this.atStop(c))continue;
   // the junction at the end of this road, and when roads are short also the ones after it, as far as the car needs to stop
   let d=e.L-c.s,lane=c.lane;const far=c.v*c.v/4+14;
   for(let j=c.i,go=true;go&&j<c.i+5;j++){const i=c.r[j],o=c.r[j+1],a=E[i],n=N[a.b];
    if(j>c.i){d+=a.L;if(!this.active.has(i)||c.man||d>far+n.sb||(c.stops.length&&a.b===c.stops[0])||n.kind)break;lane=Math.min(lane,a.lanes-1)}
    if(o===undefined)break;if(n.deg<3&&E[o].lanes>=a.lanes)continue;
    go=this.book(c,n,i,o,lane,d,j===c.i,ask,unheard,J)}}
  for(const[n,l]of ask){n.near=l;const cfg=J(n),agree=cfg.junction==='agree';
   if(cfg.fallback&&agree&&cfg.cameras&&(cfg.loss||this.scoped))for(const a of l)if(a.d<60&&!a.c.human&&!(a.c.doubt>this.t+5))for(const b of l)if(b!==a&&b.i!==a.i&&this.sees(a.c,b.c,n)&&(b.c.human||!this.fresh(a.c,b.c,a.c.eff||cfg,b.c.eff||cfg,6))){a.c.doubt=this.t+60;break}
   // a car keeps count of how many neighbours it tracks have gone quiet for 3 s; one in five or more means the radio cannot be trusted here
   if(cfg.fallback&&agree&&(cfg.loss||this.scoped)&&Math.floor(this.t)!==Math.floor(this.t-dt))for(const a of l){const c=a.c,p=c.eff||this.cfg;if(c.human)continue;for(const b of l){const k=b.c;if(k===c||k.human)continue;const q=k.eff||this.cfg,far=Math.min(p.hear,q.hear);if((c.x-k.x)**2+(c.y-k.y)**2>far*far)continue;c.told=(c.told||0)*.97+1;c.quiet=(c.quiet||0)*.97+(this.fresh(c,k,p,q,3)?0:1)}
    if(c.told>4&&c.quiet>.2*c.told)c.doubt=Math.max(c.doubt||0,this.t+30)}
   if(cfg.fallback&&agree&&l.some(m=>this.poor(m.c)))n.back=this.t+15;
   const look=cfg.fallback&&agree&&!n.sig&&n.back>this.t,lights=!cfg.dark&&(cfg.junction==='signals'||(agree&&n.sig&&n.back>this.t));if(cfg.smart&&n.sig)this.smart(n);if(lights)n.turn=null;
   for(const m of l){const c=m.c,f=E[m.o];m.in_=this.active.has(m.o);let ahead=0;for(const[k,q]of n.claims)if(q.o===m.o&&q.ol===m.ol&&this.togo(k,q)>0)ahead+=k.half>=0?1.8:k.k.len+3;
    const z=m.in_?f.q[m.ol][0]:null;
    // room even if everything on that road stopped now: its length up to the next stop line, less what is on it (all of it heard)
    let space=1e3;if(z){space=f.L-N[f.b].sb;for(const o of f.q[m.ol])space-=o.half>=0?1.8:o.k.len+3;
      // a short piece that ends in a mere bend: count the road after it too
      const sh=c.k.len+n.sb+2;let ri=c.r.indexOf(m.o,c.i);
      for(let g=f,j=0;j<6&&space<60&&(N[g.b].deg<3||g.L-N[g.b].sb<sh&&c.r[ri+1]!==undefined);j++){const x=c.r[++ri]!==undefined?c.r[ri]:N[g.b].out.find(k=>k!==g.rev);if(x===undefined)break;const h=E[x];if(!this.active.has(x)){if(!this.full(x))space+=N[g.b].sb+30;break}space+=N[g.b].sb+h.L-N[h.b].sb;for(const o of h.q[Math.min(m.ol,h.lanes-1)])space-=o.half>=0?1.8:o.k.len+3;g=h}}
    if(z){if(z.v<1)space=Math.min(space,z.s-z.k.len);if(cfg.hold&&agree&&!c.human)space-=cfg.hold*Math.max(0,f.L-40)}
    const need=c.k.len+n.sb+2; // never enter unless the whole car can get clear of the junction
    m.open=m.in_?space>need:(!this.full(m.o)&&!(cfg.hold&&agree&&!c.human&&this.meso.used[m.o]+this.meso.holes[m.o]>=this.meso.room[m.o]*(1-cfg.hold))||(c.edgeWait||0)>25);m.room=m.open&&(m.in_?space-ahead>need:ahead===0||this.meso.used[m.o]+this.meso.holes[m.o]+ahead*1.35<this.meso.room[m.o]); // and after those already booked
    m.front=!l.some(o=>o!==m&&o.i===m.i&&o.l===m.l&&o.d<m.d)}
   // whose turn is it
   const mine0=m=>n.turn&&this.sameRoad(n.turn.i,m.i)?0:1;
   let T=n.turn;if(T&&!cfg.fair)T=n.turn=null;
   if(cfg.fair&&!lights&&n.deg>2){
    if(T){if(l.some(m=>m.room&&this.sameRoad(T.i,m.i))||[...n.claims].some(([k,q])=>k.e===q.i&&this.sameRoad(T.i,q.i)))T.seen=this.t}
    const over=T&&this.t-T.seen>1.2,long=T&&this.t-T.since>cfg.turn*Math.max(1,E[T.i].lanes);
    if(!T||over||long){let w=null;for(const m of l)if(m.front&&m.room&&m.c.wait>(T?.5:2.5)&&!(T&&this.sameRoad(T.i,m.i))&&(!w||m.c.wait>w.c.wait))w=m;
     if(w)T=n.turn={i:w.i,since:this.t,seen:this.t};else if(over)T=n.turn=null}
    // cars turning across the facing road go as a group: while they do, the facing road holds back only what would cross them
    if(T&&cfg.group){const across=m=>!mine0(m)&&l.some(o=>o.i!==m.i&&!mine0(o)&&this.crosses(n,m,o)&&!this.meets(m,o))&&E[m.i].dx*E[m.o].dy-E[m.i].dy*E[m.o].dx>.5;
     if(T.lead!==undefined&&(this.t-T.ls>12||!(l.some(m=>m.i===T.lead&&m.room&&across(m)&&m.d<60)||[...n.claims].some(([k,q])=>k.e===T.lead&&E[q.i].dx*E[q.o].dy-E[q.i].dy*E[q.o].dx>.5)))){T.last=T.lead;T.lead=undefined;T.le=this.t}
     if(T.lead===undefined){let w=null;for(const m of l)if(m.front&&m.room&&across(m)&&m.c.wait>(m.i===T.last?6:2.5)&&(!w||m.c.wait>w.c.wait))w=m;if(w){T.lead=w.i;T.ls=this.t}}}}
   const mine=m=>T&&this.sameRoad(T.i,m.i)?0:1;
   l.sort((a,b)=>mine(a)-mine(b)||a.eta-b.eta||a.c.id-b.c.id);
   // patience: when the junction is empty and courtesy rules make everyone wait for someone else, the longest waiter goes
   let free=null;if(!n.claims.size)for(const m of l)if(m.front&&m.room&&m.c.wait>12&&(!free||m.c.wait>free.c.wait||m.c.wait===free.c.wait&&m.c.id<free.c.id))free=m;
   const led=m=>T&&T.lead!==undefined&&m.i===T.lead; // the group that is turning now does not wait for the road it holds back
   for(const m of l){const c=m.c;let clash=!m.front&&l.some(o=>o!==m&&o.i===m.i&&o.l===m.l&&o.d<m.d&&!n.claims.has(o.c)),miss=null,fol=null;
    if(!clash)for(const[k,q]of n.claims){if(!this.crosses(n,m,q))continue;
      if(unheard(c,m,k,q,n,l)){miss=k;continue}
      if(this.meets(m,q)){const dk=this.togo(k,q);if(dk<=0)continue; // already through: it is simply the car ahead
        const first=dk<=m.d,g=first?m.d-dk-k.k.len:dk-m.d-c.k.len,dv=first?c.v*c.v-k.v*k.v:k.v*k.v-c.v*c.v;
        const far=first?m.d-n.sb>c.v*c.v/5+10:dk-n.sb>k.v*k.v/5+10; // whoever has to drop back still can, gently
        if(g<Math.max(.5,dv/6)&&!far){clash=true;c.by=k;c.byWhy='meet';break}
        if(first&&(!fol||g<fol.gap))fol={gap:g,v:k.v}}
      else if(this.overlaps(n,c,m,k,q)){clash=true;c.by=k;c.byWhy='cross';break}}
    // do not jump a car that has been kept waiting, and do not cross the road whose turn it is
    if(!clash&&m.canStop&&!lights&&m!==free&&!led(m)&&l.some(o=>o!==m&&o.front&&o.open&&!n.claims.has(o.c)&&o.c.wait>c.wait+(this.meets(m,o)?.6:6)&&this.crosses(n,m,o)&&(!T||mine(o)<=mine(m))&&this.link(c,o.c))){clash=true;c.byWhy='zip';c.by=l.find(o=>o!==m&&o.front&&o.open&&!n.claims.has(o.c)&&o.c.wait>c.wait&&this.crosses(n,m,o))?.c}
    if(!clash&&m.canStop&&T&&m!==free&&mine(m)&&l.some(o=>o.room&&!mine(o)&&this.crosses(n,m,o)&&this.link(c,o.c))){clash=true;c.byWhy='turn';c.by=l.find(o=>o.room&&!mine(o)&&this.crosses(n,m,o))?.c}
    if(!clash&&m.canStop&&T&&m!==free&&T.lead!==undefined&&!mine(m)&&m.i!==T.lead&&l.some(o=>o.i===T.lead&&o.room&&o.d<60&&this.crosses(n,m,o)&&!this.meets(m,o)&&this.link(c,o.c))){clash=true;c.byWhy='group'}
    if(lights&&n.sig&&!c.prio&&this.red(n,m.i))clash=true;
    if((look&&n.deg>2&&n.inn.length>2||lights&&agree&&this.skew(n,m.i))&&m.d>n.sb+5&&m.canStop)clash=true; // radio in doubt and no lights: look from the line before going
    if(cfg.junction==='box'&&!c.human&&!this.hearsBox(c,n,m.d))clash=true; // no answer from the box means stop, never go
    if(c.human&&c.wait>0&&c.wait<1.5)clash=true; // people take a moment to start
    if(!clash&&m.room){if(miss){this.st.unsafe++;this.risks.push({a:c,b:miss,t:this.t+8,n});if(c.mine||miss.mine)this.log('Unsafe: you and car '+(c.mine?miss.id:c.id)+' entered a junction together without hearing each other.','bad')}
     for(const[k,q]of n.claims)if(k!==miss&&this.crosses(n,m,q)&&m.i!==q.i&&!this.meets(m,q))this.risks.push({a:c,b:k,t:this.t+12,near:1,n});
     n.claims.set(c,{i:m.i,o:m.o,l:m.l,ol:m.ol});c.cl.add(n);if(fol&&(!c.fol||fol.gap<c.fol.gap))c.fol=fol;c.wait=0;this.st.slots++}
    else{if(!m.room){c.byWhy='room';c.by=m.in_?E[m.o].q[m.ol][0]:null}else if(!clash){c.byWhy='other';c.by=null}else if(!m.front&&!c.by)c.byWhy='behind';m.hold();if(m.first&&!m.open&&m.front&&c.still>45&&m.d<n.sb+20)this.detour(c,n);if(m.d<n.sb+20&&m.front&&m.open)c.wait+=dt;if(!m.in_&&m.d<n.sb+20)c.edgeWait=(c.edgeWait||0)+dt}}}}
}
if(typeof module!=='undefined')module.exports={path,chain,alternatives,measure,Sim,VEH,TIER,KMH,HEAR,CFG};

// Object view of the typed-array world, in the shape the detailed engine expects.
function microView(W){
 const T=['local','urban','city','bypass','state','national','ramp'];TIER.ramp={v:40,lanes:1,label:'Ramp'};
 const nodes=new Array(W.N),edges=new Array(W.E);
 for(let i=0;i<W.N;i++)nodes[i]={id:i,x:W.nx[i],y:W.ny[i],c:W.ncity[i],out:Array.from(W.outList.subarray(W.outStart[i],W.outStart[i+1])),inn:Array.from(W.inList.subarray(W.inStart[i],W.inStart[i+1])),claims:new Map(),zones:new Map()};
 for(let k=0;k<W.E;k++){const a=W.ea[k],b=W.eb[k],L=W.eL[k];edges[k]={id:k,a,b,t:T[W.etier[k]],name:W.ename[k]>=0?W.names[W.ename[k]]:'',L,lanes:W.elanes[k],v:W.ev[k],dx:(W.nx[b]-W.nx[a])/L,dy:(W.ny[b]-W.ny[a])/L,z0:W.ez0[k],z1:W.ez1[k],rev:W.erev[k],q:[],n:0,nd:0,ring:W.ringEdge?W.ringEdge[k]:0,bay:W.bay?W.bay[k]:0,o0:W.eoff0?W.eoff0[k]:0,o1:W.eoff1?W.eoff1[k]:0}} // INFRA
 for(const n of nodes){n.deg=Math.max(n.out.length,n.inn.length);if(n.out.length===1&&n.inn.length>1||n.inn.length===1&&n.out.length>1)n.deg=3;if(new Set([...n.out.map(k=>edges[k].b),...n.inn.map(k=>edges[k].a)]).size>2)n.deg=Math.max(3,n.deg); // ramps: two roads in and two out can still be a real junction
  n.sb=Math.max(...n.out.concat(n.inn).map(k=>edges[k].lanes))*3.5+1;{const arms=n.out.concat(n.inn),wide=Math.max(...arms.map(k=>{const e=edges[k];return e.rev<0?Math.abs(n.id===e.a?e.o0:e.o1)+e.lanes*1.75:0}))+1;if(wide>n.sb)n.sb=Math.max(n.sb,Math.min(wide,.6*Math.min(...arms.map(k=>edges[k].L))))} // sides of a divided road lie away from the middle: the crossing is as wide as they are apart
  n.sig=W.lights?n.deg>2&&W.lights.has(n.id):n.deg>2&&n.inn.filter(k=>edges[k].t!=='local').length>1;
  n.kind=W.nodeKind?W.nodeKind[n.id]:0;n.in_=new Set();if(n.kind)n.sig=false} // INFRA
 const rings=(W.rings||[]).map(()=>({edges:[],nodes:[],len:0}));for(const e of edges)if(e.ring){const R=rings[e.ring-1];R.edges.push(e.id);R.len+=e.L*e.lanes;if(nodes[e.b].kind===1)R.nodes.push(nodes[e.b])} // INFRA
 const V={rings,nodes,edges,cities:W.cities,towers:W.towers,places:W.places.map(p=>({...p,c:p.city}))};
 V.stations=V.places.filter(p=>p.kind==='charge');for(const s of V.stations)s.bays=6;V.food=V.places.filter(p=>p.kind==='food');return V}

// Joins the two engines. Every car keeps its identity when it moves between them.
const VK=['car','auto','bus','truck','bike'];
class Hybrid{
 constructor(W,meso,cfg){this.W=W;this.V=microView(W);this.meso=meso;const s=this.sim=new Sim(this.V,5,cfg);s.meso=meso;this.pending=[];this.zoneKey='';this.acc=0;
  this.stat={toMicro:0,toMeso:0,squeezed:0,merged:0};
  // a car held 4 s at the edge of the zone takes the next real space on the road, in turn with the queue engine's own approaches
  s.takeTurn=(m,k)=>{if(meso.closed[k]||meso.isFull(k))return false;meso.inMicro--;meso.stats.injected++;meso._push(m,k,meso.t);this.stat.merged++;return true};
  s.live=e=>1/Math.max(.12,meso.edgeSpeedRatio(e.id));
  s.squeeze=(m,k)=>{if(meso.closed[k])return false;meso.inMicro--;meso.stats.injected++;meso._push(m,k,meso.t);this.stat.squeezed++;return true};
  meso.onHandover=(car,e)=>this.enter(car,e)}
 // free road in detail past the end of road k, up to `far` metres: the nearest vehicle or junction, whichever way a car might go
 past(k,far){const V=this.V,s=this.sim;let best=1e3;const go=(j,d)=>{for(const f of V.nodes[V.edges[j].b].out){const g=V.edges[f];if(f===V.edges[j].rev||!s.active.has(f))continue;let m=1e3;for(const q of g.q){const c=q.length&&q.reduce((a,b)=>b.s-b.k.len<a.s-a.k.len?b:a);if(c)m=Math.min(m,c.s-c.k.len)}if(d+m<best)best=d+m;if(m===1e3&&d+g.L<far)go(f,d+g.L)}};go(k,0);return best}
 // vehicles in detail that will drive onto road k from up to `far` metres before it: f(car, metres to go)
 coming(k,far,f){const V=this.V,s=this.sim,seen=new Set([k]);const go=(j,d)=>{for(const i of V.nodes[V.edges[j].a].inn){if(seen.has(i)||!s.active.has(i))continue;seen.add(i);const e=V.edges[i];for(const q of e.q)for(const c of q)if(!c.haz&&!c.parked){const w=d+e.L-c.s;if(w<far){const x=c.r.indexOf(k,c.i+1);if(x>0&&x<c.i+9)f(c,w)}}if(d+e.L<far)go(i,d+e.L)}};go(k,0)}
 // the speed from which a car at s can still stop at the line of the crossing ahead
 line(e,s){const n=this.V.nodes[e.b];return n.deg<3||n.kind?99:Math.sqrt(5*Math.max(.8,e.L-n.sb-s))}
 enter(car,k){const s=this.sim,e=this.V.edges[k];if(!s.active.has(k))return false;const K=VEH[VK[this.meso.vtype[car]]],n=this.V.nodes[e.a];
  for(const q of n.claims.values())if(q.o===k)return false;
  let best=-1,bg=0;for(let l=0;l<e.lanes;l++){let g=1e3;for(const c of s.cars)if(c.e===k&&c.lane===l&&!c.parked&&!(K.len<2.5&&c.half>=0&&c.half!==s.nid%2))g=Math.min(g,c.s-c.k.len);if(g>bg)bg=g,best=l}
  if(bg>=1e3&&e.L<150)bg=Math.min(bg,e.L+this.past(k,150));
  const gap=bg-K.len-1;if(best<0||gap<(K.len<2.5?3:6))return false;const v=Math.min(e.v,K.vmax*KMH,Math.sqrt(2*1.6*Math.max(0,gap-4)),this.line(e,K.len+1))*.9;let busy=false;
  this.coming(k,200,(c,w)=>{if(w<Math.max(60,12+K.len+c.v*.8+Math.max(0,c.v*c.v-v*v)/4))busy=true});if(busy)return false;const far=this.V.nodes[e.b],s0=far.deg>2&&!far.kind?Math.min(K.len+1,Math.max(.3,e.L-far.sb-1)):Math.min(K.len+1,Math.max(.3,e.L-1));this.put(car,k,best,s0,s0<K.len+1?Math.min(v,1.5):v);return true}
 put(car,k,lane,s,v){const c=this.sim.spawn(VK[this.meso.vtype[car]],[k],[],false);c.m=car;c.lane=c.lat=lane;c.s=s;c.v=v;const p=this.sim.pos(c);c.x=p.x;c.y=p.y;this.stat.toMicro++;return c}
 on(k){const m=this.meso,s=this.sim,e=this.V.edges[k];for(let l=0;l<e.lanes;l++)(e.q[l]||=[]).length=0;s.active.add(k);
  const list=[];m.forEachOnEdge(k,(c,p)=>list.push([c,p]));
  if(m.waitOn[k]>=0)m._unwait(k);if(m.resv[k]>=0){const f=m.resv[k];m.reserved[f]--;m.resv[k]=-1;m._wake(f)}
  m.head[k]=m.tail[k]=-1;m.onEdge[k]=0;m.blocked[k]=-1;for(const[c]of list){m.cState[c]=2;m.cEdge[c]=k;m.inMicro++}m.setMicro(k,true);
  const busy=[...this.V.nodes[e.a].claims.values()].some(q=>q.o===k); // a car is already booked onto this road: keep its entrance clear
  // vehicles already in detail that are about to drive in need room to slow down behind whatever we put here
  let clear=0;this.coming(k,120,(c,w)=>{clear=Math.max(clear,c.v*c.v/5+c.v*.6+4-w)});const past=e.L<150?this.past(k,150):1e3;
  const rear=new Array(e.lanes).fill(e.L+1),vr=new Array(e.lanes).fill(e.v);
  list.forEach(([c,p])=>{const K=VEH[VK[m.vtype[c]]];let l=0;for(let i=1;i<e.lanes;i++)if(rear[i]>rear[l]+15)l=i;const nb=this.V.nodes[e.b],x=Math.min(p,rear[l]-3,nb.deg>2&&!nb.kind&&e.L>nb.sb+K.len+6?e.L-nb.sb-1:e.L-1);if(x<K.len+1||x<K.len+18&&busy||x-K.len<clear){this.pending.push([c,k]);return}
   const g=rear[l]-x,free=rear[l]>e.L,v=Math.min(e.v*.8,K.vmax*KMH*.8,Math.sqrt((free?0:vr[l]**2)+2*1.5*Math.max(0,(free?Math.max(e.L-x,Math.min(past,150)>=150?0:e.L-x):g)-4)),this.line(e,x));this.put(c,k,l,x,v);rear[l]=x-K.len;vr[l]=v})}
 off(k){const m=this.meso,s=this.sim,e=this.V.edges[k];s.active.delete(k);m.setMicro(k,false);if(m.crossT[k]>0)m.obs[k]=Math.max(m.obs[k],m.crossT[k]);m.crossT[k]=0;
  for(const c of s.cars.filter(c=>c.e===k&&!c.mine).sort((a,b)=>b.s-a.s)){if(c.dead){s.leave(c);continue}m.inMicro--;m._push(c.m,k,m.t-Math.min(.98,c.s/e.L)*m.ff[k]);c.m=-1;s.drop(c);this.stat.toMeso++}
  this.pending=this.pending.filter(([c,q])=>{if(q!==k)return true;m.inMicro--;m._push(c,k,m.t);return false})}
 setZone(set){const a=this.sim.active;for(const k of[...a])if(!set.has(k))this.off(k);for(const k of set)if(!a.has(k))this.on(k)}
 // Detailed zone: my route from 400 m behind to `ahead` metres in front, with every road that touches it.
 follow(ahead=2500){const c=this.sim.me;if(!c)return;const V=this.V,Z=new Set(),add=n=>{for(const k of V.nodes[n].out)Z.add(k);for(const k of V.nodes[n].inn)Z.add(k)};
  let d=-c.s;const e=V.edges[c.e];add(e.a);add(e.b);if(this.trail)for(const n of this.trail)add(n);for(let i=c.i;i<c.r.length&&d<ahead;i++){Z.add(c.r[i]);const f=V.edges[c.r[i]];add(f.b);d+=f.L}
  if(c.e!==this.lastE){this.trail=(this.trail||[]).concat(e.a).slice(-3);this.lastE=c.e}this.setZone(Z)}
 close(h){for(const k of[h.e,h.both?h.rev:-1])if(k>=0&&h.shut)this.meso.closeEdge(k,true)}
 open(h){for(const k of[h.e,h.rev])if(k>=0&&!this.sim.haz.some(x=>x!==h&&this.sim.blocks(x,this.V.edges[k])))this.meso.closeEdge(k,false)}
 // Tell the rest of the map how long the detailed roads take right now, so that route choice everywhere can avoid a jam here.
 report(){const m=this.meso;for(const k of this.sim.active){const e=this.V.edges[k];let n=0,v=0,wait=0;for(const q of e.q)for(const c of q)if(!c.haz){n++;v+=c.v;if(c.still>wait)wait=c.still}
   const t=n?Math.max(e.L/Math.max(.5,v/n),Math.min(wait,240)):m.ff[k];m.crossT[k]=m.crossT[k]>0?m.crossT[k]*.6+t*.4:t}}
 step(dt){if(dt>STEP+1e-9){const n=Math.ceil(dt/STEP-1e-9);for(let i=0;i<n;i++)this.step(dt/n);return}this.meso.step(dt);if(this.meso.t>=(this.nextReport||0)){this.nextReport=this.meso.t+5;this.report()}if(this.sim.active.size){this.sim.step(dt);this.acc+=dt;if(this.acc>=1){this.acc=0;this.pending=this.pending.filter(([c,k])=>!this.enter(c,k))}}}
}
if(typeof module!=='undefined')Object.assign(module.exports,{microView,Hybrid});
