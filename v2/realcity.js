// A real city from open map data. RealCity.build(data) makes the same world object as World2.build, from a file in cities/.
//   Roads, lanes, one-ways, bridges, names, neighbourhoods, hospitals, colleges: OpenStreetMap (ODbL).
//   Car parks, chargers, food stops, schools and how much traffic there is: ESTIMATES, made here.
// Both sides of a divided road share one middle line; W.eoff0 / W.eoff1 say how far each side really lies from it (metres, + = left).
// Other cities are not mapped: each is a 2.4 km piece of road past the edge of the map (city.outside) that sends and takes traffic.
(function(){
'use strict';
const KMH=1/3.6,MIN={0:20,1:30,2:40,5:80,6:30};
function build(d,World2){
 World2=World2||self.World2;
 const N0=d.nodes.length/3,M=d.edges.length/9,X=[],Y=[],Z=[],C=[],roads=[];
 for(let i=0;i<N0;i++){X.push(d.nodes[i*3]/2);Y.push(d.nodes[i*3+1]/2);Z.push(d.nodes[i*3+2]/2);C.push(0)}
 for(let i=0;i<M;i++){const o=i*9,q=d.edges;roads.push([q[o],q[o+1],q[o+2],q[o+3],q[o+4],q[o+5],q[o+6],q[o+7]/2,q[o+8]/2])}
 const at=new Map();roads.forEach(r=>{for(const[n,o]of[[r[0],r[1]],[r[1],r[0]]])if(!at.has(n))at.set(n,o)});
 const names=d.names.slice(),cities=[{id:0,name:d.name,kind:'real',x:0,y:0,r:0,target:d.target||60000,zones:d.zones||110}];
 let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(let i=0;i<N0;i++){x0=Math.min(x0,X[i]);y0=Math.min(y0,Y[i]);x1=Math.max(x1,X[i]);y1=Math.max(y1,Y[i])}
 cities[0].x=(x0+x1)/2;cities[0].y=(y0+y1)/2;cities[0].r=Math.max(x1-x0,y1-y0)/2;
 const exitNode={},places=[];
 for(const g of d.exits){const c=cities.length,a=g.node,b=at.get(a),l=Math.hypot(X[a]-X[b],Y[a]-Y[b]);let ux=(X[a]-X[b])/l,uy=(Y[a]-Y[b])/l;
  // head for the open country: away from the middle, mostly along the road
  const cx=X[a]-cities[0].x,cy=Y[a]-cities[0].y,cl=Math.hypot(cx,cy);ux=ux*2+cx/cl;uy=uy*2+cy/cl;{const m=Math.hypot(ux,uy);ux/=m;uy/=m}
  let nm=names.indexOf(g.road);if(nm<0)nm=names.push(g.road)-1;
  const lanes=g.tier===5?3:g.tier===2&&g.target>1000?2:1;let p=a;
 const push=(x,y,cc)=>{X.push(x);Y.push(y);Z.push(0);C.push(cc);return X.length-1},v=g.tier===5?100:60;
  if(g.tier===5){ // a highway stays divided outside the map too: its two sides only meet at the far end, so nobody turns round at the edge
   const a2=push(X[a]-uy*7,Y[a]+ux*7,0),s=a2;for(const r of roads)if(r[0]===a&&r[2]===5&&r[3])r[0]=a2;X[a]+=uy*7;Y[a]-=ux*7;
   // drive on the left: going out (ux,uy) with y down, the left side is (uy,-ux)
   const o=[a],back=[s];for(let k=1;k<8;k++){o.push(push(X[a]+ux*300*k,Y[a]+uy*300*k,c));back.push(push(X[s]+ux*300*k,Y[s]+uy*300*k,c))}
   p=push((X[a]+X[s])/2+ux*2400,(Y[a]+Y[s])/2+uy*2400,c);o.push(p);back.push(p);
   for(let k=0;k<8;k++){roads.push([o[k],o[k+1],5,1,lanes,v,nm,0,0]);roads.push([back[k+1],back[k],5,1,lanes,v,nm,0,0])}
  }else for(let k=1;k<=8;k++){const n=push(X[a]+ux*300*k,Y[a]+uy*300*k,c);roads.push([p,n,g.tier,0,lanes,v,nm,0,0]);p=n}
  exitNode[g.id]=p;const flow=g.target;
  cities.push({id:c,name:g.name,kind:'outside',outside:true,x:X[p],y:Y[p],r:300,target:Math.round(flow*.6),flow,through:g.tier===5?.45:.15,zones:1});
  places.push({node:p,name:g.name,short:g.name,city:c,kind:'station'})}
 const N=X.length,E=roads.reduce((s,r)=>s+(r[3]?1:2),0);
 const F=n=>new Float32Array(n),I=n=>new Int32Array(n);
 const W={seed:1,scale:1,real:d.id,N,E,nx:F(N),ny:F(N),nz:F(N),ncity:new Int8Array(N),ea:I(E),eb:I(E),eL:F(E),ev:F(E),elanes:new Uint8Array(E),etier:new Uint8Array(E),erev:I(E),ename:new Int16Array(E),ecity:new Int8Array(E),
  ez0:F(E),ez1:F(E),eoff0:F(E),eoff1:F(E),names,cities,interchanges:[],separations:[],fixes:0};
 for(let i=0;i<N;i++){W.nx[i]=X[i];W.ny[i]=Y[i];W.nz[i]=Z[i];W.ncity[i]=C[i]}
 let k=0;const emit=(a,b,r,rev,o0,o1)=>{W.ea[k]=a;W.eb[k]=b;W.eL[k]=Math.hypot(W.nx[b]-W.nx[a],W.ny[b]-W.ny[a]);W.ev[k]=Math.max(MIN[r[2]]||20,r[5])*KMH;W.elanes[k]=r[4];W.etier[k]=r[2];W.erev[k]=rev;W.ename[k]=r[6];
  W.ecity[k]=C[a]===C[b]?C[a]:-1;W.ez0[k]=Z[a];W.ez1[k]=Z[b];W.eoff0[k]=o0;W.eoff1[k]=o1;k++};
 for(const r of roads)if(r[3])emit(r[0],r[1],r,-1,r[7],r[8]);else{const f=k;emit(r[0],r[1],r,f+1,0,0);emit(r[1],r[0],r,f,0,0)}
 const csr=key=>{const s=I(N+1),l=I(E);for(let e=0;e<E;e++)s[key[e]+1]++;for(let i=0;i<N;i++)s[i+1]+=s[i];const p=s.slice(0,N);for(let e=0;e<E;e++)l[p[key[e]]++]=e;return[s,l]};
 [W.outStart,W.outList]=csr(W.ea);[W.inStart,W.inList]=csr(W.eb);
 x0=y0=1e9;x1=y1=-1e9;for(let i=0;i<N;i++){x0=Math.min(x0,X[i]);y0=Math.min(y0,Y[i]);x1=Math.max(x1,X[i]);y1=Math.max(y1,Y[i])}
 W.bounds={x0,y0,x1,y1};
 World2.zones(W,1);
 const c0=cities[0];c0.areas=[];const seen=new Set();
 for(const[n,x,y]of d.stops)if(!seen.has(n)){seen.add(n);c0.areas.push({x,y,name:n})}
 c0.only={parking:70,charge:22,food:60};World2.amenities(W,World2.rng(104734));
 for(const l of W.lots)l.est=1;for(const p of W.places){p.est=1;p.name=p.short}
 for(const[node,name,kind,est]of d.places)W.places.push({node,name,short:name,city:0,kind,est:est||0});
 W.places.push(...places);
 // radio masts: 250 m to 1.5 km apart in the real city; here a plain 1.7 km grid over the built-up part
 W.towers=[];const grid=new Set();for(let i=0;i<N0;i++)grid.add(Math.floor(X[i]/600)+','+Math.floor(Y[i]/600));let n=0;
 for(let row=0,y=y0;y<=y1;y+=1480,row++)for(let x=x0+(row&1)*850;x<=x1;x+=1700)if(grid.has(Math.floor(x/600)+','+Math.floor(y/600)))W.towers.push({x,y,r:1100,name:d.name+' tower '+(++n)});
 // bus lines with real departure times (minutes after midnight); outside ends point at the end of that road
 const exitAt=new Map(d.exits.map(g=>[g.node,exitNode[g.id]]));
 W.realStops=d.stops;W.realBus={valid:d.bus.valid,lines:d.bus.lines.map(l=>({...l,way:l.way.map(v=>exitAt.has(v)?exitAt.get(v):v)}))};

 // Traffic lights: the city lists 58 lit junctions but not which. Mapped lights first, then known main squares, then the largest crossings.
 {const lit=[],want=['Acharya Vihar Square','Jaydev Vihar','CRP Square','AG Square','Rasulgarh Square','Vani Vihar Square','Kalpana Square','Rajmahal Square','Master Canteen','Sriya Square','Ram Mandir','Satya Nagar Square','Damana Square','Patia Square','KIIT Square','Infocity Square','Kalinga Hospital Square','Xavier Square','Power House Square','OUAT Square','Delta Square','Fire Station Square','Khandagiri Square','Airport','Capital Hospital','Governor House Square','Sishu Bhawan','Ravi Talkies Square','Sai Mandir','Rabindra Mandap','Rupali Square','Ganganagar Square','Kalinga Studio Square','Unit 8 Square'];
  const mapped=[[20.26965,85.81285],[20.27381,85.82469],[20.2879,85.84373],[20.2875,85.84313],[20.27802,85.84358],[20.28552,85.84340]].map(([a,o])=>[(o-d.lon0)*d.kx,-(a-d.lat0)*d.ky]),big=[];
  for(let n=0;n<N0;n++){if(Z[n]!==0)continue;const nb=new Set();let w=0,main=0;for(let q=W.inStart[n];q<W.inStart[n+1];q++){const e=W.inList[q];nb.add(W.ea[e]);if(W.etier[e]===5)w=-99;if(W.etier[e]>=1){main++;w+=W.elanes[e]*(W.etier[e]===2?2:1)}}
   for(let q=W.outStart[n];q<W.outStart[n+1];q++){const e=W.outList[q];nb.add(W.eb[e]);if(W.etier[e]===5)w=-99}if(nb.size>2&&main>1&&w>1)big.push([n,w])}
  const take=(x,y,R)=>{let b=-1,bs=0;for(const[n,w]of big){const l=Math.hypot(X[n]-x,Y[n]-y),v=w*(1-l/R/1.5);if(l<R&&v>bs){bs=v;b=n}}if(b>=0&&!lit.some(o=>Math.hypot(X[o]-X[b],Y[o]-Y[b])<90))lit.push(b)};
  for(const[x,y]of mapped)take(x,y,80);for(const s of want){const p=d.stops.filter(q=>q[0]===s);if(p.length)take(p.reduce((a,q)=>a+q[1],0)/p.length,p.reduce((a,q)=>a+q[2],0)/p.length,220)}
  big.sort((a,b)=>b[1]-a[1]);for(const[n]of big){if(lit.length>=58)break;if(!lit.some(o=>Math.hypot(X[o]-X[n],Y[o]-Y[n])<350))lit.push(n)}
  W.lights=new Set(lit)}
 W.codes=['OD','CT','KD','PU','NK','JT','NL','PP','PD','ZA','ZB','ZC'];return W}
const RealCity={build};
if(typeof module!=='undefined')module.exports=RealCity;
if(typeof window!=='undefined')window.RealCity=RealCity;else if(typeof self!=='undefined')self.RealCity=RealCity;
})();
