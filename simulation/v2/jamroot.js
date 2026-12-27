// where jams begin in the real city (queue engine): CITY=bhubaneswar node jamroot.js load minutes
const W=require('./world.js')(),M=require('./meso.js'),load=+process.argv[2]||.35,m=new M(W,{seed:1,refreshPerTick:3});W.cities.forEach((c,i)=>m.setTarget(i,Math.round(c.target*load)));m.fill();m.step((+process.argv[3]||60)*60);
const T=['local','urban','city','bypass','state','NH','ramp'],R=new Map();let ring=0,tot=0;
const near=e=>W.realStops.reduce((b,s)=>{const d=(s[1]-W.nx[W.ea[e]])**2+(s[2]-W.ny[W.ea[e]])**2;return d<b[0]?[d,s[0]]:b},[1e18,''])[1];
for(let e=0;e<W.E;e++)if(m.blocked[e]>=0){tot+=m.onEdge[e];let k=e;const seen=new Set();while(m.blocked[k]>=0&&!seen.has(k)){seen.add(k);const h=m.head[k];const nx=m._next?m._next(h,k):m._lookup(m.cDest[h],m.cVar[h],W.eb[k]);if(nx<0)break;k=nx}
 if(seen.has(k)){ring+=m.onEdge[e];const q=Math.min(...[...seen].slice([...seen].indexOf(k)));R.set('RING@'+q,(R.get('RING@'+q)||0)+m.onEdge[e])}else R.set(k,(R.get(k)||0)+m.onEdge[e])}
console.log('cars',m.count,'behind blocked heads',tot,'in rings',ring);
for(const[k,v]of[...R].sort((a,b)=>b[1]-a[1]).slice(0,22)){const e=typeof k==='string'?+k.slice(5):k,b=W.eb[e];console.log(String(v).padStart(5),typeof k==='string'?'RING':'root',T[W.etier[e]],'lanes',W.elanes[e],'L'+W.eL[e].toFixed(0),'on',m.onEdge[e],'store',m.room[e]/10|0,'ratio',m.edgeSpeedRatio(e).toFixed(2),'at',(20.2961-W.ny[W.ea[e]]/110574).toFixed(5),(85.8245+W.nx[W.ea[e]]/104413).toFixed(5),near(e))}
