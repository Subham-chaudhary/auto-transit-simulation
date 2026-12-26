const fs=require('fs');const R=fs.readFileSync('res4.jsonl','utf8').trim().split('\n').map(JSON.parse).filter(r=>!r.tag);
const vh=r=>Object.values(r.acc).reduce((a,v)=>a+v[0],0)/3600;
const key=r=>[r.trip,r.load,r.seed].join('|');const g={};
for(const r of R)(g[r.jn+'|'+r.load+'|'+r.h]??={})[key(r)]=r;
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
for(const l of [.2,.4]){for(const jn of ['signals','agree'])for(const h of [100,90,80,70,60,50,40,30,20,10,0]){
 const G=g[jn+'|'+l+'|'+h],B=g['signals|'+l+'|100'];if(!G||!B)continue;
 const ks=Object.keys(G).filter(k=>B[k]);const d=ks.map(k=>1-G[k].took/B[k].took);const m=mean(d),sd=Math.sqrt(d.reduce((a,x)=>a+(x-m)**2,0)/Math.max(1,d.length-1)),ci=2.09*sd/Math.sqrt(d.length);
 const rs=ks.map(k=>G[k]);const V=rs.reduce((a,r)=>a+vh(r),0),C=rs.reduce((a,r)=>a+r.crash,0);
 console.log(l,jn,h,'n',ks.length,'min',(mean(rs.map(r=>r.took))/60).toFixed(1),'base',(mean(ks.map(k=>B[k].took))/60).toFixed(1),'gain%',(100*m).toFixed(1),'+-',(100*ci).toFixed(1),'crash',C,'runsWithCrash',rs.filter(r=>r.crash).length,'vh',V.toFixed(0),'per1000vh',(1000*C/V).toFixed(2),'removed',rs.reduce((a,r)=>a+r.removed,0),'unfin',rs.filter(r=>r.took>=r.limit).length)}}
for(const l of [.2,.4])for(const t of 'ABCDEFG'){const f=(jn,h)=>{const x=Object.values(g[jn+'|'+l+'|'+h]||{}).filter(r=>r.trip==t);return x.length?(mean(x.map(r=>r.took))/60).toFixed(1)+'('+x.map(r=>(r.took/60).toFixed(0))+')':'-'};console.log(l,t,f('signals',100),f('signals',0),f('agree',0))}
