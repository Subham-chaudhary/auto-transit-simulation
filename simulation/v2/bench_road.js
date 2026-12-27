// "1,000 cars on a 10 km road": a closed 10 km loop so the number of cars stays fixed. Detailed engine only.
// node bench_road.js [cars] [mix cars|india]
const M=require('./micro2.js');const rnd=s=>()=>(s=(s*48271)%2147483647)/2147483647;
function build({lanes,tier,crossings,crossLanes=1}){const n=20,R0=10000/2/Math.PI,nx=[],ny=[],E=[];const v=[25,40,50,70,80,100,40];
 for(let i=0;i<n;i++){const a=i/n*2*Math.PI;nx.push(Math.cos(a)*R0);ny.push(Math.sin(a)*R0)}
 const add=(a,b,l,t)=>{const i=E.length;E.push({a,b,lanes:l,tier:t,rev:i+1},{a:b,b:a,lanes:l,tier:t,rev:i});return i};const main=[],cross=[];
 for(let i=0;i<n;i++)main.push(add(i,(i+1)%n,lanes,tier));
 if(crossings)for(let i=0;i<n;i++){const a=i/n*2*Math.PI;const o=nx.length;nx.push(Math.cos(a)*(R0+250),Math.cos(a)*(R0-250));ny.push(Math.sin(a)*(R0+250),Math.sin(a)*(R0-250));cross.push([add(o,i,crossLanes,1),add(o+1,i,crossLanes,1)])}
 const N=nx.length,csr=k=>{const st=[0],li=[];for(let x=0;x<N;x++){E.forEach((e,j)=>{if(e[k]===x)li.push(j)});st.push(li.length)}return[Int32Array.from(st),Int32Array.from(li)]};const[os,ol]=csr('a'),[is,il]=csr('b');
 return{main,cross,n,W:{E:E.length,N,nx,ny,ncity:new Int8Array(N),outStart:os,outList:ol,inStart:is,inList:il,ea:E.map(e=>e.a),eb:E.map(e=>e.b),eL:E.map(e=>Math.hypot(nx[e.b]-nx[e.a],ny[e.b]-ny[e.a])),ev:E.map(e=>v[e.tier]/3.6),elanes:E.map(e=>e.lanes),etier:E.map(e=>e.tier),erev:E.map(e=>e.rev),ename:E.map(()=>-1),names:[],ez0:E.map(()=>0),ez1:E.map(()=>0),cities:[],towers:[],places:[]}}}
function run({cars=1000,lanes=1,tier=5,crossings=false,crossRate=150,mode='agree',mix='cars',cfg={},minutes=15,warm=5,seed=7,trace}){
 const B=build({lanes,tier,crossings}),S=new M.Sim(M.microView(B.W),5,{junction:mode,towers:false,...cfg}),E=S.W.edges,R=rnd(seed);for(let k=0;k<B.W.E;k++)S.active.add(k);
 const kind=()=>mix==='cars'?'car':mix==='trucks'?(R()<.12?'truck':'car'):R()<.72?'bike':R()<.43?'auto':R()<.56?'car':R()<.7?'truck':'bus';
 for(const dir of[0,1])for(let l=0;l<lanes;l++){const m=Math.round(cars/2/lanes);for(let j=0;j<m;j++){const x=(j+.5)/m*B.n,i=Math.floor(x),k=B.main[dir?B.n-1-i:i]+dir;const c=S.spawn(kind(),[k],[],false);c.s=Math.max(c.k.len+.1,(x-i)*E[k].L);c.lane=c.lat=l;c.v=5;c.main=dir}}
 const next=(k,dir)=>{const i=B.main.indexOf(k-dir);return B.main[dir?(i+B.n-1)%B.n:(i+1)%B.n]+dir};
 const due=new Map();let dist=0,time=0,still=0,xs=0,xw=0,wmax=0;const steps=(minutes+warm)*300;
 for(let s=0;s<steps;s++){const t=s*.2;
  for(const c of S.cars)if(c.main!==undefined)while(c.r.length-c.i<4)c.r.push(next(c.r[c.r.length-1],c.main));
  if(crossings)B.cross.forEach((p,i)=>p.forEach((k,j)=>{const key=i*2+j;if(!due.has(key))due.set(key,t+3600/crossRate*R());if(t>=due.get(key)){const q=E[k].q[0]||[];if(!q.length||q[0].s-q[0].k.len>14){const c=S.spawn(kind(),[k,p[1-j]+1],[],false);c.fin=true;c.v=6;c.xt=t;due.set(key,t-3600/crossRate*Math.log(1-R()*.999))}}}));
  const before=S.cars.filter(c=>c.xt!==undefined);S.step(.2);const live=new Set(S.cars);if(t>warm*60)for(const c of before){if(!live.has(c)&&!c.dead){xs++;xw+=t-c.xt}}
  if(t>warm*60)for(const c of S.cars){if(c.main!==undefined){dist+=c.v*.2;time+=.2;if(c.v<1)still+=.2}else wmax=Math.max(wmax,c.still)}
  if(trace&&s%300===0)trace(S,t)}
 const v=dist/time*3.6;return{speed:+v.toFixed(1),limit:Math.round(E[0].v*3.6),flowPerLane:Math.round(v*cars/2/lanes/10),stopped:Math.round(still/time*100),crash:S.st.crash,crossDelay:xs?Math.round(xw/xs):0,crossCount:xs,crossMax:Math.round(wmax)}}
module.exports={run,build};
if(require.main===module){const cars=+(process.argv[2]||1000),mix=process.argv[3]||'cars';
 console.log(cars,'vehicles on 10 km,',mix);const show=(n,r)=>console.log(n.padEnd(46),JSON.stringify(r));
 for(const[l,t]of[[1,4],[2,2],[2,5],[3,5]])show((l*2)+' lanes in total, no junctions',run({cars,lanes:l,tier:t,mix}));
 for(const mode of['agree','box','signals'])for(const l of[1,2])show((l*2)+' lanes, a junction every 500 m, '+mode,run({cars,lanes:l,tier:2,crossings:true,mode,mix}))}
