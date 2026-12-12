/* scene/engine.js — ядро 3D-сцены (камера, свет, hover/click, перелёты). Здания, паркинги и объекты района подключаются отдельными файлами через реестры. */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const {put,STATUS,MATERIALS,FRAMES,ENV_TYPES,GFH,FH}=APP;
APP.buildingBuilders=APP.buildingBuilders||{};APP.parkingBuilders=APP.parkingBuilders||{};APP.envBuilders=APP.envBuilders||{};
const Scene=APP.Scene={
  three:null,scene:null,camera:null,renderer:null,controls:null,tween:null,
  buildingGroup:null,envGroup:null,labelGroup:null,unitMeshes:new Map(),hitboxes:[],
  hoverId:null,selectedId:null,viewAngle:0,
  highlightFn:null,onHover:null,onSelect:null,
  /** Параметры сцены: context — кольцо городского контекста; envDefaultModels — модели Kenney для типовых объектов района без поля model. */
  opts:{context:false,envDefaultModels:false},contextGroup:null,

  init(container){
    const T=THREE;this.three=T;
    const sc=this.scene=new T.Scene();sc.background=this._sky();sc.fog=new T.Fog(0xc2d6e8,80,240);
    const cam=this.camera=new T.PerspectiveCamera(45,innerWidth/innerHeight,0.5,600);cam.position.set(40,30,46);
    const r=this.renderer=new T.WebGLRenderer({antialias:true});r.setSize(innerWidth,innerHeight);r.setPixelRatio(Math.min(devicePixelRatio,2));
    r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap;r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.05;
    container.appendChild(r.domElement);
    const ctr=this.controls=new T.OrbitControls(cam,r.domElement);
    ctr.enableDamping=true;ctr.dampingFactor=0.07;ctr.maxPolarAngle=Math.PI/2-0.03;ctr.minDistance=8;ctr.maxDistance=160;ctr.target.set(0,7,0);
    ctr.addEventListener('start',()=>this.tween=null);
    sc.add(new T.HemisphereLight(0xdcecff,0x55606e,0.95));
    const sun=new T.DirectionalLight(0xfff3df,1.4);sun.position.set(40,60,30);sun.castShadow=true;
    sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.near=8;sun.shadow.camera.far=200;
    const s=70;sun.shadow.camera.left=-s;sun.shadow.camera.right=s;sun.shadow.camera.top=s;sun.shadow.camera.bottom=-s;sun.shadow.bias=-0.0004;sc.add(sun);
    const rim=new T.DirectionalLight(0x9ec5ff,0.3);rim.position.set(-34,26,-30);sc.add(rim);
    this.buildingGroup=new T.Group();this.envGroup=new T.Group();this.labelGroup=new T.Group();this.contextGroup=new T.Group();
    sc.add(this.buildingGroup,this.envGroup,this.labelGroup,this.contextGroup);
    this._terrain();addEventListener('resize',()=>this._resize());this._pointer();this._loop();
  },
  _sky(){const c=document.createElement('canvas');c.width=2;c.height=256;const g=c.getContext('2d');
    const gr=g.createLinearGradient(0,0,0,256);gr.addColorStop(0,'#5f9fd4');gr.addColorStop(.5,'#9fc2e0');gr.addColorStop(1,'#d8e6f0');
    g.fillStyle=gr;g.fillRect(0,0,2,256);return new THREE.CanvasTexture(c);},
  _label(text,o){o=o||{};const c=document.createElement('canvas');c.width=256;c.height=72;const g=c.getContext('2d');
    g.fillStyle=o.bg||'rgba(10,15,30,0.78)';const rr=10;g.beginPath();g.moveTo(rr,2);g.arcTo(254,2,254,70,rr);g.arcTo(254,70,2,70,rr);g.arcTo(2,70,2,2,rr);g.arcTo(2,2,254,2,rr);g.closePath();g.fill();
    g.fillStyle=o.fg||'#fff';g.font='bold '+(o.fs||38)+'px Manrope,Arial,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(text,128,38);
    const tex=new THREE.CanvasTexture(c);const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false}));
    sp.scale.set(o.sx||5,o.sy||1.4,1);return sp;},
  _terrain(){
    const T=this.three,g=new T.Group();
    const ground=new T.Mesh(new T.PlaneGeometry(500,500),new T.MeshStandardMaterial({name:'ground',color:0x586b4e,roughness:1}));ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;g.add(ground);
    const lawn=new T.Mesh(new T.BoxGeometry(50,0.2,46),new T.MeshStandardMaterial({name:'lawn',color:0x3e6b39,roughness:0.95}));lawn.position.y=0.1;lawn.receiveShadow=true;g.add(lawn);
    const path=new T.MeshStandardMaterial({name:'path',color:0xb9b0a0,roughness:0.9});
    g.add(put(new T.Mesh(new T.BoxGeometry(50,0.22,3),path),{position:new T.Vector3(0,0.12,0)}));
    g.add(put(new T.Mesh(new T.BoxGeometry(3,0.22,46),path),{position:new T.Vector3(0,0.12,0)}));
    const road=new T.MeshStandardMaterial({name:'road',color:0x2f343b,roughness:0.9});
    g.add(put(new T.Mesh(new T.BoxGeometry(140,0.16,9),road),{position:new T.Vector3(0,0.08,30),receiveShadow:true}));
    g.add(put(new T.Mesh(new T.BoxGeometry(9,0.16,140),road),{position:new T.Vector3(-34,0.08,0),receiveShadow:true}));
    for(let x=-64;x<=64;x+=7)g.add(put(new T.Mesh(new T.BoxGeometry(3.4,0.18,0.3),new T.MeshStandardMaterial({name:'roadmark',color:0xe6edf2})),{position:new T.Vector3(x,0.1,30)}));
    for(let z=-64;z<=64;z+=7)g.add(put(new T.Mesh(new T.BoxGeometry(0.3,0.18,3.4),new T.MeshStandardMaterial({name:'roadmark',color:0xe6edf2})),{position:new T.Vector3(-34,0.1,z)}));
    this.scene.add(g);
  },
  _dims(b){const f=FRAMES[b.frame]||FRAMES.slab;const slot=5.2;const base=b.perFloor*slot+1.4;return{slot,bw:base*f.w,bd:8*f.d};},

  rebuild(active){
    const T=this.three;
    [this.buildingGroup,this.labelGroup].forEach(grp=>{while(grp.children.length)grp.remove(grp.children[0]);});
    this.unitMeshes.clear();this.hitboxes=[];
    active.buildings.forEach(b=>{
      const pivot=new T.Group();pivot.position.set(b.x,0.2,b.z);pivot.rotation.y=(b.rot||0)*Math.PI/180;
      const bf=APP.buildingBuilders[b.kind==='parking'?'parking':'residential'];bf.call(this,b,pivot,active);
      this.buildingGroup.add(pivot);
      const top=(b.kind==='parking'?(b.ptype==='underground'?2:b.floors*1.7):GFH+(b.floors-1)*FH)+3;
      const lab=this._label(b.name,{sx:Math.max(5,b.name.length*0.6),fg:'#fff'});lab.position.set(b.x,0.2+top,b.z);this.labelGroup.add(lab);
    });
    this._env(active);this._context(active);this.refresh();
  },
  /** Promise: все модели GLB, запрошенные при последней перестройке, загружены (или заменены процедурными). */
  ready(){return APP.Models?APP.Models.idle():Promise.resolve();},
  _env(active){
    const T=this.three;while(this.envGroup.children.length)this.envGroup.remove(this.envGroup.children[0]);
    if(this._htmlLabels)this._htmlLabels.forEach(h=>h.el.remove());this._htmlLabels=[];
    (active.env||[]).forEach(e=>{
      const cfg=Object.assign({},ENV_TYPES[e.type]||ENV_TYPES.house);const grp=new T.Group();grp.position.set(e.x,0,e.z);grp.rotation.y=(e.rot||0)*Math.PI/180;
      const fn=APP.envBuilders[e.type]||APP.envBuilders.house;fn.call(this,e,cfg,grp);
      let lab=null;
      if(!cfg.noLabel){lab=this._label((cfg.icon?cfg.icon+' ':'')+e.name,{sx:Math.max(4,e.name.length*0.42),fg:'#e2e8f0'});
      lab.position.set(e.x,(cfg.h||2)+1.6,e.z);this.labelGroup.add(lab);}
      this._envModel(e,grp,lab);
      this.envGroup.add(grp);
    });
    for(const[x,z]of[[-18,9],[18,8],[-17,-10],[17,-12]])this.envGroup.add(this._tree(x,z,1));
  },
  /** Ключ модели объекта: e.model, а при включённой опции envDefaultModels — модель из envDefaults каталога для зданий района. */
  _envModelKey(e,cat){
    if(e.model)return e.model;
    const list=this.opts.envDefaultModels&&cat&&cat.envDefaults&&cat.envDefaults[e.type];
    if(!list||!list.length)return null;
    let h=0;String(e.id||'').split('').forEach(c=>{h=(h*31+c.charCodeAt(0))>>>0;});
    return APP.contextSet+'/'+list[h%list.length];
  },
  /** Заменяет процедурную модель объекта на GLB; при ошибке загрузки процедурная остаётся. */
  _envModel(e,grp,lab){
    if(!APP.Models||!(e.model||this.opts.envDefaultModels))return;
    const set=e.model?APP.Models.splitKey(e.model):[APP.contextSet];if(!set)return;
    APP.Models.track(APP.Models.catalog(set[0]).then(cat=>{
      const key=this._envModelKey(e,cat);if(!key)return null;
      return APP.Models.create(key);
    }).then(m=>{
      if(!m||grp.parent!==this.envGroup)return; // объект уже убран перестройкой сцены
      while(grp.children.length)grp.remove(grp.children[0]);grp.add(m);
      if(lab)lab.position.y=m.userData.info.h+1.6;
    }));
  },
  /** Кольцо городского контекста (если включено опцией context): расстановка детерминирована от id ЖК. */
  _context(active){
    if(!this.contextGroup){this.contextGroup=new this.three.Group();this.scene.add(this.contextGroup);}
    const g=this.contextGroup;while(g.children.length)g.remove(g.children[0]);
    if(!this.opts.context||!APP.Models||!APP.contextPlan)return;
    APP.Models.track(APP.Models.catalog(APP.contextSet).then(cat=>{
      if(!cat||g!==this.contextGroup)return;
      const list=APP.contextPlan(active,b=>this._dims(b),cat);
      return Promise.all(list.map(p=>APP.Models.create(p.model).then(m=>{
        if(!m)return;m.position.set(p.x,0,p.z);m.rotation.y=p.rot*Math.PI/180;m.userData.context=true;g.add(m);})));
    }));
  },
  _tree(x,z,s){const T=this.three,g=new T.Group();
    g.add(put(new T.Mesh(new T.CylinderGeometry(0.14,0.2,1.2,7),new T.MeshStandardMaterial({name:'trunk',color:0x5a3a1a})),{position:new T.Vector3(0,0.6,0)}));
    g.add(put(new T.Mesh(new T.DodecahedronGeometry(1.1,0),new T.MeshStandardMaterial({name:'leaf',color:0x2f7d37,roughness:0.85})),{position:new T.Vector3(0,1.8,0),castShadow:true}));
    g.position.set(x,0.2,z);g.scale.setScalar(s);return g;},
  refresh(){if(this.highlightFn)this.highlightFn();},
  paint(u,mode){const v=this.unitMeshes.get(u.id);if(!v)return;const cfg=STATUS[u.status];
    const edge=(c,o)=>{if(v.edges&&v.edges.material&&v.edges.material.color){v.edges.material.color.setHex(c);v.edges.material.opacity=o;}};
    if(mode==='selected'){v.mat.color.setHex(cfg.base);v.mat.opacity=1;v.mat.emissive.setHex(0x6366f1);v.mat.emissiveIntensity=0.8;edge(0xffffff,1);}
    else if(mode==='hover'){v.mat.color.setHex(cfg.base);v.mat.opacity=1;v.mat.emissive.setHex(cfg.base);v.mat.emissiveIntensity=0.6;edge(0xffffff,0.9);}
    else if(mode==='match'){v.mat.color.setHex(cfg.base);v.mat.opacity=0.9;v.mat.emissive.setHex(cfg.em);v.mat.emissiveIntensity=0.25;edge(cfg.base,0.7);}
    else{v.mat.color.setHex(0x263142);v.mat.opacity=0.14;v.mat.emissive.setHex(0);v.mat.emissiveIntensity=0;edge(0x334155,0.1);}
  },
  _pointer(){const T=this.three,ray=new T.Raycaster(),m=new T.Vector2(),dom=this.renderer.domElement;let down={x:0,y:0};
    dom.addEventListener('pointerdown',e=>down={x:e.clientX,y:e.clientY});
    dom.addEventListener('pointermove',e=>{if(e.target!==dom){if(this.onHover)this.onHover(null);return;}
      m.x=(e.clientX/innerWidth)*2-1;m.y=-(e.clientY/innerHeight)*2+1;ray.setFromCamera(m,this.camera);
      const hit=ray.intersectObjects(this.hitboxes,false);
      if(hit.length){const id=hit[0].object.userData.id;dom.style.cursor='pointer';if(this.hoverId!==id){this.hoverId=id;this.refresh();}if(this.onHover)this.onHover(id,e.clientX,e.clientY);return;}
      if(this.hoverId){this.hoverId=null;this.refresh();}dom.style.cursor='grab';if(this.onHover)this.onHover(null);});
    dom.addEventListener('pointerup',e=>{if(e.target!==dom)return;if(Math.hypot(e.clientX-down.x,e.clientY-down.y)>6)return;
      m.x=(e.clientX/innerWidth)*2-1;m.y=-(e.clientY/innerHeight)*2+1;ray.setFromCamera(m,this.camera);
      const hit=ray.intersectObjects(this.hitboxes,false);if(hit.length&&this.onSelect)this.onSelect(hit[0].object.userData.id);});},
  flyTo(pos,look){this.tween={sp:this.camera.position.clone(),ep:pos.clone(),st:this.controls.target.clone(),et:look.clone(),t:0};},
  focusUnit(id){const v=this.unitMeshes.get(id);if(!v)return;const p=new this.three.Vector3();v.grp.getWorldPosition(p);this.flyTo(p.clone().add(new this.three.Vector3(13,6,15)),p);},
  cam(p){const T=this.three,M={overview:[[40,30,46],[0,7,0]],front:[[0,15,48],[0,10,0]],top:[[0,70,10],[0,2,0]],aerial:[[48,46,0],[0,5,0]]}[p];if(M)this.flyTo(new T.Vector3(...M[0]),new T.Vector3(...M[1]));},
  turn(d){this.viewAngle+=d;const r=50,a=this.viewAngle*Math.PI/4;this.flyTo(new this.three.Vector3(Math.sin(a)*r,28,Math.cos(a)*r),new this.three.Vector3(0,7,0));},
  _resize(){this.camera.aspect=innerWidth/innerHeight;this.camera.updateProjectionMatrix();this.renderer.setSize(innerWidth,innerHeight);},
  _loop(){const self=this;(function anim(){requestAnimationFrame(anim);
    if(self.tween){self.tween.t=Math.min(1,self.tween.t+0.05);const e=1-Math.pow(1-self.tween.t,3);self.camera.position.lerpVectors(self.tween.sp,self.tween.ep,e);self.controls.target.lerpVectors(self.tween.st,self.tween.et,e);if(self.tween.t>=1)self.tween=null;}
    self.controls.update();if(self._htmlLabels&&self._htmlLabels.length)self._projectHtml();self.renderer.render(self.scene,self.camera);})();},
  _projectHtml(){const T=this.three,v=new T.Vector3(),W=innerWidth,Hh=innerHeight;this._htmlLabels.forEach(h=>{v.copy(h.pos).project(this.camera);const vis=v.z<1&&Math.abs(v.x)<1.1&&Math.abs(v.y)<1.1;h.el.style.display=vis?'':'none';if(vis){h.el.style.transform=`translate(${(v.x*0.5+0.5)*W}px,${(-v.y*0.5+0.5)*Hh}px) translate(-50%,-100%)`;}});}
};
Object.assign(APP,{Scene});
})();
