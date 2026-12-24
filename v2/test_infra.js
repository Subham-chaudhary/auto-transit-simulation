// node test_infra.js [scale]  -- every Infra option keeps the world rules, and cars can use the result
const World2=require('./world2.js'),SL=require('./streetlife.js'),Infra=require('./infra.js'),Meso=require('./meso.js');
let failed=0;const check=(ok,msg)=>{if(!ok){failed++;console.log('  FAIL '+msg)}};
function crossings(W){
 const{nx,ny,ea,eb,ez0,ez1,erev}=W,C=150,grid=new Map();
 for(let e=0;e<W.E;e++){if(erev[e]>=0&&erev[e]<e)continue;const a=ea[e],b=eb[e];
  for(let i=Math.floor((Math.min(nx[a],nx[b])-1)/C);i<=Math.floor((Math.max(nx[a],nx[b])+1)/C);i++)
   for(let j=Math.floor((Math.min(ny[a],ny[b])-1)/C);j<=Math.floor((Math.max(ny[a],ny[b])+1)/C);j++){const k=i+','+j;let l=grid.get(k);if(!l)grid.set(k,l=[]);l.push(e)}}
 const bad=new Set();
 const near=(px,py,a,b)=>{const vx=nx[b]-nx[a],vy=ny[b]-ny[a];let t=((px-nx[a])*vx+(py-ny[a])*vy)/(vx*vx+vy*vy);t=Math.max(0,Math.min(1,t));return[Math.hypot(px-nx[a]-vx*t,py-ny[a]-vy*t),t]};
 for(const l of grid.values())for(let i=0;i<l.length;i++)for(let j=0;j<i;j++){
  const e=l[i],f=l[j],a=ea[e],b=eb[e],c=ea[f],d=eb[f],shared=a===c||a===d||b===c||b===d,hits=[];
  if(!shared){const rx=nx[b]-nx[a],ry=ny[b]-ny[a],sx=nx[d]-nx[c],sy=ny[d]-ny[c],den=rx*sy-ry*sx;
   if(Math.abs(den)>1e-9){const t=((nx[c]-nx[a])*sy-(ny[c]-ny[a])*sx)/den,u=((nx[c]-nx[a])*ry-(ny[c]-ny[a])*rx)/den;if(t>=0&&t<=1&&u>=0&&u<=1)hits.push([t,u])}}
  for(const[n,t]of[[a,0],[b,1]])if(n!==c&&n!==d){const p=near(nx[n],ny[n],c,d);if(p[0]<.5)hits.push([t,p[1]])}
  for(const[n,u]of[[c,0],[d,1]])if(n!==a&&n!==b){const p=near(nx[n],ny[n],a,b);if(p[0]<.5)hits.push([p[1],u])}
  for(const[t,u]of hits)if(Math.abs(ez0[e]+(ez1[e]-ez0[e])*t-ez0[f]-(ez1[f]-ez0[f])*u)<4.5-1e-4)bad.add(e+':'+f)}
 return bad.size}
function reach(W,start,list,end){const seen=new Uint8Array(W.N),st=[0];seen[0]=1;let n=1;
 while(st.length){const u=st.pop();for(let q=start[u];q<start[u+1];q++){const v=end[list[q]];if(!seen[v]){seen[v]=1;n++;st.push(v)}}}return n}
const CASES={
 'roundabout 1 lane':{roundabouts:{where:['highway','slips','big'],lanes:1}},
 'roundabout 2 lanes + bypass':{roundabouts:{where:['highway','slips','big'],lanes:2,bypass:true}},
 'turn lanes':{turnLanes:{where:['highway','slips','big']}},
 'ramps':{ramps:{where:['highway','slips'],twoLane:true,longer:250,separate:true}},
 'fly-overs':{grade:{where:'big'}},
 'all together':{grade:{where:'big',max:20},ramps:{where:'highway',twoLane:true},roundabouts:{where:['highway','slips'],lanes:2,bypass:true},turnLanes:{where:'big'}}};
for(const scale of(process.argv[2]?[+process.argv[2]]:[.1,1]))for(const[name,opt]of Object.entries(CASES)){
 const W=World2.build({seed:1,scale});SL.apply(W);const before={x:crossings(W),lots:W.lots.length,places:W.places.length,cross:W.crossings.length,N:W.N,E:W.E};
 Infra.apply(W,opt);
 const tag=`${name} @${scale}: `;
 for(const k of['nx','ny','nz','eL','ev','ez0','ez1'])check(W[k].every(Number.isFinite),tag+'NaN in '+k);
 check(W.nx.length===W.N&&W.ea.length===W.E&&W.zoneOf.length===W.N&&W.zebra.start.length===W.E+1,tag+'array sizes');
 for(const[start,list,key]of[[W.outStart,W.outList,W.ea],[W.inStart,W.inList,W.eb]]){const seen=new Uint8Array(W.E);let ok=start[W.N]===W.E;
  for(let n=0;n<W.N;n++)for(let q=start[n];q<start[n+1];q++){if(key[list[q]]!==n||seen[list[q]])ok=false;seen[list[q]]=1}check(ok,tag+'adjacency')}
 let rev=true,cont=true,minL=1e9,minOld=1e9,cw=true;
 for(let e=0;e<W.E;e++){const r=W.erev[e];if(r>=0&&(W.erev[r]!==e||W.ea[r]!==W.eb[e]||W.eb[r]!==W.ea[e]))rev=false;
  if(W.ez0[e]!==W.nz[W.ea[e]]||W.ez1[e]!==W.nz[W.eb[e]])cont=false;minL=Math.min(minL,W.eL[e]);
  if(W.ringEdge[e]){const R=W.rings[W.ringEdge[e]-1],a=W.ea[e],b=W.eb[e];if((W.nx[a]-R.x)*(W.ny[b]-R.y)-(W.ny[a]-R.y)*(W.nx[b]-R.x)<=0||r>=0)cw=false}}
 check(rev,tag+'reverse roads');check(cont,tag+'height continuity');check(cw,tag+'ring not one-way clockwise');check(minL>=12,tag+'shortest road '+minL.toFixed(1));
 check(reach(W,W.outStart,W.outList,W.eb)===W.N&&reach(W,W.inStart,W.inList,W.ea)===W.N,tag+'not strongly connected');
 const x=crossings(W);check(x<=before.x,tag+x+' crossing violations');
 check(W.places.length===before.places&&W.places.every(p=>p.node>=0&&p.node<W.N&&(p.kind==='school'||W.ncity[p.node]===p.city)),tag+'places');
 check(W.lots.every(l=>l.node>=0&&l.node<W.N),tag+'car parks');
 check(W.drives.edge.every((e,i)=>e<W.E&&W.etier[e]===0&&W.drives.s[i]>=0&&W.drives.s[i]<=W.eL[e]),tag+'driveways');
 check(W.crossings.every(c=>c.edge<W.E&&c.s>=0&&c.s<=W.eL[c.edge]&&c.node<W.N),tag+'crossings');
 check(W.schools.every(s=>s.node<W.N&&s.edges.every(e=>e<W.E)),tag+'schools');
 check(W.zoneNode.every((n,z)=>n>=0&&W.ncity[n]===W.zoneCity[z]),tag+'zone centres');
 check([...W.interchanges,...W.separations].every(q=>q.node>=0&&q.node<W.N),tag+'interchange nodes');
 const m=new Meso(W,{seed:1});Infra.tune(m);W.cities.forEach((c,i)=>m.setTarget(i,Math.round(c.target*.12)));m.fill();m.step(600);
 check(m.stats.arrived>0&&m.stats.gaveUp<m.stats.arrived*.02+5,tag+'queue engine '+m.stats.arrived+' arrived, '+m.stats.gaveUp+' gave up');
 const count={};for(const b of W.infra.built)count[b.type]=(count[b.type]||0)+1;
 console.log(name.padEnd(28),'scale',scale,'built',JSON.stringify(count),'N',before.N,'->',W.N,'E',before.E,'->',W.E,'shortest',minL.toFixed(1),'m; arrived',m.stats.arrived,'skipped',JSON.stringify(W.infra.skipped));
}
// same input, same output
{const make=()=>{const W=World2.build({seed:1,scale:.1});SL.apply(W);return Infra.apply(W,CASES['all together'])},a=make(),b=make();
 check(a.N===b.N&&a.E===b.E&&['nx','ny','ea','eb','zoneOf'].every(k=>a[k].every((v,i)=>v===b[k][i])),'not deterministic')}
// cars on a roundabout and the other layouts, detailed engine
const B=require('./bench_infra.js');
for(const layout of['ring1','ring2','turn','fly'])for(const who of['people','network']){
 const r=B.junction({layout,who,mix:'india',demand:1600,seed:1,min:3,size:'big'});
 console.log('detailed',layout,who,'veh/h',r.flow,'longest wait',r.wait,'crashes',r.crash,'left standing',r.stuck);
 check(r.flow>800&&r.stuck===0,'detailed '+layout+' '+who+' flow '+r.flow+' stuck '+r.stuck)}
console.log(failed?`\n${failed} CHECK(S) FAILED`:'\nALL CHECKS PASSED');process.exit(failed?1:0);
