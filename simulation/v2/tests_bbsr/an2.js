const fs=require('fs'),r=fs.readFileSync('res.jsonl','utf8').trim().split('\n').map(l=>JSON.parse(l)).filter(x=>!x.tag);
const J=JSON.parse(fs.readFileSync('jobs.json')),id=j=>[j.trip,j.h,j.jn,j.load,j.seed,j.tag||''].join('|'),ids=new Set(r.map(x=>x.id));console.log('results',r.length,'missing jobs',J.filter(j=>!ids.has(id(j))).length);
const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:NaN,p=(x,n=6,d=1)=>(isNaN(x)?'-':x.toFixed(d)).padStart(n);
const sel=(h,jn,load)=>r.filter(x=>x.h===h&&x.jn===jn&&Math.abs(x.load-load)<1e-6);
const sp=(R,ok=()=>true)=>{let s=0,d=0;for(const x of R)for(const k in x.acc){const q=k.split('|');if(!ok(q[0],+q[1],+q[2]))continue;s+=x.acc[k][0];d+=x.acc[k][1]}return s>2000?d/s*3.6:NaN};
const med=a=>{a=[...a].sort((x,y)=>x-y);const n=a.length;return n?(n%2?a[n>>1]:(a[n/2-1]+a[n/2])/2):NaN};
const base=(x,load)=>r.find(y=>y.trip===x.trip&&y.seed===x.seed&&y.h===100&&y.jn==='signals'&&Math.abs(y.load-load)<1e-6);
const cmp=(R,load)=>{const a=[];for(const x of R){const b=base(x,load);if(b&&b.took&&x.took)a.push(x.took/b.took)}const m=mean(a),sd=Math.sqrt(mean(a.map(v=>(v-m)**2))*a.length/(a.length-1));return `n${a.length} mean ${m.toFixed(3)} +-${(1.96*sd/Math.sqrt(a.length)).toFixed(3)} median ${med(a).toFixed(3)}`};
console.log('\nTEST1 paired ratio');for(const jn of['signals','agree'])for(let h=100;h>=0;h-=10)console.log(jn,h,cmp(sel(h,jn,.2),.2));
console.log('\nTEST2 rising: k load | allhuman same load vs mixed (paired) | absolute min mean');
for(let k=0;k<=10;k++){const L=+(.2*(1+.1*k)).toFixed(4),h=100-10*k,o=[];for(const jn of['signals','agree']){const R=sel(h,jn,L);o.push(jn+' '+(R.length?cmp(R,L):'none')+' min '+p(mean(R.filter(x=>x.took).map(x=>x.took/60)))+' unf '+R.filter(x=>!x.took).length+' cr '+R.reduce((a,x)=>a+x.crash,0)+' rm '+R.reduce((a,x)=>a+x.removed,0))}const B=sel(100,'signals',L);console.log(h,L,'base min',p(mean(B.filter(x=>x.took).map(x=>x.took/60))),'n',B.length,'unf',B.filter(x=>!x.took).length,'|',o.join(' | '))}
console.log('\nLOAD .4');for(const jn of['signals','agree'])for(const h of[100,80,50,20,0]){const R=sel(h,jn,.4);if(R.length)console.log(jn,h,cmp(R,.4),'kmh',p(sp(R)),'unf',R.filter(x=>!x.took).length,'cr',R.reduce((a,x)=>a+x.crash,0))}
for(const L of[.2,.4]){console.log('\nBY VEHICLE km/h load',L);for(const jn of['signals','agree'])for(const h of[100,80,50,20,0]){const R=sel(h,jn,L);if(R.length)console.log(jn.padEnd(8),String(h).padStart(3),['car','auto','bus','truck','bike'].map(k=>k+p(sp(R,a=>a===k))).join(' '))}
console.log('BY ROAD km/h load',L,'local urban city bypass state highway ramp');for(const jn of['signals','agree'])for(const h of[100,80,50,20,0]){const R=sel(h,jn,L);if(R.length)console.log(jn.padEnd(8),String(h).padStart(3),[0,1,2,3,4,5,6].map(t=>p(sp(R,(a,b)=>b===t))).join(' '))}
console.log('HUMAN vs EQUIPPED km/h');for(const jn of['signals','agree'])for(const h of[90,80,70,50,20,10]){const R=sel(h,jn,L);if(R.length)console.log(jn.padEnd(8),h,'human',p(sp(R,(a,b,c)=>c===1)),'equipped',p(sp(R,(a,b,c)=>c===0)))}}
console.log('\nODD ROWS (removed>=3 or crash, load .2)');for(const x of r)if(x.load===.2&&(x.removed>=3))console.log(x.id,'took',p((x.took||0)/60),'crash',x.crash,'rm',x.removed,'base',p((base(x,.2)?.took||0)/60));
console.log('crash runs',r.filter(x=>x.crash).length,'of',r.length);
