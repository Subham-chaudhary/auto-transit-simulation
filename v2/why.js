// What kind of crashes happen in a bad-conditions case. node why.js '<cfg json>' [vehicles] [minutes] [seeds]
const M=require('./micro2.js'),P=require('./patch.js'),A=require('./arms.js');
const[j,n,min,seeds]=process.argv.slice(2);const cnt={};const o=M.Sim.prototype.crash;
M.Sim.prototype.crash=function(a,b,w){const ju=/junction/.test(w);const E=this.W.edges,nd=ju?(E[a.e].b===E[b.e].b||E[a.e].b===E[b.e].a?this.W.nodes[E[a.e].b]:this.W.nodes[E[a.e].a]):null;const k=ju?(/heard/.test(w)?'junction unheard ':'junction close ')+(nd.sig?'lights':'no lights'):'rear end '+(b.dead?'into wreck':b.v<1?'into stopped':'moving')+(E[a.e].lanes>1?' 2+':' 1')+(a.s<25||a.s>E[a.e].L-25?' near node':'');cnt[k]=(cnt[k]||0)+1;return o.call(this,a,b,w)};
let c=0,km=0,t=0,m=0,rem=0;for(const s of(seeds||'11').split(',')){const r=P.run(+(n||700),{...A.network,...JSON.parse(j)},+(min||8),+s);c+=r.crash;km+=r.km;t+=r.trips;m+=r.minTrip*r.trips;rem+=r.removed}
console.log(j,'per 1000 km',(c/km*1000).toFixed(2),'min/trip',(m/t).toFixed(2),'trips',t,'stuck',rem,JSON.stringify(cnt));
