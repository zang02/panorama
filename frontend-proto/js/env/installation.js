/* env/installation.js — «инсталляция»: объект, форма/цвет/подпись которого задаются CSS-переменными
   (--obj-color, --obj-w/h/d, --obj-shape, --obj-glow). Источники стиля по приоритету:
   1) e.customCss (свой CSS объекта, хранится в данных ЖК),  2) e.css (файл из css/objects/),  3) css по умолчанию типа. */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const {put}=APP;
APP.envBuilders=APP.envBuilders||{};
APP.envBuilders.installation=function(e,cfg,grp){
  const T=this.three,self=this;
  const shapeGeo=(s,v)=>{const w=v.w,h=v.h,d=v.d;
    if(s==='cylinder')return new T.CylinderGeometry(w/2,w/2,h,24);
    if(s==='sphere')return new T.SphereGeometry(Math.max(w,d)/2,24,16);
    if(s==='cone')return new T.ConeGeometry(w/2,h,24);
    if(s==='torus')return new T.TorusGeometry(Math.max(w,h)/2,0.22,12,32);
    return new T.BoxGeometry(w,h,d);};
  const mat=new T.MeshStandardMaterial({color:0xa855f7,roughness:0.4,metalness:0.2,emissive:0xa855f7,emissiveIntensity:0.3});
  const mesh=new T.Mesh(new T.BoxGeometry(2,4,2),mat);mesh.position.y=2.2;mesh.castShadow=true;grp.add(mesh);
  let el=null,labelPos=new T.Vector3(e.x,5.5,e.z);
  if(typeof document!=='undefined'&&document.body){
    el=document.createElement('div');el.className='zhk-inst-label zhk-o-'+e.id;el.textContent=e.name;document.body.appendChild(el);
    (this._htmlLabels=this._htmlLabels||[]).push({el,pos:labelPos});
  }
  const cssFile=e.css||cfg.css;
  if(e.customCss)APP.injectCSS(e.id,e.customCss.replace(/\.zhk-inst\b/g,'.zhk-o-'+e.id));
  const apply=()=>{
    const v=APP.readVars('zhk-inst',e.id);
    mesh.geometry.dispose();mesh.geometry=shapeGeo(v.shape,v);
    mesh.position.y=(v.shape==='torus'?v.h/2+0.2:v.h/2)+0.2;
    const c=new T.Color(v.color);mat.color.copy(c);mat.emissive.copy(c);mat.emissiveIntensity=v.glow;
    if(v.shape==='torus')mesh.rotation.x=0;
    labelPos.set(e.x,v.h+1.6,e.z);
    if(el&&v.label)el.textContent=v.label;
    (APP._applied=APP._applied||{})[e.id]={shape:v.shape,color:v.color,w:v.w,h:v.h,d:v.d};
  };
  apply();
  APP.loadCSS(cssFile).then(apply);
  cfg.noLabel=true; // подпись — HTML-элемент со стилями из CSS, а не спрайт
};
})();
