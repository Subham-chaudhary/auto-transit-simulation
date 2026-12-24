// One saturated junction at a time, detailed engine only. Vehicles/hour that get through, per approach.
// node bench_junction.js [step=.2] [minutes=10] [cases] [modes]
const M=require('./micro2.js');
const DT=+(process.argv[2]||.2),MIN=+(process.argv[3]||10),LEN=300,WARM=120,BIKES=process.env.MIX==='india';
const rnd=s=>()=>(s=(s*48271)%2147483647)/2147483647;
const DIR={E:[1,0],W:[-1,0],N:[0,-1],S:[0,1]};
// arms: [direction, lanes, tier, hasIn, hasOut]
function build(arms){const nx=[0],ny=[0],E=[];
 for(const[d,lanes,tier,hin=1,hout=1]of arms){const n=nx.length;const[x,y]=DIR[d]||d;const l=Math.hypot(x,y);nx.push(x/l*LEN);ny.push(y/l*LEN);
  const v=[25,40,50,70,80,100,40][tier]/3.6,i=E.length;
  if(hin)E.push({a:n,b:0,lanes,tier,v,arm:d,in:true,rev:hout?i+1:-1});
  if(hout)E.push({a:0,b:n,lanes,tier,v,arm:d,in:false,rev:hin?i:-1})}
 const N=nx.length,csr=key=>{const st=[0],li=[];for(let n=0;n<N;n++){E.forEach((e,k)=>{if(e[key]===n)li.push(k)});st.push(li.length)}return[Int32Array.from(st),Int32Array.from(li)]};
 const[outStart,outList]=csr('a'),[inStart,inList]=csr('b');
 return{E:E.length,N,nx,ny,ncity:new Int8Array(N),outStart,outList,inStart,inList,ea:E.map(e=>e.a),eb:E.map(e=>e.b),eL:E.map(()=>LEN),ev:E.map(e=>e.v),elanes:E.map(e=>e.lanes),etier:E.map(e=>e.tier),
  erev:E.map(e=>e.rev),ename:E.map(()=>-1),names:[],ez0:E.map(()=>0),ez1:E.map(()=>0),cities:[],towers:[],places:[],def:E}}
const four=(a,b)=>[['W',a,a>1?2:1],['E',a,a>1?2:1],['N',b,b>1?2:1],['S',b,b>1?2:1]];
// turns: share of each exit arm, per approach arm
const std={W:{E:.7,N:.15,S:.15},E:{W:.7,N:.15,S:.15},N:{S:.7,E:.15,W:.15},S:{N:.7,E:.15,W:.15}};
const CASES={
 '1x1':{arms:four(1,1),turns:std},
 '2x2':{arms:four(2,2),turns:std},
 '2x1':{arms:four(2,1),turns:std},
 'T':{arms:[['W',1,1],['E',1,1],['S',1,0]],turns:{W:{E:.8,S:.2},E:{W:.8,S:.2},S:{E:.5,W:.5}}},
 'side-light':{arms:four(2,1),turns:std,rate:{N:150,S:150}},
 'merge':{arms:[['W',2,5,1,0],['E',2,5,0,1],[[-1,.3],1,6,1,0]],turns:{W:{E:1},'-1,0.3':{E:1}}},
 'drop':{arms:[['W',2,2,1,0],['E',1,1,0,1]],turns:{W:{E:1}}},
};
// Flow capacity the queue engine gives each approach (same formula as meso.js).
function queueCap(W){const w=e=>e.lanes*(e.tier===6?2:e.tier+1),ins=W.def.filter(e=>e.in),sum=ins.reduce((s,e)=>s+w(e),0);
 return ins.map(e=>1800*e.lanes*(ins.length<2?1:Math.min(1,Math.max(.2,2*w(e)/sum))))}
function run(name,mode,opt={}){const C=CASES[name],W=build(C.arms),V=M.microView(W),E=V.edges,S=new M.Sim(V,5,{junction:mode,towers:false,...opt}),R=rnd(7);
 const ins=W.def.map((e,k)=>({...e,k})).filter(e=>e.in),outs={};W.def.forEach((e,k)=>{if(!e.in)outs[String(e.arm)]=k});
 for(let k=0;k<W.E;k++)S.active.add(k);
 const done=ins.map(()=>0),head=ins.map(()=>0),maxHead=ins.map(()=>0),due=ins.map(()=>[]);
 const pick=a=>{const t=C.turns[String(a)];let x=R();for(const k in t)if((x-=t[k])<=0)return outs[k];return outs[Object.keys(t)[0]]};
 // drivers are already in the lane for their turn: right turns from the inner lane, left turns from the outer one
 const pickLane=(e,l)=>{if(e.lanes<2)return pick(e.arm);for(let i=0;i<30;i++){const k=pick(e.arm),f=W.def[k],n=DIR[e.arm]?[-DIR[e.arm][0],-DIR[e.arm][1]]:[1,0],o=DIR[f.arm]||[1,0],s=n[0]*o[1]-n[1]*o[0];if(s>.5&&l!==e.lanes-1||s<-.5&&l!==0)continue;return k}return pick(e.arm)};
 for(const e of ins)for(let l=0;l<e.lanes;l++)due[ins.indexOf(e)][l]=0;
 const steps=Math.round((WARM+MIN*60)/DT);let gone=0;
 for(let s=0;s<steps;s++){const t=s*DT;
  const tail=new Map();for(const c of S.cars){const key=c.e*8+c.lane,x=tail.get(key);if(x===undefined||c.s-c.k.len<x.r)tail.set(key,{r:c.s-c.k.len,v:c.v})}
  ins.forEach((e,i)=>{const rate=C.rate?.[e.arm];for(let l=0;l<e.lanes;l++){if(rate&&t<due[i][l])continue;const z=tail.get(e.k*8+l),gap=(z?z.r:1e3)-5.4;if(gap<10)continue;
    const to=pickLane(e,l);if(to===null)continue;const c=S.spawn(BIKES?(R()<.72?'bike':R()<.43?'auto':R()<.56?'car':R()<.7?'truck':'bus'):'car',[e.k,to],[],false);c.fin=true;c.lane=c.lat=l;c.a_=i;c.v=Math.min(e.v,z?Math.sqrt(z.v*z.v+2*1.5*gap):e.v,Math.sqrt(3.2*(gap+(z?0:200))));const p=S.pos(c);c.x=p.x;c.y=p.y;
    if(rate)due[i][l]=t+3600/rate*e.lanes*(.5+R())}});
  const before=new Set(S.cars);S.step(DT);
  const now=new Set(S.cars);for(const c of before)if(!now.has(c)&&!c.dead&&t>=WARM)done[c.a_]++;
  ins.forEach((e,i)=>{let stuck=false;for(const c of S.cars)if(c.e===e.k&&c.v<.5&&LEN-c.s<20&&!c.dead)stuck=true;head[i]=stuck?head[i]+DT:0;maxHead[i]=Math.max(maxHead[i],head[i])});
 }
 return{per:done.map(n=>Math.round(n*60/MIN)),wait:Math.round(Math.max(...maxHead)),crash:S.st.crash,dead:S.cars.filter(c=>c.dead).length}}
module.exports={run,CASES,build,queueCap};
if(require.main===module){const cases=process.argv[4]?process.argv[4].split(','):Object.keys(CASES),A=require('./arms.js'),modes=(process.argv[5]||'people,alone,network').split(',');
 for(const name of cases){const W=build(CASES[name].arms),q=queueCap(W).map(Math.round),qs=q.reduce((a,b)=>a+b,0);
  console.log(name.padEnd(11),'queue engine total',qs,'per approach',q.join('/'));
  for(const m of modes){const r=run(name,A[m]?A[m].junction:m,A[m]||{}),tot=r.per.reduce((a,b)=>a+b,0);console.log('   ',m.padEnd(8),'total',String(tot).padStart(5),'per approach',r.per.join('/').padEnd(22),'longest wait',r.wait+'s','crash',r.crash)}}}
