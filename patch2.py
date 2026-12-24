s=open('sim.js').read()
def r(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a[:80])
    s=s.replace(a,b)
r(" for(const n of nodes){n.deg"," // chargers and restaurants\n W.stations=[];W.food=[];for(const c of cities){const f=n=>Math.hypot(n.x-c.x,n.y-c.y)<760;\n  for(const[nm,dx,dy]of[['Charging station',-300,-300],['Highway charger',480,60]].slice(0,c.kind==='organic'?1:2)){const s={node:near(c,c.x+dx,c.y+dy,f),name:c.name+' '+nm.toLowerCase(),short:nm,c:c.id,bays:3};W.stations.push(s);W.places.push({...s,kind:'charge'})}\n  for(const[nm,dx,dy]of[['Dhaba',-160,330],['Cafe',170,-170]]){const s={node:near(c,c.x+dx,c.y+dy,f),name:c.name+' '+nm.toLowerCase(),short:nm,c:c.id};W.food.push(s);W.places.push({...s,kind:'food'})}}\n for(const n of nodes){n.deg")
r(" humans:0};"," rush:0,               // share of other vehicles that also ask for priority\n autoCharge:true,      // cars go and charge before they run out\n range:45,             // kilometres on a full battery (small, to suit this small map)\n humans:0};")
r("still:0,t0:this.t,","still:0,t0:this.t,bat:mine?1:.12+.88*this.R(),")
r("c.human=true;this.cars","c.human=true;if(!mine&&hash(c.id,78)<this.cfg.rush)c.prio=true;this.cars")
r("removed:0,done:0}","removed:0,done:0,charged:0,flat:0,yields:0}")
r(" addHazard(eid,s,kind){",""" // speed this car aims for. Priority cars may go 25% over the limit.
 want(c,e){return Math.min(e.v*(c.prio?1.25:1),c.k.vmax*KMH)}
 left(c){let L=this.W.edges[c.e].L-c.s;for(let i=c.i+1;i<c.r.length;i++)L+=this.W.edges[c.r[i]].L;return L} // metres to go
 // cheapest place to fit in before the next stop: detour time, plus expected wait at a full charger
 bestStop(c,list,charge){const{W}=this,o={vmax:c.k.vmax*KMH,bad:e=>this.haz.some(h=>c.know.has(h.id)&&this.blocks(h,e))},from=W.edges[c.e].b;let b=null,m=1e18;const p=this.pos(c),tw=this.inTower(p.x,p.y);
  for(const s of list){const n=W.nodes[s.node];if(Math.hypot(n.x-p.x,n.y-p.y)>(charge?5500:1e9))continue;const x=path(W,from,s.node,o);if(!x)continue;const a=measure(W,x,o.vmax);
   if(charge&&a.L>c.bat*this.cfg.range*900)continue;const y=path(W,s.node,c.stops[0],o);if(!y)continue;
   const t=a.t+measure(W,y,o.vmax).t+(charge&&tw?Math.max(0,this.busy(s)-s.bays+1)*50:0);if(t<m)m=t,b=s}return b}
 busy(s){return this.cars.filter(c=>c.stops[0]===s.node&&c.charge).length}
 addStop(c,node,opt={}){const old=c.stops.slice();c.stops=[node,...c.stops];if(opt.charge)c.charge=true;c.hold=false;if(this.reroute(c))return true;c.stops=old;if(opt.charge)c.charge=false;return false}
 battery(c){ // checked once a second
  if(c.dead||c.parked)return;const need=this.left(c)*1.25+1200,have=c.bat*this.cfg.range*1000;
  if(this.cfg.autoCharge&&!c.charge&&have<need&&this.t>(c.tryAt||0)&&!c.human){c.tryAt=this.t+20;const s=this.bestStop(c,this.W.stations,true);
   if(s&&this.addStop(c,s.node,{charge:true})&&c.mine)this.log('Battery will not last the trip. Added a stop at '+s.name+(this.busy(s)>s.bays?', which has a queue.':', which has a free bay.'),'route')}
  if(c.bat<=0){c.dead=true;this.st.flat++;if(c.mine)this.log('Battery is flat. Your car stopped and warned every car behind it.','bad')}}
 rescue(c){c.bat=.25;c.dead=false;if(c.deadH){this.clearHazard(c.deadH);c.deadH=null}c.tryAt=0}
 addHazard(eid,s,kind){""")
# drop: clean hazard
r("drop(c){","drop(c){if(c.deadH)this.clearHazard(c.deadH);")
r("for(const c of this.cars){const e=E[c.e];e.q[c.lane].push(c);e.n++}","for(const c of this.cars)if(!c.parked){const e=E[c.e];e.q[c.lane].push(c);e.n++}")
r("if(tick)for(const c of this.cars)this.hear(c);","if(tick)for(const c of this.cars.slice()){this.hear(c);if(this.cars.length)this.battery(c)}")
r("for(const c of this.cars){const e=E[c.e];let v0=Math.min(e.v,c.k.vmax*KMH),","""for(const c of this.cars){const e=E[c.e];
   if(c.parked){ // off the road at a stop
    c.dwell+=dt;let ok=c.dwell>(c.stay||15);
    if(c.charge){const s=this.W.stations.find(s=>s.node===c.stops[0]),inBay=this.cars.filter(o=>o.parked&&o.charge&&o.stops[0]===s.node&&o.pt<c.pt).length<s.bays;if(inBay)c.bat=Math.min(1,c.bat+dt/100);ok=c.bat>=.8;c.queue=!inBay}
    if(ok&&e.q.every(q=>q.every(o=>o.s<e.L-45||o.haz))){c.parked=false;if(c.charge){this.st.charged++;c.charge=false}c.dwell=0;c.stay=0;c.stops.shift();c.s=e.L-.5;c.v=0;this.reroute(c);if(c.mine)this.log('Back on the road.','route');e.q[c.lane].push(c)}
    continue}
   c.bat-=c.v*dt*(.6+.4*(c.v/22)**2)/(this.cfg.range*1000);
   if(c.dead&&c.v<.1&&!c.deadH){c.deadH=this.addHazard(c.e,c.s,'flat');c.deadH.lane=c.lane;c.deadH.car=c;if(!c.mine)c.towAt=this.t+180}
   if(c.dead&&c.towAt&&this.t>c.towAt){this.rescue(c);c.towAt=0}
   let v0=this.want(c,e),""")
r("if(c.uturn||c.hold)a=","if(c.uturn||c.hold||c.dead)a=")
i=s.index("   if(stop&&(c.mine||c.stops.length>1)&&end<4"); j=s.index("   while(c.s>=E[c.e].L)",i)
s=s[:i]+"""   if(stop&&(c.mine||c.stops.length>1)&&end<4&&c.v<.6){
     if(c.stops.length===1){c.arrived=true;gone.push(c);continue}
     c.parked=true;c.pt=this.t;c.dwell=0;c.v=0;for(const n of this.W.nodes)n.claims.delete(c);const q=e.q[c.lane],k=q.indexOf(c);if(k>=0)q.splice(k,1);
     if(c.mine)this.log(c.charge?'Pulled in to charge.':'Pulled over at a stop. The road behind stays clear.','route');continue}
"""+s[j:]
r("if(!c.mine&&c.still>120)","if(!c.mine&&!c.dead&&c.still>120)")
r("const v0=Math.min(e.v,c.k.vmax*KMH),L=this.lead","if(c.parked||c.dead)continue;const v0=this.want(c,e),L=this.lead")
r("   else if(c.lane>0){const M","   else if(c.lane+1<e.lanes&&!c.prio&&e.q[c.lane].some(o=>o.prio&&o.s<c.s&&c.s-o.s<150&&this.link(c,o))){to=c.lane+1;c.gave=true}\n   else if(c.lane>0){const M")
r("mid=F&&B?","mid=c.prio?c.s:F&&B?")
r("for(const c of this.cars){const e=E[c.e],p=N[e.a];","for(const c of this.cars){if(c.parked)continue;const e=E[c.e],p=N[e.a];")
r("eta:d/Math.max(c.v,3)-c.wait","eta:d/Math.max(c.v,3)-c.wait-(c.prio?6:0)")
r("c.cool=5;this.st.gaps++;","c.cool=5;this.st.gaps++;if(c.gave){c.gave=false;this.st.yields++}")
r("kind==='close'||e.lanes<2","kind==='close'||e.lanes<2")
open('sim.js','w').write(s)
t=open('test.js').read()
t=t.replace("if(c.e===e.id)","if(c.e===e.id&&!c.parked)").replace("by[l][i-1].s-.5)hits++","by[l][i-1].s-.5){hits++;if(hits<4){const f=c=>[c.id,c.kind,c.s.toFixed(1),c.v.toFixed(1),c.i,c.t0.toFixed(0),c.cool.toFixed(1),c.lat.toFixed(1)].join('/');console.log('  OV t',s.t.toFixed(1),e.t,e.lanes,l,f(by[l][i]),f(by[l][i-1]))}}")
t+="""
console.log('--- battery');run(0,(s,k)=>{if(k===50)s.me.bat=.1});
run(0,(s,k)=>{if(k===50)s.me.bat=.03;if(k===2500&&s.me.dead)s.rescue(s.me)},undefined,{autoCharge:false});
console.log('--- food');run(100,(s,k)=>{if(k===400){const b=s.bestStop(s.me,W.food);console.log(b.name);s.me.stay=60;s.addStop(s.me,b.node)}});
console.log('--- hurry');run(250,(s,k)=>{if(s.me)s.me.prio=true});run(250,(s,k)=>{if(s.me)s.me.prio=true},undefined,{rush:1});
"""
open('test.js','w').write(t)
