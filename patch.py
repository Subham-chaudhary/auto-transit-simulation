s=open('sim.js').read()
def r(a,b,n=1):
    global s
    assert s.count(a)>=1,a[:70]
    s=s.replace(a,b) if n==0 else s.replace(a,b,n)
# connectivity for every city
i=s.index("   // join any stray pieces\n"); j=s.index("link(best[1],best[2],'local')}\n",i)+len("link(best[1],best[2],'local')}\n")
blk=s[i:j]; s=s[:i]+s[j:]
r("  c.mid=near(c,x,y);", blk.replace("   // join","  // join").replace("for(;;){","{const id=nodes.filter(n=>n.c===c.id).map(n=>n.id);for(;;){",1).rstrip('\n')+"}\n  c.mid=near(c,x,y);")
# config
r("class Sim{","""// Everything you can experiment with.
const CFG={hear:300,   // radio range between cars, metres
 loss:0,               // chance that two cars cannot hear each other during a given second
 tie:true,             // cars wanting the same gap apply the shared tie-break rule
 towers:true,          // roadside towers broadcast closures and how busy roads are
 spread:.4,            // randomness each car adds to route choice, so detours do not all match
 delay:5,              // age of the tower's busy-road information, seconds
 junction:'agree',     // 'agree': cars settle crossing order; 'signals': fixed-time traffic lights
 humans:0};            // share of other vehicles driven by people, with no radio
const SIGHT=90;        // what cameras or eyes cover without any radio
class Sim{""")
r("constructor(W,seed=5){this.W=W;","constructor(W,seed=5,cfg={}){this.W=W;this.cfg={...CFG,...cfg};for(const n of W.nodes)n.claims.clear();")
r("gaps:0,ties:0,","gaps:0,ties:0,unsafe:0,")
r("inTower(x,y){return ","link(a,b){ // can a hear b right now?\n  if(a.human||b.human||b.haz)return false;const c=this.cfg;if(c.loss&&hash(Math.min(a.id,b.id)*131+Math.floor(this.t),Math.max(a.id,b.id))<c.loss)return false;\n  const p=this.pos(a),q=this.pos(b);return(p.x-q.x)**2+(p.y-q.y)**2<c.hear*c.hear}\n inTower(x,y){if(!this.cfg.towers)return;return ")
r("this.cars.push(c);return c}","if(!mine&&hash(c.id,77)<this.cfg.humans)c.human=true;this.cars.push(c);return c}")
r("pen:e=>1+.35*hash(id,e.id>>1),bad:e=>this.haz","pen:e=>1+this.cfg.spread*hash(id,e.id>>1),bad:e=>this.cfg.towers&&this.haz")
r("T=.9,s=3+","T=c.human?1.6:.9,s=3+")
r("""  if(best)return{gap:best.s-best.k.len-c.s,v:best.v,o:best};
  let d=e.L-c.s,l=lane;if(this.atStop(c))return null;""","""  const near=(o,gap)=>gap<SIGHT||o.haz&&gap<Math.max(SIGHT,c.human?0:this.cfg.hear)||this.link(c,o)?{gap,v:o.v,o}:null;
  if(best)return near(best,best.s-best.k.len-c.s);
  let d=e.L-c.s,l=lane;if(this.atStop(c))return null;""")
r("c.i+1;j<c.r.length&&d<HEAR;","c.i+1;j<c.r.length&&d<Math.max(SIGHT,this.cfg.hear);")
r("if(o&&o!==c)return{gap:d+o.s-o.k.len,v:o.v,o};d+=f.L}","if(o&&o!==c)return near(o,d+o.s-o.k.len);d+=f.L}")
r("crosses(n,p,q){if(p.i===q.i)return false;","crosses(n,p,q){if(p.i===q.i)return p.o===q.o&&p.l!==q.l&&p.ol===q.ol;")
r("c.mine?0:.4*hash(c.id,x.id>>1)","c.mine?0:this.cfg.spread*hash(c.id,x.id>>1)")
r("1.5*Math.min(1,x.n*14/(x.L*x.lanes))","(this.cfg.towers&&!c.human?1.5*Math.min(1,(x.nd||0)*14/(x.L*x.lanes)):0)")
r("const p=this.pos(c),tw=this.inTower(p.x,p.y);","const p=this.pos(c),tw=c.human?null:this.inTower(p.x,p.y),far=c.human?SIGHT:Math.max(SIGHT,this.cfg.hear);")
r("(h.y-p.y)**2<HEAR*HEAR;","(h.y-p.y)**2<far*far;")
r("if(this.byCity)this.traffic();","if(this.t>=(this.nextInfo||0)){this.nextInfo=this.t+this.cfg.delay;for(const e of E)e.nd=e.n}\n  if(this.byCity)this.traffic();")
# lanes: announce for one second, then move
r("this.lanes();this.junctions();","this.lanes(dt);this.junctions();")
r("lanes(){const E=this.W.edges,want=[];","lanes(dt){const E=this.W.edges,want=[];")
r("Each car announces the gap it wants; everyone","Each car announces the gap it wants for one second before moving; everyone")
r("if(e.lanes<2||c.uturn)continue;","const was=c.ann;c.ann=null;if(e.lanes<2||c.uturn)continue;")
r("want.push({c,to,e:c.e,d:Math.abs(mid-c.s)})}","c.ann={to,t:was&&was.to===to?was.t+dt:0};want.push({c,to,e:c.e,d:Math.abs(mid-c.s)})}")
i=s.index("   if(x){this.st.ties++;"); j=s.index("   won.push(w)}",i)
s=s[:i]+"""   if(x){if(this.cfg.tie&&this.link(w.c,x.c)){this.st.ties++;w.c.cool=2;w.c.ann=null;
     if(w.c.mine){this.gaps0.lost++;this.log('Car '+x.c.id+' wanted the same gap and was closer. You let it go first.','gap')}else if(x.c.mine){this.gaps0.won++;this.log('Car '+w.c.id+' wanted the same gap. You were closer, so you went first.','gap')}continue}
    if(w.c.ann.t>=1&&x.c.ann.t>=1){this.st.unsafe++;if(w.c.mine||x.c.mine)this.log('Unsafe: you and car '+(w.c.mine?x.c.id:w.c.id)+' moved into the same gap.','bad')}}
"""+s[j:]
r("for(const{c,to,e}of won){","for(const{c,to,e}of won){if(c.ann.t<(c.human?.4:1))continue;c.ann=null;")
# junctions
r("nx===undefined||n.deg<3||this.atStop(c)","nx===undefined||this.atStop(c)||(n.deg<3&&E[nx].lanes>=e.lanes)")
r("ask.get(n).push({c,d,i:c.e,o:nx,","ask.get(n).push({c,d,i:c.e,o:nx,l:c.lane,ol:Math.min(c.lane,E[nx].lanes-1),")
r("let clash=false;for(const q of n.claims.values())if(this.crosses(n,m,q)){clash=true;break}","""let clash=false,miss=null;for(const[k,q]of n.claims)if(this.crosses(n,m,q)){if(m.i!==q.i&&k.v>1&&!this.link(c,k)&&this.cfg.junction==='agree'&&!(c.human||k.human)&&m.d>8){miss=k;continue}clash=true;break}
    if(this.cfg.junction==='signals'&&n.sig){const ph=(this.t+n.id*7)%46,ax=Math.abs(E[m.i].dx)>Math.abs(E[m.i].dy)?0:23;if(ph<ax||ph>ax+19)clash=true}
    if(c.human&&c.wait>0&&c.wait<1.5)clash=true; // people take a moment to start""")
r("n.claims.set(c,{i:m.i,o:m.o});","if(miss){this.st.unsafe++;if(c.mine||miss.mine)this.log('Unsafe: you and car '+(c.mine?miss.id:c.id)+' entered a junction together without hearing each other.','bad')}n.claims.set(c,{i:m.i,o:m.o,l:m.l,ol:m.ol});")
r("n.deg=n.out.length;","{n.deg=n.out.length;n.sig=n.deg>2&&n.out.filter(k=>edges[k].t!=='local').length>1}")
r("VEH,TIER,KMH,HEAR}","VEH,TIER,KMH,HEAR,CFG}")
open('sim.js','w').write(s)
t=open('test.js').read()
t=t.replace("function run(n,act,stops=pts.slice(1)){const s=new S.Sim(W);","function run(n,act,stops=pts.slice(1),cfg={}){const s=new S.Sim(W,5,cfg);console.log(JSON.stringify(cfg));")
t+="""
for(const c of [{tie:false},{loss:.3},{junction:'signals'},{humans:.5},{towers:false,hear:100}])run(250,null,undefined,c);
run(600);run(600,null,undefined,{junction:'signals'});
"""
open('test.js','w').write(t)
