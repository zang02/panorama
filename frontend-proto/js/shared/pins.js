/* shared/pins.js — метки подходящих вариантов на модели: видны сквозь дома, поэтому варианты с другой стороны корпуса не теряются.
   До MAX меток — по одной на вариант (цвет статуса), больше — счётчик над каждым корпусом. Размер на экране постоянный. */
(function(root){
'use strict';
const Z=root.ZHK3D=root.ZHK3D||{};
const MAX=80;let dot=null;
function dotTex(T){if(dot&&dot.r===T.REVISION)return dot.t;const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');g.fillStyle='#fff';g.beginPath();g.arc(32,32,30,0,6.3);g.fill();const t=new T.CanvasTexture(c);dot={r:T.REVISION,t};return t;}
function badge(T,text,color){
  const c=document.createElement('canvas');c.width=128;c.height=72;const g=c.getContext('2d');g.font='800 40px Manrope,Arial,sans-serif';const w=Math.min(124,Math.max(56,((g.measureText&&g.measureText(text))||{width:40}).width+34)),x=(128-w)/2;
  const rr=(a,b,ww,hh,r)=>{g.beginPath();g.moveTo(a+r,b);g.arcTo(a+ww,b,a+ww,b+hh,r);g.arcTo(a+ww,b+hh,a,b+hh,r);g.arcTo(a,b+hh,a,b,r);g.arcTo(a,b,a+ww,b,r);g.closePath();};
  g.fillStyle='#fff';rr(x,2,w,56,28);g.fill();g.beginPath();g.moveTo(54,56);g.lineTo(74,56);g.lineTo(64,71);g.fill();g.fillStyle=color;rr(x+4,6,w-8,48,24);g.fill();g.fillStyle='#fff';g.textAlign='center';g.textBaseline='middle';g.fillText(text,64,31);
  const t=new T.CanvasTexture(c);if(T.SRGBColorSpace)t.colorSpace=T.SRGBColorSpace;
  const s=new T.Sprite(new T.SpriteMaterial({map:t,transparent:true,depthTest:false,depthWrite:false,sizeAttenuation:false,fog:false,toneMapped:false}));s.scale.set(0.075,0.042,1);s.center.set(0.5,0);s.renderOrder=20;s.raycast=()=>{};return s;}
/** list — [{id, building, x, y, z, color, free}]; tops — {buildingId: [x,y,z]}. Возвращает Group; userData: {mode:'unit'|'building', items:[{id,building,n,x,y,z}]}. */
function build(T,list,tops){
  const g=new T.Group();g.name='pins';if(!list.length){g.userData={mode:'none',items:[]};return g;}
  if(list.length<=MAX){
    const P=[],C=[];list.forEach(u=>{P.push(u.x,u.y,u.z);const c=new T.Color(u.color);C.push(c.r,c.g,c.b);});
    const pg=new T.BufferGeometry();pg.setAttribute('position',new T.Float32BufferAttribute(P,3));pg.setAttribute('color',new T.Float32BufferAttribute(C,3));
    const mk=(size,o)=>{const m=new T.Points(pg,new T.PointsMaterial(Object.assign({size,sizeAttenuation:false,map:dotTex(T),alphaTest:0.4,transparent:true,depthTest:false,depthWrite:false,fog:false,toneMapped:false},o)));m.raycast=()=>{};m.frustumCulled=false;return m;};
    const a=mk(15,{color:0xffffff}),b=mk(10.5,{vertexColors:true});a.renderOrder=18;b.renderOrder=19;g.add(a,b);
    g.userData={mode:'unit',items:list.map(u=>({id:u.id,building:u.building,n:1,x:u.x,y:u.y,z:u.z}))};return g;}
  const by=new Map();list.forEach(u=>{const q=by.get(u.building)||{n:0,id:null,free:false};q.n++;if(!q.id||(u.free&&!q.free)){q.id=u.id;q.free=!!u.free;}by.set(u.building,q);});
  const items=[];by.forEach((q,b)=>{const p=tops[b];if(!p)return;const s=badge(T,String(q.n),'#4f46e5');s.position.set(p[0],p[1],p[2]);g.add(s);items.push({id:q.id,building:b,n:q.n,x:p[0],y:p[1],z:p[2]});});
  g.userData={mode:'building',items};return g;}
/** Метка под курсором (px, py — координаты в области w × h): элемент items или null. */
function pick(T,g,camera,w,h,px,py,r){
  if(!g||!g.visible||!g.userData.items)return null;const v=new T.Vector3(),big=g.userData.mode==='building';let best=null,bd=1e9;
  g.userData.items.forEach(q=>{v.set(q.x,q.y,q.z).project(camera);if(v.z>1||v.z<-1)return;const x=(v.x*0.5+0.5)*w,y=(-v.y*0.5+0.5)*h,dx=px-x,dy=py-(big?y-0.018*h:y),d=Math.hypot(dx,dy);if(d<(r||(big?20:11))&&d<bd){bd=d;best=q;}});return best;}
/** То же по лучу (для R3F): rad — радиус попадания в радианах. */
function pickRay(T,g,ray,rad){if(!g||!g.userData.items)return null;const v=new T.Vector3();let best=null,ba=rad;
  g.userData.items.forEach(q=>{v.set(q.x,q.y,q.z).sub(ray.origin);const d=v.length();if(d<0.1)return;if(g.userData.mode==='building')v.y+=0.018*d;const a=v.angleTo(ray.direction);if(a<ba){ba=a;best=q;}});return best;}
function dispose(g){g.traverse(o=>{if(o.geometry&&!o.isSprite)o.geometry.dispose();if(o.material){if(o.isSprite&&o.material.map)o.material.map.dispose();o.material.dispose();}});}
Z.pins={MAX,build,pick,pickRay,dispose};
})(typeof globalThis!=='undefined'?globalThis:this);
