// all numbers the results page needs -> summary.json
const fs=require('fs'),rd=f=>fs.existsSync(f)?fs.readFileSync(f,'utf8').trim().split('\n').filter(Boolean).map(l=>JSON.parse(l)):[];
const all=rd('res4.jsonl').filter(x=>x.load>=.2-1e-9),r=all.filter(x=>!x.tag),x3=all.filter(x=>x.tag),rc=[];
const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null,eq=(a,b)=>Math.abs(a-b)<1e-6,R1=x=>x===null||isNaN(x)?null:+x.toFixed(1);
const B=new Map(r.filter(x=>x.h===100&&x.jn==='signals').map(x=>[x.trip+x.seed+x.load.toFixed(3),x])),base=x=>B.get(x.trip+x.seed+x.load.toFixed(3));
// % trip time saved against the all-human run of the same trip, traffic and seed, with a 95% range
const gain=R=>{const a=R.filter(x=>x.took&&base(x)?.took).map(x=>(1-x.took/base(x).took)*100),m=mean(a);if(!a.length)return null;const sd=Math.sqrt(a.reduce((s,v)=>s+(v-m)**2,0)/Math.max(1,a.length-1)),c=(a.length>=20?2.09:a.length>=14?2.16:2.36)*sd/Math.sqrt(a.length);return{m:R1(m),lo:R1(m-c),hi:R1(m+c),n:a.length,min:R1(mean(R.filter(x=>x.took).map(x=>x.took/60))),free:R1(mean(R.map(x=>x.free/60))),unf:R.filter(x=>!x.took).length,crash:R.reduce((s,x)=>s+x.crash,0),stuck:R.reduce((s,x)=>s+x.removed,0),hours:Math.round(R.reduce((s,x)=>s+Object.values(x.acc).reduce((q,g)=>q+g[0],0),0)/3600)}};
const sel=(h,jn,L)=>r.filter(x=>x.h===h&&x.jn===jn&&eq(x.load,L));
const sp=(R,ok)=>{let s=0,d=0;for(const x of R)for(const k in x.acc){const q=k.split('|');if(ok(q[0],+q[1],+q[2])){s+=x.acc[k][0];d+=x.acc[k][1]}}return s>2000?R1(d/s*3.6):null};
const H=[100,90,80,70,60,50,40,30,20,10,0],O={t1:[],t2:[],trips:{},kind:{},road:{},group:[]};
for(const h of H){O.t1.push({h,keep:gain(sel(h,'signals',.2)),none:h<100?gain(sel(h,'agree',.2)):null});const L=+(.2*(1+(100-h)/100)).toFixed(4);O.t2.push({h,load:L,human:gain(sel(100,'signals',L)),keep:gain(sel(h,'signals',L)),none:h<100?gain(sel(h,'agree',L)):null})}
for(const t of'ABCDEFG')for(const L of[.2,.4]){const q=(h,jn)=>gain(sel(h,jn,L).filter(x=>x.trip===t));const z=r.find(x=>x.trip===t);(O.trips[t]??={from:z.from,to:z.to,km:z.km})[L]={human:q(100,'signals'),keep50:q(50,'signals'),keep:q(0,'signals'),none:q(0,'agree')}}
for(const L of[.2,.4])for(const [n,h,jn]of[['human',100,'signals'],['keep50',50,'signals'],['none50',50,'agree'],['keep',0,'signals'],['none',0,'agree']]){const R=sel(h,jn,L);(O.kind[L]??={})[n]=Object.fromEntries(['car','auto','bus','truck','bike'].map(k=>[k,sp(R,a=>a===k)]));(O.road[L]??={})[n]=Object.fromEntries([0,1,2,5,6].map(t=>[t,sp(R,(a,b)=>b===t)]))}
for(const L of[.2,.4])for(const jn of['signals','agree'])for(const h of H){const R=sel(h,jn,L);if(h<100&&h>0&&R.length)O.group.push({L,jn,h,human:sp(R,(a,b,c)=>c===1),eq:sp(R,(a,b,c)=>c===0)})}
// buses: every official route, driven at the bus speeds measured above for each kind of road, plus 20 s per named stop
process.env.CITY='bhubaneswar';const W=require('./v2/world.js')(),M=require('./v2/micro2.js'),Meso=require('./v2/meso.js'),X=new M.Hybrid(W,new Meso(W,{seed:1,refreshPerTick:3}),{}).V;
const near={1:1,0:1,2:2,3:2,4:5,5:5,6:6},bs={};for(const L of[.2,.4])for(const[n,h,jn]of[['human',100,'signals'],['keep50',50,'signals'],['none50',50,'agree'],['keep',0,'signals'],['none',0,'agree']]){const R=sel(h,jn,L),o={};for(const t of[1,2,5,6])o[t]=sp(R,(a,b)=>b===t&&a!=='bike');(bs[L]??={})[n]=o}
O.buses=[];for(const l of W.realBus.lines){const ch=M.chain(X,l.way,{vmax:16});if(!ch?.length)continue;const len={};let km=0;for(const k of ch){const e=X.edges[k],t=near[W.etier[k]]??1;len[t]=(len[t]||0)+e.L;km+=e.L}const q={n:l.n,ends:l.ends,km:R1(km/1000),deps:l.out.length+l.back.length};for(const L of[.2,.4])for(const s in bs[L]){let T=0;for(const t in len)T+=len[t]/(Math.min(bs[L][s][t],50)/3.6);(q[L]??={})[s]=R1(T/60)}O.buses.push(q)}
// extras
O.extra={};for(const L of[.2,.4]){const g={};for(const x of x3)if(eq(x.load,L)){const k=[x.tag,x.h,x.jn].join('|');(g[k]??=[]).push(x)}O.extra[L]=Object.fromEntries(Object.entries(g).map(([k,v])=>[k,gain(v)]))}
O.norm={};for(const L of[.2,.4]){O.norm[L]={};for(const[h,jn]of[[100,'signals'],[50,'signals'],[0,'agree']])O.norm[L][h+'|'+jn]=gain(sel(h,jn,L).filter(x=>x.seed<=2))}
O.crashes=rc.flatMap(x=>x.log.map(l=>({h:x.h,jn:x.jn,load:x.load,trip:x.trip,...l})));
O.runs={main:r.length,extra:x3.length,simHours:Math.round([...r,...x3].reduce((s,x)=>s+(x.took||x.limit),0)/3600),vehHours:Math.round([...r,...x3].reduce((s,x)=>s+Object.values(x.acc).reduce((q,g)=>q+g[0],0),0)/3600)};
fs.writeFileSync('summary.json',JSON.stringify(O));
const bt=(L,s)=>{let w=0,a=0;for(const b of O.buses){w+=b.deps*b[L][s];a+=b.deps}return R1(w/a)};
console.log('buses',O.buses.length,'mean min per departure',[.2,.4].map(L=>Object.keys(bs[L]).map(s=>s+' '+bt(L,s)).join(' ')).join(' | '));console.log(O.runs,JSON.stringify(O.extra),'\ncrashes',O.crashes.length);for(const c of O.crashes)console.log(JSON.stringify(c));
for(const t in O.trips)console.log(t,O.trips[t].from,'>',O.trips[t].to,O.trips[t].km,[.2,.4].map(L=>Object.entries(O.trips[t][L]).map(([k,g])=>k+' '+g?.min+'('+g?.m+'%)').join(' ')).join(' | '));
