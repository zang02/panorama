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
  if(!S.renderer){S.init(document.getElementById('c'));S.controls.enabled=false;}
  S.opts.context=opts.context!==false;S.opts.envDefaultModels=!!opts.envDefaultModels;
  S.scene.fog=null;S.renderer.setSize(W,H);
  S.rebuild(active);S.labelGroup.visible=false;
  await S.ready();
  S.scene.traverse(o=>{if(o.isLineSegments)o.visible=false;});
  S.scene.updateMatrixWorld(true);
  occ=[];S.scene.traverse(o=>{if(o.isMesh&&o.visible&&!(o.material&&o.material.transparent))occ.push(o);});
  cam=new T.PerspectiveCamera(FOV,W/H,0.5,1500);ray=new T.Raycaster();
  const bs=active.buildings;
  return{units:active.units.length,buildings:bs.length,hitboxes:S.hitboxes.length,context:S.contextGroup.children.length,
    models:S.envGroup.children.filter(g=>g.children.some(c=>c.userData&&c.userData.model)).length};
}

function center(){
  const bs=active.buildings;
  const cx=bs.reduce((a,b)=>a+b.x,0)/bs.length,cz=bs.reduce((a,b)=>a+b.z,0)/bs.length;
  const spread=Math.max(8,...bs.map(b=>Math.hypot(b.x-cx,b.z-cz)+8));
  const maxH=Math.max(10,...bs.filter(b=>b.kind!=='parking').map(b=>APP.GFH+(b.floors-1)*APP.FH));
  return{cx,cz,R:Math.max(52,spread*2.0+26,maxH*1.55+12),target:new T.Vector3(cx,Math.max(6,maxH*0.36),cz)};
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
  for(const f of FACES){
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
/** Контур хитбокса квартиры в пикселях кадра W×H и видимость.
    Полностью видимая — выпуклая оболочка 8 углов; частично закрытая — оболочка видимых точек сетки 7×7 на гранях
    (контур не заходит на закрывающий объект). Результат обрезается кадром. */
function unitPoly(m,minVis){
  const p=m.geometry.parameters,hx=p.width/2,hy=p.height/2,hz=p.depth/2,px=[];
  for(const s of SIGNS){
    const v=new T.Vector3(s[0]*hx,s[1]*hy,s[2]*hz).applyMatrix4(m.matrixWorld);
    if(v.clone().applyMatrix4(cam.matrixWorldInverse).z>-0.3)return null;
    v.project(cam);px.push([(v.x*0.5+0.5)*W,(-v.y*0.5+0.5)*H]);
  }
  let poly=clip(hull(px));if(poly.length<3||area(poly)<8)return null;
  let v=visibility(m,cam.position);if(v<minVis)return null;
  if(v<1){
    const fine=faceSamples(m,cam.position,7,0.98),seen=fine.filter(x=>x.vis);
    v=seen.length/fine.length;if(v<minVis||seen.length<3)return null;
    poly=clip(hull(seen.map(x=>toPx(x.wp))));if(poly.length<3||area(poly)<6)return null;
  }
  return{poly:poly.map(a=>[r1(a[0]),r1(a[1])]),v:Math.round(v*100)/100};
}
function framePolys(minVis){
  S.scene.updateMatrixWorld(true);const units={},vis={};
  for(const m of S.hitboxes){const r=unitPoly(m,minVis);if(r){units[m.userData.id]=r.poly;vis[m.userData.id]=r.v;}}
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
function facadePoint(b,out,y){ // точка перед фасадом корпуса: локально (0,y,bd/2+out) → мир
  const dim=S._dims(b),a=(b.rot||0)*Math.PI/180;
  const l=new T.Vector3(0,0,dim.bd/2+out);l.applyAxisAngle(new T.Vector3(0,1,0),a);
  return{pos:new T.Vector3(b.x+l.x,y,b.z+l.z),face:new T.Vector3(Math.sin(a),0,Math.cos(a))};
}
function panos(o){
  const res=active.buildings.filter(b=>b.kind!=='parking'),pts=[];
  const c=center();
  // двор: центр группы корпусов, сдвинутый из-под корпусов на свободное место
  let cp=new T.Vector3(c.cx,1.7,c.cz);
  const free=p=>active.buildings.every(b=>{const d=b.kind==='parking'?{bw:b.perFloor*2.8+3,bd:8}:S._dims(b);return Math.hypot(b.x-p.x,b.z-p.z)>Math.hypot(d.bw,d.bd)/2+3;});
  for(let r=0;!free(cp)&&r<60;r+=2)for(let k=0;k<12&&!free(cp);k++)cp=new T.Vector3(c.cx+Math.cos(k*0.5236)*r,1.7,c.cz+Math.sin(k*0.5236)*r);
  const yard=active.env.find(e=>e.type==='courtyard');if(yard)cp=new T.Vector3(yard.x,1.7,yard.z+2.2); // не на скамье в центре двора
  pts.push({id:'yard',name:'Двор',pos:cp,view:{yaw:0,pitch:0}});
  const entrances=[],windows=[];
  res.forEach((b,i)=>{
    const f=facadePoint(b,7,1.7);
    entrances.push({id:'in-'+i,name:'Вход, '+b.name,pos:f.pos,view:dirYawPitch(f.face.clone().negate())});
    const fl=o.floors||[Math.ceil(b.floors/2),Math.max(2,b.floors-1)];
    [...new Set(fl)].filter(x=>x>=2&&x<=b.floors).forEach(fv=>{
      const y=0.5+APP.GFH+(fv-2)*APP.FH+APP.FH/2,w=facadePoint(b,0.7+0.27,y);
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
