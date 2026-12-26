/* scene/site.js — площадка ЖК: геометрия корпуса по шаблону (как contract/tools/layouts.py), габариты квартала,
   земля, газон, улицы вокруг квартала, дворовые дорожки, аллеи деревьев. Всё считается от корпусов, а не от констант. */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const rnd1=v=>Math.round(v*100)/100;

/** Поворот корпуса/объекта в радианах: по контракту rot хранится в градусах. */
function rotRad(r){return(+r||0)*Math.PI/180;}

function sectionFloors(b){const n=+b.sections||1,sf=b.sectionFloors;return sf&&sf.length?sf.map(Number):Array(n).fill(+b.floors);}
/** Геометрия корпуса: b.geometry от сервера либо расчёт по каталогу APP.LAYOUTS; null — корпус-сетка прототипа. */
function geometryOf(b){
  if(b.geometry)return b.geometry;
  const lay=APP.LAYOUTS&&APP.LAYOUTS[b.layout||''];
  if(!lay||b.kind!=='residential')return null;
  const key=[b.layout,b.sections,JSON.stringify(b.sectionFloors),b.floors,JSON.stringify(b.joints||null)].join('|');
  if(b._geoKey===key&&b._geo)return b._geo;
  const fl=sectionFloors(b),L=lay.sectionLength*fl.length,h=lay.floorHeight,g=lay.groundFloorHeight;
  const sections=[],cores=[],entrances=[];
  fl.forEach((f,i)=>{const x0=-L/2+i*lay.sectionLength,sp=window.ZHK3D.sections.plan(lay,b,i,fl.length),c=sp.core,en=sp.entrance;
    const fy=[0];let y=0;for(let n=1;n<=f;n++){y+=n===1?g:(lay.edgeFloorHeight!=null&&(n===2||n===f)?lay.edgeFloorHeight:h);fy.push(Math.round(y*100)/100);} // отметки этажей (контракт 1.6)
    sections.push({index:i+1,x0:rnd1(x0),x1:rnd1(x0+lay.sectionLength),floors:f,height:fy[f],floorY:fy});
    cores.push({section:i+1,x0:rnd1(x0+c.x0),x1:rnd1(x0+c.x1),z0:c.z0,z1:c.z1});
    entrances.push({section:i+1,side:'back',from:rnd1(x0+en.x0),to:rnd1(x0+en.x1)});});
  const geo={layout:lay.id,length:rnd1(L),depth:lay.depth,floorHeight:h,groundFloorHeight:g,ceiling:lay.ceiling,
    groundCommercial:lay.groundCommercial,corridor:lay.corridor,sections,cores,entrances};
  if(lay.edgeFloorHeight!=null){geo.edgeFloorHeight=lay.edgeFloorHeight;geo.edgeCeiling=lay.edgeCeiling;}
  Object.defineProperty(b,'_geo',{value:geo,enumerable:false,configurable:true,writable:true});
  Object.defineProperty(b,'_geoKey',{value:key,enumerable:false,configurable:true,writable:true});
  return geo;
}

/** Размеры плана корпуса {w,d} в его системе координат (w вдоль x, d вдоль z). */
function footprint(b,S){
  const g=b.kind==='residential'&&geometryOf(b);
  if(g)return{w:g.length,d:g.depth};
  if(b.kind==='parking'){const n=b.perFloor,t=b.ptype||'above';return t==='guest'?{w:n*2.8+3,d:8}:t==='underground'?{w:n*2.6+3,d:8}:{w:n*2.6+2,d:7};}
  const d=(S||APP.Scene)._dims(b);return{w:d.bw,d:d.bd};
}
function toWorld(b,x,z){const a=rotRad(b.rot),c=Math.cos(a),s=Math.sin(a);return[b.x+x*c+z*s,b.z-x*s+z*c];}
function normalWorld(b,nx,nz){const a=rotRad(b.rot),c=Math.cos(a),s=Math.sin(a);return[nx*c+nz*s,-nx*s+nz*c];}
function buildingHeight(b){
  const g=b.kind==='residential'&&geometryOf(b);
  if(g)return Math.max(...g.sections.map(s=>s.height))+3;
  if(b.kind==='parking')return b.ptype==='underground'?2:b.floors*1.7;
  return APP.GFH+(b.floors-1)*APP.FH;
}

/** Габариты квартала по корпусам: ограничивающий прямоугольник в мире, центр, радиус, высота. Подземный паркинг не считается. */
function info(active,S){
  const bs=active.buildings.filter(b=>!(b.kind==='parking'&&b.ptype==='underground'));
  const list=(bs.length?bs:active.buildings).map(b=>{
    const f=footprint(b,S),pts=[[-f.w/2,-f.d/2],[f.w/2,-f.d/2],[f.w/2,f.d/2],[-f.w/2,f.d/2]].map(p=>toWorld(b,p[0],p[1]));
    return{b,w:f.w,d:f.d,pts};});
  if(!list.length)return{minX:-20,maxX:20,minZ:-20,maxZ:20,cx:0,cz:0,hw:20,hd:20,R:30,maxH:12,list:[]};
  let minX=1e9,maxX=-1e9,minZ=1e9,maxZ=-1e9;
  list.forEach(o=>o.pts.forEach(p=>{minX=Math.min(minX,p[0]);maxX=Math.max(maxX,p[0]);minZ=Math.min(minZ,p[1]);maxZ=Math.max(maxZ,p[1]);}));
  const cx=(minX+maxX)/2,cz=(minZ+maxZ)/2,hw=(maxX-minX)/2,hd=(maxZ-minZ)/2;
  const maxH=Math.max(10,...active.buildings.filter(b=>b.kind==='residential').map(buildingHeight));
  return{minX,maxX,minZ,maxZ,cx,cz,hw,hd,R:Math.max(30,Math.hypot(hw,hd)),maxH,list};
}
/** Улицы вокруг квартала: [{x0,x1,z0,z1,dir}] — проезжая часть; тротуары — по 3 м с внутренней стороны. */
const LAWN_PAD=12,WALK=3,VERGE=2.5,ROAD_W=10,SPUR=140;
function roads(inf){
  const a=LAWN_PAD+WALK+VERGE,x0=inf.minX-a,x1=inf.maxX+a,z0=inf.minZ-a,z1=inf.maxZ+a;
  return[
    {x0:x0-SPUR,x1:x1+SPUR,z0:z1,z1:z1+ROAD_W,dir:'x'},{x0:x0-SPUR,x1:x1+SPUR,z0:z0-ROAD_W,z1:z0,dir:'x'},
    {x0:x1,x1:x1+ROAD_W,z0:z0-SPUR,z1:z1+SPUR,dir:'z'},{x0:x0-ROAD_W,x1:x0,z0:z0-SPUR,z1:z1+SPUR,dir:'z'}];
}
function hash(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}return h>>>0;}
function rng(seed){let a=seed||1;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}

/** Входы в подъезды в мире: [{x,z,nx,nz,b}] — у корпусов с геометрией на фасаде back (двор), иначе — у центра фасада front. */
function entrances(active){
  const out=[];
  active.buildings.forEach(b=>{
    if(b.kind!=='residential')return;
    const g=geometryOf(b);
    if(g){(g.entrances||[]).forEach(e=>{const sd=e.side==='front'?1:-1,xc=(e.from+e.to)/2;
      const p=toWorld(b,xc,sd*g.depth/2),n=normalWorld(b,0,sd);out.push({x:p[0],z:p[1],nx:n[0],nz:n[1],b});});}
    else{const d=APP.Scene._dims(b),p=toWorld(b,0,d.bd/2),n=normalWorld(b,0,1);out.push({x:p[0],z:p[1],nx:n[0],nz:n[1],b});}
  });
  return out;
}

/** Строит всё наземное окружение корпусов и возвращает {group, info, roads}. */
/** Очереди-квадраты: группы жилых корпусов по Building.phase → [{phase, cx, cz, hw, hd, bs}] (центр и полуразмеры по корпусам). */
function phaseBoxes(c,S){
  const by=new Map();(c.buildings||[]).forEach(b=>{if(b.kind!=='residential'||!b.phase)return;if(!by.has(b.phase))by.set(b.phase,[]);by.get(b.phase).push(b);});
  return[...by.keys()].sort().map(ph=>{const bs=by.get(ph),inf=info({buildings:bs},S);
    return{phase:ph,cx:inf.cx,cz:inf.cz,hw:inf.hw,hd:inf.hd,minX:inf.minX,maxX:inf.maxX,minZ:inf.minZ,maxZ:inf.maxZ,bs,maxH:inf.maxH};});
}
/** Инстансинг деревьев: один InstancedMesh на стволы и один на кроны; list — [x,z,масштаб]. */
function treeInst(S,list,y0){
  const T=S.three,g=new T.Group(),n=list.length;if(!n)return g;
  const tm=new T.InstancedMesh(new T.CylinderGeometry(0.14,0.2,1.2,6),new T.MeshStandardMaterial({name:'trunk',color:0x5a3a1a}),n);
  const lm=new T.InstancedMesh(new T.DodecahedronGeometry(1.1,0),new T.MeshStandardMaterial({name:'leaf',color:0x2f7d37,roughness:0.85}),n);
  const m=new T.Matrix4(),q=new T.Quaternion(),p=new T.Vector3(),sc=new T.Vector3();
  list.forEach((t,i)=>{sc.setScalar(t[2]);p.set(t[0],y0+0.6*t[2],t[1]);m.compose(p,q,sc);tm.setMatrixAt(i,m);p.set(t[0],y0+1.8*t[2],t[1]);m.compose(p,q,sc);lm.setMatrixAt(i,m);});
  lm.castShadow=true;tm.castShadow=false;lm.receiveShadow=tm.receiveShadow=true;g.add(tm,lm);g.userData.trees=n;return g;
}

function build(S,active,neighbors){
  neighbors=neighbors||[];
  const T=S.three,g=new T.Group(),inf=info(active,S);
  // район (v1.7): земля и внешние улицы — по объединению корпусов активного ЖК и соседей
  const inU=neighbors.length?info({buildings:active.buildings.concat(...neighbors.map(n=>n.buildings))},S):inf,rs=roads(inU);
  const M=(name,color,r)=>new T.MeshStandardMaterial({name,color,roughness:r==null?0.9:r});
  const mLawn=M('lawn',0x3e6b39,0.95),mPath=M('path',0xb9b0a0),mRoad=M('road',0x2f343b),mMark=M('roadmark',0xe6edf2),mWalk=M('path',0xc4bcae),mApron=M('path',0xaaa292);
  // фото-текстуры (shared/textures.js): газон, дорожки, тротуары, отмостки; улицы — асфальт с разметкой (ось дороги = вертикаль текстуры)
  const Z3=window.ZHK3D||{},PH=Z3.photoMat||(m=>m),marks=[];
  PH(mLawn,'grass',{tint:0.45});PH(mPath,'paving-grey',{tint:0.25});PH(mWalk,'concrete-rough',{tint:0.3,normal:false});PH(mApron,'tiles-sand',{tint:0.3});
  const roadMat=()=>PH(M('road',0x2f343b),'asphalt-road',{sizeM:[ROAD_W,8],off:[0.5,0],rot:1,tint:0.2}),
    roadMatZ=()=>PH(M('road',0x2f343b),'asphalt-road',{sizeM:[ROAD_W,8],off:[0.5,0],rot:0,tint:0.2});
  // отверстия в земле под рампы подземного паркинга (мировой прямоугольник; рампа по осям корпуса)
  const holes=[];
  active.buildings.forEach(b=>{const r=b.kind==='parking'&&b.geometry&&b.geometry.type==='underground'&&b.geometry.ramp;if(!r)return;
    const xs=r.x0<r.x1?[r.x0-0.45,r.x1]:[r.x1,r.x0+0.45],zs=[r.z0-0.4,r.z1+0.4],pts=[];xs.forEach(x=>zs.forEach(z=>pts.push(toWorld(b,x,z))));
    const H={x0:Math.min(...pts.map(p=>p[0])),x1:Math.max(...pts.map(p=>p[0])),z0:Math.min(...pts.map(p=>p[1])),z1:Math.max(...pts.map(p=>p[1]))};
    holes.push(H);});
  const box=(w,h,d,mat,x,y,z,ry,shadow)=>{
    const mk=(w2,d2,x2,z2)=>{const m=new T.Mesh(new T.BoxGeometry(w2,h,d2),mat);m.position.set(x2,y,z2);if(ry)m.rotation.y=ry;m.receiveShadow=true;if(shadow)m.castShadow=true;g.add(m);return m;};
    if(ry||!holes.length||y+h/2>0.25)return mk(w,d,x,z);
    let rects=[[x-w/2,x+w/2,z-d/2,z+d/2]];
    holes.forEach(H=>{const out=[];rects.forEach(R=>{
      if(H.x0>=R[1]||H.x1<=R[0]||H.z0>=R[3]||H.z1<=R[2]){out.push(R);return;}
      if(H.x0>R[0])out.push([R[0],H.x0,R[2],R[3]]);if(H.x1<R[1])out.push([H.x1,R[1],R[2],R[3]]);
      const a0=Math.max(R[0],H.x0),a1=Math.min(R[1],H.x1);
      if(H.z0>R[2])out.push([a0,a1,R[2],H.z0]);if(H.z1<R[3])out.push([a0,a1,H.z1,R[3]]);});rects=out;});
    let first=null;rects.forEach(R=>{if(R[1]-R[0]<0.01||R[3]-R[2]<0.01)return;const m=mk(R[1]-R[0],R[3]-R[2],(R[0]+R[1])/2,(R[2]+R[3])/2);if(!first)first=m;});
    return first;};
  // газон: по объединению корпусов района (активный ЖК и соседи); у одиночного ЖК — по его корпусам
  const lx0=inU.minX-LAWN_PAD,lx1=inU.maxX+LAWN_PAD,lz0=inU.minZ-LAWN_PAD,lz1=inU.maxZ+LAWN_PAD;
  box(lx1-lx0,0.14,lz1-lz0,mLawn,(lx0+lx1)/2,0.07,(lz0+lz1)/2);
  // тротуары по периметру площадки и улицы
  const wk=WALK;
  box(lx1-lx0+2*wk,0.18,wk,mWalk,(lx0+lx1)/2,0.09,lz1+wk/2);box(lx1-lx0+2*wk,0.18,wk,mWalk,(lx0+lx1)/2,0.09,lz0-wk/2);
  box(wk,0.18,lz1-lz0,mWalk,lx1+wk/2,0.09,(lz0+lz1)/2);box(wk,0.18,lz1-lz0,mWalk,lx0-wk/2,0.09,(lz0+lz1)/2);
  // перекрёстки целиком принадлежат дорогам вдоль x: дороги вдоль z режутся на куски между ними (нет наложения разметки)
  const xRoads=rs.filter(q=>q.dir==='x'),pieces=[];
  rs.forEach(q=>{
    if(q.dir==='x'){pieces.push(q);return;}
    let segs=[[q.z0,q.z1]];
    xRoads.forEach(r=>{const n=[];segs.forEach(sg=>{if(r.z1<=sg[0]||r.z0>=sg[1]){n.push(sg);return;}if(r.z0>sg[0])n.push([sg[0],r.z0]);if(r.z1<sg[1])n.push([r.z1,sg[1]]);});segs=n;});
    segs.forEach(sg=>{if(sg[1]-sg[0]>0.05)pieces.push(Object.assign({},q,{z0:sg[0],z1:sg[1]}));});});
  const markAt=[],rmX=Z3.photoMat?roadMat():mRoad,rmZ=Z3.photoMat?roadMatZ():mRoad;
  pieces.forEach(q=>{
    const w=q.x1-q.x0,d=q.z1-q.z0,rm=q.dir==='x'?rmX:rmZ;
    const rb=box(w,0.16,d,rm,(q.x0+q.x1)/2,0.08,(q.z0+q.z1)/2);
    // разметка по оси (процедурная; прячется, когда загрузился фото-асфальт)
    if(q.dir==='x'){const zc=(q.z0+q.z1)/2;for(let x=q.x0+4;x<q.x1-2;x+=7)markAt.push([3.4,0.25,x,zc]);}
    else{const xc=(q.x0+q.x1)/2;for(let z=q.z0+4;z<q.z1-2;z+=7)markAt.push([0.25,3.4,xc,z]);}
  });
  // осевая разметка — один InstancedMesh на все улицы (сотни полос)
  if(markAt.length){const im=new T.InstancedMesh(new T.BoxGeometry(1,0.18,1),mMark,markAt.length),mx=new T.Matrix4(),sc=new T.Vector3(),ps=new T.Vector3(),qq=new T.Quaternion();
    markAt.forEach((m,i)=>{sc.set(m[0],1,m[1]);ps.set(m[2],0.1,m[3]);mx.compose(ps,qq,sc);im.setMatrixAt(i,mx);});im.receiveShadow=true;g.add(im);marks.push(im);}
  if(Z3.whenTex)Z3.whenTex('asphalt-road',ok=>{if(ok)marks.forEach(m=>{if(m)m.visible=false;});});
  // отмостки у корпусов активного ЖК (кроме подземного паркинга)
  inf.list.forEach(o=>{const a=rotRad(o.b.rot);box(o.w+5,0.2,o.d+5,mApron,o.b.x,0.1,o.b.z,a);});
  const inHole=(x,z,pad)=>holes.some(H=>x>H.x0-pad&&x<H.x1+pad&&z>H.z0-pad&&z<H.z1+pad);
  const segHole=(ax,az,bx,bz,pad)=>{const n=Math.max(2,Math.ceil(Math.hypot(bx-ax,bz-az)/2));for(let i=0;i<=n;i++)if(inHole(ax+(bx-ax)*i/n,az+(bz-az)*i/n,pad))return true;return false;};
  // дворовые дорожки: у каждой очереди (квадрата) — от подъездов к кольцу вокруг центра двора; без очередей — один двор ЖК
  const yard=(active.env||[]).find(e=>e.type==='courtyard');
  const phs=phaseBoxes(active,S),groups=phs.length?phs.map(p=>({yc:[p.cx,p.cz],inner:Math.min(p.hw,p.hd)-17,bs:new Set(p.bs)})):[{yc:yard?[yard.x,yard.z]:[inf.cx,inf.cz],inner:Math.min(inf.hw,inf.hd),bs:null}];
  const pathBox=(ax,az,bx,bz,w)=>{const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);if(len<0.3||segHole(ax,az,bx,bz,1.2))return;
    box(len,0.06,w,mPath,(ax+bx)/2,0.15,(az+bz)/2,-Math.atan2(dz,dx));};
  const ents=entrances(active);
  groups.forEach(G=>{
    const yc=G.yc,ringR=Math.max(4,Math.min(14,G.inner*0.35)),mine=ents.filter(e=>!G.bs||G.bs.has(e.b));
    mine.forEach(e=>{
      const p1=[e.x+e.nx*9,e.z+e.nz*9];pathBox(e.x+e.nx*1.5,e.z+e.nz*1.5,p1[0],p1[1],2.6);
      const dx=yc[0]-p1[0],dz=yc[1]-p1[1],len=Math.hypot(dx,dz);
      if(len>ringR+1.5)pathBox(p1[0],p1[1],yc[0]-dx/len*ringR,yc[1]-dz/len*ringR,2.4);
    });
    if(mine.length>1&&!inHole(yc[0],yc[1],ringR+1.5)){const ring=new T.Mesh(new T.RingGeometry(ringR-1.2,ringR+1.2,48),mPath);ring.rotation.x=-Math.PI/2;ring.position.set(yc[0],0.18,yc[1]);ring.receiveShadow=true;g.add(ring);}
    G.ringR=ringR;
  });
  const yc=groups[0].yc,ringR=groups[0].ringR;
  // соседние ЖК района: двор очереди — только покрытие (кольцо и пятно плитки) и деревья
  const nbTrees=[];
  neighbors.forEach(n=>{phaseBoxes(n,S).forEach(p=>{const inner=Math.min(p.hw,p.hd)-17,R=Math.max(4,Math.min(14,inner*0.35));
    const ring=new T.Mesh(new T.RingGeometry(R-1.2,R+1.2,36),mPath);ring.rotation.x=-Math.PI/2;ring.position.set(p.cx,0.18,p.cz);g.add(ring);
    const r2=rng(hash(n.id+p.phase));for(let i=0;i<7;i++){const a=r2()*Math.PI*2,rr2=R+4+r2()*Math.max(2,inner-R-8);nbTrees.push([p.cx+Math.cos(a)*rr2,p.cz+Math.sin(a)*rr2*(p.hd/p.hw),0.8+r2()*0.5]);}});});
  // деревья: вдоль внешних улиц района, вдоль фасадов front активного ЖК, во дворах и вдоль сквозных дорожек
  const rr=rng(hash(String(active.id||'c')));
  const treesAt=[];
  const outer=lx1+wk+1.2,outerW=lx0-wk-1.2,outerN=lz0-wk-1.2,outerS=lz1+wk+1.2;
  for(let x=lx0;x<=lx1;x+=13){treesAt.push([x+rr()*3,outerS+VERGE*0.5,0.95+rr()*0.3]);treesAt.push([x+rr()*3,outerN-VERGE*0.5,0.95+rr()*0.3]);}
  for(let z=lz0;z<=lz1;z+=13){treesAt.push([outer+VERGE*0.5,z+rr()*3,0.95+rr()*0.3]);treesAt.push([outerW-VERGE*0.5,z+rr()*3,0.95+rr()*0.3]);}
  inf.list.forEach(o=>{if(o.b.kind!=='residential')return;
    for(let u=-o.w/2+6;u<=o.w/2-4;u+=9+rr()*3){const p=toWorld(o.b,u,o.d/2+4.5);treesAt.push([p[0],p[1],0.9+rr()*0.35]);}});
  const inBox=(x,z,pad)=>inf.list.some(o=>{const a=rotRad(o.b.rot),dx=x-o.b.x,dz=z-o.b.z,lx=dx*Math.cos(a)-dz*Math.sin(a),lz=dx*Math.sin(a)+dz*Math.cos(a);
    return Math.abs(lx)<o.w/2+pad&&Math.abs(lz)<o.d/2+pad;});
  const envBlock=(x,z)=>(active.env||[]).some(e=>Math.hypot(e.x-x,e.z-z)<(e.type==='lane'||e.type==='promenade'||e.type==='courtyard'?0:6));
  const nbBox=neighbors.length?neighbors.flatMap(n=>n.buildings.filter(b=>b.kind==='residential').map(b=>({b,f:footprint(b,S)}))):[];
  const inNb=(x,z)=>nbBox.some(o=>{const a=rotRad(o.b.rot),dx=x-o.b.x,dz=z-o.b.z,lx=dx*Math.cos(a)-dz*Math.sin(a),lz=dx*Math.sin(a)+dz*Math.cos(a);return Math.abs(lx)<o.f.w/2+2.5&&Math.abs(lz)<o.f.d/2+2.5;});
  // внутри района улицы и аллеи заняты объектами lane/promenade — деревья на них не ставим
  const streetObj=(x,z)=>(active.env||[]).concat(...neighbors.map(n=>n.env||[])).some(e=>{if(e.type!=='lane'&&e.type!=='promenade'&&e.type!=='guest_parking'&&e.type!=='driveway')return false; // и на парковки у коммерции
    const f=(window.ZHK3D&&ZHK3D.footprint)?ZHK3D.footprint(e,APP.envCatalog):{w:200,d:20},a=(e.rot||0)*Math.PI/180,dx=x-e.x,dz=z-e.z,lx=dx*Math.cos(a)-dz*Math.sin(a),lz=dx*Math.sin(a)+dz*Math.cos(a);return Math.abs(lx)<f.w/2+1&&Math.abs(lz)<f.d/2+1;});
  const nrand=phs.length?0:70;
  for(let i=0;i<nrand;i++){const x=lx0+3+rr()*(lx1-lx0-6),z=lz0+3+rr()*(lz1-lz0-6);
    if(inBox(x,z,9)||Math.hypot(x-yc[0],z-yc[1])<ringR+3||envBlock(x,z))continue;treesAt.push([x,z,0.8+rr()*0.5]);}
  // двор очереди: несколько деревьев по краям двора (по центру — площадки), не на рампе и не на дорожках
  phs.forEach(p=>{const r2=rng(hash((active.id||'')+p.phase)),inner=Math.min(p.hw,p.hd)-17,R=groups.find(G=>G.yc[0]===p.cx&&G.yc[1]===p.cz).ringR;
    for(let i=0;i<10;i++){const a=r2()*Math.PI*2,rr2=R+3+r2()*Math.max(2,inner-R-6),x=p.cx+Math.cos(a)*rr2,z=p.cz+Math.sin(a)*rr2*(p.hd/p.hw);treesAt.push([x,z,0.8+r2()*0.5]);}});
  const placed=treesAt.concat(nbTrees).filter(t=>!(inBox(t[0],t[1],2.5)||envBlock(t[0],t[1])||inHole(t[0],t[1],3)||inNb(t[0],t[1])||streetObj(t[0],t[1]))
    &&!rs.some(q=>t[0]>q.x0-1&&t[0]<q.x1+1&&t[1]>q.z0-1&&t[1]<q.z1+1));
  g.add(treeInst(S,placed,0.2));
  return{group:g,info:inf,union:inU,roads:rs,yard:yc,holes,phases:phs};
}

APP.Site={info,roads,build,entrances,footprint,toWorld,normalWorld,buildingHeight,phaseBoxes,treeInst,LAWN_PAD};
Object.assign(APP,{rotRad,geometryOf});
})();
