/* scene/models.js — готовые 3D-модели (GLB) для объектов района: загрузка по каталогу набора, кэш, масштаб из catalog.json.
   Ключ модели — «набор/модель», например kenney-city-commercial/building-n. При ошибке загрузки возвращается null,
   а вызывающий код оставляет процедурную модель. */
(function(){
'use strict';
const APP=window.APP=window.APP||{};

/** Базовый адрес моделей: /static/models/ на странице с бэкенда, иначе путь к assets/models относительно этого скрипта. */
function defaultBase(){
  if(typeof location==='undefined')return '/static/models/';
  if(location.pathname.indexOf('/proto/')===0)return '/static/models/';
  const cur=document.currentScript&&document.currentScript.src;
  return cur?new URL('../../../assets/models/',cur).href:'../assets/models/';
}
if(!APP.MODELS_BASE)APP.MODELS_BASE=defaultBase();

const catalogs=new Map(),templates=new Map();
let pending=0,waiters=[];
/** Учитывает произвольный Promise в idle(). */
function track(p){pending++;const done=()=>{if(--pending===0){const w=waiters;waiters=[];w.forEach(f=>f());}};p.then(done,done);return p;}

/** Каталог набора (catalog.json) или null. */
function catalog(set){
  if(!catalogs.has(set))catalogs.set(set,fetch(APP.MODELS_BASE+set+'/catalog.json').then(r=>r.ok?r.json():null).catch(()=>null));
  return catalogs.get(set);
}
function splitKey(key){const i=String(key||'').indexOf('/');return i<1?null:[key.slice(0,i),key.slice(i+1)];}

/** Шаблон модели: Group в метрах, основание на y=0, центр по XZ в начале координат. Загружается один раз. */
function template(key){
  if(templates.has(key))return templates.get(key);
  const parts=splitKey(key);
  const p=!parts||typeof THREE==='undefined'||!THREE.GLTFLoader?Promise.resolve(null):track(catalog(parts[0]).then(cat=>{
    const info=cat&&cat.models&&cat.models[parts[1]];if(!info)return null;
    return new Promise(res=>new THREE.GLTFLoader().load(APP.MODELS_BASE+parts[0]+'/'+info.file,g=>{
      const root=g.scene;root.scale.setScalar(cat.scale||1);root.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;
        (Array.isArray(o.material)?o.material:[o.material]).forEach(m=>{m.name='kenney';});}});
      const holder=new THREE.Group();holder.add(root);holder.userData.info=info;res(holder);},undefined,()=>res(null)));
  }).catch(()=>null));
  templates.set(key,p);return p;
}
/** Новый экземпляр модели (Promise<Group|null>) с полями userData.info = {w,d,h,…} из каталога. */
function create(key){return template(key).then(t=>{if(!t)return null;const g=t.clone(true);g.userData.info=t.userData.info;g.userData.model=key;return g;});}
/** Размеры модели {w,d,h} из каталога без загрузки GLB. */
function size(key){const parts=splitKey(key);return parts?catalog(parts[0]).then(c=>c&&c.models&&c.models[parts[1]]||null):Promise.resolve(null);}
/** Promise, который выполняется, когда завершились все начатые загрузки. */
function idle(){return pending===0?Promise.resolve():new Promise(r=>waiters.push(r));}

APP.Models={catalog,create,size,idle,track,splitKey};
})();
