// Screenshots of road shapes on a small made-up map: short bent pieces, a divided road on one middle line (eoff),
// junctions with shifted arms, a deck, a route line and vehicles posed by smooth.js. node t_shapes.js <folder>
const{chromium}=require('playwright'),path=require('path');const OUT=process.argv[2]||'.';
function world(){
 const nx=[],ny=[],nz=[],ed=[];const node=(x,y,h=0)=>{nx.push(x);ny.push(y);nz.push(h);return nx.length-1};
 const edge=(a,b,tier,lanes,two,off0=0,off1=off0)=>{const i=ed.length;ed.push({a,b,tier,lanes,rev:two?i+1:-1,off0,off1});if(two)ed.push({a:b,b:a,tier,lanes,rev:i,off0:0,off1:0});return i};
 const run=(x,y,a0,turns,lens)=>{const p=[node(x,y)];let a=a0;for(let k=0;k<lens.length;k++){a+=(turns[k]||0)*Math.PI/180;x+=Math.cos(a)*lens[k];y+=Math.sin(a)*lens[k];p.push(node(x,y))}return p};
 const turns=[0,5,10,-20,40,-40,15,30,-5,-35,8,25],lens=[40,30,20,15,10,12,25,10,40,18,22,30];
 const routes={};
 // 1. two-way chain of short bent pieces
 const c=run(0,0,0,turns,lens);routes.chain=[];for(let i=1;i<c.length;i++)routes.chain.push(edge(c[i-1],c[i],3,2,true));
 // 2. divided road: two one-way edges per piece, each left of its own travel
 const d=run(0,120,0,turns,lens);routes.div=[];for(let i=1;i<d.length;i++){routes.div.push(edge(d[i-1],d[i],3,2,false,5));edge(d[i],d[i-1],3,2,false,5)}
 // 3. a crossroads of a divided road and a two-way road
 const m=node(120,300),w=node(20,300),e=node(220,300),n=node(120,220),s=node(120,380),w2=node(-60,290),e2=node(300,312);
 for(const[a,b]of[[w2,w],[w,m],[m,e],[e,e2]]){edge(a,b,3,2,false,5);edge(b,a,3,2,false,5)}
 routes.cross=[edge(n,m,2,1,true),edge(m,s,2,1,true)];routes.turn=[ed.findIndex(x=>x.a===w&&x.b===m),routes.cross[1]];
 // 4. a one-way ramp on a deck, its offset growing from 0 to 6 and back
 const r=[node(0,450),node(60,450,0),node(110,465,4),node(160,470,5),node(210,455,0),node(260,450)],off=[0,0,6,6,6,0];routes.ramp=[];
 for(let i=1;i<r.length;i++)routes.ramp.push(edge(r[i-1],r[i],6,1,false,off[i-1],off[i]));
 return{nx,ny,nz,ed,routes}}
(async()=>{const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist']});const er=[];
for(const scheme of['light','dark']){
 const p=await b.newPage({viewport:{width:900,height:600},colorScheme:scheme});p.on('pageerror',e=>er.push(e.stack.slice(0,500)));
 await p.setContent('<body style="margin:0"><div id="map" style="width:900px;height:600px"></div>');
 for(const f of['smooth.js','render2.js'])await p.addScriptTag({path:path.join(__dirname,f)});
 await p.evaluate(([src,dark])=>{const g=eval('('+src+')')(),E=g.ed,N=g.nx.length;
  const len=E.map(e=>Math.hypot(g.nx[e.b]-g.nx[e.a],g.ny[e.b]-g.ny[e.a]));
  const csr=key=>{const start=new Int32Array(N+1),list=new Int32Array(E.length);for(const e of E)start[e[key]+1]++;for(let i=0;i<N;i++)start[i+1]+=start[i];const f=start.slice(0,N);E.forEach((e,k)=>list[f[e[key]]++]=k);return[start,list]};
  const col=(k,T=Int32Array)=>T.from(E,e=>e[k]);
  const W={N,E:E.length,nx:Float32Array.from(g.nx),ny:Float32Array.from(g.ny),ea:col('a'),eb:col('b'),erev:col('rev'),etier:col('tier',Uint8Array),elanes:col('lanes',Uint8Array),eL:Float32Array.from(len),
   ez0:Float32Array.from(E,e=>g.nz[e.a]),ez1:Float32Array.from(E,e=>g.nz[e.b]),ename:new Int32Array(E.length).fill(-1),names:[],ecity:new Int32Array(E.length).fill(-1),eoff0:col('off0',Float32Array),eoff1:col('off1',Float32Array),
   cities:[{id:0,name:'Cuttack',kind:'semi',x:330,y:200,r:100,outside:true}],places:[],schools:[],lots:[],towers:[]};
  const R=window.R=new Render2(document.getElementById('map'),W,{colors:Render2.themes[dark?'dark':'light'],preserveDrawingBuffer:true,buildBudget:1e4});
  const V={edges:E.map((e,k)=>({a:e.a,b:e.b,dx:(g.nx[e.b]-g.nx[e.a])/len[k],dy:(g.ny[e.b]-g.ny[e.a])/len[k],L:len[k],lanes:e.lanes,rev:e.rev,z0:g.nz[e.a],z1:g.nz[e.b],o0:e.off0,o1:e.off1})),nodes:g.nx.map((x,i)=>({x,y:g.ny[i]}))};
  const sim={cars:[],t:0,atStop:()=>false},S=Smooth.attach({sim,V});
  const car=(route,i,s,kind,L,lane)=>({e:route[i],r:route,i,s,v:8,lane,lat:lane,half:-1,kind,k:{len:L},dist:0});
  sim.cars.push(car(g.routes.chain,5,3,2,11,0),car(g.routes.chain,8,1,0,4.4,1),car(g.routes.div,5,4,2,11,0),car(g.routes.div,9,2,0,4.4,1),car(g.routes.turn,1,4,3,9,0),car(g.routes.ramp,2,3,0,4.4,0));
  // the rear of a vehicle stays on the road it has just left
  for(const c of sim.cars){if(!c.i)continue;const i=c.i;c.i=i-1;c.e=c.r[i-1];const s=c.s;c.s=V.edges[c.e].L-.1;S.before();c.i=i;c.e=c.r[i];c.s=s}
  S.frame(1,.1);const data=new Float32Array(sim.cars.length*8);sim.cars.forEach((c,j)=>{const q=S.pose(c);data.set([q.x,q.y,q.h,q.dx,q.dy,c.kind,j+1,c.k.len],j*8)});
  window.draw=(x,y,z,route)=>R.draw({cam:{x,y,z},cars:{n:sim.cars.length,data},route:route?g.routes[route]:[],markers:[]});
 },[world.toString(),scheme==='dark']);
 for(const[n,x,y,z,r]of[['all',120,230,1.15,''],['chain',130,20,4,'chain'],['divided',130,140,4,'div'],['cross',120,300,5,'turn'],['ramp',130,460,4,'ramp']]){
  await p.evaluate(a=>{draw(...a);draw(...a)},[x,y,z,r]);await p.screenshot({path:`${OUT}/${scheme}-shape-${n}.png`})}
 await p.close()}
console.log('ERRORS',er.length,er.slice(0,3));await b.close();process.exit(er.length?1:0)})();
