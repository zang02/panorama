/* variants/d-hybrid/js/glb.js — подключение GLB-моделей корпусов (вариант D).
   Не меняет ядро: оборачивает APP.buildingBuilders.residential и Scene.paint.
   Правило: если у корпуса задано b.model ('assets/models/<file>.glb') и файл есть и загрузился —
   процедурная оболочка прячется, вместо неё ставится модель, масштабированная под размеры корпуса.
   Квартиры остаются прозрачными «областями» поверх модели (для hover/click и подсветки статуса).
   Нет файла / ошибка / нет GLTFLoader → тихо остаётся процедурный корпус. */
(function(){
'use strict';
const APP=window.APP;
const GLB=APP.GLB={
  base:'',                       // префикс пути до assets (страница может переопределить)
  manifestUrl:'assets/models/manifest.json',
  strict:true,                   // true: запрашивать только файлы из manifest (без 404 в консоли)
  overlayOpacity:0.38,           // прозрачность подсветки квартир поверх модели
  stats:{requested:0,loaded:0,fallback:0,ms:[]},
  _manifest:null,_cache:{},
  manifest(){
    if(this._manifest)return this._manifest;
    return this._manifest=fetch(this.base+this.manifestUrl).then(r=>r.ok?r.json():{models:[]}).catch(()=>({models:[]}));
  },
  load(url){
    if(this._cache[url])return this._cache[url];
    const t0=performance.now();
    return this._cache[url]=new Promise((res,rej)=>{
      if(!THREE.GLTFLoader)return rej(new Error('GLTFLoader не подключён'));
      new THREE.GLTFLoader().load(this.base+url,g=>{this.stats.ms.push(Math.round(performance.now()-t0));res(g.scene)},undefined,rej);
    });
  }
};

const origBuilder=APP.buildingBuilders.residential;
APP.buildingBuilders.residential=function(b,pivot,active){
  const Scene=this;
  const before=new Set(pivot.children);
  origBuilder.call(Scene,b,pivot,active);
  if(!b.model)return;
  // части процедурной оболочки = всё, что не группа квартиры
  const unitGroups=new Set();
  active.units.filter(u=>u.buildingId===b.id).forEach(u=>{const v=Scene.unitMeshes.get(u.id);if(v){unitGroups.add(v.grp);}});
  const shell=pivot.children.filter(c=>!before.has(c)&&!unitGroups.has(c));
  GLB.stats.requested++;
  GLB.manifest().then(m=>{
    const listed=(m.models||[]).some(x=>b.model.endsWith(x.file));
    if(GLB.strict&&!listed)throw new Error('нет в manifest: '+b.model);
    return GLB.load(b.model);
  }).then(src=>{
    if(!pivot.parent)return;                       // сцену успели перестроить
    const T=THREE,obj=src.clone(true);
    const dim=Scene._dims(b),h=APP.GFH+(b.floors-1)*APP.FH;
    const box=new T.Box3().setFromObject(obj),sz=box.getSize(new T.Vector3());
    if(sz.x<1e-6||sz.y<1e-6||sz.z<1e-6)throw new Error('пустая модель');
    let sx=dim.bw/sz.x,sy=h/sz.y,sz2=dim.bd/sz.z;
    if(b.modelFit==='uniform'){sx=sz2=sy=Math.min(sx,sy,sz2);}
    obj.scale.set(sx,sy,sz2);
    const c=box.getCenter(new T.Vector3());
    obj.position.set(-c.x*sx,0.3-box.min.y*sy,-c.z*sz2);   // центр по XZ, низ на цоколь
    obj.traverse(n=>{if(n.isMesh){n.castShadow=n.receiveShadow=true;}});
    shell.forEach(m=>m.visible=false);
    unitGroups.forEach(g=>g.children.forEach(ch=>{if(!(ch.userData&&ch.userData.id)&&!ch.isLineSegments)ch.visible=false;}));
    active.units.filter(u=>u.buildingId===b.id).forEach(u=>{const v=Scene.unitMeshes.get(u.id);if(v)v.glb=true;});
    pivot.add(obj);b._glbOk=true;GLB.stats.loaded++;
    Scene.refresh();
  }).catch(err=>{GLB.stats.fallback++;b._glbOk=false;
    if(typeof console!=='undefined')console.warn('[glb] fallback → процедурный корпус «'+b.name+'»:',(err&&err.message)||(err&&err.type==='error'?'файл не загружен (404/сеть)':err));});
};

// квартиры поверх модели — полупрозрачные
const origPaint=APP.Scene.paint;
APP.Scene.paint=function(u,mode){
  origPaint.call(this,u,mode);
  const v=this.unitMeshes.get(u.id);
  if(v&&v.glb&&v.mat&&mode!=='selected'&&mode!=='hover'){
    v.mat.opacity=Math.min(v.mat.opacity,GLB.overlayOpacity);
  }
};
})();
