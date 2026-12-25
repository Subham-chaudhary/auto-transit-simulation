# Turns an OpenStreetMap export (Overpass JSON) into a compact city file for the traffic lab.
#   python3 osm2city.py <osm.json> <out.json> <lat0> <lon0>
# Real shapes, positions, names, one-way rules, lanes and flyovers. Changes, all needed by the driving engine:
#  - private roads, driveways and parking aisles are left out, and anything that cannot be reached
#  - the two sides of a divided road share a middle line and keep their real distance from it (off), so junctions line up
#  - junction points closer together than a vehicle needs are joined into one junction
#  - bends keep within 1.5 m of the real line
import json,math,sys,collections
src,out,LAT0,LON0=sys.argv[1],sys.argv[2],float(sys.argv[3]),float(sys.argv[4])
KX=111320*math.cos(math.radians(LAT0));KY=110574
D=json.load(open(src))['elements']
P={e['id']:((e['lon']-LON0)*KX,-(e['lat']-LAT0)*KY) for e in D if e['type']=='node'}
TIER={'trunk':5,'motorway':5,'primary':2,'secondary':2,'tertiary':1,'unclassified':0,'residential':0,'living_street':0,'service':0,'trunk_link':6,'motorway_link':6,'primary_link':6,'secondary_link':6,'tertiary_link':6}
SPEED={'trunk':60,'motorway':80,'primary':50,'secondary':45,'tertiary':40,'unclassified':30,'residential':25,'living_street':20,'service':20}
ways=[]
for e in D:
    if e['type']!='way':continue
    t=e.get('tags',{});h=t.get('highway')
    if h not in TIER or t.get('access') in('private','no') or t.get('motor_vehicle') in('no','private') or t.get('service') in('driveway','parking_aisle','emergency_access') or t.get('area')=='yes':continue
    n=[i for k,i in enumerate(e['nodes']) if i in P and (k==0 or i!=e['nodes'][k-1])]
    if len(n)<2:continue
    ow=t.get('oneway') in('yes','1','true') or t.get('junction') in('roundabout','circular')
    if t.get('oneway')=='-1':n.reverse();ow=True
    try:l=int(float(t['lanes']))
    except Exception:l=0
    tier=TIER[h]
    if ow:lanes=l or(2 if tier in(5,2) else 1)
    else:lanes=max(1,round(l/2)) if l else(2 if tier==5 else 1)
    try:v=int(t['maxspeed'].split()[0])
    except Exception:v=SPEED.get(h.replace('_link',''),30) if '_link' not in h else 35
    try:ly=int(t.get('layer','1' if t.get('bridge')=='yes' else '0'))
    except Exception:ly=0
    ways.append(dict(id=e['id'],n=n,ow=ow,lanes=min(4,lanes),tier=tier,v=v,name=t.get('name:en') or t.get('name') or t.get('ref') or '',br=t.get('bridge') in('yes','viaduct'),tun=t.get('tunnel')=='yes' or ly<0,layer=ly,h=h,ring=t.get('junction') in('roundabout','circular')))
print('ways',len(ways))
def sub(a,b):return(a[0]-b[0],a[1]-b[1])
def hyp(a,b):return math.hypot(a[0]-b[0],a[1]-b[1])
# ---- 1. the two sides of a divided road: how far is the other side, to the right?
CELL=60;grid=collections.defaultdict(list)
def cells(a,b,m):
    for i in range(int((min(a[0],b[0])-m)//CELL),int((max(a[0],b[0])+m)//CELL)+1):
        for j in range(int((min(a[1],b[1])-m)//CELL),int((max(a[1],b[1])+m)//CELL)+1):yield i,j
duals=[w for w in ways if w['ow'] and not w['ring'] and w['tier'] in(1,2,5)]
for w in duals:
    for a,b in zip(w['n'],w['n'][1:]):
        for c in cells(P[a],P[b],0):grid[c].append((a,b,w))
def other(p,d,w): # distance to the opposite side, on the right of direction d
    best=None;r=(-d[1],d[0]) # y points down: right of travel
    for i,j in cells(p,p,36):
        for a,b,o in grid.get((i,j),()):
            if o is w or o['br']!=w['br'] and abs(o['layer']-w['layer'])>0:continue
            A,B=P[a],P[b];L=hyp(A,B)
            if L<.5:continue
            u=((B[0]-A[0])/L,(B[1]-A[1])/L)
            if u[0]*d[0]+u[1]*d[1]>-.86:continue
            s=(p[0]-A[0])*u[0]+(p[1]-A[1])*u[1]
            if s<-6 or s>L+6:continue
            s=max(0,min(L,s));q=(A[0]+u[0]*s,A[1]+u[1]*s);v=sub(q,p);side=v[0]*r[0]+v[1]*r[1]
            if 3<side<34 and abs(v[0]*d[0]+v[1]*d[1])<9 and(best is None or side<best):best=side
    return best
shift=collections.defaultdict(list);offat={}
for w in duals:
    pts=[P[i] for i in w['n']];of=[]
    for k,p in enumerate(pts):
        a=pts[max(0,k-1)];b=pts[min(len(pts)-1,k+1)];L=hyp(a,b) or 1;d=((b[0]-a[0])/L,(b[1]-a[1])/L)
        s=other(p,d,w);of.append((s/2 if s else None,d))
    # short holes take the value of their neighbours
    val=[o for o,_ in of]
    for k in range(len(val)):
        if val[k] is None:
            l=next((val[j] for j in range(k-1,-1,-1) if val[j] is not None and hyp(pts[j],pts[k])<70),None);r_=next((of[j][0] for j in range(k+1,len(val)) if of[j][0] is not None and hyp(pts[j],pts[k])<70),None)
            if l is not None and r_ is not None:val[k]=(l+r_)/2
    for k,i in enumerate(w['n']):
        o=val[k] or 0;d=of[k][1];offat[(w['id'],i)]=o
        if o:shift[i].append((o,d))
Q=dict(P)
for i,l in shift.items():
    groups=[]
    for o,d in l:
        for g in groups:
            if abs(g[0][1][0]*d[0]+g[0][1][1]*d[1])>.8:g.append((o,d));break
        else:groups.append([(o,d)])
    x,y=P[i]
    for g in groups:x+=sum(-d[1]*o for o,d in g)/len(g);y+=sum(d[0]*o for o,d in g)/len(g)
    Q[i]=(x,y)
print('divided road points moved to the middle line',len(shift))
# ---- 2. heights: bridges rise 6 m over a ramp
Z={}
bw=[w for w in ways if (w['br'] or w['tun'])];use=collections.Counter()
for w in ways:
    if not(w['br'] or w['tun']):
        for i in w['n']:use[i]+=1
adj=collections.defaultdict(list);extra=0;nid=-1
for w in bw:
    n=[w['n'][0]] # long straight decks get points for the ramp
    for a,b in zip(w['n'],w['n'][1:]):
        L=hyp(Q[a],Q[b]);k=int(L//30)
        for q in range(1,k+1):
            f=q/(k+1);Q[nid]=(Q[a][0]+(Q[b][0]-Q[a][0])*f,Q[a][1]+(Q[b][1]-Q[a][1])*f);offat[(w['id'],nid)]=offat.get((w['id'],a),0)*(1-f)+offat.get((w['id'],b),0)*f;n.append(nid);nid-=1
        n.append(b)
    w['n']=n
    for a,b in zip(n,n[1:]):L=hyp(Q[a],Q[b]);adj[a].append((b,L,w));adj[b].append((a,L,w))
import heapq
dist={};h=[]
for i in adj:
    if use[i] or len(adj[i])==1:dist[i]=0;h.append((0,i))
heapq.heapify(h)
while h:
    d,u=heapq.heappop(h)
    if d>dist[u]:continue
    for v,L,_ in adj[u]:
        if d+L<dist.get(v,1e9):dist[v]=d+L;heapq.heappush(h,(d+L,v))
comp={}
for i in adj:
    if i in comp:continue
    st=[i];mem=[];comp[i]=i
    while st:
        u=st.pop();mem.append(u)
        for v,_,_ in adj[u]:
            if v not in comp:comp[v]=i;st.append(v)
    top=max(dist.get(m,0) for m in mem)
    if top<22:continue # culverts and small bridges stay level
    ramp=max(18,min(70,top*.6))
    for m in mem:
        w=adj[m][0][2];H=-5 if w['tun'] and not w['br'] else 6*max(1,min(2,max(o[2]['layer'] for o in adj[m])))
        Z[m]=H*min(1,dist.get(m,0)/ramp)
# ---- 3. links between junctions
cnt=collections.Counter()
for w in ways:
    for k,i in enumerate(w['n']):cnt[i]+=1 if 0<k<len(w['n'])-1 else 1
ends=collections.Counter(i for w in ways for i in(w['n'][0],w['n'][-1]))
nb=collections.defaultdict(set);kinds=collections.defaultdict(set)
for w in ways:
    key=(w['tier'],w['ow'],w['lanes'],w['name'],w['v'])
    for a,b in zip(w['n'],w['n'][1:]):nb[a].add(b);nb[b].add(a)
    for i in w['n']:kinds[i].add(key)
isJ=lambda i:len(nb[i])!=2
links=[]
for w in ways:
    cur=[w['n'][0]]
    for i in w['n'][1:]:
        cur.append(i)
        if isJ(i) or i==w['n'][-1]:
            if len(cur)>1:links.append([cur,w])
            cur=[i]
def plen(n):return sum(hyp(Q[a],Q[b]) for a,b in zip(n,n[1:]))
# join junction points that are too close together
par={}
def find(i):
    while par.get(i,i)!=i:par[i]=par.get(par[i],par[i]);i=par[i]
    return i
def union(a,b):
    a,b=find(a),find(b)
    if a!=b:par[b]=a
big={i:max(1 if k[0] in(1,2,5,6) else 0 for k in kinds[i]) for i in kinds}
J=[i for i in nb if isJ(i) or ends[i]]
Jr=[i for i in J if isJ(i)]
for n,w in links:
    a,b=n[0],n[-1]
    if a==b or not(isJ(a) and isJ(b)) or abs(Z.get(a,0)-Z.get(b,0))>1 or Z.get(a,0)>1:continue
    need=30 if big[a] and big[b] and w['tier']>0 else 22 if big[a] or big[b] else 15
    if plen(n)<need:union(a,b)
jg=collections.defaultdict(list)
for i in Jr:jg[(int(Q[i][0]//20),int(Q[i][1]//20))].append(i)
for i in Jr:
    if not shift.get(i):continue
    x,y=Q[i]
    for dx in(-1,0,1):
        for dy in(-1,0,1):
            for j in jg.get((int(x//20)+dx,int(y//20)+dy),()):
                if j!=i and shift.get(j) and hyp(Q[i],Q[j])<11 and abs(Z.get(i,0))+abs(Z.get(j,0))<1:union(i,j)
grp=collections.defaultdict(list)
for i in J:grp[find(i)].append(i)
pos={};hz={}
for r,m in grp.items():
    wt=[3 if big[i] else 1 for i in m];s=sum(wt);pos[r]=(sum(Q[i][0]*q for i,q in zip(m,wt))/s,sum(Q[i][1]*q for i,q in zip(m,wt))/s);hz[r]=sum(Z.get(i,0) for i in m)/len(m)
print('junction points',len(Jr),'groups',sum(len(m)>1 for m in grp.values()))
# ---- 4. polylines, simplified, in pieces of at least 13 m
def simp(pts,tol):
    if len(pts)<3:return[0,len(pts)-1]
    keep={0,len(pts)-1};st=[(0,len(pts)-1)]
    while st:
        i,j=st.pop();a,b=pts[i],pts[j];L=hyp(a,b) or 1e-9;bm=0;bi=-1
        for k in range(i+1,j):
            d=abs((pts[k][0]-a[0])*(b[1]-a[1])-(pts[k][1]-a[1])*(b[0]-a[0]))/L if L>.01 else hyp(a,pts[k])
            if d>bm:bm,bi=d,k
        if bm>tol:keep.add(bi);st+=[(i,bi),(bi,j)]
    return sorted(keep)
nodes=[];nidx={}
def node(key,p,z):
    if key not in nidx:nidx[key]=len(nodes);nodes.append((p[0],p[1],z))
    return nidx[key]
E=[];names=[];nm={}
for n,w in links:
    a,b=find(n[0]),find(n[-1])
    pts=[pos.get(a,Q[n[0]])]+[Q[i] for i in n[1:-1]]+[pos.get(b,Q[n[-1]])];zs=[hz.get(a,0)]+[Z.get(i,0) for i in n[1:-1]]+[hz.get(b,0)];of=[offat.get((w['id'],i),0) for i in n]
    L=sum(hyp(p,q) for p,q in zip(pts,pts[1:]))
    if a==b and L<90:continue
    k=simp(pts,1.5)
    zk={i for i in range(1,len(pts)-1) if abs(zs[i]-(zs[i-1]+zs[i+1])/2)>.4};k=sorted(set(k)|zk)
    mn=13
    kk=[0]
    for i in k[1:-1]:
        if hyp(pts[kk[-1]],pts[i])>=mn and hyp(pts[i],pts[-1])>=mn:kk.append(i)
    if a==b and len(kk)<3:kk=[0]+[len(pts)//3,2*len(pts)//3]
    kk.append(len(pts)-1);kk=sorted(set(kk))
    ids=[node(('j',a),pts[0],zs[0])]+[node(('p',id(w),n[i]),pts[i],zs[i]) for i in kk[1:-1]]+[node(('j',b),pts[-1],zs[-1])]
    nmi=-1
    if w['name']:
        if w['name'] not in nm:nm[w['name']]=len(names);names.append(w['name'])
        nmi=nm[w['name']]
    for q in range(len(ids)-1):
        if ids[q]==ids[q+1]:continue
        E.append([ids[q],ids[q+1],w['tier'],1 if w['ow'] else 0,w['lanes'],w['v'],nmi,round(of[kk[q]],1),round(of[kk[q+1]],1)])
# the same pair of points joined twice by a two-way road: keep the bigger road
best={}
for r in E:
    key=(min(r[0],r[1]),max(r[0],r[1])) if not r[3] else(r[0],r[1],'o')
    if key not in best or (r[2],r[4])>(best[key][2],best[key][4]):best[key]=r
E=list(best.values())
for k,r in list(best.items()):
    if len(k)==3 and (min(r[0],r[1]),max(r[0],r[1])) in best:E.remove(r)
# pieces that are still too short disappear into one point
for _ in range(12):
    par2=list(range(len(nodes)))
    def f2(i):
        while par2[i]!=i:par2[i]=par2[par2[i]];i=par2[i]
        return i
    n_=0;touched=set()
    for r in sorted(E,key=lambda r:hyp(nodes[r[0]],nodes[r[1]])):
        L=hyp(nodes[r[0]],nodes[r[1]])
        if L>=13:break
        a,b=f2(r[0]),f2(r[1])
        if a==b or a in touched or b in touched:continue
        touched|={a,b};par2[b]=a;w1,w2=nodes[a],nodes[b];z=0 if abs(w1[2])<1 or abs(w2[2])<1 else (w1[2]+w2[2])/2;nodes[a]=((w1[0]+w2[0])/2,(w1[1]+w2[1])/2,z);n_+=1
    if not n_:break
    G={}
    for r in E:
        r=[f2(r[0]),f2(r[1])]+r[2:]
        if r[0]==r[1]:continue
        key=(min(r[0],r[1]),max(r[0],r[1])) if not r[3] else(r[0],r[1],'o')
        if key not in G or (r[2],r[4])>(G[key][2],G[key][4]):G[key]=r
    E=[r for k,r in G.items() if not(len(k)==3 and (min(r[0],r[1]),max(r[0],r[1])) in G)]
# two real crossings with less room between them than one vehicle needs to wait are one crossing
wide=lambda r,i:r[4]*1.75+abs(r[7] if r[0]==i else r[8]) if r[3] else r[4]*3.5
for _ in range(10):
    nbr=collections.defaultdict(set);sb=collections.defaultdict(float)
    for r in E:
        nbr[r[0]].add(r[1]);nbr[r[1]].add(r[0])
        for i in r[:2]:sb[i]=max(sb[i],wide(r,i)+1)
    par2=list(range(len(nodes)));touched=set();n_=0
    for r in sorted(E,key=lambda r:hyp(nodes[r[0]],nodes[r[1]])):
        a,b=r[:2];L=hyp(nodes[a],nodes[b])
        if L>=38:break
        if len(nbr[a])<3 or len(nbr[b])<3 or nodes[a][2]>.5 or nodes[b][2]>.5 or nodes[a][2]<-.5 or nodes[b][2]<-.5 or a in touched or b in touched or L>=min(38,sb[a]+sb[b]+8):continue
        touched|={a,b};par2[b]=a;wa,wb=sb[a]**2,sb[b]**2;nodes[a]=tuple((nodes[a][q]*wa+nodes[b][q]*wb)/(wa+wb) for q in(0,1))+(0,);n_+=1
    if not n_:break
    G={}
    for r in E:
        r=[par2[r[0]],par2[r[1]]]+r[2:]
        if r[0]==r[1]:continue
        key=(min(r[0],r[1]),max(r[0],r[1])) if not r[3] else(r[0],r[1],'o')
        if key not in G or (r[2],r[4])>(G[key][2],G[key][4]):G[key]=r
    E=[r for k,r in G.items() if not(len(k)==3 and (min(r[0],r[1]),max(r[0],r[1])) in G)]
    print('crossings joined',n_)
# ---- main roads that leave the map: both sides of the road meet in one exit point, so that traffic can come and go
gates=[];deg=collections.Counter()
for r in E:deg[r[0]]+=1;deg[r[1]]+=1
tips=[(i,r) for r in E if r[2] in(1,2,5) for i in r[:2] if deg[i]==1 and hyp(nodes[i],(0,0))>8000]
done=set()
for i,r in sorted(tips,key=lambda q:-q[1][2]):
    if i in done:continue
    g=[j for j,q in tips if j not in done and hyp(nodes[i],nodes[j])<(1100 if r[2]==5 and q[2]==5 else 130) and(q[2]==r[2] or q[3])];done|=set(g)
    if len(g)==1 and r[3]:continue
    x=sum(nodes[j][0] for j in g)/len(g);y=sum(nodes[j][1] for j in g)/len(g);d=math.hypot(x,y)
    if len(g)>1:
        k=len(nodes);nodes.append((x+x/d*60,y+y/d*60,0))
        for j in g:
            q=next(q for q in E if j in q[:2]);
            if q[3]:E.append(([j,k] if q[1]==j else [k,j])+[q[2],1,q[4],q[5],q[6],q[8],0] if q[1]==j else [k,j,q[2],1,q[4],q[5],q[6],0,q[7]])
            else:E.append([j,k]+q[2:7]+[0,0])
    else:k=g[0]
    gates.append(dict(node=k,tier=r[2],lanes=r[4],name=names[r[6]] if r[6]>=0 else ''))
# ---- 5. only what can be reached and left again
def scc(N,E):
    o=[[] for _ in range(N)];inn=[[] for _ in range(N)]
    for r in E:
        o[r[0]].append(r[1]);inn[r[1]].append(r[0])
        if not r[3]:o[r[1]].append(r[0]);inn[r[0]].append(r[1])
    start=max(range(N),key=lambda i:len(o[i])+len(inn[i]))
    def reach(s,g):
        see={s};st=[s]
        while st:
            u=st.pop()
            for v in g[u]:
                if v not in see:see.add(v);st.append(v)
        return see
    best=set()
    import random;random.seed(1)
    for s in[start]+[random.randrange(N) for _ in range(6)]:
        k=reach(s,o)&reach(s,inn)
        if len(k)>len(best):best=k
    return best
json.dump(dict(nodes=nodes,edges=E),open('/tmp/bb_raw.json','w'))
keep=scc(len(nodes),E);before=sum(hyp(nodes[r[0]],nodes[r[1]]) for r in E)
E=[r for r in E if r[0] in keep and r[1] in keep]
# short dead ends are only driveways
while True:
    dg=collections.Counter()
    for r in E:dg[r[0]]+=1;dg[r[1]]+=1
    F=[r for r in E if not((dg[r[0]]==1 or dg[r[1]]==1) and hyp(nodes[r[0]],nodes[r[1]])<24)]
    if len(F)==len(E):break
    E=F
# a divided road whose two sides meet at the edge of the map is an exit as well
inc=collections.defaultdict(list)
for r in E:inc[r[0]].append(r);inc[r[1]].append(r)
for i,l in inc.items():
    if len(l)==2 and l[0][3] and l[1][3] and l[0][2]>=2 and hyp(nodes[i],(0,0))>8000:
        q=[nodes[r[1] if r[0]==i else r[0]] for r in l];u=[((p[0]-nodes[i][0]),(p[1]-nodes[i][1])) for p in q];c=(u[0][0]*u[1][0]+u[0][1]*u[1][1])/(math.hypot(*u[0])*math.hypot(*u[1]))
        if c>.8 and all(g['node']!=i for g in gates):gates.append(dict(node=i,tier=l[0][2],lanes=l[0][4],name=names[l[0][6]] if l[0][6]>=0 else ''))
gates=[g for g in gates if any(g['node'] in r[:2] for r in E)]
ids=sorted({i for r in E for i in r[:2]});m={o:i for i,o in enumerate(ids)}
nodes=[nodes[i] for i in ids];E=[[m[r[0]],m[r[1]]]+r[2:] for r in E]
for g in gates:g['node']=m[g['node']];print('exit',g,[round(v) for v in nodes[g['node']][:2]],'lat',round(LAT0-nodes[g['node']][1]/KY,4),'lon',round(LON0+nodes[g['node']][0]/KX,4))
L=[hyp(nodes[r[0]],nodes[r[1]]) for r in E]
print('nodes',len(nodes),'roads',len(E),'directed',sum(1 if r[3] else 2 for r in E),'km',round(sum(L)/1000),'of',round(before/1000),'shortest',round(min(L),1),'under 13 m',sum(l<13 for l in L),'under 20',sum(l<20 for l in L))
used=sorted({r[6] for r in E if r[6]>=0});mm={o:i for i,o in enumerate(used)};mm[-1]=-1
for r in E:r[6]=mm[r[6]]
json.dump(dict(lat0=LAT0,lon0=LON0,kx=KX,ky=KY,names=[names[i] for i in used],gates=gates,nodes=[[round(x,1),round(y,1),round(z,1)] for x,y,z in nodes],edges=E),open(out,'w'),separators=(',',':'),ensure_ascii=False)
