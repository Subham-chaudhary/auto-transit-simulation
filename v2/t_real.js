// node t_real.js [load] [minutes]: the real city headless
const fs=require('fs'),World2=require('./world2.js'),RC=require('./realcity.js'),SL=require('./streetlife.js'),Meso=require('./meso.js');
const t0=Date.now(),W=RC.build(JSON.parse(fs.readFileSync(__dirname+'/cities/bhubaneswar.json')),World2);console.log('build',Date.now()-t0,'ms',W.N,W.E,'zones',W.Z,'places',W.places.length,'lots',W.lots.length,'drives',W.drives.n,'towers',W.towers.length);
SL.apply(W);console.log('streetlife',Date.now()-t0,'schools',W.schools.length,'crossings',W.crossings.length);
const m=new Meso(W,{seed:1,refreshPerTick:+(process.argv[4]||3)});console.log('tables',Date.now()-t0,(m.memoryBytes()/1e6|0)+' MB');
const load=+(process.argv[2]||.35);W.cities.forEach((c,i)=>m.setTarget(i,Math.round(c.target*load)));m.fill();
for(let i=0;i<+(process.argv[3]||30);i+=5){const t=Date.now(),a=m.stats.arrived,d=m.stats.metres;m.step(300);let st=0;for(let e=0;e<W.E;e++)if(m.blocked[e]>=0&&m.t-m.blocked[e]>120)st++;
 console.log('min',i+5,'cars',m.count,'outside',m.live.slice(1).join(','),'arrived',m.stats.arrived-a,'stuck roads',st,'forced',m.stats.forced,'gaveUp',m.stats.gaveUp,'speed-up x'+(300000/(Date.now()-t)).toFixed(0))}
let r=[];for(let e=0;e<W.E;e++)if(m.onEdge[e]>4&&m.edgeSpeedRatio(e)<.25)r.push([m.onEdge[e],W.ename[e]>=0?W.names[W.ename[e]]:'-',W.nx[W.ea[e]]|0,W.ny[W.ea[e]]|0,W.elanes[e]]);r.sort((a,b)=>b[0]-a[0]);console.log(r.slice(0,15).map(x=>x.join(' ')).join('\n'));
