/* shared/textures.js — фото-текстуры CC0 (ambientCG, Poly Haven) для материалов three.js.
   Обычный скрипт: регистрирует ZHK3D.photoTex / ZHK3D.photoMat. Подключается после three.min.js, до env3d.js.
   Каталог: /static/textures/catalog.json (запасной относительный путь ../static/textures/, затем assets/textures/);
   до его прихода используются размеры тайлов из таблицы DEF. Нет сети/каталога/`?tex=0` — материал остаётся прежним (процедурным).
   Карты: color (sRGB), normal (OpenGL), rough; UV считаются в шейдере по локальным координатам меша и нормали грани
   (вертикаль — x/z × y, горизонталь — x × z), поэтому текстура ложится «в метрах» на любую геометрию без UV. */
(function(root){
'use strict';
const Z=root.ZHK3D=root.ZHK3D||{};
const T=()=>root.THREE;
const qs=(typeof location!=='undefined'&&location.search)?new URLSearchParams(location.search):new URLSearchParams('');
const tp=(qs.get('tex')||'').toLowerCase();
/** Фото-режим включён по умолчанию; ?tex=0 — процедурные материалы; ?tex=nonormal — без карт нормалей. */
const ENABLED=!(tp==='0'||tp==='off'||tp==='false'||tp==='no'||!root.THREE);
const NORMALS=ENABLED&&tp!=='nonormal';
/** Размеры тайла (м), если каталог не загрузился. */
const DEF={'stone-masonry':[1.6,1.6],'stone-blocks':[2,2],'brick-red':[1.8,1.8],'brick-dark':[2,2],'cladding-grey':[1,1],'concrete-smooth':[2,1],
  'concrete-rough':[1.5,1.5],'asphalt-road':[6,6],'paving-grey':[1.2,1.2],'tiles-sand':[1.5,1.5],'roof-tiles':[1,1],'steel-corrugated':[2,1],'grass':[2,2],'rubber-play':[1,1]};
/** Усиление albedo: сцена без sRGB-вывода (outputEncoding = Linear), поэтому JPEG берётся как есть, а гейном выравнивается яркость с прежними материалами. */
const GAIN={'stone-masonry':1.45,'stone-blocks':1.5,'brick-red':1.6,'brick-dark':1.6,'cladding-grey':1.3,'concrete-smooth':1.0,'concrete-rough':1.3,'asphalt-road':1.3,
  'paving-grey':1.25,'tiles-sand':1.0,'roof-tiles':1.4,'steel-corrugated':1.2,'grass':0.75,'rubber-play':1.6};
const BASES=['/static/textures/','../static/textures/','static/textures/','assets/textures/','../assets/textures/'];
const stats={enabled:ENABLED,normals:NORMALS,base:null,catalog:false,requested:[],loaded:[],failed:[],maps:0};
root.__zhk=root.__zhk||{};root.__zhk.tex=stats;
Z.texSRGB=false; // true — если рендерер выводит в sRGB (renderer.outputEncoding = sRGBEncoding): color-карты помечаются sRGB
Z.texStats=()=>stats;Z.texEnabled=ENABLED;
const sync=()=>{try{if(root.document&&document.body){document.body.dataset.texLoaded=String(stats.loaded.length);document.body.dataset.texMode=ENABLED?'photo':'procedural';}}catch(e){}};

const sizes={};            // id → [w,h] (каталог поверх DEF)
const users={};            // id → список {uniform} для обновления размера после прихода каталога
let basePromise=null;
function tryFetch(url){return fetch(url).then(r=>{if(!r.ok)throw new Error(r.status);return r.json();});}
function resolveBase(){
  if(basePromise)return basePromise;
  if(!ENABLED||typeof fetch==='undefined')return basePromise=Promise.resolve(null);
  let i=0;const next=()=>{if(i>=BASES.length)return Promise.resolve(BASES[0]); // без каталога: пробуем первый путь, ошибки загрузки уйдут в failed
    const b=BASES[i++];return tryFetch(b+'catalog.json').then(cat=>{
      (cat.textures||[]).forEach(t=>{if(t.sizeM)sizes[t.id]=Array.isArray(t.sizeM)?t.sizeM:[t.sizeM,t.sizeM];});
      stats.catalog=true;stats.base=b;
      Object.keys(users).forEach(id=>users[id].forEach(u=>{if(!u.fixed)u.size.value.set(...(sizes[id]||DEF[id]||[1,1]));}));
      return b;},()=>next());};
  return basePromise=next();
}
Z.texReady=()=>resolveBase();

const cache={};
/** Текстура карты `map` (color|normal|rough) набора `id`; null, если фото-режим выключен или набор неизвестен.
    Возвращается сразу (1×1-заглушка), реальное изображение подставляется после загрузки. */
function photoTex(id,o){
  o=o||{};const map=o.map||'color';
  if(!ENABLED||!DEF[id])return null;
  if(map==='normal'&&!NORMALS)return null;
  const key=id+'/'+map;if(cache[key])return cache[key];
  const t=T();const c=document.createElement('canvas');c.width=c.height=1;const g=c.getContext('2d');
  g.fillStyle=map==='normal'?'rgb(128,128,255)':'#fff';g.fillRect(0,0,1,1);
  const tex=new t.Texture(c);tex.needsUpdate=true;
  tex.wrapS=tex.wrapT=t.RepeatWrapping;tex.anisotropy=o.anisotropy||6;tex.userData={id,map,ready:false};
  if(map==='color'&&(o.srgb===true||Z.texSRGB)){if(t.sRGBEncoding)tex.encoding=t.sRGBEncoding;}
  cache[key]=tex;if(map==='color'&&stats.requested.indexOf(id)<0)stats.requested.push(id);
  resolveBase().then(base=>{if(base==null)return;
    const file=map==='color'?'color.jpg':map==='normal'?'normal.jpg':'rough.jpg',img=new Image();
    img.onload=()=>{tex.image=img;tex.needsUpdate=true;tex.userData.ready=true;stats.maps++;
      if(map==='color'){stats.loaded.push(id);sync();}};
    img.onerror=()=>{if(map==='color'&&stats.failed.indexOf(id)<0){stats.failed.push(id);sync();(users[id]||[]).forEach(u=>u.revert());}};
    img.src=base+id+'/'+file;});
  return tex;
}
Z.photoTex=photoTex;

const VERT=`
  vec2 tpW;
  if(abs(normal.y)>0.7) tpW=vec2(position.x,-position.z*sign(normal.y));
  else if(abs(normal.z)>=abs(normal.x)) tpW=vec2(position.x*sign(normal.z),position.y);
  else tpW=vec2(-position.z*sign(normal.x),position.y);
  if(tpRot>0.5&&abs(normal.y)>0.7) tpW=vec2(-tpW.y,tpW.x);
  vUv=( uvTransform * vec3( tpW/tpSize+tpOff, 1 ) ).xy;`;

/** Превращает MeshStandardMaterial в фото-материал набора `id` (на месте) и возвращает его. Без фото-режима — не трогает.
    o: sizeM (число или [u,v] — переопределяет каталог), tint (0..1, доля цвета материала, по умолчанию 0.4),
       normal (false — без нормалей), rot (1 — повернуть горизонтальные грани на 90°), off ([u,v] смещение в тайлах). */
function photoMat(mat,id,o){
  o=o||{};
  if(!ENABLED||!mat||!DEF[id]||mat.userData&&mat.userData.photo)return mat;
  const t=T(),color=photoTex(id,{map:'color'});if(!color)return mat;
  const sz=o.sizeM!=null?(Array.isArray(o.sizeM)?o.sizeM:[o.sizeM,o.sizeM]):(sizes[id]||DEF[id]);
  const U={tpSize:{value:new t.Vector2(sz[0],sz[1])},tpOff:{value:new t.Vector2((o.off||[0,0])[0],(o.off||[0,0])[1])},tpRot:{value:o.rot?1:0}};
  const user={size:U.tpSize,fixed:o.sizeM!=null,revert(){ // фото не загрузилось — вернуть прежний (процедурный) материал
    mat.color.copy(orig.color);mat.map=orig.map;mat.roughness=orig.rough;mat.roughnessMap=orig.rmap;mat.normalMap=orig.nmap;
    if(orig.nscale)mat.normalScale=orig.nscale;mat.onBeforeCompile=orig.obc;mat.customProgramCacheKey=()=>'zhk-plain';mat.userData.photo=null;mat.needsUpdate=true;}};
  (users[id]=users[id]||[]).push(user);
  // оттенок: albedo × lerp(белый, цвет материала, tint)
  const orig={color:mat.color.clone(),map:mat.map,rough:mat.roughness,rmap:mat.roughnessMap,nmap:mat.normalMap,nscale:mat.normalScale&&mat.normalScale.clone(),obc:mat.onBeforeCompile};
  const base=o.color!=null?new t.Color(o.color):mat.color.clone();mat.userData.baseColor=base.getHex();
  mat.color.setRGB(1,1,1).lerp(base,o.tint!=null?o.tint:0.4);
  const gain=o.gain!=null?o.gain:(GAIN[id]||1);mat.color.multiplyScalar(gain);
  mat.map=color;mat.roughness=1;
  const rough=photoTex(id,{map:'rough'});if(rough)mat.roughnessMap=rough;
  const nrm=o.normal===false?null:photoTex(id,{map:'normal'});if(nrm){mat.normalMap=nrm;mat.normalScale=new t.Vector2(o.normalScale||1,o.normalScale||1);}
  mat.userData.photo=id;
  const prev=orig.obc;
  mat.onBeforeCompile=function(shader,r){
    Object.assign(shader.uniforms,U);
    shader.vertexShader=shader.vertexShader.replace('#include <uv_pars_vertex>','#include <uv_pars_vertex>\nuniform vec2 tpSize;uniform vec2 tpOff;uniform float tpRot;')
      .replace('#include <uv_vertex>',VERT);
    if(prev&&prev!==Z._noop)prev.call(this,shader,r);};
  mat.customProgramCacheKey=()=>'zhk-photo';
  mat.needsUpdate=true;
  return mat;
}
Z._noop=function(){};
Z.photoMat=photoMat;
/** Вызвать cb, когда набор `id` загружен (или сразу false при ошибке/выключенном режиме). */
Z.whenTex=function(id,cb){
  if(!ENABLED){cb(false);return;}
  const tex=photoTex(id,{map:'color'});if(!tex){cb(false);return;}
  if(tex.userData.ready){cb(true);return;}
  let n=0;const iv=setInterval(()=>{if(tex.userData.ready){clearInterval(iv);cb(true);}else if(stats.failed.indexOf(id)>=0||++n>400){clearInterval(iv);cb(false);}},150);
};
/** Фото-набор фасада по материалу корпуса (brick|clinker|stone|concrete; glass и неизвестные — null). */
const FACADE={brick:'brick-red',clinker:'brick-dark',stone:'stone-masonry',concrete:'concrete-smooth'};
Z.facadeTexId=key=>ENABLED&&FACADE[key]||null;
Z.FACADE_TEX=FACADE;
/** Опережающая загрузка наборов (кэш браузера). */
Z.preloadTex=function(ids){(ids||[]).forEach(id=>photoTex(id,{map:'color'}));};
sync();
if(typeof document!=='undefined'&&!document.body)document.addEventListener('DOMContentLoaded',sync);
})(typeof globalThis!=='undefined'?globalThis:this);
