/* scene/cars.js — машины Kenney Car Kit (CC0) по assets/models/kenney-car-kit/catalog.json.
   Неравномерный scale из каталога доводит модель до реальных габаритов, колёса стоят на земле (min Y = 0), нос модели смотрит в +Z.
   Экземпляры клонируют общую геометрию — сотни машин на местах паркинга почти ничего не стоят по памяти. */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const SET='kenney-car-kit';
let catP=null;const tpl=new Map();
/** Каталог набора (promise; null, если недоступен). */
function catalog(){if(!catP)catP=(APP.Models?APP.Models.catalog(SET):Promise.resolve(null));return catP;}
/** Шаблон модели: Group {w,l,h} в метрах, колёса на y=0, центр по XZ в начале координат. */
function template(name){
  if(tpl.has(name))return tpl.get(name);
  const p=catalog().then(cat=>{
    const info=cat&&cat.models&&cat.models[name];if(!info||!THREE.GLTFLoader)return null;
    return new Promise(res=>new THREE.GLTFLoader().load(APP.MODELS_BASE+SET+'/'+info.file,g=>{
      const o=g.scene,s=info.scale||[1,1,1];o.scale.set(s[0],s[1],s[2]);
      o.traverse(m=>{if(m.isMesh){m.castShadow=true;m.receiveShadow=true;(Array.isArray(m.material)?m.material:[m.material]).forEach(x=>{x.name='kenney-car';});}});
      const bb=new THREE.Box3().setFromObject(o);o.position.y-=bb.min.y;o.position.x-=(bb.min.x+bb.max.x)/2;o.position.z-=(bb.min.z+bb.max.z)/2;
      if(info.yaw)o.rotation.y=info.yaw*Math.PI/180;
      const h=new THREE.Group();h.add(o);h.userData.info=info;h.name='car:'+name;res(h);},undefined,()=>res(null)));
  }).catch(()=>null);
  tpl.set(name,p);return p;
}
/** Ставит машины list=[{model,x,z,rot,y?}] в группу parent (rot — градусы вокруг Y); promise завершается, когда все загружены. */
function place(parent,list){
  const done=Promise.all(list.map(c=>template(c.model).then(t=>{
    if(!t)return;const g=t.clone(true);g.position.set(c.x,c.y||0,c.z);g.rotation.y=(c.rot||0)*Math.PI/180;g.userData.car=true;parent.add(g);})));
  return APP.Models?APP.Models.track(done):done;
}
APP.Cars={catalog,template,place,SET};
})();
