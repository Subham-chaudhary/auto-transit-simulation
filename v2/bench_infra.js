// Layout against protocol. Detailed engine (micro2_infra) for one junction and one highway exit; queue engine for the whole map.
//   node bench_infra.js junction|exit|small [budgetSeconds]   adds missing runs to results_infra.jsonl (repeat until "done")
//   node bench_infra.js map [budgetSeconds]                   whole map, 12% 30% 60% traffic, 3 seeds
//   node bench_infra.js table                                 prints the averages
const fs=require('fs'),path=require('path');
const M=require('./micro2_infra.js'),Infra=require('./infra.js'),A=require('./arms.js');
const OUT=path.join(__dirname,'results_infra.jsonl');
const WARM=120,STEP=.2,LEN=420;

// ---------------- small worlds ----------------
function world(pts,roads){ // pts [[x,y]]; roads [a,b,tier,lanes,oneway]
 const E=[];for(const[a,b,tier,lanes,ow]of roads){const i=E.length;E.push({a,b,tier,lanes,rev:ow?-1:i+1});if(!ow)E.push({a:b,b:a,tier,lanes,rev:i})}
 const N=pts.length,csr=key=>{const st=[0],li=[];for(let n=0;n<N;n++){E.forEach((e,k)=>{if(e[key]===n)li.push(k)});st.push(li.length)}return[Int32Array.from(st),Int32Array.from(li)]};
 const[outStart,outList]=csr('a'),[inStart,inList]=csr('b');
 return{N,E:E.length,nx:Float32Array.from(pts,p=>p[0]),ny:Float32Array.from(pts,p=>p[1]),nz:new Float32Array(N),ncity:new Int8Array(N),
  ea:Int32Array.from(E,e=>e.a),eb:Int32Array.from(E,e=>e.b),eL:Float32Array.from(E,e=>Math.hypot(pts[e.b][0]-pts[e.a][0],pts[e.b][1]-pts[e.a][1])),
  ev:Float32Array.from(E,e=>[25,40,50,70,80,100,40][e.tier]/3.6),elanes:Uint8Array.from(E,e=>e.lanes),etier:Uint8Array.from(E,e=>e.tier),erev:Int32Array.from(E,e=>e.rev),
  ename:new Int16Array(E.length).fill(-1),names:[],ez0:new Float32Array(E.length),ez1:new Float32Array(E.length),outStart,outList,inStart,inList,cities:[],towers:[],places:[],lots:[],interchanges:[],separations:[]}}

const LAYOUT={
 plain:{},
 ring1:J=>({roundabouts:{where:J,lanes:1}}),
 ring1b:J=>({roundabouts:{where:J,lanes:1,bypass:true}}),
 ring2:J=>({roundabouts:{where:J,lanes:2}}),
 ring2b:J=>({roundabouts:{where:J,lanes:2,bypass:true}}),
 turn:J=>({turnLanes:{where:J,length:100}}),
 fly:J=>({grade:{where:J}}),
 long2:J=>({ramps:{where:J,twoLane:true,longer:250}}),
 long2ring:J=>({ramps:{where:J,twoLane:true,longer:250},roundabouts:{where:J,lanes:2}})};

// four-way junction: 'big' 2+2 lanes arterial, 'small' 1+1 urban
function junctionWorld(layout,size){
 const t=size==='small'?1:2,l=size==='small'?1:2;
 const W=world([[0,0],[-LEN,0],[LEN,0],[0,-LEN],[0,LEN]],[[1,0,t,l],[0,2,t,l],[3,0,t,l],[0,4,t,l]]);
 if(LAYOUT[layout].call)Infra.apply(W,LAYOUT[layout](0));
 return W}
// highway eastbound, exit ramp up to a city road, ramp back on. Same shape as the game's interchange ends.
function exitWorld(layout){
 const P=[[-950,0],[-360,0],[360,0],[800,0],  // 0..3 highway
  [0,-135],[-LEN,-135],[LEN,-135],             // 4 junction, 5 6 city road ends
  [-250,-48],[-110,-108],[110,-108],[250,-48]];// ramps
 const W=world(P,[[0,1,5,3,1],[1,2,5,3,1],[2,3,5,3,1],[5,4,3,2],[4,6,3,2],[1,7,6,1,1],[7,8,6,1,1],[8,4,6,1,1],[4,9,6,1,1],[9,10,6,1,1],[10,2,6,1,1]]);
 if(LAYOUT[layout].call)Infra.apply(W,LAYOUT[layout](4));
 return W}

const nodeAt=(W,x,y)=>{for(let n=0;n<W.N;n++)if(Math.abs(W.nx[n]-x)<1&&Math.abs(W.ny[n]-y)<1)return n;throw Error('no node at '+x+','+y)};
const poisson=(R,rate)=>-Math.log(1-R())*3600/rate;

// flows: [{from:[x,y],rate,to:[[x,y,share]]}]
function simulate(W,flows,{who,mix,seed,min,cycle=46}){
 let sd=seed*7919+1;const R=()=>(sd=(sd*48271)%2147483647)/2147483647;
 const V=M.microView(W),E=V.edges,S=new M.Sim(V,seed,{...A[who],towers:false,cycle});
 for(let k=0;k<W.E;k++)S.active.add(k);
 const kind=()=>{if(mix!=='india')return'car';const u=R();return u<.72?'bike':u<.84?'auto':u<.93?'car':u<.98?'truck':'bus'};
 const F=flows.map(f=>{const a=nodeAt(W,...f.from);return{rate:f.rate,a,next:poisson(R,f.rate),queue:[],to:f.to.map(([x,y,share])=>({share,r:M.path(V,a,nodeAt(W,x,y),{vmax:33})}))}});
 if(F.some(f=>f.to.some(t=>!t.r)))throw Error('no route');
 const steps=Math.round((WARM+min*60)/STEP);let done=0,trip=0,still=0;
 for(let s=0;s<steps;s++){const t=s*STEP;
  const tail=new Map();for(const c of S.cars){const key=c.e*8+c.lane,x=tail.get(key);if(x===undefined||c.s-c.k.len<x.r)tail.set(key,{r:c.s-c.k.len,v:c.v})}
  for(const f of F){
   while(f.next<=t){let u=R(),to=f.to[0];for(const q of f.to){if((u-=q.share)<=0){to=q;break}}f.queue.push({t:f.next,r:to.r,k:kind()});f.next+=poisson(R,f.rate)}
   const e=E[f.to[0].r[0]];
   for(let l=0;l<e.lanes&&f.queue.length;l++){const z=tail.get(e.id*8+l),gap=(z?z.r:1e3)-13;if(gap<6)continue;
    const q=f.queue.shift(),c=S.spawn(q.k,q.r.slice(),[],false);c.fin=true;c.lane=c.lat=l;c.born=q.t;
    c.v=Math.min(e.v,z?Math.sqrt(z.v*z.v+3*gap):e.v,Math.sqrt(3.2*(gap+(z?0:200))));const p=S.pos(c);c.x=p.x;c.y=p.y;tail.set(e.id*8+l,{r:1,v:c.v})}}
  const before=S.cars.slice();S.step(STEP);
  const now=new Set(S.cars);for(const c of before)if(!now.has(c)&&!c.dead&&c.still<250&&t>=WARM){done++;trip+=S.t-c.born}
  if(t>=WARM){if(s===Math.round(WARM/STEP))S.st.crash=0;for(const c of S.cars)if(!c.dead&&c.still>still)still=c.still}
 }
 const stuck=S.cars.filter(c=>!c.dead&&c.still>180).length;
 return{flow:Math.round(done*60/min),wait:Math.round(still),trip:Math.round(trip/Math.max(1,done)),crash:S.st.crash,stuck,left:F.reduce((t,f)=>t+f.queue.length,0),lights:V.nodes.some(n=>n.sig)}}

function junction({layout,who,mix,demand,seed,min=6,cycle,size='big'}){
 const W=junctionWorld(layout,size),ends=[[-LEN,0],[LEN,0],[0,-LEN],[0,LEN]];
 // left, straight, right of each approach (keeping left, screen y down)
 const turns=[[2,1,3],[3,0,2],[1,3,0],[0,2,1]];
 const flows=ends.map((from,i)=>({from,rate:demand/4,to:turns[i].map((j,k)=>[...ends[j],[.2,.6,.2][k]])}));
 return simulate(W,flows,{who,mix,seed,min,cycle})}

const EXIT={light:[250,300],medium:[500,600],heavy:[850,900]};
function exit({layout,who,mix,demand,seed,min=6,cycle}){
 const W=exitWorld(layout),[ramp,city]=EXIT[demand],W0=[-LEN,-135],E0=[LEN,-135],on=[800,0];
 const flows=[{from:[-950,0],rate:ramp,to:[[...W0,.4],[...E0,.6]]},{from:W0,rate:city,to:[[...E0,.8],[...on,.2]]},{from:E0,rate:city,to:[[...W0,.8],[...on,.2]]},
  {from:[-950,0],rate:1200,to:[[...on,1]]}];
 return simulate(W,flows,{who,mix,seed,min,cycle})}

// ---------------- runs ----------------
const SUITE={
 junction:{fn:junction,layouts:['plain','ring1','ring1b','ring2','turn','fly'],demand:[1600,3200,5000]},
 small:{fn:p=>junction({...p,size:'small'}),layouts:['plain','ring1','ring1b','turn'],demand:[800,1600,2600]},
 exit:{fn:exit,layouts:['plain','long2','ring2','long2ring'],demand:['light','medium','heavy']}};
const read=()=>fs.existsSync(OUT)?fs.readFileSync(OUT,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];
const keyOf=r=>[r.suite,r.layout,r.who,r.mix,r.demand,r.seed,r.cycle].join();

function runSuite(name,budget){
 const S=SUITE[name],have=new Map(read().map(r=>[keyOf(r),r])),t0=Date.now();
 const get=p=>{const k=keyOf(p);let r=have.get(k);if(r)return r;if(Date.now()-t0>budget*1000)throw'budget';
  r={...p,...S.fn(p)};have.set(k,r);fs.appendFileSync(OUT,JSON.stringify(r)+'\n');return r};
 try{
  // seed 1 everything first, so a partial run already shows the picture
  for(const seed of[1,2,3])for(const mix of['cars','india'])for(const demand of S.demand)for(const layout of S.layouts)for(const who of['people','alone','network']){
   const base={suite:name,layout,who,mix,demand};
   let cycle=46;
   const first=get({...base,seed:1,cycle:46});
   if(A[who].junction==='signals'&&first.lights){ // fixed lights get the best of three cycles
    let best=first;for(const c of[80,120]){const r=get({...base,seed:1,cycle:c});if(r.flow>best.flow*1.01||r.flow>best.flow*.99&&r.trip<best.trip){best=r;cycle=c}}}
   if(seed>1)get({...base,seed,cycle})}
  console.log(name,'done')}
 catch(e){if(e!=='budget')throw e;console.log(name,'stopped at budget,',have.size,'runs saved')}}

// ---------------- whole map, queue engine ----------------
const MAP={
 before:{},
 'two-lane, longer ramps':{ramps:{where:['highway','slips'],twoLane:true,longer:250}},
 'turn lanes':{turnLanes:{where:['highway','slips','big']}},
 'roundabouts at ramp ends':{roundabouts:{where:['highway','slips'],lanes:2,bypass:true}},
 'roundabouts, big junctions':{roundabouts:{where:'big',lanes:2}},
 'fly-overs':{grade:{where:'big'}},
 'ramps + turn lanes':{ramps:{where:['highway','slips'],twoLane:true,longer:250},turnLanes:{where:['highway','slips','big']}}};
function mapRun(budget,only){
 const World2=require('./world2.js'),SL=require('./streetlife.js'),Meso=require('./meso.js');
 const have=new Set(read().map(keyOf)),t0=Date.now(),worlds=new Map();
 const build=name=>{let w=worlds.get(name);if(!w){w=World2.build({seed:1,scale:1});SL.apply(w);if(name!=='before')Infra.apply(w,MAP[name]);worlds.set(name,w)}return w};
 for(const seed of[1,2,3])for(const load of[.12,.3,.6])for(const name of Object.keys(MAP)){
  const p={suite:'map',layout:name,who:only||'queue',mix:'india',demand:load,seed,cycle:0};if(have.has(keyOf(p)))continue;
  if(Date.now()-t0>budget*1000)return console.log('map stopped at budget');
  const W=build(name),m=new Meso(W,{seed});Infra.tune(m,only?{entry:+only.slice(5)}:{});
  W.cities.forEach((c,i)=>m.setTarget(i,Math.round(c.target*load)));m.fill();m.step(1200);const a0=m.stats.arrived;
  let ramp=0,slow=0,v=0,n=0,all=0;
  for(let q=0;q<10;q++){m.step(60);for(let e=0;e<W.E;e++){const k=m.onEdge[e];if(!k)continue;const r=m.edgeSpeedRatio(e);v+=k*r*W.ev[e]*3.6;n+=k;if(r<.35)all+=k;if(W.etier[e]===6){ramp+=k;if(r<.35)slow+=k}}}
  const out={...p,rampCrawl:Math.round(slow/Math.max(1,ramp)*100),crawl:Math.round(all/n*100),speed:+(v/n).toFixed(1),arrived:(m.stats.arrived-a0)*6,onRamps:Math.round(ramp/10),gaveUp:m.stats.gaveUp,built:W.infra?W.infra.built.length:0};
  fs.appendFileSync(OUT,JSON.stringify(out)+'\n')}
 console.log('map done')}

function table(){
 const rows=read(),group=new Map();
 // for fixed lights keep the chosen cycle only: the one the later seeds used (or the best of seed 1)
 const chosen=new Map();
 for(const r of rows)if(r.suite!=='map'){const k=[r.suite,r.layout,r.who,r.mix,r.demand,r.seed].join(),o=chosen.get(k);if(!o||r.flow>o.flow*1.01||r.flow>o.flow*.99&&r.trip<o.trip)chosen.set(k,r)}
 for(const r of[...chosen.values(),...rows.filter(r=>r.suite==='map')]){const k=[r.suite,r.mix,r.demand,r.layout,r.who].join('|');let l=group.get(k);if(!l)group.set(k,l=[]);l.push(r)}
 const avg=(l,f)=>l.reduce((t,r)=>t+r[f],0)/l.length;
 let head='';
 for(const[k,l]of[...group].sort((a,b)=>a[0].split('|').slice(0,3).join().localeCompare(b[0].split('|').slice(0,3).join()))){
  const[suite,mix,demand,layout,who]=k.split('|'),h=suite+' '+mix+' demand '+demand;
  if(h!==head){head=h;console.log('\n'+h)}
  if(suite==='map')console.log('  ',layout.padEnd(28),who.padEnd(8),'ramps crawling',avg(l,'rampCrawl').toFixed(0)+'%','all crawling',avg(l,'crawl').toFixed(0)+'%','speed',avg(l,'speed').toFixed(1),'trips/h',avg(l,'arrived').toFixed(0),'built',l[0].built,'seeds',l.length);
  else console.log('  ',layout.padEnd(10),who.padEnd(8),'veh/h',String(Math.round(avg(l,'flow'))).padStart(5),'trip',String(Math.round(avg(l,'trip'))).padStart(4),'s wait',String(Math.round(avg(l,'wait'))).padStart(4),'crash',avg(l,'crash').toFixed(1),'stuck',avg(l,'stuck').toFixed(0),'seeds',l.length)}}

module.exports={junction,exit,junctionWorld,exitWorld,simulate};
if(require.main===module){const[what,budget,extra]=process.argv.slice(2);
 if(what==='table')table();else if(what==='map')mapRun(+(budget||500),extra);else runSuite(what||'junction',+(budget||500))}
