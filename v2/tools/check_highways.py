# Checks a road file: can anyone turn round or cross a highway at ground level?   python3 check_highways.py roads.json
import json,math,sys,collections,heapq
c=json.load(open(sys.argv[1]));N=c['nodes'];E=c['edges'];KX,KY=c['kx'],c['ky']
ll=lambda p:(round(c['lat0']-p[1]/KY,5),round(c['lon0']+p[0]/KX,5))
D=lambda r:((N[r[1]][0]-N[r[0]][0]),(N[r[1]][1]-N[r[0]][1]));H=math.hypot
gate={g['node'] for g in c['gates']}
o=collections.defaultdict(list);i=collections.defaultdict(list);adj=collections.defaultdict(list)
for k,r in enumerate(E):
    L=H(*D(r));adj[r[0]].append((r[1],L,k))
    if not r[3]:adj[r[1]].append((r[0],L,k))
    if r[2]==5 and r[3]:o[r[0]].append(r);i[r[1]].append(r)
u=[n for n in o for a in i[n] for b in o[n] if a[0]!=b[1] or 1 if (D(a)[0]*D(b)[0]+D(a)[1]*D(b)[1])/(H(*D(a))*H(*D(b)))<-.5]
u=sorted({n for n in u if n not in gate});print('U-turn points on a highway',len(u),[ll(N[n]) for n in u[:12]])
G=collections.defaultdict(list)
for k,r in enumerate(E):
    if r[2]==5:
        a,b=N[r[0]],N[r[1]]
        for x in range(int(min(a[0],b[0])//80),int(max(a[0],b[0])//80)+1):
            for y in range(int(min(a[1],b[1])//80),int(max(a[1],b[1])//80)+1):G[x,y].append(k)
P=lambda r:((N[r[0]][0]+D(r)[1]/H(*D(r))*r[7],N[r[0]][1]-D(r)[0]/H(*D(r))*r[7],N[r[0]][2]),(N[r[1]][0]+D(r)[1]/H(*D(r))*r[8],N[r[1]][1]-D(r)[0]/H(*D(r))*r[8],N[r[1]][2]))
def cut(a,b,p,q):
    rx,ry,sx,sy=b[0]-a[0],b[1]-a[1],q[0]-p[0],q[1]-p[1];d=rx*sy-ry*sx
    if abs(d)<1e-9:return
    t=((p[0]-a[0])*sy-(p[1]-a[1])*sx)/d;v=((p[0]-a[0])*ry-(p[1]-a[1])*rx)/d
    if 0<t<1 and 0<v<1:return a[2]+(b[2]-a[2])*t,p[2]+(q[2]-p[2])*v,(a[0]+rx*t,a[1]+ry*t)
X=[];U=[]
for k,r in enumerate(E):
    a,b=P(r);see=set()
    for x in range(int(min(a[0],b[0])//80),int(max(a[0],b[0])//80)+1):
        for y in range(int(min(a[1],b[1])//80),int(max(a[1],b[1])//80)+1):see|=set(G[x,y])
    for j in see:
        s=E[j]
        if j==k or {r[0],r[1]}&{s[0],s[1]} or r[2]==5 and j<k:continue
        z=cut(a,b,*P(s))
        if z:(X if abs(z[0]-z[1])<4 else U).append((ll(z[2]),r[2],round(z[0],1),round(z[1],1),c['names'][r[6]] if r[6]>=0 else ''))
print('roads passing over or under a highway',len(U));print('roads crossing at the same height',len(X));[print('  ',x) for x in X[:40]]
# how far to turn round, starting on each highway piece
far=[]
T=[r for r in E if r[2]==5 and r[3]];near=collections.defaultdict(list)
for r in T:near[int(N[r[0]][0]//100),int(N[r[0]][1]//100)].append(r)
import random;random.seed(1)
for r in random.sample(T,min(120,len(T))):
    d=D(r);opp={s[0] for x in(-1,0,1) for y in(-1,0,1) for s in near[int(N[r[0]][0]//100)+x,int(N[r[0]][1]//100)+y] if d[0]*D(s)[0]+d[1]*D(s)[1]<0}
    if not opp:continue
    q=[(0,r[1])];S={r[1]:0};f=None
    while q:
        t,n=heapq.heappop(q)
        if n in opp:f=t;break
        if t>S[n] or n in gate and t>0:continue
        for m,L,_ in adj[n]:
            if t+L<S.get(m,1e9):S[m]=t+L;heapq.heappush(q,(t+L,m))
    far.append((f if f is not None else 99999,ll(N[r[0]]),c['names'][r[6]] if r[6]>=0 else ''))
far.sort(reverse=True);print('distance to turn round, m: least',round(far[-1][0]),'middle',round(far[len(far)//2][0]),'most',[(round(f[0]),*f[1:]) for f in far[:14]])
