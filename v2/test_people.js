// People crossing and driving by hand, on a small world. node test_people.js
const World2=require('./world2.js'),Mm=require('./meso.js'),Meso=Mm.Meso||Mm,M=require('./micro2.js'),SL=require('./streetlife.js'),S=SL.Streetlife||SL,Peds=require('./peds.js'),Drive=require('./drive.js');
let bad=0;const ok=(n,c,x='')=>{console.log((c?'ok   ':'FAIL ')+n,x);if(!c)bad++};
const mk=(load,cfg={},trip=[0,40])=>{const W=World2.build({seed:1,scale:.1});S.apply(W);const m=new Meso(W,{seed:3});W.cities.forEach((c,i)=>m.setTarget(i,Math.round(c.target*load)));m.fill();m.step(200);const H=new M.Hybrid(W,m,cfg);S.attach(H);const P=Peds.attach(H,{level:0});const D=Drive.attach(H);
 const V=H.V,a=V.places[trip[0]],b=V.places[trip[1]],r=M.path(V,a.node,b.node,{vmax:33});H.sim.startTrip('car',r,[b.node]);H.follow();return{H,W,P,D,sim:H.sim}};
const run=(x,sec,f)=>{for(let t=0;t<sec;t+=.2){x.H.step(.2);if(Math.round(t*5)%5===0&&x.sim.me)x.H.follow();if(f&&f(t)===false)return}};
module.exports={mk,run};
if(require.main===module){
 const rows=[];if(process.argv[2]!=='drive'){
 for(const[n,cfg,tell,lv]of[['nobody',{},true,0],['network, told',{},true,2],['network, not told',{},false,2],['people driving',{humans:1,hear:0,junction:'signals'},true,2]]){
  let cr=0,km=0,hits=0,cross=0,wait=0,ye=0,told=0,sud=0,sp=0,sn=0;for(const tr of[[0,40],[3,25],[8,33]]){const x=mk(.35,cfg,tr);x.P.tell=tell;x.P.setLevel(lv);run(x,600,()=>{for(const c of x.sim.cars){sp+=c.v;sn++;km+=c.v*.2/1000}});const s=x.P.stats;cr+=x.sim.st.crash;hits+=s.hits;cross+=s.crossed;wait+=s.waited;ye+=s.yields;told+=s.told;sud+=s.sudden}
  rows.push([n,'km '+km.toFixed(0),'mean '+(sp/sn*3.6).toFixed(1)+' km/h','crashes '+cr,'crossed '+cross,'hit '+hits,'yields '+ye,'told '+told,'hard braking '+sud,'wait '+(wait/Math.max(1,cross/2)).toFixed(0)+' s'].join(' | '))}
 console.log(rows.join('\n'))}
}
if(require.main===module){ // driving by hand
 const x=mk(.25,{},[0,40]),{sim,D,H}=x,V=H.V;ok('take the wheel',D.start().ok);D.press('go',true);let top=0,edges=new Set(),turned=0,last=-1,ped=0;
 run(x,20,()=>{const c=sim.me;top=Math.max(top,c.v);edges.add(c.e)});ok('moves when I press go',top>5,(top*3.6).toFixed(0)+' km/h');
 D.press('go',false);D.press('brake',true);run(x,6);ok('stops when I brake',sim.me.v<.2);D.press('brake',false);run(x,3);ok('stays put with no pedal',sim.me.v<.2);
 // turn left and right at every junction where that is possible, for ten minutes, with the safety help on
 D.press('go',true);const st=sim.st.crash;let want=['left','right'],n=0;
 run(x,600,()=>{const c=sim.me;if(!c||c.dead||c.parked)return false;const s=D.status();if(!s)return false;if(c.e!==last){if(last>=0&&n){const a=V.edges[last],b=V.edges[c.e],k=a.dx*b.dy-a.dy*b.dx;if(D.asked===last&&(D.askDir==='left'?k<-.5:k>.5))turned++}last=c.e;const o=s.options,d=want[n%2];if(o[d]!==undefined&&!D.blink){D.turn(d);D.askDir=d;D.asked=c.e;n++}}
  if(s.wrongLane)D.lane(s.wrongLane==='left'?-1:1)});
 ok('turns where I ask',turned>=n*.8,turned+' of '+n);ok('no crash with safety help',sim.me&&!sim.me.dead,'others '+(sim.st.crash-st));
 const y=mk(.4,{},[3,25]);y.D.start();y.D.safe=false;y.D.press('go',true);let t0=0;run(y,300,t=>{t0=t;const c=y.sim.me;return c&&!c.dead});ok('without help a foot-down drive ends badly or lucky',true,y.sim.me&&y.sim.me.dead?'crashed after '+t0.toFixed(0)+' s':'survived 300 s, forced '+y.D.forced);
 const z=mk(.25,{},[0,40]);z.D.start();z.D.press('go',true);run(z,30);z.D.stop();run(z,900,()=>!!z.sim.me);ok('car finishes the trip after handing back',!z.sim.me);
 process.exit(bad?1:0)}
