p='/home/claude/lab/v4/micro2.js';s=open(p).read()
def r(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a[:60]);s=s.replace(a,b)
# 1 a vehicle entering a road shorter than itself starts behind the line of the junction ahead
r("this.put(car,k,best,K.len+1,v);return true}","const far=this.V.nodes[e.b],s0=far.deg>2&&!far.kind?Math.min(K.len+1,Math.max(.3,e.L-far.sb-1)):Math.min(K.len+1,Math.max(.3,e.L-1));this.put(car,k,best,s0,s0<K.len+1?Math.min(v,1.5):v);return true}")
# 2 real contact between bodies
r(" pos(c){"," // the body of a vehicle as points from its front to its back, along the road it came by\n body(c){const E=this.W.edges,o=[],L=Math.max(0,c.k.len-c.k.w/2);for(let b=c.k.w/2;;b+=Math.max(.5,c.k.w/2)){const d=Math.min(b,L),x=c.s-d,k=c.r[c.i-1];if(x<0&&k!==undefined&&E[k].b===E[c.e].a){const p=E[k];o.push(this.pos({...c,e:k,s:Math.max(0,p.L+x),lat:Math.min(c.lat,p.lanes-1)}))}else if(x>=0)o.push(this.pos({...c,s:x}));if(b>=L)break}return o}\n touch(a,b){const r=(a.k.w+b.k.w)/2,B=this.body(b);return this.body(a).some(p=>B.some(q=>Math.abs(p.h-q.h)<3&&(p.x-q.x)**2+(p.y-q.y)**2<r*r))}\n pos(c){")
i=s.index("  this.risks=this.risks.filter(");j=s.index("return false}return true});",i)
old=s[i:j];print(old[-420:])
r(old,old.replace("k.a.v+k.b.v>2)","k.a.v+k.b.v>2&&this.touch(k.a,k.b))").replace("((k.a.k.w+k.b.k.w)/2+1)**2","((k.a.k.w+k.b.k.w)/2+k.a.k.len+k.b.k.len)**2"))
# 3 changing lane needs room to brake (3 m/s2), for people and network alike
r("const ok=fg>3+c.v*.5+Math.max(0,c.v-(F?F.v:0))*1.5&&bg>3+(B?B.v*.5+Math.max(0,B.v-c.v)*2:0);",
"const room=(v,u)=>v>u?(v*v-u*u)/6:0,ok=fg>3+c.v*.5+Math.max(0,c.v-(F?F.v:0))*1.5&&(!F||fg>3+room(c.v,F.v))&&bg>3+(B?B.v*.5+Math.max(0,B.v-c.v)*2:0)&&(!B||bg>3+room(B.v,c.v));")
open(p,'w').write(s)
