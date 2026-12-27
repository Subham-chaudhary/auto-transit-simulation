const f=process.argv[2],S=require(f),W=S.buildWorld();const o=S.Sim.prototype.crash;let C;
S.Sim.prototype.crash=function(a,b,w){const k=w.includes('junction')?'crossing paths':a.s<40?'just after junction':'mid road';C[k]=(C[k]||0)+1;return o.call(this,a,b,w)};
function run(l,set,cfg,dt=.2){C={};let km=0,sec=0,n=0,rem=0;for(const seed of[1,2,5]){const s=new S.Sim(W,seed,cfg);for(const k in set)s.setTraffic(k,set[k]);for(let i=0;i<1200/dt;i++){s.step(dt);if(i%5===0)for(const c of s.cars)if(!c.parked){km+=c.v*dt*5/1000;sec+=dt*5}}n+=s.st.crash;rem+=s.st.removed}
 console.log(f,l.padEnd(28),'crashes',n,'per1000km',(n/km*1000).toFixed(2),'speed',(km/sec*3600).toFixed(1),'removed',rem,JSON.stringify(C))}
const H={all:500,'NH 1':200,c4:200},A={all:500};
if(f.includes('before')){run('range 125',A,{hear:125});run('heavy 300',H,{},.1)}
else{run('heavy 300',H,{},.1);run('bypass+SH7',{all:500,'Rekhapur bypass':200,'SH 7':200},{});for(const[n,c]of[['125 agree',{hear:125}],['125 box',{hear:125,junction:'box'}],['125 signals',{hear:125,junction:'signals'}],['60 box',{hear:60,junction:'box'}],['300 box',{junction:'box'}],['300 signals',{junction:'signals'}],['300 loss10 agree',{loss:.1,memory:true}],['300 loss10 box+mem',{loss:.1,memory:true,junction:'box'}],['300 loss10 box',{loss:.1,junction:'box'}]])run(n,A,c)}
