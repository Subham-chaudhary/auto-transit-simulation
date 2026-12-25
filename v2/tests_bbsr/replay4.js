// node run.js <jobs.json> <out.jsonl> <part> <parts>   one job: {trip,from,to,h (% human),jn,load,seed}
const V='/home/claude/lab/v4/',fs=require('fs');process.env.CITY='bhubaneswar';
const W=require(V+'world.js')(),Meso=require(V+'meso.js'),M=require(V+'micro2.js');
const jobs=JSON.parse(fs.readFileSync(process.argv[2])),out=process.argv[3],part=+process.argv[4],parts=+process.argv[5];
const id=j=>[j.trip,j.h,j.jn,j.load,j.seed,j.tag||''].join('|');
const at=n=>{const i=W.places.findIndex(p=>p.short===n);if(i<0)throw new Error('no place '+n);return i};
for(let q=0;q<jobs.length;q++){if(q%parts!==part)continue;const j=jobs[q];
 const done=new Set(fs.existsSync(out)?fs.readFileSync(out,'utf8').trim().split('\n').filter(Boolean).map(l=>JSON.parse(l).id):[]);if(done.has(id(j)))continue;
 const t0=Date.now(),m=new Meso(W,{seed:j.seed,refreshPerTick:3});W.cities.forEach((c,i)=>m.setTarget(i,Math.round(c.target*j.load)));m.fill();m.step(600);
 const H=new M.Hybrid(W,m,{humans:j.h/100,junction:j.jn,...(j.cfg||{})}),X=H.V,E=X.edges,S=H.sim,a=X.places[at(j.from)],b=X.places[at(j.to)];
 const log=[],oc=S.crash.bind(S);S.crash=(a,b,w)=>{log.push({w,a:a.kind,b:b.kind,ah:!!a.human,bh:!!b.human,av:+(a.v*3.6).toFixed(0),bv:+(b.v*3.6).toFixed(0),ta:W.etier[a.e],tb:W.etier[b.e],same:a.e===b.e,la:a.lane,lb:b.lane,deadb:!!b.dead,t:Math.round(S.t),L:+W.eL[a.e].toFixed(0),ha:(a.hh||[]).filter((_,i)=>i%5==0||i>36),hb:(b.hh||[]).filter((_,i)=>i%5==0||i>36),born:[a.hh?.length,b.hh?.length]});return oc(a,b,w)};const live=M.chain(X,[a.node,b.node],{vmax:33,pen:e=>1/Math.max(.12,m.edgeSpeedRatio(e.id))});let lt=0,len=0,free=0;for(const k of live){const f=E[k].L/E[k].v;free+=f;lt+=f/Math.max(.12,m.edgeSpeedRatio(k));len+=E[k].L}
 S.startTrip('car',live,[b.node]);const me=S.cars.find(c=>c.mine);if(j.h===100&&me)me.human=true;
 let d=null;S.onArrive=l=>d=l;H.follow();const acc={};let t=0,nx=0,ns=0;const lim=Math.max(3600,lt*5);
 while(t<lim&&!d){H.step(.2);t+=.2;for(const c of S.cars){(c.hh??=[]).push([+S.t.toFixed(1),c.e,c.lane,+c.lat.toFixed(2),+c.s.toFixed(1),+(c.v*3.6).toFixed(0)]);if(c.hh.length>40)c.hh.shift()}if(t>=nx){nx+=.5;H.follow()}
  if(t>=ns){ns+=2;for(const c of S.cars){if(c.haz||c.parked||c.dead||c.mine)continue;const e=E[c.e],k=c.kind+'|'+W.etier[c.e]+'|'+(c.human?1:0),g=acc[k]||(acc[k]=[0,0,0]),fr=Math.min(c.k.vmax/3.6,e.v);g[0]+=2;g[1]+=c.v*2;g[2]+=c.v*2/fr}}}
 const R={id:id(j),...j,took:d?Math.round(d.t):null,limit:Math.round(lim),est:Math.round(lt),free:Math.round(free),km:+(len/1000).toFixed(1),crash:S.st.crash,removed:S.st.removed,squeezed:H.stat.squeezed,log,wall:Math.round((Date.now()-t0)/1000)};
 fs.appendFileSync(out,JSON.stringify(R)+'\n')}
