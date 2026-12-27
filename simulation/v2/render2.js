/* Render2: WebGL2 road map with a 2.5D oblique look for roads, plus a 2D canvas overlay for text.
   Car data per car: [x,y,h,dirx,diry,kind(0 car,1 auto,2 bus,3 truck,4 motorcycle),colorIndex,length], x,y = centre of the car.
   speedTint[e] is congestion: 0 free .. 1 jammed. */
(function(){
'use strict';
const SM=typeof module!=='undefined'?require('./smooth.js'):window.Smooth;
const LW=3.5;                       // lane width, m
const LX=-0.45,LY=-1.35;              // screen shift (in metres) per metre of height
const CH=384;                       // chunk size, m
const STR=9;                        // floats per vertex: x,y,h,ox,oy,hw,col,a,b
const CUTS=[-0.5,0.8,4];            // height layer boundaries: under | ground | low deck | high deck
const layerOf=h=>h<CUTS[0]?0:h<CUTS[1]?1:h<CUTS[2]?2:3;
const GROUP=[0,1,2,3,3,3,2];        // tier -> draw group (minor drawn first)
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t)};
const hash=(a,b)=>{let h=Math.imul(a|0,374761393)+Math.imul(b|0,668265263)|0;h=Math.imul(h^(h>>>13),1274126177);return((h^(h>>>16))>>>0)/4294967296};

const THEMES={
 light:{land:'#dde8d2',town:'#eeede7',case:'#a9b0ab',r0:'#ffffff',r1:'#ffffff',r2:'#fff0b8',r3:'#ffd36a',r4:'#f7a83c',route:'#1558e0',alt:'#8aa5d8',ink:'#14201a',panel:'#ffffff',sign:'#0b5a3a',bad:'#b3261e',mute:'#55645b',
  asphalt:'#a4acb4',mark:'#ffffff',median:'#d9ddd2',centre:'#f6d465',build:'#dcd8cd',build2:'#d3d0c8',build3:'#e2d5c6',edge:'#c3beb1',park:'#cadfb8',lot:'#c3c7cc',tree:'#9cc48c',drive:'#c9cbc6',
  side:'#7d858d',parapet:'#eef0f1',rim:'#c2c6c2',wall:'#6f767c',pillar:'#8e959c',shadow:'#1b2430'},
 dark:{land:'#17241c',town:'#222b27',case:'#0c120f',r0:'#414e47',r1:'#4c5b53',r2:'#6f6a45',r3:'#8d7330',r4:'#b06f22',route:'#5c94ff',alt:'#5a6f99',ink:'#eaf1ec',panel:'#18201c',sign:'#0b5a3a',bad:'#ff9a90',mute:'#a3b3a9',
  asphalt:'#46505a',mark:'#c3ccd4',median:'#2b3632',centre:'#b8993c',build:'#2d3834',build2:'#333d3a',build3:'#38362f',edge:'#1b2320',park:'#203525',lot:'#343c43',tree:'#2f5236',drive:'#39423f',
  side:'#222a30',parapet:'#8d979f',rim:'#566059',wall:'#10161a',pillar:'#394248',shadow:'#000000'}};
// colour slots used by the shaders
const COL=['r0','r1','r2','r3','r3','r4','r3','route','alt','case','mark','median','centre','build','build2','build3','edge','park','lot','drive','side','parapet','rim','wall','pillar','town','shadow','ink','panel','asphalt','bad','tree'];
const C_={};COL.forEach((k,i)=>{if(!(k in C_))C_[k]=i});

const ROAD_VS=`#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec2 n; layout(location=2) in vec3 m; // m: halfwidth, meta, along
layout(location=3) in float ab;
uniform vec2 cam,view; uniform float z,extra,shrink; uniform float minHW[9]; uniform float useTint; uniform sampler2D tint;
out float side; flat out int col; out float t0; out float t1; out float depth; out float widthPx;
float T(float id){int i=int(id);return i<0?0.:texelFetch(tint,ivec2(i&511,i>>9),0).r;}
void main(){
 int meta=int(m.y); col=meta>>2; side=float(meta&3)-1.;
 vec2 s=(p.xy-cam+p.z*vec2(${LX.toFixed(2)},${LY.toFixed(2)}))*z+view*.5;
 float w=m.x>0.?max(max(m.x*z,minHW[min(col,8)])+extra-shrink,0.):0.;
 s+=n*w; widthPx=w; depth=p.z;
 t0=0.;t1=0.; if(useTint>0.){t0=T(m.z);t1=T(ab);}
 gl_Position=vec4(s.x/view.x*2.-1.,1.-s.y/view.y*2.,0,1);
}`;
const ROAD_FS=`#version 300 es
precision highp float; precision highp int;
in float side; flat in int col; in float t0; in float t1; in float depth; in float widthPx;
uniform vec3 pal[40]; uniform float alpha,asph,useTint,feather; uniform int force;
out vec4 o;
void main(){
 vec3 c=force>=0?pal[force]:pal[col];
 if(force<0&&col<7) c=mix(c,mix(pal[29],c,.14),asph);
 if(force<0&&depth<-.5) c*=1.-.035*min(-depth,6.);
 if(useTint>0.&&force<0&&col<7){
  float t=widthPx<5.?max(t0,t1):(side>0.?t0:t1);
  vec3 hot=t<.6?mix(vec3(.96,.66,.18),vec3(.91,.36,.16),smoothstep(.3,.6,t)):mix(vec3(.91,.36,.16),vec3(.62,.09,.09),smoothstep(.6,1.,t));
  c=mix(c,hot,smoothstep(.15,.4,t)*.92);
 }
 float a=alpha; if(feather>0.) a*=1.-smoothstep(1.-feather,1.,abs(side));
 o=vec4(c*a,a);
}`;
const FLAT_VS=`#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec2 n; layout(location=2) in vec3 m; layout(location=3) in float dash;
uniform vec2 cam,view; uniform float z,minPx;
out float along; flat out float period; flat out int col; out float cover;
void main(){
 vec2 s=(p.xy-cam+p.z*vec2(${LX.toFixed(2)},${LY.toFixed(2)}))*z+view*.5;
 cover=1.; if(m.x>0.){float w=m.x*z; if(w<minPx){cover=max(w/minPx,.45);w=minPx;} s+=n*w;}
 col=int(m.y); along=m.z; period=dash;
 gl_Position=vec4(s.x/view.x*2.-1.,1.-s.y/view.y*2.,0,1);
}`;
const FLAT_FS=`#version 300 es
precision highp float; precision highp int;
in float along; flat in float period; flat in int col; in float cover;
uniform vec3 pal[40]; uniform float alpha; out vec4 o;
void main(){
 if(period>0.&&fract(along/period)>.45) discard;
 float a=alpha*cover; o=vec4(pal[col]*a,a);
}`;
const QUAD_VS=`#version 300 es
out vec2 uv; void main(){vec2 q=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=q;gl_Position=vec4(q*2.-1.,0,1);}`;
const QUAD_FS=`#version 300 es
precision highp float; in vec2 uv; uniform sampler2D tex; uniform vec3 color; uniform float alpha; out vec4 o;
void main(){float a=texture(tex,uv).a*alpha;o=vec4(color*a,a);}`;
const CAR_VS=`#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec2 dir; layout(location=2) in vec3 k; // kind,color,length
uniform vec2 cam,view; uniform float z,shape,dotR; 
out vec2 q; flat out int kind; flat out int ci; flat out vec2 half_; flat out float pxm; flat out float rad;
void main(){
 vec2 c=vec2((gl_VertexID&1)*2-1,(gl_VertexID>>1)*2-1);
 kind=int(k.x+.5); ci=int(k.y+.5);
 float L=k.z>0.?k.z:(kind==4?2.:4.2); float W=kind==1?1.45:kind==2?2.6:kind==3?2.55:kind==4?.75:1.85;
 half_=vec2(L,W)*.5; pxm=z;
 rad=dotR*(kind==4?.72:kind>=2?1.3:1.);
 vec2 s=(p.xy-cam+p.z*vec2(${LX.toFixed(2)},${LY.toFixed(2)}))*z+view*.5;
 vec2 ext=max((half_+.9)*z,vec2(rad+1.5));
 q=c*ext;
 vec2 d=normalize(dir+vec2(1e-6,0)); s+=d*q.x+vec2(-d.y,d.x)*q.y;
 gl_Position=vec4(s.x/view.x*2.-1.,1.-s.y/view.y*2.,0,1);
}`;
const CAR_FS=`#version 300 es
precision highp float; precision highp int;
in vec2 q; flat in int kind; flat in int ci; flat in vec2 half_; flat in float pxm; flat in float rad;
uniform float shape,alpha,dark; out vec4 o;
const vec3 CARS[8]=vec3[8](vec3(.93,.94,.95),vec3(.18,.45,.82),vec3(.80,.22,.20),vec3(.23,.26,.30),vec3(.64,.68,.72),vec3(.13,.55,.47),vec3(.90,.55,.13),vec3(.50,.32,.68));
float box(vec2 p,vec2 h,float r){vec2 d=abs(p)-h+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
float aa;
float cov(float d){return clamp(.5-d/aa,0.,1.);}
vec4 acc;
void paint(vec3 c,float a){acc=vec4(c*a,a)+acc*(1.-a);}
void main(){
 acc=vec4(0);
 vec3 base=CARS[ci&7];
 if(kind==1) base=(ci&1)==0?vec3(.97,.76,.10):vec3(.12,.56,.32);
 if(kind==2) base=(ci&1)==0?vec3(.82,.24,.20):vec3(.16,.42,.72);
 if(shape<1.){
  aa=1.; float d=length(q)-rad;
  float a=1.-shape;
  vec3 dc=(kind==0&&(ci&7)==0)?vec3(.55,.60,.68):base;
  paint(dark>.5?vec3(.02):vec3(1),cov(d-.7)*a); paint(dc,cov(d)*a);
 }
 if(shape>0.){
  aa=1./pxm*1.2; vec2 p=q/pxm; float hl=half_.x,hw=half_.y; float a=shape;
  vec3 glass=vec3(.13,.18,.25), line=base*.55;
  // shadow
  { float d=kind==4?box(p-vec2(.15,.22),vec2(hl*.9,hw*.45),.2):box(p-vec2(.25,.35),half_,.6); paint(vec3(0),(1.-smoothstep(-.3,.6,d))*.28*a); }
  if(kind==4){
   // seen from above: two tyres, tank and tail, handlebar, then the rider's arms, shoulders and helmet
   vec3 tyre=vec3(.07,.07,.08), rim=dark>.5?vec3(.80,.84,.86):vec3(.10,.11,.13);
   vec3 shirt=CARS[(ci+3)&7]*.82, helmet=(ci&1)==0?vec3(.96,.96,.93):vec3(.98,.78,.12);
   float wheels=min(box(p-vec2(hl-.30,0),vec2(.30,.09),.08),box(p-vec2(-hl+.30,0),vec2(.30,.11),.09));
   float body=min(box(p-vec2(.20,0),vec2(.38,hw*.50),.17),box(p-vec2(-.38,0),vec2(.40,hw*.34),.12));
   float bar=box(p-vec2(hl*.46,0),vec2(.055,hw),.04);
   float arms=box(vec2(p.x-.21,abs(p.y)-hw*.66),vec2(.27,.065),.05);
   float torso=box(p-vec2(-.14,0),vec2(.20,hw*.82),.17);
   float head=length(p-vec2(.11,0))-.19;
   float all_=min(min(min(wheels,body),min(bar,arms)),min(torso,head));
   paint(rim,cov(all_-max(.07,.8/pxm))*a*.85);   // outline: keeps a thin shape visible on the road
   paint(tyre,cov(wheels)*a); paint(base,cov(body)*a); paint(tyre,cov(bar)*a);
   paint(shirt,cov(arms)*a); paint(shirt,cov(torso)*a);
   paint(tyre,cov(head-.045)*a); paint(helmet,cov(head)*a);
   paint(vec3(1,.95,.65),cov(length(p-vec2(hl-.06,0))-.07)*a);
   paint(vec3(.95,.12,.10),cov(length(p-vec2(-hl+.05,0))-.08)*a);
  } else if(kind==0){
   float d=box(p,half_,.62);
   paint(line,cov(d)*a); paint(base,cov(d+.14)*a);
   float fx=p.x/hl, ay=abs(p.y)/hw;
   paint(glass,cov(box(p-vec2(hl*.22,0),vec2(hl*.15,hw*.80-max(0.,p.x-hl*.22)*.25),.18))*a);   // windscreen
   paint(glass,cov(box(p-vec2(-hl*.52,0),vec2(hl*.09,hw*.70),.14))*a);                          // rear window
   paint(min(base*1.14+.03,1.),cov(box(p-vec2(-hl*.18,0),vec2(hl*.27,hw*.68),.25))*a);          // roof
   paint(glass,cov(box(vec2(p.x+hl*.16,abs(p.y)-hw*.80),vec2(hl*.27,.07),.05))*a);              // side glass
   paint(vec3(1,.94,.62),cov(box(vec2(p.x-hl+.22,abs(p.y)-hw*.58),vec2(.12,.22),.08))*a);
   paint(vec3(.95,.12,.10),cov(box(vec2(p.x+hl-.18,abs(p.y)-hw*.60),vec2(.09,.22),.05))*a);
  } else if(kind==1){
   float t=smoothstep(-hl*.1,hl,p.x);                 // narrow nose, one front wheel
   float d=box(p,vec2(hl,hw*(1.-.55*t)),.4);
   paint(vec3(.12,.12,.11),cov(d)*a); paint(base,cov(d+.13)*a);
   paint(glass,cov(box(p-vec2(hl*.36,0),vec2(hl*.12,hw*.52),.1))*a);
   paint((ci&1)==0?vec3(.16,.17,.16):vec3(.97,.76,.10),cov(box(p-vec2(-hl*.30,0),vec2(hl*.52,hw*.78),.3))*a);
   paint(vec3(1,.95,.65),cov(length(p-vec2(hl-.2,0))-.17)*a);
   paint(vec3(.95,.12,.10),cov(box(vec2(p.x+hl-.14,abs(p.y)-hw*.6),vec2(.07,.14),.03))*a);
  } else if(kind==2){
   float d=box(p,half_,.5);
   paint(line,cov(d)*a); paint(base,cov(d+.16)*a);
   paint(glass,cov(box(p-vec2(hl-.62,0),vec2(.42,hw*.84),.2))*a);
   paint(glass,cov(box(vec2(p.x+.4,abs(p.y)-hw*.82),vec2(hl-1.3,.11),.05))*a);
   paint(vec3(.93,.94,.95),cov(box(p-vec2(-.45,0),vec2(hl-1.25,hw*.62),.3))*a);
   paint(vec3(.72,.75,.78),cov(box(vec2(abs(p.x+.45)-hl*.38,p.y),vec2(.75,hw*.34),.2))*a);
   paint(vec3(1,.94,.62),cov(box(vec2(p.x-hl+.16,abs(p.y)-hw*.66),vec2(.1,.25),.05))*a);
   paint(vec3(.95,.12,.10),cov(box(vec2(p.x+hl-.14,abs(p.y)-hw*.70),vec2(.08,.25),.03))*a);
  } else {
   float cab=2.1;
   float d=box(p-vec2(hl-cab*.5,0),vec2(cab*.5,hw*.94),.45);
   paint(line,cov(d)*a); paint(base,cov(d+.15)*a);
   paint(glass,cov(box(p-vec2(hl-.55,0),vec2(.32,hw*.76),.15))*a);
   paint(vec3(.1),cov(box(p-vec2(hl-cab-.15,0),vec2(.3,hw*.3),.05))*a);
   float bl=(2.*hl-cab-.35)*.5; vec2 b=p-vec2(-hl+bl,0);
   float d2=box(b,vec2(bl,hw),.2);
   paint(vec3(.36,.40,.45),cov(d2)*a); paint((ci&1)==0?vec3(.86,.86,.83):vec3(.72,.60,.42),cov(d2+.16)*a);
   paint(vec3(0),cov(box(vec2(mod(b.x+bl,1.5)-.75,b.y),vec2(.05,hw-.25),.0))*cov(d2+.3)*.16*a);
   paint(vec3(1,.94,.62),cov(box(vec2(p.x-hl+.14,abs(p.y)-hw*.66),vec2(.1,.22),.05))*a);
   paint(vec3(.95,.12,.10),cov(box(vec2(p.x+hl-.12,abs(p.y)-hw*.72),vec2(.08,.24),.03))*a);
  }
 }
 o=acc*alpha;
}`;

// growable vertex array
class Buf{
 constructor(n){this.a=new Float32Array(Math.max(16,n||256)*STR);this.n=0}
 v(x,y,h,ox,oy,hw,col,a,b){
  let i=this.n*STR;
  if(i+STR>this.a.length){const t=new Float32Array(this.a.length*2);t.set(this.a);this.a=t}
  const d=this.a;d[i]=x;d[i+1]=y;d[i+2]=h;d[i+3]=ox;d[i+4]=oy;d[i+5]=hw;d[i+6]=col;d[i+7]=a;d[i+8]=b;this.n++;
 }
 // flat (metre) polygon fan, no extrusion
 poly(pts,h,col){for(let i=2;i<pts.length;i+=1){const A=pts[0],B=pts[i-1],C=pts[i];this.v(A[0],A[1],h,0,0,0,col,0,0);this.v(B[0],B[1],h,0,0,0,col,0,0);this.v(C[0],C[1],h,0,0,0,col,0,0)}}
 rect(cx,cy,ux,uy,hl,hw,col,h){const vx=-uy,vy=ux;this.poly([[cx-ux*hl-vx*hw,cy-uy*hl-vy*hw],[cx+ux*hl-vx*hw,cy+uy*hl-vy*hw],[cx+ux*hl+vx*hw,cy+uy*hl+vy*hw],[cx-ux*hl+vx*hw,cy-uy*hl+vy*hw]],h||0,col)}
 // line strip segment with half width in metres (never thinner than minPx)
 line(x0,y0,h0,m0x,m0y,x1,y1,h1,m1x,m1y,off,hw,col,s0,s1,dash){
  const ax=x0+m0x*off,ay=y0+m0y*off,bx=x1+m1x*off,by=y1+m1y*off;
  this.v(ax,ay,h0,m0x,m0y,hw,col,s0,dash);this.v(ax,ay,h0,-m0x,-m0y,hw,col,s0,dash);this.v(bx,by,h1,m1x,m1y,hw,col,s1,dash);
  this.v(bx,by,h1,m1x,m1y,hw,col,s1,dash);this.v(ax,ay,h0,-m0x,-m0y,hw,col,s0,dash);this.v(bx,by,h1,-m1x,-m1y,hw,col,s1,dash);
 }
}

function hull(pts){ // monotone chain on [x,y,...]
 pts.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 const cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]),lo=[],up=[];
 for(const p of pts){while(lo.length>1&&cr(lo[lo.length-2],lo[lo.length-1],p)<=1e-9)lo.pop();lo.push(p)}
 for(let i=pts.length-1;i>=0;i--){const p=pts[i];while(up.length>1&&cr(up[up.length-2],up[up.length-1],p)<=1e-9)up.pop();up.push(p)}
 lo.pop();up.pop();return lo.concat(up);
}

class Render2{
 static themes=THEMES;
 static LIFT={x:LX,y:LY};
 static lod(z){return{clusters:1-smooth(.28,.42,z),dots:smooth(.26,.4,z)*(1-smooth(1.5,2.2,z)),cars:smooth(1.5,2.2,z)}}
 // signed offset in metres of a lane's centre from the edge line, positive = left of travel. lane 0 is the outer left lane.
 static laneOffset(edge,lane){
  let lanes,one;
  if(typeof edge==='number'){const W=Render2._W;lanes=W.elanes[edge];one=W.erev[edge]<0}
  else{lanes=edge.lanes??edge.elanes;one=edge.oneway??((edge.rev??edge.erev)<0)}
  return one?(lanes/2-lane-.5)*LW:(lanes-1-lane+.5)*LW;
 }

 constructor(container,W,opts={}){
  Render2._W=W;this.W=W;this.el=container;this.cam={x:0,y:0,z:1};
  const cv=document.createElement('canvas'),ov=document.createElement('canvas');
  const gl=cv.getContext('webgl2',{antialias:true,alpha:false,stencil:true,depth:false,powerPreference:'high-performance',preserveDrawingBuffer:!!opts.preserveDrawingBuffer});
  if(!gl)throw new Error('This map needs WebGL2, which this browser or graphics card does not provide. Turn on hardware acceleration or try a current Chrome, Edge or Firefox.');
  if(getComputedStyle(container).position==='static')container.style.position='relative';
  for(const c of[cv,ov]){c.style.cssText='position:absolute;left:0;top:0;width:100%;height:100%;display:block';container.appendChild(c)}
  ov.style.pointerEvents='none';
  this.canvas=cv;this.overlay=ov;this.gl=gl;this.g=ov.getContext('2d');
  this.stats={drawCalls:0,triangles:0,cpuMs:0,buildMs:0,chunkMs:0,chunksBuilt:0};
  this.buildBudget=opts.buildBudget??8;
  this.colCache=new Map();
  const t0=performance.now();
  this._initGL();this.setColors(opts.colors||THEMES.light);this._build();this._streetInit();
  this.stats.buildMs=performance.now()-t0;
  this.resize();
 }

 _prog(vs,fs){
  const gl=this.gl,p=gl.createProgram();
  for(const[t,src]of[[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){const s=gl.createShader(t);gl.shaderSource(s,src);gl.compileShader(s);
   if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error('Shader: '+gl.getShaderInfoLog(s));gl.attachShader(p,s)}
  gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error('Link: '+gl.getProgramInfoLog(p));
  const u={},n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);
  for(let i=0;i<n;i++){const name=gl.getActiveUniform(p,i).name.replace('[0]','');u[name]=gl.getUniformLocation(p,name)}
  return{p,u};
 }
 _initGL(){
  const gl=this.gl;
  this.road=this._prog(ROAD_VS,ROAD_FS);this.flat=this._prog(FLAT_VS,FLAT_FS);this.car=this._prog(CAR_VS,CAR_FS);this.quad=this._prog(QUAD_VS,QUAD_FS);
  this.tintTex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.tintTex);
  this.tintH=Math.max(1,Math.ceil(this.W.E/512));
  gl.texStorage2D(gl.TEXTURE_2D,1,gl.R8,512,this.tintH);
  for(const k of[gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.NEAREST);
  this.tintData=new Uint8Array(512*this.tintH);
  // shadow mask
  this.shTex=gl.createTexture();this.shFbo=gl.createFramebuffer();this.shW=this.shH=0;
  // cars
  this.carVao=gl.createVertexArray();gl.bindVertexArray(this.carVao);this.carBuf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.carBuf);this.carCap=0;
  for(const[loc,size,off]of[[0,3,0],[1,2,12],[2,3,20]]){gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,32,off);gl.vertexAttribDivisor(loc,1)}
  gl.bindVertexArray(null);this.emptyVao=gl.createVertexArray();
 }
 _mesh(buf,usage){
  const gl=this.gl,vao=gl.createVertexArray(),vbo=gl.createBuffer();
  gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,vbo);
  if(buf)gl.bufferData(gl.ARRAY_BUFFER,buf.a.subarray(0,buf.n*STR),usage||gl.STATIC_DRAW);
  const S=STR*4;
  for(const[loc,size,off]of[[0,3,0],[1,2,12],[2,3,20],[3,1,32]]){gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,S,off)}
  gl.bindVertexArray(null);
  return{vao,vbo,n:buf?buf.n:0};
 }
 _free(m){if(m){this.gl.deleteBuffer(m.vbo);this.gl.deleteVertexArray(m.vao)}}

 setColors(c){
  const dark=this._lum(c.land||THEMES.light.land)<.45,base=THEMES[dark?'dark':'light'];
  this.colors=Object.assign({},base,c);this.dark=dark;
  this.pal=new Float32Array(40*3);
  COL.forEach((k,i)=>this.pal.set(this._rgb(this.colors[k]),i*3));
  this.landRgb=this._rgb(this.colors.land);
 }
 _rgb(s){
  let v=this.colCache.get(s);if(v)return v;
  const c=this._cc||(this._cc=Object.assign(document.createElement('canvas'),{width:1,height:1}).getContext('2d',{willReadFrequently:true}));
  c.clearRect(0,0,1,1);c.fillStyle=s;c.fillRect(0,0,1,1);const d=c.getImageData(0,0,1,1).data;v=[d[0]/255,d[1]/255,d[2]/255];this.colCache.set(s,v);return v;
 }
 _lum(s){const[r,g,b]=this._rgb(s);return .21*r+.72*g+.07*b}

 resize(){
  const r=this.el.getBoundingClientRect(),dpr=Math.min(2,window.devicePixelRatio||1);
  this.vw=Math.max(1,r.width);this.vh=Math.max(1,r.height);this.dpr=dpr;
  for(const c of[this.canvas,this.overlay]){c.width=Math.round(this.vw*dpr);c.height=Math.round(this.vh*dpr)}
 }
 toScreen(x,y,h=0){const c=this.cam;return{x:(x+LX*h-c.x)*c.z+this.vw/2,y:(y+LY*h-c.y)*c.z+this.vh/2}}
 toWorld(sx,sy,h=0){const c=this.cam;return{x:(sx-this.vw/2)/c.z+c.x-LX*h,y:(sy-this.vh/2)/c.z+c.y-LY*h}}

 /* ---------- static geometry ---------- */
 // the ends of edge e as drawn: a one-way road may be shifted sideways (W.eoff0, W.eoff1: metres left of travel)
 _ends(e,o){
  const W=this.W,a=W.ea[e],b=W.eb[e];o[0]=W.nx[a];o[1]=W.ny[a];o[2]=W.nx[b];o[3]=W.ny[b];o[4]=o[5]=0;
  if(W.eoff0&&W.erev[e]<0){const dx=o[2]-o[0],dy=o[3]-o[1],l=Math.hypot(dx,dy)||1,p=W.eoff0[e],q=W.eoff1[e];o[0]+=dy/l*p;o[1]-=dx/l*p;o[2]+=dy/l*q;o[3]-=dx/l*q;o[4]=p;o[5]=q}
  return o;
 }
 _build(){
  const W=this.W,N=W.N,E=W.E;
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
  for(let i=0;i<N;i++){const x=W.nx[i],y=W.ny[i];if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}
  this.ox=x0-CH;this.oy=y0-CH;this.cols=Math.ceil((x1-x0)/CH)+3;this.rows=Math.ceil((y1-y0)/CH)+3;
  // roads = undirected: one record per edge pair
  const R=[];for(let e=0;e<E;e++){const r=W.erev[e];if(r<0||e<r)R.push(e)}
  const nr=R.length,road=this.road_=Int32Array.from(R);
  const hwR=new Float32Array(nr);
  const deg=new Int32Array(N+1);
  for(let i=0;i<nr;i++){const e=road[i],r=W.erev[e];hwR[i]=r<0?W.elanes[e]*LW/2:Math.max(W.elanes[e],W.elanes[r])*LW;deg[W.ea[e]+1]++;deg[W.eb[e]+1]++}
  for(let i=0;i<N;i++)deg[i+1]+=deg[i];
  const arms=new Int32Array(deg[N]),fill=deg.slice(0,N);
  for(let i=0;i<nr;i++){const e=road[i];arms[fill[W.ea[e]]++]=i*2;arms[fill[W.eb[e]]++]=i*2+1}
  this.hwR=hwR;this.armStart=deg;this.arms=arms;
  // per road end: mitre normal (left of a->b) and marking trim
  const mit=new Float32Array(nr*4),trim=this.trim=new Float32Array(nr*2),stop=this.stopL=new Uint8Array(nr*2);
  const ux=new Float32Array(nr),uy=new Float32Array(nr),len=new Float32Array(nr);
  const end=this.ends=new Float64Array(nr*4),shift=this.shift=new Float32Array(nr*2),tmp=[];
  for(let i=0;i<nr;i++){this._ends(road[i],tmp);for(let k=0;k<4;k++)end[i*4+k]=tmp[k];shift[i*2]=tmp[4];shift[i*2+1]=tmp[5];
   const dx=tmp[2]-tmp[0],dy=tmp[3]-tmp[1],L=Math.hypot(dx,dy)||1;ux[i]=dx/L;uy[i]=dy/L;len[i]=L;
   for(const k of[0,1]){mit[i*4+k*2]=dy/L;mit[i*4+k*2+1]=-dx/L}}
  this.ux=ux;this.uy=uy;this.len=len;
  const junctions=[],discs=[],bends=[],cut=this.cut=new Float32Array(nr*2); // cut: length of a road end replaced by a rounded bend
  const out=arm=>{const i=arm>>1,s=arm&1?-1:1;return[ux[i]*s,uy[i]*s]};
  const endH=arm=>{const e=road[arm>>1];return arm&1?W.ez1[e]:W.ez0[e]};
  // a road passing a node from arm p to arm q: rounded off where it turns, narrows or shifts
  const pass=(v,p,q)=>{
   const [ax,ay]=out(p),[bx,by]=out(q),turn=Math.acos(clamp(-(ax*bx+ay*by),-1,1)),wp=hwR[p>>1],wq=hwR[q>>1],off=Math.max(Math.abs(shift[p]),Math.abs(shift[q]));
   if(!((turn>(off?.005:.03)||Math.abs(wp-wq)>.1)&&turn<2.9))return false;
   const wm=Math.max(wp,wq),tan=Math.tan(turn/2);let T=Math.min((wm+14)*tan,Math.max(wm+4,8))+off*tan; // never wider than the curve vehicles drive
   if(off)T=Math.max(T,Math.min(2,off*turn+.3));
   if(Math.abs(wp-wq)>.1)T=Math.max(T,8);
   T=Math.min(T,len[p>>1]*.48,len[q>>1]*.48);cut[p]=cut[q]=T;bends.push(v,p,q);return true};
  // the two sides of a divided road share their middle line, so its shape points look like crossroads: pair the arms up instead
  const other=arm=>arm&1?W.ea[road[arm>>1]]:W.eb[road[arm>>1]];
  const divided=(v,s,n)=>{
   if(n&1)return false;const near=new Set(),ins=[],outs=[],pairs=[];
   for(let i=s;i<s+n;i++){const p=arms[i];if(!shift[p])return false;near.add(other(p));(p&1?ins:outs).push(p)}
   if(near.size!==2||ins.length!==outs.length)return false;
   for(const p of ins){const a=out(p);let best=-1,bd=.3;for(let k=0;k<outs.length;k++){const q=outs[k];if(q<0||other(q)===other(p))continue;const b=out(q),d=-(a[0]*b[0]+a[1]*b[1]);if(d>bd)bd=d,best=k}
    if(best<0)return false;pairs.push(p,outs[best]);outs[best]=-1}
   for(let k=0;k<pairs.length;k+=2)pass(v,pairs[k],pairs[k+1]);
   return true};
  for(let v=0;v<N;v++){
   const s=deg[v],n=deg[v+1]-s;
   if(n===1){discs.push(arms[s],v);continue}
   if(n>2&&divided(v,s,n))continue;
   if(n===2){
    const p=arms[s],q=arms[s+1],[ax,ay]=out(p),[bx,by]=out(q);
    // direction of travel through the node: in along p (-a), out along q (b)
    const tx=bx-ax,ty=by-ay,tl=Math.hypot(tx,ty),cosHalf=tl/2,bent=pass(v,p,q);
    if(cosHalf>.82){
     const mx=ty/tl/cosHalf,my=-tx/tl/cosHalf;
     // left normal of the travel direction; flip per road orientation
     const sp=(p&1)?1:-1,sq=(q&1)?-1:1;
     mit[(p>>1)*4+(p&1)*2]=mx*sp;mit[(p>>1)*4+(p&1)*2+1]=my*sp;
     mit[(q>>1)*4+(q&1)*2]=mx*sq;mit[(q>>1)*4+(q&1)*2+1]=my*sq;
    }else if(!bent){discs.push(p,v);if(shift[q])discs.push(q,v)} // the two halves of a divided road end apart
    continue;
   }
   if(n>=3){
    junctions.push(v);
    // a straight major road passed by ramps keeps its markings
    let through=null;
    for(let i=0;i<n&&!through;i++)for(let j=i+1;j<n;j++){const p=arms[s+i],q=arms[s+j],a=out(p),b=out(q);
     if(a[0]*b[0]+a[1]*b[1]<-.96){const tp=W.etier[road[p>>1]],tq=W.etier[road[q>>1]];let ok=tp!==6&&tq!==6;
      for(let k=0;k<n&&ok;k++)if(k!==i&&k!==j&&W.etier[road[arms[s+k]>>1]]!==6)ok=false;
      if(ok)through=[p,q]}}
    for(let i=0;i<n;i++){
     const p=arms[s+i],a=out(p),hw=hwR[p>>1];let t=0;
     for(let j=0;j<n;j++){if(i===j)continue;const q=arms[s+j],b=out(q),c=a[0]*b[0]+a[1]*b[1],sn=Math.abs(a[0]*b[1]-a[1]*b[0]);
      if(sn<.2&&c>0){ // side by side and clear of each other, as the two halves of a divided road are
       const ep=(p&1)*2,eq=(q&1)*2,ox=end[(q>>1)*4+eq]-end[(p>>1)*4+ep],oy=end[(q>>1)*4+eq+1]-end[(p>>1)*4+ep+1];if(Math.abs(ox*a[1]-oy*a[0])>hw+hwR[q>>1]-.5)continue}
      const hq=hwR[q>>1]+Math.abs(shift[q]); // a shifted road reaches further from the node
      if(sn<.2){if(c>0)t=Math.max(t,hq*2);continue}
      t=Math.max(t,clamp((hq+hw*Math.abs(c))/sn,hq,hq*2.5+hw))}
     t=Math.min(t+1,len[p>>1]*.48);
     const thr=through&&(p===through[0]||p===through[1]);
     trim[p]=thr?0:t;stop[p]=!through&&len[p>>1]>8?1:0;
    }
   }
  }
  this.mit=mit;this.junctionSet=new Set(junctions);

  /* split every road into pieces: at height layer boundaries and so that none is longer than half a chunk */
  let np=0,cap=nr*2+64;
  let pr=new Int32Array(cap),pt0=new Float32Array(cap),pt1=new Float32Array(cap);
  const grow=()=>{cap*=2;const a=new Int32Array(cap),b=new Float32Array(cap),c=new Float32Array(cap);a.set(pr);b.set(pt0);c.set(pt1);pr=a;pt0=b;pt1=c};
  const ts=[];
  for(let i=0;i<nr;i++){
   const e=road[i],h0=W.ez0[e],h1=W.ez1[e];ts.length=0;ts.push(0,1);
   if(h0!==h1)for(const c of CUTS){const t=(c-h0)/(h1-h0);if(t>.001&&t<.999)ts.push(t)}
   if(ts.length>2)ts.sort((a,b)=>a-b);
   for(let k=1;k<ts.length;k++){const a=ts[k-1],b=ts[k],m=Math.max(1,Math.ceil((b-a)*len[i]/(CH/2)));
    for(let j=0;j<m;j++){if(np>=cap)grow();pr[np]=i;pt0[np]=a+(b-a)*j/m;pt1[np]=a+(b-a)*(j+1)/m;np++}}
  }
  this.np=np;this.pr=pr;this.pt0=pt0;this.pt1=pt1;
  const P=this._tmp={};
  /* bins: piece -> chunk of its midpoint */
  const plyr=new Uint8Array(np),pch=new Int32Array(np),cnt=new Int32Array(this.cols*this.rows+1);
  for(let k=0;k<np;k++){this._piece(k,P);pch[k]=this._chunk((P.x0+P.x1)/2,(P.y0+P.y1)/2);plyr[k]=layerOf((P.h0+P.h1)/2);cnt[pch[k]+1]++}
  for(let i=0;i<cnt.length-1;i++)cnt[i+1]+=cnt[i];
  const order=new Int32Array(np),f2=cnt.slice(0,-1);for(let k=0;k<np;k++)order[f2[pch[k]]++]=k;
  this.binStart=cnt;this.bin=order;this.plyr=plyr;

  /* main road buffer, ordered by (layer, group, chunk) so visible chunk rows are contiguous ranges */
  const nc=this.cols*this.rows,NK=16;
  const jch=Array.from({length:NK},()=>[]);           // junction/cap records per (layer,group)
  const jitem=(v,h,group,kind,arm)=>jch[layerOf(h)*4+group].push({c:this._chunk(W.nx[v],W.ny[v]),v,h,kind,arm});
  for(const v of junctions){
   let g=0,h=endH(arms[deg[v]]);
   for(let k=deg[v];k<deg[v+1];k++){const t=GROUP[W.etier[road[arms[k]>>1]]];if(t>g)g=t}
   jitem(v,h,g,0);
  }
  for(let k=0;k<discs.length;k+=2){const arm=discs[k],v=discs[k+1];jitem(v,endH(arm),GROUP[W.etier[road[arm>>1]]],1,arm)}
  this.bendBin=new Map();
  for(let k=0;k<bends.length;k+=3){const v=bends[k],p=bends[k+1],q=bends[k+2],h=endH(p),c=this._chunk(W.nx[v],W.ny[v]);
   jch[layerOf(h)*4+Math.max(GROUP[W.etier[road[p>>1]]],GROUP[W.etier[road[q>>1]]])].push({c,v,h,kind:2,p,q});
   let a=this.bendBin.get(c);if(!a)this.bendBin.set(c,a=[]);a.push({v,p,q,h,layer:layerOf(h)})}
  const pk=Array.from({length:NK},()=>[]);
  for(let c=0;c<nc;c++)for(let j=cnt[c];j<cnt[c+1];j++){const k=order[j];pk[plyr[k]*4+GROUP[W.etier[road[pr[k]]]]].push(k)}
  const main=new Buf(np*6+junctions.length*30+discs.length*16);
  this.ranges=[];
  for(let key=0;key<NK;key++){
   const start=new Int32Array(nc+1);
   const js=jch[key].sort((a,b)=>a.c-b.c),ps=pk[key];
   let ip=0,ij=0;
   for(let c=0;c<nc;c++){
    start[c]=main.n;
    while(ip<ps.length&&pch[ps[ip]]===c)this._ribbon(main,ps[ip++]);
    while(ij<js.length&&js[ij].c===c){const it=js[ij++];it.kind===0?this._junction(main,it):it.kind===1?this._disc(main,it):this._bend(main,it)}
   }
   start[nc]=main.n;
   this.ranges.push(start);
  }
  this.main=this._mesh(main);
  this.mainVerts=main.n;
  this._extras();
  this._towns();
  // lots and driveways by chunk
  this.lotBin=new Map();this.driveBin=new Map();
  const put=(m,c,v)=>{let a=m.get(c);if(!a)m.set(c,a=[]);a.push(v)};
  for(const l of W.lots||[])put(this.lotBin,this._chunk(l.x,l.y),l);
  const D=W.drives;
  if(D){const n=D.edge.length;for(let i=0;i<n;i++){const e=D.edge[i],a=W.ea[e],b=W.eb[e],t=clamp(D.s[i]/(W.eL[e]||1),0,1);this._ends(e,tmp);put(this.driveBin,this._chunk(tmp[0]+(tmp[2]-tmp[0])*t,tmp[1]+(tmp[3]-tmp[1])*t),i)}}
  this.chunks=new Map();this.chunkVerts=0;this._tmp={};
  this.routeKey='';this.routeMesh=null;
 }
 _chunk(x,y){return clamp((y-this.oy)/CH|0,0,this.rows-1)*this.cols+clamp((x-this.ox)/CH|0,0,this.cols-1)}
 // fills P with the geometry of piece k
 _piece(k,P){
  const W=this.W,i=this.pr[k],e=this.road_[i],t0=this.pt0[k],t1=this.pt1[k],m=this.mit,E=this.ends;
  const ax=E[i*4],ay=E[i*4+1],dx=E[i*4+2]-ax,dy=E[i*4+3]-ay,z0=W.ez0[e],dz=W.ez1[e]-z0,lx=this.uy[i],ly=-this.ux[i];
  P.i=i;P.e=e;P.x0=ax+dx*t0;P.y0=ay+dy*t0;P.x1=ax+dx*t1;P.y1=ay+dy*t1;P.h0=z0+dz*t0;P.h1=z0+dz*t1;
  if(t0===0){P.m0x=m[i*4];P.m0y=m[i*4+1]}else{P.m0x=lx;P.m0y=ly}
  if(t1===1){P.m1x=m[i*4+2];P.m1y=m[i*4+3]}else{P.m1x=lx;P.m1y=ly}
  P.hw=this.hwR[i];P.t0=t0;P.t1=t1;P.ux=this.ux[i];P.uy=this.uy[i];P.len=this.len[i];
  return P;
 }
 _ribbon(B,k,col,hwExtra){
  const W=this.W,P=this._piece(k,this._tmp),e=P.e,r=W.erev[e],tier=col===undefined?W.etier[e]:col,hw=P.hw+(hwExtra||0);
  const L=tier*4+2,R=tier*4,r2=r<0?e:r;
  let{x0,y0,x1,y1,h0,h1,m0x,m0y,m1x,m1y}=P;
  // leave out the ends that a rounded bend draws
  const i=P.i,lo=this.cut[i*2]/P.len,hi=1-this.cut[i*2+1]/P.len,a=Math.max(P.t0,lo),b=Math.min(P.t1,hi);
  if(b<=a)return;
  if(a>P.t0||b<P.t1){const f=(a-P.t0)/(P.t1-P.t0),g=(b-P.t0)/(P.t1-P.t0),X=x1-x0,Y=y1-y0,Z=h1-h0;
   x1=x0+X*g;y1=y0+Y*g;h1=h0+Z*g;x0+=X*f;y0+=Y*f;h0+=Z*f;
   if(lo>0&&a===lo){m0x=P.uy;m0y=-P.ux}if(hi<1&&b===hi){m1x=P.uy;m1y=-P.ux}}
  B.v(x0,y0,h0,m0x,m0y,hw,L,e,r2);B.v(x0,y0,h0,-m0x,-m0y,hw,R,e,r2);B.v(x1,y1,h1,m1x,m1y,hw,L,e,r2);
  B.v(x1,y1,h1,m1x,m1y,hw,L,e,r2);B.v(x0,y0,h0,-m0x,-m0y,hw,R,e,r2);B.v(x1,y1,h1,-m1x,-m1y,hw,R,e,r2);
 }
 // asphalt of a junction: the arm ends, joined by rounded kerb corners
 _junction(B,it){
  const W=this.W,v=it.v,x=W.nx[v],y=W.ny[v],h=it.h,A=[];let tier=0,best=-1,wide=0;
  for(let k=this.armStart[v];k<this.armStart[v+1];k++)wide=Math.max(wide,this.hwR[this.arms[k]>>1]+Math.abs(this.shift[this.arms[k]]));
  for(let k=this.armStart[v];k<this.armStart[v+1];k++){
   const arm=this.arms[k],i=arm>>1,s=arm&1?-1:1,e=this.road_[i],ux=this.ux[i]*s,uy=this.uy[i]*s;
   const t=Math.min(this.len[i]*.5,Math.max(2,Math.min(this.trim[arm],wide*1.15+1)));
   const rank=W.etier[e]===6?1.5:W.etier[e];if(rank>best){best=rank;tier=W.etier[e]}
   const q=i*4+(arm&1)*2,ox=this.ends[q]-x,oy=this.ends[q+1]-y; // where the (perhaps shifted) arm ends
   A.push({ux,uy,ox,oy,t,max:this.len[i]*.49,hw:this.hwR[i],e,ang:Math.atan2(uy,ux),at:Math.atan2(oy+uy*30,ox+ux*30),c:null});
  }
  A.sort((a,b)=>a.at-b.at);
  const n=A.length;
  for(let q=0;q<n;q++){ // the corner between arm a's left kerb and the next arm's right kerb
   const a=A[q],b=A[(q+1)%n],gap=(b.ang-a.ang+6.28319)%6.28319;if(gap<.3||gap>5.2)continue;
   const Dx=b.uy*b.hw+a.uy*a.hw+b.ox-a.ox,Dy=-b.ux*b.hw-a.ux*a.hw+b.oy-a.oy,cr=a.ux*b.uy-a.uy*b.ux; // where the two kerb lines meet
   if(Math.abs(cr)<.02)continue; // the two kerbs run straight on
   const s=(Dx*b.uy-Dy*b.ux)/cr,r=(Dx*a.uy-Dy*a.ux)/cr;
   // on the outside of a bent through road the kerbs meet behind the node; otherwise a kerb radius of 6 or 8 m
   const R=Math.min(a.hw,b.hw)>5?8:6,want=gap>2.85?Math.max(-s,-r,0)+5:Math.min(R/Math.tan(gap/2),14),k=Math.min(want,a.max-s,b.max-r);if(!(k>.5))continue;
   a.t=Math.max(a.t,s+k);b.t=Math.max(b.t,r+k);
   a.c={s,r,k,X:x+a.ox-a.uy*a.hw+a.ux*s,Y:y+a.oy+a.ux*a.hw+a.uy*s};
  }
  const pts=[],m=tier*4+1;
  const add=(px,py,nx,ny,hw,e)=>pts.push(px,py,nx,ny,hw,e);
  for(let q=0;q<n;q++){
   const a=A[q],b=A[(q+1)%n],lx=-a.uy,ly=a.ux;
   const px=x+a.ox+a.ux*a.t,py=y+a.oy+a.uy*a.t;
   add(px-lx*a.hw,py-ly*a.hw,-lx,-ly,a.hw,a.e);
   add(px+lx*a.hw,py+ly*a.hw,lx,ly,a.hw,a.e);
   const c=a.c;if(!c)continue;
   const x0=c.X+a.ux*c.k,y0=c.Y+a.uy*c.k,x2=c.X+b.ux*c.k,y2=c.Y+b.uy*c.k;
   for(let j=0;j<=8;j++){const u=j/8,w=1-u,hw=u<.5?a.hw:b.hw;
    let tx=w*(c.X-x0)+u*(x2-c.X),ty=w*(c.Y-y0)+u*(y2-c.Y);const l=Math.hypot(tx,ty)||1;
    add(w*w*x0+2*w*u*c.X+u*u*x2,w*w*y0+2*w*u*c.Y+u*u*y2,-ty/l,tx/l,hw,u<.5?a.e:b.e)}
  }
  // the outward normal of the corner curve is on the side of the kerb it starts from
  for(let i=0,N=pts.length;i<N;i+=6){const j=(i+6)%N;
   const P=o=>[pts[o]-pts[o+2]*pts[o+4],pts[o+1]-pts[o+3]*pts[o+4]],p=P(i),q=P(j),e=pts[i+5],f=pts[j+5];
   B.v(x,y,h,0,0,0,m,e,e);B.v(p[0],p[1],h,pts[i+2],pts[i+3],pts[i+4],m,e,e);B.v(q[0],q[1],h,pts[j+2],pts[j+3],pts[j+4],m,f,f)}
 }
 // the curve of a bend: calls f(x,y,h,leftx,lefty,halfwidth,radius(+ turning left),distance,u) along it
 _bendWalk(v,p,q,h,f){
  const W=this.W,cut=this.cut[p],x=W.nx[v],y=W.ny[v],i=p>>1,j=q>>1,sp=p&1?-1:1,sq=q&1?-1:1;
  const ax=this.ux[i]*sp,ay=this.uy[i]*sp,bx=this.ux[j]*sq,by=this.uy[j]*sq,wp=this.hwR[i],wq=this.hwR[j];
  const end=(arm,T)=>{const e=this.road_[arm>>1],t=T/this.len[arm>>1];return arm&1?W.ez1[e]+(W.ez0[e]-W.ez1[e])*t:W.ez0[e]+(W.ez1[e]-W.ez0[e])*t};
  // each arm's own end (shifted roads do not meet at the node); the control point is where the two lines cross
  const E=this.ends,a0=i*4+(p&1)*2,b0=j*4+(q&1)*2,px0=E[a0],py0=E[a0+1],qx0=E[b0],qy0=E[b0+1],Dx=qx0-px0,Dy=qy0-py0,c=ax*by-ay*bx,t=Math.abs(c)>.03?(Dx*by-Dy*bx)/c:1e9;
  const vx=Math.abs(t)<cut+10?px0+ax*t:(px0+qx0)/2,vy=Math.abs(t)<cut+10?py0+ay*t:(py0+qy0)/2;
  const x0=px0+ax*cut,y0=py0+ay*cut,x2=qx0+bx*cut,y2=qy0+by*cut,h0=end(p,cut),h2=end(q,cut),n=Math.max(4,Math.min(14,Math.round(Math.acos(clamp(-(ax*bx+ay*by),-1,1))*9)+2));
  let px=x0,py=y0,d=0;
  for(let k=0;k<=n;k++){const u=k/n,w=1-u,X=w*w*x0+2*w*u*vx+u*u*x2,Y=w*w*y0+2*w*u*vy+u*u*y2;
   const tx=2*w*(vx-x0)+2*u*(x2-vx),ty=2*w*(vy-y0)+2*u*(y2-vy),l=Math.hypot(tx,ty)||1,cr=tx*2*(y2-2*vy+y0)-ty*2*(x2-2*vx+x0);
   d+=Math.hypot(X-px,Y-py);px=X;py=Y;
   // left of travel on screen is (ty,-tx); the bend turns that way when cr is negative
   f(X,Y,w*w*h0+2*w*u*h+u*u*h2,ty/l,-tx/l,wp+(wq-wp)*u,Math.abs(cr)>1e-6?-(l*l*l)/cr:1e9,d,u,k)}
 }
 _bend(B,it){
  const W=this.W,p=it.p,q=it.q,ep=this.road_[p>>1],eq=this.road_[q>>1],rp=W.erev[ep]<0?ep:W.erev[ep],rq=W.erev[eq]<0?eq:W.erev[eq];
  // along the curve, road p is travelled towards the node and road q away from it
  const sides=[[p&1?ep:rp,p&1?rp:ep,W.etier[ep]],[q&1?rq:eq,q&1?eq:rq,W.etier[eq]]];
  const prev=[0,0,0,0,0,0,0];
  this._bendWalk(it.v,p,q,it.h,(x,y,h,lx,ly,hw,R,d,u,k)=>{
   const L=R>0?Math.min(hw,Math.max(.2,R-.2)):hw,Rt=R<0?Math.min(hw,Math.max(.2,-R-.2)):hw;
   if(k){const[a,b,t]=sides[u<=.5+1e-9?0:1],cl=t*4+2,cr=t*4,[X,Y,Z,mx,my,l0,r0]=prev;
    B.v(X,Y,Z,mx,my,l0,cl,a,b);B.v(X,Y,Z,-mx,-my,r0,cr,a,b);B.v(x,y,h,lx,ly,L,cl,a,b);
    B.v(x,y,h,lx,ly,L,cl,a,b);B.v(X,Y,Z,-mx,-my,r0,cr,a,b);B.v(x,y,h,-lx,-ly,Rt,cr,a,b)}
   prev[0]=x;prev[1]=y;prev[2]=h;prev[3]=lx;prev[4]=ly;prev[5]=L;prev[6]=Rt});
 }
 _bendMarks(B,b){
  const W=this.W,i=b.p>>1,j=b.q>>1,ep=this.road_[i],eq=this.road_[j],two=W.erev[ep]>=0,tier=Math.min(W.etier[ep],W.etier[eq]);
  const wp=this.hwR[i],same=two===(W.erev[eq]>=0)&&Math.abs(wp-this.hwR[j])<.1,lines=[];
  // [offset as a share of the half width, offset in metres, half width of the line, colour, dash]
  if(same){
   if(two){const n=Math.round(wp/LW);
    if(n>=2)lines.push([0,0,.5,C_.median,0],[0,.62,.09,C_.centre,0],[0,-.62,.09,C_.centre,0]);else if(tier>0)lines.push([0,0,.09,C_.centre,7]);
    for(let k=1;k<n;k++)lines.push([0,k*LW,.09,C_.mark,9],[0,-k*LW,.09,C_.mark,9])}
   else{const n=Math.round(wp*2/LW);for(let k=1;k<n;k++)lines.push([0,-wp+k*LW,.09,C_.mark,9])}
  }
  if(tier>0)lines.push([1,-.35,.09,C_.mark,0],[-1,.35,.09,C_.mark,0]);
  if(!lines.length)return;
  const s0=b.p&1?this.len[i]-this.cut[b.p]:this.cut[b.p],dir=b.p&1?1:-1,pts=[];
  this._bendWalk(b.v,b.p,b.q,b.h,(x,y,h,lx,ly,hw,R,d)=>pts.push([x,y,h,lx,ly,hw,R,s0+dir*d]));
  for(const[share,m,w,col,dash]of lines){
   const at=a=>{let o=share*a[5]+m;const R=a[6];if(R>0)o=Math.min(o,Math.max(0,R-.3));else o=Math.max(o,Math.min(0,R+.3));return[a[0]+a[3]*o,a[1]+a[4]*o]};
   for(let k=1;k<pts.length;k++){const a=pts[k-1],c=pts[k],p=at(a),q=at(c);B.line(p[0],p[1],a[2],a[3],a[4],q[0],q[1],c[2],c[3],c[4],0,w,col,a[7],c[7],dash)}
  }
 }
 _disc(B,it){
  const W=this.W,e=this.road_[it.arm>>1],q=(it.arm>>1)*4+(it.arm&1)*2,x=this.ends[q],y=this.ends[q+1],hw=this.hwR[it.arm>>1],m=W.etier[e]*4+1,S=12;
  for(let i=0;i<S;i++){const a=i/S*6.28318,b=(i+1)/S*6.28318;B.v(x,y,it.h,0,0,0,m,e,e);B.v(x,y,it.h,Math.cos(a),Math.sin(a),hw,m,e,e);B.v(x,y,it.h,Math.cos(b),Math.sin(b),hw,m,e,e)}
 }
 // nearest ground-level road distance test (used for pillars)
 _onGroundRoad(x,y,margin){
  const P={},cx=(x-this.ox)/CH|0,cy=(y-this.oy)/CH|0;
  for(let j=cy-1;j<=cy+1;j++)for(let i=cx-1;i<=cx+1;i++){if(i<0||j<0||i>=this.cols||j>=this.rows)continue;const c=j*this.cols+i;
   for(let q=this.binStart[c];q<this.binStart[c+1];q++){const k=this.bin[q];if(this.plyr[k]>1)continue;this._piece(k,P);
    const dx=P.x1-P.x0,dy=P.y1-P.y0,l2=dx*dx+dy*dy||1,t=clamp(((x-P.x0)*dx+(y-P.y0)*dy)/l2,0,1);
    if(Math.hypot(x-P.x0-dx*t,y-P.y0-dy*t)<P.hw+margin)return true}}
  return false;
 }
 /* flyover sides, pillars, shadows; underpass cuttings and portals */
 _extras(){
  const P={},W=this.W,sh=new Buf(),sides=[new Buf(),new Buf()],pillars=new Buf(),rim=new Buf(),open=new Buf(),portal=new Buf(),lip=new Buf();
  const under=[],over=[];
  for(let k=0;k<this.np;k++){
   const lay=this.plyr[k];if(lay===1){continue}
   this._piece(k,P);
   const{x0,y0,x1,y1,h0,h1,m0x,m0y,m1x,m1y,hw}=P;
   if(lay>=2){
    const d=sides[lay-2],base=C_.side*4;
    for(const q of[1,-1]){
     // vertical face: from deck level down by the deck thickness, or to the ground when low (embankment)
     const lo0=h0<3.2?0:h0-1.9,lo1=h1<3.2?0:h1-1.9,c=base+1+q*0;
     const v=(x,y,h,mx,my)=>d.v(x,y,h,mx*q,my*q,hw+.55,c,-1,-1);
     v(x0,y0,h0,m0x,m0y);v(x0,y0,lo0,m0x,m0y);v(x1,y1,h1,m1x,m1y);
     v(x1,y1,h1,m1x,m1y);v(x0,y0,lo0,m0x,m0y);v(x1,y1,lo1,m1x,m1y);
    }
    // soft shadow on the ground, offset away from the light
    const s=(x,y,h,mx,my,q)=>sh.v(x+h*1.2+1,y+h*.35+1,0,mx*q,my*q,hw+2.2,q>0?2:0,-1,-1);
    s(x0,y0,h0,m0x,m0y,1);s(x0,y0,h0,m0x,m0y,-1);s(x1,y1,h1,m1x,m1y,1);
    s(x1,y1,h1,m1x,m1y,1);s(x0,y0,h0,m0x,m0y,-1);s(x1,y1,h1,m1x,m1y,-1);
    // pillars every 24 m where there is clear ground
    const i=P.i,L=P.len,a=P.t0*L,b=P.t1*L;
    for(let s2=Math.ceil((a-12)/24)*24+12;s2<b;s2+=24){
     const f=(s2-a)/(b-a||1),x=x0+(x1-x0)*f,y=y0+(y1-y0)*f,h=h0+(h1-h0)*f;
     if(h<3.2||this._onGroundRoad(x,y,1.6))continue;
     const two=W.erev[this.road_[i]]>=0||hw>4,off=two?hw*.82:0;
     for(const q of off?[1,-1]:[0]){
      const px=x+P.uy*off*q,py=y-P.ux*off*q,top=h-1.5,w=1.35,c=C_.pillar;
      pillars.poly([[px-w*1.5,py+.9],[px+w*1.5,py+.9],[px+w*1.5,py-.9],[px-w*1.5,py-.9]],0,C_.rim);
      const A=[px-w,py],B=[px+w,py],Ct=[px+w+LX*top,py+LY*top],D=[px-w+LX*top,py+LY*top];
      pillars.poly([A,[px,py],[px+LX*top,py+LY*top],D],0,c);
      pillars.poly([[px,py],B,Ct,[px+LX*top,py+LY*top]],0,C_.side);
     }
    }
   }else{
    under.push(k);
    // cutting: the opening at ground level, widened on the side the floor shifts towards
    const M=1.4;
    const corner=(x,y,h,mx,my,q)=>{const nx=mx*q,ny=my*q,sx=LX*h,sy=LY*h,out=sx*nx+sy*ny>0;return[x+nx*(hw+M)+(out?sx:0),y+ny*(hw+M)+(out?sy:0),nx,ny]};
    const a=corner(x0,y0,h0,m0x,m0y,1),b=corner(x0,y0,h0,m0x,m0y,-1),c=corner(x1,y1,h1,m1x,m1y,-1),d=corner(x1,y1,h1,m1x,m1y,1);
    open.poly([a,b,c,d],0,C_.wall);
    for(const[p,q]of[[a,d],[b,c]]){ // retaining wall tops
     const out=(p,w)=>[p[0]+p[2]*w,p[1]+p[3]*w];
     rim.poly([p,out(p,1.3),out(q,1.3),q],0,C_.rim);
     rim.poly([out(p,1.3),out(p,1.65),out(q,1.65),out(q,1.3)],0,C_.case);
    }
   }
  }
  // portals: ground roads that cross over a sunken road
  const Q={},seen=new Set();
  for(const k of under){
   this._piece(k,P);if(Math.min(P.h0,P.h1)>-2)continue;
   const cx=(P.x0-this.ox)/CH|0,cy=(P.y0-this.oy)/CH|0;
   for(let j=cy-1;j<=cy+1;j++)for(let i=cx-1;i<=cx+1;i++){if(i<0||j<0||i>=this.cols||j>=this.rows)continue;const c=j*this.cols+i;
    for(let q=this.binStart[c];q<this.binStart[c+1];q++){const g=this.bin[q];if(this.plyr[g]!==1)continue;this._piece(g,Q);
     const rx=P.x1-P.x0,ry=P.y1-P.y0,sx=Q.x1-Q.x0,sy=Q.y1-Q.y0,den=rx*sy-ry*sx;if(Math.abs(den)<1e-6)continue;
     const t=((Q.x0-P.x0)*sy-(Q.y0-P.y0)*sx)/den,u=((Q.x0-P.x0)*ry-(Q.y0-P.y0)*rx)/den;
     if(t<0||t>=1||u<0||u>=1)continue;
     const key=k+':'+g;if(seen.has(key))continue;seen.add(key);
     const ix=P.x0+rx*t,iy=P.y0+ry*t,h=P.h0+(P.h1-P.h0)*t;
     const sin=Math.max(.3,Math.abs(P.ux*Q.uy-P.uy*Q.ux)),span=(P.hw+4)/sin;
     const vx=Q.uy,vy=-Q.ux;
     for(const side of[1,-1]){
      const ex=ix+vx*side*(Q.hw+.3),ey=iy+vy*side*(Q.hw+.3),nx=vx*side,ny=vy*side;
      const A=[ex-Q.ux*span,ey-Q.uy*span],B=[ex+Q.ux*span,ey+Q.uy*span];
      // concrete parapet on the bridge edge
      lip.line(A[0],A[1],0,nx,ny,B[0],B[1],0,nx,ny,.35,.55,C_.parapet,0,0,0);
      lip.line(A[0],A[1],0,nx,ny,B[0],B[1],0,nx,ny,.95,.14,C_.case,0,0,0);
      // dark mouth of the underpass, fading away from the bridge (only where the floor is below)
      const depth=Math.min(6,-h),reach=depth*1.3+1;
      for(let st=0;st<5;st++){const o0=0,o1=reach*(st+1)/5;
       portal.poly([[A[0]+nx*o0,A[1]+ny*o0],[B[0]+nx*o0,B[1]+ny*o0],[B[0]+nx*o1,B[1]+ny*o1],[A[0]+nx*o1,A[1]+ny*o1]],0,C_.shadow)}
     }
    }
   }
  }
  this.shadowM=this._mesh(sh);this.sideM=sides.map(b=>this._mesh(b));this.pillarM=this._mesh(pillars);
  this.rimM=this._mesh(rim);this.openM=this._mesh(open);this.portalM=this._mesh(portal);this.lipM=this._mesh(lip);
  this.hasUnder=under.length>0;
 }
 _towns(){
  const B=new Buf();
  for(const c of this.W.cities){
   if(c.outside)continue; // only road stubs leading there
   const pts=[],n=72;
   for(let i=0;i<n;i++){const a=i/n*6.28318;let r=c.r*1.04;if(c.kind!=='planned')r*=1+(c.kind==='organic'?.09:.05)*(Math.sin(a*3+c.id)+.7*Math.sin(a*5+c.id*2));pts.push([c.x+Math.cos(a)*r,c.y+Math.sin(a)*r])}
   B.poly(pts,0,C_.town);
  }
  this.townM=this._mesh(B);
 }

 /* ---------- lazy detail per chunk: markings, buildings, car parks, driveways ---------- */
 _detail(c){
  const W=this.W,P={},marks=[new Buf(),new Buf(),new Buf(),new Buf()],ground=new Buf(1024);
  for(let q=this.binStart[c];q<this.binStart[c+1];q++){
   const k=this.bin[q];this._piece(k,P);this._marks(marks[this.plyr[k]],P);
  }
  for(const b of this.bendBin.get(c)||[])this._bendMarks(marks[b.layer],b);
  this._ground(ground,c);
  const d={ground:this._mesh(ground),marks:marks.map(b=>b.n?this._mesh(b):null),verts:ground.n+marks.reduce((s,b)=>s+b.n,0)};
  this.chunks.set(c,d);this.chunkVerts+=d.verts;this.stats.chunksBuilt++;
  return d;
 }
 _marks(B,P){
  const W=this.W,i=P.i,e=P.e,L=P.len,two=W.erev[e]>=0,tier=W.etier[e];
  let a=P.t0*L,b=P.t1*L;
  const ta=Math.max(this.trim[i*2],this.cut[i*2]),tb=L-Math.max(this.trim[i*2+1],this.cut[i*2+1]);
  const s0=Math.max(a,ta),s1=Math.min(b,tb);
  const at=s=>{const f=(s-a)/(b-a);return[P.x0+(P.x1-P.x0)*f,P.y0+(P.y1-P.y0)*f,P.h0+(P.h1-P.h0)*f]};
  if(s1-s0>.3){
   const p=at(s0),r=at(s1);
   const m0x=s0===a?P.m0x:P.uy,m0y=s0===a?P.m0y:-P.ux,m1x=s1===b?P.m1x:P.uy,m1y=s1===b?P.m1y:-P.ux;
   const line=(off,hw,col,dash)=>B.line(p[0],p[1],p[2],m0x,m0y,r[0],r[1],r[2],m1x,m1y,off,hw,col,s0,s1,dash);
   const hw=P.hw;
   if(two){
    const n=Math.round(hw/LW);
    if(n>=2){line(0,.5,C_.median,0);line(.62,.09,C_.centre,0);line(-.62,.09,C_.centre,0)}
    else if(tier>0)line(0,.09,C_.centre,7);
    for(let j=1;j<n;j++){line(j*LW,.09,C_.mark,9);line(-j*LW,.09,C_.mark,9)}
   }else{
    const n=Math.round(hw*2/LW);
    for(let j=1;j<n;j++)line(-hw+j*LW,.09,C_.mark,9);
   }
   if(tier>0){line(hw-.35,.09,C_.mark,0);line(-hw+.35,.09,C_.mark,0)}
  }
  // stop lines: across the half that drives into the junction (left of travel)
  const bar=(s,dir)=>{ // dir=+1 approaching the b end
   const p=at(s),nx=P.uy*dir,ny=-P.ux*dir,from=two?.15:-P.hw+.3,to=P.hw-.3;
   B.rect(p[0]+nx*(from+to)/2,p[1]+ny*(from+to)/2,nx,ny,(to-from)/2,.28,C_.mark,p[2]);
  };
  if(W.etier[e]>0){
   if(this.stopL[i*2+1]&&tb-.6>=a&&tb-.6<b)bar(tb-.6,1);
   if(this.stopL[i*2]&&two&&ta+.6>=a&&ta+.6<b)bar(ta+.6,-1);
  }
 }
 _ground(B,c){
  const W=this.W,ci=c%this.cols,cj=c/this.cols|0,X=this.ox+ci*CH,Y=this.oy+cj*CH;
  const G=2,n=CH/G,occ=new Uint8Array(n*n);
  const mark=(x,y)=>{const i=(x-X)/G|0,j=(y-Y)/G|0;if(x>=X&&y>=Y&&i<n&&j<n)occ[j*n+i]=1};
  const segMark=(x0,y0,x1,y1,r)=>{
   const i0=Math.max(0,(Math.min(x0,x1)-r-X)/G|0),i1=Math.min(n-1,(Math.max(x0,x1)+r-X)/G|0);
   const j0=Math.max(0,(Math.min(y0,y1)-r-Y)/G|0),j1=Math.min(n-1,(Math.max(y0,y1)+r-Y)/G|0);
   const dx=x1-x0,dy=y1-y0,l2=dx*dx+dy*dy||1;
   for(let j=j0;j<=j1;j++){const y=Y+(j+.5)*G;for(let i=i0;i<=i1;i++){const x=X+(i+.5)*G;let t=((x-x0)*dx+(y-y0)*dy)/l2;t=t<0?0:t>1?1:t;const ex=x-x0-dx*t,ey=y-y0-dy*t;if(ex*ex+ey*ey<r*r)occ[j*n+i]=1}}
  };
  const near=[],P={};
  for(let j=cj-1;j<=cj+1;j++)for(let i=ci-1;i<=ci+1;i++){if(i<0||j<0||i>=this.cols||j>=this.rows)continue;const d=j*this.cols+i;
   for(let q=this.binStart[d];q<this.binStart[d+1];q++){const k=this.bin[q];this._piece(k,P);
    const pad=P.hw+3+(this.plyr[k]===0?5:this.plyr[k]>=2?3:0);
    if(Math.max(P.x0,P.x1)<X-pad||Math.min(P.x0,P.x1)>X+CH+pad||Math.max(P.y0,P.y1)<Y-pad||Math.min(P.y0,P.y1)>Y+CH+pad)continue;
    segMark(P.x0,P.y0,P.x1,P.y1,pad);
    if(d===c)near.push(k);
   }
  }
  // driveways: from the road edge outward
  const D=W.drives;
  for(const i of this.driveBin.get(c)||[]){
   const e=D.edge[i],E=this._ends(e,[]),dx=E[2]-E[0],dy=E[3]-E[1],L=Math.hypot(dx,dy)||1,ux=dx/L,uy=dy/L;
   const t=D.s[i]/(W.eL[e]||L),q=D.side[i],nx=uy*q,ny=-ux*q,hw=W.erev[e]<0?W.elanes[e]*LW/2:W.elanes[e]*LW,l=D.len[i];
   const sx=E[0]+dx*t+nx*(hw-.2),sy=E[1]+dy*t+ny*(hw-.2);
   B.rect(sx+nx*l/2,sy+ny*l/2,nx,ny,l/2,1.4,C_.drive);
   segMark(sx,sy,sx+nx*(l+3),sy+ny*(l+3),3.4);
  }
  // car parks with marked bays
  const lots=[];
  for(let j=cj-1;j<=cj+1;j++)for(let i=ci-1;i<=ci+1;i++)for(const l of this.lotBin.get(j*this.cols+i)||[])lots.push([l,j===cj&&i===ci]);
  for(const[l,mine]of lots){
   const ux=Math.cos(l.rot||0),uy=Math.sin(l.rot||0),vx=-uy,vy=ux,hl=l.w/2,hw=l.h/2,r=Math.min(hl,hw);
   for(let s=-(hl-r);;s+=r){const t=Math.min(s,hl-r);segMark(l.x+ux*t-vx*(hw-r),l.y+uy*t-vy*(hw-r),l.x+ux*t+vx*(hw-r),l.y+uy*t+vy*(hw-r),r*1.3+1);if(s>=hl-r)break}
   if(!mine)continue;
   B.rect(l.x,l.y,ux,uy,hl+.5,hw+.5,C_.case);B.rect(l.x,l.y,ux,uy,hl,hw,C_.lot);
   const depth=Math.min(5,l.h*.36);
   for(const q of[-1,1]){
    const cy=q*(hw-depth/2-.6),m=Math.max(1,Math.floor((l.w-1.6)/2.6));
    for(let k=0;k<=m;k++){const s=-m*1.3+k*2.6;B.rect(l.x+ux*s+vx*cy,l.y+uy*s+vy*cy,vx,vy,depth/2,.12,C_.mark)}
    B.rect(l.x+vx*q*(hw-.6),l.y+vy*q*(hw-.6),ux,uy,m*1.3,.12,C_.mark);
   }
  }
  this._schoolGround(B,c,segMark);
  // buildings, only inside towns
  const cities=W.cities.filter(o=>!o.outside&&Math.hypot(clamp(o.x,X,X+CH)-o.x,clamp(o.y,Y,Y+CH)-o.y)<o.r);
  if(!cities.length)return;
  const free=(cx,cy,ux,uy,hl,hw)=>{ // whole oriented rect inside the chunk and on empty cells
   const ex=Math.abs(ux)*hl+Math.abs(uy)*hw,ey=Math.abs(uy)*hl+Math.abs(ux)*hw;
   if(cx-ex<X+.5||cy-ey<Y+.5||cx+ex>X+CH-.5||cy+ey>Y+CH-.5)return false;
   const na=Math.max(2,Math.ceil(hl*2/1.7)),nb=Math.max(2,Math.ceil(hw*2/1.7));
   for(let a=0;a<=na;a++){const s=-hl+2*hl*a/na;for(let b=0;b<=nb;b++){const t=-hw+2*hw*b/nb,x=cx+ux*s-uy*t,y=cy+uy*s+ux*t;if(occ[((y-Y)/G|0)*n+((x-X)/G|0)])return false}}
   return true;
  };
  const claim=(cx,cy,ux,uy,hl,hw)=>{const a=hl+.5,b=hw+.5;for(let s=-a;;s+=1.4){const u=Math.min(s,a);for(let t=-b;;t+=1.4){const v=Math.min(t,b);mark(cx+ux*u-uy*v,cy+uy*u+ux*v);if(t>=b)break}if(s>=a)break}};
  const inTown=(x,y)=>{for(const o of cities)if((x-o.x)**2+(y-o.y)**2<o.r*o.r)return o;return null};
  const house=(cx,cy,ux,uy,hl,hw,r,kind)=>{
   claim(cx,cy,ux,uy,hl,hw);
   if(r<(kind==='planned'?.09:.05)){ // small park with trees
    B.rect(cx,cy,ux,uy,hl,hw,C_.park);
    for(let k=0;k<4;k++){const s=(hash(k,cx*7|0)-.5)*hl*1.4,t=(hash(k,cy*7|0)-.5)*hw*1.4,x=cx+ux*s-uy*t,y=cy+uy*s+ux*t,rr=1.1+hash(k,7)*.9,pts=[];
     for(let a=0;a<7;a++)pts.push([x+Math.cos(a*.898)*rr,y+Math.sin(a*.898)*rr]);if(rr<Math.min(hl,hw))B.poly(pts,0,C_.tree)}
    return;
   }
   const col=r<.45?C_.build:r<.8?C_.build2:C_.build3;
   B.rect(cx,cy,ux,uy,hl,hw,C_.edge);B.rect(cx,cy,ux,uy,hl-.55,hw-.55,col);
   if(r>.6&&hl>6&&hw>4)B.rect(cx+ux*hl*.35,cy+uy*hl*.35,ux,uy,hl*.3,hw*.45,C_.build);
  };
  near.sort((a,b)=>a-b);
  for(const k of near){ // frontage along each road
   if(this.plyr[k]!==1)continue;this._piece(k,P);
   const tier=W.etier[P.e];if(tier>=4)continue;
   const sl=Math.hypot(P.x1-P.x0,P.y1-P.y0),kind=(inTown((P.x0+P.x1)/2,(P.y0+P.y1)/2)||{}).kind;if(!kind)continue;
   for(const q of[1,-1]){
    const nx=P.uy*q,ny=-P.ux*q;let s=1+hash(k,q)*3,m=0;
    while(s<sl-4){
     const r=hash(k*31+m,q+5),r2=hash(k*17+m,q+9);m++;
     let w=kind==='planned'?13+r*9:kind==='organic'?6+r*7:8+r*10;const d=kind==='planned'?11+r2*7:kind==='organic'?6+r2*7:8+r2*8;
     w=Math.min(w,sl-s);if(w<5)break;
     const jit=kind==='organic'?(r2-.5)*.35:0,ca=Math.cos(jit),sa=Math.sin(jit),ux=P.ux*ca-P.uy*sa,uy=P.ux*sa+P.uy*ca;
     const off=P.hw+4.6+d/2,cx=P.x0+P.ux*(s+w/2)+nx*off,cy=P.y0+P.uy*(s+w/2)+ny*off;
     if(free(cx,cy,ux,uy,w/2,d/2)){house(cx,cy,ux,uy,w/2,d/2,hash(k+m*101,q+1),kind);s+=w+(kind==='planned'?3:1.4)}else s+=3;
    }
   }
  }
  // infill the middle of blocks
  for(let gy=Y+9,j=0;gy<Y+CH-6;gy+=17,j++)for(let gx=X+9,i=0;gx<X+CH-6;gx+=17,i++){
   const o=inTown(gx,gy);if(!o)continue;
   const s=c*131+i,r=hash(s,j),r2=hash(s,j+77),x=gx+(o.kind==='planned'?0:(r-.5)*7),y=gy+(o.kind==='planned'?0:(r2-.5)*7);
   const a=o.kind==='organic'?(hash(c+(i>>2),j>>2)-.5)*1.2:o.kind==='semi'?(hash(c,(i>>3)+(j>>3)*9)-.5)*.5:0,ux=Math.cos(a),uy=Math.sin(a);
   for(const sc of[1,.68,.45]){const hl=(5+r*3)*sc+(o.kind==='planned'?1:0),hw=(4.5+r2*3)*sc+(o.kind==='planned'?1:0);
    if(free(x,y,ux,uy,hl,hw)){house(x,y,ux,uy,hl,hw,hash(s,j+200),o.kind);break}}
  }
 }

 /* ---------- route / selection ribbons ---------- */
 _routes(state){
  const route=state.route||[],alts=state.alts||[],sel=state.selectedEdges||[];
  const key=route.length+','+route.join(' ')+'|'+alts.map(a=>a.join(' ')).join('/')+'|'+Array.from(sel).join(' ');
  if(key===this.routeKey)return this.routeMesh;
  this.routeKey=key;
  if(this.routeMesh)for(const m of this.routeMesh)for(const x of m)this._free(x);
  const W=this.W,out=[[],[],[],[]];
  const groups=[alts.flatMap(a=>Array.from(a)),Array.from(sel),Array.from(route)],cols=[8,30,7];
  const bufs=[0,1,2,3].map(()=>groups.map(()=>new Buf()));
  const lists=[alts,[Array.from(sel)],[Array.from(route)]];
  const disc=(B,x,y,z,hw,m)=>{for(let i=0;i<12;i++){const p=i/12*6.28318,q=(i+1)/12*6.28318;B.v(x,y,z,0,0,0,m,-1,-1);B.v(x,y,z,Math.cos(p),Math.sin(p),hw,m,-1,-1);B.v(x,y,z,Math.cos(q),Math.sin(q),hw,m,-1,-1)}};
  const ribbon=(g,segs,hw)=>{
   const P=SM.chain(segs,6),m=cols[g]*4,Q=[];
   // drop repeats, and split where the height crosses into another layer
   for(let k=0;k<P.length;k+=3){const x=P[k],y=P[k+1],z=P[k+2],n=Q.length;
    if(n){const X=Q[n-3],Y=Q[n-2],Z=Q[n-1];if(Math.hypot(x-X,y-Y)<.05)continue;
     if(z!==Z){const ts=CUTS.map(c=>(c-Z)/(z-Z)).filter(t=>t>.001&&t<.999).sort((a,b)=>a-b);for(const t of ts)Q.push(X+(x-X)*t,Y+(y-Y)*t,Z+(z-Z)*t)}}
    Q.push(x,y,z)}
   const n=Q.length/3;if(n<2)return;
   const nx=new Float32Array(n-1),ny=new Float32Array(n-1);
   for(let k=0;k<n-1;k++){const dx=Q[k*3+3]-Q[k*3],dy=Q[k*3+4]-Q[k*3+1],l=Math.hypot(dx,dy)||1;nx[k]=dy/l;ny[k]=-dx/l}
   const mitre=(k,j)=>{const o=j<0||j>n-2?k:j,x=nx[k]+nx[o],y=ny[k]+ny[o],d=(x*nx[k]+y*ny[k])||1;return d<.9?[nx[k],ny[k]]:[x/d,y/d]};
   for(let k=0;k<n-1;k++){
    const i=k*3,x0=Q[i],y0=Q[i+1],z0=Q[i+2],x1=Q[i+3],y1=Q[i+4],z1=Q[i+5],B=bufs[layerOf((z0+z1)/2)][g],[ax,ay]=mitre(k,k-1),[bx,by]=mitre(k,k+1);
    B.v(x0,y0,z0,ax,ay,hw,m+2,-1,-1);B.v(x0,y0,z0,-ax,-ay,hw,m,-1,-1);B.v(x1,y1,z1,bx,by,hw,m+2,-1,-1);
    B.v(x1,y1,z1,bx,by,hw,m+2,-1,-1);B.v(x0,y0,z0,-ax,-ay,hw,m,-1,-1);B.v(x1,y1,z1,-bx,-by,hw,m,-1,-1);
   }
   for(const k of[0,n-1])disc(bufs[layerOf(Q[k*3+2])][g],Q[k*3],Q[k*3+1],Q[k*3+2],hw,m+1);
  };
  lists.forEach((list,g)=>{
   for(const ids of list){
    let segs=[],hw=1.5,last=-1;
    for(const e of ids){
     if(e<0||e>=W.E)continue;
     const a=W.ea[e],b=W.eb[e],E=this._ends(e,[]),ax=E[0],ay=E[1],dx=E[2]-ax,dy=E[3]-ay,L=Math.hypot(dx,dy)||1,two=W.erev[e]>=0;
     const off=two?W.elanes[e]*LW/2:0,w=two?Math.min(W.elanes[e]*LW*.5-.5,1.5):Math.min(W.elanes[e]*LW*.5-.6,1.5);
     if(segs.length&&last!==a){ribbon(g,segs,hw);segs=[];hw=1.5}
     segs.push(SM.setSeg(SM.seg(),ax,ay,dx/L,dy/L,L,W.ez0[e],W.ez1[e],off));hw=Math.min(hw,w);last=b;
    }
    if(segs.length)ribbon(g,segs,hw);
   }
  });
  for(let l=0;l<4;l++)out[l]=bufs[l].map(b=>b.n?this._mesh(b,this.gl.DYNAMIC_DRAW):null);
  return this.routeMesh=out;
 }

 /* ---------- drawing ---------- */
 _arrays(mesh,first,count){
  if(count<=0)return;
  const gl=this.gl;gl.bindVertexArray(mesh.vao);gl.drawArrays(gl.TRIANGLES,first,count);
  this.stats.drawCalls++;this.stats.triangles+=count/3;
 }
 _all(mesh){if(mesh&&mesh.n)this._arrays(mesh,0,mesh.n)}
 // each pixel painted once, so overlapping translucent pieces do not darken
 _once(mesh){
  const gl=this.gl,clip=gl.isEnabled(gl.STENCIL_TEST),bit=this.onceBit=this.onceBit>=64?2:(this.onceBit||1)*2;
  if(!clip)gl.enable(gl.STENCIL_TEST);
  gl.stencilMask(bit);gl.stencilFunc(gl.NOTEQUAL,(clip?1:0)|bit,(clip?1:0)|bit);
  if(clip)gl.stencilFunc(gl.EQUAL,1,1|bit);
  gl.stencilOp(gl.KEEP,gl.KEEP,clip?gl.INVERT:gl.REPLACE);this._all(mesh);
  gl.stencilMask(255);gl.stencilOp(gl.KEEP,gl.KEEP,gl.KEEP);
  if(clip)gl.stencilFunc(gl.EQUAL,1,1);else gl.disable(gl.STENCIL_TEST);
 }
 _use(p){
  const gl=this.gl,c=this.cam;gl.useProgram(p.p);
  if(p.u.cam)gl.uniform2f(p.u.cam,c.x,c.y);
  if(p.u.view)gl.uniform2f(p.u.view,this.vw,this.vh);
  if(p.u.z)gl.uniform1f(p.u.z,c.z);
  if(p.u.pal)gl.uniform3fv(p.u.pal,this.pal);
  return p.u;
 }
 // visible ranges of one (layer,group) of the main buffer
 _roadRanges(key){
  const start=this.ranges[key],v=this.vis,cols=this.cols;let a=-1,b=-1;
  for(let j=v.j0;j<=v.j1;j++){
   const s=start[j*cols+v.i0],e=start[j*cols+v.i1+1];
   if(e<=s)continue;
   if(s===b){b=e;continue}
   if(a>=0)this._arrays(this.main,a,b-a);
   a=s;b=e;
  }
  if(a>=0)this._arrays(this.main,a,b-a);
 }
 _visibleIn(layer){const v=this.vis;for(let g=0;g<4;g++){const s=this.ranges[layer*4+g];for(let j=v.j0;j<=v.j1;j++)if(s[j*this.cols+v.i1+1]>s[j*this.cols+v.i0])return true}return false}

 draw(state){
  const T0=performance.now(),gl=this.gl,W=this.W;
  const cam=this.cam=Object.assign({},state.cam),z=cam.z;
  const st=this.stats;st.drawCalls=0;st.triangles=0;
  const hw=this.vw/2/z,hh=this.vh/2/z,pad=CH*.3+30;
  this.vis={i0:clamp((cam.x-hw-pad-this.ox)/CH|0,0,this.cols-1),i1:clamp((cam.x+hw+pad-this.ox)/CH|0,0,this.cols-1),
   j0:clamp((cam.y-hh-pad-this.oy)/CH|0,0,this.rows-1),j1:clamp((cam.y+hh+pad-this.oy)/CH|0,0,this.rows-1)};
  const lod=Render2.lod(z),asph=smooth(1.1,2.6,z),detail=smooth(1.1,1.8,z),bfade=smooth(.75,1.3,z),deco=smooth(.35,.7,z);

  // lazy chunk detail, nearest first, within a time budget
  const need=[];
  if(z>.75){
   const m=40;
   const i0=clamp((cam.x-hw-m-this.ox)/CH|0,0,this.cols-1),i1=clamp((cam.x+hw+m-this.ox)/CH|0,0,this.cols-1),j0=clamp((cam.y-hh-m-this.oy)/CH|0,0,this.rows-1),j1=clamp((cam.y+hh+m-this.oy)/CH|0,0,this.rows-1);
   for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++)need.push(j*this.cols+i);
   const t=performance.now(),mx=(cam.x-this.ox)/CH-.5,my=(cam.y-this.oy)/CH-.5,dist=c=>Math.hypot(c%this.cols-mx,(c/this.cols|0)-my);
   const missing=need.filter(c=>!this.chunks.has(c)).sort((a,b)=>dist(a)-dist(b));
   st.pending=missing.length;
   for(const c of missing){this._detail(c);st.pending--;if(performance.now()-t>this.buildBudget)break}
   st.chunkMs=performance.now()-t;
   if(this.chunks.size>220){const keep=new Set(need);for(const[c,d]of this.chunks){if(this.chunks.size<=160)break;if(keep.has(c))continue;this._free(d.ground);d.marks.forEach(m=>this._free(m));this.chunks.delete(c);this.chunkVerts-=d.verts}}
  }else st.pending=0;
  const det=need.map(c=>this.chunks.get(c)).filter(Boolean);
  const routes=this._routes(state);
  const tint=state.speedTint;
  if(tint&&(tint!==this.tintRef||T0-this.tintAt>150)){this.tintRef=tint;this.tintAt=T0;const d=this.tintData,n=Math.min(W.E,tint.length);for(let i=0;i<n;i++){const v=tint[i];d[i]=v>0?(v>1?255:v*255|0):0}
   gl.bindTexture(gl.TEXTURE_2D,this.tintTex);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,512,this.tintH,gl.RED,gl.UNSIGNED_BYTE,d)}

  // cars
  const cars=state.cars,carsOn=!!cars&&cars.n>0&&(lod.dots+lod.cars)>0.01;
  const num=this._num=this._num||new Int32Array(4),first=this._first=this._first||new Int32Array(4);num.fill(0);
  if(carsOn){
   const n=cars.n|0,d=cars.data;
   if(n>this.carCap){this.carCap=Math.ceil(n*1.2);this.carData=new Float32Array(this.carCap*8);this.carPick=new Int32Array(this.carCap);this.carLayer=new Uint8Array(this.carCap);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.carBuf);gl.bufferData(gl.ARRAY_BUFFER,this.carCap*32,gl.STREAM_DRAW)}
   const pick=this.carPick,lay=this.carLayer,m=20+8/z,x0=cam.x-hw-m,x1=cam.x+hw+m,y0=cam.y-hh-m,y1=cam.y+hh+m;let k=0;
   for(let i=0,j=0;i<n;i++,j+=8){const x=d[j],y=d[j+1];if(x<x0||x>x1||y<y0||y>y1)continue;const l=layerOf(d[j+2]);pick[k]=j;lay[k++]=l;num[l]++}
   first[0]=0;for(let l=1;l<4;l++)first[l]=first[l-1]+num[l-1];
   const at=this._at=this._at||new Int32Array(4),out=this.carData;at.set(first);
   for(let i=0;i<k;i++){const j=pick[i],o=at[lay[i]]++*8;for(let q=0;q<8;q++)out[o+q]=d[j+q]}
   if(k){gl.bindBuffer(gl.ARRAY_BUFFER,this.carBuf);gl.bufferSubData(gl.ARRAY_BUFFER,0,out,0,k*8)}
   st.carsDrawn=k;
  }else st.carsDrawn=0;

  gl.viewport(0,0,this.canvas.width,this.canvas.height);
  gl.clearColor(...this.landRgb,1);gl.clearStencil(0);gl.clear(gl.COLOR_BUFFER_BIT|gl.STENCIL_BUFFER_BIT);
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.blendEquation(gl.FUNC_ADD);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.tintTex);

  const flat=(alpha,minPx)=>{const u=this._use(this.flat);gl.uniform1f(u.alpha,alpha);gl.uniform1f(u.minPx,minPx===undefined?.55:minPx);return u};
  flat(1);this._all(this.townM);
  if(bfade>0){flat(bfade);for(const d of det)this._all(d.ground)}

  const minHW=[.3,.55,1,1.25,1.4,1.9,.75,2.6,1.9];
  const grow=smooth(.12,.5,z);for(let i=0;i<7;i++)minHW[i]*=1+grow*.35;
  const casePx=clamp(z*.7,.8,2.2);
  const roadU=()=>{const u=this._use(this.road);gl.uniform1fv(u.minHW,minHW);gl.uniform1i(u.tint,0);gl.uniform1f(u.asph,asph);gl.uniform1f(u.feather,0);gl.uniform1f(u.alpha,1);gl.uniform1f(u.extra,0);gl.uniform1f(u.shrink,0);gl.uniform1f(u.useTint,tint?1:0);gl.uniform1i(u.force,-1);return u};
  const groupAlpha=[smooth(.09,.2,z),smooth(.045,.09,z),1,1];
  const casing=(layer,extra,col,minGroup)=>{const u=roadU();gl.uniform1f(u.useTint,0);gl.uniform1i(u.force,col);gl.uniform1f(u.extra,extra);
   for(let g=minGroup||0;g<4;g++){const a=groupAlpha[g]*(g<2?smooth(.18,.35,z):g<3?smooth(.1,.2,z):1);if(a<=0)continue;gl.uniform1f(u.alpha,a);this._roadRanges(layer*4+g)}};
  const fills=layer=>{const u=roadU();for(let g=0;g<4;g++){if(groupAlpha[g]<=0)continue;gl.uniform1f(u.alpha,groupAlpha[g]);this._roadRanges(layer*4+g)}};
  const marks=layer=>{if(detail<=0)return;flat(detail,.6);for(const d of det)this._all(d.marks[layer])};
  const routeDraw=layer=>{
   const m=routes&&routes[layer];if(!m||!(m[0]||m[1]||m[2]))return;
   const u=roadU();gl.uniform1f(u.useTint,0);
   const rmin=minHW.slice();rmin[7]=z<.3?2.8:3.6;rmin[8]=z<.3?2:2.8;gl.uniform1fv(u.minHW,rmin);
   for(let g=0;g<3;g++){const x=m[g];if(!x)continue;
    if(g!==1&&z<1.4){gl.uniform1i(u.force,28);gl.uniform1f(u.extra,1.6);gl.uniform1f(u.alpha,g?.95:.8);this._all(x)}
    gl.uniform1f(u.extra,0);gl.uniform1i(u.force,g===0?8:g===1?30:7);gl.uniform1f(u.alpha,g===1?.6:1-smooth(1.2,2.4,z)*(g?.28:.45));this._once(x)}
  };
  const drawCars=layer=>{
   const nc=num[layer];if(!nc)return;
   const u=this._use(this.car);gl.uniform1f(u.shape,lod.cars);gl.uniform1f(u.alpha,clamp(lod.dots+lod.cars,0,1));gl.uniform1f(u.dark,this.dark?1:0);
   gl.uniform1f(u.dotR,clamp(1.2+z*1.5,1.5,3.6));
   gl.bindVertexArray(this.carVao);gl.bindBuffer(gl.ARRAY_BUFFER,this.carBuf);
   const b=first[layer]*32;gl.vertexAttribPointer(0,3,gl.FLOAT,false,32,b);gl.vertexAttribPointer(1,2,gl.FLOAT,false,32,b+12);gl.vertexAttribPointer(2,3,gl.FLOAT,false,32,b+20);
   gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,nc);st.drawCalls++;st.triangles+=nc*2;
  };

  // 1. sunken roads, clipped to the cutting
  const underVis=this.hasUnder&&this._visibleIn(0);
  if(underVis){
   if(z>.3){
    flat(deco,0);this._all(this.rimM);
    gl.enable(gl.STENCIL_TEST);gl.stencilFunc(gl.ALWAYS,1,255);gl.stencilOp(gl.KEEP,gl.KEEP,gl.REPLACE);
    this._all(this.openM);
    gl.stencilFunc(gl.EQUAL,1,1);gl.stencilOp(gl.KEEP,gl.KEEP,gl.KEEP);
   }
   fills(0);marks(0);routeDraw(0);drawCars(0);
   if(z>.3){flat(.11*deco*(this.dark?1.6:1),0);this._all(this.portalM)}
   gl.disable(gl.STENCIL_TEST);
  }
  // 2. ground level
  casing(1,casePx,9);
  if(underVis&&z>.5){flat(deco,.5);this._all(this.lipM)}
  fills(1);this._zoneDraw(flat);marks(1);
  routeDraw(1);drawCars(1);
  // 3. shadow of everything elevated, onto the ground, its roads and its cars
  const lowVis=this._visibleIn(2),highVis=this._visibleIn(3);
  if((lowVis||highVis)&&deco>0){
   const pw=this.canvas.width>>1,ph=this.canvas.height>>1;
   if(pw!==this.shW||ph!==this.shH){
    this.shW=pw;this.shH=ph;gl.bindTexture(gl.TEXTURE_2D,this.shTex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,pw,ph,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.shFbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.shTex,0);
    gl.bindTexture(gl.TEXTURE_2D,this.tintTex);
   }
   gl.bindFramebuffer(gl.FRAMEBUFFER,this.shFbo);gl.viewport(0,0,pw,ph);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
   gl.blendEquation(gl.MAX);gl.blendFunc(gl.ONE,gl.ONE);
   const u=roadU();gl.uniform1f(u.useTint,0);gl.uniform1f(u.feather,.3);this._all(this.shadowM);
   gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,this.canvas.width,this.canvas.height);
   gl.blendEquation(gl.FUNC_ADD);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
   gl.useProgram(this.quad.p);gl.bindTexture(gl.TEXTURE_2D,this.shTex);gl.uniform1i(this.quad.u.tex,0);
   gl.uniform3fv(this.quad.u.color,this._rgb(this.colors.shadow));gl.uniform1f(this.quad.u.alpha,(this.dark?.55:.33)*deco);
   gl.bindVertexArray(this.emptyVao);gl.drawArrays(gl.TRIANGLES,0,3);st.drawCalls++;st.triangles++;
   gl.bindTexture(gl.TEXTURE_2D,this.tintTex);
   flat(deco,0);this._all(this.pillarM);
  }
  // 4. decks, low then high
  for(const layer of[2,3]){
   if(!(layer===2?lowVis:highVis))continue;
   if(deco>0){const u=roadU();gl.uniform1f(u.useTint,0);gl.uniform1f(u.alpha,deco);gl.uniform1i(u.force,C_.side);this._all(this.sideM[layer-2]);
    casing(layer,clamp(z*1.05,1.2,7),C_.case);casing(layer,clamp(z*.75,.7,5),z>.6?C_.parapet:9)}
   else casing(layer,casePx,9);
   fills(layer);marks(layer);routeDraw(layer);drawCars(layer);
  }
  gl.bindVertexArray(null);
  this._overlay(state,lod);
  st.cpuMs=performance.now()-T0;
 }

 _overlay(state,lod){
  const g=this.g,W=this.W,z=this.cam.z,C=this.colors,w=this.vw,h=this.vh;
  g.setTransform(this.dpr,0,0,this.dpr,0,0);g.clearRect(0,0,w,h);g.lineJoin=g.lineCap='round';
  const FONT=' Overpass, "Segoe UI", system-ui, sans-serif';
  const S=(x,y,hh)=>this.toScreen(x,y,hh||0),on=(p,m)=>p.x>-m&&p.y>-m&&p.x<w+m&&p.y<h+m;
  const taken=[];
  const claim=(x0,y0,x1,y1)=>{for(const r of taken)if(x0<r[2]&&x1>r[0]&&y0<r[3]&&y1>r[1])return false;taken.push([x0,y0,x1,y1]);return true};
  const halo=(s,x,y,font,color,al)=>{g.font=font+FONT;g.textAlign=al||'center';g.textBaseline='middle';g.lineWidth=3.5;g.strokeStyle=C.panel;g.strokeText(s,x,y);g.fillStyle=color;g.fillText(s,x,y)};

  if(state.bubble){
   const b=state.bubble,p=S(b.x,b.y,b.h),r=b.r*z;
   g.fillStyle=C.route;g.globalAlpha=.08;g.beginPath();g.arc(p.x,p.y,r,0,7);g.fill();
   g.globalAlpha=.6;g.strokeStyle=C.route;g.lineWidth=1.5;g.stroke();
   const l=b.links||[];g.globalAlpha=.5;g.lineWidth=1.2;g.beginPath();
   for(let i=0;i+2<l.length;i+=3){const q=S(l[i],l[i+1],l[i+2]);g.moveTo(p.x,p.y);g.lineTo(q.x,q.y)}
   g.stroke();g.globalAlpha=.9;g.fillStyle=C.route;
   for(let i=0;i+2<l.length;i+=3){const q=S(l[i],l[i+1],l[i+2]);g.beginPath();g.arc(q.x,q.y,2.5,0,7);g.fill()}
   g.globalAlpha=1;
  }
  if(state.towers&&z>.08)for(const t of W.towers||[]){
   const p=S(t.x,t.y);if(!on(p,t.r*z))continue;
   g.strokeStyle=C.mute;g.globalAlpha=.3;g.lineWidth=1;g.setLineDash([6,6]);g.beginPath();g.arc(p.x,p.y,t.r*z,0,7);g.stroke();g.setLineDash([]);g.globalAlpha=1;
   const mast=()=>{g.beginPath();g.moveTo(p.x-6,p.y+9);g.lineTo(p.x,p.y-8);g.lineTo(p.x+6,p.y+9);g.moveTo(p.x-3.5,p.y+2);g.lineTo(p.x+3.5,p.y+2);g.moveTo(p.x+4,p.y-12);g.arc(p.x,p.y-9,5,-.7,.7);g.moveTo(p.x-3.8,p.y-5.8);g.arc(p.x,p.y-9,5,2.44,3.84);g.stroke()};
   g.strokeStyle=C.panel;g.lineWidth=5;mast();g.strokeStyle=C.ink;g.lineWidth=1.8;mast();
  }

  // far zoom: bubbles, area proportional to the count, one red-amber-green speed ramp
  if(lod.clusters>0&&state.clusters&&state.clusters.length){
   const cl=state.clusters.slice().sort((a,b)=>b.n-a.n);
   const k=Math.min(.9,34/Math.sqrt(Math.max(1,cl[0].n)));
   const mix=(a,b,t)=>a.map((v,i)=>Math.round(v+(b[i]-v)*t));
   const ramp=s=>{s=clamp(s,0,1);const c=s<.5?mix([172,42,38],[196,112,24],s*2):mix([196,112,24],[38,116,80],s*2-1);return'rgb('+c+')'};
   g.globalAlpha=lod.clusters;
   for(const c of cl){
    if(!c.n)continue;const p=S(c.x,c.y),r=Math.max(3,k*Math.sqrt(c.n));if(!on(p,r))continue;
    g.fillStyle=ramp(c.speed);g.beginPath();g.arc(p.x,p.y,r,0,7);g.fill();g.lineWidth=1.5;g.strokeStyle=C.panel;g.stroke();
    if(r>=11){const s=c.n>=10000?Math.round(c.n/1000)+'k':c.n>=1000?(c.n/1000).toFixed(1)+'k':''+c.n;
     g.fillStyle='#fff';g.font='800 '+Math.round(clamp(r*.62,10,16))+'px'+FONT;g.textAlign='center';g.textBaseline='middle';g.fillText(s,p.x,p.y+.5)}
   }
   g.globalAlpha=1;
  }

  for(const q of state.hazards||[]){
   const p=S(q.x,q.y,q.h);if(!on(p,20))continue;const r=z<.3?5:11;
   g.fillStyle=this.dark?'#c8362c':C.bad;g.strokeStyle=C.panel;g.lineWidth=2;g.beginPath();g.arc(p.x,p.y,r,0,7);g.fill();g.stroke();
   if(r<8)continue;g.strokeStyle='#fff';g.lineWidth=3;g.beginPath();
   if(q.kind==='close'){g.moveTo(p.x-5,p.y);g.lineTo(p.x+5,p.y)}else if(q.kind==='crash'){g.moveTo(p.x-4,p.y-4);g.lineTo(p.x+4,p.y+4);g.moveTo(p.x+4,p.y-4);g.lineTo(p.x-4,p.y+4)}else{g.moveTo(p.x,p.y-5);g.lineTo(p.x,p.y+1);g.moveTo(p.x,p.y+5);g.lineTo(p.x,p.y+5)}
   g.stroke();taken.push([p.x-r,p.y-r,p.x+r,p.y+r]);
  }
  // pins
  const pins=[];
  for(const m of state.markers||[]){
   const p=S(m.x,m.y,m.h);if(!on(p,60))continue;pins.push([m,p]);taken.push([p.x-14,p.y-36,p.x+14,p.y]);
  }
  const drawPins=()=>{for(const[m,p]of pins){
   const col=m.type==='car'?C.route:m.type==='to'||m.type==='end'?(this.dark?'#c8362c':C.bad):m.type==='stop'?C.sign:(this.dark?'#2f6fe0':C.route);
   g.fillStyle=col;g.strokeStyle='#fff';g.lineWidth=2;g.beginPath();g.arc(p.x,p.y-22,12,Math.PI*.78,Math.PI*.22);g.lineTo(p.x,p.y);g.closePath();g.fill();g.stroke();
   const label=m.label||'';
   if(label.length&&label.length<=2){g.fillStyle='#fff';g.font='800 13px'+FONT;g.textAlign='center';g.textBaseline='middle';g.fillText(label,p.x,p.y-21.5)}
   else{g.fillStyle='#fff';g.beginPath();g.arc(p.x,p.y-22,4,0,7);g.fill();if(label)halo(label,p.x+17,p.y-22,'700 13px',C.ink,'left')}
  }};

  // city names on green road signs
  const signFade=1-smooth(.45,.65,z);
  if(signFade>0){
   g.globalAlpha=signFade;
   for(const c of W.cities){
    if(c.outside||c.kind==='real')continue;
    const p=S(c.x,c.y);let y=p.y-c.r*z*1.06-14;const x=p.x;
    g.font='800 15px'+FONT;const tw=g.measureText(c.name).width+22;
    if(x<-tw||x>w+tw||p.y+c.r*z<0||y>h)continue;y=clamp(y,16,h-16);
    if(!claim(x-tw/2,y-15,x+tw/2,y+15))y+=32,taken.push([x-tw/2,y-15,x+tw/2,y+15]);
    g.fillStyle=C.sign;g.beginPath();g.roundRect(x-tw/2,y-14,tw,28,5);g.fill();
    g.strokeStyle='#fff';g.lineWidth=1.5;g.beginPath();g.roundRect(x-tw/2+2.5,y-11.5,tw-5,23,3);g.stroke();
    g.fillStyle='#fff';g.textAlign='center';g.textBaseline='middle';g.fillText(c.name,x,y+1);
   }
   g.globalAlpha=1;
  }
  for(const c of W.cities){if(!c.outside)continue;const p=S(c.x,c.y);if(on(p,80))halo('to '+c.name,p.x,p.y,'700 13px',C.ink)}
  this._schoolLabels(S,on,claim,halo);
  // place names and car parks
  if(z>.6&&W.places){
   const dot={market:'#b45f06',station:'#1f5fbf',hospital:'#c0342b',college:'#6b4fb8',charge:'#12825a',food:'#c2571a',parking:'#3567c9',home:'#5f6b73',office:'#47606e',mall:'#a63f7a'};
   let n=0;
   for(const pl of W.places){
    if(n>60)break;
    if(pl.kind==='school')continue; // drawn by _schoolLabels
    const p=S(W.nx[pl.node],W.ny[pl.node]);if(!on(p,0))continue;
    g.font='600 12.5px'+FONT;const label=pl.short||pl.name,tw=g.measureText(label).width;
    if(!claim(p.x-10,p.y-10,p.x+14+tw,p.y+10))continue;n++;
    g.fillStyle=dot[pl.kind]||C.mute;g.strokeStyle=C.panel;g.lineWidth=1.5;g.beginPath();g.arc(p.x,p.y,6.5,0,7);g.fill();g.stroke();
    if(pl.kind==='parking'||pl.kind==='hospital'){g.fillStyle='#fff';g.font='800 9px'+FONT;g.textAlign='center';g.textBaseline='middle';g.fillText(pl.kind==='parking'?'P':'H',p.x,p.y+.5)}
    halo(label,p.x+11,p.y+.5,'600 12.5px',C.ink,'left');
   }
  }
  // road names at close zoom
  if(z>1.2&&W.names){
   const used=new Map(),v=this.vis;let shown=0;const P={};
   for(let j=v.j0;j<=v.j1&&shown<24;j++)for(let i=v.i0;i<=v.i1&&shown<24;i++){const c=j*this.cols+i;
    for(let q=this.binStart[c];q<this.binStart[c+1]&&shown<24;q++){
     const k=this.bin[q],e=this.road_[this.pr[k]],nm=W.ename[e];if(nm<0||this.plyr[k]!==1)continue;
     this._piece(k,P);const a=S(P.x0,P.y0,P.h0),b=S(P.x1,P.y1,P.h1),mx=(a.x+b.x)/2,my=(a.y+b.y)/2;
     if(mx<40||my<20||mx>w-40||my>h-20)continue;
     const prev=used.get(nm)||[];if(prev.some(m=>Math.hypot(m[0]-mx,m[1]-my)<520))continue;
     g.font='600 12px'+FONT;const tw=g.measureText(W.names[nm]).width;
     if(Math.hypot(b.x-a.x,b.y-a.y)<tw+16)continue;
     let ang=Math.atan2(b.y-a.y,b.x-a.x);if(ang>1.57)ang-=Math.PI;if(ang<-1.57)ang+=Math.PI;
     const ex=Math.abs(Math.cos(ang))*tw/2+8,ey=Math.abs(Math.sin(ang))*tw/2+8;
     if(!claim(mx-ex,my-ey,mx+ex,my+ey))continue;
     prev.push([mx,my]);used.set(nm,prev);shown++;
     g.save();g.translate(mx,my);g.rotate(ang);g.textAlign='center';g.textBaseline='middle';
     g.lineWidth=3.5;g.strokeStyle=this.dark?'#1d2521':'#fff';g.strokeText(W.names[nm],0,0);g.fillStyle=C.ink;g.fillText(W.names[nm],0,0);g.restore();
    }
   }
  }
  drawPins();
 }

 // topmost road under a screen point; returns a directed edge id or -1
 pickEdge(sx,sy){
  const W=this.W,z=this.cam.z,P={},p=this.toWorld(sx,sy),r=12/z+40;
  let best=-1,bl=-1,bd=1e18;
  const i0=clamp((p.x-r-CH/4-this.ox)/CH|0,0,this.cols-1),i1=clamp((p.x+r+CH/4-this.ox)/CH|0,0,this.cols-1),j0=clamp((p.y-r-CH/4-this.oy)/CH|0,0,this.rows-1),j1=clamp((p.y+r+CH/4-this.oy)/CH|0,0,this.rows-1);
  for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){const c=j*this.cols+i;
   for(let q=this.binStart[c];q<this.binStart[c+1];q++){
    const k=this.bin[q];this._piece(k,P);const tier=W.etier[P.e];
    if(tier===0&&z<.09||tier===1&&z<.045)continue;
    const a=this.toScreen(P.x0,P.y0,P.h0),b=this.toScreen(P.x1,P.y1,P.h1),dx=b.x-a.x,dy=b.y-a.y,l2=dx*dx+dy*dy||1;
    const t=clamp(((sx-a.x)*dx+(sy-a.y)*dy)/l2,0,1),d=Math.hypot(sx-a.x-dx*t,sy-a.y-dy*t),half=Math.max(P.hw*z,5);
    if(d>half+3)continue;
    const lay=d<=half?this.plyr[k]:-.5,score=d/half;
    if(lay>bl||lay===bl&&score<bd){bl=lay;bd=score;
     const left=(sx-a.x)*dy-(sy-a.y)*dx>0,rev=W.erev[P.e];
     best=rev<0||left?P.e:rev}
   }
  }
  return best;
 }
}
/* ---------- streetlife: zebra crossings and school zones (data from streetlife.js) ---------- */
const SCHOOL_COL={
 light:{zone:'#e0457f',zoneLine:'#b4245c',yard:'#eadcbc',roof:'#b4553f',roof2:'#d0765c',pitch:'#8fbc74',court:'#d59a6a'},
 dark:{zone:'#e0518a',zoneLine:'#f07aa9',yard:'#4a4332',roof:'#8a4334',roof2:'#a8594a',pitch:'#33563a',court:'#7a5236'}};
for(const t in SCHOOL_COL)Object.assign(THEMES[t],SCHOOL_COL[t]);
for(const k in SCHOOL_COL.light){C_[k]=COL.length;COL.push(k)}
// painted digits as strokes in a 1 x 2 box, y up
const DIGITS={'0':[[0,.4,0,1.6,.3,2,.7,2,1,1.6,1,.4,.7,0,.3,0,0,.4]],'2':[[0,1.6,.3,2,.7,2,1,1.6,1,1.25,0,0,1,0]],'3':[[0,1.7,.3,2,.7,2,1,1.7,1,1.35,.65,1.05,.3,1.05],[.65,1.05,1,.75,1,.3,.7,0,.3,0,0,.3]]};

Object.assign(Render2.prototype,{
 _streetInit(){
  const W=this.W;this.zoneM=null;this.schoolBin=new Map();
  if(!W.zebra)return;
  const rec=this.recOf=new Int32Array(W.E).fill(-1);
  for(let i=0;i<this.road_.length;i++){const e=this.road_[i];rec[e]=i;if(W.erev[e]>=0)rec[W.erev[e]]=i}
  // junction arms with a zebra: lane lines end, and the stop line sits, on the far side of the stripes
  for(const c of W.crossings){
   if(c.mid)continue;const i=rec[c.edge],e=this.road_[i],L=this.len[i],s=e===c.edge?c.s:L-c.s,end=W.ea[e]===c.node?0:1;
   this.trim[i*2+end]=(end?L-s:s)+c.depth/2+.9;this.stopL[i*2+end]=1;
  }
  for(const q of W.schools){const k=this._chunk(q.x,q.y);let a=this.schoolBin.get(k);if(!a)this.schoolBin.set(k,a=[]);a.push(q)}
  // tinted road surface and kerb-side outline for every school zone
  const fill=new Buf(4096),edge=new Buf(8192);
  for(let i=0;i<this.road_.length;i++){
   const e=this.road_[i],r=W.erev[e];if(!W.zoneLimit[e]&&!(r>=0&&W.zoneLimit[r]))continue;
   const x0=this.ends[i*4],y0=this.ends[i*4+1],x1=this.ends[i*4+2],y1=this.ends[i*4+3],ux=this.ux[i],uy=this.uy[i],mx=uy,my=-ux,hw=this.hwR[i],L=this.len[i];
   fill.line(x0,y0,0,mx,my,x1,y1,0,mx,my,0,hw,C_.zone,0,L,0);
   // round the ends so bends and corners stay covered
   for(const[x,y]of[[x0,y0],[x1,y1]])for(let k=0;k<10;k++){const p=k*.6283,q=p+.6283;fill.v(x,y,0,0,0,0,C_.zone,0,0);fill.v(x,y,0,Math.cos(p),Math.sin(p),hw,C_.zone,0,0);fill.v(x,y,0,Math.cos(q),Math.sin(q),hw,C_.zone,0,0)}
   const t0=this.trim[i*2],t1=L-this.trim[i*2+1];
   if(t1-t0>2)for(const off of[hw+.3,-hw-.3])edge.line(x0+ux*t0,y0+uy*t0,0,mx,my,x0+ux*t1,y0+uy*t1,0,mx,my,off,.22,C_.zoneLine,0,L,0);
  }
  this.zoneM=fill.n?[this._mesh(fill),this._mesh(edge)]:null;
 },
 _zoneDraw(flat){
  const z=this.cam.z,a=smooth(.22,.5,z)*(this.W.schoolsActive===false?.45:1);
  if(!this.zoneM||a<=0)return;
  flat(a*(this.dark?.26:.27),0);this._once(this.zoneM[0]);
  flat(a*.9,.7);this._all(this.zoneM[1]);
 },
 _zebra(B,P){
  const W=this.W,Z=W.zebra,e=P.e,L=P.len,ux=P.ux,uy=P.uy,nx=uy,ny=-ux,ax=this.ends[P.i*4],ay=this.ends[P.i*4+1],h=W.ez0[e],grow=L/(W.eL[e]||L); // crossings are placed by the engine's distance
  for(let k=Z.start[e];k<Z.start[e+1];k++){
   const s=(Z.s0[k]+Z.s1[k])/2*grow,depth=Z.s1[k]-Z.s0[k];if(s<P.t0*L||s>=P.t1*L)continue;
   const n=Math.floor((P.hw*2-.6+.55)/1.05),first=-(n-1)*1.05/2;
   for(let j=0;j<n;j++){const o=first+j*1.05;B.rect(ax+ux*s+nx*o,ay+uy*s+ny*o,ux,uy,depth/2,.27,C_.mark,h)}
  }
 },
 // "20" or "30" on each lane, read by the driver coming along road k
 _zoneNumbers(B,P){
  const W=this.W,e=P.e,L=P.len,i=P.i;
  for(const k of[e,W.erev[e]]){
   if(k<0||!W.zoneLimit[k])continue;
   const fwd=k===e,along=.27*L,s=fwd?along:L-along;if(s<P.t0*L||s>=P.t1*L)continue;
   if(along-4<this.trim[i*2+(fwd?0:1)]+1||along+4>L-this.trim[i*2+(fwd?1:0)]-1)continue;
   let clash=false;for(let q=W.zebra.start[e];q<W.zebra.start[e+1];q++)if(Math.abs((W.zebra.s0[q]+W.zebra.s1[q])/2-s)<7)clash=true;
   if(clash)continue;
   // along the road, but never upside down on the map, so it can be read
   const n=W.elanes[k],txt=String(Math.round(W.zoneLimit[k]*3.6)),flip=P.ux<-.05||(Math.abs(P.ux)<=.05&&P.uy>0),rx=flip?-P.ux:P.ux,ry=flip?-P.uy:P.uy,upx=ry,upy=-rx;
   const dx=fwd?P.ux:-P.ux,dy=fwd?P.uy:-P.uy,q0=i*4+(fwd?0:2);
   for(let l=0;l<n;l++){
    const off=W.erev[k]<0?(n/2-l-.5)*LW:(n-1-l+.5)*LW; // to the left of travel
    const cx=this.ends[q0]+dx*along+dy*off,cy=this.ends[q0+1]+dy*along-dx*off;
    const at=(x,y)=>[cx+rx*x+upx*y,cy+ry*x+upy*y];
    for(let c=0;c<txt.length;c++)for(const st of DIGITS[txt[c]]||[]){
     const ox=(c-txt.length/2)*2.3+.35;
     for(let q=0;q+3<st.length;q+=2){
      const p=at(ox+st[q]*1.6,(st[q+1]-1)*1.45),r=at(ox+st[q+2]*1.6,(st[q+3]-1)*1.45),sx=r[0]-p[0],sy=r[1]-p[1],ln=Math.hypot(sx,sy)||1;
      B.rect((p[0]+r[0])/2,(p[1]+r[1])/2,sx/ln,sy/ln,ln/2+.17,.2,C_.mark,0);
     }
    }
   }
  }
 },
 _schoolGround(B,c,segMark){
  const ci=c%this.cols,cj=c/this.cols|0;
  for(let j=cj-1;j<=cj+1;j++)for(let i=ci-1;i<=ci+1;i++)for(const q of this.schoolBin.get(j*this.cols+i)||[]){
   const ux=Math.cos(q.rot),uy=Math.sin(q.rot),vx=-uy,vy=ux,w=q.w,h=q.h,r=h/2; // v points to the road
   for(let s=-(w/2-r);;s+=r){const t=Math.min(s,w/2-r);segMark(q.x+ux*t,q.y+uy*t,q.x+ux*t+.01,q.y+uy*t,r*1.25+2);if(s>=w/2-r)break}
   if(j!==cj||i!==ci)continue;
   const P=(u,v)=>[q.x+ux*u+vx*v,q.y+uy*u+vy*v];
   const box=(u,v,hu,hv,col)=>{const p=P(u,v);B.rect(p[0],p[1],ux,uy,hu,hv,col)};
   const ring=(u,v,a,b,t,col)=>{for(let k=0;k<20;k++){const m=k*.31416,n=m+.31416,p=P(u+Math.cos(m)*a,v+Math.sin(m)*b),o=P(u+Math.cos(n)*a,v+Math.sin(n)*b),dx=o[0]-p[0],dy=o[1]-p[1],l=Math.hypot(dx,dy);B.rect((p[0]+o[0])/2,(p[1]+o[1])/2,dx/l,dy/l,l/2+t/2,t/2,col)}};
   const frame=(u,v,hu,hv,col)=>{for(const k of[-1,1]){box(u,v+k*hv,hu,.18,col);box(u+k*hu,v,.18,hv,col)}};
   const gate=w*.3;
   box(gate,h/2+3.2,2.2,3.4,C_.drive);                                  // way in from the road
   box(0,0,w/2+.7,h/2+.7,C_.edge);box(0,0,w/2,h/2,C_.yard);box(gate,h/2,2.2,1,C_.yard);box(gate,h*.12,2,h*.38,C_.drive);
   // building: a long wing at the back and two short ones
   const wing=(u,v,hu,hv)=>{box(u+.9,v+.9,hu,hv,C_.edge);box(u,v,hu,hv,C_.roof);const long=hu>hv;box(u,v+(long?-hv/2:0),long?hu-.5:hu*.5,long?hv/2-.4:hv-.5,long?C_.roof2:C_.roof2)};
   const back=-h/2+h*.17+1.5;
   wing(0,back,w*.43,h*.14);
   wing(-w*.36,back+h*.29,w*.07,h*.15);wing(w*.36,back+h*.29,w*.07,h*.15);
   // playground towards the road
   const pu=-w*.14,pv=h*.22,pw=w*(q.big?.3:.27),ph=h*.21;
   box(pu,pv,pw,ph,C_.pitch);
   if(q.big){ring(pu,pv,pw*.86,ph*.82,1.6,C_.court);ring(pu,pv,pw*.86,ph*.82,.25,C_.mark);box(pu,pv,.15,ph*.5,C_.mark)}
   else{frame(pu,pv,pw-1,ph-1,C_.mark);box(pu,pv,.15,ph-1,C_.mark);ring(pu,pv,ph*.3,ph*.3,.3,C_.mark)}
   if(q.big){const cu=w*.36,cv=h*.31;box(cu,cv,w*.09,h*.14,C_.court);frame(cu,cv,w*.09-.8,h*.14-.8,C_.mark);box(cu,cv,w*.09-.8,.15,C_.mark)}
   for(let u=-w/2+3;u<w/2-2;u+=7){if(Math.abs(u-gate)<5)continue;const p=P(u,h/2-2.2),pts=[];for(let a=0;a<7;a++)pts.push([p[0]+Math.cos(a*.898)*1.6,p[1]+Math.sin(a*.898)*1.6]);B.poly(pts,0,C_.tree)}
  }
 },
 _schoolLabels(S,on,claim,halo){
  const W=this.W,g=this.g,z=this.cam.z,C=this.colors;
  if(!W.schools||z<=.3)return;
  let n=0;
  for(const q of W.schools){
   if(n>=30)break;if(!q.big&&z<.6)continue;
   const p=S(q.x,q.y);if(!on(p,20))continue;
   const r=z<.8?7:10;
   if(!claim(p.x-r,p.y-r,p.x+r,p.y+r))continue;n++;
   g.fillStyle='#f4b21c';g.strokeStyle=this.dark?'#141a17':'#fff';g.lineWidth=2;g.beginPath();g.roundRect(p.x-r,p.y-r,r*2,r*2,r*.45);g.fill();g.stroke();
   const k=r/10;g.fillStyle='#2a1c05';g.beginPath(); // school house with a flag
   for(const[x,y,first]of[[-6,6,1],[-6,-1],[0,-5],[6,-1],[6,6],[1.6,6],[1.6,2],[-1.6,2],[-1.6,6]])g[first?'moveTo':'lineTo'](p.x+x*k,p.y+y*k);
   g.closePath();g.fill();g.fillRect(p.x-.6*k,p.y-9*k,1.2*k,4.5*k);g.fillRect(p.x,p.y-9*k,4*k,2.4*k);
   if(z<(q.big?.6:.9))continue;
   const font=q.big?'700 13px':'600 12px';g.font=font+' Overpass, "Segoe UI", system-ui, sans-serif';
   const tw=g.measureText(q.name).width/2+3,y=p.y+r+10;
   if(claim(p.x-tw,y-8,p.x+tw,y+8))halo(q.name,p.x,y,font,C.ink);
  }
 }
});
const laneMarks=Render2.prototype._marks;
Render2.prototype._marks=function(B,P){
 const W=this.W,Z=W.zebra;if(!Z)return laneMarks.call(this,B,P);
 const e=P.e,L=P.len,cuts=[];
 for(let k=Z.start[e];k<Z.start[e+1];k++)if(Z.mid[k])cuts.push([(Z.s0[k]-.8)/L,(Z.s1[k]+.8)/L]);
 // lane lines stop short of a mid-road zebra
 let t=P.t0;
 const part=(u,v)=>{
  if(v-u<.002)return;
  const f=x=>(x-P.t0)/(P.t1-P.t0),a=f(u),b=f(v),nx=P.uy,ny=-P.ux;
  laneMarks.call(this,B,{i:P.i,e,len:L,hw:P.hw,ux:P.ux,uy:P.uy,t0:u,t1:v,
   x0:P.x0+(P.x1-P.x0)*a,y0:P.y0+(P.y1-P.y0)*a,h0:P.h0+(P.h1-P.h0)*a,x1:P.x0+(P.x1-P.x0)*b,y1:P.y0+(P.y1-P.y0)*b,h1:P.h0+(P.h1-P.h0)*b,
   m0x:u===P.t0?P.m0x:nx,m0y:u===P.t0?P.m0y:ny,m1x:v===P.t1?P.m1x:nx,m1y:v===P.t1?P.m1y:ny});
 };
 for(const[a,b]of cuts){if(b<=t||a>=P.t1)continue;part(t,Math.min(a,P.t1));t=Math.max(t,b)}
 if(t===P.t0)laneMarks.call(this,B,P);else part(t,P.t1);
 this._zebra(B,P);this._zoneNumbers(B,P);
};
if(typeof window!=='undefined')window.Render2=Render2;
if(typeof module!=='undefined')module.exports=Render2;
})();
