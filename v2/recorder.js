/* Recorder: replay and "black box" for the followed car and every vehicle in its radio bubble.
   const R=Recorder.attach(H,{plate:ref=>string});  R.follow(ref|null) (null = your own car)
   R.start(ref|null) ... const rec=R.stop();  R.blackbox() = the last 60 s;  R.crashBox = saved by itself after a crash
   rec.encode() -> Uint8Array, Recorder.decode(u8), rec.toJSON(), R.save(rec,name)/list()/load(id)/remove(id)
   const P=Recorder.play(rec): duration, seek, step, speed, tick, at, events, next, prev, why, series
   It only watches: it wraps sim.step, lanes, junctions, crash, link, reroute, hear and log on the instance. */
(function(){
'use strict';
const HZ=5,DT=1/HZ,CHUNK=50,KEEP=60,VERSION=1;
const HALT=1,BOOKED=2,SIGNAL=4,BRAKE=8,PARKED=16,DEAD=32,HEARD=64,HUMAN=128;
const FLAGS={halted:HALT,booked:BOOKED,announcing:SIGNAL,braking:BRAKE,parked:PARKED,dead:DEAD,heard:HEARD,human:HUMAN};
const KINDS=['car','auto','bus','truck','bike'];
const enc=new TextEncoder(),dec=new TextDecoder();
const r1=v=>Math.round(v*10)/10;

// ---------- packed samples ----------
// A chunk holds up to CHUNK samples and can be read on its own.
// Sample: count, then per vehicle: gap to the previous slot, change mask, changed values as differences.
// Position is stored as the difference from "same speed as before", mostly one byte for x and y together.
function Writer(k0){this.k0=k0;this.n=0;this.b=new Uint8Array(4096);this.len=0;this.prev=new Map()}
Writer.prototype.byte=function(v){if(this.len===this.b.length){const n=new Uint8Array(this.len*2);n.set(this.b);this.b=n}this.b[this.len++]=v};
Writer.prototype.u=function(v){while(v>127){this.byte(v&127|128);v>>>=7}this.byte(v)};
Writer.prototype.s=function(v){this.u(v<0?-v*2-1:v*2)};
// rows: [slot,X,Y,Z,heading,speed,accel,lane,flags], sorted by slot
Writer.prototype.add=function(rows){this.u(rows.length);let last=-1;
 for(const r of rows){const slot=r[0];this.u(slot-last-1);last=slot;let p=this.prev.get(slot);
  if(!p||p.at!==this.n-1){this.byte(128);for(let i=1;i<9;i++)this.s(r[i]);this.prev.set(slot,{at:this.n,v:r,dx:0,dy:0});continue}
  const o=p.v,ex=r[1]-o[1]-p.dx,ey=r[2]-o[2]-p.dy;let m=ex||ey?1:0;for(let i=3;i<9;i++)if(r[i]!==o[i])m|=1<<(i-2);
  this.byte(m);
  if(m&1){if(ex>=-7&&ex<=7&&ey>=-7&&ey<=7)this.byte((ex+7)<<4|(ey+7));else{this.byte(255);this.s(ex);this.s(ey)}}
  for(let i=3;i<9;i++)if(m&(1<<(i-2))){if(i===8)this.byte(r[i]);else this.s(r[i]-o[i])}
  p.at=this.n;p.dx=r[1]-o[1];p.dy=r[2]-o[2];p.v=r}
 this.n++};
Writer.prototype.close=function(){return{k0:this.k0,n:this.n,b:this.b.slice(0,this.len)}};
function readChunk(c){const b=c.b;let at=0;const u=()=>{let v=0,sh=0,x;do{x=b[at++];v|=(x&127)<<sh;sh+=7}while(x&128);return v>>>0},s=()=>{const v=u();return v&1?-(v+1)/2:v/2};
 const out=[],prev=new Map();
 for(let n=0;n<c.n;n++){const cnt=u(),rows=[];let last=-1;
  for(let q=0;q<cnt;q++){const slot=last+1+u();last=slot;const m=b[at++];let r;
   if(m===128&&(!prev.has(slot)||prev.get(slot).at!==n-1)){r=[slot];for(let i=1;i<9;i++)r.push(s());prev.set(slot,{at:n,v:r,dx:0,dy:0})}
   else{const p=prev.get(slot),o=p.v;r=o.slice();let ex=0,ey=0;if(m&1){const x=b[at++];if(x===255){ex=s();ey=s()}else{ex=(x>>4)-7;ey=(x&15)-7}}
    r[1]=o[1]+p.dx+ex;r[2]=o[2]+p.dy+ey;for(let i=3;i<9;i++)if(m&(1<<(i-2)))r[i]=i===8?b[at++]:o[i]+s();
    p.at=n;p.dx=r[1]-o[1];p.dy=r[2]-o[2];p.v=r}
   rows.push(r)}
  out.push(rows)}
 return out}

// ---------- recordings ----------
function Recording(o){Object.assign(this,o)}   // {name,date,k0,n,chunks,vehicles,events,followed,range}
Object.defineProperty(Recording.prototype,'duration',{get(){return Math.max(0,(this.n-1)*DT)}});
Object.defineProperty(Recording.prototype,'size',{get(){return this.encode().length}});
Recording.prototype.toJSON=function(){return{version:VERSION,name:this.name,date:this.date,duration:this.duration,followed:this.followed!=null&&this.vehicles[this.followed]?this.vehicles[this.followed].plate:null,
 events:this.events.map(e=>({t:r1(e.st-this.k0*DT),type:e.type,text:e.text,x:e.x,y:e.y,vehicles:e.v.map(s=>this.vehicles[s].plate),data:e.data}))}};
Recording.prototype.encode=function(){const types=[],ti=new Map();
 // vehicle numbers inside sentences are stored as their table position
 const by=new Map(this.vehicles.map((v,i)=>[v.plate,i])),pl=[...by.keys()].sort((a,b)=>b.length-a.length).map(p=>p.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
 const re=pl.length?new RegExp('(?<![A-Za-z0-9])(?:'+pl.join('|')+')(?![A-Za-z0-9])','g'):null;
 const ev=this.events.map(e=>{let k=ti.get(e.type);if(k===undefined){k=types.length;types.push(e.type);ti.set(e.type,k)}
  const row=[Math.round((e.st-this.k0*DT)*10),k,re?e.text.replace(re,p=>'\u0001'+by.get(p)+'\u0002'):e.text,Math.round(e.x),Math.round(e.y),e.v];if(e.data)row.push(e.data);return row});
 const head=enc.encode(JSON.stringify({name:this.name,date:this.date,k0:this.k0,n:this.n,followed:this.followed,range:this.range,vehicles:this.vehicles,types,ev,chunks:this.chunks.map(c=>[c.k0-this.k0,c.n,c.b.length])}));
 const len=9+head.length+this.chunks.reduce((a,c)=>a+c.b.length,0),out=new Uint8Array(len);
 out.set([84,82,69,67,VERSION]);new DataView(out.buffer).setUint32(5,head.length);out.set(head,9);let at=9+head.length;for(const c of this.chunks){out.set(c.b,at);at+=c.b.length}return out};
function decode(u8){if(u8[0]!==84||u8[1]!==82||u8[2]!==69||u8[3]!==67)throw new Error('This is not a recording file.');
 if(u8[4]!==VERSION)throw new Error('This recording was made by a different version.');
 const hl=new DataView(u8.buffer,u8.byteOffset).getUint32(5),h=JSON.parse(dec.decode(u8.subarray(9,9+hl)));let at=9+hl;
 const chunks=h.chunks.map(([k,n,l])=>{const c={k0:h.k0+k,n,b:u8.slice(at,at+l)};at+=l;return c});
 const events=h.ev.map(([t,k,text,x,y,v,data])=>({st:h.k0*DT+t/10,type:h.types[k],text:text.replace(/\u0001(\d+)\u0002/g,(_,i)=>h.vehicles[+i].plate),x,y,v,data}));
 return new Recording({name:h.name,date:h.date,k0:h.k0,n:h.n,followed:h.followed,range:h.range,vehicles:h.vehicles,chunks,events})}

// ---------- playback ----------
function play(rec){if(rec instanceof Uint8Array)rec=decode(rec);
 const cache=new Map(),base=rec.k0,dur=rec.duration;
 const vehicles=rec.vehicles;
 function rows(i){ // sample i of the recording
  const k=base+i;let lo=0,hi=rec.chunks.length-1;while(lo<=hi){const m=lo+hi>>1,c=rec.chunks[m];if(k<c.k0)hi=m-1;else if(k>=c.k0+c.n)lo=m+1;else{let d=cache.get(m);if(!d){d=readChunk(c);cache.set(m,d);if(cache.size>12)cache.delete(cache.keys().next().value)}return d[k-c.k0]}}
  return[]}
 const car=r=>{const a=r[4]/256*2*Math.PI,v=vehicles[r[0]],f=r[8],o={slot:r[0],plate:v.plate,kind:v.kind,x:r[1]/10,y:r[2]/10,h:r[3]/10,heading:a,speed:r[5]/10,accel:r[6]/4,lane:r[7],flags:f};for(const n in FLAGS)o[n]=!!(f&FLAGS[n]);return o};
 const events=rec.events.map((e,id)=>({id,t:r1(e.st-base*DT),type:e.type,text:e.text,x:e.x,y:e.y,vehicles:e.v.map(s=>vehicles[s].plate),data:e.data})).sort((a,b)=>a.t-b.t||a.id-b.id);
 events.forEach((e,i)=>e.id=i);
 const match=(e,f)=>{if(!f)return true;if(f.type&&!(Array.isArray(f.type)?f.type.includes(e.type):e.type===f.type))return false;
  if(f.plate&&!e.vehicles.includes(f.plate))return false;if(f.text&&!e.text.toLowerCase().includes(f.text.toLowerCase()))return false;
  if(f.from!=null&&e.t<f.from)return false;if(f.to!=null&&e.t>f.to)return false;return true};
 let buf=new Float32Array(64*8);
 const P={rec,duration:dur,vehicles,time:0,speed:1,playing:false,
  seek(t){P.time=Math.max(0,Math.min(dur,t));return P.at(P.time)},
  step(d){return P.seek((Math.round(P.time*HZ)+(d<0?-1:1))*DT)},
  play(){if(P.time>=dur)P.time=0;P.playing=true},pause(){P.playing=false},
  tick(realSeconds){if(P.playing){P.time=Math.max(0,Math.min(dur,P.time+realSeconds*P.speed));if(P.time>=dur||P.time<=0&&P.speed<0)P.playing=false}return P.at(P.time)},
  at(t){t=Math.max(0,Math.min(dur,t));const i=Math.min(rec.n-1,Math.floor(t*HZ+1e-6)),f=Math.max(0,t*HZ-i);
   const A=rows(i),next=f>1e-6&&i+1<rec.n?new Map(rows(i+1).map(r=>[r[0],r])):null,list=[];
   for(const r of A){const c=car(r),b=next&&next.get(r[0]);if(b){c.x+=(b[1]/10-c.x)*f;c.y+=(b[2]/10-c.y)*f;c.h+=(b[3]/10-c.h)*f;c.speed+=(b[5]/10-c.speed)*f}list.push(c)}
   if(list.length*8>buf.length)buf=new Float32Array(list.length*16);
   let n=0,me=null;
   for(const c of list){const v=vehicles[c.slot],mine=c.slot===rec.followed;if(mine)me=c;
    buf.set([c.x,c.y,c.h,Math.cos(c.heading),Math.sin(c.heading),Math.max(0,KINDS.indexOf(v.kind)),mine?2:v.color,v.len],n*8);n++}
   const links=[];if(me)for(const c of list)if(c!==me&&c.heard)links.push(c.x,c.y,c.h);
   return{t,cars:{n,data:buf},vehicles:list,followed:me,bubble:me?{x:me.x,y:me.y,h:me.h,r:rec.range,links}:null,events:events.filter(e=>e.t<=t+1e-6&&e.t>t-3)}},
  events(f){return events.filter(e=>match(e,f))},
  next(t,f){return events.find(e=>e.t>t+1e-6&&match(e,f))||null},
  prev(t,f){for(let i=events.length-1;i>=0;i--)if(events[i].t<t-1e-6&&match(events[i],f))return events[i];return null},
  // speed, acceleration and gap to the vehicle in front (same lane, same direction) over time
  series(plate){const slot=vehicles.findIndex(v=>v.plate===plate),out={plate,t:[],speed:[],accel:[],gap:[],ahead:[]};if(slot<0)return out;
   for(let i=0;i<rec.n;i++){const all=rows(i),r=all.find(r=>r[0]===slot);if(!r)continue;const a=r[4]/256*2*Math.PI,dx=Math.cos(a),dy=Math.sin(a);let gap=null,who=null;
    for(const o of all){if(o===r||o[7]!==r[7]||Math.abs(o[3]-r[3])>20)continue;let da=Math.abs(o[4]-r[4]);da=Math.min(da,256-da);if(da>12)continue;const ox=(o[1]-r[1])/10,oy=(o[2]-r[2])/10,along=ox*dx+oy*dy;if(along<=0||Math.abs(ox*dy-oy*dx)>1.75)continue;const g=along-vehicles[o[0]].len;if(gap===null||g<gap){gap=g;who=vehicles[o[0]].plate}}
    out.t.push(r1(i*DT));out.speed.push(r[5]/10);out.accel.push(r[6]/4);out.gap.push(gap===null?null:r1(gap));out.ahead.push(who)}
   return out},
  why(ev){const e=typeof ev==='number'?events[ev]:ev;return e?why(events,vehicles,e):null}};
 return P}

// The 15 seconds before a crash or near miss, and a summary that only states what was recorded.
function why(events,vehicles,e){const V=e.vehicles,has=x=>V.includes(x);
 const list=events.filter(x=>x.t>=e.t-15&&x.t<=e.t+.05&&x.id!==e.id&&x.type!=='joined'&&x.type!=='left'&&x.vehicles.some(has));
 const pair=x=>x.vehicles.length>1&&x.vehicles.every(has),ago=x=>{const s=r1(Math.max(0,e.t-x.t));return s+' seconds before'},facts=[];let cause=null,sure='not certain';
 const unheard=list.filter(x=>x.type==='unheard'&&pair(x)).pop(),lost=list.filter(x=>x.type==='lost'&&pair(x)),sameGap=list.filter(x=>x.type==='same gap'&&pair(x)).pop(),
  close=e.data&&/too close together/.test(e.data.where||''),never=e.data&&/never heard/.test(e.data.where||'');
 if(unheard){cause=unheard.data&&unheard.data.reason==='range'?'out of radio range':'lost messages';sure='likely';
  facts.push(V[0]+' and '+V[1]+' entered a junction without hearing each other ('+(cause==='lost messages'?'messages between them were lost':'they were out of radio range')+'), '+ago(unheard)+'.')}
 else if(never&&lost.length){cause='lost messages';sure='likely';facts.push('Messages between '+V.join(' and ')+' were lost, last '+ago(lost[lost.length-1])+'.')}
 else if(sameGap){cause=lost.length?'lost messages':'same gap';sure='likely';facts.push(V.join(' and ')+' moved into the same gap '+ago(sameGap)+(lost.length?' while messages between them were lost.':'.'))}
 else if(close){cause='crossing times too close';sure='likely';facts.push('Both held a junction slot and crossed too close together.')}
 if(lost.length&&cause!=='lost messages')facts.push('Messages between them were lost '+lost.length+' time'+(lost.length>1?'s':'')+', last '+ago(lost[lost.length-1])+'. The recording does not show that this caused it.');
 if(!lost.length&&!unheard)facts.push('No lost message between them was recorded.');
 for(const p of V){const mine=list.filter(x=>x.vehicles[0]===p),last=t=>mine.filter(x=>x.type===t).pop();
  const b=mine.filter(x=>x.type==='braking'&&e.t-x.t>.5).pop(),l=last('lane change'),g=last('gap refused');
  if(b)facts.push(p+' braked hard '+ago(b)+'.');if(l)facts.push(p+' changed lane '+ago(l)+'.');if(g)facts.push(p+' was refused a gap '+ago(g)+'.');
  const v=vehicles.find(v=>v.plate===p);if(v&&v.human)facts.push(p+' is driven by a person and has no radio.')}
 const head=cause?'Likely cause: '+cause+'.':'The cause is not certain from this recording.';
 return{event:e,vehicles:V,events:list,cause,certainty:sure,summary:[head,...facts].join(' ')}}

// ---------- saving ----------
function store(){const mem=new Map();let db=null,nextId=1;
 const open=()=>db||(db=new Promise(res=>{try{const q=indexedDB.open('traffic-recordings',1);q.onupgradeneeded=()=>{q.result.createObjectStore('rec',{keyPath:'id'});q.result.createObjectStore('meta',{keyPath:'id'})};q.onsuccess=()=>res(q.result);q.onerror=q.onblocked=()=>res(null)}catch(e){res(null)}}));
 const tx=async(names,mode,fn)=>{const d=await open();if(!d)throw new Error('no database');return new Promise((res,rej)=>{const t=d.transaction(names,mode),q=fn(t);t.oncomplete=()=>res(q&&q.result);t.onerror=t.onabort=()=>rej(t.error)})};
 return{
  async save(rec,name){const bytes=rec.encode(),id=Date.now()*1000+nextId++%1000,meta={id,name:name||rec.name,date:rec.date,length:rec.duration,size:bytes.length};
   try{await tx(['rec','meta'],'readwrite',t=>{t.objectStore('rec').put({id,bytes});t.objectStore('meta').put(meta)})}catch(e){mem.set(id,{meta:{...meta,temporary:true},bytes})}return id},
  async list(){let a=[];try{a=await tx(['meta'],'readonly',t=>t.objectStore('meta').getAll())||[]}catch(e){}return a.concat([...mem.values()].map(x=>x.meta)).sort((a,b)=>b.id-a.id)},
  async load(id){if(mem.has(id))return decode(mem.get(id).bytes);try{const r=await tx(['rec'],'readonly',t=>t.objectStore('rec').get(id));return r?decode(r.bytes):null}catch(e){return null}},
  async remove(id){if(mem.delete(id))return;try{await tx(['rec','meta'],'readwrite',t=>{t.objectStore('rec').delete(id);t.objectStore('meta').delete(id)})}catch(e){}}}}

// ---------- attaching to a running simulation ----------
function attach(H,opt={}){const sim=H.sim,E=()=>sim.W.edges;
 const plateFn=opt.plate||(ref=>ref.c.mine?'Your car':'Car '+ref.c.id);
 let vehicles=[],byPlate=new Map(),slotOf=new WeakMap(),idPlate=new Map(); // vehicle table
 let want=null,fol=null,folSlot=null;          // chosen car, resolved car
 let box=[],writer=null,boxEv=[];              // rolling 60 s
 let rec=null;                                 // recording being made
 let member=new Map();                         // car object -> per car memory, for everyone in the bubble
 let lost=new Map(),near=new Map(),lastK=null,inStep=false,probing=false,depth=0,crashAt=null;
 const angle=[]; // heading of each road, worked out once

 const inCars=c=>sim.cars.indexOf(c)>=0;
 function slot(c){let s=slotOf.get(c);if(s!==undefined)return s;const plate=String(plateFn({m:c.m>=0?c.m:-1,c}));s=byPlate.get(plate);
  if(s===undefined){s=vehicles.length;byPlate.set(plate,s);vehicles.push({plate,kind:c.kind,len:c.k.len,color:s%8,human:!!c.human})}
  slotOf.set(c,s);idPlate.set(c.id,plate);return s}
 const name=c=>vehicles[slot(c)].plate;
 function push(type,text,v,data,x,y){const e={st:r1(sim.t),type,text,x:r1(x||0),y:r1(y||0),v};if(data)e.data=data;boxEv.push(e);if(rec)rec.events.push(e);return e}
 const emit=(type,text,cars,data)=>push(type,text,cars.map(slot),data,cars[0]&&cars[0].x,cars[0]&&cars[0].y);
 const road=k=>{const e=E()[k];return e.name||'a '+(e.t==='ramp'?'ramp':e.t+' road')};
 const either=(a,b)=>member.has(a)||member.has(b);

 function resolve(){
  let c=null;
  if(!want)c=sim.me;
  else{if(want.c&&inCars(want.c))c=want.c;else if(want.m>=0){c=sim.cars.find(o=>o.m===want.m&&(!want.plate||name(o)===want.plate))||null}
   if(c){want.c=c;if(c.m>=0)want.m=c.m;want.plate=name(c)}}
  if(c){const s=slot(c);if(folSlot!==null&&s!==folSlot&&!rec){box=[];writer=null;boxEv=[];member=new Map();lastK=null;crashAt=null}folSlot=s}
  fol=c;return c}

 // ----- one sample: 5 per simulated second -----
 function row(c,m,heard){const e=E()[c.e],dt=sim.t-m.t,acc=dt>0?(c.v-m.pv)/dt:0;
  let a=angle[c.e];if(a===undefined)a=angle[c.e]=Math.round(Math.atan2(e.dy,e.dx)/(2*Math.PI)*256)&255;
  const flags=(c.halt?HALT:0)|(c.cl.size?BOOKED:0)|(c.ann?SIGNAL:0)|(acc<-3?BRAKE:0)|(c.parked?PARKED:0)|(c.dead?DEAD:0)|(heard?HEARD:0)|(c.human?HUMAN:0);
  return[m.slot,Math.round(c.x*10),Math.round(c.y*10),Math.round((e.z0+(e.z1-e.z0)*c.s/e.L)*10),a,Math.round(c.v*10),acc>30?120:acc<-30?-120:Math.round(acc*4),c.lane,flags]}
 function sample(k){const c=fol,rows=[];
  if(c){const hear=sim.cfg.hear,h2=hear*hear,first=!member.size;
   for(const o of sim.cars){const dx=o.x-c.x,dy=o.y-c.y;if(o!==c&&dx*dx+dy*dy>=h2)continue;
    let m=member.get(o);if(!m){m={slot:slot(o),t:0,pv:0,k:0,had:false,turn:null,to:null,cool:0,lane:0,slots:0,braking:false,parked:false,stopped:false,sec:-1,no:null,noAt:0,gapNo:null,gapAt:0};member.set(o,m);if(!first)emit('joined',name(o)+' joined the bubble.',[o])}
    const heard=o===c||link0.call(sim,c,o),r=row(o,m,heard);
    watch(o,m,r,!m.k);m.t=sim.t;m.pv=o.v;m.k=k;rows.push(r)}
   for(const[o,m]of member)if(m.k!==k){member.delete(o);emit('left',name(o)+(inCars(o)?' left the bubble.':' is no longer on the detailed roads.'),[o])}
   nearMiss();rows.sort((a,b)=>a[0]-b[0]);
   for(let i=rows.length-1;i>0;i--)if(rows[i][0]===rows[i-1][0])rows.splice(i,1)}
  if(writer&&(writer.n>=CHUNK||writer.k0+writer.n!==k)){box.push(writer.close());if(rec)rec.chunks.push(box[box.length-1]);writer=null}
  if(!writer){writer=new Writer(k);
   // forget what is older than a minute
   while(box.length&&box[0].k0+box[0].n<=k-KEEP*HZ)box.shift();
   const from=(box.length?box[0].k0:k)*DT;let i=0;while(i<boxEv.length&&boxEv[i].st<from)i++;if(i)boxEv.splice(0,i)}
  writer.add(rows)}

 // changes of state seen from one sample to the next
 function watch(c,m,r,fresh){const who=()=>name(c),acc=r[6]/4;
  if(r[8]&BRAKE){if(!m.braking){m.braking=true;emit('braking',who()+' braked hard at '+Math.round(c.v*3.6)+' km/h on '+road(c.e)+'.',[c],{accel:acc,speed:r1(c.v)})}}else if(acc>-1)m.braking=false;
  if(c.parked!==undefined&&!!c.parked!==!!m.parked){if(c.parked)emit(c.charge?'charge':'pull over',who()+(c.charge?' pulled in to charge.':' pulled over at a stop.'),[c]);else if(!fresh)emit('stop',who()+' rejoined the road.',[c]);m.parked=!!c.parked}
  const still=!c.parked&&c.still>3;if(still&&!m.stopped&&!c.dead)emit('stop',who()+' is stopped on '+road(c.e)+(c.halt?', waiting at a junction.':'.'),[c],{halted:!!c.halt});m.stopped=still;
  // wants to pass a slower vehicle but a vehicle alongside is in the way (looked at once a second)
  const sec=Math.floor(sim.t);if(sec!==m.sec){m.sec=sec;refusedGap(c,m)}}
 const alongside=(c,q)=>{for(const o of q){const d=o.s-c.s;if(d>60)break;if(d<-60||o===c||o.haz)continue;if(d>=0?d-o.k.len<=3+c.v*.5+Math.max(0,c.v-o.v)*1.5:-d-c.k.len<=3+o.v*.5+Math.max(0,o.v-c.v)*2)return o}return null};
 function refusedGap(c,m){const e=E()[c.e];if(e.lanes<2||c.parked||c.dead||c.ann||c.cool>0||c.v<1||e.L-c.s<30||c.s<c.k.len+25)return;
  const block=(c.lane+1<e.lanes&&alongside(c,e.q[c.lane+1]))||(c.lane>0&&alongside(c,e.q[c.lane-1]));if(!block)return;
  probing=true;const v0=sim.want(c,e),L=sim.lead(c,c.lane);probing=false;
  if(!(L&&L.gap<Math.max(40,c.v*5)&&L.v<v0*.85&&L.v>1))return;
  if(m.gapNo!==block||sim.t-m.gapAt>20)emit('gap refused',name(c)+' could not move over to pass: '+name(block)+' was in the way.',[c,block]);m.gapNo=block;m.gapAt=sim.t}

 function nearMiss(){const list=[];for(const c of member.keys())if(!c.parked)list.push(c);const n=list.length,edges=E();
  for(let i=0;i<n;i++){const a=list[i],ax=a.x,ay=a.y;for(let j=i+1;j<n;j++){const b=list[j],rx=b.x-ax,ry=b.y-ay;if(rx*rx+ry*ry>1600)continue;
    if(a.v<.5&&b.v<.5||a.dead&&b.dead)continue;
    const p=edges[a.e],q=edges[b.e],dot=p.dx*q.dx+p.dy*q.dy;let gap=null,ttc=null,f=a,g=b;
    if(a.e===b.e||dot>.95){if(a.e===b.e&&a.lane!==b.lane)continue;const along=rx*p.dx+ry*p.dy,side=rx*p.dy-ry*p.dx;if(side>1.6||side<-1.6)continue;
     if(along<0){f=b;g=a}                       // f follows g
     gap=Math.abs(along)-g.k.len;if(f.v<=3)continue;const closing=f.v-g.v;if(closing>.5&&gap>0)ttc=gap/closing;
     if(!(gap<2||ttc!==null&&ttc<1.5))continue}
    else if(dot>-.9){const vx=q.dx*b.v-p.dx*a.v,vy=q.dy*b.v-p.dy*a.v,vv=vx*vx+vy*vy;if(vv<9)continue;const t=-(rx*vx+ry*vy)/vv;if(t<0||t>1.5)continue;const mx=rx+vx*t,my=ry+vy*t;if(mx*mx+my*my>6.25)continue;ttc=t}
    else continue;
    if(Math.abs(p.z0+(p.z1-p.z0)*a.s/p.L-q.z0-(q.z1-q.z0)*b.s/q.L)>2.5)continue;
    const key=a.id<b.id?a.id*1e7+b.id:b.id*1e7+a.id,last=near.get(key);near.set(key,sim.t);if(last!==undefined&&sim.t-last<5)continue;
    emit('near miss',name(f)+' came very close to '+name(g)+(ttc!==null?', '+r1(ttc)+' seconds from hitting':', '+r1(Math.max(0,gap))+' metres apart')+'.',[f,g],{ttc:ttc===null?null:r1(ttc),gap:gap===null?null:r1(gap)})}}}

 // ----- hooks -----
 const wrap=(k,make)=>{const orig=sim[k];sim[k]=make(orig);return orig};
 const link0=sim.link;
 const linkHook=function(a,b){const ok=link0.call(this,a,b);
  if(!ok&&inStep&&!probing&&!a.human&&!b.human&&!b.haz&&either(a,b)&&(a.x-b.x)**2+(a.y-b.y)**2<this.cfg.hear**2){
   const key=a.id<b.id?a.id*1e7+b.id:b.id*1e7+a.id,last=lost.get(key);lost.set(key,this.t);if(last===undefined||this.t-last>1.5)emit('lost',name(a)+' could not hear '+name(b)+': the message was lost.',[a,b])}
  return ok};
 const ownLink=Object.prototype.hasOwnProperty.call(sim,'link');
 function hookLink(){if(sim.cfg.loss){if(sim.link===link0)sim.link=linkHook}else if(sim.link===linkHook){if(ownLink)sim.link=link0;else delete sim.link}}
 // who took the gap this car wanted: the nearest one announcing (or just moving into) the lane next to it
 function winner(c){let best=null,d=1e9;for(const o of sim.cars){if(o===c||o.e!==c.e)continue;const to=o.ann?o.ann.to:member.has(o)&&member.get(o).lane!==o.lane?o.lane:null;
   if(to===null||Math.abs(to-c.lane)!==1)continue;const x=Math.abs(o.s-c.s);if(x<d){d=x;best=o}}return best}
 wrap('lanes',orig=>function(dt){if(!member.size)return orig.call(this,dt);
  for(const[c,m]of member){m.to=c.ann?c.ann.to:null;m.cool=c.cool;m.lane=c.lane;m.slots=c.cl.size}
  const unsafe=this.st.unsafe,ties=this.st.ties;orig.call(this,dt);
  const moved=[];
  for(const[c,b]of member){
   if(this.st.ties!==ties&&c.cool===2&&b.cool!==2){const w=winner(c);if(w)emit('tie-break',name(c)+' lost the tie-break for a gap to '+name(w)+', which was closer.',[c,w],{won:name(w),lost:name(c)})}
   else if(c.ann&&c.ann.to!==b.to)emit('announce',name(c)+' announced a move to lane '+(c.ann.to+1)+' on '+road(c.e)+'.',[c],{to:c.ann.to});
   else if(!c.ann&&b.to!==null&&c.lane===b.lane)emit('gap refused',name(c)+' dropped its lane change: the gap was no longer safe.',[c]);
   if(c.lane!==b.lane){moved.push(c);emit('lane change',name(c)+' moved to lane '+(c.lane+1)+'.',[c],{from:b.lane,to:c.lane})}
   if(c.cl.size<b.slots)emit('slot given up',name(c)+' gave up its junction slot because it changed lane.',[c])}
  if(this.st.unsafe>unsafe)for(const c of moved){for(const[o]of member)if(o!==c&&o.e===c.e&&o.lane===c.lane&&Math.abs(o.s-c.s)<c.k.len+o.k.len+4+c.v){emit('same gap',name(c)+' and '+name(o)+' moved into the same gap.',[c,o]);break}}});

 // why was this car not given a slot? Uses the same questions the junction code asks.
 function refusal(c,n){const edges=E(),i=c.e,o=c.r[c.i+1],e=edges[i],f=edges[o];
  if(o===e.rev&&n.deg<3&&!n.claims.size)return{key:'turn',text:'it was waiting for a clear road to turn round'};
  const d=e.L-c.s,m={c,d,i,o,l:c.lane,ol:Math.min(c.lane,f.lanes-1)};
  if(sim.cfg.junction==='signals'&&n.sig){const ph=(sim.t+n.id*7)%46,ax=Math.abs(e.dx)>Math.abs(e.dy)?0:23;if(ph<ax||ph>ax+19)return{key:'red',text:'the light was red'}}
  if(sim.cfg.junction==='box'&&!c.human&&!sim.hearsBox(c,n,d))return{key:'box',text:'the junction box did not answer'};
  if(n.turn&&n.turn.i!==i)return{key:'turn'+n.turn.i,text:'another road had the turn'};
  for(const q of e.q[c.lane]||[])if(!q.haz&&q.s>c.s&&q.r[q.i+1]!==undefined&&!n.claims.has(q)&&q.halt)return{key:'ahead'+q.id,who:q,text:name(q)+' ahead in the same lane had no slot yet'};
  const me=sim.slot?sim.slot(c,m,edges):null;
  for(const[k,q]of n.claims)if(k!==c&&sim.crosses(n,m,q)){
   if(me){const other=sim.slot(k,q,edges);if(!(me[0]<other[1]+.8&&other[0]<me[1]+.8)&&!(q.o===m.o&&q.ol===m.ol&&m.i!==q.i))continue}
   return{key:'car'+k.id,who:k,text:name(k)+' was in the way, crossing at the same time'}}
  if(!sim.active.has(o)?sim.full(o):f.q[m.ol]&&f.q[m.ol][0]&&f.q[m.ol][0].s-f.q[m.ol][0].k.len<=c.k.len+4+n.claims.size*8)return{key:'room',text:'there was no room on '+road(o)};
  return{key:'unknown',text:'the reason was not recorded'}}

 const unheard=k=>{k.told=true;emit('unheard',name(k.a)+' and '+name(k.b)+' entered a junction together without hearing each other'+(k.why==='range'?' (out of range).':' (message lost).'),[k.a,k.b],{reason:k.why})};

 wrap('junctions',orig=>function(){if(!member.size)return orig.apply(this,arguments);
  const N=this.W.nodes,edges=this.W.edges,risks=this.risks.length;
  for(const[c,m]of member){const n=N[edges[c.e].b];m.had=c.cl.size>0&&c.cl.has(n);m.turn=n.turn}
  orig.apply(this,arguments);
  for(const[c,m]of member){const n=N[edges[c.e].b],has=c.cl.size>0&&c.cl.has(n),had=m.had;
   if(has&&!had){const q=n.claims.get(c),others=[];for(const[k,o]of n.claims)if(k!==c&&this.crosses(n,q,o))others.push(k);
    emit('slot booked',name(c)+' booked a slot through the junction, from '+road(q.i)+' to '+road(q.o)+(others.length?', after '+others.slice(0,2).map(name).join(' and '):'')+'.',[c,...others.slice(0,2)],{junction:n.id});m.no=null}
   else if(!has&&had)emit('slot given up',name(c)+' gave up its junction slot: another booked vehicle would now cross at the same time, or its plan changed.',[c],{junction:n.id});
   if(!has&&c.halt&&(!m.no||this.t-m.noAt>=1)){m.noAt=this.t;const why=refusal(c,n),key=n.id+why.key;if(m.no!==key&&!(why.key==='unknown'&&m.no)){m.no=key;emit('slot refused',name(c)+' was not given a slot: '+why.text+'.',why.who?[c,why.who]:[c],{junction:n.id,reason:why.text})}}}
  for(const[c,m]of member){const n=N[edges[c.e].b],T=n.turn,t=m.turn;if(!T||T===t||t&&T.i===t.i&&T.until===t.until||T.told)continue;T.told=true;let w=null;for(const[o]of member)if(o.e===T.i&&o.wait>8){w=o;break}
   emit('turn given','After a long wait, '+road(T.i)+' was given a 10 second turn'+(w?', asked for by '+name(w):'')+'.',[w||c],{junction:n.id})}
  for(let i=risks;i<this.risks.length;i++){const k=this.risks[i];if(k.near)continue;k.why=(k.a.x-k.b.x)**2+(k.a.y-k.b.y)**2>=this.cfg.hear**2?'range':'lost';if(either(k.a,k.b))unheard(k)}});

 wrap('crash',orig=>function(a,b,where){const t=either(a,b),mine=a===fol||b===fol;orig.call(this,a,b,where);
  if(t){ // they were outside the bubble when they entered the junction: log that now
   const k=this.risks.find(k=>k.why&&!k.told&&(k.a===a&&k.b===b||k.a===b&&k.b===a));if(k)unheard(k);emit('crash',name(a)+' and '+name(b)+' crashed: they '+where,[a,b],{where});if(mine&&crashAt===null)crashAt=this.t}});
 wrap('reroute',orig=>function(c,why){if(!member.has(c))return orig.apply(this,arguments);const old=c.r.slice(c.i+1).join(),need=c.need,ok=orig.apply(this,arguments);
  if(ok&&(why||c.m<0)&&c.r.slice(c.i+1).join()!==old){const reason=why||need||'new plan';emit('reroute',name(c)+' changed its route. Reason: '+String(reason).replace(/\.$/,'')+'.',[c],{reason})}
  return ok});
 wrap('hear',orig=>function(c){if(!member.has(c)||!this.haz.length)return orig.call(this,c);const had=new Set(c.know);orig.call(this,c);
  for(const h of this.haz)if(c.know.has(h.id)&&!had.has(h.id)){const p=this.pos(c),far=(h.x-p.x)**2+(h.y-p.y)**2>=this.cfg.hear**2,tower=h.told&&far;
   emit(tower?'tower alert':'hazard heard',name(c)+(tower?' received a tower alert from '+(h.via||'a tower'):' heard from nearby')+': '+(h.shut?'road shut':'lane blocked')+' on '+road(h.e)+'.',[c],{hazard:h.kind})}});
 // messages meant for the driver; re-wrapped if the page replaces sim.log later
 let logHook=null;
 function hookLog(){if(sim.log===logHook)return;const inner=sim.log;logHook=function(msg,kind){
   if(depth++===0&&inStep&&fol&&kind!=='net'){const text=String(msg).replace(/\b[Cc]ar (\d+)\b/g,(s,id)=>idPlate.get(+id)||s);push('message',text,[slot(fol)],null,fol.x,fol.y)}
   try{return inner&&inner.apply(this,arguments)}finally{depth--}};sim.log=logHook}

 wrap('step',orig=>function(dt){hookLog();hookLink();if(!fol||!inCars(fol))resolve();else if(!want&&fol!==sim.me)resolve();
  inStep=true;try{orig.call(this,dt)}finally{inStep=false}
  resolve();
  const k=Math.floor(this.t*HZ+1e-6);
  if(lastK===null)lastK=k-1;
  if(fol||rec)while(lastK<k)sample(++lastK);else lastK=k;   // with no car the last minute is kept as it was
  if(crashAt!==null&&this.t>=crashAt+5){R.crashBox=R.blackbox();crashAt=-Infinity}});

 const make=(chunks,events,nm)=>{const k0=chunks.length?chunks[0].k0:Math.round(sim.t*HZ),n=chunks.length?chunks[chunks.length-1].k0+chunks[chunks.length-1].n-k0:0;
  return new Recording({name:nm||(folSlot===null?'Recording':vehicles[folSlot].plate)+', '+new Date().toLocaleString(),date:new Date().toISOString(),k0,n,chunks,vehicles:vehicles.slice(),events:events.filter(e=>e.st>=k0*DT-DT),followed:folSlot,range:sim.cfg.hear})};
 const flush=()=>{if(writer&&writer.n){box.push(writer.close());if(rec)rec.chunks.push(box[box.length-1])}writer=null};
 const R={
  crashBox:null,
  follow(ref){if(rec)return false;const c=ref&&(ref.c||sim.cars.find(o=>o.m===ref.m)),was=folSlot;want=ref?{m:ref.m>=0?ref.m:c?c.m:-1,c:c||null}:null;fol=null;resolve();if(ref&&!fol&&was!==null){box=[];writer=null;boxEv=[];member=new Map();folSlot=null;crashAt=null}return true},
  start(ref){if(rec)return false;if(ref!==undefined)R.follow(ref);else resolve();flush();rec={chunks:[],events:[]};return true},
  stop(){if(!rec)return null;flush();const r=rec;rec=null;return make(r.chunks,r.events)},
  blackbox(){const chunks=box.slice();if(writer&&writer.n)chunks.push(writer.close());return make(chunks,boxEv)},
  // the single place events are logged; other modules may call it
  event(type,text,data){const v=[];let x=data&&data.x,y=data&&data.y;for(const q of(data&&data.vehicles)||[]){const c=q&&(q.c||(q.k?q:null));if(c){v.push(slot(c));if(x===undefined){x=c.x;y=c.y}}else if(byPlate.has(q))v.push(byPlate.get(q))}
   if(!v.length&&folSlot!==null)v.push(folSlot);if(x===undefined&&fol){x=fol.x;y=fol.y}
   let d=null;if(data){d={...data};delete d.vehicles;delete d.x;delete d.y;d=Object.keys(d).length?JSON.parse(JSON.stringify(d)):null}
   return push(type,String(text),v,d,x,y)}};
 Object.defineProperties(R,{recording:{get:()=>!!rec},followed:{get:()=>fol?{m:fol.m>=0?fol.m:-1,c:fol}:null}});
 const S=store();R.save=S.save;R.list=S.list;R.load=S.load;R.remove=S.remove;
 return R}

const Recorder={attach,play,decode,HZ,FLAGS};
if(typeof window!=='undefined')window.Recorder=Recorder;
if(typeof module!=='undefined')module.exports=Recorder;
})();
