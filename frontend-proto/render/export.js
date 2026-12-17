/* render/export.js — экспорт сцены ЖК для сервиса рендера: тот же движок, что в прототипе, без интерфейса.
   Управляется из Python (Playwright) через window.__X:
     setup(complex, opts)   строит сцену; opts.w/h — размер кадра для проекции полигонов
     frames(opts)           камеры и полигоны квартир кадров облёта {frames, elevs}
     panos(opts)            точки обзора панорам с маркерами квартир {floors}
     glb()                  base64 GLB сцены (имена материалов — ключи замены в Blender) */
(function(){
'use strict';
const T=THREE,S=APP.Scene;
const raf=window.requestAnimationFrame;window.requestAnimationFrame=()=>0; // сцену рисуем только по запросу, цикл не нужен
const FOV=45;
let active=null,cam=null,occ=[],W=1600,H=900,ray=null;

const r1=v=>Math.round(v*10)/10,r3=v=>Math.round(v*1000)/1000;

function normalize(c){
  const x=JSON.parse(JSON.stringify(c));x.env=x.env||[];
  x.buildings.forEach(b=>{if(b.ptype==null)b.ptype='above';if(b.rot==null)b.rot=0;});
  x.units.forEach(u=>{if(!u.category)u.category='apartment';});
  return x;
}
/** Строит сцену ЖК; ждёт загрузки моделей. */
async function setup(complex,opts){
  opts=opts||{};W=opts.w||W;H=opts.h||H;active=normalize(complex);
  if(!APP.envCatalog){try{const r=await fetch('../data/env-catalog.json');if(r.ok)APP.envCatalog=await r.json();}catch(e){}}
  if(!S.renderer){S.init(document.getElementById('c'));S.controls.enabled=false;}
  S.opts.context=opts.context!==false;S.opts.envDefaultModels=!!opts.envDefaultModels;
  S.scene.fog=null;S.renderer.setSize(W,H);
  S.rebuild(active,active.neighbors||[]);S.labelGroup.visible=false; // соседние ЖК района (если переданы в complex.neighbors) — упрощёнными объёмами
  await S.ready();
  S.scene.traverse(o=>{if(o.isLineSegments||o.isSprite)o.visible=false;}); // линии, подписи и значки не нужны в GLB
  S.scene.updateMatrixWorld(true);
  // перекрытия считаем по крупным объёмам: мелкая фасадная деталь (userData.detail) только рисуется, лучи по ней не бьём
  occ=[];S.scene.traverse(o=>{if(o.isMesh&&o.visible&&!o.userData.detail&&!(o.material&&o.material.transparent))occ.push(o);});
  cam=new T.PerspectiveCamera(FOV,W/H,0.5,1500);ray=new T.Raycaster();
  const bs=active.buildings;
  return{units:active.units.length,buildings:bs.length,hitboxes:S.hitboxes.length,context:S.contextGroup.children.length,
    models:S.envGroup.children.filter(g=>g.children.some(c=>c.userData&&c.userData.model)).length,
    buildStats:S.buildStats||{},neighbors:(active.neighbors||[]).length,massing:S.nbGroup?S.nbGroup.children.length:0,envTypes:S.envGroup.children.map(g=>(g.children[0]&&g.children[0].name||'').replace(/^env-/,''))};
}

function center(){
  const inf=S.site&&S.site.info||APP.Site.info(active,S);
  // радиус облёта: весь квартал в кадре; высота цели — по самому высокому корпусу
  return{cx:inf.cx,cz:inf.cz,R:Math.max(52,inf.R*1.75+14,inf.maxH*1.55+12),target:new T.Vector3(inf.cx,Math.max(6,inf.maxH*0.36),inf.cz)};
}
function place(pos,target){
  cam.position.copy(pos);cam.up.set(0,1,0);cam.lookAt(target);cam.updateMatrixWorld(true);cam.updateProjectionMatrix();
  cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
}

const SIGNS=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
const FACES=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
function hull(pts){
  pts=pts.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
  const lo=[],up=[];
  for(const p of pts){while(lo.length>=2&&cr(lo[lo.length-2],lo[lo.length-1],p)<=0)lo.pop();lo.push(p);}
  for(let i=pts.length-1;i>=0;i--){const p=pts[i];while(up.length>=2&&cr(up[up.length-2],up[up.length-1],p)<=0)up.pop();up.push(p);}
  up.pop();lo.pop();return lo.concat(up);
}
/** Обрезка выпуклого многоугольника прямоугольником кадра (Сазерленд — Ходжмен). */
function clip(poly){
  const edges=[p=>p[0]>=0,p=>p[0]<=W,p=>p[1]>=0,p=>p[1]<=H];
  const cut=[(a,b)=>[0,a[1]+(b[1]-a[1])*(0-a[0])/(b[0]-a[0])],(a,b)=>[W,a[1]+(b[1]-a[1])*(W-a[0])/(b[0]-a[0])],
    (a,b)=>[a[0]+(b[0]-a[0])*(0-a[1])/(b[1]-a[1]),0],(a,b)=>[a[0]+(b[0]-a[0])*(H-a[1])/(b[1]-a[1]),H]];
  let out=poly;
  for(let k=0;k<4&&out.length;k++){const inp=out;out=[];
    for(let i=0;i<inp.length;i++){const a=inp[i],b=inp[(i+1)%inp.length],ia=edges[k](a),ib=edges[k](b);
      if(ia){out.push(a);if(!ib)out.push(cut[k](a,b));}else if(ib)out.push(cut[k](a,b));}}
  return out;
}
const area=p=>Math.abs(p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-b[0]*a[1];},0))/2;

/** Точки на гранях хитбокса, обращённых к точке eye: сетка n×n на грань; у каждой — виден ли луч без перекрытия. */
function faceSamples(m,eye,n,inset){
  const p=m.geometry.parameters,h=[p.width/2,p.height/2,p.depth/2];
  const q=new T.Matrix3().getNormalMatrix(m.matrixWorld),out=[];
  const only=m.userData.nrm; // хитбокс фасадного участка: считаем только наружную грань, а не торцы и верх
  for(const f of FACES){
    if(only&&(f[0]!==only[0]||f[1]!==only[1]||f[2]!==only[2]))continue;
    const c=new T.Vector3(f[0]*h[0],f[1]*h[1],f[2]*h[2]),cw=c.clone().applyMatrix4(m.matrixWorld);
    const nrm=new T.Vector3(f[0],f[1],f[2]).applyMatrix3(q).normalize();
    if(nrm.dot(eye.clone().sub(cw))<=0)continue;
    const ax=f[0]!==0?[1,2]:f[1]!==0?[0,2]:[0,1];
    for(let i=0;i<n;i++)for(let j=0;j<n;j++){
      const a=n===1?0:(i/(n-1)*2-1)*inset,b=n===1?0:(j/(n-1)*2-1)*inset;
      const l=[c.x,c.y,c.z];l[ax[0]]+=a*h[ax[0]];l[ax[1]]+=b*h[ax[1]];
      const wp=new T.Vector3(l[0],l[1],l[2]).applyMatrix4(m.matrixWorld);
      const dir=wp.clone().sub(eye),dt=dir.length();dir.normalize();
      ray.set(eye,dir);ray.near=0;ray.far=dt+1;
      const hit=ray.intersectObjects(occ,false);
      out.push({wp,vis:!hit.length||hit[0].distance>=dt-0.35});
    }
  }
  return out;
}
/** Доля видимой поверхности хитбокса из точки eye (лучи 2×2 по каждой обращённой грани). */
function visibility(m,eye){
  const s=faceSamples(m,eye,2,0.8);
  return s.length?s.filter(x=>x.vis).length/s.length:0;
}
const toPx=v=>{const w=v.clone().project(cam);return[(w.x*0.5+0.5)*W,(-w.y*0.5+0.5)*H];};
const BOXC=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
/** Объединение выпуклых контуров (фасадные участки угловой квартиры) в один многоугольник: растеризация в 2× и обход контура.
    Выпуклая оболочка здесь не годится — она заметала бы клинья между гранями, лежащими под углом. */
function unionPoly(polys){
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
  polys.forEach(p=>p.forEach(q=>{x0=Math.min(x0,q[0]);y0=Math.min(y0,q[1]);x1=Math.max(x1,q[0]);y1=Math.max(y1,q[1]);}));
  const K=2,pad=3,w=Math.ceil((x1-x0)*K)+2*pad+1,h=Math.ceil((y1-y0)*K)+2*pad+1;
  const cv=document.createElement('canvas');cv.width=w;cv.height=h;const g=cv.getContext('2d');g.fillStyle='#fff';
  polys.forEach(p=>{g.beginPath();p.forEach((q,i)=>{const X=(q[0]-x0)*K+pad,Y=(q[1]-y0)*K+pad;if(i)g.lineTo(X,Y);else g.moveTo(X,Y);});g.closePath();g.fill();g.strokeStyle='#fff';g.lineWidth=1.4;g.stroke();});
  const d=g.getImageData(0,0,w,h).data,on=(x,y)=>x>=0&&y>=0&&x<w&&y<h&&d[(y*w+x)*4+3]>110;
  // стартовая точка — верхний левый пиксель самой большой связной области (если грани не сошлись, берём большую)
  const lab=new Int32Array(w*h);let best=0,sx=-1,sy=-1,n=0;
  for(let y0=0;y0<h;y0++)for(let x0=0;x0<w;x0++){
    if(!on(x0,y0)||lab[y0*w+x0])continue;n++;let cnt=0;const st=[[x0,y0]];lab[y0*w+x0]=n;
    while(st.length){const[cx,cy]=st.pop();cnt++;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const nx=cx+dx,ny=cy+dy;if(on(nx,ny)&&!lab[ny*w+nx]){lab[ny*w+nx]=n;st.push([nx,ny]);}}}
    if(cnt>best){best=cnt;sx=x0;sy=y0;}
  }
  if(sx<0)return polys[0];
  const D=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]],out=[[sx,sy]];
  let px=sx,py=sy,ci=4,guard=0; // ci — направление на «белую» клетку, откуда пришли (сначала — слева)
  while(guard++<40000){
    let moved=false;
    for(let k=1;k<=8;k++){const i=(ci+k)%8,nx=px+D[i][0],ny=py+D[i][1];
      if(on(nx,ny)){const pi=(i+7)%8,wx=px+D[pi][0]-nx,wy=py+D[pi][1]-ny;
        ci=D.findIndex(v=>v[0]===wx&&v[1]===wy);if(ci<0)ci=(i+4)%8;px=nx;py=ny;moved=true;break;}}
    if(!moved||(px===sx&&py===sy))break;
    out.push([px,py]);
  }
  const pts=out.map(q=>[(q[0]-pad+0.5)/K+x0,(q[1]-pad+0.5)/K+y0]);
  return rdp(pts,0.45);
}
function rdp(pts,eps){ // упрощение замкнутого контура (Дуглас — Пекер от двух самых далёких точек)
  if(pts.length<5)return pts;
  const seg=(a,b,lst)=>{let dm=0,im=-1;const dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy)||1;
    for(let i=0;i<lst.length;i++){const q=lst[i],dd=Math.abs((q[0]-a[0])*dy-(q[1]-a[1])*dx)/L;if(dd>dm){dm=dd;im=i;}}
    if(dm<=eps)return[];return[...seg(a,lst[im],lst.slice(0,im)),lst[im],...seg(lst[im],b,lst.slice(im+1))];};
  let ia=0,ib=0,best=0;for(let i=0;i<pts.length;i++){const d=Math.hypot(pts[i][0]-pts[0][0],pts[i][1]-pts[0][1]);if(d>best){best=d;ib=i;}}
  const A=pts[ia],B=pts[ib],p1=pts.slice(ia+1,ib),p2=pts.slice(ib+1);
  return[A,...seg(A,B,p1),B,...seg(B,A,p2)];
}
/** Контур квартиры в пикселях кадра W×H и видимость. Квартира — один или несколько хитбоксов (фасадные участки:
    угловая лежит на двух фасадах). У каждого видимого участка свой выпуклый контур (полностью видимый — по углам,
    частично закрытый — по видимым точкам сетки 7×7 на грани, контур не заходит на закрывающий объект);
    контуры участков объединяются в один многоугольник и обрезаются кадром. */
function unitPoly(boxes,minVis){
  // хитбокс участвует, только если к камере обращена его наружная грань (торец угловой квартиры с другой стороны здания — нет)
  const use=[],coarse=[];
  for(const m of boxes){const smp=faceSamples(m,cam.position,2,0.8);if(smp.length){use.push(m);coarse.push(...smp);}}
  if(!use.length)return null;
  let v=coarse.filter(x=>x.vis).length/coarse.length;if(v<minVis)return null;
  const polys=[];let seenN=0,allN=0;
  for(const m of use){
    let pts;
    if(v>=1){
      const p=m.geometry.parameters,hx=p.width/2,hy=p.height/2,hz=p.depth/2;pts=[];
      for(const s of BOXC){
        const w=new T.Vector3(s[0]*hx,s[1]*hy,s[2]*hz).applyMatrix4(m.matrixWorld);
        if(w.clone().applyMatrix4(cam.matrixWorldInverse).z>-0.3)return null;
        w.project(cam);pts.push([(w.x*0.5+0.5)*W,(-w.y*0.5+0.5)*H]);
      }
    }else{
      const fine=faceSamples(m,cam.position,7,0.98),seen=fine.filter(x=>x.vis);allN+=fine.length;seenN+=seen.length;
      if(seen.length<3)continue;pts=seen.map(x=>toPx(x.wp));
    }
    const poly=clip(hull(pts));if(poly.length>=3&&area(poly)>=(v<1?3:8))polys.push(poly);
  }
  if(v<1){v=allN?seenN/allN:0;if(v<minVis)return null;}
  if(!polys.length)return null;
  let poly=polys.length===1?polys[0]:unionPoly(polys);
  if(poly.length<3||area(poly)<6)return null;
  // грань, видимая почти ребром, даёт полоску в 1–2 пикселя — такая квартира на кадре «не видна»
  const per=poly.reduce((a,q,i)=>{const r=poly[(i+1)%poly.length];return a+Math.hypot(r[0]-q[0],r[1]-q[1]);},0);
  if(2*area(poly)/per<1.8*W/640)return null;
  return{poly:poly.map(a=>[r1(a[0]),r1(a[1])]),v:Math.round(v*100)/100};
}
function framePolys(minVis){
  S.scene.updateMatrixWorld(true);const units={},vis={},byId={};
  for(const m of S.hitboxes)(byId[m.userData.id]=byId[m.userData.id]||[]).push(m);
  for(const id in byId){const r=unitPoly(byId[id],minVis);if(r){units[id]=r.poly;vis[id]=r.v;}}
  return{units,vis};
}

/** Кадры облёта: n кадров по азимуту на каждом кольце elevs (градусы над горизонтом). */
function frames(o){
  const n=o.frames,elevs=o.elevs,c=center(),list=[],cameras=[];
  elevs.forEach((el,e)=>{for(let i=0;i<n;i++){
    const az=i*360/n,er=el*Math.PI/180,ar=az*Math.PI/180;
    place(new T.Vector3(c.target.x+Math.sin(ar)*Math.cos(er)*c.R,c.target.y+Math.sin(er)*c.R,c.target.z+Math.cos(ar)*Math.cos(er)*c.R),c.target);
    const name='e'+e+'_az_'+String(Math.round(az)).padStart(3,'0');
    const pl=framePolys(o.minVis==null?0.25:o.minVis);
    list.push({e,i,az:r3(az),el,img:'frames/'+name+'.jpg',units:pl.units});
    cameras.push({name,type:'persp',pos:cam.position.toArray().map(r3),target:c.target.toArray().map(r3),fov:FOV,w:W,h:H});
  }});
  return{list,cameras,radius:r1(c.R)};
}

/* Точки обзора панорам. Рамка: yaw 0 — взгляд в −Z, положительный yaw — поворот к +X; pitch — вверх. */
const dirYawPitch=d=>({yaw:r3(Math.atan2(d.x,-d.z)),pitch:r3(Math.atan2(d.y,Math.hypot(d.x,d.z)))});
function facadePoint(b,out,y,side,u){ // точка перед фасадом корпуса: локально → мир; side: 1 — front, −1 — back (для корпусов по шаблону)
  const geo=APP.geometryOf(b),sd=side||1,dep=geo?geo.depth:S._dims(b).bd,a=APP.rotRad(b.rot);
  const l=new T.Vector3(u||0,0,sd*(dep/2+out));l.applyAxisAngle(new T.Vector3(0,1,0),a);
  return{pos:new T.Vector3(b.x+l.x,y,b.z+l.z),face:new T.Vector3(Math.sin(a)*sd,0,Math.cos(a)*sd)};
}
function panos(o){
  const res=active.buildings.filter(b=>b.kind!=='parking'),pts=[];
  const c=center();
  // двор: центр группы корпусов, сдвинутый из-под корпусов на свободное место
  let cp=new T.Vector3(c.cx,1.7,c.cz);
  const free=p=>active.buildings.every(b=>{const d=APP.Site.footprint(b,S);return Math.hypot(b.x-p.x,b.z-p.z)>Math.hypot(d.w,d.d)/2+3;});
  for(let r=0;!free(cp)&&r<60;r+=2)for(let k=0;k<12&&!free(cp);k++)cp=new T.Vector3(c.cx+Math.cos(k*0.5236)*r,1.7,c.cz+Math.sin(k*0.5236)*r);
  const yard=active.env.find(e=>e.type==='courtyard');if(yard)cp=new T.Vector3(yard.x,1.7,yard.z+2.2); // не на скамье в центре двора
  pts.push({id:'yard',name:'Двор',pos:cp,view:{yaw:0,pitch:0}});
  const entrances=[],windows=[];
  res.forEach((b,i)=>{
    const geo=APP.geometryOf(b);
    // корпус по шаблону: вход и окна — со стороны двора (back), у первого подъезда; иначе — фасад front сетки
    const ent=geo&&geo.entrances&&geo.entrances[Math.floor(geo.entrances.length/2)];
    const f=geo?facadePoint(b,7,1.7,-1,ent?(ent.from+ent.to)/2:0):facadePoint(b,7,1.7);
    entrances.push({id:'in-'+i,name:'Вход, '+b.name,pos:f.pos,view:dirYawPitch(f.face.clone().negate())});
    const fl=o.floors||[Math.ceil(b.floors/2),Math.max(2,b.floors-1)];
    const lowH=geo?Math.min(...geo.sections.map(x=>x.floors)):b.floors;
    [...new Set(fl)].filter(x=>x>=2&&x<=(geo?lowH:b.floors)).forEach(fv=>{
      let w,y;
      if(geo){const s0=geo.sections[0],fy=s0.floorY&&s0.floorY[fv-1]!=null?s0.floorY[fv-1]:geo.groundFloorHeight+(fv-2)*geo.floorHeight;y=fy+1.6+0.2;w=facadePoint(b,2.4,y,-1,ent?(ent.from+ent.to)/2-6:0);}
      else{y=0.5+APP.GFH+(fv-2)*APP.FH+APP.FH/2;w=facadePoint(b,0.7+0.27,y);}
      windows.push({id:'win-'+i+'-'+fv,name:'Вид из окна, '+b.name+', '+fv+' этаж',pos:w.pos,view:dirYawPitch(w.face)});
    });
  });
  pts.push(...entrances,...windows); // при ограничении числа точек сначала остаются двор и входы
  const limit=o.maxPoints||pts.length;pts.length=Math.min(pts.length,limit);
  S.scene.updateMatrixWorld(true);
  pts.forEach(p=>{
    p.links=pts.filter(q=>q!==p).sort((a,b)=>a.pos.distanceTo(p.pos)-b.pos.distanceTo(p.pos)).slice(0,3).map(q=>q.id);
    const mk=[];
    S.hitboxes.forEach(m=>{
      const wp=new T.Vector3();m.getWorldPosition(wp);const d=wp.clone().sub(p.pos),dist=d.length();
      if(dist<2||dist>140)return;
      if(visibility(m,p.pos)<0.5)return;
      const yp=dirYawPitch(d);mk.push({unitId:m.userData.id,yaw:yp.yaw,pitch:yp.pitch,dist});
    });
    mk.sort((a,b)=>a.dist-b.dist);p.markers=mk.slice(0,o.maxMarkers||80).map(({dist,...r})=>r);
  });
  // «link» симметричны: добавим обратные ссылки
  pts.forEach(p=>p.links.forEach(id=>{const q=pts.find(x=>x.id===id);if(q&&!q.links.includes(p.id))q.links.push(p.id);}));
  const cameras=pts.map(p=>({name:p.id,type:'pano',pos:p.pos.toArray().map(r3)}));
  return{points:pts.map(p=>({id:p.id,name:p.name,pos:p.pos.toArray().map(r1),file:'panos/'+p.id+'.jpg',links:p.links,view:p.view,markers:p.markers})),cameras,start:pts[0].id};
}

/** GLB сцены (без подписей и линий); base64. */
function glb(){
  return new Promise((res,rej)=>{
    S.labelGroup.visible=false;
    new THREE.GLTFExporter().parse(S.scene,buf=>{
      const u=new Uint8Array(buf);let s='';for(let i=0;i<u.length;i+=0x8000)s+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));
      res(btoa(s));},{binary:true,onlyVisible:true,maxTextureSize:1024});
  });
}
window.__X={setup,frames,panos,glb};
})();
