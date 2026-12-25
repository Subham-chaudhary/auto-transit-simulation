# Puts Bhubaneswar together: real roads (osm2city.py), exits to other cities, places, bus stops and the official Ama Bus timetable.
#   python3 makecity_bhubaneswar.py        reads ~/bbsr/data and ~/bbsr/src, writes ../cities/bhubaneswar.json
import json,re,math,difflib,collections
B='/home/claude/bbsr/';d=json.load(open(B+'data/roads.json'));N,E,nm=d['nodes'],d['edges'],d['names']
XY=lambda lon,lat:((lon-d['lon0'])*d['kx'],-(lat-d['lat0'])*d['ky'])
grid=collections.defaultdict(list);tierat=collections.defaultdict(int);deg=collections.Counter();low=[p[2]==0 for p in N]
for r in E:
    for i in r[:2]:deg[i]+=1;tierat[i]=max(tierat[i],{0:0,1:1,2:2,5:3,6:0}[r[2]])
for i,p in enumerate(N):
    if low[i]:grid[(int(p[0]//200),int(p[1]//200))].append(i)
def near(x,y,R=900,mn=0):
    b=None;m=R
    for i in range(int((x-R)//200),int((x+R)//200)+1):
        for j in range(int((y-R)//200),int((y+R)//200)+1):
            for k in grid.get((i,j),()):
                if tierat[k]>=mn:
                    q=math.hypot(N[k][0]-x,N[k][1]-y)
                    if q<m:m=q;b=k
    return b,m
# ---- exits: other cities, reached over the real road that leaves the map there. Minutes: usual bus time from the edge to the far end.
def exit_(lat,lon,tier):
    x,y=XY(lon,lat);return min((g for g in d['gates'] if g['tier']==tier),key=lambda g:math.hypot(N[g['node']][0]-x,N[g['node']][1]-y))['node']
EXITS=[('cuttack','Cuttack',exit_(20.3881,85.8869,5),5,2600,'NH-16 north'),('khordha','Khordha',exit_(20.2314,85.7397,5),5,2200,'NH-16 south'),('puri','Puri',exit_(20.2177,85.8571,5),5,1500,'Puri highway'),
 ('nandankanan','Nandankanan and Barang',exit_(20.3943,85.826,2),2,1100,'Nandankanan Road'),('jatani','Jatani',exit_(20.2148,85.8054,2),2,600,'Jatani Road'),('niali','Adaspur and Niali',exit_(20.2728,85.9133,2),2,450,'Jayadev Marga'),('pipili','Pipili old road',exit_(20.2174,85.8508,2),2,450,'Lewis Road'),('paradip','Phulnakhara and Paradip',exit_(20.338,85.9125,2),2,500,'SH-60')]
# ---- named points: city stop map (394 stops), OpenStreetMap places, and a few placed by hand (est=1)
gis=json.load(open(B+'data/stops_gis.json'));poi=json.load(open(B+'data/pois.json'))
osm=[(e['tags'].get('name:en') or e['tags']['name'],e['lon'],e['lat']) for e in json.loads(open(B+'src/Bhubaneswar-maps-analysis/data/planning/osm_place_nodes.json').read())['elements'] if 'lat' in e and e.get('tags',{}).get('name')]
FIX={'Aacharya Vihar Square':'Acharya Vihar Square','Barmunda':'Baramunda','CRPF square':'CRP Square','CRPF Square':'CRP Square','Satya nagar':'Satya Nagar','EKAMRA COLLEGE':'Ekamra College','Navin Niwas':'Naveen Niwas','Navin Nivas':'Naveen Niwas','Jagmara':'Jagamara','Ekamra Takies':'Ekamra Talkies','Ravi Takies Square':'Ravi Talkies Square','Jaydev Vatika Chhak':'Jaydev Vatika','Unit -8 Square':'Unit 8 Square','Sundarpada Chhaka':'Sundarpada','ITER College':'ITER College','Governor House Square':'Governor House Square','Shishu Bhawan Sq.':'Sishu Bhawan','Shishu Bhawan':'Sishu Bhawan','Old Airport Sq.':'Old Airport Square','Dhirikuti sahi':'Dhirikuti Sahi','KIDS Hosp. Road':'KIDS Hospital Road','CRPF KV':'CRPF KV'}
stops=[]
for n,x,y in gis:
    if 85.735<x<85.915 and 20.2<y<20.4:stops.append((FIX.get(n,n).strip(),*XY(x,y),0))
HAND={'Bhubaneswar Railway Station':(85.8428,20.2663),'Airport':(85.8181,20.2547),'Patia Square':(85.82658,20.35318),'KIIT Square':(85.8196,20.3533),'KIMS Hospital':(85.8155,20.3527),'Infocity Square':(85.82283,20.3424),'Infocity':(85.8072,20.3429),'Sailashree Vihar':(85.8125,20.3375),'Damana Square':(85.82094,20.32797),'Niladri Vihar':(85.82072,20.32629),'Kalinga Hospital Square':(85.8203,20.3147),'Care Hospital':(85.8215,20.3185),'Xavier Square':(85.8199,20.3083),'Utkal Hospital':(85.8005,20.3228),'Hi-Tech Hospital':(85.8785,20.3035),'Palasuni':(85.8700,20.3072),'Hanspal':(85.8779,20.3152),'Pahal':(85.8848,20.3420),'Phulnakhara':(85.8855,20.3700),'SUM Hospital Campus 2':(85.8862,20.3660),'Gadakana':(85.8385,20.3240),'Rokat':(85.8660,20.3290),'Omfed Square':(85.8178,20.3200),'IGKC Hospital':(85.7600,20.2790),'Trident Galaxy':(85.7570,20.2735),'Bhagwanpur':(85.7580,20.2250),'Pathargadia':(85.8330,20.3640),'KISS College':(85.8170,20.3590),'CIPET':(85.8265,20.3475),'Lingaraj Temple':(85.8335,20.2385),'Dhauli Square':(85.8508,20.2180),'Kesora':(85.8620,20.2470),'Kelucharan Park':(85.8290,20.3225),'Uttara Square':(85.8503,20.2285),'Capital Hospital Road':(85.8246,20.2597),'Vani Vihar Square':(85.8426,20.2958),'Chandaka Road':(85.7770,20.3400),'Esplanade Mall':(85.8562,20.2914)}
K={}
for n,x,y,e in stops:K.setdefault(n,[]).append((x,y,e))
for n,x,y in osm:
    if n not in K and 85.735<x<85.915 and 20.2<y<20.4:K[n]=[(*XY(x,y),0)]
for n,(x,y) in HAND.items():
    if n not in K:K[n]=[(*XY(x,y),1)]
def key(n):
    l=K[n];x=sum(p[0] for p in l)/len(l);y=sum(p[1] for p in l)/len(l)
    i,m=near(x,y,900,1)
    if i is None:i,m=near(x,y,2500,0)
    return i
# ---- routes inside the map. X:name = the exit; the minutes are the time from there to the far end
T={'cuttack':45,'khordha':30,'puri':95,'nandankanan':8,'jatani':35,'niali':45,'pipili':35,'paradip':40}
RS='Bhubaneswar Railway Station';BT='Baramunda ISBT'
R={'08':['IGKC Hospital','SUM Hospital','IRC','Jaydev Vihar','Vani Vihar Square','Rasulgarh Square','SUM Hospital Campus 2'],
'09':[RS,'Sriya Square','Vani Vihar Square','Acharya Vihar Square','Jaydev Vihar','Kalinga Hospital Square','Niladri Vihar','Infocity','KIMS Hospital','Patia Square'],
'10':['Airport','AG Square','Power House Square','Jaydev Vihar','Kalinga Hospital Square','Damana Square','KIIT Square','Patia Square','X:nandankanan:35'],
'11':['X:nandankanan:14','Patia Square','Damana Square','Kalinga Hospital Square','Jaydev Vihar','Acharya Vihar Square','Vani Vihar Square',RS],
'12':['X:nandankanan:14','Patia Square','Damana Square','Jaydev Vihar','Power House Square','AG Square',RS],
'13':['X:nandankanan:3','Patia Square','Damana Square','Jaydev Vihar','Power House Square','AG Square','Rajmahal Square','Kalpana Square','Dhauli Square'],
'13E':['X:nandankanan:3','Patia Square','Damana Square','Jaydev Vihar','Power House Square','AG Square','Rajmahal Square','Kalpana Square','Dhauli Square'],
'14':['Kalinga Vihar','Kalinga Nagar','SUM Hospital','Kalinga Studio Square','Fire Station Square',BT,'OUAT Square','AG Square',RS],
'15':['AIIMS','Khandagiri Square','Fire Station Square','CRP Square','Jaydev Vihar','Damana Square','KIIT Square','Pathargadia','X:nandankanan:50'],
'16':[RS,'Sriya Square','Vani Vihar Square','Rasulgarh Square','Palasuni','Phulnakhara','X:cuttack:45'],
'17':['Airport','AG Square',RS,'Sriya Square','Vani Vihar Square','Rasulgarh Square','Palasuni','X:cuttack:40'],
'18':[BT,'Fire Station Square','CRP Square','Jaydev Vihar','Damana Square','Patia Square','X:nandankanan:45'],
'19':['AIIMS','Khandagiri Square','Fire Station Square','CRP Square','Jaydev Vihar','Vani Vihar Square','Rasulgarh Square','Palasuni','X:cuttack:45'],
'20':[RS,'Sriya Square','Vani Vihar Square','Jaydev Vihar','CRP Square','Fire Station Square','Khandagiri Square','Patrapada','Tamando','X:khordha:30'],
'21':[RS,'AG Square','Governor House Square','OUAT Square','Delta Square','Fire Station Square','Khandagiri Square','Patrapada','Tamando','X:khordha:30'],
'22A':[RS,'Rajmahal Square','Sishu Bhawan','Lingaraj Station','Sundarpada','X:jatani:35'],
'23':[RS,'AG Square','OUAT Square','Delta Square','Fire Station Square','Kalinga Studio Square','SUM Hospital'],
'24':['Kalinga Vihar Square','Patrapada','Khandagiri Square','Fire Station Square','CRP Square','Jaydev Vihar','Vani Vihar Square','Rasulgarh Square','Sai Mandir'],
'24E':['Kalinga Vihar Square','Khandagiri Square','Fire Station Square','Jaydev Vihar','Vani Vihar Square','Rasulgarh Square','Sai Mandir'],
'25':['Ranasinghpur','Dumduma','Khandagiri Square','Jagamara','Ganganagar Square','AG Square','Master Canteen','Sriya Square','Vani Vihar Square','VSS Nagar','Mancheswar Station','Gadakana'],
'26':['Dumduma','Khandagiri Square','Jagamara','Ganganagar Square','AG Square','Master Canteen','Laxmi Sagar','Rasulgarh Square','ARSS','Chaikesani','Rokat'],
'27':[RS,'AG Square','Ganganagar Square','Jagamara','Khandagiri Square','AIIMS','Bhagwanpur'],
'28':[RS,'AG Square','OUAT Square','Fire Station Square','Khandagiri Bypass','Ghatikia','Kalinga Nagar','Trident Galaxy'],
'29':['Bhagwanpur','AIIMS','Khandagiri Square','Jagamara','Ganganagar Square','AG Square','Rajmahal Square','Kalpana Square','Sai Mandir'],
'29E':['Bhagwanpur','AIIMS','Khandagiri Square','Jagamara','Ganganagar Square','AG Square','Rajmahal Square','Kalpana Square','Sai Mandir','Kesora'],
'30':[RS,'AG Square','OUAT Square','Fire Station Square','SUM Hospital','Trident Galaxy'],
'31':[RS,'Old Station Road','Laxmi Sagar','Bomikhal','Rasulgarh Square','Palasuni','Hi-Tech Hospital'],
'32':[BT,'Delta Square','OUAT Square','AG Square',RS,'Rajmahal Square','Kalpana Square','Ravi Talkies Square','Lingaraj Temple'],
'33':[RS,'Rajmahal Square','Kalpana Square','Ravi Talkies Square','Uttara Square','X:puri:25'],
'34':[RS,'Rajmahal Square','Kalpana Square','Ravi Talkies Square','Sai Mandir','X:puri:20'],
'35':[RS,'Rajmahal Square','Kalpana Square','Ravi Talkies Square','Sai Mandir','X:niali:45'],
'36':[RS,'Sriya Square','Vani Vihar Square','Jaydev Vihar','Damana Square','Patia Square','X:nandankanan:55'],
'37':[BT,'Fire Station Square','CRP Square','Jaydev Vihar','Omfed Square','Damana Square','Patia Square','X:nandankanan:35'],
'38':[RS,'Sriya Square','Vani Vihar Square','Jaydev Vihar','Fire Station Square','Khandagiri Square','Patrapada','X:khordha:45'],
'39':[RS,'Rajmahal Square','Capital Hospital','Pallaspalli','Bhimatangi','Lingaraj Station','Pokhariput','Dumduma','AIIMS'],
'40':['AIIMS','Dumduma','Pokhariput','Bhimatangi','Capital Hospital','Rajmahal Square','Kalpana Square','Sai Mandir'],
'41':[BT,'Fire Station Square','CRP Square','Jaydev Vihar','Vani Vihar Square','Rasulgarh Square','Palasuni','X:cuttack:70'],
'42':[BT,'Khandagiri Square','Jaydev Vatika','Ghatikia','SUM Hospital','Chandaka Road','Infocity','X:nandankanan:12'],
'43':[BT,'Fire Station Square','Jaydev Vihar','Vani Vihar Square','Rasulgarh Square','Laxmi Sagar','Kalpana Square','Sai Mandir','X:puri:55'],
'44':[BT,'Fire Station Square','Jaydev Vihar','Vani Vihar Square',RS,'Kalpana Square','Laxmi Sagar','Rasulgarh Square','Palasuni','X:cuttack:55'],
'45':[RS,'Kalpana Square','Ravi Talkies Square','Sai Mandir','X:niali:35'],
'46':[RS,'Sriya Square','Vani Vihar Square','Rasulgarh Square','Palasuni','X:cuttack:40'],
'47':['SUM Hospital','Kalinga Studio Square','Fire Station Square','CRP Square','Jaydev Vihar','Damana Square','Patia Square','X:nandankanan:55'],
'49':[RS,'Kalpana Square','Ravi Talkies Square','Uttara Square','X:puri:50'],
'50':[RS,'Kalpana Square','Ravi Talkies Square','Uttara Square','X:puri:85'],
'51':[BT,'Fire Station Square','Jaydev Vihar','Vani Vihar Square','Rasulgarh Square','X:puri:90'],
'62':[RS,'Kalpana Square','Ravi Talkies Square','Uttara Square','X:puri:60'],
'63':[BT,'Fire Station Square','Jaydev Vihar','Vani Vihar Square',RS,'Kalpana Square','Laxmi Sagar','Rasulgarh Square','Palasuni','X:paradip:70'],
'64':[RS,'Sriya Square','Vani Vihar Square','Jaydev Vihar','Fire Station Square','Khandagiri Square','Patrapada','Tamando','X:khordha:20'],
'65':[RS,'Sriya Square','Vani Vihar Square','Jaydev Vihar','Fire Station Square','Khandagiri Square','Patrapada','Tamando','X:khordha:30'],
'66':['Airport','AG Square',RS,'Sriya Square','Vani Vihar Square','Kelucharan Park','Damana Square','KIIT Square','KISS College','Pathargadia'],
'70':[RS,'Kalpana Square','Ravi Talkies Square','Uttara Square','X:puri:100'],
'71':[BT,'Fire Station Square','Jaydev Vihar','Vani Vihar Square','Rasulgarh Square','X:puri:105'],
'82':['Airport','Capital Hospital',RS,'Sriya Square','Vani Vihar Square','Rasulgarh Square','Palasuni','X:cuttack:45'],
'91':[BT,'Fire Station Square','CRP Square','Jaydev Vihar','Vani Vihar Square','Rasulgarh Square','Palasuni','X:cuttack:40'],
'92':[BT,'Khandagiri Square','Dumduma','Pokhariput','Lingaraj Station','Bhimatangi','Capital Hospital','Rajmahal Square','Kalpana Square','Sai Mandir'],
'93':[RS,'AG Square','OUAT Square','Fire Station Square','SUM Hospital','Chandaka Road','X:nandankanan:35'],
'DD1':['Airport','AG Square','Rajmahal Square','Kalpana Square','Ravi Talkies Square','Uttara Square','X:puri:90'],
'54':['X:cuttack:40','Palasuni','X:puri:85'],'58':['X:cuttack:45','Palasuni','X:puri:85'],'59':['X:cuttack:45','Palasuni','X:puri:85'],
'90':['X:khordha:35','Patrapada','Khandagiri Square','Fire Station Square','CRP Square','Jaydev Vihar','Vani Vihar Square','Rasulgarh Square','Palasuni','X:cuttack:45']}
K['IRC']=[(*XY(85.8145,20.2895),0)]
# ---- the official timetable, effective 19 August 2025
txt=open(B+'data/schedule_2025-08-19.txt').read().replace('\f','\n')
parts=re.split(r'\n\s*Route\s*[–-]?\s*-?\s*(DD1|\d+\s?[A-Z]?)\s*[:\-–]',"\n"+txt);TT={}
for i in range(1,len(parts),2):
    num=parts[i].replace(' ','');num=num.zfill(2) if num.isdigit() else num;body=parts[i+1]
    lines=body.split('\n');title=[];k=0
    while k<len(lines) and not re.search(r'\d\d:\d\d',lines[k]):title.append(lines[k].strip());k+=1
    seq=[]
    for l in lines[k:]:
        if '{' in l or re.search(r'till|depot|only',l,re.I):l=re.sub(r'\{.*?(\}|$)','',l)
        for t,ac in re.findall(r'(\d\d:\d\d)(\(AC\))?',l):
            m=int(t[:2])*60+int(t[3:]);seq.append((m,bool(ac)))
    # two terminals one after the other: the second list starts where the time falls back
    cut=max(range(1,len(seq)),key=lambda j:seq[j-1][0]-seq[j][0]) if len(seq)>1 else len(seq)
    a,b=seq[:cut],seq[cut:]
    TT.setdefault(num,(' '.join(title).strip(),sorted(set(a)),sorted(set(b))))
used=[];lines=[];K2={}
for num,way in R.items():
    if num not in TT:print('no timetable',num);continue
    title,a,b=TT[num];ends=[];nodes=[]
    for w in way:
        if w.startswith('X:'):
            _,x,m=w.split(':');q=next(e for e in EXITS if e[0]==x);nodes.append(q[2]);ends.append((x,int(m)))
        else:
            i=key(w);nodes.append(i);K2[w]=i
    def off(w):return int(w.split(':')[2]) if w.startswith('X:') else 0
    t=re.sub(r'\s+',' ',title);t=re.split(r'\(\s*[Vv]ia|\([A-Z]',t)[0].strip(' –-')
    e=[s.strip() for s in re.split(r'\s[–-]\s?|\s?[–-]\s',t,1)];e=e if len(e)==2 else [way[0],way[-1]]
    e={'08':['IGKC Hospital','SUM Hospital Campus 2'],'24E':['Kalinga Vihar','Bainchua'],'29E':['Bhagwanpur','SBI Colony'],'22A':['Bhubaneswar Railway Station','Khordha Road Station']}.get(num,e)
    lines.append(dict(n=num.lstrip('0') if num.isdigit() else num,ends=e,way=nodes,via=[w for w in way if not w.startswith('X:')],out=[[m+off(way[0]),int(ac)] for m,ac in a],back=[[m+off(way[-1]),int(ac)] for m,ac in b]))
print('routes',len(lines),'departures a day',sum(len(l['out'])+len(l['back']) for l in lines))
for l in lines[:70]:print(l['n'],l['ends'],len(l['out']),len(l['back']),l['out'][0][0]//60 if l['out'] else None,l['out'][-1][0]//60 if l['out'] else None)
# ---- places
kind={'hospital':'hospital','college':'college','university':'college','marketplace':'market','bus_station':'station'}
pl=[];seen=set()
RENAME={'Institute of Technical Education & Research (SOA University)':'ITER (SOA University)','Odisha University Of Technology And Research':'OUTR','Pradyumna Bal Memorial Hospital (Kalinga Inst Of Medical Sciences)':'KIMS Hospital','Central Horticultural Experimental Station (IIHR)':'Horticultural Research Station'}
def add(n,k,x,y,est=0):
    n=RENAME.get(n,n)
    i,m=near(x,y,500)
    if i is None or n in seen:return
    seen.add(n);pl.append([i,n,k,est])
for n,k,x,y in poi:
    if not(85.735<x<85.915 and 20.2<y<20.4):continue
    kk=kind.get(k) or('mall' if re.search('mall|esplan|market',n,re.I) else 'station' if n in('Bhubaneswar','Mancheswar') else None)
    if kk:add({'Bhubaneswar':'Bhubaneswar Railway Station','Mancheswar':'Mancheswar Station'}.get(n,n).strip(' ,'),kk,*XY(x,y))
for n,k in[('Airport','station'),('Baramunda ISBT','station'),('Master Canteen','station'),('Lingaraj Temple','market'),('Infocity','office'),('Rajiv Nagar','home'),('KISS College','college'),('Rasulgarh Market','market'),('Siripur Market','market'),('VSS Nagar Market','market'),('Kalyani Market','market'),('Passport Office','office'),('Nabard','office'),('CPWD','office'),('IMMT','office'),('Agriculture Directorate','office'),('Raja Rani Temple','market'),('State Museum','market'),('AIIMS','hospital'),('Capital Hospital','hospital'),('SUM Hospital','hospital'),('KIIT Square','college'),('Patia Square','market'),('Damana Square','market')]:
    if n in K:p=K[n][0];add(n,k,p[0],p[1],p[2])
for n,x,y in osm:
    if 85.735<x<85.915 and 20.2<y<20.4:add(n,'home',*XY(x,y))
print('places',len(pl),collections.Counter(p[2] for p in pl))
st=[]
for n,l in K.items():
    for x,y,e in l:st.append([n,round(x),round(y),e])
json.dump(dict(id='bhubaneswar',name='Bhubaneswar',date='2026-11-16',lat0=d['lat0'],lon0=d['lon0'],kx=d['kx'],ky=d['ky'],names=nm,
 nodes=[v for p in N for v in(round(p[0]*2),round(p[1]*2),round(p[2]*2))],edges=[v for r in E for v in(r[0],r[1],r[2],r[3],r[4],r[5],r[6],round(r[7]*2),round(r[8]*2))],
 exits=[dict(id=e[0],name=e[1],node=e[2],tier=e[3],target=e[4],road=e[5]) for e in EXITS],places=pl,stops=st,bus=dict(valid='2025-08-19',lines=lines)),open('../cities/bhubaneswar.json','w'),separators=(',',':'),ensure_ascii=False)
import os;print(os.path.getsize('../cities/bhubaneswar.json')//1024,'kB')
