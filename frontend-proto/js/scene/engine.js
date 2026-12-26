/* scene/engine.js — ядро 3D-сцены (камера, свет, hover/click, перелёты). Здания, паркинги и объекты района подключаются отдельными файлами через реестры. */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const {put,STATUS,MATERIALS,FRAMES,ENV_TYPES,GFH,FH}=APP;
APP.buildingBuilders=APP.buildingBuilders||{};APP.parkingBuilders=APP.parkingBuilders||{};APP.envBuilders=APP.envBuilders||{};
const Scene=APP.Scene={
  three:null,scene:null,camera:null,renderer:null,controls:null,tween:null,
  buildingGroup:null,envGroup:null,labelGroup:null,siteGroup:null,unitMeshes:new Map(),hitboxes:[],occluders:[],site:null,sun:null,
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
    const hemi=this.hemi=new T.HemisphereLight(0xdcecff,0x55606e,0.95);sc.add(hemi);
    const sun=this.sun=new T.DirectionalLight(0xfff3df,1.4);sc.add(sun.target);sun.position.set(40,60,30);sun.castShadow=true;
    sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.near=8;sun.shadow.camera.far=200;
    const s=70;sun.shadow.camera.left=-s;sun.shadow.camera.right=s;sun.shadow.camera.top=s;sun.shadow.camera.bottom=-s;sun.shadow.bias=-0.0004;sc.add(sun);
    const rim=new T.DirectionalLight(0x9ec5ff,0.3);rim.position.set(-34,26,-30);sc.add(rim);
    this.buildingGroup=new T.Group();this.envGroup=new T.Group();this.labelGroup=new T.Group();this.contextGroup=new T.Group();this.carGroup=new T.Group();
    sc.add(this.buildingGroup,this.envGroup,this.labelGroup,this.contextGroup,this.carGroup);
    this._terrain();addEventListener('resize',()=>this._resize());this._pointer();this._loop();
  },
  _sky(){const c=document.createElement('canvas');c.width=2;c.height=256;const g=c.getContext('2d');
    const gr=g.createLinearGradient(0,0,0,256);gr.addColorStop(0,'#5f9fd4');gr.addColorStop(.5,'#9fc2e0');gr.addColorStop(1,'#d8e6f0');
    g.fillStyle=gr;g.fillRect(0,0,2,256);return new THREE.CanvasTexture(c);},
  /** Масштаб подписей: на кварталах крупнее 80 м подписи растут, чтобы читаться с общего вида. */
  _labelK(){const R=this.site&&this.site.info?this.site.info.R:30;return Math.max(1,R/42);},
  _label(text,o){o=o||{};const c=document.createElement('canvas');c.width=256;c.height=72;const g=c.getContext('2d');
    g.fillStyle=o.bg||'rgba(10,15,30,0.78)';const rr=10;g.beginPath();g.moveTo(rr,2);g.arcTo(254,2,254,70,rr);g.arcTo(254,70,2,70,rr);g.arcTo(2,70,2,2,rr);g.arcTo(2,2,254,2,rr);g.closePath();g.fill();
    g.fillStyle=o.fg||'#fff';let fs=o.fs||38;if(o.sub)fs=Math.min(fs,34);g.font='bold '+fs+'px Manrope,Arial,sans-serif';while(fs>14&&((g.measureText&&g.measureText(text))||{width:0}).width>236){fs-=2;g.font='bold '+fs+'px Manrope,Arial,sans-serif';}g.textAlign='center';g.textBaseline='middle';g.fillText(text,128,o.sub?26:38);
    if(o.sub){let f2=22;g.font='600 '+f2+'px Manrope,Arial,sans-serif';while(f2>11&&g.measureText(o.sub).width>236){f2-=1;g.font='600 '+f2+'px Manrope,Arial,sans-serif';}g.fillStyle=o.subFg||'#c7d2fe';g.fillText(o.sub,128,55);}
    const tex=new THREE.CanvasTexture(c);const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false}));
    sp.scale.set(o.sx||5,o.sy||1.4,1);return sp;},
  /** Основание земли с отверстиями под рампы паркинга (мировые прямоугольники {x0,x1,z0,z1}). */
  _cutGround(holes,size){
    const T=this.three,gr=this._ground;if(!gr)return;size=Math.max(500,Math.ceil((size||500)/100)*100);const key=JSON.stringify(holes||[])+'|'+size;if(gr.userData.holes===key)return;gr.userData.holes=key;
    const old=gr.geometry,h=size/2;
    if(!holes||!holes.length)gr.geometry=new T.PlaneGeometry(size,size);
    else{const sh=new T.Shape();sh.moveTo(-h,-h);sh.lineTo(h,-h);sh.lineTo(h,h);sh.lineTo(-h,h);sh.closePath();
      holes.forEach(H=>{const p=new T.Path();p.moveTo(H.x0,-H.z0);p.lineTo(H.x0,-H.z1);p.lineTo(H.x1,-H.z1);p.lineTo(H.x1,-H.z0);p.closePath();sh.holes.push(p);});
      gr.geometry=new T.ShapeGeometry(sh);}
    old.dispose();},
  _terrain(){
    const T=this.three,g=new T.Group();
    const ground=new T.Mesh(new T.PlaneGeometry(500,500),new T.MeshStandardMaterial({name:'ground',color:0x586b4e,roughness:1}));ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;g.add(ground);this._ground=ground;
    this.scene.add(g);this.siteGroup=new T.Group();this.scene.add(this.siteGroup);
  },
  /** Площадка и улицы вокруг корпусов квартала; по габаритам настраиваются тени, туман и пределы камеры. */
  _site(active){
    const T=this.three;if(!this.siteGroup){this.siteGroup=new T.Group();this.scene.add(this.siteGroup);}
    while(this.siteGroup.children.length)this.siteGroup.remove(this.siteGroup.children[0]);
    const site=this.site=APP.Site.build(this,active,this.neighbors||[]);this.siteGroup.add(site.group);
    const inf=site.info,R=inf.R;
    this.district=this._districtOf(active,inf);const R2=Math.max(R,this.district.R);
    // Дальность обзора считается по всему району (активный ЖК + соседи + общие объекты): E — диаметр района, камера на максимальном
    // удалении от цели видит самую дальнюю точку района на расстоянии maxDistance + E; туман начинается после неё, камера дальше тумана.
    const E=2*R2,maxD=Math.max(160,R*3.6,R2*3.4,R2*2.5);this.viewLimits={E,maxDistance:maxD,fogNear:Math.max(80,R*1.6,R2*1.2,maxD+E),R2};
    this.viewLimits.fogFar=Math.max(240,R*5,R2*4.2,this.viewLimits.fogNear+1.5*E);this.viewLimits.cameraFar=Math.max(600,R2*12,this.viewLimits.fogFar*1.3);
    this._cutGround(site.holes,2*(Math.max(Math.abs(this.district.cx),Math.abs(this.district.cz))+R2)+500+maxD+(active.geo?2*(maxD+1.5*this._cityRadius()):0));
    if(this.scene.fog){this.scene.fog.near=this.viewLimits.fogNear;this.scene.fog.far=this.viewLimits.fogFar;}
    if(this.controls){this.controls.maxDistance=maxD;this.controls.minDistance=Math.max(8,Math.min(14,R*0.15));}
    if(this.camera){this.camera.far=this.viewLimits.cameraFar;this.camera.updateProjectionMatrix();}
    if(this.sun){const s=Math.max(70,R*1.25,R2*0.8),c=this.sun.shadow.camera;c.left=-s;c.right=s;c.top=s;c.bottom=-s;c.far=Math.max(200,R*4);
      this.sun.target.position.set(inf.cx,0,inf.cz);this.sun.position.set(inf.cx+0.55*R*1.4,R*1.5,inf.cz+0.4*R*1.4);
      this.sun.shadow.mapSize.set(2048,2048);
      if(this.sun.shadow.map){this.sun.shadow.map.dispose();this.sun.shadow.map=null;}
      c.updateProjectionMatrix();}
    return site;
  },
  /** Габариты района: кварталы активного ЖК и соседей + объекты района (по каталожным размерам) — центр и радиус обзора. */
  _districtOf(active,inf){
    const Z=(globalThis.ZHK3D&&globalThis.ZHK3D.handles)?globalThis.ZHK3D:undefined,u=this.site&&this.site.union||inf;let x0=u.minX,x1=u.maxX,z0=u.minZ,z1=u.maxZ;
    this._envList(active).forEach(e=>{const f=Z&&Z.handles(e.type)?Z.footprint(e,APP.envCatalog):{w:6,d:6},a=APP.rotRad(e.rot),c=Math.cos(a),s=Math.sin(a);
      [[-1,-1],[1,-1],[1,1],[-1,1]].forEach(k=>{const lx=k[0]*f.w/2,lz=k[1]*f.d/2,X=e.x+lx*c+lz*s,Zz=e.z-lx*s+lz*c;x0=Math.min(x0,X);x1=Math.max(x1,X);z0=Math.min(z0,Zz);z1=Math.max(z1,Zz);});});
    return{cx:(x0+x1)/2,cz:(z0+z1)/2,hw:(x1-x0)/2,hd:(z1-z0)/2,R:Math.hypot(x1-x0,z1-z0)/2};},
  /** Объекты района для сцены: объекты активного ЖК + улицы, аллеи и скверы соседей; одинаковые (type,x,z,rot,w,d) — один раз. */
  _envList(active){
    const key=e=>[e.type,e.x,e.z,e.rot||0,e.w,e.d].join('|'),seen=new Set(),out=[];this._envOwn=new Set();
    (active.env||[]).forEach(e=>{const k=key(e);if(seen.has(k))return;seen.add(k);out.push(e);this._envOwn.add(e);});
    (this.neighbors||[]).forEach(n=>(n.env||[]).forEach(e=>{
      const share=e.type==='lane'||e.type==='promenade'||e.type==='park'||e.type==='lake_park'||(e.type==='sports'&&(e.w||0)*(e.d||0)>=600);
      if(!share)return;const k=key(e);if(seen.has(k))return;seen.add(k);out.push(e);}));
    return out;},
  _dims(b){const f=FRAMES[b.frame]||FRAMES.slab;const slot=5.2;const base=b.perFloor*slot+1.4;return{slot,bw:base*f.w,bd:8*f.d};},

  rebuild(active,neighbors){
    const T=this.three,t0=performance.now();
    if(neighbors!==undefined)this.neighbors=neighbors||[];
    [this.buildingGroup,this.labelGroup].forEach(grp=>{while(grp.children.length)grp.remove(grp.children[0]);});
    if(this.nbGroup){this.scene.remove(this.nbGroup);}this.nbGroup=new T.Group();this.nbGroup.name='neighbors';this.scene.add(this.nbGroup);
    if(this.parkingMode&&APP.Parking3D)APP.Parking3D.setMode(this,false);
    this.unitMeshes.clear();this.hitboxes=[];this.occluders=[];this.parkings=[];this.buildStats={};this.clickSprites=[];this.nearLabels=[];this.farLabels=[];this.parkSel=null;this._site(active);
    const phased=active.buildings.some(b=>b.phase&&b.kind==='residential');this._pinBuildings=active.buildings.filter(b=>b.kind==='residential');
    active.buildings.forEach(b=>{
      const pivot=new T.Group();pivot.position.set(b.x,0.2,b.z);pivot.rotation.y=APP.rotRad(b.rot);
      const bf=APP.buildingBuilders[b.kind==='parking'?'parking':'residential'];bf.call(this,b,pivot,active);
      this.buildingGroup.add(pivot);
      const top=APP.Site.buildingHeight(b)+3;
      // подземный паркинг с рампой подписан меткой у въезда (Parking3D), здесь подпись по центру двора не нужна: она налезала на «Двор без машин»
      if(b.kind==='parking'&&b.geometry&&b.geometry.type==='underground'&&b.geometry.ramp)return;
      const k=this._labelK();
      if(phased&&b.kind==='residential'){ // у очередей — мелкая метка корпуса («A1»), видна при приближении
        const lab=this._label(b.code||b.name,{sx:3.4*Math.max(1,k*0.5),sy:1.1*Math.max(1,k*0.5),fs:40,fg:'#fff',bg:'rgba(10,15,30,0.7)'});lab.position.set(b.x,0.2+top,b.z);lab.visible=false;lab.userData.near=140;this.labelGroup.add(lab);this.nearLabels.push(lab);return;}
      const lab=this._label(b.name,{sx:Math.max(5,b.name.length*0.6)*k,sy:1.4*k,fg:'#fff'});lab.position.set(b.x,0.2+top,b.z);this.labelGroup.add(lab);
    });
    this._phaseLabels(active);this._neighbors(active);
    this._env(active);this._cars(active);this._city(active);this._mountains(active);this._traffic(active);this._pinKey=null;this.refresh();
    const zz=window.__zhk=window.__zhk||{};
    zz.scene={complex:active.id,buildings:this.buildStats,env:this.envGroup.children.map(g=>({type:(g.children[0]&&g.children[0].name||'').replace(/^env-/,''),id:g.userData.envId||null})),
      phases:(this.site.phases||[]).map(p=>p.phase),neighbors:(this.neighbors||[]).map(n=>({id:n.id,name:n.name,mode:this.opts.high?'full':'massing',buildings:n.buildings.filter(b=>b.kind==='residential').length})),
      buildMs:Math.round(performance.now()-t0)};
    try{document.body.dataset.sceneComplex=active.id;document.body.dataset.sceneEnv=String(this.envGroup.children.length);}catch(e){}
    if(APP.SunMode){APP.SunMode.setActive(active,this.neighbors||[]);APP.SunMode.afterRebuild();}
    if(this.camera&&this._frameKey!==active.id){this._frameKey=active.id;this.cam('overview',true);} // новый ЖК — сразу общий вид по габаритам квартала
  },
  /** Метки очередей над квадратами активного ЖК: «Arena City Park A»; клик — камера на квадрат и фильтр по очереди (Scene.onPhase). */
  _phaseLabels(active){
    const T=this.three,short=APP.shortName?APP.shortName(active.name):active.name;this.phaseSprites=[];
    (this.site.phases||[]).forEach(p=>{
      const bl=active.buildings.find(b=>b.phase===p.phase&&b.kind==='residential'),sub=bl&&APP.Fin?APP.Fin.stageText(bl,APP.finCatalog):'';
      const W=Math.min(70,p.hw*1.15),lab=this._label(short+' '+p.phase,{sx:W,sy:W/3.55*1.05,fs:46,bg:'rgba(67,56,202,0.93)',fg:'#fff',sub});
      lab.userData.stage=sub;
      lab.position.set(p.cx,0.2+p.maxH+W*0.22+4,p.cz);lab.userData.phase=p.phase;lab.userData.hideBelow=110;lab.renderOrder=12;lab.material.depthTest=false;
      this.labelGroup.add(lab);this.clickSprites.push(lab);this.phaseSprites.push(lab);});
  },
  /** Соседние ЖК района контекстом: объёмы корпусов (ZHK3D.massingMany) без статусов; при opts.high — полные корпуса без квартир; одна метка-переключатель на ЖК. */
  _neighbors(active){
    const T=this.three,Z=globalThis.ZHK3D;if(!this.nbGroup||!(this.neighbors||[]).length)return;
    this.nbLabels=[];
    this.neighbors.forEach(n=>{
      const bs=n.buildings.filter(b=>b.kind==='residential'&&b.geometry);if(!bs.length)return;
      const inf=APP.Site.info({buildings:bs},this),holder=new T.Group();holder.name='nb-'+n.id;holder.userData.neighbor=n.id;
      if(this.opts.high){const fake={id:n.id,units:[],buildings:n.buildings,env:[]};
        bs.forEach(b=>{const pivot=new T.Group();pivot.position.set(b.x,0.2,b.z);pivot.rotation.y=APP.rotRad(b.rot);const hb=this.hitboxes.length,um=new Map(this.unitMeshes);
          APP.buildingBuilders.residential.call(this,b,pivot,fake);holder.add(pivot);});}
      else{const m=Z.massingMany(T,bs,{y0:0.2});holder.add(m);m.children.forEach(c=>this.occluders.push(c));}
      this.nbGroup.add(holder);
      const W=Math.min(64,inf.hw*0.5),lab=this._label(n.name,{sx:W,sy:W/3.55*1.05,fs:44,bg:'rgba(15,118,110,0.93)',fg:'#fff'});
      lab.position.set(inf.cx,0.2+inf.maxH+W*0.22+10,inf.cz);lab.userData.neighbor=n.id;lab.userData.hideBelow=140;lab.renderOrder=12;lab.material.depthTest=false;
      this.labelGroup.add(lab);this.clickSprites.push(lab);this.nbLabels.push(lab);});
  },
  /** Promise: все модели GLB, запрошенные при последней перестройке, загружены (или заменены процедурными). */
  ready(){return APP.Models?APP.Models.idle():Promise.resolve();},
  _env(active){
    const T=this.three,Z=(globalThis.ZHK3D&&globalThis.ZHK3D.handles)?globalThis.ZHK3D:undefined;while(this.envGroup.children.length)this.envGroup.remove(this.envGroup.children[0]);
    if(this._htmlLabels)this._htmlLabels.forEach(h=>h.el.remove());this._htmlLabels=[];
    const list=this._envList(active),phased=(this.site.phases||[]).length>0;this.envAll=list;
    if(Z&&Z.setContext)Z.setContext(list);
    list.forEach(e=>{
      if(phased&&e.type==='courtyard')return; // двор очереди — часть земли; фиксированный двор 12 × 10 м здесь не нужен
      const cfg=Object.assign({},ENV_TYPES[e.type]||ENV_TYPES.house);const grp=new T.Group();grp.userData.envId=e.id;grp.position.set(e.x,0.2,e.z);grp.rotation.y=APP.rotRad(e.rot);
      let top=cfg.h||2;
      if(Z&&Z.handles(e.type)){ // общий модуль: реальные габариты по каталогу
        const m=Z.buildEnv(T,e,APP.envCatalog,{all:list});grp.add(m);top=Math.max(2,new T.Box3().setFromObject(m).max.y);
      }else{const fn=APP.envBuilders[e.type]||APP.envBuilders.house;if(fn)fn.call(this,e,cfg,grp);}
      let lab=null;
      if(!cfg.noLabel){const k=this._labelK(),yardObj=(this.site.phases||[]).some(p=>e.x>p.minX&&e.x<p.maxX&&e.z>p.minZ&&e.z<p.maxZ); // объект внутри квадрата очереди
        const kk=yardObj?Math.min(k,2.2):k;
        const nm=e.type==='guest_parking'?'Гостевой паркинг · '+(Z&&Z.guestSpots?Z.guestSpots(e,APP.envCatalog)+' мест':''):e.name; // полное название — в списке объектов
        lab=this._label((cfg.icon?cfg.icon+' ':'')+nm,{sx:Math.max(4,nm.length*0.42)*kk,sy:1.4*kk,fg:'#e2e8f0'});
        lab.position.set(e.x,top+1.6,e.z);lab.userData.hideBelow=yardObj?16:e.type==='promenade'?130:55;if(yardObj)lab.userData.showBelow=95; // дворовые подписи — только вблизи очереди
        this.labelGroup.add(lab);this.farLabels.push(lab);}
      this._envModel(e,grp,lab);
      this.envGroup.add(grp);
    });
  },
  /** Машины Kenney: у объектов района и вдоль улиц (детерминированно от id ЖК). */
  _cars(active){
    const Z=(globalThis.ZHK3D&&globalThis.ZHK3D.handles)?globalThis.ZHK3D:undefined;if(!this.carGroup){this.carGroup=new this.three.Group();this.scene.add(this.carGroup);}
    while(this.carGroup.children.length)this.carGroup.remove(this.carGroup.children[0]);
    if(!Z||!APP.Cars||!APP.Models)return;const g=this.carGroup;
    APP.Models.track(APP.Cars.catalog().then(cc=>{
      if(!cc||g!==this.carGroup)return;
      const list=[];(this.envAll||active.env||[]).forEach(e=>{if(this._envOwn&&!this._envOwn.has(e))return;if(Z.handles(e.type))list.push(...Z.envCars(e,APP.envCatalog,cc).map(c=>Object.assign(c,{y:0.2})));});
      const avoid=[];(APP.envObstacles?APP.envObstacles({env:this.envAll||active.env}):[]).forEach(o=>{const m=Math.min(o.hw,o.hd),L=Math.max(o.hw,o.hd),n=Math.max(1,Math.ceil(L/Math.max(m,2)));for(let i=0;i<n;i++){const t=n===1?0:-(L-m)+2*(L-m)*i/(n-1),lx=o.hw>=o.hd?t:0,lz=o.hw>=o.hd?0:t;avoid.push({x:o.x+lx*o.c+lz*o.s,z:o.z-lx*o.s+lz*o.c,r:m+3});}});
      Z.streetCars(this.site.roads,active.id||'c',cc,{avoid,max:(APP.maxStreetCars!=null?APP.maxStreetCars:60)}).forEach(c=>{c.y=0.16;list.push(c);});
      return APP.Cars.place(g,list);}));
  },
  /** Горы на горизонте (Geo.mountainsDeg): рельеф начинается у края земли. */
  _mountains(active){
    const M=(globalThis.ZHK3D||{}).mountains;if(this.mountainMesh){this.scene.remove(this.mountainMesh);this.mountainMesh.geometry.dispose();this.mountainMesh=null;}
    this.activeGeo=active.geo;if(!M||!M.has(active.geo))return;const d=this.district,lim=this.viewLimits;
    const m=this.mountainMesh=M.build(this.three,{geo:active.geo,cx:d.cx,cz:d.cz,inner:Math.max(d.R*1.5+200,active.geo&&this.opts.city!==false?this._cityRadius()*0.98:0),ground:0x586b4e});this.scene.add(m);
    if(this.camera){this.camera.far=Math.max(lim.cameraFar,m.userData.outer+lim.maxDistance+400);this.camera.updateProjectionMatrix();}},
  /** Движение: машины на улицах и пешеходы у коммерции (shared/traffic.js); тепловые полосы «Проходимость». */
  trafficOn:true,trafficAnim:!(typeof matchMedia!=='undefined'&&matchMedia('(prefers-reduced-motion:reduce)').matches),footfall:false,
  _traffic(active){
    const Z=globalThis.ZHK3D||{};if(this.traffic){this.scene.remove(this.traffic.group);this.traffic.dispose();this.traffic=null;}
    if(!Z.traffic||!this.site)return;const rs=this.site.roads,X=rs.filter(r=>r.dir==='x').map(r=>(r.z0+r.z1)/2).sort((a,b)=>a-b),V=rs.filter(r=>r.dir==='z').map(r=>(r.x0+r.x1)/2).sort((a,b)=>a-b),env=this.envAll||active.env||[];
    this.traffic=Z.traffic.build(this.three,{ring:{x0:V[0],x1:V[V.length-1],z0:X[0],z1:X[X.length-1]},off:1.35,buildings:active.buildings.concat(...(this.neighbors||[]).map(n=>n.buildings)),units:active.units,
      lanes:env.filter(e=>e.type==='lane'),promenades:env.filter(e=>e.type==='promenade'),loops:env.filter(e=>e.type==='lake_park').map(e=>Z.lakeLoop(e,APP.envCatalog)),seed:active.district||active.id,density:this.trafficDensity==null?1:this.trafficDensity,y:{road:0.16,lane:0.26,walk:0.21},shadow:true});
    this.scene.add(this.traffic.group);this._trafficVis();},
  _trafficVis(){if(!this.traffic)return;this.traffic.group.visible=!this.parkingMode;if(this.cityMesh)this.cityMesh.visible=!this.parkingMode;this.traffic.setMoving(this.trafficOn);this.traffic.setHeat(this.footfall);},
  setTraffic(on){this.trafficOn=on;if(on)this.trafficAnim=true;this._trafficVis();},
  setFootfall(on){this.footfall=on;this._trafficVis();},
  /** Метки подходящих вариантов (видны сквозь дома): list — квартиры и помещения; [] — убрать. */
  setPins(list){
    const P=(globalThis.ZHK3D||{}).pins;if(!P||!this.labelGroup)return;const key=list.map(u=>u.id+u.status[0]).join();if(this._pinKey===key)return;this._pinKey=key;
    if(this.pinGroup){this.scene.remove(this.pinGroup);P.dispose(this.pinGroup);}
    const v=new this.three.Vector3(),pos=[];list.forEach(u=>{const m=this.unitMeshes.get(u.id);if(!m||!m.grp)return;m.grp.updateWorldMatrix(true,false);m.grp.getWorldPosition(v);pos.push({id:u.id,building:u.buildingId,x:v.x,y:v.y,z:v.z,color:STATUS[u.status].base,free:u.status==='free'});});
    const tops={};(this._pinBuildings||[]).forEach(b=>{tops[b.id]=[b.x,APP.Site.buildingHeight(b)+2,b.z];});
    this.pinGroup=P.build(this.three,pos,tops);this.pinGroup.visible=!this.parkingMode;this.scene.add(this.pinGroup);},
  _pinAt(e){const P=(globalThis.ZHK3D||{}).pins;return P&&this.pinGroup&&!this.parkingMode?P.pick(this.three,this.pinGroup,this.camera,innerWidth,innerHeight,e.clientX,e.clientY):null;},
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
  /** Город вокруг района (shared/citymodel.js): дома и улицы OpenStreetMap, если у ЖК есть координаты и карта для них загружена; иначе — условные кварталы. */
  _cityRadius(){return this.opts.cityRadius||(Math.min(innerWidth,innerHeight)<600?950:1700);},
  _city(active){
    const Z=globalThis.ZHK3D||{};if(this.cityMesh){this.scene.remove(this.cityMesh);this.cityMesh.userData.dispose();this.cityMesh=null;}
    if(!active.geo||!Z.cityModel||!Z.cityMap||this.opts.city===false)return this._context(active);
    this._context({buildings:[]});const tok=this._cityTok={};
    const p=Z.cityMap.load().then(()=>{
      if(tok!==this._cityTok)return;
      const g=Z.cityModel.build(this.three,{data:Z.cityMap.data,geo:active.geo,buildings:active.buildings.concat(...(this.neighbors||[]).map(n=>n.buildings)),env:this.envAll||active.env,catalog:APP.envCatalog,spur:140,radius:this._cityRadius(),y:0.02,
        pal:{built:0x65745a,park:0x4c7a3d,wood:0x3f6b36,sport:0x5f8a4c,water:0x4f93c8,road:0x5a5e63,big:0x43484f,path:0x8b8a7e}});
      if(!g)return this._context(active);
      this.cityMesh=g;g.visible=!this.parkingMode;this.scene.add(g);const l=this.viewLimits,r=g.userData.radius;
      if(this.scene.fog){this.scene.fog.near=Math.max(l.fogNear,r*0.75);this.scene.fog.far=Math.max(l.fogFar,l.maxDistance+r*1.5);}
      this._mountains(active);if(window.__zhk&&window.__zhk.scene)window.__zhk.scene.city={houses:g.userData.houses,tris:g.userData.tris,links:g.userData.links};
    }).catch(()=>{if(tok===this._cityTok)this._context(active);});
    if(APP.Models&&APP.Models.track)APP.Models.track(p);},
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
  paint(u,mode){const v=this.unitMeshes.get(u.id);if(!v||this.windowView)return;const cfg=STATUS[u.status];
    if(v.facade&&v.edges)v.edges.visible=(mode==='hover'||mode==='selected'); // 800 контуров в общем виде только тормозят отрисовку
    const edge=(c,o)=>{if(v.edges&&v.edges.material&&v.edges.material.color){v.edges.material.color.setHex(c);v.edges.material.opacity=o;}};
    if(v.ter){const on=mode==='hover'||mode==='selected'||(this.showTerraces&&mode==='match'),sold=u.status==='sold',c=mode==='selected'?0x818cf8:sold?0x51607a:cfg.base;
      v.ter.g.visible=on;if(on){v.ter.fill.material.color.setHex(c);v.ter.line.material.color.setHex(c);v.ter.fill.material.opacity=mode==='match'&&!sold?0.3:0.45;}}
    // при включённых фильтрах проданные светлее обычного: иначе их не отличить от погашенных окон
    if(mode==='match'&&this.accent&&u.status==='sold'){v.mat.color.setHex(0xa8b8cf);v.mat.opacity=0.95;v.mat.emissive.setHex(0x64748b);v.mat.emissiveIntensity=0.35;edge(0xa8b8cf,0.7);return;}
    if(mode==='selected'){v.mat.color.setHex(cfg.base);v.mat.opacity=1;v.mat.emissive.setHex(0x6366f1);v.mat.emissiveIntensity=0.8;edge(0xffffff,1);}
    else if(mode==='hover'){v.mat.color.setHex(cfg.base);v.mat.opacity=1;v.mat.emissive.setHex(cfg.base);v.mat.emissiveIntensity=0.6;edge(0xffffff,0.9);}
    else if(mode==='match'){v.mat.color.setHex(cfg.base);v.mat.opacity=0.9;v.mat.emissive.setHex(cfg.em);v.mat.emissiveIntensity=0.25;edge(cfg.base,0.7);}
    else if(/^sun-/.test(mode)){const c=APP.SunMode.CLS_COL[mode.slice(4)];v.mat.color.setHex(c);v.mat.opacity=0.95;v.mat.emissive.setHex(c);v.mat.emissiveIntensity=mode==='sun-shade'?0.05:0.3;edge(c,0.7);}
    else{v.mat.color.setHex(0x263142);v.mat.opacity=0.14;v.mat.emissive.setHex(0);v.mat.emissiveIntensity=0;edge(0x334155,0.1);}
  },
  _pointer(){const T=this.three,ray=new T.Raycaster(),m=new T.Vector2(),dom=this.renderer.domElement;let down={x:0,y:0};
    dom.addEventListener('pointerdown',e=>down={x:e.clientX,y:e.clientY});
    dom.addEventListener('pointermove',e=>{if(e.target!==dom){if(this.onHover)this.onHover(null);return;}
      m.x=(e.clientX/innerWidth)*2-1;m.y=-(e.clientY/innerHeight)*2+1;ray.setFromCamera(m,this.camera);
      const pin=this._pinAt(e),hit=pin&&pin.n===1?[{object:{userData:{id:pin.id}}}]:pin?[]:this._pick(ray);
      if(!hit.length&&(pin||this._entryHit(ray)||this._spriteHit(ray))){dom.style.cursor='pointer';if(this.onHover)this.onHover(null);return;}
      if(hit.length){const id=hit[0].object.userData.id;dom.style.cursor='pointer';if(this.hoverId!==id){this.hoverId=id;this.refresh();}if(this.onHover)this.onHover(id,e.clientX,e.clientY);return;}
      if(this.hoverId){this.hoverId=null;this.refresh();}dom.style.cursor='grab';if(this.onHover)this.onHover(null);});
    dom.addEventListener('pointerup',e=>{if(e.target!==dom)return;if(Math.hypot(e.clientX-down.x,e.clientY-down.y)>6)return;
      m.x=(e.clientX/innerWidth)*2-1;m.y=-(e.clientY/innerHeight)*2+1;ray.setFromCamera(m,this.camera);
      const pin=this._pinAt(e);if(pin&&this.onSelect){this.onSelect(pin.id);return;}
      const sp=this._spriteHit(ray);
      if(sp){if(sp.userData.phase&&this.onPhase)this.onPhase(sp.userData.phase);else if(sp.userData.neighbor&&this.onNeighbor)this.onNeighbor(sp.userData.neighbor);return;}
      const pe=this._entryHit(ray);if(pe&&this.onParkEntry){this.onParkEntry(pe);return;}
      const hit=this._pick(ray);if(hit.length&&this.onSelect)this.onSelect(hit[0].object.userData.id);});},
  /** Попадание луча в въезд подземного паркинга (подпись или рампа) в обычном виде: возвращает паркинг P или null. */
  _entryHit(ray){if(this.parkingMode)return null;let best=null,bd=1e9;
    (this.parkings||[]).forEach(P=>{if(!P.entryHits)return;const h=ray.intersectObjects(P.entryHits,false);if(h.length&&h[0].distance<bd){bd=h[0].distance;best=P;}});
    if(!best)return null;const occ=ray.intersectObjects(this.occluders||[],false);return!occ.length||occ[0].distance>bd?best:null;},
  /** Попадание луча в кликабельную метку (очередь или соседний ЖК): возвращает спрайт или null; скрытые метки и метки за корпусами не считаются. */
  _spriteHit(ray){if(this.parkingMode)return null;const list=(this.clickSprites||[]).filter(sp=>sp.visible);if(!list.length)return null;
    const h=ray.intersectObjects(list,false);if(!h.length)return null;const occ=ray.intersectObjects(this.occluders||[],false);
    return!occ.length||occ[0].distance>h[0].distance?h[0].object:null;},
  /** Камера на корпус со стороны улицы. */
  focusBuilding(b){const g=APP.geometryOf(b),a=APP.rotRad(b.rot),L=g?g.length:30,H=g?Math.max(...g.sections.map(s=>s.height)):25,T=this.three,r=Math.max(L,H)*1.15+22;
    this.flyTo(new T.Vector3(b.x+Math.sin(a)*r+Math.cos(a)*L*0.35,H*0.85+14,b.z+Math.cos(a)*r-Math.sin(a)*L*0.35),new T.Vector3(b.x,H*0.42,b.z));},
  flyTo(pos,look){this.tween={sp:this.camera.position.clone(),ep:pos.clone(),st:this.controls.target.clone(),et:look.clone(),t:0};},
  /** Ближайшее пересечение луча с хитбоксами квартир; объёмы корпусов (occluders) закрывают квартиры за ними. */
  _pick(ray){
    if(this.parkingMode){const h=ray.intersectObjects(this.hitboxes,false);return h.length?[h[0]]:[];}
    const hit=ray.intersectObjects(this.hitboxes.concat(this.occluders),false);
    return hit.length&&hit[0].object.userData.id?[hit[0]]:[];
  },
  focusUnit(id){const v=this.unitMeshes.get(id);if(!v)return;const T=this.three,p=new T.Vector3();v.grp.getWorldPosition(p);
    if(v.facade){ // корпус по шаблону: камера перед фасадом квартиры, чуть сбоку и выше
      const n=new T.Vector3(0,0,1);if(v.grp.userData.side==='back')n.set(0,0,-1);else if(v.grp.userData.side==='start')n.set(-1,0,0);else if(v.grp.userData.side==='end')n.set(1,0,0);
      n.transformDirection(v.grp.matrixWorld);const side=new T.Vector3(-n.z,0,n.x);
      this.flyTo(p.clone().addScaledVector(n,26).addScaledVector(side,9).add(new T.Vector3(0,8,0)),p);return;}
    this.flyTo(p.clone().add(new T.Vector3(13,6,15)),p);},
  /** Параметры обзора по габаритам квартала: центр, радиус обзора D, высота цели. */
  _view(){const i=this.site&&this.site.info||{cx:0,cz:0,R:30,maxH:12};const D=i.R*1.7+i.maxH*0.6;return{c:i,D,ty:Math.max(7,i.maxH*0.3)};},
  cam(p,instant){const T=this.three,v=this._view(),c=v.c,D=v.D,V=(x,y,z)=>new T.Vector3(x,y,z);
    if(p==='mountains'&&this.mountainMesh&&this.activeGeo){const w=globalThis.ZHK3D.mountains.view(this.activeGeo,c),pos=V(...w.pos),tg=V(...w.target);
      if(instant){this.camera.position.copy(pos);this.controls.target.copy(tg);this.tween=null;this.controls.update();}else this.flyTo(pos,tg);return;}
    if(p==='district'&&this.district){const d=this.district,D2=Math.max(D,d.R*1.55);v.c=c;
      const pos=V(d.cx+D2*0.35,D2*0.62,d.cz+D2*0.95),tg=V(d.cx,2,d.cz);
      if(instant){this.camera.position.copy(pos);this.controls.target.copy(tg);this.tween=null;this.controls.update();}else this.flyTo(pos,tg);return;}
    if(p==='front'&&this.site&&this.site.phases&&this.site.phases.length>1){ // «Фасады» — по очередям: каждое нажатие — следующая очередь
      const ph=this.site.phases,i=((this._frontIdx==null?-1:this._frontIdx)+1)%ph.length;this._frontIdx=i;this.camPhase(ph[i].phase,instant,true);return;}
    const M={overview:[V(c.cx+D*0.55,D*0.52,c.cz+D*0.85),V(c.cx,v.ty,c.cz)],front:[V(c.cx,D*0.3+8,c.cz+D*1.05),V(c.cx,v.ty*1.1,c.cz)],
      top:[V(c.cx,D*1.75,c.cz+D*0.12),V(c.cx,1,c.cz)],aerial:[V(c.cx+D*1.0,D*0.68,c.cz),V(c.cx,v.ty*0.7,c.cz)]}[p];
    if(!M)return;if(instant){this.camera.position.copy(M[0]);this.controls.target.copy(M[1]);this.tween=null;this.controls.update();}else this.flyTo(M[0],M[1]);},
  /** Камера на квадрат очереди (phase — буква): перед южным фасадом (facade=true) или сверху-сбоку. */
  camPhase(phase,instant,facade){const p=(this.site&&this.site.phases||[]).find(x=>x.phase===phase);if(!p)return;const T=this.three;
    const R=Math.max(p.hw,p.hd),D=R*(facade?1.7:2.1)+p.maxH*0.6,pos=facade?new T.Vector3(p.cx+D*0.18,D*0.42+6,p.cz+D*1.0):new T.Vector3(p.cx+D*0.45,D*0.85,p.cz+D*0.75),tg=new T.Vector3(p.cx,Math.max(5,p.maxH*0.3),p.cz);
    if(instant){this.camera.position.copy(pos);this.controls.target.copy(tg);this.tween=null;this.controls.update();}else this.flyTo(pos,tg);},
  turn(d){this.viewAngle+=d;const v=this._view(),r=v.D*0.98,a=this.viewAngle*Math.PI/4;
    this.flyTo(new this.three.Vector3(v.c.cx+Math.sin(a)*r,v.D*0.5,v.c.cz+Math.cos(a)*r),new this.three.Vector3(v.c.cx,v.ty,v.c.cz));},
  /** «Вид из окна» (ZHK3D.windowView управляет камерой): без подсветки квартир, меток и подписей; орбита и подсказки стоят. */
  windowMode(on){this.windowView=on;this.tween=null;this.controls.enabled=!on;if(on){this.hoverId=null;if(this.onHover)this.onHover(null);}
    [this.labelGroup,this.pinGroup].forEach(o=>{if(o)o.visible=!on;});if(this._htmlLabels)this._htmlLabels.forEach(h=>{h.el.style.display='none';});
    // стёкла — обычного цвета, а не цвета статуса; при выходе подсветка возвращается
    if(on)this.unitMeshes.forEach(v=>{if(v.mat&&v.mat.emissive){v.mat.color.setHex(0x50657a);v.mat.opacity=0.92;v.mat.emissive.setHex(0x9fb8d0);v.mat.emissiveIntensity=0.12;}if(v.edges&&'visible'in v.edges)v.edges.visible=false;if(v.ter)v.ter.g.visible=false;});
    else{this._resize();this.refresh();}},
  _resize(){this.camera.aspect=innerWidth/innerHeight;this.camera.updateProjectionMatrix();this.renderer.setSize(innerWidth,innerHeight);},
  _loop(){const self=this;(function anim(){requestAnimationFrame(anim);
    if(self.windowView)self.tween=null;
    if(self.tween){self.tween.t=Math.min(1,self.tween.t+0.05);const e=1-Math.pow(1-self.tween.t,3);self.camera.position.lerpVectors(self.tween.sp,self.tween.ep,e);self.controls.target.lerpVectors(self.tween.st,self.tween.et,e);if(self.tween.t>=1)self.tween=null;}
    if(!self.windowView)self.controls.update();if(!self.windowView&&self.labelGroup&&performance.now()-(self._lt||0)>150){self._lt=performance.now();self._labelDist();}if(self._htmlLabels&&self._htmlLabels.length)self._projectHtml();if(self.onFrame)self.onFrame();const nw=performance.now(),dt=Math.min(0.1,(nw-(self._pt||nw))/1000);self._pt=nw;if(self.traffic&&self.trafficOn&&self.trafficAnim&&!self.parkingMode)self.traffic.update(dt);self.renderer.render(self.scene,self.camera);})();},
  /** Метки по дистанции: корпусные («A1») — ближе 140 м, метки очередей и соседних ЖК — дальше 110 м (вблизи не закрывают вид). */
  _labelDist(){const cp=this.camera.position,v=this.three.Vector3?this._v||(this._v=new this.three.Vector3()):null;if(!v)return;
    const d=sp=>sp.getWorldPosition(v).distanceTo(cp);
    (this.nearLabels||[]).forEach(l=>{const dd=d(l);l.visible=dd<(l.userData.near||140)||this.hoverBuilding===l;});
    (this.phaseSprites||[]).forEach(l=>{l.visible=!this.parkingMode&&d(l)>l.userData.hideBelow;});
    (this.farLabels||[]).forEach(l=>{const dd=d(l);l.visible=!this.parkingMode&&dd>l.userData.hideBelow&&dd<(l.userData.showBelow||1e9);});
    (this.nbLabels||[]).forEach(l=>{l.visible=!this.parkingMode&&d(l)>l.userData.hideBelow;});},
  _projectHtml(){const T=this.three,v=new T.Vector3(),W=innerWidth,Hh=innerHeight;this._htmlLabels.forEach(h=>{v.copy(h.pos).project(this.camera);const vis=!this.parkingMode&&h.pos.distanceTo(this.camera.position)<(this.site&&this.site.phases&&this.site.phases.length?95:1e9)&&v.z<1&&Math.abs(v.x)<1.1&&Math.abs(v.y)<1.1;h.el.style.display=vis?'':'none';if(vis){h.el.style.transform=`translate(${(v.x*0.5+0.5)*W}px,${(-v.y*0.5+0.5)*Hh}px) translate(-50%,-100%)`;}});}
};
Object.assign(APP,{Scene});
})();
