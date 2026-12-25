// data gaps: reachability, roads, buses
process.chdir(process.argv[2]);process.env.CITY='bhubaneswar';const r=m=>require(process.argv[2]+'/'+m);const W=r('world.js')();
const P=W.places.filter(p=>!p.est&&p.kind!=='school'&&p.city===0);const cnt={};for(const p of P)cnt[p.kind]=(cnt[p.kind]||0)+1;console.log('real places',P.length,JSON.stringify(cnt));
// duplicate names
const n={};for(const p of P)n[p.short]=(n[p.short]||0)+1;console.log('places sharing one road point',P.length-new Set(P.map(p=>p.node)).size);
const want=['KIIT','KIMS Hospital','Patia Square','Jagamara','Khandagiri','Udayagiri','Nandankanan','Esplanade','Pal Heights','BMC Bhawani Mall','Utkal University','Kalinga Stadium','Ekamra Haat','Lingaraj Temple','Mukteswar','ITER (SOA University)','SUM Hospital','AIIMS','Capital Hospital','Apollo','Xavier','Infocity','Nexus','DN Regalia','Saheed Nagar','Nayapalli','Chandrasekharpur','Old Town','Unit','Mancheswar','Airport','Baramunda','Dhauli','IMFA','Kalinga Hospital','Trident','CET','Silicon','Rama Devi','BJB','Institute of Physics','NISER','Raj Bhavan','Regional Museum','Biju Patnaik Park','Forest Park'];
const all=[...W.places.filter(p=>!p.est).map(p=>p.short),...W.realStops.map(s=>s[0])].map(s=>s.toLowerCase());console.log('NOT findable:',want.filter(w=>!all.some(a=>a.includes(w.toLowerCase()))).join(', '));const pl=W.places.filter(p=>!p.est).map(p=>p.short.toLowerCase());console.log('named on map but not pickable as a trip place:',want.filter(w=>all.some(a=>a.includes(w.toLowerCase()))&&!pl.some(a=>a.includes(w.toLowerCase()))).join(', '));
let nl=0,L=0,un=0,main=0,mainun=0;for(let e=0;e<W.E;e++){L+=W.eL[e];if(W.ename[e]<0)un+=W.eL[e];if(W.etier[e]>=1&&W.etier[e]<6){main+=W.eL[e];if(W.ename[e]<0)mainun+=W.eL[e]}}console.log('road length without a name',(un/L*100).toFixed(0)+'%, main roads',(mainun/main*100).toFixed(0)+'%');
const lim={};for(let e=0;e<W.E;e++)if(W.etier[e]===5)lim[Math.round(W.ev[e]*3.6)]=(lim[Math.round(W.ev[e]*3.6)]||0)+W.eL[e]/1000|0;console.log('highway limits km',JSON.stringify(lim));
// buses
const s=W.realStops;console.log('stops',s.length,'placed by hand',s.filter(x=>x[3]).length);
