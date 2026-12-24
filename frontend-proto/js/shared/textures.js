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
  'concrete-rough':[1.5,1.5],'asphalt-road':[6,6],'paving-grey':[1.2,1.2],'tiles-sand':[1.5,1.5],'roof-tiles':[1,1],'steel-corrugated':[2,1],'grass':[2,2],'rubber-play':[1,1],'garden-grass':[2,2],'terrace-wood':[1.6,1.6],'paving-cobble':[2,2],'hedge-leaves':[1.2,1.2],'proc-acp':[1.2,3],'proc-granite':[2.4,1.2],'proc-plaster':[2,2],'proc-clinker':[1,0.6]};
/** Усиление albedo: сцена без sRGB-вывода (outputEncoding = Linear), поэтому JPEG берётся как есть, а гейном выравнивается яркость с прежними материалами. */
const GAIN={'stone-masonry':1.45,'stone-blocks':1.5,'brick-red':1.6,'brick-dark':1.6,'cladding-grey':1.3,'concrete-smooth':1.0,'concrete-rough':1.3,'asphalt-road':1.3,
  'paving-grey':1.25,'tiles-sand':1.0,'roof-tiles':1.4,'steel-corrugated':1.2,'grass':0.75,'rubber-play':1.6,'garden-grass':1.05,'terrace-wood':0.95,'paving-cobble':1.35,'hedge-leaves':0.95};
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

/* ---------- процедурные фасады v1.6: АКП, гранит, штукатурка «короед» (рисуются на canvas, без файлов; работают и при ?tex=0) ---------- */
function prng(seed){let a=seed>>>0||1;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
const PROC={
  /** Клинкер: кирпич 250 × 65 мм со швом 10 мм, тёмно-коричневые тона и обжиговые пятна; тайл 1 × 0,6 м (8 рядов вразбежку). */
  'proc-clinker':{size:[1,0.6],px:[512,308],gain:1,draw(g,W,H){
    const r=prng(97);g.fillStyle='#bfb6a8';g.fillRect(0,0,W,H);
    const bw=W/4,bh=H/8,j=Math.max(2,Math.round(0.01/1*W));
    for(let row=0;row<8;row++)for(let c=-1;c<4;c++){
      const x=c*bw+(row%2?bw/2:0),y=row*bh,v=0.62+r()*0.38;
      g.fillStyle='rgb('+Math.round(120*v+26)+','+Math.round(66*v+14)+','+Math.round(46*v+10)+')';g.fillRect(x+j/2,y+j/2,bw-j,bh-j);
      for(let i=0;i<10;i++){g.fillStyle='rgba('+(r()<0.5?'30,12,6':'200,140,90')+','+(0.08+r()*0.18)+')';g.fillRect(x+j+r()*(bw-2*j),y+j+r()*(bh-2*j),1+r()*3,1+r()*2);}}
  }},
  /** АКП: кассеты 1,2 × 3 м, тёмные швы 15 мм, лёгкий градиент и блик по вертикали; тайл = одна кассета. */
  'proc-acp':{size:[1.2,3],px:[256,640],gain:1,draw(g,W,H){
    const r=prng(7);g.fillStyle='#f4f4f4';g.fillRect(0,0,W,H);
    const gr=g.createLinearGradient(0,0,W,0);gr.addColorStop(0,'rgba(255,255,255,0.0)');gr.addColorStop(0.35,'rgba(255,255,255,0.28)');gr.addColorStop(0.62,'rgba(0,0,0,0.0)');gr.addColorStop(1,'rgba(0,0,0,0.10)');
    g.fillStyle=gr;g.fillRect(0,0,W,H);
    const gv=g.createLinearGradient(0,0,0,H);gv.addColorStop(0,'rgba(255,255,255,0.10)');gv.addColorStop(0.5,'rgba(0,0,0,0.0)');gv.addColorStop(1,'rgba(0,0,0,0.08)');g.fillStyle=gv;g.fillRect(0,0,W,H);
    for(let i=0;i<900;i++){g.fillStyle='rgba(0,0,0,'+(r()*0.025)+')';g.fillRect(r()*W,r()*H,1.5,1.5);} // зерно металла
    const sw=Math.max(3,Math.round(0.015/1.2*W)),sh=Math.max(3,Math.round(0.015/3*H)); // шов 15 мм
    g.fillStyle='#222831';g.fillRect(0,0,sw,H);g.fillRect(0,0,W,sh);
    g.fillStyle='rgba(255,255,255,0.35)';g.fillRect(sw,0,1,H);g.fillRect(0,sh,W,1); // грань кассеты
  }},
  /** Гранит: полированные плиты 0,6 × 1,2 м (стоят вертикально, 4 плиты в тайле 2,4 × 1,2 м), шов 4 мм, мелкая крапчатость и блик. */
  'proc-granite':{size:[2.4,1.2],px:[1024,512],gain:1,draw(g,W,H){
    const r=prng(31);g.fillStyle='#d6d6d6';g.fillRect(0,0,W,H);const pw=W/4;
    for(let k=0;k<4;k++){const x=k*pw,sh=0.8+r()*0.2;g.fillStyle='rgb('+Math.round(214*sh)+','+Math.round(212*sh)+','+Math.round(210*sh)+')';g.fillRect(x,0,pw,H);
      for(let i=0;i<420;i++){const d=r()<0.55;g.fillStyle=d?'rgba(30,26,24,'+(0.18+r()*0.35)+')':'rgba(255,255,255,'+(0.2+r()*0.4)+')';const sz=0.8+r()*2.2;g.fillRect(x+r()*pw,r()*H,sz,sz);}
      const gl=g.createLinearGradient(x,0,x+pw,H);gl.addColorStop(0,'rgba(255,255,255,'+(0.08+r()*0.14)+')');gl.addColorStop(1,'rgba(0,0,0,0.08)');g.fillStyle=gl;g.fillRect(x,0,pw,H);}
    g.fillStyle='rgba(20,20,20,0.9)';const t=Math.max(2,Math.round(0.004/2.4*W));
    for(let k=0;k<4;k++)g.fillRect(k*pw,0,t,H);g.fillRect(0,0,W,t);
  }},
  /** «Короед»: мелкая фактура и тонкие вертикальные борозды; тайл 2 × 2 м. */
  'proc-plaster':{size:[2,2],px:[512,512],gain:1,draw(g,W,H){
    const r=prng(53);g.fillStyle='#ececec';g.fillRect(0,0,W,H);
    for(let i=0;i<5200;i++){const l=r()<0.5;g.fillStyle=l?'rgba(255,255,255,'+(0.1+r()*0.25)+')':'rgba(70,60,50,'+(0.05+r()*0.12)+')';g.fillRect(r()*W,r()*H,1+r()*2.2,1+r()*2.2);} // зерно
    for(let i=0;i<1700;i++){const x=r()*W,y=r()*H,L=8+r()*48,w=0.8+r()*1.4;                                                 // борозды
      g.fillStyle='rgba(60,50,40,'+(0.10+r()*0.16)+')';g.fillRect(x,y,w,L);g.fillStyle='rgba(255,255,255,'+(0.10+r()*0.2)+')';g.fillRect(x+w,y,0.8,L*0.9);}
  }}
};
Z.PROC_TEX=PROC;
/** data-URL превью процедурного набора (для CSS-образцов в админке). */
const _pdu={};
Z.procDataURL=id=>{const P=PROC[id];if(!P||typeof document==='undefined')return '';if(_pdu[id])return _pdu[id];const c=document.createElement('canvas');c.width=P.px[0];c.height=P.px[1];P.draw(c.getContext('2d'),c.width,c.height);return _pdu[id]=c.toDataURL('image/png');};
function procTex(id){const key=id+'/color';if(cache[key])return cache[key];
  const t=T(),P=PROC[id],c=document.createElement('canvas');c.width=P.px[0];c.height=P.px[1];P.draw(c.getContext('2d'),c.width,c.height);
  const tex=new t.Texture(c);tex.needsUpdate=true;tex.wrapS=tex.wrapT=t.RepeatWrapping;tex.anisotropy=8;tex.userData={id,map:'color',ready:true,proc:true};
  cache[key]=tex;(stats.proc=stats.proc||[]).indexOf(id)<0&&stats.proc.push(id);return tex;} // процедурные наборы — отдельно от фото (stats.loaded/requested только для файлов)
/** Страница открыта файлом: картинку с диска WebGL не примет, берём встроенную из interior-assets.js или texture-assets.js (если набор там есть). */
function embedded(id){return typeof location!=='undefined'&&location.protocol==='file:'&&((Z.interiorAssets&&Z.interiorAssets.textures[id])||(Z.texAssets&&Z.texAssets[id]))||null;}
/** Текстура карты `map` (color|normal|rough) набора `id`; null, если фото-режим выключен или набор неизвестен.
    Возвращается сразу (1×1-заглушка), реальное изображение подставляется после загрузки. */
function photoTex(id,o){
  o=o||{};const map=o.map||'color';
  if(PROC[id]&&root.THREE)return map==='color'?procTex(id):null; // процедурные наборы — всегда, без файлов
  if(!ENABLED||!DEF[id])return null;
  if(map==='normal'&&!NORMALS)return null;
  const emb=embedded(id);if(emb&&map!=='color')return null;
  const key=id+'/'+map;if(cache[key])return cache[key];
  const t=T();const c=document.createElement('canvas');c.width=c.height=1;const g=c.getContext('2d');
  g.fillStyle=map==='normal'?'rgb(128,128,255)':'#fff';g.fillRect(0,0,1,1);
  const tex=new t.Texture(c);tex.needsUpdate=true;
  tex.wrapS=tex.wrapT=t.RepeatWrapping;tex.anisotropy=o.anisotropy||6;tex.userData={id,map,ready:false};
  if(map==='color'&&(o.srgb===true||Z.texSRGB)){if(t.sRGBEncoding)tex.encoding=t.sRGBEncoding;}
  cache[key]=tex;if(map==='color'&&stats.requested.indexOf(id)<0)stats.requested.push(id);
  if(emb){const img=new Image();img.onload=()=>{tex.image=img;tex.needsUpdate=true;tex.userData.ready=true;};img.src=emb.src;(stats.embedded=stats.embedded||[]).push(id);stats.requested.splice(stats.requested.indexOf(id),1);return tex;}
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
  if((!ENABLED&&!PROC[id])||!mat||!DEF[id]||mat.userData&&mat.userData.photo)return mat;
  if(stats.failed.indexOf(id)>=0)return mat; // набор уже не загрузился: материал остаётся процедурным, а не белым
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
const FACADE={brick:'brick-red',clinker:'brick-dark',stone:'stone-masonry',concrete:'concrete-smooth',acp:'proc-acp',granite:'proc-granite',plaster:'proc-plaster'};
Z.facadeTexId=key=>(FACADE[key]&&(PROC[FACADE[key]]||ENABLED))?FACADE[key]:null;
Z.FACADE_TEX=FACADE;
/** Опережающая загрузка наборов (кэш браузера). */
Z.preloadTex=function(ids){(ids||[]).forEach(id=>photoTex(id,{map:'color'}));};
sync();
if(typeof document!=='undefined'&&!document.body)document.addEventListener('DOMContentLoaded',sync);
})(typeof globalThis!=='undefined'?globalThis:this);
