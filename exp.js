const S=require('./sim.js'),W=S.buildWorld();
function ex(label,set,cfg={},hz){let cr=0,km=0,sec=0,rem=0,un=0,tie=0,done=0;for(const seed of[1,2,3]){const s=new S.Sim(W,seed,cfg);for(const k in set)s.setTraffic(k,set[k]);for(let i=0;i<9000;i++){if(i===1500){s.st.crash=s.st.removed=s.st.unsafe=s.st.done=s.st.ties=0;if(hz)hz(s)}s.step(.2);if(i>1500&&i%5===0)for(const c of s.cars)if(!c.parked){km+=c.v/1000;sec++}}cr+=s.st.crash;rem+=s.st.removed;un+=s.st.unsafe;tie+=s.st.ties;done+=s.st.done}
 console.log(label.padEnd(34),'crashes',String(cr).padStart(4),'per1000km',(cr/km*1000).toFixed(1).padStart(6),'speed',(km*3600/sec).toFixed(1),'km/h trips',done,'stuck',rem,'ties',tie,'unsafe',un)}
const b={all:200};
ex('perfect radio 200',b);ex('perfect radio 500',{all:500});ex('NH1 200',{'NH 1':200});ex('SH7 200',{'SH 7':200});ex('one city 200',{c0:200});ex('unplanned city 200',{c4:200});
ex('signals 200',b,{junction:'signals'});ex('signals 500',{all:500},{junction:'signals'});ex('signals one city 200',{c0:200},{junction:'signals'});ex('signals unplanned 200',{c4:200},{junction:'signals'});
for(const l of[.01,.05,.2]){ex('loss '+l,b,{loss:l});ex('loss '+l+' + cameras',b,{loss:l,cameras:true});ex('loss '+l+' + cameras + AEB',b,{loss:l,cameras:true,aeb:true})}
ex('hear 100',b,{hear:100});ex('hear 150',b,{hear:150});ex('hear 200',b,{hear:200});ex('tie rule off NH1',{'NH 1':200},{tie:false});
ex('humans 30%',b,{humans:.3});ex('humans 30% + cameras',b,{humans:.3,cameras:true});ex('humans 100% + signals',b,{humans:1,junction:'signals'});ex('everyone in a hurry',b,{rush:1});
const shut=s=>{const l=W.edges.filter(e=>e.name==='NH 1');s.addHazard(l[Math.floor(l.length/4)].id,200,'close')};
for(const sp of[0,.4,1])ex('NH1 shut, spread '+sp,{all:400},{spread:sp,delay:60},shut);ex('NH1 shut, no towers',{all:400},{towers:false},shut);
