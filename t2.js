const S=require('./sim.js'),W=S.buildWorld();const P=n=>W.places.find(p=>p.name===n).node,a=P('Rekhapur Railway station'),b=P('Uljhan Market');
function run(label,set,cfg={},act){const s=new S.Sim(W,5,cfg);const seen=[];s.log=m=>seen.push(m);for(const k in set)s.setTraffic(k,set[k]);for(let i=0;i<600;i++)s.step(.2);const c0=s.st.crash;const r=S.chain(W,[a,b],{vmax:33});let d=null;s.onArrive=l=>d=l;s.startTrip('car',r,[b]);const T=Date.now();let k=0,B=0;for(;k<9000;k++){if(act)act(s,k);s.step(.2);if(s.me&&k%25===0)B=Math.max(B,s.bubble(s.me).length)}
 console.log(label.padEnd(26),'cars',s.cars.length,'arrive',d?d.t.toFixed(0):'NO','crash',s.st.crash,'unsafe',s.st.unsafe,'ties',s.st.ties,'done',s.st.done,'rem',s.st.removed,'bubble',B,'ms',((Date.now()-T)/k).toFixed(2));return seen}
module.exports={run,S,W};
if(require.main===module){
const base={all:200};
run('200',base);run('road NH 1 200',{'NH 1':200});run('SH 7 200',{'SH 7':200});run('city0 200',{c0:200});run('all 500',{all:500});
for(const l of[.02,.1,.3])run('loss '+l,base,{loss:l});run('loss .3 cameras',base,{loss:.3,cameras:true});run('loss .3 cam+aeb',base,{loss:.3,cameras:true,aeb:true});
run('hear 50',base,{hear:50});run('hear 100',base,{hear:100});run('humans .3',base,{humans:.3});run('humans .3 cameras',base,{humans:.3,cameras:true});run('signals',base,{junction:'signals'});run('towers off',base,{towers:false});}
