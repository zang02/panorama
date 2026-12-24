/* shared/traffic.js — движение у ЖК: машины на улицах и пешеходы у коммерции (один код для витрины-прототипа и React).
   Плотность зависит от линии коммерции (Building.line): первая линия — людно, аллея — средне, внутренняя улица и двор — редко.
   Это условная оценка для наглядности, а не замер. Расстановка детерминирована от seed; покадрово — update(dt). */
(function(root){
'use strict';
const Z=root.ZHK3D=root.ZHK3D||{};
/** Уровни проходимости: people — пешеходов на 100 м фасада (в движении), color — цвет полосы. */
const LEVEL={first:{id:'high',name:'Высокая',people:24,color:0xf97316},alley:{id:'mid',name:'Средняя',people:10,color:0xfacc15},inner:{id:'low',name:'Низкая',people:3,color:0x38bdf8},yard:{id:'low',name:'Низкая',people:1.2,color:0x38bdf8}};
const levelOf=line=>LEVEL[line]||LEVEL.inner;

/* ---------- фасады с коммерцией ---------- */
/** Фасады с коммерцией: [{ax,az,bx,bz,nx,nz,len,line}] — концы фасада в мире и нормаль наружу. units — объекты активного ЖК (для коммерции со стороны двора). */
function fronts(buildings,units){
  const back=new Set((units||[]).filter(u=>u.category==='commercial'&&u.side==='back').map(u=>u.buildingId)),out=[];
  (buildings||[]).forEach(b=>{const g=b.geometry||(root.APP&&root.APP.geometryOf?root.APP.geometryOf(b):null);if(b.kind!=='residential'||!g||!b.line)return;
    const a=(+b.rot||0)*Math.PI/180,c=Math.cos(a),s=Math.sin(a),W=(x,z)=>[b.x+x*c+z*s,b.z-x*s+z*c];
    const add=(sd,line)=>{const p=W(-g.length/2,sd*g.depth/2),q=W(g.length/2,sd*g.depth/2);out.push({ax:p[0],az:p[1],bx:q[0],bz:q[1],nx:sd*s,nz:sd*c,len:g.length,line,building:b.id});};
    add(1,b.line);if(back.has(b.id))add(-1,'yard');});
  return out;}

/* ---------- маршруты ---------- */
/** Замкнутый путь по вершинам [x,z,радиус] → точки через ~1 м: {x,z,h,v,len,n}. vmax — скорость на прямой, в поворотах медленнее. */
function route(pts,vmax){
  const P=[],n=pts.length,V=[];
  for(let i=0;i<n;i++){const p=pts[(i+n-1)%n],q=pts[i],r=pts[(i+1)%n],a=[p[0]-q[0],p[1]-q[1]],b=[r[0]-q[0],r[1]-q[1]],la=Math.hypot(a[0],a[1]),lb=Math.hypot(b[0],b[1]);
    const d=Math.min(q[2]||0,la/2,lb/2);if(d<0.05){P.push([q[0],q[1]]);V.push(q[3]||vmax);continue;}
    const A=[q[0]+a[0]/la*d,q[1]+a[1]/la*d],B=[q[0]+b[0]/lb*d,q[1]+b[1]/lb*d],k=Math.max(4,Math.ceil(d*1.6));
    for(let j=0;j<=k;j++){const t=j/k,u=1-t;P.push([u*u*A[0]+2*u*t*q[0]+t*t*B[0],u*u*A[1]+2*u*t*q[1]+t*t*B[1]]);V.push(j===k?(q[3]||vmax):Math.min(vmax,1.6+d*0.45));}}
  const X=[],Zz=[],S=[];
  for(let i=0;i<P.length;i++){const a=P[i],b=P[(i+1)%P.length],L=Math.hypot(b[0]-a[0],b[1]-a[1]),k=Math.max(1,Math.round(L));if(L<0.01)continue;
    for(let j=0;j<k;j++){X.push(a[0]+(b[0]-a[0])*j/k);Zz.push(a[1]+(b[1]-a[1])*j/k);S.push(V[i]);}}
  const m=X.length,D=new Float32Array(m+1);for(let i=0;i<m;i++){const j=(i+1)%m;D[i+1]=D[i]+Math.hypot(X[j]-X[i],Zz[j]-Zz[i]);}
  return{x:Float32Array.from(X),z:Float32Array.from(Zz),v:Float32Array.from(S),d:D,n:m,len:D[m]};}
/** Маршруты машин: ring — осевые внешних улиц {x0,x1,z0,z1}, off — смещение полосы от оси, lanes — улицы района (env lane).
    Правостороннее движение: внешняя полоса — против часовой стрелки (сверху), внутренняя — по часовой; третий маршрут заезжает во все малые улицы. */
function routes(ring,off,lanes){
  const {x0,x1,z0,z1}=ring,o=off,R=9,lo=1.6,V=11,VL=6.5,rs=[];
  rs.push({r:route([[x0-o,z0-o,R],[x0-o,z1+o,R],[x1+o,z1+o,R],[x1+o,z0-o,R]],V),head:30});
  rs.push({r:route([[x0+o,z0+o,R],[x1-o,z0+o,R],[x1-o,z1-o,R],[x0+o,z1-o,R]],V),head:44});
  // заезды: улица начинается у внешней дороги; сквозная — делится пополам (посередине — пешеходный бульвар)
  const N=[],S=[],W=[],E=[],mid=(z0+z1)/2,midX=(x0+x1)/2,near=(a,b)=>Math.abs(a-b)<16;
  (lanes||[]).forEach(e=>{const r=((+e.rot||0)%180+180)%180,h=(e.w||200)/2;
    if(Math.abs(r-90)<1){const a=e.z-h,b=e.z+h,n=near(a,z0),s=near(b,z1);if(n)N.push([e.x,(s?mid-20:b)-4]);if(s)S.push([e.x,(n?mid+20:a)+4]);}
    else if(r<1||r>179){const a=e.x-h,b=e.x+h,w=near(a,x0),q=near(b,x1);if(w)W.push([e.z,(q?midX-10:b)-4]);if(q)E.push([e.z,(w?midX+10:a)+4]);}});
  if(N.length+S.length+W.length+E.length){const p=[];
    p.push([x0+o,z0+o,R]);N.sort((a,b)=>a[0]-b[0]).forEach(q=>p.push([q[0]-lo,z0+o,5,VL],[q[0]-lo,q[1],lo,2.5],[q[0]+lo,q[1],lo,VL],[q[0]+lo,z0+o,5]));
    p.push([x1-o,z0+o,R]);E.sort((a,b)=>a[0]-b[0]).forEach(q=>p.push([x1-o,q[0]-lo,5,VL],[q[1],q[0]-lo,lo,2.5],[q[1],q[0]+lo,lo,VL],[x1-o,q[0]+lo,5]));
    p.push([x1-o,z1-o,R]);S.sort((a,b)=>b[0]-a[0]).forEach(q=>p.push([q[0]+lo,z1-o,5,VL],[q[0]+lo,q[1],lo,2.5],[q[0]-lo,q[1],lo,VL],[q[0]-lo,z1-o,5]));
    p.push([x0+o,z1-o,R]);W.sort((a,b)=>b[0]-a[0]).forEach(q=>p.push([x0+o,q[0]+lo,5,VL],[q[1],q[0]+lo,lo,2.5],[q[1],q[0]-lo,lo,VL],[x0+o,q[0]-lo,5]));
    const rt=route(p,V);rs.push({r:rt,head:125});
    // выезды с малых улиц: стоп-линия за 8 м до полосы и точка слияния (x,z) с курсом (hx,hz) — уступаем едущим по внешней улице
    const stop=(x,z,hx,hz,sx,sz)=>{let b=0,bd=1e9;for(let i=0;i<rt.n;i++){const d=Math.hypot(rt.x[i]-sx,rt.z[i]-sz);if(d<bd){bd=d;b=i;}}rt.stops.push({s:rt.d[b],x,z,hx,hz});};rt.stops=[];
    N.forEach(q=>stop(q[0]+lo,z0+o,1,0,q[0]+lo,z0+o+8));S.forEach(q=>stop(q[0]-lo,z1-o,-1,0,q[0]-lo,z1-o-8));E.forEach(q=>stop(x1-o,q[0]+lo,0,1,x1-o-8,q[0]+lo));W.forEach(q=>stop(x0+o,q[0]-lo,0,-1,x0+o+8,q[0]-lo));}
  return rs;}

/* ---------- геометрия человека ---------- */
/** Сливает части [{g, c, m}] в одну геометрию с цветом вершин. */
function merge(T,parts){const P=[],N=[],C=[],v=new T.Vector3(),nm=new T.Matrix3();
  parts.forEach(q=>{const g=q.g.index?q.g.toNonIndexed():q.g,p=g.attributes.position,n=g.attributes.normal,c=new T.Color(q.c);nm.getNormalMatrix(q.m);
    for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).applyMatrix4(q.m);P.push(v.x,v.y,v.z);v.fromBufferAttribute(n,i).applyMatrix3(nm).normalize();N.push(v.x,v.y,v.z);C.push(c.r,c.g,c.b);}});
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('normal',new T.Float32BufferAttribute(N,3));g.setAttribute('color',new T.Float32BufferAttribute(C,3));return g;}
function person(T){
  const M=(x,y,z,sx,sy,sz)=>new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion(),new T.Vector3(sx,sy,sz)),box=new T.BoxGeometry(1,1,1);
  return{torso:merge(T,[{g:new T.CylinderGeometry(0.2,0.165,0.62,8),c:0xffffff,m:M(0,1.13,0,1,1,0.66)},{g:box,c:0xf0f0f0,m:M(-0.235,1.12,0,0.085,0.6,0.11)},{g:box,c:0xf0f0f0,m:M(0.235,1.12,0,0.085,0.6,0.11)}]),
    head:merge(T,[{g:new T.SphereGeometry(0.115,8,6),c:0xe0b08c,m:M(0,1.6,0.01,1,1.15,1)},{g:new T.SphereGeometry(0.125,8,4,0,Math.PI*2,0,Math.PI*0.55),c:0x3a2a20,m:M(0,1.62,-0.012,1,1.1,1.02)}]),
    leg:merge(T,[{g:box,c:0x39445a,m:M(0,-0.4,0,0.13,0.8,0.16)},{g:box,c:0x24262b,m:M(0,-0.79,0.04,0.12,0.07,0.25)}])};}
const CLOTHES=[0xc2413b,0x2563a8,0xe6e1d6,0x3f6b52,0x8a5a9e,0xd99a2b,0x5b6472,0x2f3b52,0xb86f52,0x4aa3a8,0xd9738f,0x7a8f3c];

/** Пешеходы: маршруты по вершинам. За угол не уходят: дошёл до конца фасада — повернул назад по другой стороне тротуара; часть заходит в магазин. */
function walkers(rr,fr,extra,density,loops){
  const out=[],add=(pts,dwellAt,dwell)=>{const L=[0];for(let i=0;i<pts.length;i++){const a=pts[i],b=pts[(i+1)%pts.length];L.push(L[i]+Math.hypot(b[0]-a[0],b[1]-a[1]));}
    const v=1.05+rr()*0.55;out.push({p:pts,L,len:L[pts.length],v,t:rr()*(L[pts.length]/v+(dwell||0)),dwell:dwell||0,at:dwellAt==null?-1:dwellAt,k:rr()<0.08?0.68:0.93+rr()*0.13,ph:rr()*6.28,c:CLOTHES[Math.floor(rr()*CLOTHES.length)]});};
  fr.forEach(f=>{const n=f.len/100*levelOf(f.line).people*density,ux=(f.bx-f.ax)/f.len,uz=(f.bz-f.az)/f.len,W=(t,o)=>[f.ax+ux*t+f.nx*o,f.az+uz*t+f.nz*o];
    const m=Math.floor(n)+(rr()<n%1?1:0);
    for(let i=0;i<m;i++){const o1=0.75+rr()*0.65,o2=1.55+rr()*0.65;
      if(rr()<0.3){const d=5+rr()*(f.len-10),a=rr()<0.5?1:f.len-1;add([W(a,o1),W(d,o1),W(d,-0.7),W(d+(a<d?-0.4:0.4),o2),W(a,o2)],2,5+rr()*14);}
      else{const a=rr()*f.len*0.35,b=f.len-rr()*f.len*0.35;add([W(a,o1),W(b,o1),W(b,o2),W(a,o2)]);}}});
  (extra||[]).forEach(e=>{const n=Math.round(e.len/100*e.people*density),ux=(e.bx-e.ax)/e.len,uz=(e.bz-e.az)/e.len,W=(t,o)=>[e.ax+ux*t-uz*o,e.az+uz*t+ux*o];
    for(let i=0;i<n;i++){const h=e.half,o1=(0.15+rr()*0.85)*h,o2=-(0.15+rr()*0.85)*h,a=rr()*(e.len-30),b=Math.min(e.len,a+60+rr()*120);add([W(a,o1),W(b,o1),W(b,o2),W(a,o2)]);}});
  (loops||[]).forEach(l=>{const n=Math.round(30*density);for(let i=0;i<n;i++){const cx=l.reduce((s,p)=>s+p[0],0)/l.length,cz=l.reduce((s,p)=>s+p[1],0)/l.length,k=0.985+rr()*0.03,p=l.map(q=>[cx+(q[0]-cx)*k,cz+(q[1]-cz)*k]);add(rr()<0.5?p:p.reverse());}});
  return out;}

/** Полосы «Проходимость» вдоль фасадов: один меш, цвет — по уровню. */
function heat(T,fr,y){
  const P=[],C=[],w=6;fr.forEach(f=>{const c=new T.Color(levelOf(f.line).color),q=(e,o)=>[(e?f.bx:f.ax)+f.nx*o,y,(e?f.bz:f.az)+f.nz*o],a=q(0,0.15),b=q(1,0.15),d=q(1,w),e=q(0,w);
    [a,b,d,a,d,e].forEach(p=>{P.push(p[0],p[1],p[2]);C.push(c.r,c.g,c.b);});});
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('color',new T.Float32BufferAttribute(C,3));
  const m=new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:0.72,depthWrite:false,side:T.DoubleSide,toneMapped:false}));m.name='footfall';m.renderOrder=3;m.raycast=()=>{};return m;}

/** Строит движение. opts: {ring:{x0,x1,z0,z1}, off, buildings, units, lanes, promenades, loops — дорожки вокруг озёр, seed, density=1, y:{road,lane,walk}, shadow, cars=true}.
    Возвращает {group, update(dt), setHeat(v), setMoving(v), stats, dispose}. */
function build(T,opts){
  const o=opts,rr=Z.rng(Z.hash('traffic|'+(o.seed||''))),dens=o.density==null?1:o.density,Y=Object.assign({road:0.16,lane:0.25,walk:0.2},o.y||{}),grp=new T.Group();grp.name='traffic';
  const fr=fronts(o.buildings,o.units),mov=new T.Group();grp.add(mov);
  /* машины */
  const cars=[],inst=[];
  if(o.ring&&o.cars!==false&&Z.carAssets){
    const models=['sedan','suv','hatchback-sports','sedan-sports','suv-luxury','taxi','van'],W=[5,4,4,2,2,2,1],sum=W.reduce((a,b)=>a+b,0);
    const pick=()=>{let t=rr()*sum;for(let i=0;i<W.length;i++){t-=W[i];if(t<0)return i;}return 0;};
    routes(o.ring,o.off==null?1.35:o.off,o.lanes).forEach((q,ri)=>{const head=q.head/Math.max(0.2,dens),n=Math.max(1,Math.floor(q.r.len/head)),st=q.r.len/n;
      for(let i=0;i<n;i++)cars.push({r:q.r,ri,s:i*st+rr()*Math.max(0,st-14),v:6,k:0,m:pick(),x:0,z:0,hx:0,hz:1,wait:0});});
    const mat=Z.carAssets.material(T);
    models.forEach((name,mi)=>{const list=cars.filter(c=>c.m===mi);if(!list.length)return;const im=new T.InstancedMesh(Z.carAssets.geometry(T,name),mat,list.length);
      im.frustumCulled=false;im.castShadow=!!o.shadow;im.raycast=()=>{};im.name='traffic-'+name;if(T.DynamicDrawUsage)im.instanceMatrix.setUsage(T.DynamicDrawUsage);mov.add(im);inst.push({im,list});});}
  const R=o.ring,inside=(x,z)=>R&&x>R.x0+6&&x<R.x1-6&&z>R.z0+6&&z<R.z1-6;
  const locate=c=>{const r=c.r;c.s=((c.s%r.len)+r.len)%r.len;let k=c.k;if(r.d[k]>c.s)k=0;while(k<r.n-1&&r.d[k+1]<=c.s)k++;c.k=k;const j=(k+1)%r.n,L=r.d[k+1]-r.d[k]||1,t=(c.s-r.d[k])/L;
    c.x=r.x[k]+(r.x[j]-r.x[k])*t;c.z=r.z[k]+(r.z[j]-r.z[k])*t;
    // курс — по точке впереди: повороты плавные
    const a=(k+2)%r.n,b=(k+r.n-1)%r.n,dx=r.x[a]-r.x[b],dz=r.z[a]-r.z[b],l=Math.hypot(dx,dz)||1;c.hx=dx/l;c.hz=dz/l;c.lim=Math.min(r.v[k],r.v[(k+5)%r.n],r.v[(k+9)%r.n]+1.5);};
  const stepCars=dt=>{
    for(let i=0;i<cars.length;i++){const c=cars[i];let v=c.lim;
      for(let j=0;j<cars.length;j++){if(i===j)continue;const q=cars[j],dx=q.x-c.x,dz=q.z-c.z;if(dx>16||dx<-16||dz>16||dz<-16)continue;
        const f=dx*c.hx+dz*c.hz;if(f<=0||f>16)continue;const lat=Math.abs(dx*c.hz-dz*c.hx);if(lat>1.75)continue;const dot=q.hx*c.hx+q.hz*c.hz;if(dot<-0.5)continue;
        if(dot<0.6&&(i<j||c.wait>3))continue; // пересечение курсов: уступает машина с большим номером, но не дольше 3 с
        v=Math.min(v,Math.max(0,(f-6.6)*1.1));}
      if(c.r.stops)for(const p of c.r.stops){const g=p.s-c.s;if(g<0||g>20)continue;
        if(cars.some(q=>{if(q===c||q.hx*p.hx+q.hz*p.hz<0.5)return false;const dx=q.x-p.x,dz=q.z-p.z,al=dx*p.hx+dz*p.hz;return al>-30&&al<9&&Math.abs(dx*p.hz-dz*p.hx)<1.7;}))v=Math.min(v,Math.max(0,(g-0.5)*0.7));}
      c.wait=v<0.3?c.wait+dt:c.wait>3&&c.wait<6?c.wait+dt:0;
      c.v+=Math.max(-7*dt,Math.min(2.4*dt,v-c.v));}
    cars.forEach(c=>{c.s+=c.v*dt;locate(c);});};
  const drawCars=()=>inst.forEach(q=>{const a=q.im.instanceMatrix.array;q.list.forEach((c,i)=>{const k=i*16;a[k]=c.hz;a[k+1]=0;a[k+2]=-c.hx;a[k+3]=0;a[k+4]=0;a[k+5]=1;a[k+6]=0;a[k+7]=0;a[k+8]=c.hx;a[k+9]=0;a[k+10]=c.hz;a[k+11]=0;
    a[k+12]=c.x;a[k+13]=inside(c.x,c.z)?Y.lane:Y.road;a[k+14]=c.z;a[k+15]=1;});q.im.instanceMatrix.needsUpdate=true;});
  /* пешеходы */
  const extra=(o.promenades||[]).map(e=>{const a=(+e.rot||0)*Math.PI/180,h=(e.w||200)/2-6;return{ax:e.x-Math.cos(a)*h,az:e.z+Math.sin(a)*h,bx:e.x+Math.cos(a)*h,bz:e.z-Math.sin(a)*h,len:2*h,half:3,people:5};});
  const ps=walkers(rr,fr,extra,dens,o.loops),G=person(T),pm=[];
  if(ps.length){const mk=(g,color)=>{const im=new T.InstancedMesh(g,new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:0.9}),ps.length);im.frustumCulled=false;im.raycast=()=>{};if(T.DynamicDrawUsage)im.instanceMatrix.setUsage(T.DynamicDrawUsage);
      if(color){const c=new T.Color();ps.forEach((p,i)=>im.setColorAt(i,c.set(p.c)));}mov.add(im);pm.push(im);return im;};
    const t=mk(G.torso,true);t.name='people';mk(G.head);mk(G.leg);mk(G.leg);}
  /* тень-пятно под людьми — всегда, под машинами — когда карта теней их не рисует (React обновляет тени реже кадров движения) */
  let blob=null;const nc=o.shadow?0:cars.length,bn=nc+ps.length;
  if(bn){const g=new T.PlaneGeometry(1,1);g.rotateX(-Math.PI/2);blob=new T.InstancedMesh(g,new T.MeshBasicMaterial({color:0x10151c,transparent:true,opacity:0.32,depthWrite:false}),bn);blob.frustumCulled=false;blob.raycast=()=>{};blob.name='traffic-shadow';blob.renderOrder=1;if(T.DynamicDrawUsage)blob.instanceMatrix.setUsage(T.DynamicDrawUsage);mov.add(blob);}
  const spot=(i,x,y,z,hx,hz,w,l)=>{const a=blob.instanceMatrix.array,k=i*16;a[k]=hz*w;a[k+1]=0;a[k+2]=-hx*w;a[k+3]=0;a[k+4]=0;a[k+5]=1;a[k+6]=0;a[k+7]=0;a[k+8]=hx*l;a[k+9]=0;a[k+10]=hz*l;a[k+11]=0;a[k+12]=x;a[k+13]=y+0.02;a[k+14]=z;a[k+15]=1;};
  const drawSpots=()=>{if(!blob)return;if(nc)cars.forEach((c,i)=>spot(i,c.x,inside(c.x,c.z)?Y.lane:Y.road,c.z,c.hx,c.hz,2.0,4.8));ps.forEach((p,i)=>spot(nc+i,p.x,Y.walk,p.z,p.hx,p.hz,p.on?0.5:0,p.on?0.5:0));blob.instanceMatrix.needsUpdate=true;};
  const stepPeople=dt=>{if(!ps.length)return;const A=pm.map(m=>m.instanceMatrix.array);
    ps.forEach((p,i)=>{p.t+=dt;const T0=p.len/p.v+p.dwell;p.t%=T0;let s=p.t*p.v,hid=false;
      if(p.dwell){const at=p.L[p.at],t0=at/p.v;if(p.t>t0){if(p.t<t0+p.dwell){hid=true;s=at;}else s=(p.t-p.dwell)*p.v;}}
      let k=0;while(k<p.p.length-1&&p.L[k+1]<=s)k++;const a=p.p[k],b=p.p[(k+1)%p.p.length],L=p.L[k+1]-p.L[k]||1,f=(s-p.L[k])/L,x=a[0]+(b[0]-a[0])*f,z=a[1]+(b[1]-a[1])*f,hx=(b[0]-a[0])/L,hz=(b[1]-a[1])/L;
      p.x=x;p.z=z;p.hx=hx;p.hz=hz;p.on=!hid;const S=hid?0:p.k,ph=s*4.4/p.k+p.ph,y=Y.walk+Math.abs(Math.sin(ph))*0.025,j=i*16;
      for(let q=0;q<2;q++){const m=A[q];m[j]=hz*S;m[j+1]=0;m[j+2]=-hx*S;m[j+3]=0;m[j+4]=0;m[j+5]=S;m[j+6]=0;m[j+7]=0;m[j+8]=hx*S;m[j+9]=0;m[j+10]=hz*S;m[j+11]=0;m[j+12]=x;m[j+13]=y;m[j+14]=z;m[j+15]=1;}
      for(let q=0;q<2;q++){const m=A[2+q],an=Math.sin(ph)*0.5*(q?1:-1),ca=Math.cos(an),sa=Math.sin(an),lx=(q?0.085:-0.085)*S;
        m[j]=hz*S;m[j+1]=0;m[j+2]=-hx*S;m[j+3]=0;m[j+4]=hx*sa*S;m[j+5]=ca*S;m[j+6]=hz*sa*S;m[j+7]=0;m[j+8]=hx*ca*S;m[j+9]=-sa*S;m[j+10]=hz*ca*S;m[j+11]=0;m[j+12]=x+hz*lx;m[j+13]=y+0.83*S;m[j+14]=z-hx*lx;m[j+15]=1;}});
    pm.forEach(m=>{m.instanceMatrix.needsUpdate=true;});};
  const H=fr.length?heat(T,fr,Y.walk+0.24):null;if(H){H.visible=false;grp.add(H);}
  cars.forEach(locate);for(let i=0;i<40;i++)stepCars(0.1); // разъехались с тесных мест до первого кадра
  drawCars();stepPeople(0.01);drawSpots();
  return{group:grp,update(dt){dt=Math.min(0.1,Math.max(0,dt));if(!mov.visible||!dt)return;stepCars(dt);drawCars();stepPeople(dt);drawSpots();},
    setHeat(v){if(H)H.visible=!!v;},setMoving(v){mov.visible=!!v;},
    stats:{cars:cars.length,people:ps.length,fronts:fr.length,byLine:fr.reduce((s,f)=>{s[f.line]=(s[f.line]||0)+Math.round(f.len);return s;},{})},cars,
    dispose(){inst.forEach(q=>q.im.dispose&&q.im.dispose());pm.forEach(m=>{m.material.dispose();m.dispose&&m.dispose();});[G.torso,G.head,G.leg].forEach(g=>g.dispose());if(blob){blob.geometry.dispose();blob.material.dispose();}if(H){H.geometry.dispose();H.material.dispose();}}};}
Z.traffic={LEVEL,levelOf,fronts,routes,build};
})(typeof globalThis!=='undefined'?globalThis:this);
