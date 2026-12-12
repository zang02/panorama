/* render.js — рендерер кадров облёта. Управляется из tools/render_frames.py через window.__B.
   Для каждого кадра: JPEG + SVG-полигоны квартир (проекция бокса-хитбокса камерой, с учётом перекрытий). */
(function(){
'use strict';
const W=1280,H=720;
const rawLoad=APP.loadCSS;APP.loadCSS=u=>rawLoad(u&&!/^(https?:|\/)/.test(u)?'../../'+u:u); // css объектов лежат в zhk/css
if(window.__PROJECT)localStorage.setItem(APP.STORE,JSON.stringify(window.__PROJECT));
const st=APP.load();
const want=new URLSearchParams(location.search).get('complex');
if(want){const c=st.complexes.find(c=>c.id===want);if(c){st.active=c;st.activeId=c.id;}}
const active=st.active;
const raf=window.requestAnimationFrame;window.requestAnimationFrame=()=>0; // рисуем только вручную
const S=APP.Scene;const T=THREE;
S.init(document.getElementById('c'));
S.renderer.setPixelRatio(1);S.renderer.setSize(W,H);S.camera.aspect=W/H;S.camera.updateProjectionMatrix();
S.controls.enabled=false;
S.rebuild(active);
S.labelGroup.visible=false;
active.units.forEach(u=>S.paint(u,'dim'));
// центр и радиус облёта
const bs=active.buildings;
const cx=bs.reduce((a,b)=>a+b.x,0)/bs.length,cz=bs.reduce((a,b)=>a+b.z,0)/bs.length;
const spread=Math.max(8,...bs.map(b=>Math.hypot(b.x-cx,b.z-cz)+8));
const maxH=Math.max(10,...bs.filter(b=>b.kind!=='parking').map(b=>APP.GFH+(b.floors-1)*APP.FH));
const R=Math.max(52,spread*2.0+26,maxH*1.55+12);
const target=new T.Vector3(cx,Math.max(6,maxH*0.36),cz);
const cam=S.camera;
let occ=[];
function collect(){occ=[];S.scene.traverse(o=>{if(o.isMesh)occ.push(o);});}
const rc=new T.Raycaster();
function hull(pts){ // выпуклая оболочка (Эндрю)
  pts=pts.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
  const lo=[],up=[];
  for(const p of pts){while(lo.length>=2&&cr(lo[lo.length-2],lo[lo.length-1],p)<=0)lo.pop();lo.push(p);}
  for(let i=pts.length-1;i>=0;i--){const p=pts[i];while(up.length>=2&&cr(up[up.length-2],up[up.length-1],p)<=0)up.pop();up.push(p);}
  up.pop();lo.pop();return lo.concat(up);
}
const SIGNS=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
const FACES=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
function unitPoly(m){
  const p=m.geometry.parameters;const hx=p.width/2,hy=p.height/2,hz=p.depth/2;
  const camPos=cam.position;
  // углы → пиксели
  const px=[];let behind=false,anyIn=false;
  for(const s of SIGNS){
    const v=new T.Vector3(s[0]*hx,s[1]*hy,s[2]*hz).applyMatrix4(m.matrixWorld);
    const cv=v.clone().applyMatrix4(cam.matrixWorldInverse);if(cv.z>-0.3){behind=true;break;}
    v.project(cam);const x=(v.x*0.5+0.5)*W,y=(-v.y*0.5+0.5)*H;px.push([x,y]);
    if(x>=0&&x<=W&&y>=0&&y<=H)anyIn=true;
  }
  if(behind||!anyIn)return null;
  // видимость: сетка 2x2 на каждой грани, обращённой к камере
  let tot=0,vis=0;const q=new T.Matrix3().getNormalMatrix(m.matrixWorld);
  for(const f of FACES){
    const c=new T.Vector3(f[0]*hx,f[1]*hy,f[2]*hz);const cw=c.clone().applyMatrix4(m.matrixWorld);
    const n=new T.Vector3(f[0],f[1],f[2]).applyMatrix3(q).normalize();
    if(n.dot(camPos.clone().sub(cw))<=0)continue;
    // два тангенциальных направления
    const ax=f[0]!==0?[1,2]:f[1]!==0?[0,2]:[0,1];const ex=[hx,hy,hz];
    for(const a of[-0.5,0.5])for(const b of[-0.5,0.5]){
      const l=c.clone();const arr=[l.x,l.y,l.z];arr[ax[0]]+=a*ex[ax[0]];arr[ax[1]]+=b*ex[ax[1]];
      const wp=new T.Vector3(arr[0],arr[1],arr[2]).applyMatrix4(m.matrixWorld);
      const dir=wp.clone().sub(camPos);const dt=dir.length();dir.normalize();
      rc.set(camPos,dir);rc.near=0;rc.far=dt+1;
      const hit=rc.intersectObjects(occ,false);tot++;
      if(!hit.length||hit[0].distance>=dt-0.35)vis++;
    }
  }
  const frac=tot?vis/tot:0;
  return{poly:hull(px).map(p=>[Math.round(p[0]*10)/10,Math.round(p[1]*10)/10]),v:Math.round(frac*100)/100};
}
function setCamera(elDeg,azDeg){
  const e=elDeg*Math.PI/180,a=azDeg*Math.PI/180;
  cam.position.set(target.x+Math.sin(a)*Math.cos(e)*R,target.y+Math.sin(e)*R,target.z+Math.cos(a)*Math.cos(e)*R);
  cam.lookAt(target);cam.updateMatrixWorld(true);cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
}
const ready=new Promise(r=>setTimeout(r,700)).then(()=>{collect();return true;}); // ждём css инсталляций
window.__B={
  ready,
  info:{complexId:active.id,name:active.name,hash:APP.geoHash(active),W,H,R,center:[cx,cz],units:active.units.length,
    project:{v:st.v,activeId:active.id,complexes:st.complexes}},
  render(elDeg,azDeg,minVis,quality){
    setCamera(elDeg,azDeg);S.scene.updateMatrixWorld(true);S.renderer.render(S.scene,cam);
    const img=S.renderer.domElement.toDataURL('image/jpeg',quality||0.8);
    const units={},v={};
    for(const m of S.hitboxes){const r=unitPoly(m);if(r&&r.v>=(minVis==null?0.25:minVis)){units[m.userData.id]=r.poly;v[m.userData.id]=r.v;}}
    return{img,units,v};
  }
};
})();
