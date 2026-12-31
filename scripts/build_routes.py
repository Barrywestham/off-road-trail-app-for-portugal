import pyarrow.parquet as pq,pyarrow.compute as pc,numpy as np,shapely,json,math,random,requests,io,heapq,sys,os
from shapely import wkb,STRtree
from shapely.geometry import shape,box,Point,LineString
from PIL import Image
from multiprocessing import Pool
A=[('rio-caldo','Rio Caldo','Gerês and Cabreira','Norte',41.6803,-8.1883),('cachopo','Cachopo','Serra do Caldeirão','Algarve',37.333,-7.817),('monchique','Monchique','Serra de Monchique','Algarve',37.318,-8.556),('santa-clara','Santa Clara-a-Velha','Odemira hills','Alentejo',37.512,-8.475),('grandola','Grândola','Serra de Grândola','Alentejo',38.176,-8.567),('montargil','Montargil','Montargil reservoir','Alentejo',39.079,-8.170),('macao','Mação','Mação hills','Centro',39.556,-7.997),('idanha','Idanha-a-Nova','Idanha plains','Centro',39.923,-7.237),('gois','Góis','Serra da Lousã','Centro',40.155,-8.111),('fundao','Fundão','Serra da Gardunha','Centro',40.139,-7.501),('caramulo','Caramulo','Serra do Caramulo','Centro',40.572,-8.172),('arouca','Arouca','Serra da Freita','Norte',40.928,-8.245),('castro-daire','Castro Daire','Serra de Montemuro','Centro',40.898,-7.934),('boticas','Boticas','Barroso','Norte',41.689,-7.669),('macedo','Macedo de Cavaleiros','Trás-os-Montes','Norte',41.538,-6.961)]
ST=[('Rio Caldo',41.6803,-8.1883),('Amarante',41.2699,-8.0805),('Castro Daire',40.9014,-7.9312),('Caramulo',40.5723,-8.1669),('Góis',40.1546,-8.1099),('Mação',39.5546,-7.9957),('Montargil',39.0783,-8.1733),('Montemor-o-Novo',38.6482,-8.2116),('Grândola',38.1766,-8.567),('Santa Clara-a-Velha',37.5126,-8.4754),('Lagos',37.1028,-8.6729)]
VIA={0:[(41.62,-8.06)],9:[(37.318,-8.5559)]}
DAYS=[(f'day-{i+1}',f'{a[0]} to {b[0]}',f'Day {i+1}','North to south',a[1],a[2],[a[1:]]+VIA.get(i,[])+[b[1:]]) for i,(a,b) in enumerate(zip(ST,ST[1:]))]
CL={'track':0,'unclassified':1,'residential':1,'living_street':1,'service':1,'tertiary':2,'secondary':3,'primary':3}
S=requests.Session()
def tile(z,x,y):
  p=f'tiles/{z}_{x}_{y}.png'
  if not os.path.exists(p):open(p,'wb').write(S.get(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',timeout=60).content)
  a=np.asarray(Image.open(p).convert('RGB')).astype(float);return a[...,0]*256+a[...,1]+a[...,2]/256-32768
def px(lon,lat,z):
  n=256*2**z;return (lon+180)/360*n,(1-np.arcsinh(np.tan(np.radians(lat)))/np.pi)/2*n
def grid(b,z,W,H):
  # equirectangular grid, bilinear sample; b=w,s,e,n
  lo=np.linspace(b[0],b[2],W);la=np.linspace(b[3],b[1],H);X,_=px(lo,np.zeros(W),z);_,Y=px(np.zeros(H),la,z)
  x0,x1,y0,y1=int(X[0]//256),int((X[-1]+2)//256),int(Y[0]//256),int((Y[-1]+2)//256)
  M=np.block([[tile(z,x,y) for x in range(x0,x1+1)] for y in range(y0,y1+1)])
  gx,gy=np.meshgrid(X-x0*256-.5,Y-y0*256-.5);gx=gx.clip(0);gy=gy.clip(0);ix,iy=gx.astype(int),gy.astype(int);fx,fy=gx-ix,gy-iy;c=lambda i,j:M[(iy+j).clip(0,M.shape[0]-1),(ix+i).clip(0,M.shape[1]-1)]
  return c(0,0)*(1-fx)*(1-fy)+c(1,0)*fx*(1-fy)+c(0,1)*(1-fx)*fy+c(1,1)*fx*fy
def enc(h,p):
  v=(np.clip(h,0,3000)*8).round().astype(int);Image.fromarray(np.dstack([v>>8,v&255,v*0]).astype('uint8')).save(p,optimize=True)
def blocked(r):
  o=0
  for x in r or []:
    w=x.get('when')or{};m=w.get('mode');t=x['access_type'];h=w.get('heading')
    if w.get('using') or w.get('recognized'):return 9
    if m and not set(m)&{'motor_vehicle','car','vehicle','motorcycle'}:
      if t=='allowed':o=max(o,5)
      continue
    if w.get('during') or w.get('vehicle'):continue
    if t in('denied','designated') and t=='denied':
      if h=='backward':o=1
      elif h=='forward':o=2
      else:return 9
    elif t=='allowed' and m and o==5:o=0
  return 9 if o==5 else o
def prep():
  t=pq.read_table('pt.parquet',filters=[('class','in',list(CL))]);b=t['bbox'];g=lambda k:np.asarray(pc.struct_field(b,k));return t,g('xmin'),g('xmax'),g('ymin'),g('ymax')
def run(a):
  k,town,hill,reg,la,lo=a[:6];via=a[6] if len(a)>6 else None;R=random.Random(7)
  dy=12/111.2;dx=12/(111.32*math.cos(math.radians(la)));B=(lo-dx,la-dy,lo+dx,la+dy)
  if via:B=(min(v[1] for v in via)-.13,min(v[0] for v in via)-.1,max(v[1] for v in via)+.13,max(v[0] for v in via)+.1)
  kx=111320*math.cos(math.radians(la));ky=111200
  t,x0,x1,y0,y1=D;m=(x0>B[0])&(x1<B[2])&(y0>B[1])&(y1<B[3]);T=t.filter(m).to_pylist()
  lu=[(wkb.loads(r['geometry']),(r['names']or{}).get('primary'),r['subtype']) for r in LU];lu=[l for l in lu if l[0].geom_type.endswith('olygon') and l[0].intersects(box(*B)) and not(l[1]and('iosfera'in l[1]or'Geopar' in l[1]))]
  prot=[(p.buffer(0),n) for p,n,s in lu if s=='protected'];mil=shapely.union_all([p.buffer(0) for p,n,s in lu if s=='military']) if any(s=='military' for *_,s in lu) else None
  PU=shapely.union_all([p for p,_ in prot]) if prot else None
  N={};P=[];E=[]
  def nid(c,p):
    if c not in N:N[c]=len(P);P.append(p)
    return N[c]
  for r in T:
    f=blocked(r['access_restrictions'])
    if f==9:continue
    g=wkb.loads(r['geometry'])
    if mil is not None and g.intersects(mil):continue
    c=CL[r['class']];sf=[s['value'] for s in r['road_surface']or[]];sf=sf[0] if sf else ''
    if c==0 and sf in('paved','metal','paving_stones'):c=1
    if c and sf in('unpaved','gravel','dirt'):c=0
    xy=np.array(g.coords)[:,:2];sg=np.hypot(np.diff(xy[:,0])*kx,np.diff(xy[:,1])*ky);cu=np.r_[0,np.cumsum(sg)];L=cu[-1]
    if L<1:continue
    cs=sorted(r['connectors'],key=lambda q:q['at']);nm=(r['names']or{}).get('primary')or''
    for u,v in zip(cs,cs[1:]):
      d0,d1=u['at']*L,v['at']*L
      if d1-d0<.5:continue
      i=(cu>d0+.01)&(cu<d1-.01);pt=lambda d:[np.interp(d,cu,xy[:,0]),np.interp(d,cu,xy[:,1])]
      q=np.vstack([pt(d0),xy[i],pt(d1)]);ls=LineString(q)
      E.append([nid(u['connector_id'],q[0]),nid(v['connector_id'],q[-1]),d1-d0,c,f,nm,q,int(PU is not None and ls.intersects(PU))])
  # merge degree-2 chains with the same attributes
  adj=[set() for _ in P]
  for i,e in enumerate(E):adj[e[0]].add(i);adj[e[1]].add(i)
  dead=set()
  for n in range(len(P)):
    if len(adj[n])!=2:continue
    i,j=adj[n];a,b=E[i],E[j]
    if (a[3],a[5],a[7])!=(b[3],b[5],b[7]) or a[4] or b[4] or a[0]==a[1] or b[0]==b[1]:continue
    qa=a[6] if a[1]==n else a[6][::-1];s=a[0] if a[1]==n else a[1];qb=b[6] if b[0]==n else b[6][::-1];z=b[1] if b[0]==n else b[0]
    if s==z:continue
    E[i]=[s,z,a[2]+b[2],a[3],0,a[5],np.vstack([qa,qb[1:]]),a[7]];dead.add(j);adj[n]=set();adj[z].discard(j);adj[z].add(i)
  E=[e for i,e in enumerate(E) if i not in dead]
  adj=[[] for _ in P]
  for i,e in enumerate(E):
    if e[4]!=2:adj[e[0]].append((e[1],i))
    if e[4]!=1:adj[e[1]].append((e[0],i))
  # biggest connected part
  und=[[] for _ in P]
  for e in E:und[e[0]].append(e[1]);und[e[1]].append(e[0])
  seen=[0]*len(P);best=[]
  for s in range(len(P)):
    if seen[s]:continue
    st=[s];seen[s]=1;c=[]
    while st:
      u=st.pop();c.append(u)
      for v in und[u]:
        if not seen[v]:seen[v]=1;st.append(v)
    if len(c)>len(best):best=c
  bs=set(best)
  Px=np.array(P)
  def near(p,ok=None):
    c=[n for n in best if (ok is None or n in ok)];q=Px[c];return c[int(np.argmin(np.hypot((q[:,0]-p[0])*kx,(q[:,1]-p[1])*ky)))]
  CO=[1,2.6,4,7]
  def dij(s,z,used,av):
    ds={s:0};pr={};pq_=[(0,s)]
    while pq_:
      d,u=heapq.heappop(pq_)
      if u==z:break
      if d>ds[u]:continue
      for v,i in adj[u]:
        e=E[i]
        if e[7] and e[3]==0:continue
        w=e[2]*CO[e[3]]*(5 if i in used else 1)
        if d+w<ds.get(v,1e18):ds[v]=d+w;pr[v]=(u,i);heapq.heappush(pq_,(d+w,v))
    if z not in pr:return None
    o=[]
    while z!=s:u,i=pr[z];o.append(i);z=u
    return o[::-1]
  start=near(via[0][::-1]) if via else near((lo,la));trk={n for i,e in enumerate(E) if e[3]==0 and not e[7] for n in e[:2]}&bs
  routes=[]
  for kind,rad,lo_,hi_ in() if via else (('short',(2.2,4.2),14,26),('long',(5,9),36,60)):
    bestR=None
    for _ in range(70):
      th=R.random()*6.283;w=[start]
      for j in range(3):
        a=th+(j-1)*R.uniform(.6,1.1);r=R.uniform(*rad)*1000
        w.append(near((lo+math.cos(a)*r/kx,la+math.sin(a)*r/ky),trk))
      w.append(start);used=set();seq=[];ok=1
      for u,v in zip(w,w[1:]):
        if u==v:continue
        p=dij(u,v,used,None)
        if p is None:ok=0;break
        seq+=p;used|=set(p)
      if not ok or not seq:continue
      # drop out-and-back spurs
      ch=1
      while ch:
        ch=0;o=[]
        for i in seq:
          if o and o[-1]==i:o.pop();ch=1
          else:o.append(i)
        seq=o
      if not seq:continue
      L=sum(E[i][2] for i in seq)/1000
      if not lo_<=L<=hi_:continue
      tr=sum(E[i][2] for i in seq if E[i][3]==0)/1000/L;rep=1-sum(E[i][2] for i in set(seq))/1000/L
      big=sum(E[i][2] for i in seq if E[i][3]==3)/1000/L
      ov=0
      if routes:ov=sum(E[i][2] for i in set(seq)&set(routes[0]['e']))/1000/L
      sc=tr-1.6*rep-1.2*big-.4*ov
      if bestR is None or sc>bestR[0]:bestR=(sc,seq,L,tr,rep)
    if bestR:routes.append(dict(k=kind,e=bestR[1],km=round(bestR[2],1),tr=round(bestR[3],2),rep=round(bestR[4],2)))
  cor=None
  if via:
    pn=[near(v[::-1]) for v in via];seq=[]
    for u,v in zip(pn,pn[1:]):seq+=dij(u,v,set(),None)
    L=sum(E[i][2] for i in seq);routes=[dict(k='day',e=seq,km=round(L/1000,1),tr=round(sum(E[i][2] for i in seq if E[i][3]==0)/L,2),rep=0)]
    cor=shapely.union_all([LineString(E[i][6]) for i in seq]).buffer(.022).simplify(.002);b=cor.bounds;B=(b[0]-.004,b[1]-.004,b[2]+.004,b[3]+.004);shapely.prepare(cor)
  la=(B[1]+B[3])/2;W=512 if not via else int((B[2]-B[0])*kx/65);h=grid(B,12,W,512 if not via else int((B[3]-B[1])*ky/65));enc(h,f'site/data/{k}.png')
  # write net: quantised to ~1.1 m, delta coded, keep all in main component
  keep=[i for i,e in enumerate(E) if e[0] in bs and (cor is None or cor.intersects(LineString(e[6])))];nw={i:j for j,i in enumerate(keep)};nn={};out=[];names=['']
  q=lambda p:(round((p[0]-B[0])*1e5),round((p[1]-B[1])*1e5))
  for i in keep:
    e=E[i];g=np.array(LineString(e[6]).simplify(3e-5).coords);c=[q(p) for p in g];f=[*c[0]]
    for a_,b_ in zip(c,c[1:]):f+=[b_[0]-a_[0],b_[1]-a_[1]]
    if e[5] not in names:names.append(e[5])
    out.append([nn.setdefault(e[0],len(nn)),nn.setdefault(e[1],len(nn)),round(e[2]),e[3]+(4 if e[7] else 0)+8*e[4],names.index(e[5]),f])
  J=dict(b=[round(v,5) for v in B],n=len(nn),names=names,e=out,prot=[dict(n=n or 'Protected area',p=[[[round(x,4),round(y,4)] for x,y in pg.exterior.coords] for pg in (getattr(I,'geoms',[I])) if pg.geom_type=='Polygon']) for p,n in prot for I in [p.intersection(box(*B)).simplify(2e-4)]],
    routes=[dict(r,e=[nw[i] for i in r['e']]) for r in routes])
  s=nn[start] if start in nn else 0;J['s']=s
  open(f'site/data/{k}.json','w').write(json.dumps(J,separators=(',',':'),ensure_ascii=False))
  tk=sum(e[2] for i,e in enumerate(E) if i in nw and e[3]==0)/1000
  return dict(id=k,town=town,hill=hill,reg=reg,c=[la,(B[0]+B[2])/2],trackKm=round(tk),sizes=os.path.getsize(f'site/data/{k}.json')//1000,prot=sorted({n for _,n in prot if n}),routes=[{x:r[x] for x in('k','km','tr','rep')} for r in routes])
if __name__=='__main__':
  D=prep();LU=pq.read_table('lu.parquet').to_pylist()
  with Pool(4) as p:I=p.map(run,A+DAYS,chunksize=1)
  json.dump(I,open("index.json","w"),ensure_ascii=False,default=float)
  for i in I:print(i['id'],i['trackKm'],i['sizes'],[(r['k'],r['km'],r['tr']) for r in i['routes']],i['prot'][:3])
