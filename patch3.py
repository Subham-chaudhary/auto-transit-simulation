s=open('sim.js').read()
def r(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a[:90])
    s=s.replace(a,b)
r(" humans:0};"," cameras:false,        // backup eyes: cars also see 90 m ahead without radio. Off = the network is all they have\n aeb:false,            // automatic emergency braking. Off = ordinary brakes only\n humans:0};")
# nearest thing the car KNOWS about
i=s.index("  const{edges}=this.W,e=edges[c.e];let best=null;"); j=s.index("  return null}\n atStop(c)",i)
s=s[:i]+"""  const{edges}=this.W,e=edges[c.e],R=Math.max(SIGHT,this.cfg.hear);
  for(const o of e.q[lane])if(o!==c&&o.s>c.s&&this.knows(c,o,o.s-c.s))return{gap:o.s-o.k.len-c.s,v:o.v,o};
  if(this.atStop(c))return null;let d=e.L-c.s,l=lane;
  for(let j=c.i+1;j<c.r.length&&d<R;j++){const f=edges[c.r[j]];l=Math.min(l,f.lanes-1);for(const o of f.q[l]){if(d+o.s>R+20)break;if(o!==c&&this.knows(c,o,d+o.s))return{gap:d+o.s-o.k.len,v:o.v,o}}d+=f.L}
"""+s[j:]
r(" atStop(c){"," knows(c,o,d){if(o.haz)return d<Math.max(SIGHT,c.human?0:this.cfg.hear);if((c.human||this.cfg.cameras)&&d<SIGHT)return true;return this.link(c,o)}\n atStop(c){")
r("Math.max(-8,a)*dt","Math.max(this.cfg.aeb?-8:-4,a)*dt")
# areas: traffic set per road or per city
i=s.index(" traffic(){"); j=s.index(" lead(c,lane){",i)
s=s[:i]+""" // Traffic is set per area: 'all', a city ('c3') or a named road ('NH 1'). Each area only looks after its own cars.
 area(key){this.areas||=new Map();let a=this.areas.get(key);if(a)return a;const{W}=this,city=key[0]==='c'&&W.cities[+key.slice(1)];
  const es=key==='all'?W.edges:city?W.edges.filter(e=>W.nodes[e.a].c===city.id&&W.nodes[e.b].c===city.id):W.edges.filter(e=>e.name===key),ns=[...new Set(es.map(e=>e.b))];
  const inA=new Set(es.map(e=>e.id));let ends=ns;if(!city&&key!=='all'){ends=ns.filter(n=>W.nodes[n].out.filter(k=>inA.has(k)).length===1);if(!ends.length)ends=ns}
  a={key,es,ends,inA,target:0,n:0};this.areas.set(key,a);return a}
 setTraffic(key,n){this.area(key).target=n}
 seed(n){this.setTraffic('all',n)}
 vehicle(){const u=this.R();return u<.62?'car':u<.8?'auto':u<.9?'bus':'truck'}
 traffic(){const{W,R}=this;if(!this.areas)return;for(const a of this.areas.values())a.n=0;
  for(const c of this.cars.slice())if(c.area){if(c.area.n>=c.area.target)this.drop(c);else c.area.n++}
  for(const A of this.areas.values())for(let k=0;A.n<A.target&&k<12;k++){
   const e=A.es[R()*A.es.length|0],to=A.ends[R()*A.ends.length|0],kind=this.vehicle(),K=VEH[kind],id=this.nid;if(to===e.b||to===e.a||e.L<70)continue;
   const s=25+R()*(e.L-60),v=Math.min(e.v,K.vmax*KMH)*.7,room=e.v*3.5+15;
   if(!e.q[0]||e.q[0].some(o=>Math.abs(o.s-s)<room))continue;
   const near=(q,x,back)=>q&&q[0]&&q[0].some(o=>back?q.L-o.s+x<room:o.s+x<room);if(W.nodes[e.a].inn.some(k=>{const f=W.edges[k];return f.q[0]&&f.q.some(q=>q.some(o=>f.L-o.s+s<room))}))continue;
   if(this.haz.some(h=>this.blocks(h,e)))continue;
   const p=path(W,e.b,to,{vmax:K.vmax*KMH,pen:x=>(1+this.cfg.spread*hash(id,x.id>>1))*(A.key==='all'||A.inA.has(x.id)?1:3),bad:x=>x.id===e.rev||this.cfg.towers&&this.haz.some(h=>h.told&&this.blocks(h,x))});if(!p||!p.length)continue;
   const c=this.spawn(kind,[e.id,...p],[to],false);c.s=s;c.v=v;c.area=A;A.n++;e.q[0].push(c);e.q[0].sort((a,b)=>a.s-b.s)}}
"""+s[j:]
r("   const near=(q,x,back)=>q&&q[0]&&q[0].some(o=>back?q.L-o.s+x<room:o.s+x<room);if(","   if(")
r("if(this.byCity)this.traffic();","this.traffic();")
r("this.focus=[0,1,2,3,4,5,6]}","this.risks=[];this.crashes=[]}")
r("removed:0,done:0,","removed:0,done:0,crash:0,msgs:0,")
r("startTrip(kind,route,stops){this.endTrip();","startTrip(kind,route,stops){this.endTrip();const e0=this.W.edges[route[0]];if(e0.q[0])for(const o of e0.q[0].slice())if(!o.haz&&o.s<60)this.drop(o);")
# crashes
r(" rescue(c){",""" crash(a,b,where){this.st.crash++;const mine=a.mine||b.mine;for(const c of[a,b]){if(c.dead)continue;c.dead=true;c.v=0;c.hit=true;c.towAt=c.mine?0:this.t+120}
  const w=this.pos(a);this.crashes.push({t:this.t,x:w.x,y:w.y,mine});this.log(mine?'Crash. You and car '+(a.mine?b.id:a.id)+' '+where:'Two cars '+where,mine?'bad':'net')}
 rescue(c){if(c.hit){c.hit=false;c.dead=false;if(c.deadH){this.clearHazard(c.deadH);c.deadH=null}c.safe=this.t+15;return}
""")
r("if(c.dead&&c.towAt&&this.t>c.towAt){this.rescue(c);c.towAt=0}","if(c.dead&&c.towAt&&this.t>c.towAt){if(c.hit){gone.push(c);this.st.done--;continue}this.rescue(c);c.towAt=0}")
r("this.addHazard(c.e,c.s,'flat')","this.addHazard(c.e,c.s,c.hit?'crash':'flat')")
r("  for(const c of gone){this.st.done++;","""  // did anyone actually hit anyone?
  for(const e of E)for(const q of e.q)for(let i=1;i<q.length;i++){const b=q[i-1],f=q[i];if(b.haz||f.haz||b.e!==e.id||f.e!==e.id||b.lane!==f.lane||b.parked||f.parked)continue;
   const g=f.s-f.k.len-b.s;if(g<0&&f.s>=b.s&&!(b.dead&&f.dead)){const dv=b.v-f.v;b.s=Math.max(.1,f.s-f.k.len-.3);if(dv>1.4&&!(f.safe>this.t||b.safe>this.t))this.crash(b,f,'collided on '+(e.name||'a '+TIER[e.t].label.toLowerCase())+'. Nobody braked in time.');else b.v=Math.min(b.v,f.v)}}
  this.risks=this.risks.filter(k=>{if(this.t>k.t||k.a.dead||k.b.dead)return false;const p=this.pos(k.a),q=this.pos(k.b);if((p.x-q.x)**2+(p.y-q.y)**2<9&&k.a.v+k.b.v>2){this.crash(k.a,k.b,'collided at a junction. They never heard each other.');return false}return true});
  for(const c of gone){this.st.done++;""")
r("if(miss){this.st.unsafe++;","if(miss){this.st.unsafe++;this.risks.push({a:c,b:miss,t:this.t+8});")
# lane change: only what it knows; not right after a junction
r("const end=e.L-c.s;if(end<30&&!must)continue;","const end=e.L-c.s;if((end<30||c.s<c.k.len+25)&&!must)continue;")
r("let F=null,B=null;for(const o of e.q[to]){","let F=null,B=null;for(const o of e.q[to]){if(!this.knows(c,o,Math.abs(o.s-c.s)))continue;")
r("if(must&&B&&!B.haz&&bg<60){B.yieldTo=c}","if(must&&B&&!B.haz&&bg<60&&this.knows(B,c,bg)){B.yieldTo=c}")
r("const far=" if "const far=" in s else "far=c.human?SIGHT:Math.max(SIGHT,this.cfg.hear);","far=c.human?SIGHT:Math.max(this.cfg.cameras?SIGHT:0,this.cfg.hear);")
# alerts reach everyone, even off route
r("else if(c.mine&&!h.shut&&c.r.slice(c.i).includes(h.e))this.log(src+' one lane is blocked by an accident on your route.','tower')}","else if(c.mine)this.log(src+(h.shut?' a road is shut on ':' a lane is blocked on ')+(this.W.edges[h.e].name||'a city street')+(c.r.slice(c.i).includes(h.e)?', on your route. Your car will move over.':'. It is not on your route.'),'net')}")
r("this.log((h.kind==='flat'?'A flat-battery':'An accident')+' report climbed from the cars nearby to the '+tw.name+' tower. Every tower now has it.','tower')","h.via=tw.name")
r(",charge:true",",charge:true") if s.count(",charge:true")==1 else None
# how many cars mine can hear
r(" want(c,e){"," bubble(c){return this.cars.filter(o=>o!==c&&!o.parked&&this.link(c,o))}\n want(c,e){")
open('sim.js','w').write(s)
