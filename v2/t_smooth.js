// Drawn positions: continuous between frames, engine untouched, cost. node t_smooth.js
const World2=require('./world2.js'),Meso=require('./meso.js').Meso||require('./meso.js'),M=require('./micro2.js'),SL=require('./streetlife.js'),Smooth=require('./smooth.js');
let bad=0;const ok=(n,c,x='')=>{console.log((c?'ok   ':'FAIL ')+n,x);if(!c)bad++};
function mk(){const W=World2.build({seed:1,scale:.1});(SL.Streetlife||SL).apply(W);const m=new Meso(W,{seed:3});W.cities.forEach((c,i)=>m.setTarget(i,Math.round(c.target*.6)));m.fill();m.step(200);
 const H=new M.Hybrid(W,m,{});const V=H.V,c=W.cities[0],Z=new Set();V.edges.forEach((e,k)=>{const n=V.nodes[e.a];if(Math.hypot(n.x-c.x,n.y-c.y)<c.r*.75)Z.add(k)});H.setZone(Z);return H}
const state=H=>H.sim.cars.map(c=>[c.id,c.e,c.s,c.v,c.lane,c.lat,c.i].join()).join(';')+JSON.stringify(H.sim.st);
const SECONDS=+process.argv[2]||240;
// 1. the same run with and without drawing
const a=mk(),b=mk(),S=Smooth.attach(b),st=.1,last=new Map();
let pairs=0,overP=0,overH=0,maxP=0,maxH=0,cars=0,frames=0,turns=0,cost=0,worst=null,mid=0,off=0;
for(let n=0;n<SECONDS/st;n++){
 a.step(st);S.before();b.step(st);
 for(let f=0;f<6;f++){
  const t0=performance.now();S.frame((f+1)/6,st);for(const c of b.sim.cars)if(!c.parked)S.pose(c);cost+=performance.now()-t0;frames++;
  for(const c of b.sim.cars){if(c.parked){last.delete(c);continue}const p=S.pose(c),l=last.get(c);
   if(l&&l.f===frames-1&&c.v<=50/3.6+.01){const d=Math.hypot(p.x-l.x,p.y-l.y),h=Math.abs(Math.atan2(p.dy*l.dx-p.dx*l.dy,p.dx*l.dx+p.dy*l.dy))*180/Math.PI;pairs++;maxP=Math.max(maxP,d);if(h>maxH){maxH=h;worst={kind:c.kind,v:c.v.toFixed(1),h:h.toFixed(0),d:d.toFixed(2),s:c.s.toFixed(1),len:b.V.edges[c.e].L.toFixed(0),uturn:c.e!==l.e&&b.V.edges[l.e].rev===c.e}}if(d>.6)overP++;if(h>20)overH++}
   if(l){if(l.e!==c.e)turns++;l.x=p.x;l.y=p.y;l.dx=p.dx;l.dy=p.dy;l.f=frames;l.e=c.e}else last.set(c,{x:p.x,y:p.y,dx:p.dx,dy:p.dy,f:frames,e:c.e})}
 }
 cars+=b.sim.cars.length;
 // on open road the drawn centre is the engine's own centre
 S.frame(1,st);for(const c of b.sim.cars){const L=b.V.edges[c.e].L;if(c.parked||c.lane!==c.lat||c.s<c.k.len+20||c.s>L-20)continue;const p=S.pose(c),q=b.sim.pos(c),d=Math.hypot(p.x-q.x+q.dx*c.k.len/2,p.y-q.y+q.dy*c.k.len/2);mid++;if(d>.05)off++}
}
ok('fixed-seed run identical with and without drawing',state(a)===state(b),b.sim.cars.length+' vehicles, '+SECONDS+' s');
console.log('     frame pairs',pairs,'roads changed',turns,'mean detailed',(cars/(SECONDS/st)).toFixed(0));
ok('position step under 0.6 m',overP/pairs<1e-5,'max '+maxP.toFixed(2)+' m, over: '+overP);
ok('heading step under 20 degrees',overH/pairs<1e-5,'max '+maxH.toFixed(1)+' deg, over: '+overH+' '+JSON.stringify(worst));
ok('same place as the engine on open road',off/mid<.001,off+' of '+mid);
const per=cost/frames/(cars/(SECONDS/st))*400;ok('under 1 ms per frame for 400 vehicles',per<1,per.toFixed(3)+' ms');
process.exit(bad?1:0);
