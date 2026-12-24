// A whole small city with EVERY vehicle in the detailed engine: a fixed fleet, each starting a new trip when it arrives.
// node patch.js <vehicles> <arm> <minutes> <seed> [cfg json] [city]
const World2=require('./world2.js'),M=require('./micro2.js'),A=require('./arms.js');
const W=World2.build({seed:1,scale:.1});
function run(n,cfg,minutes,seed,city=0){let sd=seed*7919+1;const R=()=>(sd=(sd*48271)%2147483647)/2147483647;const V=M.microView(W),E=V.edges;const S=new M.Sim(V,seed,cfg);
 const inC=E.filter(e=>W.ncity[e.a]===city&&W.ncity[e.b]===city);for(const e of inC)S.active.add(e.id);const nodes=[...new Set(inC.map(e=>e.a))];
 const bad=e=>!S.active.has(e.id),kind=()=>{const u=R();return u<.72?'bike':u<.84?'auto':u<.93?'car':u<.98?'truck':'bus'};
 let trips=0,delay=0,free=0,wait=[],owed=n;const meas=Math.round(minutes*300),warm=1500;
 const put=()=>{for(let t=0;t<8;t++){const a=nodes[R()*nodes.length|0],b=nodes[R()*nodes.length|0];if(a===b)continue;const k=kind(),h=R()*1e6|0;const r=M.path(V,a,b,{vmax:M.VEH[k].vmax/3.6,bad,pen:e=>1+.4*((Math.imul(e.id>>1,2654435761)^h)>>>8&255)/255});if(!r||r.length<4)continue;const e=E[r[0]],s=15+R()*Math.max(1,e.L-50),q=e.q[0]||[];if(e.L<60||e.lanes>1||e.v>12||e.q.some(l=>l.some(o=>o.s<s?s-o.s<45:o.s-s<16)))continue;if(s<45&&V.nodes[e.a].inn.some(j=>E[j].q.some(l=>l.some(o=>E[j].L-o.s+s<55))))continue; // trips start on quiet streets, in a real gap
   const c=S.spawn(k,r,[],false);c.fin=true;c.s=s;c.x0=S.t;c.f0=M.measure(V,r,Math.min(99,M.VEH[k].vmax/3.6)).t;(e.q[0]||=[]).push(c);e.q[0].sort((x,y)=>x.s-y.s);return true}return false};
 let dist=0,time=0,stuckMax=0,t0=Date.now();
 for(let s=0;s<warm+meas;s++){for(let k=0;k<12&&owed>0;k++)if(put())owed--;const live=S.cars.slice();S.step(.2);const now=new Set(S.cars);for(const c of live)if(!now.has(c)){owed++;if(s>warm&&!c.dead&&c.x0>=0&&c.still<200){trips++;delay+=S.t-c.x0;free+=c.f0}}
  if(s===warm){S.st.crash=0;S.st.removed=0}if(s>warm)for(const c of S.cars){dist+=c.v*.2;time+=.2;if(c.still>stuckMax)stuckMax=c.still}}
 return{n,trips,perVeh:+(trips/n).toFixed(2),ratio:+(delay/free).toFixed(2),minTrip:+(delay/trips/60).toFixed(2),speed:+(dist/time*3.6).toFixed(1),crash:S.st.crash,km:Math.round(dist/1000),removed:S.st.removed,longest:Math.round(stuckMax),ms:Date.now()-t0}}
module.exports={run,W};
if(require.main===module){const[n,arm,min,seed,j,city]=process.argv.slice(2);console.log(n,arm,j||'',JSON.stringify(run(+n,{...A[arm],...(j?JSON.parse(j):{})},+(min||10),+(seed||1),+(city||0))))}
