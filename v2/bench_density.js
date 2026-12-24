// Cars per lane per km before traffic breaks down: closed 10 km highway, 3 lanes each way, no junctions.
// Breakdown = average speed below 80% of what the same mix does on an empty road.
const {run}=require('./bench_road.js');const lanes=3,tier=5;
const S={'people (1.6 s gap)':{humans:1},'ours today (0.9 s)':{},'ours, closer (0.6 s)':{headway:.6},'ours, closest (0.4 s)':{headway:.4}};
for(const mix of(process.argv[2]||'cars,trucks').split(','))for(const n in S){const out=[];let free=0,cap=0,best=0;for(const d of[5,15,20,25,30,35,40,50,60]){const r=run({cars:d*10*lanes*2,lanes,tier,mix,cfg:S[n],minutes:5,warm:5});if(!free)free=r.speed;if(r.speed>=.8*free)cap=d;best=Math.max(best,r.flowPerLane);out.push(d+':'+r.speed+(r.crash?'('+r.crash+' crashes)':''))}
 console.log(mix.padEnd(7),n.padEnd(24),'free',free,'| holds up to',cap,'per lane per km | best flow',best,'per lane per hour |',out.join(' '))}
