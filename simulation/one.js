// Phase 1 check: one vehicle, every ordered pair of places, every vehicle type
const S=require('./sim.js'),W=S.buildWorld();let n=0,bad=[],worst=0,sum=0;const pl=[...new Set(W.places.map(p=>p.node))];
for(const a of pl)for(const b of pl){if(a===b)continue;const kind=Object.keys(S.VEH)[n%4],r=S.alternatives(W,[a,b],S.VEH[kind].vmax*S.KMH)[0];const s=new S.Sim(W,1);let d=null;s.onArrive=l=>d=l;s.startTrip(kind,r.r,[b]);let k=0;while(!d&&k++<15000)s.step(.2);n++;if(!d)bad.push([a,b,kind]);else{const q=d.t/r.t;sum+=q;worst=Math.max(worst,q)}}
console.log('trips',n,'failed',bad.length,bad.slice(0,5),'actual/estimate mean',(sum/(n-bad.length)).toFixed(2),'worst',worst.toFixed(2));
