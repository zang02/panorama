/* scene/sun-mode.js — режим «Солнце» прототипа: дата и время, свет и тени, небо, диск солнца, инсоляция квартир (Web Worker),
   компас. Расчёты — общий модуль ZHK3D.sun (shared/sun.js). Интерфейс (кнопки, ползунок) подключает index.html через SunMode.ui. */
(function(){
'use strict';
const APP=window.APP=window.APP||{},Z=window.ZHK3D,S=Z.sun;
const pad=n=>String(n).padStart(2,'0'),iso=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const MONTH=['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
const dateRu=d=>{const m=d.match(/^(\d+)-(\d+)-(\d+)/);return(+m[3])+' '+MONTH[+m[2]-1];};
const hm=m=>pad(Math.floor(Math.round(m)/60))+':'+pad(Math.round(m)%60);
const lerp=(a,b,t)=>a+(b-a)*t,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const SIDE_NAME={'С':'север','СВ':'северо-восток','В':'восток','ЮВ':'юго-восток','Ю':'юг','ЮЗ':'юго-запад','З':'запад','СЗ':'северо-запад'};
const CLS_COL={sunny:0xffb020,partial:0xfff0c8,shade:0x6f86a6};
const CLS_NAME={sunny:'солнечная',partial:'частично',shade:'теневая'};

const SM=APP.SunMode={on:false,playing:false,date:null,min:null,active:null,neighbors:[],cache:new Map(),pending:new Map(),
  lastMs:null,CLS_COL,CLS_NAME,dateRu,hm,SIDE_NAME,
  today(){return iso(new Date());},
  /** Дата фильтра «Солнце»: дата режима, если он включён, иначе 21 марта текущего года. */
  filterDate(){return this.on?this.date:(new Date().getFullYear()+'-03-21');},
  geo(){return S.geoOf(this.active&&this.active.geo);},
  times(date){return S.times(this.geo(),date||this.date||this.today());},
  setActive(active,neighbors){this.active=active;this.neighbors=neighbors||[];this._boxes=null;this._bmap=null;this.cls=null;},
  /** Препятствия района: жилые корпуса активного ЖК и соседей. */
  boxes(){if(!this._boxes){const all=(this.active?this.active.buildings:[]).concat(...this.neighbors.map(n=>n.buildings||[]));this._boxes=S.boxes(all);}return this._boxes;},
  bmap(){if(!this._bmap){this._bmap={};(this.active?this.active.buildings:[]).forEach(b=>{if(b.kind==='residential'&&b.geometry&&b.geometry.sections)this._bmap[b.id]=b;});}return this._bmap;},
  key(date){const a=this.active;return a?a.id+'|'+(a.geometryHash||'')+'|'+date:'';},
  /** Часы инсоляции квартиры за дату (синхронно, с кэшем результата расчёта ЖК). */
  hoursOf(u,date){
    date=date||this.filterDate();const r=this.cache.get(this.key(date));if(r&&r[u.id]!=null)return r[u.id];
    const b=this.bmap()[u.buildingId];if(!b||!u.facade||!u.facade.length)return null;
    try{return S.insolation(u,b,this.boxes(),this.geo(),date);}catch(e){return null;}},
  /** Часы/класс только из готового расчёта (без вычислений) — для перекраски и фильтра. */
  cachedHours(u,date){const r=this.cache.get(this.key(date||this.filterDate()));return r&&r[u.id]!=null?r[u.id]:null;},
  cachedClass(u,date){const h=this.cachedHours(u,date);return h==null?null:S.klass(h);},
  classOf(u,date){const h=this.hoursOf(u,date);return h==null?null:S.klass(h);},
  /** Стороны света окон, словами: «юг и восток». */
  sidesText(u){const b=this.bmap()[u.buildingId];if(!b)return '';
    const names=S.windowSides(u,b,this.geo()).map(k=>SIDE_NAME[k]);return names.length<2?names.join(''):names.slice(0,-1).join(', ')+' и '+names[names.length-1];},
  sunLine(u){const date=this.filterDate(),h=this.hoursOf(u,date);if(h==null)return null;
    const sides=this.sidesText(u),t=(Math.round(h*10)/10).toFixed(1).replace('.',',');
    return{hours:h,cls:S.klass(h),text:`Солнце: ~${t} ч в день (${dateRu(date)})${sides?' · окна на '+sides:''}`};},
  /** Расчёт инсоляции квартир активного ЖК за дату: Promise<{unitId:часы}>; Web Worker, при его отсутствии — кусками в основном потоке. */
  compute(date){
    const key=this.key(date);if(this.cache.has(key))return Promise.resolve(this.cache.get(key));
    if(this.pending.has(key))return this.pending.get(key);
    const a=this.active,bm=this.bmap(),units=a.units.filter(u=>u.category==='apartment'&&bm[u.buildingId]&&u.facade&&u.facade.length)
      .map(u=>({id:u.id,b:u.buildingId,section:u.section,floor:u.floor,facade:u.facade}));
    const buildings={};Object.keys(bm).forEach(id=>{const b=bm[id],g=b.geometry;buildings[id]={x:b.x,z:b.z,rot:b.rot||0,kind:b.kind,geometry:{depth:g.depth,groundFloorHeight:g.groundFloorHeight,floorHeight:g.floorHeight,sections:g.sections}};});
    const t0=performance.now();this._busy(0,date);
    const done=hours=>{this.cache.set(key,hours);this.pending.delete(key);this.lastMs=Math.round(performance.now()-t0);this._busy(null,date);return hours;};
    let p;
    if(typeof Worker!=='undefined'&&location.protocol.startsWith('http')){
      p=new Promise((res,rej)=>{
        let w;try{w=new Worker(new URL('js/scene/insol-worker.js',document.baseURI).href);}catch(e){return rej(e);}
        w.onmessage=e=>{const m=e.data;if(m.progress!=null)this._busy(m.progress,date);if(m.done){w.terminate();res(m.hours);}};
        w.onerror=e=>{w.terminate();rej(e);};
        w.postMessage({id:key,geo:this.geo(),day:date,boxes:this.boxes(),buildings,units});
      }).catch(()=>this._chunked(units,bm,date));
    }else p=this._chunked(units,bm,date);
    p=p.then(done);this.pending.set(key,p);return p;
  },
  _chunked(units,bm,date){return new Promise(res=>{const out={},bx=this.boxes(),geo=this.geo();let i=0;
    (function step(){const t=performance.now();while(i<units.length&&performance.now()-t<30){const u=units[i++];try{out[u.id]=S.insolation(u,bm[u.b],bx,geo,date);}catch(e){out[u.id]=null;}}
      SM._busy(i/units.length,date);if(i<units.length)setTimeout(step,0);else res(out);})();});},
  _busy(p,date){const el=document.getElementById('sun-prog');if(!el)return;el.classList.toggle('hidden',p==null);
    if(p!=null)el.textContent='Считаем инсоляцию… '+Math.round(p*100)+'%';document.body.dataset.sunBusy=p==null?'0':'1';},
  /** Классы квартир активного ЖК на дату режима/фильтра и счётчики для легенды. */
  counts(date){const r=this.cache.get(this.key(date||this.filterDate()));if(!r)return null;const c={sunny:0,partial:0,shade:0,total:0};
    this.active.units.forEach(u=>{if(u.category!=='apartment')return;c.total++;const h=r[u.id];if(h!=null)c[S.klass(h)]++;});return c;},
  ensure(date,cb){const d=date||this.filterDate();return this.compute(d).then(()=>{if(cb)cb();return true;});},

  /* ---------- свет, небо, тени ---------- */
  _orig:null,
  state(){const t=this.times(),az=S.position(this.geo(),this.date+'T'+hm(this.min)+':00');return{t,pos:az};},
  /** Применить дату и время к свету, небу и диску солнца. */
  apply(){
    const sc=APP.Scene;if(!this.on||!sc.sun)return;const T=sc.three,g=this.geo(),pos=S.position(g,this.date+'T'+pad(Math.floor(this.min/60))+':'+pad(Math.floor(this.min%60))+':00');
    this.pos=pos;const alt=pos.altitude,dir=S.sceneDir(pos.azimuth,alt,g.northDeg),inf=sc.site&&sc.site.info||{cx:0,cz:0,R:60,maxH:20};
    const R=inf.R,dist=Math.max(160,R*2.6),h=Math.max(0,alt);
    const k=clamp(Math.sin(h*Math.PI/180)*2.2,0,1); // 0 у горизонта … 1 выше ~27°
    const warm=new T.Color(1,0.58,0.3),white=new T.Color(1,0.96,0.88),col=warm.clone().lerp(white,Math.pow(k,0.7));
    sc.sun.color.copy(col);sc.sun.intensity=alt<=-0.5?0.04:lerp(0.35,1.75,Math.pow(k,0.8));
    const up=alt>0.5?Math.max(dir[1],0.04):0.2;
    sc.sun.position.set(inf.cx+dir[0]*dist,Math.max(dir[1],0.04)*dist,inf.cz+dir[2]*dist);sc.sun.target.position.set(inf.cx,0,inf.cz);sc.sun.target.updateMatrixWorld();
    const cam=sc.sun.shadow.camera,s=R*1.15+10;cam.left=-s;cam.right=s;cam.top=s;cam.bottom=-s;cam.near=Math.max(1,dist-R*1.5-inf.maxH);cam.far=dist+R*1.5+inf.maxH;cam.updateProjectionMatrix();
    sc.sun.shadow.mapSize.set(2048,2048);sc.sun.shadow.bias=-0.0006;
    const shadows=alt>1.5&&!sc.opts.eco&&!(sc.parkingMode);
    if(sc.sun.castShadow!==shadows){sc.sun.castShadow=shadows;}
    if(sc.hemi){sc.hemi.intensity=alt<=0?0.28:lerp(0.45,0.95,k);sc.hemi.color.setHex(0xdcecff);}
    // небо: градиент по высоте солнца; туман — цвет горизонта
    const horizon=new T.Color(0.98,0.62,0.4).lerp(new T.Color(0.85,0.91,0.95),k),zenith=new T.Color(0.12,0.17,0.35).lerp(new T.Color(0.36,0.62,0.83),k);
    if(alt<=0){const n=clamp((alt+8)/8,0,1);horizon.set(0.1,0.12,0.2).lerp(new T.Color(0.98,0.5,0.32),n*n);zenith.set(0.03,0.05,0.12).lerp(new T.Color(0.12,0.17,0.35),n);}
    this._sky(zenith,horizon);if(sc.scene.fog)sc.scene.fog.color.copy(horizon);
    // диск солнца
    if(!this._disc){const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d'),gr=x.createRadialGradient(64,64,0,64,64,64);
      gr.addColorStop(0,'rgba(255,252,235,1)');gr.addColorStop(.22,'rgba(255,244,205,1)');gr.addColorStop(.3,'rgba(255,220,150,.55)');gr.addColorStop(1,'rgba(255,200,120,0)');x.fillStyle=gr;x.fillRect(0,0,128,128);
      this._disc=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(c),transparent:true,depthWrite:false,fog:false}));this._disc.renderOrder=-1;this._disc.name='sun-disc';sc.scene.add(this._disc);}
    this._disc.visible=alt>-2;this._disc.position.set(inf.cx+dir[0]*420,dir[1]*420,inf.cz+dir[2]*420);this._disc.scale.setScalar(70);
    this._disc.material.color.copy(col);
    document.body.dataset.sunAlt=alt.toFixed(1);document.body.dataset.sunAz=pos.azimuth.toFixed(1);document.body.dataset.sunShadow=sc.sun.castShadow?'1':'0';
    if(this.ui)this.ui.update();
  },
  _sky(zenith,horizon){const sc=APP.Scene,T=sc.three;
    if(!this._skyTex){const c=document.createElement('canvas');c.width=2;c.height=256;this._skyCv=c;this._skyTex=new T.CanvasTexture(c);}
    const g=this._skyCv.getContext('2d'),gr=g.createLinearGradient(0,0,0,256);
    gr.addColorStop(0,'#'+zenith.getHexString());gr.addColorStop(.55,'#'+zenith.clone().lerp(horizon,.7).getHexString());gr.addColorStop(1,'#'+horizon.getHexString());
    g.fillStyle=gr;g.fillRect(0,0,2,256);this._skyTex.needsUpdate=true;sc.scene.background=this._skyTex;},
  _save(){const sc=APP.Scene,s=sc.sun;this._orig={bg:sc.scene.background,fog:sc.scene.fog&&sc.scene.fog.color.getHex(),color:s.color.getHex(),inten:s.intensity,pos:s.position.clone(),tg:s.target.position.clone(),
    cast:s.castShadow,cam:['left','right','top','bottom','near','far'].map(k=>s.shadow.camera[k]),hemi:sc.hemi&&sc.hemi.intensity,hcol:sc.hemi&&sc.hemi.color.getHex(),bias:s.shadow.bias};},
  _restore(){const sc=APP.Scene,s=sc.sun,o=this._orig;if(!o)return;sc.scene.background=o.bg;if(sc.scene.fog&&o.fog!=null)sc.scene.fog.color.setHex(o.fog);
    s.color.setHex(o.color);s.intensity=o.inten;s.position.copy(o.pos);s.target.position.copy(o.tg);s.castShadow=o.cast;s.shadow.bias=o.bias;
    ['left','right','top','bottom','near','far'].forEach((k,i)=>s.shadow.camera[k]=o.cam[i]);s.shadow.camera.updateProjectionMatrix();
    if(sc.hemi&&o.hemi!=null){sc.hemi.intensity=o.hemi;sc.hemi.color.setHex(o.hcol);}if(this._disc)this._disc.visible=false;this._orig=null;},
  setOn(on){
    if(on===this.on)return;const sc=APP.Scene;
    if(on){this._save();this.on=true;if(!this.date)this.date=this.today();this._clampTime(this.min==null);this.apply();this.ensure(this.date,()=>sc.refresh());}
    else{this.stop();this.on=false;this._restore();document.body.dataset.sunShadow='0';}
    document.body.dataset.sun=on?'1':'0';sc.refresh();if(this.ui)this.ui.update();
  },
  _clampTime(reset){const t=this.times();if(!t)return;this.min=reset?Math.round((t.sunrise+t.sunset)/2):clamp(Math.round(this.min),Math.ceil(t.sunrise),Math.floor(t.sunset));},
  setDate(d){this.date=d;this._clampTime(false);if(this.on){this.apply();this.ensure(d,()=>APP.Scene.refresh());}else if(this.ui)this.ui.update();},
  setTime(m){const t=this.times();if(!t)return;this.min=clamp(Math.round(m),Math.ceil(t.sunrise),Math.floor(t.sunset));this.apply();},
  play(){if(this.playing||!this.on)return;const t=this.times();this.playing=true;let last=performance.now();
    if(this.min>=Math.floor(t.sunset)-1)this.min=Math.ceil(t.sunrise);
    const tick=now=>{if(!this.playing)return;const tt=this.times(),dt=now-last;last=now;
      const v=(tt.sunset-tt.sunrise)/20000;this._fm=(this._fm==null?this.min:this._fm)+v*dt;
      if(this._fm>=tt.sunset){this._fm=null;this.min=Math.floor(tt.sunset);this.playing=false;this.apply();return;}
      this.min=Math.floor(this._fm);this.apply();this._raf=requestAnimationFrame(tick);};
    this._fm=this.min;this._raf=requestAnimationFrame(tick);if(this.ui)this.ui.update();},
  stop(){this.playing=false;this._fm=null;if(this._raf)cancelAnimationFrame(this._raf);if(this.ui)this.ui.update();},
  /** Дата и время съёмки для задачи рендера ({sun:{date,time}} в теле задачи сервиса рендера); вне режима «Солнце» — null (сервис возьмёт 21 марта, 12:00). */
  renderSpec(){return this.on?{date:this.date,time:hm(this.min)}:null;},
  /** Смена ЖК/перестройка сцены: перепривязка света к новому кварталу. */
  afterRebuild(){if(this.on){const o=this._orig;this._save();if(o){this._orig.bg=o.bg;this._orig.fog=o.fog;this._orig.hemi=o.hemi;this._orig.hcol=o.hcol;}this.apply();this.ensure(this.date,()=>APP.Scene.refresh());}},
};

/* ---------- компас ---------- */
const Compass={
  /** Угол (по часовой, ° от «вверх» экрана) направления горизонтальной сцены [x,z]. */
  _fwd(){const sc=APP.Scene,c=sc.camera.position,t=sc.controls.target;let fx=t.x-c.x,fz=t.z-c.z;const L=Math.hypot(fx,fz);
    if(L<1e-3)return this._f||[0,-1];fx/=L;fz/=L;this._f=[fx,fz];return this._f;},
  screenAngle(wx,wz){const f=this._fwd(),rx=-f[1],rz=f[0];return Math.atan2(wx*rx+wz*rz,wx*f[0]+wz*f[1])*180/Math.PI;},
  north(){const nd=SM.geo().northDeg*Math.PI/180;return[-Math.sin(nd),-Math.cos(nd)];}, // sceneDir(азимут 0)
  update(){const el=document.getElementById('compass');if(!el)return;
    const n=this.north(),a=this.screenAngle(n[0],n[1]);if(Math.abs(a-(this._a||0))<0.05&&!SM.on&&this._son===SM.on)return;this._a=a;this._son=SM.on;
    document.getElementById('compass-rose').style.transform='rotate('+a.toFixed(2)+'deg)';el.dataset.angle=a.toFixed(1);
    const dot=document.getElementById('compass-sun');if(dot){dot.classList.toggle('hidden',!(SM.on&&SM.pos&&SM.pos.altitude>-2));if(SM.on&&SM.pos)dot.style.transform='rotate('+SM.pos.azimuth.toFixed(1)+'deg) translateY(-27px)';}},
  /** Камера разворачивается так, что север вверху экрана (расстояние и наклон сохраняются). */
  northUp(){const sc=APP.Scene,T=sc.three,c=sc.camera.position,t=sc.controls.target,n=this.north();
    let hx=c.x-t.x,hz=c.z-t.z,L=Math.hypot(hx,hz);const tot=Math.hypot(L,c.y-t.y);if(L<tot*0.05)L=tot*0.12;
    sc.flyTo(new T.Vector3(t.x-n[0]*L,c.y,t.z-n[1]*L),t.clone());}
};
SM.Compass=Compass;
APP.Scene.onFrame=()=>Compass.update();
})();
