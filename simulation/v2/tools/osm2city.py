# Turns an OpenStreetMap export (Overpass JSON) into a compact city file for the traffic lab.
#   python3 osm2city.py <osm.json> <out.json> <lat0> <lon0>
# Real shapes, positions, names, one-way rules, lanes and flyovers. Changes, all needed by the driving engine:
#  - private roads, driveways and parking aisles are left out, and anything that cannot be reached
#  - the two sides of a divided road share a middle line and keep their real distance from it (off), so junctions line up
#  - junction points closer together than a vehicle needs are joined into one junction
#  - highways (trunk) keep each side as its own road: no openings in the middle, so no U-turns; on and off by slip roads on the left only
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
    if ow:lanes=l or(3 if t.get('ref')=='NH16' and tier==5 else 2 if tier in(5,2) else 1)
    else:lanes=max(1,round(l/2)) if l else(2 if tier==5 else 1)
    try:v=int(t['maxspeed'].split()[0])
    except Exception:v=SPEED.get(h.replace('_link',''),30) if '_link' not in h else 35
    try:ly=int(t.get('layer','1' if t.get('bridge')=='yes' else '0'))
    except Exception:ly=0
    ways.append(dict(id=e['id'],n=n,ow=ow,lanes=min(4,lanes),tier=tier,v=v,name=t.get('name:en') or t.get('name') or t.get('ref') or '',br=t.get('bridge') in('yes','viaduct'),tun=t.get('tunnel')=='yes' or ly<0,layer=ly,h=h,ring=t.get('junction') in('roundabout','circular')))
print('ways',len(ways))
def sub(a,b):return(a[0]-b[0],a[1]-b[1])
def hyp(a,b):return math.hypot(a[0]-b[0],a[1]-b[1])
# ---- 0. highways: no way across the middle, and short links to the service road become slip roads
TK=[w for w in ways if w['tier']==5 and w['ow']]
tdir={}                                     # highway point -> direction of travel
for w in TK:
    n=w['n']
    for k,i in enumerate(n):
        a,b=P[n[max(0,k-1)]],P[n[min(len(n)-1,k+1)]];L=hyp(a,b) or 1;d=((b[0]-a[0])/L,(b[1]-a[1])/L)
        if i in tdir:e=tdir[i];d=(d[0]+e[0],d[1]+e[1]);L=math.hypot(*d) or 1;d=(d[0]/L,d[1]/L)
        tdir[i]=d
tseg=collections.defaultdict(list)
def tcells(a,b,m,c=60):
    for i in range(int((min(a[0],b[0])-m)//c),int((max(a[0],b[0])+m)//c)+1):
        for j in range(int((min(a[1],b[1])-m)//c),int((max(a[1],b[1])+m)//c)+1):yield i,j
for w in TK:
    for a,b in zip(w['n'],w['n'][1:]):
        for c in tcells(P[a],P[b],0):tseg[c].append((P[a],P[b]))
def segd(p,a,b):
    L2=(b[0]-a[0])**2+(b[1]-a[1])**2 or 1;f=max(0,min(1,((p[0]-a[0])*(b[0]-a[0])+(p[1]-a[1])*(b[1]-a[1]))/L2));return math.hypot(p[0]-a[0]-f*(b[0]-a[0]),p[1]-a[1]-f*(b[1]-a[1]))
def across(p,d,R=45): # the other side of the highway, to the right of travel
    r=(-d[1],d[0]);best=None
    for c in tcells(p,p,R):
        for a,b in tseg.get(c,()):
            L=hyp(a,b) or 1
            if ((b[0]-a[0])*d[0]+(b[1]-a[1])*d[1])/L>-.7:continue
            q=segd(p,a,b);m=((a[0]+b[0])/2-p[0],(a[1]+b[1])/2-p[1])
            if q<R and (a[0]-p[0])*r[0]+(a[1]-p[1])*r[1]>2 and(best is None or q<best):best=q
    return best
def split(w,keep): # keep: list of (from,to) index ranges
    out=[]
    for a,b in keep:
        if b>a:v=dict(w);v['n']=w['n'][a:b+1];v['id']=(w['id'],a);out.append(v)
    return out
under=set();copy={}                          # a street that crosses a highway on the level goes under it instead, on its own points
for w in ways:
    if w['tier'] in(5,6) or w['br'] or w['tun']:continue
    for a,b in zip(w['n'],w['n'][1:]):
        if a in tdir and b in tdir and tdir[a][0]*tdir[b][0]+tdir[a][1]*tdir[b][1]<-.3:under|={a,b}
for q,i in enumerate(sorted(under)):
    copy[i]=-2*10**9-q;P[copy[i]]=P[i]
if under:
    for w in ways:
        if w['tier']!=5 and w['h']!='trunk_link':w['n']=[copy.get(i,i) for i in w['n']]
print('streets taken under a highway at',[(round(LAT0-P[i][1]/KY,5),round(LON0+P[i][0]/KX,5)) for i in under])
cutn=0;new=[]
for w in ways:
    if w['tier']==5 and w['ow'] or not any(i in tdir for i in w['n']):new.append(w);continue
    n=w['n'];bad=set()
    for k,i in enumerate(n):
        if i not in tdir:continue
        d=tdir[i];r=(-d[1],d[0])
        for j,sgm in((k-1,k-1),(k+1,k)):
            if 0<=j<len(n):
                v=sub(P[n[j]],P[i]);L=math.hypot(*v) or 1
                if n[j] in tdir and tdir[n[j]][0]*d[0]+tdir[n[j]][1]*d[1]<-.3 or (v[0]*r[0]+v[1]*r[1])/L>.17 and across(P[i],d):bad.add(sgm)
    cutn+=len(bad)
    # a road never passes through a highway point: it ends there
    cur=0;kp=[]
    for q in range(len(n)-1):
        if q in bad:kp.append((cur,q));cur=q+1
        elif n[q+1] in tdir:kp.append((cur,q+1));cur=q+1
    kp.append((cur,len(n)-1));new+=split(w,kp)
ways=new;print('openings in the middle of highways closed',cutn)
# where each point lies on its road, to find a place further along
def walk(i,dist_,skip,pick): # from point i along one-way roads of the same kind, dist_ metres (negative = against travel); returns a point, added if needed
    left=abs(dist_);u=i
    for _ in range(60):
        c=None
        for w in at[u]:
            if not pick(w):continue
            k=w['n'].index(u);j=k+(1 if dist_>0 else -1)
            if 0<=j<len(w['n']):c=(w,k,j);break
        if not c:return None
        w,k,j=c;v=w['n'][j];L=hyp(P[u],P[v])
        if L>=left-6 and L<=left+6:return v
        if L>left:
            global nnew
            nnew-=1;f=left/L;P[nnew]=(P[u][0]+(P[v][0]-P[u][0])*f,P[u][1]+(P[v][1]-P[u][1])*f);w['n'].insert(max(k,j),nnew);at[nnew].append(w)
            if w['tier']==5:tdir[nnew]=tdir[u]
            return nnew
        left-=L;u=v
    return None
nnew=-10**9;at=collections.defaultdict(list)
for w in ways:
    for i in w['n']:at[i].append(w)
def way_dir(w,i):
    n=w['n'];k=n.index(i);a,b=P[n[max(0,k-1)]],P[n[min(len(n)-1,k+1)]];L=hyp(a,b) or 1;return((b[0]-a[0])/L,(b[1]-a[1])/L)
slips=0;drop=set()
for w in list(ways):
    if w['tier']==5 or w['br'] or w['tun']:continue
    a,b=w['n'][0],w['n'][-1];L=sum(hyp(P[p],P[q]) for p,q in zip(w['n'],w['n'][1:]))
    if L>38 or (a in tdir)==(b in tdir):continue
    t,o=(a,b) if a in tdir else(b,a);d=tdir[t]
    sv=[x for x in at[o] if x is not w and x['tier']!=5 and x['ow'] and way_dir(x,o)[0]*d[0]+way_dir(x,o)[1]*d[1]>.8]
    if not sv:continue
    drop.add(id(w));isS=lambda x:x['ow'] and x['tier'] not in(5,6)
    isT=lambda x:x['ow'] and x['tier']==5
    for into in(True,False):
        if w['ow'] and into!=(b==t):continue
        # on: leaves the service road here and joins further along. off: leaves the highway here, joins the service road further along
        s0=o if into else t;e=walk(t,55,None,isT) if into else walk(o,55,None,isS)
        if e is None or e==s0:continue
        v=dict(w);v.update(id=(w['id'],'slip',into),n=[s0,e],ow=True,lanes=1,tier=6,v=35,name=w['name'],h='trunk_link');ways.append(v);at[s0].append(v);at[e].append(v);slips+=1
ways=[w for w in ways if id(w) not in drop];print('short links turned into slip roads',slips)
def away(c,w,sg,left): # along street w from its point c, then straight on over the streets that continue it
    k=w['n'].index(c);u=c;pv=None
    for _ in range(40):
        if not 0<=k+sg<len(w['n']):
            best=None
            for x in at[u]:
                if x is w or x['tier']==5 or x['tier']==6:continue
                for g in(1,-1):
                    j=x['n'].index(u)
                    if not 0<=j+g<len(x['n']) or x['ow'] and (g<0)!=(sg<0 if w['ow'] else g<0):continue
                    v=sub(P[x['n'][j+g]],P[u]);L=math.hypot(*v) or 1;q=(v[0]*pv[0]+v[1]*pv[1])/L if pv else 1
                    if q>.5 and(best is None or q>best[0]):best=(q,x,j,g)
            if not best:return u if u!=c and hyp(P[u],P[c])>20 else None
            _,w,k,sg=best
        v=w['n'][k+sg];d=sub(P[v],P[u]);L=math.hypot(*d) or 1
        if left<=L+6 and left>=L-6:return v
        if left<L:
            global nnew
            nnew-=1;f=left/L;P[nnew]=(P[u][0]+d[0]*f,P[u][1]+d[1]*f);w['n'].insert(k+1 if sg>0 else k,nnew);at[nnew].append(w);return nnew
        left-=L;pv=(d[0]/L,d[1]/L);u=v;k+=sg
nslip=0
for t in under: # slip roads between the highway and the street below: off before it, on after it, on the left
    d=tdir[t];lft=(d[1],-d[0]);c=copy[t]
    for off in(True,False):
        h=walk(t,-85 if off else 85,None,lambda x:x['ow'] and x['tier']==5);best=None
        for w in at[c] if c in at else []:
            for sg in(1,-1):
                k=w['n'].index(c)+sg
                if not 0<=k<len(w['n']) or w['tier']==5:continue
                v=sub(P[w['n'][k]],P[c]);L=math.hypot(*v) or 1
                if (v[0]*lft[0]+v[1]*lft[1])/L<.4:continue
                if w['ow'] and (sg<0)==off:continue # off: the street must lead away from the highway
                e=away(c,w,sg,48)
                if e is not None and h is not None:best=(h,e)
        if best:
            n=list(best) if off else[best[1],best[0]];v=dict(id=('u',t,off),n=n,ow=True,lanes=1,tier=6,v=35,name='',br=False,tun=False,layer=0,h='trunk_link',ring=False);ways.append(v);nslip+=1
            for i in n:at[i].append(v)
print('slip roads to them',nslip)
# where a road passes below a highway the highway is up at 6 m, with ramps on both sides
lift={};tg=collections.defaultdict(list)
def cross_t(a,b,p,q):
    rx,ry,sx,sy=b[0]-a[0],b[1]-a[1],q[0]-p[0],q[1]-p[1];dd=rx*sy-ry*sx
    if abs(dd)<1e-9:return None
    t=((p[0]-a[0])*sy-(p[1]-a[1])*sx)/dd;v=((p[0]-a[0])*ry-(p[1]-a[1])*rx)/dd
    return t if -.01<=t<=1.01 and -.01<=v<=1.01 else None
isT=lambda x:x['ow'] and x['tier']==5
hits=[(t,0) for t in under]
for w in ways:
    if w['tier']==5 and w['ow']:
        for a,b in zip(w['n'],w['n'][1:]):
            for c in tcells(P[a],P[b],0):tg[c].append((a,b,w))
for w in ways:
    if w['tier']==5 or w['br'] and not w['tun']:continue
    for p,q in zip(w['n'],w['n'][1:]):
        for a,b,x in {(a,b,id(x)):(a,b,x) for c in tcells(P[p],P[q],0) for a,b,x in tg.get(c,())}.values():
            if {a,b}&{p,q}:continue
            t=cross_t(P[a],P[b],P[p],P[q])
            if t is not None:hits.append((a,max(0,t)*hyp(P[a],P[b])))
place=lambda a,x:a if abs(x)<2 else walk(a,x,None,isT)
for a,s0 in hits:
    for x,z in((-22,6),(0,6),(22,6),(-52,3),(52,3),(-86,0),(86,0)):
        i=place(a,s0+x)
        if i is not None:lift[i]=max(lift.get(i,0),z)
print('places where a road passes under a highway',len(hits))
par0=set()                                   # points of roads that run beside a highway: they stay where they are
for w in ways:
    if w['tier']==5:continue
    for i in w['n']:
        if any(segd(P[i],a,b)<42 for c in tcells(P[i],P[i],42) for a,b in tseg.get(c,())):par0.add(i)
# ---- 1. the two sides of a divided road: how far is the other side, to the right?
CELL=60;grid=collections.defaultdict(list)
def cells(a,b,m):
    for i in range(int((min(a[0],b[0])-m)//CELL),int((max(a[0],b[0])+m)//CELL)+1):
        for j in range(int((min(a[1],b[1])-m)//CELL),int((max(a[1],b[1])+m)//CELL)+1):yield i,j
duals=[w for w in ways if w['ow'] and not w['ring'] and w['tier'] in(1,2)]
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
        s=None if w['n'][k] in par0 or w['n'][k] in tdir else other(p,d,w);of.append((s/2 if s else None,d))
    # short holes take the value of their neighbours
    val=[o for o,_ in of]
    for k in range(len(val)):
        if val[k] is None:
            l=next((val[j] for j in range(k-1,-1,-1) if val[j] is not None and hyp(pts[j],pts[k])<70),None);r_=next((of[j][0] for j in range(k+1,len(val)) if of[j][0] is not None and hyp(pts[j],pts[k])<70),None)
            if l is not None and r_ is not None and w['n'][k] not in par0 and w['n'][k] not in tdir:val[k]=(l+r_)/2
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
for i,z in lift.items():Z[i]=max(Z.get(i,0),z)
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
def mix(a,b): # may these two become one point? A highway point only with one of the same side
    if (a is None)!=(b is None):return False
    return a is None or a[0]*b[0]+a[1]*b[1]>.7
def union(a,b):
    a,b=find(a),find(b)
    if not mix(tdir.get(a),tdir.get(b)):return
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
    wt=[3 if big[i] else 1 for i in m];s=sum(wt);pos[r]=(sum(Q[i][0]*q for i,q in zip(m,wt))/s,sum(Q[i][1]*q for i,q in zip(m,wt))/s);hz[r]=sum(Z.get(i,0) for i in m)/len(m) if r not in tdir else max(Z.get(i,0) for i in m)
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
nodes=[];nidx={};nt=[]
def node(key,p,z,t=None):
    if key not in nidx:nidx[key]=len(nodes);nt.append(t);nodes.append((p[0],p[1],z))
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
    ids=[node(('j',a),pts[0],zs[0],tdir.get(a))]+[node(('p',id(w),n[i]),pts[i],zs[i],tdir.get(n[i])) for i in kk[1:-1]]+[node(('j',b),pts[-1],zs[-1],tdir.get(b))]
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
        if a==b or a in touched or b in touched or not mix(nt[a],nt[b]):continue
        touched|={a,b};par2[b]=a;w1,w2=nodes[a],nodes[b];z=max(w1[2],w2[2]) if nt[a] is not None else 0 if abs(w1[2])<1 or abs(w2[2])<1 else (w1[2]+w2[2])/2;nodes[a]=((w1[0]+w2[0])/2,(w1[1]+w2[1])/2,z);n_+=1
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
        if len(nbr[a])<3 or len(nbr[b])<3 or nodes[a][2]>.5 or nodes[b][2]>.5 or nodes[a][2]<-.5 or nodes[b][2]<-.5 or a in touched or b in touched or not mix(nt[a],nt[b]) or L>=min(38,sb[a]+sb[b]+8):continue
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
    if r[2]==1 and r[3] and any(nt[q]is not None and hyp(nodes[q],nodes[i])<60 for q in range(len(nt))):continue # the end of a service road
    x=sum(nodes[j][0] for j in g)/len(g);y=sum(nodes[j][1] for j in g)/len(g);d=math.hypot(x,y)
    if len(g)==2 and r[2]==5:
        far=max(g,key=lambda j:hyp(nodes[j],(0,0)));oth=g[0] if g[1]==far else g[1];q=next(q for q in E if far in q[:2]);p=nodes[q[0] if q[1]==far else q[1]];f=nodes[far];L=hyp(f,p);u=((f[0]-p[0])/L,(f[1]-p[1])/L);v=sub(nodes[oth],f);sd=v[0]*-u[1]+v[1]*u[0];sd=max(-8,min(8,sd/2));x=f[0]-u[1]*sd+u[0]*30;y=f[1]+u[0]*sd+u[1]*30;d=math.hypot(x,y)
    if len(g)>1:
        k=len(nodes);nodes.append((x+x/d*60,y+y/d*60,0))
        for j in g:
            q=next(q for q in E if j in q[:2]);
            if q[3]:E.append(([j,k] if q[1]==j else [k,j])+[q[2],1,q[4],q[5],q[6],q[8],0] if q[1]==j else [k,j,q[2],1,q[4],q[5],q[6],0,q[7]])
            else:E.append([j,k]+q[2:7]+[0,0])
    else:k=g[0]
    gates.append(dict(node=k,tier=r[2],lanes=r[4],name=names[r[6]] if r[6]>=0 else ''))
# ---- last look: wherever a road still meets a highway without a shared point, the highway goes 6 m up over it
def offp(r,e):
    a,b=nodes[r[0]],nodes[r[1]];L=hyp(a,b) or 1;p=(a,b)[e];o=r[7+e];return(p[0]+(b[1]-a[1])/L*o,p[1]-(b[0]-a[0])/L*o)
def splitE(k,m): # new point m metres along road k; the far part becomes a new road
    r=E[k];a,b=nodes[r[0]],nodes[r[1]];L=hyp(a,b);f=m/L;q=len(nodes);nodes.append((a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f));E.append([q,r[1]]+r[2:7]+[r[7]+(r[8]-r[7])*f,r[8]]);r[8]=E[-1][7];r[1]=q;return q
raised=0
for _ in range(400):
    tg=collections.defaultdict(list);hit=None
    for k,r in enumerate(E):
        if r[2]==5 and r[3]:
            for c in tcells(nodes[r[0]],nodes[r[1]],0):tg[c].append(k)
    for r in E:
        if r[2]==5 and r[3]:continue
        p,q=offp(r,0),offp(r,1)
        for k in {k for c in tcells(p,q,2) for k in tg.get(c,())}:
            x=E[k]
            if {x[0],x[1]}&{r[0],r[1]}:continue
            a,b=nodes[x[0]],nodes[x[1]];t=cross_t(a,b,p,q)
            if t is None:continue
            t=max(0,min(1,t));v=cross_t(p,q,a,b) or 0;zt=a[2]+(b[2]-a[2])*t;zo=nodes[r[0]][2]+(nodes[r[1]][2]-nodes[r[0]][2])*v
            if zo<2 and zt<4.6+zo:hit=(k,t*hyp(a,b));break
        if hit:break
    if not hit:break
    k,m=hit;x=E[k];L=hyp(nodes[x[0]],nodes[x[1]]);top=[]
    if L-m>40:splitE(k,m+20)
    if m>40:q=splitE(k,m-20);x=E[-1]
    x=next(e for e in ([E[k],E[-1]]) if e is x)
    for i in x[:2]:nodes[i]=(nodes[i][0],nodes[i][1],6)
    raised+=1
    for i,sg in((x[1],0),(x[0],1)): # ramps, both ways along the highway
        u=i;d=0
        while d<78:
            e=next((j for j,y in enumerate(E) if y[2]==5 and y[3] and y[sg]==u),None)
            if e is None:break
            l=hyp(nodes[E[e][0]],nodes[E[e][1]]);left=78-d
            if l>left+14 and left>13 and nodes[E[e][1-sg]][2]<1:splitE(e,left if sg==0 else l-left);nodes[-1]=nodes[-1][:2]+(0,);break
            d+=l;u=E[e][1-sg]
            if d<78:nodes[u]=nodes[u][:2]+(max(nodes[u][2],6*(1-d/78)),)
print('highway raised at the end',raised)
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
