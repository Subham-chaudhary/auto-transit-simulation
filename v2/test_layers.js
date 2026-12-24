// Settings by level: precedence, reset, real effect on driving, and no change at all when nothing is set.
const World2=require('./world2.js'),Meso=require('./meso.js'),M=require('./micro2.js'),Layers=require('./layers.js');
let bad=0;const ok=(n,c,x='')=>{console.log((c?'ok   ':'FAIL ')+n,x);if(!c)bad++};
const MesoC=Meso.Meso||Meso;const mk=att=>{const W=World2.build({seed:1,scale:.1});const m=new MesoC(W,{seed:3});m.setTraffic?.(.3);const H=new M.Hybrid(W,m,{cameras:true,memory:true});const L=att?Layers.attach(H):null;const n=W.places.filter(p=>p.city===0).map(p=>p.node);const r=M.path(H.V,n[0],n[n.length>>1],{vmax:33});for(let i=0;i<300;i++)H.step(.2);H.sim.startTrip('car',r,[n[n.length>>1]]);H.follow();return{H,L,W}};
const sig=H=>H.sim.cars.reduce((a,c)=>a+c.s*(c.id%97)+c.v,0).toFixed(3)+'/'+H.meso.count;
{const a=mk(0),b=mk(1);for(let i=0;i<300;i++){a.H.step(.2);b.H.step(.2);if(i%5===0){a.H.follow();b.H.follow()}}ok('attached but unused: same traffic',sig(a.H)===sig(b.H),sig(a.H)+' '+sig(b.H))}
{const{H,L,W}=mk(1),c=H.sim.me,ref={m:-1,c},ci=W.ncity[W.ea[c.e]];
 L.set('city',ci,{headway:1.5,hear:200});ok('city reaches the car',c.eff.headway===1.5&&L.effective('car',ref).headway.from==='city');
 L.set('road',{edge:c.e},{headway:1.2});ok('road beats city',c.eff.headway===1.2&&c.eff.hear===200);
 L.set('bubble',null,{headway:1});ok('bubble beats road',c.eff.headway===1);ok('bubble reaches neighbours',H.sim.bubble(c).every(o=>o.eff.headway===1),H.sim.bubble(c).length+' neighbours');
 L.set('car',ref,{headway:.8,speed:.5});ok('car beats bubble',c.eff.headway===.8&&L.effective('car',ref).headway.from==='car');
 for(let i=0;i<200&&H.sim.me;i++){H.step(.2);if(i%5===0)H.follow()}ok('slowed car keeps half the limit',!H.sim.me||c.v<=H.V.edges[c.e].v*.5+.5,(c.v*3.6).toFixed(0)+' km/h');
 ok('wrong value refused',!L.set('car',ref,{headway:99}).ok&&!L.set('car',ref,{junction:'box'}).ok);
 ok('list of changes',L.changed().length===4,JSON.stringify(L.changed().map(x=>x.level+':'+x.name)));L.set('car',ref,{headway:null});ok('reset goes back one level',L.effective('car',ref).headway.from!=='car');
 const f=H.meso.ff[5];L.set('city',W.ncity[W.ea[5]],{speed:.5});ok('far traffic slows too',Math.abs(H.meso.ff[5]-2*f)<.01);L.clearAll();ok('clear all',!L.changed().length&&!c.eff&&Math.abs(H.meso.ff[5]-f)<.01)}
{const{H,L}=mk(1);const n=H.V.nodes.find(n=>n.sig);L.set('road',{node:n.id},{junction:'signals',cycle:80});ok('one junction on lights',n.eff.junction==='signals'&&n.eff.cycle===80&&H.V.nodes.filter(x=>x.eff).length===1)}
process.exit(bad?1:0)
