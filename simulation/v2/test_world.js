// node test_world.js  -- checks World2 at scale .1 and 1
const World2=require('./world2.js');
let failed=0;
const check=(ok,msg)=>{if(!ok){failed++;console.log('  FAIL '+msg)}};

// independent crossing test: every pair of edges in the same 150 m cell
function crossings(W){
 const{nx,ny,ea,eb,ez0,ez1,erev}=W,C=150,grid=new Map();
 for(let e=0;e<W.E;e++){if(erev[e]>=0&&erev[e]<e)continue;const a=ea[e],b=eb[e];
  for(let i=Math.floor((Math.min(nx[a],nx[b])-1)/C);i<=Math.floor((Math.max(nx[a],nx[b])+1)/C);i++)
   for(let j=Math.floor((Math.min(ny[a],ny[b])-1)/C);j<=Math.floor((Math.max(ny[a],ny[b])+1)/C);j++){const k=i+','+j;let l=grid.get(k);if(!l)grid.set(k,l=[]);l.push(e)}}
 const bad=new Map();let separated=new Set();
 const near=(px,py,a,b)=>{const vx=nx[b]-nx[a],vy=ny[b]-ny[a];let t=((px-nx[a])*vx+(py-ny[a])*vy)/(vx*vx+vy*vy);t=Math.max(0,Math.min(1,t));return[Math.hypot(px-nx[a]-vx*t,py-ny[a]-vy*t),t]};
 for(const l of grid.values())for(let i=0;i<l.length;i++)for(let j=0;j<i;j++){
  const e=l[i],f=l[j],a=ea[e],b=eb[e],c=ea[f],d=eb[f];
  const shared=a===c||a===d||b===c||b===d;
  const hits=[];
  if(!shared){const rx=nx[b]-nx[a],ry=ny[b]-ny[a],sx=nx[d]-nx[c],sy=ny[d]-ny[c],den=rx*sy-ry*sx;
   if(Math.abs(den)>1e-9){const t=((nx[c]-nx[a])*sy-(ny[c]-ny[a])*sx)/den,u=((nx[c]-nx[a])*ry-(ny[c]-ny[a])*rx)/den;if(t>=0&&t<=1&&u>=0&&u<=1)hits.push([t,u])}}
  // touching or overlapping: an end of one lying on the other
  for(const[n,t]of[[a,0],[b,1]])if(n!==c&&n!==d){const p=near(nx[n],ny[n],c,d);if(p[0]<.5)hits.push([t,p[1]])}
  for(const[n,u]of[[c,0],[d,1]])if(n!==a&&n!==b){const p=near(nx[n],ny[n],a,b);if(p[0]<.5)hits.push([p[1],u])}
  for(const[t,u]of hits){const dz=Math.abs(ez0[e]+(ez1[e]-ez0[e])*t-ez0[f]-(ez1[f]-ez0[f])*u);if(dz<4.5-1e-4)bad.set(e+':'+f,[e,f,dz]);else separated.add(e+':'+f)}}
 return{bad:[...bad.values()],separated:separated.size}}

function reach(W,start,list,end){const seen=new Uint8Array(W.N),st=[0];seen[0]=1;let n=1;
 while(st.length){const u=st.pop();for(let q=start[u];q<start[u+1];q++){const v=end[list[q]];if(!seen[v]){seen[v]=1;n++;st.push(v)}}}return n}

for(const scale of[.1,1]){
 console.log(`\n=== scale ${scale} ===`);
 let t=process.hrtime.bigint();const W=World2.build({seed:1,scale});const ms=Number(process.hrtime.bigint()-t)/1e6;
 check(ms<2500,'build time '+ms.toFixed(0)+' ms');
 for(const k of['nx','ny','nz','eL','ev','ez0','ez1'])check(W[k].every(Number.isFinite),'NaN in '+k);
 for(const k of['s','len'])check(W.drives[k].every(Number.isFinite),'NaN in drives.'+k);
 check(W.lots.every(l=>[l.x,l.y,l.w,l.h,l.rot].every(Number.isFinite)),'NaN in lots');
 check(W.towers.every(l=>[l.x,l.y,l.r].every(Number.isFinite)),'NaN in towers');
 check(W.names.length<32767,'too many names');
 // CSR
 for(const[start,list,key,label]of[[W.outStart,W.outList,W.ea,'out'],[W.inStart,W.inList,W.eb,'in']]){
  check(start.length===W.N+1&&start[0]===0&&start[W.N]===W.E&&list.length===W.E,label+' CSR sizes');
  const seen=new Uint8Array(W.E);let ok=true;
  for(let n=0;n<W.N;n++)for(let q=start[n];q<start[n+1];q++){if(key[list[q]]!==n||seen[list[q]])ok=false;seen[list[q]]=1}
  check(ok,label+' CSR contents')}
 let rev=true,cont=true,minL=1e9,oneway=0,ramps=true;
 for(let e=0;e<W.E;e++){const r=W.erev[e];
  if(r<0){oneway++;if(W.etier[e]!==6)ramps=false}else if(W.erev[r]!==e||W.ea[r]!==W.eb[e]||W.eb[r]!==W.ea[e]||W.ez0[r]!==W.ez1[e])rev=false;
  if(W.ez0[e]!==W.nz[W.ea[e]]||W.ez1[e]!==W.nz[W.eb[e]])cont=false;
  minL=Math.min(minL,W.eL[e])}
 check(rev,'erev');check(cont,'height continuity');check(ramps,'one-way edge that is not a ramp');check(minL>=25,'shortest edge '+minL.toFixed(1));
 check(reach(W,W.outStart,W.outList,W.eb)===W.N,'not all reachable from node 0');
 check(reach(W,W.inStart,W.inList,W.ea)===W.N,'node 0 not reachable from all');
 const x=crossings(W);
 check(!x.bad.length,x.bad.length+' crossing violations, e.g. '+x.bad.slice(0,4).map(([e,f,dz])=>`t${W.etier[e]}/t${W.etier[f]} dz=${dz.toFixed(1)} @${W.nx[W.ea[e]]|0},${W.ny[W.ea[e]]|0} c${W.ecity[e]}`).join('; '));
 // left-hand traffic at interchanges: a ramp leaving a two-way road bears left of travel
 let left=0,right=0;
 for(let e=0;e<W.E;e++)if(W.erev[e]<0){const a=W.ea[e],b=W.eb[e],vx=W.nx[b]-W.nx[a],vy=W.ny[b]-W.ny[a];
  for(let q=W.outStart[a];q<W.outStart[a+1];q++){const h=W.outList[q];if(W.erev[h]<0||(W.etier[h]!==2&&W.etier[h]!==5))continue;
   const p=W.eb[h],dx=W.nx[p]-W.nx[a],dy=W.ny[p]-W.ny[a];
   if((dx*vx+dy*vy)/Math.hypot(dx,dy)/Math.hypot(vx,vy)<.9)continue;
   (vx*dy-vy*dx>0)?left++:right++}}
 check(right===0&&left>0,`exit ramps left=${left} right=${right}`);
 // places, zones, lots
 const rows=W.cities.map(c=>{let nodes=0,lane=0;for(let i=0;i<W.N;i++)if(W.ncity[i]===c.id)nodes++;
  for(let e=0;e<W.E;e++)if(W.ecity[e]===c.id)lane+=W.eL[e]*W.elanes[e];
  const places=W.places.filter(p=>p.city===c.id).length,zones=W.zoneCity.filter(z=>z===c.id).length;
  const per=lane/c.target;
  check(per>=30&&per<=45,c.name+' lane per car '+per.toFixed(1));
  check(places>=(c.name==='Bhulpur'?15:40),c.name+' places '+places);
  if(scale===1)check(zones>=(c.name==='Bhulpur'?30:60)&&zones<=100,c.name+' zones '+zones);
  return{city:c.name,kind:c.kind,'r km':+(c.r/1000).toFixed(2),target:c.target,nodes,'lane km':Math.round(lane/1000),'m/car':+per.toFixed(1),places,zones,
   lots:W.lots.filter(l=>l.city===c.id).length,flyover:W.separations.filter(s=>s.city===c.id&&s.z>0).length,underpass:W.separations.filter(s=>s.city===c.id&&s.z<0).length,interchange:W.interchanges.filter(s=>s.city===c.id).length,towers:W.towers.filter(t=>t.name.startsWith(c.name)).length}});
 console.table(rows);
 check(W.zoneNode.every((n,z)=>W.ncity[n]===W.zoneCity[z]),'zoneNode city');
 check(W.zoneOf.every((z,i)=>W.ncity[i]<0?z===-1:z>=0&&W.zoneCity[z]===W.ncity[i]),'zoneOf');
 check(W.places.every(p=>p.node>=0&&p.node<W.N&&W.ncity[p.node]===p.city),'place nodes');
 check(new Set(W.places.map(p=>p.name)).size===W.places.length,'duplicate place names');
 check(W.drives.edge.every((e,i)=>W.etier[e]===0&&W.drives.s[i]>=0&&W.drives.s[i]<=W.eL[e]),'drives');
 const d=[];for(const[p,q]of[[0,1],[1,2],[0,3],[1,4],[3,4],[4,5],[2,5]])d.push(+(Math.hypot(W.cities[p].x-W.cities[q].x,W.cities[p].y-W.cities[q].y)/1000).toFixed(1));
 if(scale===1)check(d.every(v=>v>=25&&v<=45),'city spacing '+d);
 console.log(`build ${ms.toFixed(0)} ms | N ${W.N} | E ${W.E} (one-way ${oneway}) | zones ${W.Z} | places ${W.places.length} | lots ${W.lots.length} | drives ${W.drives.n} | towers ${W.towers.length} | min edge ${minL.toFixed(1)} m | grade-separated pairs ${x.separated} | violations ${x.bad.length} | safety-net removals ${W.fixes} | link km ${d}`);
 if(scale===1)check(W.N>=25000&&W.N<=40000,'node count '+W.N);
 // determinism
 const V=World2.build({seed:1,scale});
 check(V.N===W.N&&V.E===W.E&&['nx','ny','ea','eb','ez0','zoneOf'].every(k=>V[k].every((v,i)=>v===W[k][i]))&&JSON.stringify(V.places)===JSON.stringify(W.places),'not deterministic');
}
// other seeds must also be clean
for(const seed of[2,3,4,5])for(const scale of[.1,1]){const W=World2.build({seed,scale}),x=crossings(W),ok=reach(W,W.outStart,W.outList,W.eb)===W.N&&reach(W,W.inStart,W.inList,W.ea)===W.N;
 let m=1e9;for(const v of W.eL)m=Math.min(m,v);
 check(!x.bad.length&&ok&&m>=25,`seed ${seed} scale ${scale}: violations ${x.bad.length}, connected ${ok}, min edge ${m.toFixed(1)}`)}
console.log(failed?`\n${failed} CHECK(S) FAILED`:'\nALL CHECKS PASSED');
process.exit(failed?1:0);
