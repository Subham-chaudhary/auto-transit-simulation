// The ugly-conditions exam. node exam.js <vehicles> <minutes> <seeds> <names...>
const P=require('./patch.js'),A=require('./arms.js'),N=A.network;
const X={'people + lights':A.people,'no network + lights':A.alone,'network, clean radio':N,'20% lost':{...N,loss:.2},'50% lost':{...N,loss:.5},'30% lost, 10 s dropouts':{...N,loss:.3,burst:10},'radio dead':{...N,loss:1},'messages 0.3 s late':{...N,lag:.3},'messages 1 s late':{...N,lag:1},
 'GPS off by 3 m':{...N,gps:3},'GPS off by 8 m':{...N,gps:8},'all at once':{...N,loss:.3,burst:10,lag:.3,gps:3},'half are people':{...N,humans:.5}};
const[n,min,seeds,...names]=process.argv.slice(2);
for(const k of names.length?names:Object.keys(X)){let c=0,km=0,t=0,m=0,rem=0,lo=0;for(const s of seeds.split(',')){const r=P.run(+n,X[k],+min,+s);c+=r.crash;km+=r.km;t+=r.trips;m+=r.minTrip*r.trips;rem+=r.removed;lo=Math.max(lo,r.longest)}
 console.log(n,k.padEnd(26),'trips',String(t).padStart(6),'minutes per trip',(m/t).toFixed(2),'crashes',String(c).padStart(4),'per 1000 km',(c/km*1000).toFixed(2),'km',km,'stuck',rem,'longest wait',lo)}
