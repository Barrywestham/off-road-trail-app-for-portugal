{
// ---------- helpers and saved state ----------
const $=i=>document.getElementById(i),esc=s=>String(s).replace(/[&<>"']/g,c=>`&#${c.charCodeAt()};`);
const store={get(k,d){try{return JSON.parse(localStorage.getItem('tb-'+k))??d}catch{return d}},set(k,v){try{localStorage.setItem('tb-'+k,JSON.stringify(v));return true}catch{return false}}};
const LV=['Gentle','Hilly','Steep'],KIND=['dirt track','minor road','local road','main road'];
const VEH={'4x4':{tank:65,use:14,dirt:18,road:45},Quad:{tank:20,use:12,dirt:22,road:40}};
let IDX,TRIP=null,trip=false,area=null,N=null,route=null,tab='explore',saved=store.get('saved',[]),kit=store.get('kit',{}),veh=store.get('veh',{type:'4x4',...VEH['4x4']});
let filt={q:'',reg:'',lv:''},plan={pts:[],pref:'dirt',avoid:true},rbAll=false,scrub=null,me=null,watch=null,downloads=null,seqNo=0;
const cv=$('cv'),cx=cv.getContext('2d'),dark=()=>getComputedStyle(document.body).colorScheme&&matchMedia&&(document.documentElement.dataset.theme?document.documentElement.dataset.theme==='dark':matchMedia('(prefers-color-scheme: dark)').matches);
let noteT;function note(t){$('note').textContent=t;$('note').hidden=false;clearTimeout(noteT);noteT=setTimeout(()=>$('note').hidden=true,4500)}
const km=m=>(m/1000).toFixed(m<9950?1:0),hm=h=>{const m=Math.round(h*60/5)*5;return m<60?m+' min':Math.floor(m/60)+' h '+(m%60?m%60+' min':'')};

// ---------- terrain ----------
const ramp={l:[[0,[222,228,196]],[250,[228,221,180]],[600,[222,196,148]],[1000,[204,164,124]],[1500,[190,156,148]],[2000,[236,230,226]]],d:[[0,[24,42,35]],[250,[38,52,38]],[600,[62,58,40]],[1000,[84,66,48]],[1500,[100,82,76]],[2000,[140,130,126]]]};
function tint(h,r){let i=1;while(i<r.length-1&&h>r[i][0])i++;const[a,p]=r[i-1],[b,q]=r[i],t=Math.min(1,Math.max(0,(h-a)/(b-a)));return p.map((v,j)=>v+(q[j]-v)*t)}
async function heights(src){const im=new Image;im.src=src;await im.decode();const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(im,0,0);const d=x.getImageData(0,0,c.width,c.height).data,h=new Float32Array(c.width*c.height);for(let i=0;i<h.length;i++)h[i]=(d[i*4]*256+d[i*4+1])/8;return{h,w:c.width,n:c.height}}
function relief(H,cell,ex){const{h,w,n}=H,c=document.createElement('canvas');c.width=w;c.height=n;const x=c.getContext('2d'),im=x.createImageData(w,n),r=dark()?ramp.d:ramp.l;
 for(let j=0;j<n;j++)for(let i=0;i<w;i++){const k=j*w+i,z=h[k];if(!z)continue;const a=h[j*w+Math.max(0,i-1)]||z,b=h[j*w+Math.min(w-1,i+1)]||z,u=h[Math.max(0,j-1)*w+i]||z,d=h[Math.min(n-1,j+1)*w+i]||z;
  const dx=(b-a)/2/cell*ex,dy=(d-u)/2/cell*ex,s=(dx*.55+dy*.55+.63)/Math.hypot(dx,dy,1),f=.62+s*.6,t=tint(z,r);for(let q=0;q<3;q++)im.data[k*4+q]=t[q]*f;im.data[k*4+3]=255}
 x.putImageData(im,0,0);return c}

// ---------- map geometry: each mode is a flat metre grid from its north-west corner ----------
function mode(b,lat){const kx=111320*Math.cos(lat*Math.PI/180),ky=111200;return{b,kx,ky,W:(b[2]-b[0])*kx,H:(b[3]-b[1])*ky,to:(lo,la)=>[(lo-b[0])*kx,(b[3]-la)*ky],back:(x,y)=>[b[0]+x/kx,b[3]-y/ky]}}
let PT,G,v={x:0,y:0,s:1},W=0,Hh=0,dpr=1,queued=false;
const draw=()=>{if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;paint()})}};
const scr=(x,y)=>[(x-v.x)*v.s+W/2,(y-v.y)*v.s+Hh/2],wld=(x,y)=>[(x-W/2)/v.s+v.x,(y-Hh/2)/v.s+v.y];
function fitBox(x0,y0,x1,y1,p=44){v.s=Math.min((W-2*p)/Math.max(300,x1-x0),(Hh-2*p)/Math.max(300,y1-y0));v.x=(x0+x1)/2;v.y=(y0+y1)/2;clamp();draw()}
function clamp(){const lo=Math.min(W/G.W,Hh/G.H)*(area?1:.9),hi=area?.6:.02;v.s=Math.min(hi,Math.max(lo,v.s));v.x=Math.min(G.W,Math.max(0,v.x));v.y=Math.min(G.H,Math.max(0,v.y))}
function zoom(f,x=W/2,y=Hh/2){const a=wld(x,y);v.s*=f;clamp();const b=wld(x,y);v.x+=a[0]-b[0];v.y+=a[1]-b[1];clamp();draw()}
function fit(){if(!G)return;const r=route||(tab==='plan'&&plan.route)||(trip&&!area&&tripRoute());if(r&&r.pts.length>1){let a=[1e9,1e9,-1e9,-1e9];for(const p of r.pts){const q=G.to(p[0],p[1]);a=[Math.min(a[0],q[0]),Math.min(a[1],q[1]),Math.max(a[2],q[0]),Math.max(a[3],q[1])]}fitBox(...a)}else fitBox(0,0,G.W,G.H,area?0:14)}

async function loadArea(id){
 if(N?.id===id)return;const res=await fetch(`data/${id}.json`);if(!res.ok)throw Error('Map data did not load');
 const[J,H]=await Promise.all([res.json(),heights(`data/${id}.png`)]);const a=find(id),g=mode(J.b,a.c[0]);
 const nx=new Float32Array(J.n),ny=new Float32Array(J.n),adj=Array.from({length:J.n},()=>[]),deg=new Uint8Array(J.n),paths=[0,1,2,3].map(()=>new Path2D),E=[];
 J.e.forEach((e,i)=>{const f=e[5],P=[];let x=0,y=0;for(let k=0;k<f.length;k+=2){x+=f[k];y+=f[k+1];P.push([x*1e-5*g.kx,g.H-y*1e-5*g.ky])}
  const c=e[3]&3,o=e[3]>>3;P.forEach((p,k)=>k?paths[c].lineTo(...p):paths[c].moveTo(...p));
  [nx[e[0]],ny[e[0]]]=P[0];[nx[e[1]],ny[e[1]]]=P.at(-1);deg[e[0]]++;deg[e[1]]++;
  if(o!==2)adj[e[0]].push([e[1],i]);if(o!==1)adj[e[1]].push([e[0],i]);E.push({a:e[0],b:e[1],m:e[2],c,pr:!!(e[3]&4),nm:J.names[e[4]],P})});
 const inc=Array.from({length:J.n},()=>[]);E.forEach((e,i)=>{inc[e.a].push(i);if(e.b!==e.a)inc[e.b].push(i)});
 const prot=J.prot.map(p=>{const q=new Path2D;p.p.forEach(r=>{r.forEach((c,k)=>{const w=g.to(...c);k?q.lineTo(...w):q.moveTo(...w)});q.closePath()});return{n:p.n,q}});
 N={id,a,J,H,g,nx,ny,adj,inc,E,paths,prot,img:relief(H,g.W/H.w,1.5)};
}
const elev=(x,y)=>{const{h,w,n}=N.H,X=Math.min(w-1.01,Math.max(0,x/N.g.W*(w-1))),Y=Math.min(n-1.01,Math.max(0,y/N.g.H*(n-1))),i=X|0,j=Y|0,f=X-i,g=Y-j;return h[j*w+i]*(1-f)*(1-g)+h[j*w+i+1]*f*(1-g)+h[j*w+w+i]*(1-f)*g+h[j*w+w+i+1]*f*g};

// ---------- painting ----------
function paint(){
 if(!G||!W)return;const dk=dark(),x=cx;x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,W,Hh);const[ox,oy]=scr(0,0);
 x.imageSmoothingEnabled=true;x.imageSmoothingQuality='high';x.drawImage(area?N.img:PT.img,ox,oy,G.W*v.s,G.H*v.s);
 const lab=[];
 const text=(t,px,py,size,o={})=>{x.font=`600 ${size}px Barlow,sans-serif`;const w=x.measureText(t).width;for(const sd of o.c?[0]:[1,-1]){const l=o.c?px-w/2:sd>0?px+(o.g||9):px-(o.g||9)-w,b=[l-3,py-size*.7,l+w+3,py+size*.7];if(b[0]<2||b[2]>W-2||b[1]<2||b[3]>Hh-2||lab.some(q=>q[0]<b[2]&&q[2]>b[0]&&q[1]<b[3]&&q[3]>b[1]))continue;lab.push(b);x.lineWidth=4;x.lineJoin='round';x.strokeStyle=dk?'#0b1512e6':'#fffffFd9';x.strokeText(t,l,py+size*.35);x.fillStyle=dk?'#f0f5f1':'#14231d';x.fillText(t,l,py+size*.35);return}};
 const line=(pts,col,w)=>{x.beginPath();pts.forEach((p,i)=>{const q=scr(...G.to(p[0],p[1]));i?x.lineTo(...q):x.moveTo(...q)});x.lineJoin=x.lineCap='round';x.lineWidth=w+4;x.strokeStyle=dk?'#0b1512':'#fff';x.stroke();x.lineWidth=w;x.strokeStyle=col;x.stroke()};
 const dot=(px,py,r,f)=>{x.beginPath();x.arc(px,py,r,0,7);x.fillStyle=f;x.fill();x.lineWidth=2.5;x.strokeStyle='#fff';x.stroke()};
 const red=dk?'#ff5a30':'#d5330f';
 if(area){
  x.save();x.translate(ox,oy);x.scale(v.s,v.s);
  for(const p of N.prot){x.fillStyle=dk?'#4fbf7d26':'#1d7a4426';x.fill(p.q);x.strokeStyle=dk?'#63c98d':'#1d7a44';x.lineWidth=1.6/v.s;x.stroke(p.q)}
  const z=v.s,wd=[Math.min(2.4,.55+z*14),Math.min(4,.6+z*18),Math.min(6,1.2+z*22),Math.min(7,1.8+z*24)],co=dk?['#d79a5c','#7f8f86','#a9b7ae','#d8ddd2']:['#81491c','#fff','#fff','#ffe08a'];
  x.lineCap=x.lineJoin='round';
  for(const c of[1,2,3]){if(!dk&&z>.03){x.lineWidth=(wd[c]+1.6)/z;x.strokeStyle='#8a8f82';x.stroke(N.paths[c])}x.lineWidth=wd[c]/z;x.strokeStyle=co[c];x.stroke(N.paths[c])}
  x.lineWidth=wd[0]/z;x.strokeStyle=co[0];x.globalAlpha=z<.03?.75:1;x.stroke(N.paths[0]);x.restore();
  const R=route||(tab==='plan'?plan.route:null);
  if(!route&&tab!=='plan')N.a.routes.forEach((r,i)=>line(built(N.a,i).pts,i?red:(dk?'#58a6ff':'#0f5fae'),3.5));
  if(R)line(R.pts,red,4.5);
  if(tab==='plan'&&!route)plan.pts.forEach((n,i)=>{const q=scr(N.nx[n],N.ny[n]);dot(...q,i?7:10,i?'#14231d':red)});
  if(R?.pts.length){const q=scr(...G.to(...R.pts[0]));dot(...q,9,red);lab.push([q[0]-12,q[1]-12,q[0]+12,q[1]+12]);text('Start',...q,15,{g:14})}
  if(isDay(area)){for(const f of N.J.fuel){const q=scr(...G.to(f[1],f[2]));x.beginPath();x.roundRect(q[0]-9,q[1]-9,18,18,4);x.fillStyle='#0f5fae';x.fill();x.lineWidth=2;x.strokeStyle='#fff';x.stroke();x.fillStyle='#fff';x.font='700 13px Barlow,sans-serif';x.fillText('F',q[0]-3.6,q[1]+4.7);lab.push([q[0]-9,q[1]-9,q[0]+9,q[1]+9])}
   for(const f of N.J.sleep){const q=scr(...G.to(f[2],f[3]));dot(...q,6,'#6b3fa0')}}
  const mx=z<.028?1:z<.05?2:3;for(const p of N.J.places)if(p[3]<=mx){const q=scr(...G.to(p[1],p[2]));if(q[0]>0&&q[0]<W&&q[1]>0&&q[1]<Hh)text(p[0],...q,p[3]<2?17:p[3]<3?14:13,{c:1})}
 }else{
  if(route)line(route.pts,red,4);
  if(trip&&!route){TRIP.forEach((t,i)=>line(t,i%2?(dk?'#58a6ff':'#0f5fae'):red,4));[...TRIP.map(t=>t[0]),TRIP.at(-1).at(-1)].forEach((p,i)=>{const q=scr(...G.to(p[0],p[1]));dot(...q,6,'#14231d');lab.push([q[0]-7,q[1]-7,q[0]+7,q[1]+7]);text(stops()[i],...q,15,{g:11})})}else{
  const vis=new Set(list().map(r=>r.a.id));for(const a of IDX.areas){const q=scr(...G.to(a.c[1],a.c[0])),on=vis.has(a.id);x.globalAlpha=on?1:.3;dot(...q,on?8:5,red);lab.push([q[0]-9,q[1]-9,q[0]+9,q[1]+9]);x.globalAlpha=1}
  for(const a of IDX.areas)if(vis.has(a.id))text(a.town,...scr(...G.to(a.c[1],a.c[0])),15,{g:12})}
 }
 if(scrub){const q=scr(...G.to(...scrub));dot(...q,8,'#14231d')}
 if(me){const q=scr(...G.to(...me));dot(...q,9,'#0f5fae')}
 const tgt=90/v.s,u=[.05,.1,.2,.5,1,2,5,10,20,50,100].map(k=>k*1000).filter(k=>k<=tgt).pop()||50;$('scale').firstChild.style.width=u*v.s+'px';$('scale').lastChild.textContent=u<1000?u+' m':u/1000+' km';
}

// ---------- routing on the track network ----------
function follow(start,es){const pts=[],seq=[];let cur=start;for(const i of es){const e=N.E[i],f=e.a===cur;const P=f?e.P:[...e.P].reverse();P.forEach((p,k)=>{if(k||!pts.length)pts.push(N.g.back(...p))});seq.push([i,f]);cur=f?e.b:e.a}return{pts,seq}}
function stats(r){// distance, climb and gradient on 50 m steps
 const g=r.area?N.g:null,k=111320*Math.cos((r.pts[0]?.[1]||39)*Math.PI/180),d=[0];for(let i=1;i<r.pts.length;i++)d.push(d[i-1]+Math.hypot((r.pts[i][0]-r.pts[i-1][0])*k,(r.pts[i][1]-r.pts[i-1][1])*111200));
 const L=d.at(-1)||0,h=[],at=[],st=Math.max(50,L/4000);let j=0,has=!!g||r.pts.some(p=>p[2]);for(let s=0;s<L;s+=st){while(j<d.length-2&&d[j+1]<s)j++;const t=(s-d[j])/(d[j+1]-d[j]||1),a=r.pts[j],b=r.pts[j+1],p=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];at.push(p);h.push(g?elev(...g.to(...p)):(a[2]||0)+((b[2]||0)-(a[2]||0))*t)}
 const q=h.map((_,i)=>{let s=0,n=0;for(let z=-2;z<3;z++){const w=h[Math.min(h.length-1,Math.max(0,i+z))];s+=w;n++}return s/n}),gr=q.map((_,i)=>{const a=Math.max(0,i-2),b=Math.min(q.length-1,i+2);return b>a?(q[b]-q[a])/((b-a)*st)*100:0});
 let up=0,dn=0;for(let i=1;i<q.length;i++){const z=q[i]-q[i-1];z>0?up+=z:dn-=z}const s=gr.map(Math.abs).sort((a,b)=>a-b),g98=s[Math.floor(s.length*.98)]||0;
 const by=[0,0,0,0];let pr=false;(r.seq||[]).forEach(([i])=>{const e=N.E[i];by[e.c]+=e.m;if(e.pr)pr=true});const m=r.seq?by.reduce((a,b)=>a+b,0):L;
 return{m,has,h:q,gr,at,st,up,dn,g98,steep:gr.filter(z=>Math.abs(z)>15).length*st,lv:g98<13?0:g98<20?1:2,hi:q.reduce((a,b)=>Math.max(a,b),0),lo:q.reduce((a,b)=>Math.min(a,b),9999),by,pr}}
const cache={};function built(a,i){const k=a.id+i;if(cache[k])return cache[k];const r=N.J.routes[i],f=follow(N.J.s,r.e);return cache[k]={key:k,area:a.id,name:rname(a,a.routes[i]),sub:isDay(a)?'Rio Caldo to Lagos trip':a.hill+', '+a.reg,...f,start:N.J.s,es:r.e}}
const rname=(a,r)=>r.k==='day'?`${a.hill}: ${a.town}`:`${a.town} ${r.k} loop`;
const find=id=>IDX.areas.find(a=>a.id===id)||IDX.days.find(a=>a.id===id),isDay=a=>a?.id.startsWith('day-');
const tripRoute=()=>({key:'trip',pts:TRIP.flat(),area:null});
async function openTrip(){await go(null);route=null;if(!TRIP){note('Loading the trip');TRIP=await(await fetch('data/trip.json')).json();$('note').hidden=true}trip=true;tab='explore';render(1);fit()}
function path(s,z){// Dijkstra with a binary heap; dirt preference sets the cost of paved roads
 const co={dirt:[1,3,5,9],mix:[1,1.2,1.5,2.4],quick:[2.4,1.3,1,.9]}[plan.pref],D=new Float64Array(N.J.n).fill(1/0),pr=new Int32Array(N.J.n).fill(-1),from=new Int32Array(N.J.n),q=[[0,s]];D[s]=0;
 const push=o=>{let i=q.push(o)-1;while(i){const p=(i-1)>>1;if(q[p][0]<=q[i][0])break;[q[p],q[i]]=[q[i],q[p]];i=p}},pop=()=>{const t=q[0],l=q.pop();if(q.length){q[0]=l;let i=0;for(;;){let c=2*i+1;if(c>=q.length)break;if(c+1<q.length&&q[c+1][0]<q[c][0])c++;if(q[i][0]<=q[c][0])break;[q[i],q[c]]=[q[c],q[i]];i=c}}return t};
 while(q.length){const[d,u]=pop();if(u===z)break;if(d>D[u])continue;for(const[w,i]of N.adj[u]){const e=N.E[i];if(plan.avoid&&e.pr&&!e.c)continue;const n=d+e.m*co[e.c];if(n<D[w]){D[w]=n;pr[w]=i;from[w]=u;push([n,w])}}}
 if(D[z]===1/0)return null;const o=[];while(z!==s){o.push(pr[z]);z=from[z]}return o.reverse()}
function replan(){plan.route=null;const es=[];for(let i=1;i<plan.pts.length;i++){const p=path(plan.pts[i-1],plan.pts[i]);if(!p)return i;es.push(...p)}if(es.length)plan.route={key:'plan',area:area.id,name:'My route',sub:area.hill,...follow(plan.pts[0],es),start:plan.pts[0],es};return 0}
function addPoint(x,y){let b=-1,bd=1e18;for(let i=0;i<N.J.n;i++){const d=(N.nx[i]-x)**2+(N.ny[i]-y)**2;if(d<bd){bd=d;b=i}}if(Math.sqrt(bd)>800)return note('No mapped track near there');if(plan.pts.at(-1)===b)return;plan.pts.push(b);if(replan()){plan.pts.pop();replan();note(plan.avoid?'No way through without using tracks in a protected area':'No connected route to that point')}render();draw()}

// ---------- roadbook: a cue at each junction where the way on is not obvious ----------
function cues(r){
 const brg=(e,f,away)=>{// bearing about 25 m from the junction
  let P=f?e.P:[...e.P].reverse();if(!away)P=[...P].reverse();let a=P[0],b=P.at(-1),l=0;for(let i=1;i<P.length;i++){l+=Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]);if(l>25){b=P[i];break}}return Math.atan2(b[0]-a[0],-(b[1]-a[1]))*180/Math.PI},nz=a=>((a+540)%360)-180;
 const o=[{d:0,t:'Start',c:N.E[r.seq[0][0]].c,nm:N.E[r.seq[0][0]].nm,turn:0,ex:[]}];let d=0;
 for(let k=1;k<r.seq.length;k++){const[i,f]=r.seq[k-1],[j,g]=r.seq[k],e=N.E[i],n=N.E[j];d+=e.m;const node=f?e.b:e.a,inn=N.inc[node];if(inn.length<3)continue;
  const back=brg(e,f,false),head=back+180,turn=nz(brg(n,g,true)-head),ex=inn.filter(q=>q!==i&&q!==j).map(q=>nz(brg(N.E[q],N.E[q].a===node,true)-head));
  const near=ex.some(a=>Math.abs(a)<Math.abs(turn)+25),ab=Math.abs(turn);if(ab<35&&!near&&n.c===e.c)continue;if(ab<20&&n.c>0&&e.c>0)continue;
  const sd=turn<0?'left':'right';let t=ab<20?'Straight on':ab<50?'Keep '+sd:ab<120?'Turn '+sd:'Sharp '+sd;o.push({d,t,c:n.c,nm:n.nm,turn,ex,surf:n.c===0&&e.c>0?'Dirt starts':n.c>0&&e.c===0?'Tarmac starts':''})}
 d+=N.E[r.seq.at(-1)[0]].m;o.push({d,t:'Finish',end:1,ex:[]});return o}
function tulip(c){if(c.end)return'<svg viewBox="0 0 64 64" aria-hidden="true"><path class="m" d="M32 58V30"/><path class="a" d="M20 8h24v18H20z"/></svg>';
 const xy=(a,l)=>[32+Math.sin(a*Math.PI/180)*l,34-Math.cos(a*Math.PI/180)*l],[x,y]=xy(c.turn,20),[a,b]=xy(c.turn,28),[p,q]=[xy(c.turn-90,6),xy(c.turn+90,6)].map(z=>[z[0]-32+x,z[1]-34+y]);
 return`<svg viewBox="0 0 64 64" aria-hidden="true">${c.ex.map(e=>{const z=xy(e,23);return`<line class="o" x1="32" y1="34" x2="${z[0]}" y2="${z[1]}"/>`}).join('')}<path class="m" d="M32 58V34L${x} ${y}"/><circle cx="32" cy="58" r="4" class="a"/><path class="a" d="M${a} ${b}L${p}L${q}z"/></svg>`}

// ---------- panels ----------
const stops=()=>[...IDX.days.map(d=>d.town.split(' to ')[0]),IDX.days.at(-1).town.split(' to ')[1]];
const icon={explore:'M2 5l6-3 6 3 6-3v14l-6 3-6-3-6 3zM8 2v14M14 5v14',plan:'M4 18c8 0 2-8 8-8s0-8 6-8M2 18h4M16 2h4',saved:'M5 2h12v18l-6-5-6 5z',safety:'M11 2l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V5zM11 7v5M11 15v.5'};
function nav(){$('nav').innerHTML=[['explore','Explore'],['plan','Plan'],['saved','Saved'],['safety','Safety']].map(([k,t])=>`<button data-tab="${k}" ${tab===k?'aria-current="page"':''}><svg viewBox="0 0 22 22" aria-hidden="true"><path d="${icon[k]}"/></svg>${t}</button>`).join('')}
const list=()=>IDX.areas.flatMap(a=>a.routes.map((r,i)=>({a,r,i}))).filter(({a,r})=>(!filt.reg||a.reg===filt.reg)&&(filt.lv===''||r.lv==filt.lv)&&(a.town+a.hill+a.reg).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(filt.q.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')));
function thumb(p){const X=p.map(q=>q[0]*.77),Y=p.map(q=>-q[1]),a=Math.min(...X),b=Math.min(...Y),s=Math.max(Math.max(...X)-a,Math.max(...Y)-b)||1,ox=(1-(Math.max(...X)-a)/s)*24,oy=(1-(Math.max(...Y)-b)/s)*24;return`<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M${X.map((x,i)=>`${(8+ox+(x-a)/s*48).toFixed(1)} ${(8+oy+(Y[i]-b)/s*48).toFixed(1)}`).join('L')}" fill="none" stroke="var(--acc)" stroke-width="2.5" stroke-linejoin="round"/></svg>`}
const item=({a,r,i})=>`<li><button class="r" data-open="${a.id}:${i}">${thumb(r.p)}<div><h3>${rname(a,r)}</h3><span class="sm mut">${a.hill}, ${a.reg}</span><span class="sm"><b>${r.km} km</b>, ${Math.round(r.tr*100)}% dirt, ${r.up} m climb, <span class="lv lv${r.lv}" style="display:inline">${LV[r.lv].toLowerCase()}</span></span></div></button></li>`;
function rows(){const l=area&&!filt.q&&!filt.reg&&filt.lv===''?list().filter(r=>r.a.id===area.id):list();return l.map(item).join('')||'<li><p style="padding:0 16px">No loops match. Clear a filter to see more.</p></li>'}
const tot=k=>IDX.days.reduce((t,d)=>t+d.routes[0][k],0);
function tripP(){const T=tot('km'),dr=IDX.days.reduce((t,d)=>t+d.routes[0].km*d.routes[0].tr,0),h=dr/veh.dirt+(T-dr)/veh.road;return`<button class="b" id="tripx" style="margin-bottom:14px">All loops</button><h1>Rio Caldo to Lagos</h1><p class="mut">North to south on dirt, from the edge of Gerês to the Algarve coast. Each day ends in a town.</p>
 <div class="st"><div><b>${Math.round(T)} km</b><span>${IDX.days.length} days</span></div><div><b>${Math.round(dr/T*100)}%</b><span>dirt</span></div><div><b>${Math.round(h)} h</b><span>driving in all</span></div></div>
 <div class="row"><button class="b go" id="tgpx">${!downloads&&window.claude?'Copy whole trip as GPX':'Download whole trip as GPX'}</button></div>
 <ul class="l" style="margin-top:16px">${IDX.days.map(d=>{const r=d.routes[0];return`<li><button class="r" data-open="${d.id}:0">${thumb(r.p)}<div><span class="sm mut">${d.hill}</span><h3>${d.town}</h3><span class="sm"><b>${Math.round(r.km)} km</b>, ${Math.round(r.tr*100)}% dirt${r.tr<.3?' (mostly mountain road)':''}, ${r.up} m climb</span></div></button></li>`}).join('')}</ul>
 <p class="sm mut">Short on time? Start at any day, or drive two of the shorter southern days in one.</p>`}
function explore(){if(trip&&!area)return tripP();if(isDay(area))return`<button class="b" id="totrip" style="margin-bottom:14px">All ${IDX.days.length} days</button><h1>${area.town}</h1><ul class="l">${item({a:area,r:area.routes[0],i:0})}</ul><button class="b" data-tab="plan" style="margin-top:12px">Change this day's route</button>`;return`<h1>${area?esc(area.hill):'Dirt loops across Portugal'}</h1><p class="mut">${area?`Around ${area.town}: ${area.trackKm.toLocaleString('en')} km of mapped dirt track within 12 km.`:`${IDX.areas.length*2} loops in ${IDX.areas.length} areas, built from mapped tracks. Pick a dot or a loop.`}</p>
 ${area?`<button class="b" data-tab="plan">Plan your own here</button>`:`<button class="tripb" id="totrip"><h3>North to south: Rio Caldo to Lagos</h3><span>${Math.round(tot('km'))} km in ${IDX.days.length} days, with fuel stops and places to sleep</span></button><div class="f"><input type="search" id="q" placeholder="Town, hills or region" aria-label="Search" value="${esc(filt.q)}"><select id="reg" aria-label="Region"><option value="">All regions</option>${['Norte','Centro','Alentejo','Algarve'].map(r=>`<option ${filt.reg===r?'selected':''}>${r}</option>`).join('')}</select><select id="lv" aria-label="Terrain"><option value="">Any terrain</option>${LV.map((l,i)=>`<option value="${i}" ${filt.lv===String(i)?'selected':''}>${l}</option>`).join('')}</select></div>`}
 <ul class="l" id="rows">${rows()}</ul>`}
function vehicle(s){const h=s.by[0]+s.by[1]+s.by[2]+s.by[3]?s.by[0]/1000/veh.dirt+(s.m-s.by[0])/1000/veh.road:s.m/1000/veh.dirt,l=s.m/1e5*veh.use*(1+s.up/s.m*4);return{h,l,ok:l<=veh.tank*.6}}
function detail(r,planning){const s=r.s||(r.s=stats(r)),c=vehicle(s),dirt=r.seq?s.by[0]/s.m:null,sv=saved.some(x=>x.key===r.key),q=r.pts[0],cu=r.seq?(r.cu||(r.cu=cues(r))):[],day=!planning&&isDay(area)&&r.ix===area.id+':0',dn=day?+area.id.slice(4):0;
 return`${planning?'':`${day?`<div class="row" style="margin-bottom:14px"><button class="b" id="totrip">All ${IDX.days.length} days</button>${dn>1?`<button class="b" data-open="day-${dn-1}:0">Day ${dn-1}</button>`:''}${dn<IDX.days.length?`<button class="b" data-open="day-${dn+1}:0">Day ${dn+1}</button>`:''}</div>`:`<button class="b" id="close" style="margin-bottom:14px">Back to list</button>`}<h1>${esc(r.name)}</h1><p class="mut">${esc(r.sub||'')}</p>`}
 <div class="st"><div><b>${km(s.m)} km</b><span>distance</span></div><div><b>${hm(c.h)}</b><span>driving time</span></div><div><b>${s.has?Math.round(s.up)+' m':'n/a'}</b><span>climb</span></div></div>
 ${dirt===null?'':`<div class="mix" role="img" aria-label="${Math.round(dirt*100)} percent dirt"><i style="width:${dirt*100}%"></i></div><p class="sm">${Math.round(dirt*100)}% dirt, ${Math.round(100-dirt*100)}% roads. Tracks count as dirt unless the map says they are paved.</p>`}
 ${s.pr?`<div class="warn"><b>Crosses a protected area.</b> Shown green on the map. Check its rules before you go.</div>`:''}
 <div class="row" style="margin:14px 0">${planning?'<button class="b go" id="keep">Save route</button>':`<button class="b go" id="save">${sv?'Remove from saved':'Save route'}</button>`}<button class="b" id="gpx">${downloads===null&&window.claude?'Copy GPX':'Download GPX'}</button></div>
 ${s.has?`<h2>${LV[s.lv]} going, top at ${Math.round(s.hi)} m</h2><canvas id="pf" aria-label="Height profile, from ${Math.round(s.lo)} to ${Math.round(s.hi)} metres"></canvas><p class="sm" id="pft">${s.steep>=100?`About ${km(s.steep)} km is steeper than 15%, marked red.`:'Hardly anything steeper than 15%.'} Slide along to find it on the map.</p>`:''}
 ${day?stopsH(s):''}
 <h2>Getting to the start</h2><p>${q[1].toFixed(5)}, ${q[0].toFixed(5)}</p><div class="row"><a class="b" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${q[1].toFixed(5)},${q[0].toFixed(5)}">Directions</a><button class="b" id="cpos">Copy position</button></div>
 <h2>Your vehicle</h2><div class="seg">${Object.keys(VEH).map(k=>`<button data-veh="${k}" aria-pressed="${veh.type===k}">${k}</button>`).join('')}</div>
 <div class="g2">${[['tank','Tank, litres'],['use','Litres per 100 km'],['dirt','km/h on dirt'],['road','km/h on tarmac']].map(([k,t])=>`<label class="sm">${t}<input type="number" inputmode="decimal" min="1" max="300" id="v-${k}" value="${veh[k]}"></label>`).join('')}</div>
 <div id="fuel" ${c.ok?'':'class="warn"'}>${fuel(c)}</div>
 ${cu.length?`<h2>Roadbook</h2><p class="sm mut">Total and step distance in km. Black arrow is your way, grey are other exits.</p>${cu.slice(0,rbAll?999:10).map((e,i)=>`<div class="rb"><div><b>${(e.d/1000).toFixed(2)}</b><span class="sm mut">${i?'+'+((e.d-cu[i-1].d)/1000).toFixed(2):''}</span></div>${tulip(e)}<div><strong>${e.t}</strong>${e.end?'':`<br><span class="sm">${e.surf?`<span style="color:var(--dirt);font-weight:600">${e.surf}</span>, `:''}${e.nm?esc(e.nm):KIND[e.c]}</span>`}</div></div>`).join('')}${!rbAll&&cu.length>10?`<button class="b" id="rball" style="width:100%;margin-top:8px">Show all ${cu.length} steps</button>`:''}`:''}
 <div class="warn sm">Worked out from map data, not driven. Expect gates, washouts, private land and locked chains. Signs on the ground always win.</div>`}
function stopsH(s){const F=N.J.fuel.filter((f,i,a)=>!i||f[3]-a[i-1][3]>=.8),Z=N.J.sleep.filter((f,i,a)=>!a.slice(0,i).some(g=>g[0]===f[0]||(g[1]===f[1]&&Math.abs(g[2]-f[2])<.001&&Math.abs(g[3]-f[3])<.001))),L=s.m/1000,at=[0,...F.map(f=>f[3]),L];let g=[0,0];for(let i=1;i<at.length;i++)if(at[i]-at[i-1]>g[1]-g[0])g=[at[i-1],at[i]];const need=(g[1]-g[0])/100*veh.use*(1+s.up/s.m*4);
 return`<h2>Fuel on the way</h2><p>Longest stretch without fuel: <b>${Math.round(g[1]-g[0])} km</b>, from km ${Math.round(g[0])} to km ${Math.round(g[1])}. About ${Math.round(need)} litres${need>veh.tank*.7?`, close to or over your ${veh.tank} litre tank, so carry spare`:''}.</p>${F.map(f=>`<div class="stop"><b>km ${Math.round(f[3])}</b><span>${esc(f[0])}${f[4]>=.3?`, ${f[4]} km off the route`:''}</span></div>`).join('')}
 <h2>Sleeping near ${esc(area.town.split(' to ')[1])}</h2>${Z.map(f=>`<div class="stop"><b>${f[4]} km</b><span>${esc(f[0])}<br><span class="sm mut">${/camp|rv/.test(f[1])?'Campsite':'Rooms'}</span></span></div>`).join('')||'<p>None found within 6 km.</p>'}<p class="sm mut">From open map listings. Ring ahead, some may have closed.</p>`}
const fuel=c=>`<p>Needs about <b>${c.l.toFixed(1)} litres</b>, ${Math.round(c.l/veh.tank*100)}% of a full tank.${c.ok?'':' Carry spare fuel or cut it short.'}</p>`;
function planner(){if(!area)return`<h1>Plan your own route</h1><p>Choose an area, then tap the map. The route follows real tracks between your points.</p><ul class="l">${IDX.areas.map(a=>`<li><button class="r" style="grid-template-columns:1fr" data-area="${a.id}"><div><h3>${a.town}</h3><span class="sm mut">${a.hill}, ${a.trackKm.toLocaleString('en')} km of dirt track</span></div></button></li>`).join('')}</ul>`;
 const n=plan.pts.length;return`<h1>${isDay(area)?'Change '+area.hill.toLowerCase():'Plan near '+area.town}</h1><p class="mut">${n?n===1?'Start set. Tap where to go next.':`${n} points. Tap to go further.`:'Tap the map to set your start.'}</p>
 <div class="seg" style="margin:12px 0">${[['dirt','Most dirt'],['mix','Shortest'],['quick','Quickest']].map(([k,t])=>`<button data-pref="${k}" aria-pressed="${plan.pref===k}">${t}</button>`).join('')}</div>
 <label class="ck"><input type="checkbox" id="avoid" ${plan.avoid?'checked':''}>Stay off dirt in protected areas</label>
 <div class="row" style="margin-top:8px"><button class="b" id="undo" ${n?'':'disabled'}>Undo</button><button class="b" id="loop" ${n>1&&plan.pts[0]!==plan.pts[n-1]?'':'disabled'}>Back to start</button><button class="b" id="rev" ${n>1?'':'disabled'}>Reverse</button><button class="b" id="clear" ${n?'':'disabled'}>Clear</button></div>
 ${plan.route?`<label style="display:block;margin-top:14px">Name<input id="pname" maxlength="60" value="${esc(plan.name||area.town+' route')}"></label>`+detail(plan.route,true):''}`}
function savedP(){return`<h1>Saved routes</h1><p class="mut">Kept in this browser only. Download the GPX of any you can't lose.</p><label class="b" for="file" style="cursor:pointer">Open a GPX file</label><input type="file" id="file" accept=".gpx,application/gpx+xml,text/xml" style="position:absolute;opacity:0;width:1px;height:1px">
 ${saved.length?`<ul class="l">${saved.map((r,i)=>`<li><button class="r" data-saved="${i}">${thumb(r.th)}<div><h3>${esc(r.name)}</h3><span class="sm mut">${esc(r.sub||'')}</span><span class="sm">${km(r.m)} km</span></div></button><button class="x" data-del="${i}" aria-label="Delete ${esc(r.name)}">×</button></li>`).join('')}</ul>`:'<h2>Nothing saved yet</h2><p>Save a loop from Explore, plan your own, or open a GPX track from a friend or another app.</p>'}`}
const KIT=['Phone charged, GPX loaded in an offline app','Paper map or printed roadbook','Water, 3 litres each','First aid kit','Fire extinguisher','Spare wheel or plug kit, and a compressor','Recovery strap and rated shackles','Shovel or traction boards','Gloves, torch and warm layer','Helmets and goggles (quad)','Insurance and vehicle papers','Someone at home knows the route and return time'];
function safety(){return`<div class="sos"><b>112</b>Emergency number, free from any phone. Read out your position from your phone's GPS, or the start position on the route page.</div>
 <h1>Before you set off</h1>
 <div class="rule"><h3>Check today's fire danger</h3><p>On very high and maximum danger days, designated forest areas (APPS) are closed to visitors, tracks included. Alerts can close more. It changes daily and by municipality.</p><p><a href="https://www.ipma.pt/en/riscoincendio/rcm.pt/" target="_blank" rel="noopener">Fire danger map, IPMA</a><br><a href="https://fogos.pt" target="_blank" rel="noopener">Active fires, fogos.pt</a></p></div>
 <div class="rule"><h3>Stay on existing tracks</h3><p>Never cut across open ground, fields or stream beds. Leave gates as you found them, and turn back at private or no-entry signs.</p></div>
 <div class="rule"><h3>Keep off beaches, dunes and cliffs</h3><p>Motor vehicles are banned there outside marked access and parking (Decreto-Lei 159/2012, article 17).</p></div>
 <div class="rule"><h3>Parks have their own rules</h3><p>Green areas on the map are protected. Some limit or ban motor vehicles, and organised groups may need permission. Ask <a href="https://www.icnf.pt" target="_blank" rel="noopener">ICNF</a> or the town hall. The map may not show every protected site.</p></div>
 <div class="rule"><h3>Be road legal</h3><p>These loops use public roads too. You need a registered, insured vehicle and the right licence for it. Watch for walkers, horses, livestock and hunters.</p></div>
 <h2>Kit check</h2>${KIT.map((k,i)=>`<label class="ck"><input type="checkbox" data-kit="${i}" ${kit[i]?'checked':''}>${k}</label>`).join('')}<button class="b" id="kitx" style="margin-top:12px">Untick all</button>`}
function render(top){const p=$('panel'),y=p.scrollTop;nav();p.innerHTML=route?detail(route):{explore,plan:planner,saved:savedP,safety}[tab]();p.scrollTop=top?0:y;$('back').hidden=!area&&!route;$('back').textContent=isDay(area)?'Whole trip':'All Portugal';cv.classList.toggle('plan',tab==='plan'&&!!area&&!route);profile();window.claude?.hot?.snapshot?.(()=>snap())}
const snap=()=>({tab,trip:trip&&!area,area:area?.id||null,open:route?.ix??null,sv:route&&saved.findIndex(s=>s.key===route.key),pts:plan.pts,pref:plan.pref,avoid:plan.avoid,name:plan.name,filt});

// ---------- height profile ----------
function profile(){const c=$('pf');if(!c)return;const r=route||plan.route,s=r.s,w=c.clientWidth,h=c.clientHeight,x=c.getContext('2d');c.width=w*2;c.height=h*2;x.scale(2,2);const css=getComputedStyle(c),lo=s.lo,sp=Math.max(80,s.hi-lo),n=s.h.length,X=i=>i/(n-1||1)*w,Y=z=>h-20-(z-lo)/sp*(h-42);
 const col=k=>{const e=document.createElement('i');e.style.color=`var(--${k})`;c.parentNode.append(e);const z=getComputedStyle(e).color;e.remove();return z},di=col('dirt'),ac=col('acc'),ink=col('ink'),mu=col('mut');
 x.beginPath();x.moveTo(0,h-20);s.h.forEach((z,i)=>x.lineTo(X(i),Y(z)));x.lineTo(w,h-20);x.closePath();x.globalAlpha=.35;x.fillStyle=di;x.fill();x.globalAlpha=1;x.lineWidth=2.5;x.lineJoin='round';
 for(let i=1;i<n;i++){x.strokeStyle=Math.abs(s.gr[i])>15?ac:di;x.beginPath();x.moveTo(X(i-1),Y(s.h[i-1]));x.lineTo(X(i),Y(s.h[i]));x.stroke()}
 x.fillStyle=mu;x.font='500 13px Barlow,sans-serif';x.fillText('0',0,h-4);x.textAlign='right';x.fillText(km(s.m)+' km',w,h-4);x.textAlign='left';x.fillText(Math.round(s.hi)+' m',0,13);
 const mv=e=>{const t=Math.min(1,Math.max(0,(e.clientX-c.getBoundingClientRect().left)/w)),i=Math.round(t*(n-1));scrub=s.at[i];$('pft').textContent=`${(t*s.m/1000).toFixed(1)} km: ${Math.round(s.h[i])} m high, ${Math.abs(s.gr[i]).toFixed(0)}% ${s.gr[i]<0?'down':'up'}`;draw()};c.onpointermove=c.onpointerdown=mv;c.onpointerleave=()=>{scrub=null;draw()}}

// ---------- GPX ----------
const xml=s=>esc(s);
const gpx=r=>{const s=r.s||(r.s=stats(r)),k=r.area;return`<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Terra Batida" xmlns="http://www.topografix.com/GPX/1/1">\n<metadata><name>${xml(r.name)}</name><copyright author="OpenStreetMap contributors"><license>https://www.openstreetmap.org/copyright</license></copyright></metadata>\n<trk><name>${xml(r.name)}</name><trkseg>\n${r.pts.map(p=>`<trkpt lat="${p[1].toFixed(5)}" lon="${p[0].toFixed(5)}">${k?`<ele>${elev(...N.g.to(p[0],p[1])).toFixed(0)}</ele>`:p[2]?`<ele>${p[2]}</ele>`:''}</trkpt>`).join('\n')}\n</trkseg></trk></gpx>`};
async function outGpx(r){const data=gpx(r),filename=r.name.normalize('NFD').replace(/[^\w]+/g,'-').toLowerCase()+'.gpx';await saveFile(data,filename)}
async function saveFile(data,filename){
 if(downloads){try{await downloads.save({filename,data});note('GPX ready')}catch{note('Download was not saved')}return}
 if(!window.claude){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:'application/gpx+xml'}));a.download=filename;a.click();return}
 copy(data,'GPX copied. Paste it into a file ending .gpx')}
async function outTrip(){const data=`<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Terra Batida" xmlns="http://www.topografix.com/GPX/1/1">\n<metadata><name>Rio Caldo to Lagos</name><copyright author="OpenStreetMap contributors"><license>https://www.openstreetmap.org/copyright</license></copyright></metadata>\n${TRIP.map((t,i)=>`<trk><name>${esc(IDX.days[i].hill+': '+IDX.days[i].town)}</name><trkseg>\n${t.map(p=>`<trkpt lat="${p[1]}" lon="${p[0]}"><ele>${p[2]}</ele></trkpt>`).join('\n')}\n</trkseg></trk>`).join('\n')}\n</gpx>`;await saveFile(data,'rio-caldo-to-lagos.gpx')}
async function copy(t,m){try{await navigator.clipboard.writeText(t);note(m)}catch{note('Copying was blocked here')}}
async function inGpx(f){const d=new DOMParser().parseFromString(await f.text(),'text/xml'),ps=[...d.getElementsByTagNameNS('*','trkpt')];if(!ps.length)ps.push(...d.getElementsByTagNameNS('*','rtept'));
 let pts=ps.map(p=>[+p.getAttribute('lon'),+p.getAttribute('lat'),+p.getElementsByTagNameNS('*','ele')[0]?.textContent||0]).filter(p=>isFinite(p[0])&&isFinite(p[1]));if(pts.length<2)return note('No track found in that file');
 if(pts.length>4000){const k=pts.length/4000;pts=Array.from({length:4000},(_,i)=>pts[Math.floor(i*k)])}
 const nm=(d.getElementsByTagNameNS('*','trk')[0]||d).getElementsByTagNameNS('*','name')[0]?.textContent?.trim()||f.name.replace(/\.gpx$/i,'');
 const fit_=IDX.areas.find(a=>pts.every(p=>Math.abs(p[1]-a.c[0])<.107&&Math.abs(p[0]-a.c[1])*Math.cos(a.c[0]*Math.PI/180)<.107));
 const r={key:'gpx'+Date.now(),name:nm.slice(0,60),sub:fit_?fit_.hill+', from GPX':'From GPX',area:fit_?.id||null,pts};await go(r.area);r.s=stats(r);keep(r);route=r;tab='saved';render(1);fit()}
function keep(r){const th=Array.from({length:60},(_,i)=>r.pts[Math.floor(i/59*(r.pts.length-1))].slice(0,2)),o={key:r.key,name:r.name,sub:r.sub,area:r.area,m:r.s.m,th};if(r.ix)o.ix=r.ix;else o.pts=r.pts.map(p=>p.map((z,i)=>+z.toFixed(i<2?5:0)));if(r.es&&!r.ix){o.wp=r.wp;}saved.unshift(o);if(!store.set('saved',saved))note('This browser is not keeping data, so download the GPX');else note('Saved')}

// ---------- moving between views ----------
async function go(id){const my=++seqNo;if(id&&N?.id!==id){note('Loading tracks');try{await loadArea(id)}catch(e){note('Could not load that area. Try again.');throw e}$('note').hidden=true}if(my!==seqNo)throw 0;const ch=(area?.id||null)!==(id||null);if(ch){plan.pts=[];plan.route=null;plan.name='';for(const k in cache)delete cache[k]}area=id?N.a:null;if(id)trip=isDay(area)&&trip||isDay(area);G=area?N.g:PT.g;try{history.replaceState(null,'','#'+(id||'portugal'))}catch{}}
async function open_(id,i){await go(id);route=built(N.a,i);route.ix=id+':'+i;rbAll=false;scrub=null;render(1);fit()}
async function openSaved(i){const s=saved[i];if(s.ix){const[a,b]=s.ix.split(':');if(find(a))return open_(a,+b)}await go(s.area);
 route={...s};if(s.wp){const k=[plan.pref,plan.avoid];const es=[];[plan.pref,plan.avoid]=[s.wp.pref,s.wp.avoid];const nd=s.wp.pts.map(p=>{let b=0,bd=1e18;const w=N.g.to(...p);for(let j=0;j<N.J.n;j++){const d=(N.nx[j]-w[0])**2+(N.ny[j]-w[1])**2;if(d<bd){bd=d;b=j}}return b});for(let j=1;j<nd.length;j++)es.push(...(path(nd[j-1],nd[j])||[]));[plan.pref,plan.avoid]=k;const f=follow(nd[0],es);if(f.pts.length===s.pts.length)Object.assign(route,f)}
 rbAll=false;render(1);fit()}
const run=p=>Promise.resolve(p).catch(e=>{if(e)console.error(e)});
document.addEventListener('click',e=>{const t=e.target.closest('button');if(!t)return;const d=t.dataset;
 if(d.tab){if(d.tab===tab&&!route&&!area)trip=false;route=null;scrub=null;tab=d.tab;$('app').classList.remove('wide');render(1);fit()}
 else if(d.open){const[a,i]=d.open.split(':');run(open_(a,+i))}
 else if(d.area)run(go(d.area).then(()=>{render(1);fit()}));
 else if(d.saved)run(openSaved(+d.saved));
 else if(d.del){const g=saved.splice(+d.del,1);store.set('saved',saved);render();note('Deleted '+g[0].name)}
 else if(d.veh){veh={type:d.veh,...VEH[d.veh]};store.set('veh',veh);render()}
 else if(d.pref){plan.pref=d.pref;replan();render();draw()}
 else ({close(){route=null;scrub=null;render(1);fit()},totrip(){run(openTrip())},tripx(){trip=false;render(1);fit()},tgpx(){run(outTrip())},back(){if(isDay(area))return run(openTrip());trip=false;route=null;scrub=null;run(go(null).then(()=>{render(1);fit()}))},zin(){zoom(1.5)},zout(){zoom(1/1.5)},fit,big(){$('app').classList.toggle('wide');setTimeout(size,30)},
  undo(){plan.pts.pop();replan();render();draw()},clear(){plan.pts=[];replan();render();draw()},rev(){plan.pts.reverse();if(replan()){plan.pts.reverse();replan();note('A one-way road blocks the reverse')}render();draw()},loop(){plan.pts.push(plan.pts[0]);if(replan()){plan.pts.pop();replan();note('No way back found')}render();fit()},
  keep(){const r={...plan.route,key:'plan'+Date.now(),name:$('pname').value.trim()||'My route',wp:{pts:plan.pts.map(n=>N.g.back(N.nx[n],N.ny[n])),pref:plan.pref,avoid:plan.avoid}};keep(r)},
  save(){const i=saved.findIndex(x=>x.key===route.key);if(i>=0){saved.splice(i,1);store.set('saved',saved);note('Removed')}else keep(route);render()},
  gpx(){const r=route||{...plan.route,name:$('pname')?.value.trim()||'My route'};run(outGpx(r))},cpos(){const p=(route||plan.route).pts[0];copy(`${p[1].toFixed(5)}, ${p[0].toFixed(5)}`,'Position copied')},rball(){rbAll=true;render()},kitx(){kit={};store.set('kit',kit);render()},gps:locate}[t.id]?.())});
document.addEventListener('input',e=>{const t=e.target;if(t.id==='q'){filt.q=t.value;$('rows').innerHTML=rows();draw()}else if(t.id==='pname')plan.name=t.value;else if(t.id?.startsWith('v-')&&+t.value>0){veh[t.id.slice(2)]=+t.value;store.set('veh',veh);const c=vehicle((route||plan.route).s);$('fuel').className=c.ok?'':'warn';$('fuel').innerHTML=fuel(c);document.querySelectorAll('.st b')[1].textContent=hm(c.h)}});
document.addEventListener('change',e=>{const t=e.target;if(t.id==='reg'||t.id==='lv'){filt[t.id]=t.value;$('rows').innerHTML=rows();draw()}else if(t.id==='avoid'){plan.avoid=t.checked;if(replan())note('No way through with that setting');render();draw()}else if(t.dataset.kit){kit[t.dataset.kit]=t.checked;store.set('kit',kit)}else if(t.id==='file'&&t.files[0])run(inGpx(t.files[0]))});
function locate(){if(watch!==null){navigator.geolocation.clearWatch(watch);watch=null;me=null;return draw()}note('Finding you');let first=true;watch=navigator.geolocation.watchPosition(p=>{me=[p.coords.longitude,p.coords.latitude];const q=G.to(...me);if(q[0]<0||q[1]<0||q[0]>G.W||q[1]>G.H){if(first)note('You are outside this map');}else{v.x=q[0];v.y=q[1];clamp()}first=false;draw()},()=>{watch=null;note('Position is not available')},{enableHighAccuracy:true})}

// ---------- pointer, wheel and keys on the map ----------
const pt=new Map;let moved=0,pinch=0;
cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);if(!pt.size)moved=0;pt.set(e.pointerId,[e.offsetX,e.offsetY]);pinch=0});
cv.addEventListener('pointermove',e=>{const p=pt.get(e.pointerId);if(!p||!G)return;const n=[e.offsetX,e.offsetY];moved+=Math.hypot(n[0]-p[0],n[1]-p[1]);pt.set(e.pointerId,n);if(pt.size===1){if(moved<6)return;v.x-=(n[0]-p[0])/v.s;v.y-=(n[1]-p[1])/v.s;clamp();draw()}else{moved=99;const[a,b]=[...pt.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]);if(pinch)zoom(d/pinch,(a[0]+b[0])/2,(a[1]+b[1])/2);pinch=d}});
const up=e=>{const had=pt.delete(e.pointerId);pinch=0;if(!had||moved>=6||pt.size||e.type==='pointercancel'||!G)return;if(!area&&trip)return;if(!area){let b=null,bd=30;for(const a of IDX.areas){const q=scr(...G.to(a.c[1],a.c[0])),d=Math.hypot(q[0]-e.offsetX,q[1]-e.offsetY);if(d<bd){bd=d;b=a}}if(b){route=null;if(tab==='safety'||tab==='saved')tab='explore';run(go(b.id).then(()=>{render(1);fit()}))}}
 else if(tab==='plan'&&!route)addPoint(...wld(e.offsetX,e.offsetY));
 else if(!route)for(let i=0;i<area.routes.length;i++)if(built(area,i).pts.some(p=>{const q=scr(...G.to(...p));return Math.hypot(q[0]-e.offsetX,q[1]-e.offsetY)<14}))return run(open_(area.id,i))};
cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
cv.addEventListener('wheel',e=>{e.preventDefault();if(G)zoom(Math.exp(-e.deltaY*(e.ctrlKey?.01:.0018)),e.offsetX,e.offsetY)},{passive:false});
cv.addEventListener('keydown',e=>{const k={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!G)return;if(k){e.preventDefault();v.x+=k[0]*60/v.s;v.y+=k[1]*60/v.s;clamp();draw()}else if(e.key==='+'||e.key==='=')zoom(1.4);else if(e.key==='-')zoom(1/1.4);else if(e.key==='Enter'&&tab==='plan'&&area&&!route)addPoint(v.x,v.y)});
function size(){const b=$('map').getBoundingClientRect(),first=!W;const nw=b.width,nh=b.height;if(nw===W&&nh===Hh)return;const same=Math.abs(nw-W)<2&&Math.abs(nh-Hh)<2;W=nw;Hh=nh;dpr=Math.min(2,devicePixelRatio||1);cv.width=W*dpr;cv.height=Hh*dpr;if(G&&!same)fit();profile();draw()}
const ro=new ResizeObserver(size);ro.observe($('map'));
const retheme=()=>{if(!PT)return;PT.img=relief(PT.H,1100,5);if(N)N.img=relief(N.H,N.g.W/N.H.w,1.5);profile();draw()};
const mo=new MutationObserver(retheme);mo.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});matchMedia('(prefers-color-scheme: dark)').addEventListener('change',retheme);
addEventListener('hashchange',()=>{const h=location.hash.slice(1),id=IDX&&find(h)?h:null;if((area?.id||null)!==id){route=null;run(go(id).then(()=>{render(1);fit()}))}});

async function start(d){
 $('panel').innerHTML='<h1>Dirt loops across Portugal</h1><p class="mut">Loading the map.</p>';nav();
 try{const[i,H]=await Promise.all([fetch('data/index.json').then(r=>r.json()),heights('data/pt.png')]);IDX=i;PT={H,g:mode(i.b,39.6)};PT.img=relief(H,1100,5);G=PT.g}catch(e){console.error(e);$('panel').innerHTML='<h1>Map did not load</h1><p>Check your connection and reload the page.</p>';return}
 try{if(navigator.geolocation&&(document.permissionsPolicy||document.featurePolicy)?.allowsFeature('geolocation')&&window.isSecureContext&&!window.claude)$('gps').hidden=false}catch{}
 if(d?.filt)filt=d.filt;if(d?.tab)tab=d.tab;const h=location.hash.slice(1),id=d?.area||(find(h)?h:null);
 try{if(id){await go(id);if(d?.pts){Object.assign(plan,{pts:d.pts.filter(n=>n<N.J.n),pref:d.pref,avoid:d.avoid,name:d.name});replan()}}if(d?.open){const[a,i]=d.open.split(':');await open_(a,+i);return}if(d?.sv>=0&&d.sv!==null&&saved[d.sv]){await openSaved(d.sv);return}}catch(e){if(e)console.error(e)}
 if(d?.trip){run(openTrip());return}
 render(1);size();fit()}
const hot=window.claude?.hot;hot?.ready?hot.ready(start):start(hot?.data);
window.claude?.use?.('downloads').then(d=>{downloads=d;const b=$('gpx'),t=$('tgpx');if(b&&d)b.textContent='Download GPX';if(t&&d)t.textContent='Download whole trip as GPX'}).catch(()=>{});
document.fonts?.ready.then(draw);
}
