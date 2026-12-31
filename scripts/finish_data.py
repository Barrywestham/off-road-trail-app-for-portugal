import json,numpy as np,pyarrow.parquet as pq,math,re
from shapely import wkb
from shapely.geometry import shape
from concurrent.futures import ThreadPoolExecutor
from build_routes import grid,enc
from PIL import Image,ImageDraw
I=json.load(open('index.json'));TR=[]
PL=[(r['basic_category'],(r['names']or{}).get('primary'),r['bbox']['xmin'],r['bbox']['ymin']) for r in pq.read_table('pl.parquet').to_pylist() if r['basic_category'] and r['operating_status'] in(None,'open')]
print([(k,v) for k,v in __import__('collections').Counter(p[0] for p in PL).items() if any(s in k for s in('gas','fuel','camp','hotel','lodg','accom','guest','hostel','bed'))])
FU=[p for p in PL if p[0] in('gas_station','fueling_station')];SL=[p for p in PL if p[0] in('campground','rv_park','private_lodging','hotel','hostel','bed_and_breakfast','guest_house','inn','motel','lodging')]
D=[(wkb.loads(r['geometry']),(r['names']or{}).get('primary'),r['subtype'],r['class'],r['population']or 0) for r in pq.read_table('dv.parquet').to_pylist()]
import collections;print(collections.Counter((d[2],d[3]) for d in D))
def elev(H,b,x,y):
  n=H.shape[0]-1;w=H.shape[1]-1;X=np.clip((x-b[0])/(b[2]-b[0])*w,0,w-1.001);Y=np.clip((b[3]-y)/(b[3]-b[1])*n,0,n-1.001);i,j=X.astype(int),Y.astype(int);f,g=X-i,Y-j
  return H[j,i]*(1-f)*(1-g)+H[j,i+1]*f*(1-g)+H[j+1,i]*(1-f)*g+H[j+1,i+1]*f*g
rk={'city':0,'town':1,'village':2,'hamlet':3}
for a in I:
  p=f"site/data/{a['id']}.json";J=json.load(open(p));b=J['b'];im=np.asarray(Image.open(p[:-4]+'png')).astype(float);H=(im[...,0]*256+im[...,1])/8
  J['places']=[[n,round(g.x,4),round(g.y,4),rk[c]] for g,n,s,c,_ in D if s in('locality','neighborhood','macrohood','localadmin') and c in rk and n and b[0]<g.x<b[2] and b[1]<g.y<b[3]]
  J['places'].sort(key=lambda q:q[3])
  json.dump(J,open(p,'w'),separators=(',',':'),ensure_ascii=False)
  k=math.cos(math.radians(a['c'][0]))
  for r,m in zip(J['routes'],a['routes']):
    P=[]
    cur=J['s']
    for i in r['e']:
      e=J['e'][i];f=e[5];q=np.cumsum(np.array(f).reshape(-1,2),0)
      if e[0]==cur:cur=e[1]
      elif e[1]==cur:q=q[::-1];cur=e[0]
      else:print('BREAK',a['id'],m['k']);break
      P+=q.tolist()
    if cur!=J['s'] and m['k']!='day':print('not closed',a['id'])
    q=np.array(P)/1e5+[b[0],b[1]];d=np.r_[0,np.cumsum(np.hypot(np.diff(q[:,0])*111320*k,np.diff(q[:,1])*111200))]
    s=np.arange(0,d[-1],50);h=elev(H,b,np.interp(s,d,q[:,0]),np.interp(s,d,q[:,1]));h=np.convolve(np.pad(h,2,'edge'),np.ones(5)/5,'valid')
    gr=np.abs(h[4:]-h[:-4])/200*100;m['up']=int(np.clip(np.diff(h),0,None).sum());m['g']=int(np.percentile(gr,98));m['hi']=int(h.max())
    m['steep']=round(float((gr>15).mean()*s[-1]/1000),1);m['lv']=0 if m['g']<13 else 1 if m['g']<20 else 2
    th=np.linspace(0,len(q)-1,90).astype(int);m['p']=[[int(P[t][0]),int(P[t][1])] for t in th];
    if m['k']=='day':
      from scipy.spatial import cKDTree
      sx=np.interp(s,d,q[:,0])*111320*k;sy=np.interp(s,d,q[:,1])*111200;t=cKDTree(np.c_[sx,sy]);fu=[]
      for c,n,x,y in FU:
        dd,j=t.query((x*111320*k,y*111200))
        if dd<1500 and n:fu.append([n,round(x,5),round(y,5),round(s[j]/1000,1),round(dd/1000,1)])
      fu.sort(key=lambda z:z[3]);o=[]
      for z in fu:
        if not o or abs(z[3]-o[-1][3])>.6 or z[0]!=o[-1][0]:o.append(z)
      J['fuel']=o;e_=[(q[-1,0]*111320*k),(q[-1,1]*111200)]
      sl=sorted([[n,c,round(x,5),round(y,5),round(math.hypot(x*111320*k-e_[0],y*111200-e_[1])/1000,1)] for c,n,x,y in SL if n and math.hypot(x*111320*k-e_[0],y*111200-e_[1])<6000],key=lambda z:(z[1] not in('campground','rv_park'),z[4]))
      ca=[z for z in sl if z[1] in('campground','rv_park')][:3];J['sleep']=ca+[z for z in sl if z not in ca][:6-len(ca)];json.dump(J,open(p,'w'),separators=(',',':'),ensure_ascii=False)
      gap=np.diff([0]+[z[3] for z in o]+[m['km']]).max();m['gap']=round(float(gap));print(len(o),'fuel, biggest gap',m['gap'],[z[0] for z in J['sleep']])
      ls=__import__('shapely').LineString(q).simplify(1e-4).coords;TR.append([[round(x,5),round(y,5),int(z)] for (x,y),z in zip(ls,elev(H,b,np.array(ls)[:,0],np.array(ls)[:,1]))])
    print(a['id'],m['k'],m['km'],m['up'],m['g'],m['steep'],m['lv'],len(J['places']))
# national relief
T=json.load(open('wa/package/countries-10m.json'));tr=T['transform'];arcs=[]
for A in T['arcs']:arcs.append(np.cumsum(np.array(A),0)*tr['scale']+tr['translate'])
g=[g for g in T['objects']['countries']['geometries'] if g['properties']['name']=='Portugal'][0]
best=None
for poly in g['arcs']:
  r=np.vstack([arcs[i] if i>=0 else arcs[~i][::-1] for i in poly[0]])
  if best is None or len(r)>len(best):best=r
b=(-9.65,36.85,-6.05,42.25);W=720;Hh=int(W*(b[3]-b[1])/((b[2]-b[0])*math.cos(math.radians(39.6))))
h=grid(b,8,W,Hh);M=Image.new('L',(W,Hh));ImageDraw.Draw(M).polygon([((x-b[0])/(b[2]-b[0])*W,(b[3]-y)/(b[3]-b[1])*Hh) for x,y in best],fill=1);M=np.asarray(M)
enc(np.where(M,np.clip(h,1,None),0),'site/data/pt.png')
c=[[n,round(g.x,3),round(g.y,3)] for g,n,s,cl,pop in D if n in('Lisboa','Porto','Faro','Coimbra','Évora','Bragança') and cl in('city','town')]
print(c,W,Hh)
AR=sorted([a for a in I if a['id'][:4]!='day-'],key=lambda a:(a["id"]!="rio-caldo",-a["c"][0]));DY=[a for a in I if a['id'][:4]=='day-']
json.dump(TR,open('site/data/trip.json','w'),separators=(',',':'));print('ends',[(t[0][:2],t[-1][:2]) for t in TR],sum(d['routes'][0]['km'] for d in DY))
json.dump(dict(b=b,areas=AR,days=DY),open('site/data/index.json','w'),ensure_ascii=False,separators=(',',':'))
