/* shared/env3d.js — объекты района в реальных габаритах (общий модуль прототипа и React-витрины).
   Обычный скрипт без import/export: регистрирует globalThis.ZHK3D. THREE передаётся параметром.
   Система координат объекта: центр (0,0), земля y = 0, вход/фасад в +z, без поворота (rot ставит вызывающий).
   Каждый объект целиком внутри своего w × d. Материалы названы для Blender: glass, window, wall-*, roof, paving,
   asphalt, grass, leaf, wood, metal, sign, rubber, track, lamp. */
(function(root){
'use strict';
const Z=root.ZHK3D=root.ZHK3D||{};

/** Типы, которые строит этот модуль (остальные — installation, courtyard — рисует вызывающий). */
const TYPES=['alley','park','lake_park','clinic','hospital','school','kindergarten','shop','stop','sports','playground','guard','house','fence','gate','driveway','ev_charger','amphitheater','bbq','lounge','lane','promenade','guest_parking'];
/** Габариты по умолчанию, если каталог не передан (копия contract/env-catalog.json). */
const DEF={alley:{w:120,d:12},park:{w:40,d:30},lake_park:{w:146,d:96},clinic:{w:66,d:18,floors:5,floorHeight:3.6},hospital:{w:90,d:18,floors:7,floorHeight:3.6},
  school:{w:180,d:175,floors:3,floorHeight:3.6},kindergarten:{w:100,d:80,floors:2,floorHeight:3.3},shop:{w:42,d:30,floors:1,floorHeight:5.5},
  stop:{w:30,d:4,h:2.4},sports:{w:30,d:18},playground:{w:20,d:15},guard:{w:3,d:3,h:3},courtyard:{w:12,d:10},house:{w:60,d:15,floors:9,floorHeight:3},
  installation:{w:4,d:4,h:4},fence:{w:30,d:0.4,h:1.8},gate:{w:14,d:0.6,h:2.2},driveway:{w:40,d:4.2,h:0},ev_charger:{w:7.5,d:5.3,h:1.6},amphitheater:{w:20,d:16,h:3.2},bbq:{w:10,d:8,h:3},lounge:{w:14,d:10,h:2.8},lane:{w:200,d:20,h:0.2},promenade:{w:240,d:24,h:0.2},guest_parking:{w:60,d:11.3,h:0.2}};
const pick=(a,b)=>a!=null?a:b;

/** Итоговые параметры объекта: {w,d,floors,floorHeight}; приоритет — поля объекта, затем каталог, затем DEF. */
function resolve(env,cat){
  const t=(cat&&cat.types&&cat.types[env.type])||{},df=DEF[env.type]||{w:10,d:10};
  return{w:pick(env.w,pick(t.w,df.w)),d:pick(env.d,pick(t.d,df.d)),floors:pick(env.floors,pick(t.floors,df.floors)),
    floorHeight:pick(t.floorHeight,df.floorHeight||3.3),h:pick(t.h,df.h)};
}
/** Габарит в плане {w,d} (м). */
function footprint(env,cat){const r=resolve(env,cat);return{w:r.w,d:r.d};}
/** Число машино-мест гостевой стоянки: один ряд 2,5 м вдоль длинной стороны. */
/** Гостевая стоянка мельче 10 м — косые места 70° вдоль коммерции: шаг 2,9 м, односторонний проезд 3,6 м, ряд 5,4 м со сдвигом 2 м. */
const ANGLED=10,AI=3.6,SHIFT=2;
Z.guestSpots=(env,cat)=>{const r=resolve(env,cat);return r.d<ANGLED?Math.floor((r.w-2)/2.9):Math.floor(r.w/2.5);};
Z.TYPES=TYPES;Z.resolve=resolve;Z.footprint=footprint;Z.handles=t=>TYPES.indexOf(t)>=0;

/* ---------- детерминированный генератор ---------- */
function hash(s){let h=2166136261;s=String(s);for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}return h>>>0;}
function rng(seed){let a=(seed>>>0)||1;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}

/* ---------- набор инструментов: материалы, пакетная геометрия, текстуры ---------- */
function kit(T,env){
  const grp=new T.Group(),mats={},batches={};
  /** o.photo — id фото-текстуры (textures.js) или [id, опции photoMat]; без фото-режима материал остаётся процедурным. */
  const mat=(name,color,o)=>{o=o||{};const ph=o.photo&&(Array.isArray(o.photo)?o.photo:[o.photo]);const k=name+'|'+color+'|'+(o.k||'')+(ph?'|'+ph[0]:'');
    if(!mats[k]){const m=new T.MeshStandardMaterial(Object.assign({color,roughness:0.85,metalness:0},o.m||{}));m.name=name;mats[k]=m;
      if(ph&&Z.photoMat)Z.photoMat(m,ph[0],ph[1]);}
    return mats[k];};
  const base={};
  const baseGeo=(key,mk)=>base[key]||(base[key]=mk().toNonIndexed());
  const tmp=new T.Matrix4(),q=new T.Quaternion(),e=new T.Euler(),p=new T.Vector3(),s=new T.Vector3(),nm=new T.Matrix3();
  /** Пакет: много частей одного материала сливаются в один Mesh. */
  const batch=(name,color,o)=>{
    const k=name+'|'+color+'|'+((o&&o.k)||'');if(batches[k])return batches[k];
    const P=[],N=[],Uv=[];
    const b={mat:mat(name,color,o),
      geo(g,x,y,z,sx,sy,sz,ry,rx,rz){ // g — неиндексированная геометрия; позиция — центр
        e.set(rx||0,ry||0,rz||0,'YXZ');q.setFromEuler(e);p.set(x,y,z);s.set(sx,sy,sz);tmp.compose(p,q,s);nm.getNormalMatrix(tmp);
        const pa=g.attributes.position,na=g.attributes.normal,v=new T.Vector3();
        for(let i=0;i<pa.count;i++){v.fromBufferAttribute(pa,i).applyMatrix4(tmp);P.push(v.x,v.y,v.z);
          v.fromBufferAttribute(na,i).applyMatrix3(nm).normalize();N.push(v.x,v.y,v.z);}return b;},
      /** Параллелепипед w×h×d с низом на высоте y0. */
      box(w,h,d,x,y0,z,ry,rx,rz){return b.geo(baseGeo('box',()=>new T.BoxGeometry(1,1,1)),x,y0+h/2,z,w,h,d,ry,rx,rz);},
      cyl(r,h,x,y0,z,seg,rt){return b.geo(baseGeo('cyl'+(seg||8),()=>new T.CylinderGeometry(1,1,1,seg||8)),x,y0+h/2,z,r,h,r);},
      cone(r,h,x,y0,z,seg){return b.geo(baseGeo('cone'+(seg||8),()=>new T.ConeGeometry(1,1,seg||8)),x,y0+h/2,z,r,h,r);},
      ball(rx,ry,rz,x,y,z){return b.geo(baseGeo('ball',()=>new T.SphereGeometry(1,8,6)),x,y,z,rx,ry,rz);},
      ball6(rx,ry,rz,x,y,z){return b.geo(baseGeo('ball6',()=>new T.SphereGeometry(1,6,4)),x,y,z,rx,ry,rz);}, // упрощённый шар (36 граней) — для массовых деревьев улиц
      /** Двускатная призма: гребень вдоль x (alongX) или z; ширина w, длина L, высота h, низ на y0. */
      prism(w,L,h,x,y0,z,alongX){
        const sh=new T.Shape();sh.moveTo(-w/2,0);sh.lineTo(w/2,0);sh.lineTo(0,h);sh.closePath();
        const g=new T.ExtrudeGeometry(sh,{depth:L,bevelEnabled:false});g.translate(0,0,-L/2);
        return b.geo(g.index?g.toNonIndexed():g,x,y0,z,1,1,1,alongX?Math.PI/2:0);},
      done(){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('normal',new T.Float32BufferAttribute(N,3));
        const m=new T.Mesh(g,b.mat);m.castShadow=m.receiveShadow=true;return m;},
      count:()=>P.length/9};
    batches[k]=b;return b;};
  /** Горизонтальная плоскость с повторяющейся текстурой (плитка, разметка): размер w×d, верх на высоте y. */
  const plane=(m,w,d,x,y,z,tile,ry)=>{const g=new T.PlaneGeometry(w,d);g.rotateX(-Math.PI/2);
    if(tile){const uv=g.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*w/tile,uv.getY(i)*d/tile);}
    const me=new T.Mesh(g,m);me.position.set(x,y,z);if(ry)me.rotation.y=ry;me.receiveShadow=true;grp.add(me);return me;};
  const canvasTex=(w,h,draw,repeat)=>{if(typeof document==='undefined')return null;const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);
    const t=new T.CanvasTexture(c);if(repeat){t.wrapS=t.wrapT=T.RepeatWrapping;}if(T.sRGBEncoding)t.encoding=T.sRGBEncoding;else if(T.SRGBColorSpace)t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;};
  /** Плитка 1 × 1 м: швы по краю. */
  const tileMat=(name,color,seam,tileSize,photo)=>{const k='tile|'+name+color+(photo?'|'+(Array.isArray(photo)?photo[0]:photo):'');if(mats[k])return mats[k];
    const map=canvasTex(64,64,(g,w,h)=>{g.fillStyle=color;g.fillRect(0,0,w,h);g.strokeStyle=seam;g.lineWidth=3;g.strokeRect(0,0,w,h);},true);
    const m=new T.MeshStandardMaterial({color:0xffffff,map,roughness:0.9});m.name=name;mats[k]=m;
    if(photo&&Z.photoMat){const ph=Array.isArray(photo)?photo:[photo];Z.photoMat(m,ph[0],Object.assign({color:new T.Color(color)},ph[1]));}
    return m;};
  /** Вывеска: плоскость w×h с текстурой из canvas (название объекта env.name), материал «sign». */
  const sign=(text,w,h,o)=>{o=o||{};const px=Math.round(256*w/h);
    const map=canvasTex(Math.max(256,px),256,(g,cw,ch)=>{
      g.fillStyle=o.bg||'#ffffff';g.fillRect(0,0,cw,ch);if(o.stripe){g.fillStyle=o.stripe;g.fillRect(0,ch-26,cw,26);}
      let left=24;
      if(o.cross){const r=ch*0.34,cx=ch*0.55,cy=ch*0.46;g.fillStyle='#d62d20';g.fillRect(cx-r,cy-r*0.33,2*r,r*0.66);g.fillRect(cx-r*0.33,cy-r,r*0.66,2*r);left=ch*1.05;}
      g.fillStyle=o.fg||'#14323b';let fs=ch*0.46;g.textBaseline='middle';g.textAlign='left';
      const fit=()=>{g.font='bold '+fs+'px Manrope,Arial,sans-serif';return((g.measureText&&g.measureText(text))||{width:0}).width;};
      while(fit()>cw-left-24&&fs>14)fs-=3;g.fillText(text,left+(cw-left-24-fit())/2,ch*0.46);});
    const m=new T.MeshStandardMaterial({color:map?0xffffff:0xeeeeee,map,roughness:0.6,emissive:0xffffff,emissiveMap:map,emissiveIntensity:0.25});m.name='sign';
    const me=new T.Mesh(new T.PlaneGeometry(w,h),m);me.castShadow=false;return me;};
  const flush=()=>{Object.keys(batches).forEach(k=>{if(batches[k].count()>0)grp.add(batches[k].done());});};
  return{T,grp,mat,batch,plane,sign,tileMat,flush,canvasTex};
}

/* ---------- общие элементы ---------- */
/** Дерево: ствол + крона (эллипсоид). h — полная высота, cw — диаметр кроны. */
function tree(trunk,leaf,x,z,h,cw,r){
  const th=Math.min(h*0.4,3.8);trunk.cyl(0.15,th,x,0,z,6);
  const ch=h-th*0.8;leaf.ball(cw/2,ch/2,cw/2,x,th*0.8+ch/2,z);
  if(r&&cw>3.6)leaf.ball(cw*0.3,ch*0.28,cw*0.3,x+(r()-0.5)*cw*0.4,th*0.8+ch*0.78,z+(r()-0.5)*cw*0.4);}
/** Дерево улицы района: ствол 5 граней и одна крона из 36 граней (тысячи деревьев на улицах и аллеях). */
function treeLow(trunk,leaf,x,z,h,cw){const th=Math.min(h*0.4,3.8);trunk.cyl(0.15,th,x,0,z,5);const ch=h-th*0.8;leaf.ball6(cw/2,ch/2,cw/2,x,th*0.8+ch/2,z);}
function lamp(metal,glow,x,z,hgt,arm){ // фонарь 4,5 м; arm — вынос консоли по z
  metal.cyl(0.07,hgt,x,0,z,6);metal.box(0.1,0.1,Math.abs(arm||0.9),x,hgt-0.1,z+(arm||0.9)/2);glow.box(0.5,0.12,0.25,x,hgt-0.2,z+(arm||0.9));}
function bench(wood,metal,x,z,ry){ // скамья 1,8 м, лицом к +z локально
  const c=Math.cos(ry||0),s=Math.sin(ry||0),R=(lx,lz)=>[x+lx*c+lz*s,z-lx*s+lz*c];
  let p=R(0,0);wood.box(1.8,0.07,0.45,p[0],0.45,p[1],ry);p=R(0,-0.2);wood.box(1.8,0.45,0.06,p[0],0.5,p[1],ry,-0.15);
  [-0.8,0.8].forEach(lx=>{const q=R(lx,0);metal.box(0.06,0.45,0.4,q[0],0,q[1],ry);});}
function bin(metal,x,z){metal.cyl(0.25,0.8,x,0,z,8);}
/** Забор из столбов и двух планок по периметру прямоугольника (x0,z0)-(x1,z1); gap — проём {side:'front',from,to}. */
function fence(metal,x0,z0,x1,z1,hgt,step,gap){
  const side=(ax,az,bx,bz,isGap)=>{const L=Math.hypot(bx-ax,bz-az),n=Math.max(1,Math.round(L/step)),dx=(bx-ax)/n,dz=(bz-az)/n,ry=-Math.atan2(bz-az,bx-ax);
    for(let i=0;i<=n;i++){const x=ax+dx*i,z=az+dz*i;if(isGap&&isGap(x,z))continue;metal.box(0.08,hgt,0.08,x,0,z);}
    for(let i=0;i<n;i++){const x=ax+dx*(i+0.5),z=az+dz*(i+0.5);if(isGap&&isGap(x,z))continue;
      [hgt-0.1,hgt*0.55,0.15].forEach(y=>metal.box(Math.hypot(dx,dz),0.05,0.04,x,y,z,ry));}};
  const g=gap?(x,z)=>Math.abs(z-z1)<0.01&&x>gap[0]-0.01&&x<gap[1]+0.01:null;
  side(x0,z0,x1,z0);side(x1,z0,x1,z1);side(x1,z1,x0,z1,g);side(x0,z1,x0,z0);}
/** Ленточные окна этажей на грани: ось 'x' (грань вдоль x, нормаль ±z) или 'z'. Окно — длинная полоса, импосты — только на главных фасадах. */
function ribbons(K,win,frame,o){
  const nz=o.axis==='x',L=o.len-3,hh=o.fh>3.4?1.6:1.4,seg=Math.max(1,Math.ceil(L/14)),sl=L/seg;
  for(let f=0;f<o.floors;f++){const y=o.y0+f*o.fh+(f===0&&o.groundTall?1.0:0.95);
    for(let i=0;i<seg;i++){const t=-L/2+sl*(i+0.5);
      if(f===0&&o.hole){ // проём входной группы: окно режется на две части
        const h0=o.hole.c-o.hole.w/2,h1=o.hole.c+o.hole.w/2,a=t-sl/2,b=t+sl/2,l1=Math.min(b,h0)-a,l2=b-Math.max(a,h1);
        if(l1>0.8)put(a+l1/2,l1);if(l2>0.8)put(b-l2/2,l2);continue;}
      put(t,sl-0.3);}
    function put(t,len){
      if(nz)win.box(len,hh,0.12,o.cx+t,y,o.cz+o.sign*0.03);else win.box(0.12,hh,len,o.cx+o.sign*0.03,y,o.cz+t);}
    if(o.mull){const n=Math.round(L/o.bay);for(let i=0;i<=n;i++){const t=-L/2+L*i/n;if(f===0&&o.hole&&Math.abs(t-o.hole.c)<o.hole.w/2+0.3)continue;
      if(nz)frame.box(0.14,hh,0.18,o.cx+t,y,o.cz+o.sign*0.04);else frame.box(0.18,hh,0.14,o.cx+o.sign*0.04,y,o.cz+t);}}}}
/** Прямоугольный объём с плоской кровлей, парапетом и лентами окон на нужных гранях. */
function block(K,o){
  const wall=K.batch('wall-'+(o.wallName||'plaster'),o.wall||0xe8e6df,{m:{roughness:0.9},photo:o.wallPhoto?[o.wallPhoto,{tint:0.3}]:undefined}),roof=K.batch(o.roofPhoto?'roof-tile':'roof',o.roofColor||0x4b5058,o.roofPhoto?{photo:[o.roofPhoto,{tint:0.25}]}:undefined),
    win=K.batch('window',o.glass||0x4e6c85,{m:{roughness:0.18,metalness:0.55}}),frame=K.batch('wall-trim',o.trim||0xf3f2ee);
  const H=o.floors*o.fh;
  wall.box(o.w,H,o.d,o.x,o.y0||0,o.z);
  roof.box(o.w+0.3,0.3,o.d+0.3,o.x,(o.y0||0)+H,o.z);roof.box(o.w-0.2,0.35,o.d-0.2,o.x,(o.y0||0)+H+0.3,o.z);
  if(o.accent){const ac=K.batch('wall-accent',o.accent);ac.box(o.w+0.2,0.7,o.d+0.2,o.x,(o.y0||0)+H-0.7,o.z);}
  const sides=o.sides||['front','back','left','right'],opt={floors:o.floors,fh:o.fh,bay:o.bay||3.0,y0:o.y0||0,groundTall:o.groundTall};
  sides.forEach(s=>{
    if(s==='front'||s==='back')ribbons(K,win,frame,Object.assign({},opt,{mull:true,axis:'x',cx:o.x,cz:o.z+(s==='front'?o.d/2:-o.d/2),len:o.w,sign:s==='front'?1:-1,hole:s==='front'?o.hole:null}));
    else ribbons(K,win,frame,Object.assign({},opt,{axis:'z',cx:o.x+(s==='right'?o.w/2:-o.w/2),cz:o.z,len:o.d,sign:s==='right'?1:-1,skip:null}));});
  return H;}
/** Вход со стеклом и козырьком (на фасаде z=zf, центр x), ширина ew. */
function entrance(K,x,zf,ew,hgt,depth,canopyColor){
  const glass=K.batch('glass',0x8fb8d0,{m:{transparent:true,depthWrite:false,opacity:0.55,roughness:0.05,metalness:0.4}}),metal=K.batch('metal',0x4a4f57,{m:{metalness:0.6,roughness:0.4}}),
    can=K.batch('wall-accent',canopyColor||0x2a7f8e),paving=K.batch('paving',0xbdb6a8,{photo:'tiles-sand'});
  glass.box(ew,hgt,0.15,x,0,zf+depth*0.55);glass.box(0.15,hgt,depth*0.55,x-ew/2,0,zf+depth*0.27);glass.box(0.15,hgt,depth*0.55,x+ew/2,0,zf+depth*0.27);
  for(let i=0;i<=4;i++)metal.box(0.1,hgt,0.12,x-ew/2+ew*i/4,0,zf+depth*0.55);
  metal.box(ew,0.1,0.14,x,hgt,zf+depth*0.55);
  can.box(ew+3,0.3,depth+1.2,x,hgt+0.2,zf+(depth+1.2)/2-0.1);
  [-1,1].forEach(sx=>metal.cyl(0.12,hgt+0.3,x+sx*(ew/2+1.1),0,zf+depth+0.7,8));
  paving.box(ew+3,0.08,depth+1.4,x,0,zf+(depth+1.4)/2);}

/* ---------- здания ---------- */
function clinicLike(K,env,r,hospital){
  const {w,d,floors,floorHeight:fh}=r,apron=hospital?6:5,bd=d-apron,zc=-d/2+bd/2,zf=-d/2+bd; // фасад (zf) и подъезд
  const H=block(K,{x:0,z:zc,w:w,d:bd,floors,fh,wall:hospital?0xeceae4:0xf0efe9,accent:hospital?0x2f7bb7:0x2a7f8e,groundTall:true,bay:3.3,roofPhoto:'roof-tiles',
    hole:{c:hospital?-10:0,w:hospital?10:12}});
  const paving=K.batch('paving',0xcbc5b8),asph=K.batch('asphalt',0x4a4d52),metal=K.batch('metal',0x5a6068,{m:{metalness:0.5}}),roof=K.batch('roof',0x4b5058);
  K.plane(K.tileMat('paving',hospital?'#cfcabf':'#d3cec2','#a9a397',0,'tiles-sand'),w-4,apron-0.6,0,0.04,zf+(apron-0.6)/2,2);
  entrance(K,hospital?-10:0,zf,8,3.9,2.6,hospital?0x2f7bb7:0x2a7f8e);
  // вывеска над входом
  const sg=K.sign(env.name||(hospital?'Больница':'Поликлиника'),Math.min(18,w*0.28),1.7,{cross:true,bg:'#ffffff',stripe:hospital?'#2f7bb7':'#2a7f8e'});
  sg.position.set(hospital?-10:0,5.9,zf+0.1);K.grp.add(sg);
  // эмблема на кровле
  const red=K.batch('sign',0xd62d20,{m:{emissive:0x7a1008,emissiveIntensity:0.4}});
  const ex=hospital?w/2-8:0,ey=H+1.2;red.box(2.6,0.8,0.25,ex,ey,zc+bd/2+0.05);red.box(0.8,2.6,0.25,ex,ey-0.9,zc+bd/2+0.05);
  roof.box(3,3,0.2,ex,ey-1.1,zc+bd/2-0.05);
  // технические надстройки
  const mech=K.batch('wall-cladding',0xd5d3cc,{photo:['cladding-grey',{tint:0.3}]});mech.box(7,2.2,4,-w/4,H+0.3,zc-1);mech.box(5,1.8,3.5,w/5,H+0.3,zc-1);
  if(hospital){ // приёмное отделение с навесом для скорой: правый край фасада
    const cx=w/2-13,cw=14,pz=zf+0.3;
    K.batch('wall-plaster',0xe9e6df).box(cw-2,4.2,4.2,cx,0,zf-1.6);K.batch('roof',0x4b5058).box(cw-1.5,0.3,4.6,cx,4.2,zf-1.4);
    const can=K.batch('wall-accent',0x2f7bb7);can.box(cw,0.35,apron-0.9,cx,4.4,zf+(apron-0.9)/2+0.2);
    [-1,1].forEach(sx=>{[0,1].forEach(k=>metal.cyl(0.14,4.4,cx+sx*(cw/2-0.5),0,zf+0.8+k*(apron-2.6),8));});
    K.batch('window',0x4e6c85,{m:{roughness:0.18,metalness:0.55}}).box(5,2.6,0.1,cx-2.5,0.4,zf+0.52);
    const gl=K.batch('glass',0x8fb8d0,{m:{transparent:true,depthWrite:false,opacity:0.5}});gl.box(4,3.0,0.1,cx+2.8,0.1,zf+0.55);
    asph.box(cw+2,0.05,apron-0.5,cx,0,zf+(apron-0.5)/2);
    for(let i=0;i<3;i++)K.batch('line',0xf2f2f2).box(0.12,0.02,apron-1.6,cx-4+i*4,0.06,zf+(apron-0.5)/2);
    const sg2=K.sign('Приёмное отделение',9,1.0,{bg:'#2f7bb7',fg:'#ffffff'});sg2.position.set(cx,3.6,zf+0.66);K.grp.add(sg2);
  }else{ // подъезд скорой у поликлиники
    K.batch('asphalt',0x4a4d52).box(12,0.05,apron-0.8,-w/2+20,0,zf+(apron-0.8)/2+0.1);
  }
}
function school(K,env,r){
  const {w,d,floors,floorHeight:fh}=r,T=K.T;
  const wall=0xf1e9d8,fz=d/2; // фасад к улице: z = +d/2
  const sp={x:0,w:Math.min(120,w-52),d:16,z:fz-26}; // перемычка Ш вдоль x, перед ней — площадь входа 10 м
  block(K,{x:sp.x,z:sp.z,w:sp.w,d:sp.d,floors,fh,wall,accent:0xc2492f,bay:3.6,groundTall:true,hole:{c:0,w:10}});
  const wl=32,wx=[-sp.w/2+8,0,sp.w/2-8];
  wx.forEach(x=>block(K,{x,w:16,d:wl,z:sp.z-sp.d/2-wl/2+0.01,floors,fh,wall,accent:0xc2492f,bay:3.6,sides:['left','right','back']}));
  // спортзал: пристройка у правого края перемычки
  const gx=sp.w/2+14;block(K,{x:gx,w:26,d:22,z:sp.z-2,floors:1,fh:8,wall:0xe1d8c4,accent:0x6b7a89,bay:5,sides:['front','back','right'],trim:0xffffff});
  entrance(K,0,sp.z+sp.d/2,9,4.0,3,0xc2492f);
  const sg=K.sign(env.name||'Школа',20,1.8,{bg:'#ffffff',fg:'#14323b',stripe:'#c2492f'});sg.position.set(0,5.8,sp.z+sp.d/2+0.1);K.grp.add(sg);
  // стадион: беговая дорожка 400 м (прямая 50 + 2 полукруга R=35), красное покрытие, зелёное поле
  const sc=-d/2+43,Ro=35,Ri=27.7,Ls=50;
  const stad=(R,hole)=>{const s=hole?new T.Path():new T.Shape();const hl=Ls/2;
    s.moveTo(-hl,-R);s.lineTo(hl,-R);s.absarc(hl,0,R,-Math.PI/2,Math.PI/2,false);s.lineTo(-hl,R);s.absarc(-hl,0,R,Math.PI/2,Math.PI*1.5,false);return s;};
  const outer=stad(Ro),inner=stad(Ri,true);outer.holes.push(inner);
  const tg=new T.ShapeGeometry(outer,16);tg.rotateX(-Math.PI/2);
  const track=new T.Mesh(tg,K.mat('track',0xb5442f,{m:{roughness:0.95}}));track.position.set(0,0.1,sc);track.receiveShadow=true;K.grp.add(track);
  const fg=new T.ShapeGeometry(stad(Ri-0.4),16);fg.rotateX(-Math.PI/2);
  const field=new T.Mesh(fg,K.mat('grass',0x4a8a3c,{m:{roughness:1},photo:'grass'}));field.position.set(0,0.08,sc);field.receiveShadow=true;K.grp.add(field);
  const ln=K.batch('line',0xf2f2f2);ln.box(0.15,0.02,2*Ri-1,0,0.1,sc);ln.box(Ls+2*Ri-1,0.02,0.15,0,0.1,sc);
  const gate=K.batch('metal',0xe8e8e8);[-1,1].forEach(sx=>{[-1,1].forEach(sz=>{});gate.box(0.1,2.4,3,sx*(Ls/2+Ri-1),0,sc);gate.box(0.1,0.1,3,sx*(Ls/2+Ri-1),2.4,sc);});
  // площадки, газоны и деревья
  K.plane(K.mat('grass',0x4f8a3f,{m:{roughness:1},photo:'grass'}),w-4,d-4,0,0.03,0);
  K.plane(K.tileMat('paving','#cfc9bb','#a9a397',0,'tiles-sand'),w-4,12,0,0.05,fz-6,2.5);
  K.plane(K.mat('rubber',0x4a7a52,{photo:['rubber-play',{tint:0.75}]}),30,18,-52,0.06,sp.z-sp.d/2-wl-14);
  K.plane(K.mat('asphalt',0x4a4d52),26,15,52,0.06,sp.z-sp.d/2-wl-14);
  const trunk=K.batch('wood',0x6b4a2b),leaf=K.batch('leaf',0x3b7d3c,{m:{roughness:0.9}}),rr=rng(hash(env.id||'school'));
  for(let x=-w/2+6;x<w/2-3;x+=14){tree(trunk,leaf,x,-d/2+4,7+rr()*2,4.5,rr);tree(trunk,leaf,x+5,fz-2.5,6+rr()*2,4,rr);}
  for(let z=-d/2+12;z<fz-10;z+=16){tree(trunk,leaf,-w/2+4,z,7+rr()*2,4.5,rr);tree(trunk,leaf,w/2-4,z,7+rr()*2,4.5,rr);}
  fence(K.batch('metal',0x4a4f57),-w/2+1,-d/2+1,w/2-1,fz-0.5,2.0,6,[-6,6]);
  const bn=K.batch('wood',0x8a6a3f);for(let i=-1;i<=1;i+=2)bench(bn,K.batch('metal',0x4a4f57),i*14,sp.z+sp.d/2+4.5,0);
  const gs=K.sign(env.name||'Школа',6,1.0,{bg:'#c2492f',fg:'#ffffff'});gs.position.set(0,2.6,fz-0.5);K.grp.add(gs);
}
function kinder(K,env,r){
  const {w,d,floors,floorHeight:fh}=r,fz=d/2;
  const colors=[0xf4c542,0x4fb0c6,0xe98a3c,0x8ac26b];
  const win1={x:-16,w:54,d:13,z:fz-26},win2={x:w/2-33,w:13,d:38,z:fz-26-13/2-12+13/2+2.5};
  const wing=(o,rotRoof)=>{block(K,Object.assign({floors,fh,wall:0xf6f1e3,accent:0x4fb0c6,bay:3.0,groundTall:false,roofColor:0xe0584a},o));
    const roof=K.batch('roof-tile',0xd9483b,{m:{roughness:0.7},photo:['roof-tiles',{tint:0.5}]});
    if(rotRoof)roof.prism(o.d+1.6,o.w+1.0,2.4,o.x,floors*fh+0.3,o.z,true);else roof.prism(o.w+1.6,o.d+1.0,2.4,o.x,floors*fh+0.3,o.z,false);};
  wing(win1,true);wing(win2,false);
  // цветные панели на фасаде
  const f1=win1.z+win1.d/2;for(let i=0;i<6;i++){K.batch('wall-accent',colors[i%4]).box(6,1.1,0.08,win1.x-22+i*8.8,1.2,f1+0.05);}
  entrance(K,win1.x+6,f1,5,3.1,2.2,0xe98a3c);
  const sg=K.sign(env.name||'Детский сад',12,1.4,{bg:'#fff8e4',fg:'#c2492f',stripe:'#4fb0c6'});sg.position.set(win1.x+6,5.0,f1+0.1);K.grp.add(sg);
  K.plane(K.mat('grass',0x5a9a46,{m:{roughness:1},photo:'grass'}),w-4,d-4,0,0.03,0);
  K.plane(K.tileMat('paving','#d3cdbf','#aaa497',0,'tiles-sand'),w-4,5,0,0.05,fz-3,2);
  // прогулочные площадки с навесами (веранды)
  const rub=[0x4a7a52,0xb5603a,0x3f6fa5],sandy=K.batch('wood',0x8a6a3f),metal=K.batch('metal',0x4a4f57),roofm=K.batch('roof',0xe0584a);
  const pads=[[-30,-18],[0,-18],[30,-18]];
  pads.forEach((p,i)=>{K.plane(K.mat('rubber',rub[i]),24,16,p[0],0.06,p[1]);
    [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(s=>metal.cyl(0.08,2.6,p[0]+s[0]*5.5-8,0,p[1]+s[1]*2.5+4,6));
    roofm.box(12.5,0.15,6,p[0]-8,2.6,p[1]+4);roofm.box(12.5,0.1,0.1,p[0]-8,2.5,p[1]+1);
    bench(sandy,metal,p[0]+6,p[1]-6,Math.PI);
    metal.box(0.1,2.0,0.1,p[0]+5,0,p[1]+1);metal.box(2.6,0.08,0.08,p[0]+5,2.0,p[1]+1);});
  const trunk=K.batch('wood',0x6b4a2b),leaf=K.batch('leaf',0x4a9a46,{m:{roughness:0.9}}),rr=rng(hash(env.id||'kin'));
  for(let x=-w/2+6;x<w/2-3;x+=10){tree(trunk,leaf,x,-d/2+3.5,5+rr()*2,3.6,rr);}
  for(let z=-d/2+10;z<fz-10;z+=10){tree(trunk,leaf,-w/2+3.5,z,5+rr()*2,3.6,rr);tree(trunk,leaf,w/2-3.5,z,5+rr()*2,3.6,rr);}
  fence(K.batch('metal',0xe8b04a),-w/2+1,-d/2+1,w/2-1,fz-0.5,1.6,2.5,[win1.x+3.5,win1.x+8.5]);
}
function shop(K,env,r){
  const {w,d,floors,floorHeight:fh}=r,bd=17,zc=-d/2+bd/2,zf=-d/2+bd,bw=w-4,bx=-2;
  const wall=K.batch('wall-plaster',0xe5e2da),roof=K.batch('roof-tile',0x4b5058,{photo:['roof-tiles',{tint:0.25}]}),orange=K.batch('wall-accent',0xf08a24);
  wall.box(bw,fh,bd,bx,0,zc);roof.box(bw+0.4,0.4,bd+0.4,bx,fh,zc);orange.box(bw+0.2,1.3,bd+0.2,bx,fh-1.3,zc);
  const gl=K.batch('glass',0x6f9bb5,{m:{transparent:true,depthWrite:false,opacity:0.6,roughness:0.08,metalness:0.4}}),fr=K.batch('metal',0x3c4148,{m:{metalness:0.5}});
  const n=6,sw=(bw-4)/n;for(let i=0;i<n;i++){const x=bx-(bw-4)/2+sw*(i+0.5);gl.box(sw-0.25,3.3,0.12,x,0.3,zf+0.04);fr.box(0.12,3.6,0.16,x-sw/2,0.2,zf+0.06);}
  fr.box(0.12,3.6,0.16,bx+(bw-4)/2,0.2,zf+0.06);fr.box(bw-4,0.12,0.16,bx,3.6,zf+0.06);
  // навес над входом
  K.batch('wall-accent',0xf08a24).box(14,0.3,3.2,bx,4.3,zf+1.5);[-1,1].forEach(s=>fr.cyl(0.12,4.3,bx+s*6.6,0,zf+2.9,8));
  const sg=K.sign(env.name||'Супермаркет',16,2.2,{bg:'#f08a24',fg:'#ffffff'});sg.position.set(bx,fh-0.55-0.2,zf+0.25);K.grp.add(sg);
  K.batch('wall-cladding',0xd5d3cc,{photo:['cladding-grey',{tint:0.3}]}).box(6,1.6,4,bx-10,fh+0.4,zc-2);K.batch('wall-cladding',0xd5d3cc,{photo:['cladding-grey',{tint:0.3}]}).box(4,1.2,3,bx+8,fh+0.4,zc-2);
  // погрузочная зона с торца
  K.batch('asphalt',0x4a4d52).box(5,0.05,bd-2,w/2-2.2,0,zc);
  K.batch('wall-plaster',0xcfccc4).box(0.2,1.2,6,bx+bw/2+0.15,0.6,zc-3);
  // площадка и парковка у входа
  K.plane(K.mat('asphalt',0x4a4d52),w,d-bd,0,0.03,zf+(d-bd)/2);
  K.plane(K.tileMat('paving','#cfc9bb','#a9a397',0,'tiles-sand'),bw,2.4,bx,0.05,zf+1.2,1.5);
  const ln=K.batch('line',0xf2f2f2),pz=d/2-2.65;
  for(let i=0;i<=Math.floor((bw-2)/2.5);i++)ln.box(0.1,0.02,5.3,bx-bw/2+1+i*2.5,0.05,pz);
  ln.box(bw-1.2,0.02,0.1,bx,0.05,pz-2.65);
  const cm=K.batch('wall-plaster',0xcfccc4);[-1,1].forEach(s=>cm.box(0.15,0.05,1.5,s*(w/2-0.6),0,zf+4));
  // тележки и деревья
  const trunk=K.batch('wood',0x6b4a2b),leaf=K.batch('leaf',0x4a8a3c,{m:{roughness:0.9}}),rr=rng(hash(env.id||'shop'));
  tree(trunk,leaf,-w/2+1.8,d/2-1.5,5.5,3.2,rr);tree(trunk,leaf,w/2-1.8,d/2-1.5,5.5,3.2,rr);
  lamp(K.batch('metal',0x4a4f57),K.batch('lamp',0xfff2c0,{m:{emissive:0xfff2c0,emissiveIntensity:0.7}}),-w/2+2,zf+5,6,0.6);
  lamp(K.batch('metal',0x4a4f57),K.batch('lamp',0xfff2c0,{m:{emissive:0xfff2c0,emissiveIntensity:0.7}}),w/2-3,zf+5,6,0.6);
}
function house(K,env,r){
  const {w,d,floors,floorHeight:fh}=r;
  block(K,{x:0,z:0,w,d,floors,fh,wall:0xcfd3d6,wallName:'panel',wallPhoto:'cladding-grey',accent:0x7a8591,bay:3.0,groundTall:true});
  const bal=K.batch('metal',0x4a4f57);for(let f=1;f<floors;f++)for(let i=-Math.floor(w/9);i<=Math.floor(w/9);i++)bal.box(2.4,1.0,0.06,i*8,f*fh+0.1,d/2+0.5);
}

/* ---------- озеленение, остановка, площадки ---------- */
function alley(K,env,r){
  const {w,d}=r,rr=rng(hash(env.id||'alley')),T=K.T;
  K.plane(K.mat('grass',0x5a9a46,{m:{roughness:1},photo:'grass'}),w,d,0,0.03,0);
  K.plane(K.tileMat('paving','#d6cfc0','#aea799',0,'paving-grey'),w,4,0,0.06,0,1);
  const trunk=K.batch('wood',0x6b4a2b),leaf=K.batch('leaf',0x3b7d3c,{m:{roughness:0.9}}),leaf2=K.batch('leaf',0x4f9448,{m:{roughness:0.9},k:'b'});
  const zr=(d-1.2)/2>3.4?3.6:d/2-2;
  for(let x=-w/2+3.5,i=0;x<=w/2-3;x+=7,i++)[-1,1].forEach(s=>{
    const h=8+rr()*2,cw=4+rr()*2;tree(trunk,i%2?leaf:leaf2,x+(s>0?3.5:0),s*zr,h,cw,null);});
  const metal=K.batch('metal',0x3c4148,{m:{metalness:0.5}}),glow=K.batch('lamp',0xfff2c0,{m:{emissive:0xfff2c0,emissiveIntensity:0.7}}),wood=K.batch('wood',0x8a6a3f);
  for(let x=-w/2+8;x<=w/2-4;x+=25){lamp(metal,glow,x,-2.4,4.5,0.9);lamp(metal,glow,x+12.5,2.4,4.5,-0.9);}
  for(let x=-w/2+14;x<=w/2-8;x+=25){bench(wood,metal,x,-2.45,0);bench(wood,metal,x+12.5,2.45,Math.PI);bin(metal,x+1.8,-2.5);bin(metal,x+14.3,2.5);}
}
function park(K,env,r){
  const {w,d}=r,rr=rng(hash(env.id||'park'));
  K.plane(K.mat('grass',0x5a9a46,{m:{roughness:1},photo:'grass'}),w,d,0,0.03,0);
  const pv=K.tileMat('paving','#d6cfc0','#aea799',0,'paving-grey');
  K.plane(pv,3,d-2,0,0.06,0,1);K.plane(pv,w-2,3,0,0.06,0,1);
  const rg=new K.T.RingGeometry(5.5,7.5,32);rg.rotateX(-Math.PI/2);const ring=new K.T.Mesh(rg,pv);ring.position.y=0.07;K.grp.add(ring);
  const trunk=K.batch('wood',0x6b4a2b),leaf=K.batch('leaf',0x3b7d3c,{m:{roughness:0.9}}),metal=K.batch('metal',0x3c4148),wood=K.batch('wood',0x8a6a3f),glow=K.batch('lamp',0xfff2c0,{m:{emissive:0xfff2c0,emissiveIntensity:0.7}});
  [[-14,-9],[14,-9],[-14,9],[14,9],[-8,-11],[9,11],[-17,0],[17,1],[0,-12],[0,12]].forEach(p=>{if(Math.abs(p[0])<w/2-2&&Math.abs(p[1])<d/2-2)tree(trunk,leaf,p[0],p[1],6+rr()*3,4+rr()*1.5,rr);});
  [[-6,4,0],[6,-4,Math.PI],[4,-8.5,Math.PI/2],[-4,8.5,-Math.PI/2]].forEach(b=>bench(wood,metal,b[0]*1.0,b[1]*1.0,b[2]));
  lamp(metal,glow,-3,-3,4.5,0.9);lamp(metal,glow,3,3,4.5,-0.9);
  K.batch('wall-plaster',0xd9d6cc).cyl(1.6,0.5,0,0.06,0,16);K.batch('glass',0x6fb0d8,{m:{transparent:true,depthWrite:false,opacity:0.75}}).cyl(1.35,0.1,0,0.4,0,16);
}
/** Контур озера: точка под углом t на расстоянии k от берега (1 — берег); форма слегка неправильная, одинаковая для воды, песка и дорожки. */
function lakePt(r,t,k){const w=1+0.07*Math.sin(2*t+0.6)+0.05*Math.sin(3*t+1.9);return[r.w*0.335*w*k,r.d*0.3*w*k].map((q,i)=>q*(i?Math.sin(t):Math.cos(t)));}
/** Дорожка вокруг озера в мире — для пешеходов: [[x,z],…]. */
Z.lakeLoop=(env,cat)=>{const r=resolve(env,cat),o=[];for(let i=0;i<44;i++){const p=lakePt(r,i/44*Math.PI*2,1.24);o.push(toWorld(env,p[0],p[1]));}return o;};
/** Парк с озером (146 × 96 м): вода с песчаным берегом, дорожка вокруг, входная площадь со стороны +z, причал с лодками, беседка на островке и мостик. */
function lakePark(K,env,r){
  const {w,d}=r,rr=rng(hash(env.id||'lake')),T=K.T,TAU=Math.PI*2;
  const pv=K.tileMat('paving','#d6cfc0','#aea799',0,'paving-grey'),grass=K.mat('grass',0x5a9a46,{m:{roughness:1},photo:'grass'}),sand=K.mat('sand',0xdcc890,{m:{roughness:1}}),
    water=K.mat('water',0x2b86ad,{m:{roughness:0.08,metalness:0.25}}),deep=K.mat('water',0x1c6a94,{k:'deep',m:{roughness:0.08,metalness:0.25}});
  K.plane(grass,w,d,0,0.03,0,6);
  const pts=(k,rev)=>{const a=[];for(let i=0;i<72;i++){const p=lakePt(r,(rev?-1:1)*i/72*TAU,k);a.push(new T.Vector2(p[0],-p[1]));}return a;};
  const blob=(m,k1,k0,y)=>{const sh=new T.Shape(pts(k1));if(k0)sh.holes.push(new T.Path(pts(k0,true)));const g=new T.ShapeGeometry(sh);g.rotateX(-Math.PI/2);
    const uv=g.attributes.uv,ps=g.attributes.position;for(let i=0;i<uv.count;i++)uv.setXY(i,ps.getX(i),ps.getZ(i));const me=new T.Mesh(g,m);me.position.y=y;me.receiveShadow=true;K.grp.add(me);};
  blob(pv,1.29,1.19,0.09);blob(sand,1.1,0.97,0.13);blob(water,1,0,0.17);blob(deep,0.72,0,0.2);
  const zEnd=lakePt(r,Math.PI/2,1.24)[1],xE=lakePt(r,0,1.24)[0],xW=lakePt(r,Math.PI,1.24)[0];
  // входная площадь к улице, боковые дорожки
  K.plane(pv,30,d/2-zEnd,0,0.08,(d/2+zEnd)/2,1);K.plane(pv,w/2-xE,3,(w/2+xE)/2,0.08,0,1);K.plane(pv,w/2+xW,3,(xW-w/2)/2,0.08,0,1);
  const trunk=K.batch('wood',0x6b4a2b),leaf=K.batch('leaf',0x3b7d3c,{m:{roughness:0.9}}),leaf2=K.batch('leaf',0x4f9448,{m:{roughness:0.9},k:'b'}),metal=K.batch('metal',0x3c4148),wood=K.batch('wood',0x8a6a3f),
    glow=K.batch('lamp',0xfff2c0,{m:{emissive:0xfff2c0,emissiveIntensity:0.7}}),white=K.batch('wall-plaster',0xf1efe8),roof=K.batch('roof',0x9a4a35,{k:'gaz'}),reed=K.batch('leaf',0x7f9a45,{k:'reed'}),stone=K.batch('wall-stone',0xb4b2aa,{k:'lk'});
  for(let i=0;i<16;i++){const t=(i+0.5)/16*TAU,p=lakePt(r,t,1.33),q=lakePt(r,t+0.12,1.15);if(Math.abs(p[0])>16||p[1]<0)lamp(metal,glow,p[0],p[1],4.5,p[1]>0?-1:1);
    bench(wood,metal,q[0],q[1],Math.atan2(-q[0],-q[1]));}
  // деревья: по краям парка; у входной площади (+z) — открыто, чтобы воду было видно с улицы и из окон
  for(let i=0,n=0;i<600&&n<78;i++){const x=(rr()-0.5)*(w-5),z=(rr()-0.5)*(d-5),t=Math.atan2(z/(r.d*0.3),x/(r.w*0.335)),e=lakePt(r,t,1.36);
    if(Math.hypot(x,z)<Math.hypot(e[0],e[1])||(z>0&&Math.abs(x)<24)||Math.abs(z)<3&&Math.abs(x)>xE-4)continue;if(z>d*0.28&&rr()<0.6)continue;n++;treeLow(trunk,rr()<0.5?leaf:leaf2,x,z,6+rr()*3.5,4+rr()*2);}
  for(let i=0;i<70;i++){const t=(0.62+rr()*0.3+(i%2)*0.86)*TAU,p=lakePt(r,t,0.95+rr()*0.06);reed.cone(0.09,1+rr()*0.7,p[0],0.15,p[1],4);}
  // причал с лодками
  const pz=lakePt(r,Math.PI/2,1.08)[1];wood.box(3,0.14,12,0,0.5,pz-6);wood.box(11,0.14,3,0,0.5,pz-12.5);for(let i=0;i<4;i++)[-1.3,1.3].forEach(x=>wood.cyl(0.1,0.6,x,0,pz-1-i*3.6,6));
  [[-7,0xd6453d,0.2],[7.4,0xf2c230,-0.35],[-15,0x3b82c4,0.9]].forEach((b,i)=>{const c=K.batch('metal',b[1],{k:'boat'});c.ball(0.75,0.34,1.7,b[0],0.36,pz-13+i*1.5);white.box(0.9,0.08,0.5,b[0],0.62,pz-13+i*1.5);});
  // островок с беседкой и мостик
  const ix=-r.w*0.13,iz=-r.d*0.07;stone.cyl(5.6,0.4,ix,0,iz,18);K.batch('grass',0x6fae57,{k:'isl'}).cyl(5.2,0.12,ix,0.4,iz,18);white.cyl(3,0.12,ix,0.5,iz,12);
  for(let i=0;i<8;i++){const a=i/8*TAU;white.cyl(0.11,2.7,ix+Math.cos(a)*2.6,0.6,iz+Math.sin(a)*2.6,6);}roof.cone(3.6,1.7,ix,3.3,iz,8);
  const bw=lakePt(r,Math.PI,1.1)[0],L=ix-5-bw;wood.box(L,0.14,2.2,bw+L/2,0.62,iz);[-1,1].forEach(s=>{white.box(L,0.07,0.07,bw+L/2,1.55,iz+s);for(let x=bw+0.6;x<ix-5;x+=2)white.box(0.06,0.9,0.06,x,0.7,iz+s);});
  // арка у входа
  [-5.5,5.5].forEach(x=>white.box(0.9,4.2,0.9,x,0,d/2-3));white.box(13,0.8,1,0,4.2,d/2-3);
}
function playground(K,env,r){
  const {w,d}=r,rr=rng(hash(env.id||'pg'));
  K.plane(K.mat('rubber',0x4a7a52,{photo:['rubber-play',{tint:0.75}]}),w-1,d-1,0,0.05,0);K.plane(K.mat('rubber',0xb5603a,{photo:['rubber-play',{tint:0.75}]}),8,6,-4.5,0.06,-2.5);
  const red=K.batch('metal',0xd6453d),blue=K.batch('metal',0x3b82c4),yel=K.batch('metal',0xf2c230),wood=K.batch('wood',0x8a6a3f),steel=K.batch('metal',0x9aa0a8,{m:{metalness:0.6}});
  // горка: башня и спуск
  wood.box(1.6,0.12,1.6,-5,1.2,-3);[[-0.7,-0.7],[0.7,-0.7],[-0.7,0.7],[0.7,0.7]].forEach(p=>blue.box(0.1,1.3,0.1,-5+p[0],0,-3+p[1]));
  yel.box(0.8,2.4,0.08,-5,0.6,-1.2,0,-0.66);red.box(1.6,0.05,1.6,-5,2.5,-3);red.box(1.6,0.05,0.05,-5,2.2,-2.2);
  // качели: рама 2,4 м, два сиденья
  [[-1.6,0],[1.6,0]].forEach(p=>{steel.box(0.08,2.4,0.08,3+p[0],0,-4,0,0,p[0]>0?-0.25:0.25);steel.box(0.08,2.4,0.08,3+p[0],0,-3,0,0,p[0]>0?-0.25:0.25);});
  steel.box(3.4,0.08,0.08,3,2.3,-4);steel.box(3.4,0.08,0.08,3,2.3,-3);
  [-0.7,0.7].forEach(x=>{steel.box(0.02,1.7,0.02,3+x,0.6,-3.5);red.box(0.45,0.05,0.2,3+x,0.5,-3.5);});
  // песочница, пружинка, карусель
  wood.box(2.2,0.3,2.2,4,0,3);K.batch('wall-plaster',0xe5d3a0).box(1.9,0.05,1.9,4,0.28,3);
  yel.cyl(0.04,0.5,-3,0,3,6);red.ball(0.35,0.2,0.5,-3,0.6,3);
  K.batch('metal',0x3b82c4).cyl(0.9,0.12,-7,0.4,4,12);steel.cyl(0.05,0.4,-7,0,4,6);
  const bw=K.batch('wood',0x8a6a3f);bench(bw,steel,0,6.4,Math.PI);
  fence(K.batch('metal',0x4a7a52),-w/2+0.3,-d/2+0.3,w/2-0.3,d/2-0.3,0.9,2,[-1.2,1.2]);
}
function sports(K,env,r){
  const {w,d}=r,cw=28,ch=15;
  K.plane(K.mat('rubber',0x4a7a52,{photo:['rubber-play',{tint:0.75}]}),w,d,0,0.04,0);
  const ln=K.batch('line',0xf2f2f2);ln.box(cw,0.02,0.1,0,0.06,ch/2);ln.box(cw,0.02,0.1,0,0.06,-ch/2);ln.box(0.1,0.02,ch,-cw/2,0.06,0);ln.box(0.1,0.02,ch,cw/2,0.06,0);ln.box(0.1,0.02,ch,0,0.06,0);
  ln.box(0.1,0.02,0.1,0,0.06,0);
  const rg=new K.T.RingGeometry(1.9,2.0,24);rg.rotateX(-Math.PI/2);const ring=new K.T.Mesh(rg,ln.mat);ring.position.y=0.07;K.grp.add(ring);
  const metal=K.batch('metal',0xe8e8e8,{m:{metalness:0.4}}),post=K.batch('metal',0x4a4f57),net=K.batch('metal',0xf0f0f0);
  [-1,1].forEach(s=>{const x=s*cw/2;metal.box(0.1,2,0.1,x,0,-1.5);metal.box(0.1,2,0.1,x,0,1.5);metal.box(0.1,0.1,3.1,x,2,0);net.box(0.04,2,3,x+s*0.4,0,0);
    post.cyl(0.07,3.05,s*(cw/2-3),0,ch/2+0.4,8);post.box(1.0,0.7,0.05,s*(cw/2-3),2.4,ch/2+0.4);K.batch('sign',0xff7a2a).cyl(0.23,0.02,s*(cw/2-3),2.3,ch/2+0.7,12);});
  // сетчатое ограждение 4 м: столбы через 3 м и рамки
  const f=K.batch('metal',0x5a6068,{m:{metalness:0.4}}),x0=-w/2+0.5,x1=w/2-0.5,z0=-d/2+0.5,z1=d/2-0.5;
  for(let x=x0;x<=x1+0.01;x+=(x1-x0)/10){f.box(0.08,4,0.08,x,0,z0);f.box(0.08,4,0.08,x,0,z1);}
  for(let z=z0;z<=z1+0.01;z+=(z1-z0)/6){f.box(0.08,4,0.08,x0,0,z);f.box(0.08,4,0.08,x1,0,z);}
  [0.15,2.0,3.95].forEach(y=>{f.box(x1-x0,0.04,0.04,0,y,z0);f.box(x1-x0,0.04,0.04,0,y,z1);f.box(0.04,0.04,z1-z0,x0,y,0);f.box(0.04,0.04,z1-z0,x1,y,0);});
  const wm=K.batch('metal',0x8a9099,{m:{transparent:true,opacity:0.18,metalness:0.2},k:'mesh'});
  wm.box(x1-x0,3.8,0.02,0,0.2,z0);wm.box(x1-x0,3.8,0.02,0,0.2,z1);wm.box(0.02,3.8,z1-z0,x0,0.2,0);wm.box(0.02,3.8,z1-z0,x1,0.2,0);
}
function guard(K,env,r){
  const w=K.batch('wall-cladding',0xe9e6df,{photo:['cladding-grey',{tint:0.25}]}),roof=K.batch('roof-tile',0x2f6fa5,{photo:['roof-tiles',{tint:0.35}]}),gl=K.batch('glass',0x8fb8d0,{m:{transparent:true,depthWrite:false,opacity:0.55}});
  w.box(1.3,0.9,1.3,-0.9,0,0);gl.box(1.34,1.1,1.34,-0.9,0.9,0);w.box(1.3,0.5,1.3,-0.9,2.0,0);roof.box(1.7,0.12,1.7,-0.9,2.5,0);
  const red=K.batch('metal',0xd6453d),wh=K.batch('metal',0xf2f2f2);red.box(0.3,1.1,0.3,0.0,0,0.8);
  for(let i=0;i<6;i++)(i%2?wh:red).box(0.4,0.1,0.06,0.15+i*0.4,1.0,0.8);
  K.batch('sign',0xf2c230).box(0.4,0.3,0.05,-0.9,2.0,0.68);
}
function stop(K,env,r){
  const {w,d}=r,pw=5.8,pd=1.8,px=0,pz=-d/2+pd/2+0.15;
  const gl=K.batch('glass',0x9cc4da,{m:{transparent:true,depthWrite:false,opacity:0.38,roughness:0.05,metalness:0.4}}),metal=K.batch('metal',0x3c4148,{m:{metalness:0.6,roughness:0.4}}),
    roof=K.batch('roof',0x2f6fa5,{m:{roughness:0.5}}),wood=K.batch('wood',0x8a6a3f);
  K.plane(K.mat('asphalt',0x4a4d52),w,d-2.4,0,0.04,d/2-(d-2.4)/2);
  K.plane(K.tileMat('paving','#cdc7b9','#a9a397',0,'paving-grey'),w,2.4,0,0.1,-d/2+1.2,1);
  K.batch('wall-plaster',0xdcd8cc).box(w,0.15,0.2,0,0,-d/2+2.5);
  // площадка и бордюр
  const dash=K.batch('line',0xf2f2f2);for(let x=-w/2+1;x<w/2;x+=3)dash.box(1.6,0.02,0.15,x,0.06,d/2-0.3);
  // павильон: четыре стойки, крыша, заднее и боковые стёкла, скамья, табло
  [-1,1].forEach(sx=>[-1,1].forEach(sz=>metal.box(0.1,2.4,0.1,px+sx*(pw/2-0.1),0.1,pz+sz*(pd/2-0.1))));
  roof.box(pw+0.4,0.14,pd+0.5,px,2.4,pz);K.batch('metal',0xf2f2f2).box(pw+0.4,0.06,0.05,px,2.54,pz+pd/2+0.25);
  gl.box(pw-0.2,2.1,0.06,px,0.25,pz-pd/2+0.1);gl.box(0.06,2.1,pd-0.2,px-pw/2+0.1,0.25,pz);gl.box(0.06,2.1,pd-0.2,px+pw/2-0.1,0.25,pz);
  wood.box(2.4,0.06,0.45,px-1,0.45,pz-pd/2+0.45);metal.box(0.06,0.45,0.4,px-2.0,0.05,pz-pd/2+0.45);metal.box(0.06,0.45,0.4,px,0.05,pz-pd/2+0.45);
  const board=K.sign('12 · 27 · 41',1.5,0.9,{bg:'#14323b',fg:'#ffd84a'});board.position.set(px+1.7,1.55,pz-pd/2+0.16);K.grp.add(board);
  const pole=K.sign('Остановка',1.0,1.0,{bg:'#f2c230',fg:'#14323b'});metal.cyl(0.04,3.0,px+pw/2+2.0,0.1,pz+0.3,6);pole.position.set(px+pw/2+2.0,3.0,pz+0.3);K.grp.add(pole);
  bin(metal,px+pw/2+0.9,pz-0.4);
}


/* ---------- ограждение, въезд, проезд ---------- */
const STONE=0xb9b1a2,IRON=0x23272d;
function fenceMats(K){
  return{stone:K.batch('wall-stone',STONE,{m:{roughness:0.92},photo:['stone-blocks',{sizeM:1.0,tint:0.35}]}),cap:K.batch('wall-stone',0x9d9588,{m:{roughness:0.92},k:'cap'}),
    iron:K.batch('metal',IRON,{m:{metalness:0.65,roughness:0.42}}),
    sheet:K.batch('metal-sheet',0x9aa0a6,{m:{metalness:0.5},k:'sheet',photo:['steel-corrugated',{tint:0.3,sizeM:[1.2,0.6]}]})};}
/** Секция ограждения между осями столбов xa…xb (концы объекта = оси угловых столбов: соседние секции делят столб, зазора нет) (вдоль x, на z): каменные столбы 0,5 × 0,5 × 2,0 через ≤3 м, прутья 1,8 м с планками. */
function fenceRun(M,xa,xb,z,o){
  o=o||{};const L=xb-xa;if(L<0.3)return;
  const n=Math.max(1,Math.ceil(L/3-0.001)),st=L/n;
  for(let i=0;i<=n;i++){if((i===0&&o.noStart)||(i===n&&o.noEnd))continue;const x=xa+st*i;
    M.stone.box(0.5,2.0,0.5,x,0,z);M.cap.box(0.62,0.1,0.62,x,2.0,z);M.cap.box(0.54,0.12,0.54,x,0,z);}
  for(let i=0;i<n;i++){const a=xa+st*i+0.25,b=xa+st*(i+1)-0.25,len=b-a,c=(a+b)/2,nb=Math.max(2,Math.round(len/0.13));if(len<0.1)continue;
    M.iron.box(len,0.06,0.05,c,1.62,z);M.iron.box(len,0.06,0.05,c,1.2,z);M.iron.box(len,0.08,0.05,c,0.18,z);
    for(let k=0;k<nb;k++){const x=a+len*(k+0.5)/nb;M.iron.box(0.025,1.62,0.025,x,0.18,z);if(k%2===0)M.iron.cone(0.028,0.14,x,1.64,z,4);}}}
function fenceObj(K,env,r){
  const M=fenceMats(K);fenceRun(M,-r.w/2,r.w/2,0);}
/** Откатные ворота (рама, прутья, рельс) шириной gw и створка калитки; x0 — левый край. */
function leaf(M,x0,gw,z,top,sliding){
  const H=top-0.12;
  M.iron.box(gw,0.12,0.08,x0+gw/2,0.12,z);M.iron.box(gw,0.12,0.08,x0+gw/2,H-0.12,z);
  M.iron.box(0.1,H-0.12,0.08,x0+0.05,0.12,z);M.iron.box(0.1,H-0.12,0.08,x0+gw-0.05,0.12,z);
  const nb=Math.round((gw-0.3)/0.14);
  for(let k=0;k<nb;k++){const x=x0+0.15+(gw-0.3)*(k+0.5)/nb;M.iron.box(0.03,H-0.24,0.03,x,0.24,z);}
  M.iron.box(gw-0.2,0.05,0.05,x0+gw/2,H*0.5,z);
  if(sliding){M.sheet.box(gw-0.3,0.9,0.05,x0+gw/2,0.24,z-0.015);}
  if(sliding){const a=Math.atan2(H-0.5,gw-0.4);M.iron.box(Math.hypot(gw-0.4,H-0.5),0.04,0.04,x0+gw/2,0.12+(H-0.12)/2,z+0.04,0,0,a);}}
function gateObj(K,env,r){
  const M=fenceMats(K),T=K.T,w=r.w,ow=6.2,gwS=4.5,gwP=1.2;
  const lamp=K.batch('lamp',0xfff1c4,{m:{emissive:0xffe9a8,emissiveIntensity:0.9}}),pave=K.batch('asphalt',0x4a4d52),
    rail=K.batch('metal',0x8a9099,{m:{metalness:0.7,roughness:0.35},k:'rail'});
  const xL=-ow/2-0.3,xR=ow/2+0.3,xM=-ow/2+gwS+0.25;
  [xL,xR].forEach(x=>{M.stone.box(0.6,2.4,0.6,x,0,0);M.cap.box(0.74,0.12,0.74,x,2.4,0);lamp.box(0.26,0.26,0.26,x,2.52,0);});
  M.stone.box(0.5,1.9,0.5,xM,0,0);M.cap.box(0.62,0.1,0.62,xM,1.9,0);
  leaf(M,-ow/2,gwS,0,2.0,true);leaf(M,xM+0.25,gwP,0,1.9,false);
  rail.box(ow,0.03,0.12,0,0,0);rail.box(gwS,0.02,0.12,-ow/2-gwS/2,0,0.2); // рельс откатных ворот: в проёме и под створку в открытом положении
  pave.box(ow,0.03,Math.max(r.d,0.6)+0.001,0,0,0);
  // домофон на столбе калитки: панель, динамик, камера
  const panel=K.sign('ДОМОФОН',0.3,0.34,{bg:'#14323b',fg:'#ffd84a'});panel.position.set(xM+0.1,1.25,0.268);K.grp.add(panel);
  M.iron.box(0.2,0.3,0.06,xM,1.05,0.28);lamp.box(0.05,0.05,0.02,xM+0.05,1.28,0.315);M.iron.box(0.1,0.08,0.12,xM-0.02,1.72,0.3);
  // секции по бокам от ворот: крайний столб — на конце объекта (стык с соседним ограждением), у створок — столбы ворот
  fenceRun(M,-w/2,xL-0.3,0,{noEnd:true});fenceRun(M,xR+0.3,w/2,0,{noStart:true});
  // таблички «Въезд/Выезд» — жёлтые, на створке
  const sg=K.sign('ВЪЕЗД',1.3,0.34,{bg:'#f2c230',fg:'#14323b'});sg.position.set(-ow/2+gwS/2,1.0,0.07);K.grp.add(sg);}
/** Мировой прямоугольник проезда/объекта с поворотом, кратным 90° (иначе null): {x0,x1,z0,z1} и преобразование локальных координат. */
function axisRect(e,r){
  const rot=(((e.rot||0)%360)+360)%360;if(rot%90!==0)return null;
  const X=e.x||0,Z=e.z||0,W=(lx,lz)=>rot===0?[X+lx,Z+lz]:rot===90?[X+lz,Z-lx]:rot===180?[X-lx,Z-lz]:[X-lz,Z+lx];
  const a=W(-r.w/2,-r.d/2),b=W(r.w/2,r.d/2);
  return{x0:Math.min(a[0],b[0]),x1:Math.max(a[0],b[0]),z0:Math.min(a[1],b[1]),z1:Math.max(a[1],b[1]),W,rot,X,Z};
}
/** Куда бордюр не ставим: интервалы вдоль длинной стороны (локальный x) там, где к проезду примыкает другой проезд
    (стык кольца, въезд от ворот), и признак «конец проезда упирается в другой проезд / ограждение» (болларды не нужны). */
function drivewayJoins(env,r,all,catalog){
  const res={cuts:{'-1':[],'1':[]},endJoined:{'-1':false,'1':false}};
  const me=axisRect(env,r);if(!me||!all)return res;
  const cw=0.16,hl=r.w/2,hd=r.d/2,eps=0.06;
  const loc=(wx,wz)=>{const dx=wx-me.X,dz=wz-me.Z;return me.rot===0?dx:me.rot===90?-dz:me.rot===180?-dx:dz;}; // мировая координата вдоль оси проезда → локальный x
  all.forEach(o=>{
    if(o===env||o.id!=null&&o.id===env.id)return;
    const isRoad=o.type==='driveway',isWall=o.type==='fence'||o.type==='gate';if(!isRoad&&!isWall)return;
    const orr=axisRect(o,resolve(o,catalog));if(!orr)return;
    // концы проезда: точка конца внутри другого проезда или рядом с воротами/ограждением
    [-1,1].forEach(se=>{const p=me.W(se*hl,0);
      if(p[0]>orr.x0-0.1&&p[0]<orr.x1+0.1&&p[1]>orr.z0-0.1&&p[1]<orr.z1+0.1)res.endJoined[se]=true;});
    if(!isRoad)return;
    [-1,1].forEach(sd=>{
      const c=me.W(0,sd*hd),c0=me.W(0,0),nx=Math.round(c[0]-c0[0]),nz=Math.round(c[1]-c0[1]); // наружная нормаль бордюра в мире
      const axis=nx!==0?0:1,sg=nx!==0?Math.sign(nx):Math.sign(nz),edge=c[axis],lo=axis===0?orr.x0:orr.z0,hi=axis===0?orr.x1:orr.z1;
      const reaches=sg>0?(lo<=edge+eps&&hi>edge+0.5):(hi>=edge-eps&&lo<edge-0.5);   // другой проезд выходит за бордюр наружу
      if(!reaches)return;
      const t0=axis===0?orr.z0:orr.x0,t1=axis===0?orr.z1:orr.x1; // его протяжённость вдоль бордюра (мировая ось)
      const l0=loc(axis===0?c[0]:t0,axis===0?t0:c[1]),l1=loc(axis===0?c[0]:t1,axis===0?t1:c[1]);
      const a=Math.max(-hl,Math.min(l0,l1)),b=Math.min(hl,Math.max(l0,l1));
      if(b-a>0.3)res.cuts[sd].push([a,b]);
    });
  });
  return res;
}
function drivewayObj(K,env,r){
  const w=r.w,d=r.d,T=K.T,cw=0.16,rd=d-2*cw,J=K.joins||{cuts:{'-1':[],'1':[]},endJoined:{}};
  const m=K.tileMat('paving-fire','#cfcfcb','#a4a49f',0,'paving-grey');m.polygonOffset=true;m.polygonOffsetFactor=-2;m.polygonOffsetUnits=-2;
  K.plane(m,w,rd,0,0.05,0,1.0);
  const curb=K.batch('wall-stone',0xa7a69f,{m:{roughness:0.9},k:'curb',photo:['concrete-smooth',{tint:0.3}]});
  // бордюр с разрывами в местах примыкания других проездов
  [-1,1].forEach(sd=>{
    const cuts=(J.cuts[sd]||[]).slice().sort((p,q)=>p[0]-q[0]);let x=-w/2;
    const seg=(a,b)=>{if(b-a>0.05)curb.box(b-a,0.1,cw,(a+b)/2,0,sd*(d/2-cw/2));};
    cuts.forEach(c=>{seg(x,Math.max(x,c[0]));x=Math.max(x,c[1]);});seg(x,w/2);});
  // разметка: красная полоса и белая надпись на концах
  if(w>=12){const th=Math.min(0.9,rd*0.28),len=Math.min(5.2,w-1.2);
    const map=K.canvasTex(1024,Math.round(1024*th/len),(g,cw2,ch)=>{g.fillStyle='rgba(200,40,36,0.9)';g.fillRect(0,0,cw2,ch);g.fillStyle='#fff';let fs=Math.round(ch*0.64);g.font='bold '+fs+'px Arial,sans-serif';const tw=g.measureText('ПОЖАРНЫЙ ПРОЕЗД').width;if(tw>cw2*0.92){fs=Math.floor(fs*cw2*0.92/tw);g.font='bold '+fs+'px Arial,sans-serif';}g.textAlign='center';g.textBaseline='middle';g.fillText('ПОЖАРНЫЙ ПРОЕЗД',cw2/2,ch*0.54);});
    if(map){const mat=new T.MeshStandardMaterial({color:0xffffff,map,roughness:0.7,transparent:true,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4});mat.name='sign';
      const xs=w>=30?[-w/2+len/2+10,w/2-len/2-10]:(w>=12?[0]:[]);
      xs.forEach(x=>{const g=new T.PlaneGeometry(len,th);g.rotateX(-Math.PI/2);const me=new T.Mesh(g,mat);me.position.set(x,0.062,0);me.receiveShadow=true;K.grp.add(me);});}}
  // осевая пунктирная линия
  const dash=K.batch('line',0xf2f2f2,{k:'dash'});for(let x=-w/2+2;x<w/2-2;x+=2.4)dash.box(1.2,0.01,0.1,x,0.052,0);
  // болларды у въезда (на коротких проездах)
  if(w<=20){const red=K.batch('metal',0xd6453d,{k:'boll'}),wh=K.batch('metal',0xf2f2f2,{k:'bollw'});
    [-1,1].forEach(sx=>{if(J.endJoined[sx])return;[-1,1].forEach(sd=>{const x=sx*(w/2-0.4),z=sd*(d/2-0.55);red.cyl(0.055,0.85,x,0,z,8);wh.cyl(0.058,0.1,x,0.55,z,8);});});}
}

/* ---------- входная группа с пандусом ---------- */
/* ---------- v1.6: двор Arena City — зарядка, амфитеатр, барбекю, зона отдыха ---------- */
/** Электрозарядная станция 7,5 × 5,3 м: три места 2,5 × 5,3 м с разметкой, две стойки AC (0,35 × 0,2 × 1,5 м) со светодиодной полосой, отбойники. */
function evCharger(K,env,r){
  const {w,d}=r,bay=w/3;
  K.plane(K.tileMat('paving','#9a9d9f','#7d8083',0,'paving-grey'),w,d,0,0.04,0,1.5);
  const line=K.batch('line',0xf2f2f2),stop=K.batch('wall-concrete',0xb4b4ae),dark=K.batch('metal',0x2a2e34,{m:{metalness:0.4}}),
    post=K.batch('wall-ev',0xe8eaec,{m:{roughness:0.45,metalness:0.2}}),led=K.batch('lamp',0x3ddc6a,{m:{emissive:0x3ddc6a,emissiveIntensity:1.1}}),
    green=K.batch('line',0x2f9e55);
  for(let i=0;i<=3;i++)line.box(0.1,0.02,d-0.4,-w/2+i*bay+(i===0?0.05:i===3?-0.05:0),0.04,0.0); // разметка мест (крайние линии — внутри габарита)
  line.box(w,0.02,0.1,0,0.04,d/2-0.05);
  for(let i=0;i<3;i++){
    const cx=-w/2+bay*(i+0.5);
    stop.box(1.9,0.14,0.16,cx,0.04,-d/2+0.75);          // колёсоотбойник
    green.box(0.9,0.02,0.9,cx,0.04,d/2-1.4);            // знак «EV» на асфальте
    dark.box(0.08,0.6,0.08,cx-1.0,0.04,-d/2+0.2);dark.box(0.08,0.6,0.08,cx+1.0,0.04,-d/2+0.2);} // стальные отбойные столбики
  [-bay/2,bay/2].forEach(px=>{ // стойка между местами: корпус, дисплей, светодиодная полоса, кабельный держатель
    post.box(0.35,1.5,0.2,px,0.04,-d/2+0.9);
    led.box(0.05,1.1,0.02,px+0.0,0.3,-d/2+0.9+0.11);
    dark.box(0.2,0.18,0.02,px,1.15,-d/2+0.9+0.11);dark.box(0.1,0.1,0.1,px-0.28,0.85,-d/2+0.9);
    dark.box(0.5,0.12,0.5,px,0.04,-d/2+0.9);});
}
/** Амфитеатр 20 × 16 м: сцена 8 × 5 м (подиум 0,6 м, задник), дугой 5 рядов ступеней (0,4 м, радиус от 6 м), дорожки-лучи, газон вокруг. */
function amphitheater(K,env,r){
  const {w,d}=r,rr=rng(hash(env.id||'amph')),T=K.T;
  K.plane(K.mat('grass',0x5a9a46,{m:{roughness:1},photo:'grass'}),w,d,0,0.03,0);
  const pav=K.tileMat('paving','#d6cfc0','#aea799',0,'paving-grey');
  const sz0=-d/2+0.5,sd=5,sw=8,cz=sz0+sd; // подиум: z от -7,5 до -2,5; центр дуги — у кромки сцены
  K.plane(pav,sw+4,sd+1.7,0,0.05,sz0+(sd+1.7)/2,1.5);
  const conc=K.batch('wall-concrete',0xc3c2bc,{photo:['concrete-smooth',{tint:0.2}]}),dark=K.batch('metal',0x2d3238,{m:{metalness:0.4}}),
    wood=K.batch('wood',0x8a6a3f),paveB=K.batch('paving',0xd0c9bb,{photo:['paving-grey',{tint:0.3}]}),
    back=K.batch('wall-accent',0x4a5560),roof=K.batch('roof',0x4b5058),lampG=K.batch('lamp',0xfff2c0,{m:{emissive:0xfff2c0,emissiveIntensity:0.7}}),metal=K.batch('metal',0x3c4148);
  conc.box(sw,0.6,sd,0,0,sz0+sd/2);                                   // подиум 0,6 м
  back.box(sw,3.2-0.6,0.3,0,0.6,sz0+0.15);                             // задник до 3,2 м
  roof.box(sw,0.15,1.2,0,3.05,sz0+0.6);dark.box(0.2,2.45,0.2,-sw/2+0.3,0.6,sz0+1.0);dark.box(0.2,2.45,0.2,sw/2-0.3,0.6,sz0+1.0);
  for(let x=-3;x<=3;x+=2)lampG.box(0.3,0.1,0.2,x,2.9,sz0+1.1);
  // ряды: 5 дуг, радиус от 6 м, шаг ряда 0,9 м, высота ступени растёт на 0,4 м; сегменты по 12° (k=0,±3 — дорожки-лучи)
  const STEP=12*Math.PI/180,deep=0.88;
  for(let i=0;i<5;i++){
    const R0=6+i*deep,Rm=R0+deep/2,hh=(i+1)*0.4;
    for(let k=-5;k<=5;k++){
      const th=k*STEP,x=Math.sin(th)*Rm,z=cz+Math.cos(th)*Rm,len=2*Rm*Math.sin(STEP/2)*(k%3===0?0.34:0.96);
      if(k%3===0){paveB.box(len+0.7,hh,deep,x,0,z,th);continue;}       // проход — ступени лестницы
      conc.box(len,hh,deep,x,0,z,th);
      wood.box(len*0.96,0.05,deep*0.55,x,hh,z+0.0,th);}}              // деревянная доска сиденья
  // дорожки-лучи от сцены к краю
  [-3,0,3].forEach(k=>{const th=k*STEP,L=6-0.0,x=Math.sin(th)*(L/2),z=cz+Math.cos(th)*(L/2);
    paveB.box(1.3,0.02,L,x,0.0,z,th);
    const Ro=6+5*deep,x1=Math.sin(th)*(Ro+0.9),z1=cz+Math.cos(th)*(Ro+0.9);if(Math.abs(x1)<w/2-0.6&&z1<d/2-0.6)paveB.box(1.3,0.02,1.8,x1,0,z1,th);});
  // деревья по углам и фонари
  const trunk=K.batch('wood',0x6b4a2b),leaf=K.batch('leaf',0x3b7d3c,{m:{roughness:0.9}});
  [[-8.2,-5],[8.2,-5],[-8.2,6.4],[8.2,6.4],[-8.3,1],[8.3,1]].forEach(p=>tree(trunk,leaf,p[0],p[1],5+rr()*1.2,3.2,rr));
  [[-4.7,sz0+sd+0.6],[4.7,sz0+sd+0.6]].forEach(p=>lamp(metal,lampG,p[0],p[1],4.0,0.0));
}
/** Барбекю-зона 10 × 8 м: навес на столбах, два кирпичных мангала с трубами, два стола со скамьями, плитка. */
function bbq(K,env,r){
  const {w,d}=r;
  K.plane(K.tileMat('paving','#cfc9bb','#a9a397',0,'tiles-sand'),w,d,0,0.04,0,1.5);
  const post=K.batch('wood',0x6b4a2b),roof=K.batch('roof',0x4b5058),brick=K.batch('wall-brick',0xa9553c,{photo:['brick-red',{tint:0.5}]}),
    iron=K.batch('metal',0x23272d,{m:{metalness:0.5}}),wood=K.batch('wood',0x8a6a3f),metal=K.batch('metal',0x4a4f57),stone=K.batch('wall-concrete',0xb4b4ae);
  const cw=w-1.4,cd=d-1.6,top=2.75; // навес 8,6 × 6,4, кровля до 3,0 м
  [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(s=>post.box(0.22,top,0.22,s[0]*(cw/2-0.2),0,s[1]*(cd/2-0.2)));
  roof.box(cw,0.15,cd,0,top,0);roof.box(cw+0.4,0.1,cd+0.4,0,top+0.15,0);
  [-1,1].forEach(s=>{iron.box(cw,0.15,0.1,0,top-0.15,s*(cd/2-0.2));});
  // мангалы у задней стены: кирпичный корпус, чугунная решётка, труба до кровли
  [-2.4,2.4].forEach(x=>{const z=-d/2+1.1;
    brick.box(1.5,0.8,1.0,x,0,z);brick.box(1.0,1.3,0.7,x,0.8,z-0.12);brick.box(0.35,2.1,0.35,x,0.8,z-0.12); // дымоход
    iron.box(1.3,0.04,0.8,x,0.84,z+0.05);iron.box(1.1,0.18,0.5,x,0.82,z+0.05);
    stone.box(1.7,0.08,1.2,x,0.8,z);});
  // два стола 2,0 × 0,8 м и скамьи по бокам
  [-2.4,2.4].forEach(x=>{const z=1.3;
    wood.box(2.0,0.06,0.8,x,0.72,z);[-0.85,0.85].forEach(l=>metal.box(0.08,0.72,0.7,x+l,0,z));
    [-0.7,0.7].forEach(l=>{wood.box(2.0,0.05,0.35,x,0.44,z+l*1.0);[-0.85,0.85].forEach(m=>metal.box(0.06,0.44,0.3,x+m,0,z+l));});});
  const bin=K.batch('metal',0x3c4148);bin.cyl(0.25,0.8,w/2-0.6,0.04,d/2-0.6,8);
}
/** Зона отдыха 14 × 10 м: пергола, четыре шезлонга, скамьи, клумбы, два дерева. */
function lounge(K,env,r){
  const {w,d}=r,rr=rng(hash(env.id||'lounge'));
  K.plane(K.mat('grass',0x5a9a46,{m:{roughness:1},photo:'grass'}),w,d,0,0.03,0);
  K.plane(K.tileMat('paving','#d6cfc0','#aea799',0,'paving-grey'),w-3.6,d-3.2,0,0.05,0,1.2);
  const wood=K.batch('wood',0x8a6a3f),white=K.batch('wall-plaster',0xf1efe8),metal=K.batch('metal',0x4a4f57),
    soil=K.batch('wood',0x4a3a2a,{k:'soil'}),bloom=K.batch('leaf',0xd45a7a,{k:'bloom'}),bloom2=K.batch('leaf',0xf2c230,{k:'bloom2'}),
    green=K.batch('leaf',0x3f8a42,{m:{roughness:0.9},k:'bush'}),cloth=K.batch('rubber',0x3b82c4,{k:'cloth'});
  // пергола 5,6 × 3,6 м: 4 столба, продольные балки, поперечные рейки (высота 2,6 м)
  const pw=5.6,pd=3.6,pz=-1.9,ph=2.6;
  [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(s=>white.box(0.18,ph,0.18,s[0]*(pw/2-0.1),0.04,pz+s[1]*(pd/2-0.1)));
  [-1,1].forEach(s=>white.box(pw+0.4,0.18,0.14,0,ph,pz+s*(pd/2-0.1)));
  for(let x=-pw/2+0.2;x<=pw/2;x+=0.55)wood.box(0.08,0.1,pd+0.4,x,ph+0.15,pz);
  wood.box(2.4,0.05,0.5,0,0.45,pz-0.9);wood.box(2.4,0.4,0.05,0,0.45,pz-1.15,0,-0.2);wood.box(0.06,0.45,0.4,-1.1,0.04,pz-0.9);wood.box(0.06,0.45,0.4,1.1,0.04,pz-0.9);
  // 4 шезлонга: топчан 0,7 × 1,0 м на ножках, спинка 0,75 м поднята на 35°, ткань
  [-4.2,-1.4,1.4,4.2].forEach((x,i)=>{const z=2.1,ry=(i%2?0.08:-0.08),c35=Math.cos(0.61),s35=Math.sin(0.61);
    wood.box(0.7,0.05,1.0,x,0.28,z,ry);cloth.box(0.62,0.04,0.94,x,0.33,z+0.0,ry);
    const bz=z-0.5-0.375*c35,by=0.28+0.375*s35;
    wood.box(0.7,0.05,0.75,x,by,bz,ry,0.61);cloth.box(0.62,0.04,0.69,x,by+0.04,bz,ry,0.61);
    [[-0.3,0.45],[0.3,0.45],[-0.3,-0.45],[0.3,-0.45]].forEach(l=>wood.box(0.05,0.28,0.05,x+l[0],0.04,z+l[1]));});
  // скамьи по краям, клумбы
  bench(wood,metal,-5.2,-3.3,0);bench(wood,metal,5.2,-3.3,0);
  [[-6.1,0.2],[6.1,0.2]].forEach(p=>{wood.box(1.0,0.4,3.0,p[0],0.04,p[1]);soil.box(0.84,0.06,2.84,p[0],0.4,p[1]);
    for(let i=0;i<8;i++){(i%2?bloom:bloom2).ball(0.18,0.16,0.18,p[0]+(rr()-0.5)*0.6,0.62,p[1]-1.2+i*0.34);}green.ball(0.4,0.3,0.4,p[0],0.55,p[1]);});
  [[-2.4,4.35],[2.4,4.35]].forEach(p=>{wood.box(1.6,0.3,0.5,p[0],0.04,p[1]);soil.box(1.5,0.05,0.4,p[0],0.32,p[1]);bloom.ball(0.22,0.16,0.22,p[0]-0.4,0.5,p[1]);bloom2.ball(0.22,0.16,0.22,p[0]+0.4,0.5,p[1]);});
  // деревья
  const trunk=K.batch('wood',0x6b4a2b),leaf=K.batch('leaf',0x3b7d3c,{m:{roughness:0.9}});
  tree(trunk,leaf,-5.2,-3.2,5.2,3.0,rr);tree(trunk,leaf,5.0,3.4,5.0,3.0,rr);
}

const PORCH_DEF={height:0.3,steps:2,platformDepth:1.8,platformWidth:3.0,rampWidth:1.2,rampSlope:0.05,landing:1.5,handrails:[0.7,0.9],canopy:true};
/** Входная группа: начало — центр двери на линии фасада, +z — наружу, земля y=0. porch — catalog.porch; opts {rampDir:-1|1, doorW}. */
function buildPorch(T,porch,opts){
  opts=opts||{};const P=Object.assign({},PORCH_DEF,porch||{}),dir=opts.rampDir===-1?-1:1,K=kit(T,{});
  K.grp.name='porch';
  const H=P.height,pw=P.platformWidth,pd=P.platformDepth,rw=P.rampWidth,L=H/P.rampSlope,tr=0.3,ns=P.steps,ri=H/ns;
  const conc=K.batch('paving',0xddd6c6,{m:{roughness:0.95},photo:['tiles-sand',{tint:0.3}]}),curb=K.batch('paving',0xaaa59a,{m:{roughness:0.95},k:'edge',photo:['concrete-smooth',{tint:0.3}]}),
    metal=K.batch('metal',0x9aa1aa,{m:{metalness:0.8,roughness:0.3}}),dark=K.batch('metal',0x2b3036,{m:{metalness:0.6,roughness:0.4},k:'dark'}),
    glass=K.batch('glass',0x9cc4da,{m:{transparent:true,depthWrite:false,opacity:0.45,roughness:0.05,metalness:0.4}}),
    lamp=K.batch('lamp',0xfff1c4,{m:{emissive:0xffe9a8,emissiveIntensity:0.9}}),
    mark=K.batch('line',0xf2c230,{k:'tact'});
  // площадка и ступени
  conc.box(pw,H,pd,0,0,pd/2);
  for(let i=0;i<ns;i++)conc.box(pw,ri*(ns-i)-0.0,tr,0,0,pd+tr*(i+0.5));
  for(let i=0;i<ns;i++)mark.box(pw-0.1,0.012,0.05,0,ri*(ns-i),pd+tr*i+0.04); // контрастная кромка ступени
  // пандус вдоль фасада: клин от площадки (высота H) вниз на длину L, ширина rw, у стены
  const sh=new T.Shape();sh.moveTo(0,0);sh.lineTo(L,0);sh.lineTo(0,H);sh.closePath();
  const wg=new T.ExtrudeGeometry(sh,{depth:rw,bevelEnabled:false});wg.translate(0,0,0);const gw=(wg.index?wg.toNonIndexed():wg);gw.computeVertexNormals();
  // клин в локальных (x вдоль пандуса, y вверх, z от 0 до rw); вправо — dir=1; влево — зеркало по x (ry=π)
  const x0=dir*pw/2;
  if(dir===1)conc.geo(gw,x0,0,0,1,1,1,0);else conc.geo(gw,x0,0,rw,1,1,1,Math.PI);
  // нижняя площадка
  conc.box(P.landing,0.02,Math.max(rw,1.5),dir*(pw/2+L+P.landing/2),0,Math.max(rw,1.5)/2-0.0);
  // бортик 0,05 м по внешней кромке пандуса: наклонный брус
  const ang=Math.atan2(H,L)*dir*-1;
  const sl=Math.hypot(L,H),mx=dir*(pw/2+L/2);
  curb.box(sl,0.05,0.05,mx,H/2+0.0,rw-0.025,0,0,ang);
  // поручни: два уровня (0,7 и 0,9) с двух сторон пандуса (внешняя и у стены), стойки каждые 1,5 м
  const rails=P.handrails||[0.7,0.9];
  [rw-0.04,0.05].forEach(z=>{
    rails.forEach(h=>{metal.box(sl,0.04,0.04,mx,H/2+h,z,0,0,ang);});
    const n=Math.ceil(L/1.5);for(let i=0;i<=n;i++){const t=i/n,x=dir*(pw/2+L*t),y=H*(1-t);dark.box(0.045,rails[rails.length-1],0.045,x,y,z);}
    // горизонтальные участки на площадке
    rails.forEach(h=>metal.box(0.9,0.04,0.04,dir*(pw/2-0.45),H+h,z));
    [dir*(pw/2),dir*(pw/2-0.9)].forEach(x=>dark.box(0.045,rails[rails.length-1],0.045,x,H,z));
  });
  // поручни вдоль ступеней с внешней стороны (противоположная от пандуса сторона) и общий поручень у кромки площадки
  const sx=-dir*(pw/2-0.04),stepLen=ns*tr,sa=-Math.atan2(H,stepLen),slp=Math.hypot(H,stepLen);
  rails.forEach(h=>{metal.box(0.04,0.04,slp,sx,H/2+h,pd+stepLen/2,0,sa);
    metal.box(0.04,0.04,pd-0.1,sx,H+h,(pd-0.1)/2+0.0);});
  [0,pd/2,pd,pd+stepLen].forEach((z,i)=>dark.box(0.045,rails[rails.length-1],0.045,sx,i<3?H:0,z));
  // козырёк: стекло на металлических консолях, светильник под ним
  if(P.canopy!==false){const cw=pw+0.4,cd=pd+0.8,cy=opts.canopyY||3.0;
    glass.box(cw,0.08,cd,0,cy,cd/2);
    dark.box(cw+0.1,0.1,0.1,0,cy+0.04,cd);dark.box(cw+0.1,0.1,0.14,0,cy+0.04,0.07);
    [-1,1].forEach(sd=>{const bx=sd*(cw/2-0.12);dark.box(0.06,0.08,cd,bx,cy-0.06,cd/2);
      const bl=Math.hypot(cd*0.7,0.8),ba=-Math.atan2(0.8,cd*0.7);dark.box(0.05,0.05,bl,bx,cy-0.5,cd*0.35,0,ba);});
    lamp.box(0.5,0.05,0.16,0,cy-0.07,pd*0.5);
    lamp.box(0.16,0.28,0.1,-pw/2+0.05,cy-0.6,0.06);}
  K.flush();
  K.grp.userData.porch={height:H,rampLength:L,rampDir:dir};
  return K.grp;
}
Z.buildPorch=buildPorch;

/* ---------- v1.7: улицы и аллеи района ---------- */
/** Пересечения улицы/аллеи env с перпендикулярными объектами kinds: [{a,b,c}] — отрезок вдоль локальной оси x (a<b) и его центр.
    Объекты задаются списком all (мировые координаты); без списка пересечений нет. */
function crossings(env,r,all,kinds,cat){
  const out=[];if(!all)return out;
  const A=(env.rot||0)*Math.PI/180,ca=Math.cos(A),sa=Math.sin(A);
  all.forEach(o=>{
    if(o===env||(o.id!=null&&o.id===env.id)||kinds.indexOf(o.type)<0)return;
    const rel=((o.rot||0)-(env.rot||0))*Math.PI/180;if(Math.abs(Math.sin(rel))<0.99)return;
    const ro=resolve(o,cat),dx=o.x-env.x,dz=o.z-env.z,lx=dx*ca-dz*sa,lz=dx*sa+dz*ca;
    const zov=Math.min(r.d/2,lz+ro.w/2)-Math.max(-r.d/2,lz-ro.w/2);if(zov<1)return;
    const a=Math.max(-r.w/2,lx-ro.d/2),b=Math.min(r.w/2,lx+ro.d/2);if(b-a<1)return;
    out.push({a,b,c:(a+b)/2,id:o.id});});
  out.sort((p,q)=>p.a-q.a);return out;}
/** Участки вдоль x между пересечениями: [[a,b],…]. */
function pieces(w,ints,gap){
  const out=[];let x=-w/2;ints.forEach(i=>{const a=i.a-(gap||0);if(a-x>0.5)out.push([x,a]);x=Math.max(x,i.b+(gap||0));});
  if(w/2-x>0.5)out.push([x,w/2]);return out;}
const asphaltMat=(K,color,k)=>K.mat('asphalt',color||0x30343a,{k:k||'a',photo:['asphalt-road',{tint:0.2}]});

/** Малая улица (20 м между фасадами): проезжая часть 7 м, карманы 2,5 м с разметкой мест, бордюры, тротуары 4 м, деревья, фонари. */
function lane(K,env,r){
  const {w,d}=r,rr=rng(hash(env.id||'lane')),sw=Math.max(2,(d-12)/2),rw=7,pk=2.5;
  const ints=crossings(env,r,K.all,['promenade'],K.cat),P=pieces(w,ints,0);
  const walkM=K.tileMat('paving','#d6cfc0','#aea799',0,'paving-grey'),asph=asphaltMat(K),pocket=asphaltMat(K,0x3a3f46,'p');
  const curb=K.batch('wall-stone',0xb4b2aa,{m:{roughness:0.9},k:'curb',photo:['concrete-smooth',{tint:0.3}]});
  const line=K.batch('line',0xf2f2f2,{k:'ln'}),yel=K.batch('line',0xf2c230,{k:'yl'});
  const trunk=K.batch('wood',0x6b4a2b),leafB=K.batch('leaf',0x3b7d3c,{m:{roughness:0.9}}),leafB2=K.batch('leaf',0x4f9448,{m:{roughness:0.9},k:'b'}),
    iron=K.batch('metal',0x2c3036,{m:{metalness:0.5}}),metal=K.batch('metal',0x3c4148,{m:{metalness:0.5}}),
    glow=K.batch('lamp',0xfff2c0,{m:{emissive:0xfff2c0,emissiveIntensity:0.7}}),wood=K.batch('wood',0x8a6a3f);
  const zr=rw/2+pk;                        // край кармана = 6 м от оси
  P.forEach(pc=>{const a=pc[0],b=pc[1],L=b-a,cx=(a+b)/2;
    K.plane(asph,L,rw,cx,0.05,0);
    [-1,1].forEach(sd=>{
      K.plane(pocket,L,pk,cx,0.05,sd*(rw/2+pk/2));
      K.plane(walkM,L,d/2-zr,cx,0.15,sd*(zr+(d/2-zr)/2),1);
      curb.box(L,0.15,0.2,cx,0,sd*(zr+0.1));                       // бордюр между карманом и тротуаром
      for(let x=a+0.5;x<=b-0.4;x+=6)line.box(0.1,0.01,pk-0.15,x,0.06,sd*(rw/2+pk/2)); // разметка мест 6 × 2,5 м
      line.box(L,0.01,0.1,cx,0.06,sd*(rw/2+0.05));                // кромка проезжей части
      // деревья в решётках ~12 м (в шахматном порядке по сторонам), фонари через 24 м, скамья через 48 м
      for(let x=a+6+(sd>0?6:0);x<b-4;x+=12){treeLow(trunk,rr()<0.5?leafB:leafB2,x,sd*(zr+1.5),7+rr()*2,4.2+rr());
        iron.box(1.2,0.03,1.2,x,0.15,sd*(zr+1.5));}
      for(let x=a+12+(sd>0?12:0);x<b-4;x+=24)lamp(metal,glow,x,sd*(d/2-1.2),5,-sd*1.6);
      for(let x=a+30+(sd>0?24:0);x<b-6;x+=48)bench(wood,metal,x,sd*(d/2-0.9),sd>0?Math.PI:0);});
    for(let x=a+1.5;x<b-1.5;x+=7)yel.box(3.4,0.01,0.12,x,0.06,0);});  // осевая прерывистая
}
/** Гостевая стоянка: ряд мест 2,5 × 5,3 м перпендикулярно проезду 6 м вдоль длинной стороны; заезд со стороны локальной −z; МГН у въезда. */
function guestParking(K,env,r){
  const {w,d}=r,ang=d<ANGLED,ai=ang?AI:6,asphG=ang?K.mat('asphalt',0x474c54,{k:'g'}):null,st=ang?2.9:2.5,sh=ang?SHIFT:0,asph=asphaltMat(K),pocket=asphaltMat(K,0x3a3f46,'p'),walkM=K.tileMat('paving','#d6cfc0','#aea799',0,'paving-grey');
  const curb=K.batch('wall-stone',0xb4b2aa,{m:{roughness:0.9},k:'curb',photo:['concrete-smooth',{tint:0.3}]}),
    line=K.batch('line',0xf2f2f2,{k:'ln'}),blue=K.batch('line',0x2a6fd6,{k:'mgn'}),metal=K.batch('metal',0x3c4148,{m:{metalness:0.5}}),
    sign=K.batch('metal',0x2a6fd6,{k:'sg'});
  const z0=-d/2+ai,zc=(z0+d/2)/2,sd=d/2-z0,n=ang?Math.floor((w-sh)/st):Math.floor(w/2.5),ya=Math.atan2(sh,sd),ln=Math.hypot(sh,sd),X=i=>-w/2+sh/2+i*st;
  K.plane(asphG||asph,w,ai,0,0.05,-d/2+ai/2);K.plane(ang?K.mat('asphalt',0x3c4149,{k:'gp'}):pocket,w,sd,0,0.05,zc);
  curb.box(w,0.15,0.2,0,0,d/2+0.1);curb.box(w,0.15,0.2,0,0,-d/2-0.1);
  for(let i=0;i<=n;i++)line.box(0.1,0.01,ln-0.2,X(i),0.06,zc,ya);
  line.box(w,0.01,0.1,0,0.06,z0+0.05);
  for(let i=0;i<2;i++){const x=X(i)+st/2;blue.box(2.2,0.012,sd-0.6,x,0.065,zc,ya);sign.box(0.08,1.8,0.08,x+sh/2,0,d/2-0.2);sign.box(0.42,0.42,0.05,x+sh/2,1.6,d/2-0.2);}
  for(let i=0;i<n;i++)metal.box(1.6,0.12,0.15,X(i)+st/2+sh/2*0.82,0.05,d/2-0.5);   // колёсоотбойники
  K.plane(walkM,w,1.2,0,0.12,d/2+0.8,1);
  if(ang){ // щит «P» у въезда и стрелки одностороннего проезда
    const px=-w/2+0.5,pz=-d/2+ai+0.5;metal.box(0.09,2.3,0.09,px,0,pz);sign.box(0.7,0.7,0.06,px,2.2,pz-0.02);
    const wt=K.batch('line',0xffffff,{k:'pw'});wt.box(0.1,0.44,0.02,px+0.13,2.33,pz-0.06);wt.box(0.26,0.08,0.02,px+0.02,2.69,pz-0.06);wt.box(0.26,0.08,0.02,px+0.02,2.5,pz-0.06);wt.box(0.08,0.22,0.02,px-0.1,2.52,pz-0.06); // смотрит на улицу (−z)
    for(let x=-w/2+8;x<w/2-4;x+=13){line.box(2.2,0.01,0.12,x,0.06,-d/2+ai/2);line.box(0.8,0.01,0.12,x+0.8,0.06,-d/2+ai/2+0.27,0.75);line.box(0.8,0.01,0.12,x+0.8,0.06,-d/2+ai/2-0.27,-0.75);}}
}
/** Бульвар/аллея между рядами корпусов (24 м; бульвар района — 32 м). Без машин. */
function promenade(K,env,r){
  const {w,d}=r,rr=rng(hash(env.id||'prom')),ex=Math.max(0,d-24),h=d/2;
  const ints=crossings(env,r,K.all,['lane'],K.cat),P=pieces(w,ints,0);
  const tn=3.5+ex/2,ts=3+ex/2,sv=3.5,tr=1.5,al=8,bk=3;
  const zS0=-h+tn,zT1=zS0+sv,zA0=zT1+tr,zA1=zA0+al,zT2=zA1+tr,zB1=zT2+bk;
  const terr=K.tileMat('paving','#d9cfb4','#b5ab92',0,'tiles-sand'),alleyM=K.tileMat('paving','#d6cfc0','#aea799',0,'paving-grey'),
    serv=K.mat('paving',0x8e8f8a,{k:'serv',photo:['concrete-rough',{tint:0.3,normal:false}]}),grass=K.mat('grass',0x5a9a46,{m:{roughness:1},photo:'grass'}),
    bike=K.mat('paving',0xa8483a,{k:'bike',m:{roughness:0.95}}),plaza=K.tileMat('paving','#cdbf9f','#a99c7e',0,'tiles-sand');
  const trunk=K.batch('wood',0x6b4a2b),leaf=K.batch('leaf',0x3b7d3c,{m:{roughness:0.9}}),leaf2=K.batch('leaf',0x4f9448,{m:{roughness:0.9},k:'b'}),
    metal=K.batch('metal',0x3c4148,{m:{metalness:0.5}}),glow=K.batch('lamp',0xfff2c0,{m:{emissive:0xfff2c0,emissiveIntensity:0.7}}),
    wood=K.batch('wood',0x8a6a3f),line=K.batch('line',0xf2f2f2,{k:'ln'}),soil=K.batch('wood',0x4a3a2a,{k:'soil'}),
    bloomA=K.batch('leaf',0xd45a7a,{k:'bloomA'}),bloomB=K.batch('leaf',0xf2c230,{k:'bloomB'}),green=K.batch('leaf',0x3f8a42,{m:{roughness:0.9},k:'bush'}),
    stone=K.batch('wall-stone',0xb4b2aa,{m:{roughness:0.9},k:'curb',photo:['concrete-smooth',{tint:0.3}]}),
    kiosk=K.batch('wall-plaster',0xf1efe8),awn=K.batch('roof',0x2f7bb7,{k:'awn'}),awn2=K.batch('roof',0xc2492f,{k:'awn2'}),
    glass=K.batch('glass',0x6fb0d8,{m:{transparent:true,depthWrite:false,opacity:0.7}}),sunshade=K.batch('roof',0xe8d9b0,{k:'sun'});
  const strip=(m,a,b,z0,z1,y,tile)=>K.plane(m,b-a,z1-z0,(a+b)/2,y,(z0+z1)/2,tile);
  P.forEach(pc=>{const a=pc[0],b=pc[1],L=b-a,cx=(a+b)/2;
    strip(terr,a,b,-h,zS0,0.05,1);strip(serv,a,b,zS0,zT1,0.05);strip(grass,a,b,zT1,zA0,0.06);strip(alleyM,a,b,zA0,zA1,0.05,1);
    strip(grass,a,b,zA1,zT2,0.06);strip(bike,a,b,zT2,zB1,0.05);strip(terr,a,b,zB1,h,0.05,1);
    stone.box(L,0.1,0.15,cx,0,zA0-0.075);stone.box(L,0.1,0.15,cx,0,zA1+0.075);          // кромки аллеи
    for(let x=a+2;x<b-2;x+=3)line.box(1.4,0.01,0.1,x,0.06,(zT2+zB1)/2);                 // осевая велодорожки
    // два ряда деревьев ~12 м, фонари через 24 м
    for(let x=a+6,i=0;x<b-3;x+=12,i++){treeLow(trunk,i%2?leaf:leaf2,x,(zT1+zA0)/2,8+rr()*2,5+rr());treeLow(trunk,i%2?leaf2:leaf,x+6>b-3?x:x+6,(zA1+zT2)/2,8+rr()*2,5+rr());}
    for(let x=a+12;x<b-3;x+=24){lamp(metal,glow,x,(zT1+zA0)/2+0.4,5,0.9);lamp(metal,glow,x+12<b-3?x+12:x,(zA1+zT2)/2-0.4,5,-0.9);}
    // скамьи и урны вдоль аллеи
    for(let x=a+9,i=0;x<b-5;x+=24,i++){bench(wood,metal,x,zA0+0.55,0);bench(wood,metal,x+12,zA1-0.55,Math.PI);bin(metal,x+2.2,zA0+0.4);bin(metal,x+14.2,zA1-0.4);}
    // клумбы у фасада (север) и вдоль юга
    for(let x=a+10,i=0;x<b-8;x+=18,i++){[[-h+0.9,0],[h-0.9,1]].forEach(q=>{const z=q[0];
      stone.box(3,0.4,1.0,x+(q[1]?9:0),0.04,z);soil.box(2.8,0.06,0.84,x+(q[1]?9:0),0.44,z);
      for(let k=0;k<5;k++)((k+i)%2?bloomA:bloomB).ball(0.2,0.17,0.2,x+(q[1]?9:0)-1.1+k*0.55,0.62,z);green.ball(0.35,0.28,0.35,x+(q[1]?9:0),0.58,z);});}
    // киоски (север) и летние веранды кафе (юг): через ~60 м
    for(let x=a+20+(rr()*12);x<b-20;x+=60){
      kiosk.box(4,2.7,2.6,x,0.05,-h+2.2);awn.box(4.8,0.12,1.4,x,2.55,-h+3.7,0,0.12);glass.box(3.2,1.1,0.05,x,1.1,-h+3.52);
      const vx=x+30;if(vx<b-12){ // веранда: настил, ограждение, три стола с зонтами
        wood.box(10,0.14,3,vx,0.05,h-2.3);
        [-1,1].forEach(sd=>wood.box(10,0.8,0.05,vx,0.19,h-2.3+sd*1.45));wood.box(0.05,0.8,3,vx-5,0.19,h-2.3);wood.box(0.05,0.8,3,vx+5,0.19,h-2.3);
        [-3,0,3].forEach((o,k)=>{wood.box(0.9,0.05,0.9,vx+o,0.78,h-2.3);metal.cyl(0.05,0.6,vx+o,0.19,h-2.3,6);
          metal.cyl(0.04,2.0,vx+o+0.9,0.19,h-2.3,6);(k%2?sunshade:awn2).cone(1.5,0.35,vx+o+0.9,2.1,h-2.3,8);});}}
  });
  // площади на пересечениях с улицами: плитка во всю ширину, приподнятый переход улицы (7 м) с зеброй, скамьи и фонари
  ints.forEach(i=>{const a=i.a,b=i.b,L=b-a,cx=i.c;
    K.plane(plaza,L,d,cx,0.05,0,1);
    const asph=asphaltMat(K);K.plane(asph,7,d,cx,0.14,0);
    stone.box(0.15,0.12,d,cx-3.575,0.02,0);stone.box(0.15,0.12,d,cx+3.575,0.02,0);
    [[zA0+0.6,zA1-0.6],[zT2+0.4,zB1-0.4]].forEach(zz=>{for(let k=0;k<7;k++)line.box(0.5,0.012,Math.max(1,zz[1]-zz[0]),cx-3+k*1.0,0.15,(zz[0]+zz[1])/2);});
    for(let k=0;k<7;k++)line.box(0.5,0.012,2.6,cx-3+k*1.0,0.15,-h+2.0);
    [-1,1].forEach(sd=>{bench(wood,metal,cx+sd*7.5,zA0+0.55,0);bench(wood,metal,cx+sd*7.5,zA1-0.55,Math.PI);
      lamp(metal,glow,cx+sd*9,zA0-0.8,5,0.9);lamp(metal,glow,cx+sd*9,zA1+0.8,5,-0.9);
      const zp=-h+0.9+(sd>0?h*2-1.8:0);stone.box(3,0.4,1.0,cx+sd*7,0.04,zp);soil.box(2.8,0.06,0.84,cx+sd*7,0.44,zp);bloomA.ball(0.25,0.2,0.25,cx+sd*7,0.62,zp);});
  });
}

/* ---------- v1.7: упрощённый корпус соседних ЖК ---------- */
const MASS_GLASS={glass:0x9ad8f0,clinker:0xdfe9ec,stone:0xdfeaf0,brick:0xe7eef0,concrete:0xcfe3ea,acp:0xcfe3ea,granite:0xdfe9ec,plaster:0xdfeaf0};
const MASS_CORE={glass:0x3a4455,clinker:0x9a4a2f,stone:0xc9c1b2,brick:0xa9553c,concrete:0x9a9a92,acp:0x8a97a6,granite:0x6e6a66,plaster:0xd9cdb6};
let massTex=null;
function massTexture(T){
  if(massTex||typeof document==='undefined')return massTex;
  const c=document.createElement('canvas');c.width=128;c.height=128;const g=c.getContext('2d');   // один этаж × одна ось окон 3,6 м
  g.fillStyle='#f4f3f0';g.fillRect(0,0,128,128);
  g.fillStyle='#8aa4b8';g.fillRect(6,34,116,60);g.fillStyle='#a9c1d2';g.fillRect(6,34,116,16);   // остекление: ленточное окно
  g.fillStyle='#e9e8e4';[0,64].forEach(x=>g.fillRect(x+60,34,5,60));                              // импосты
  g.fillStyle='#d9d8d3';g.fillRect(0,112,128,16);                                                  // перекрытие
  const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;
  if(T.sRGBEncoding)t.encoding=T.sRGBEncoding;else if(T.SRGBColorSpace)t.colorSpace=T.SRGBColorSpace;
  return massTex=t;}
/** Корпуса соседних ЖК упрощённо: объёмы секций (по geometry: x0/x1, floorY), фасадный цвет и полосы окон текстурой, без балконов.
    list — корпуса контракта (residential, с geometry); результат — Group из ≤ 2 мешей (стены с текстурой и кровли) на ВСЕ корпуса.
    opts: {y0=0.2 — отметка земли, skipUnderground}. Позиция/поворот каждого корпуса уже учтены (мировые координаты). */
function massingMany(T,list,opts){
  opts=opts||{};const y0=opts.y0!=null?opts.y0:0.2,grp=new T.Group();grp.name='massing';
  const WP=[],WN=[],WU=[],WC=[],RP=[],RN=[],RC=[];
  list.forEach(b=>{
    const g=b.geometry;if(!g||!g.sections||b.kind&&b.kind!=='residential')return;
    const col=new T.Color(b.color!=null?b.color:(MASS_CORE[b.material]||0xc9c9c4));
    const a=(b.rot||0)*Math.PI/180,ca=Math.cos(a),sa=Math.sin(a),D=g.depth/2;
    const W=(lx,y,lz)=>[b.x+lx*ca+lz*sa,y0+y,b.z-lx*sa+lz*ca];
    g.sections.forEach(s=>{
      const fy=s.floorY||[0,s.height],n=s.floors||fy.length-1,H=s.height||fy[fy.length-1];
      const bays=Math.max(1,Math.round((s.x1-s.x0)/3.6));
      const face=(p0,p1,nx,nz,u1,len)=>{ // грань от p0 к p1 (низ), нормаль n, u от 0 до bays
        const A0=W(p0[0],0,p0[1]),B0=W(p1[0],0,p1[1]),A1=W(p0[0],H,p0[1]),B1=W(p1[0],H,p1[1]);
        const nn=[nx*ca+nz*sa,0,-nx*sa+nz*ca];
        const v=[[A0,0,0],[B0,u1,0],[B1,u1,n],[A0,0,0],[B1,u1,n],[A1,0,n]];
        v.forEach(q=>{WP.push(...q[0]);WN.push(...nn);WU.push(q[1],q[2]);WC.push(col.r,col.g,col.b);});};
      const x0=s.x0,x1=s.x1,L=x1-x0,nb=bays;
      face([x0,D],[x1,D],0,1,nb,L);face([x1,-D],[x0,-D],0,-1,nb,L);                       // длинные фасады
      const nd=Math.max(1,Math.round(g.depth/3.6));
      face([x1,D],[x1,-D],1,0,nd,g.depth);face([x0,-D],[x0,D],-1,0,nd,g.depth);           // торцы
      const T0=W(x0,H,-D),T1=W(x1,H,-D),T2=W(x1,H,D),T3=W(x0,H,D);                          // плоская кровля
      [[T0,T3,T2],[T0,T2,T1]].forEach(tr=>tr.forEach(p=>{RP.push(...p);RN.push(0,1,0);RC.push(col.r*0.62,col.g*0.62,col.b*0.62);}));
    });});
  const mk=(P,N,C,U,mat)=>{const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(P,3));geo.setAttribute('normal',new T.Float32BufferAttribute(N,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(C,3));if(U)geo.setAttribute('uv',new T.Float32BufferAttribute(U,2));
    const m=new T.Mesh(geo,mat);m.castShadow=false;m.receiveShadow=true;m.frustumCulled=true;return m;};
  if(WP.length){const wm=new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:0.8,map:massTexture(T)});wm.name='wall-massing';
    if(T.VertexColors!==undefined&&wm.vertexColors===true&&T.REVISION<125)wm.vertexColors=T.VertexColors;
    grp.add(mk(WP,WN,WC,WU,wm));}
  if(RP.length){const rm=new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:0.9});rm.name='roof-massing';grp.add(mk(RP,RN,RC,null,rm));}
  grp.userData.buildings=list.length;
  return grp;}
Z.massingMany=massingMany;
/** Один корпус упрощённо (объём по geometry, без балконов): Group с ≤ 2 мешами. */
Z.massing=(T,b,opts)=>massingMany(T,[b],opts);
Z.crossings=crossings;

/** Строит объект района. Возвращает THREE.Group: центр в начале координат, земля y=0, фасад в +z. */
function buildEnv(T,env,catalog,opts){
  opts=opts||{};const r=resolve(env,catalog),K=kit(T,env);K.all=opts.all||Z.context;K.cat=catalog;
  K.grp.name='env-'+(env.type||'obj');
  const b={clinic:(k,e,x)=>clinicLike(k,e,x,false),hospital:(k,e,x)=>clinicLike(k,e,x,true),school,kindergarten:kinder,shop,house,alley,park,lake_park:lakePark,playground,sports,guard,stop,fence:fenceObj,gate:gateObj,driveway:drivewayObj,ev_charger:evCharger,amphitheater,bbq,lounge,lane,promenade,guest_parking:guestParking}[env.type];
  if(env.type==='driveway')K.joins=drivewayJoins(env,r,opts.all||Z.context,catalog);
  if(b)b(K,env,r);
  K.flush();
  K.grp.userData.footprint={w:r.w,d:r.d};
  return K.grp;
}
Z.buildEnv=buildEnv;Z.drivewayJoins=drivewayJoins;
/** Список объектов района для стыков (проезды, ограждение): можно задать один раз вместо opts.all в каждом вызове buildEnv. */
Z.setContext=list=>{Z.context=list||null;};

/* ---------- машины ---------- */
function carList(cc,key){return(cc&&cc.use&&cc.use[key])||[];}
function pickModel(cc,key,r,fallback){const l=carList(cc,key);return l.length?l[Math.floor(r()*l.length)]:fallback;}
function toWorld(env,x,z){const a=(env.rot||0)*Math.PI/180,c=Math.cos(a),s=Math.sin(a);return[env.x+x*c+z*s,env.z-x*s+z*c];}
/** Машины у объектов: [{model, x, z, rot}] в мировых координатах; rot — поворот вокруг Y в градусах (нос модели в +Z при rot=0). */
function envCars(env,catalog,carCatalog){
  const r=resolve(env,catalog),rr=rng(hash(env.id||env.type)),out=[];
  const add=(model,lx,lz,yaw)=>{if(!model)return;const p=toWorld(env,lx,lz);out.push({model,x:Math.round(p[0]*100)/100,z:Math.round(p[1]*100)/100,rot:((env.rot||0)+(yaw||0))});};
  const front=r.d/2;
  if(env.type==='clinic'){add('ambulance',-r.w/2+20,front-3.2,0);}
  else if(env.type==='hospital'){const cx=r.w/2-13;add('ambulance',cx-3,front-3.2,0);add('ambulance',cx+4,front-3.2,0);add(rr()<0.5?'police':'sedan',-20,front-3.0,0);}
  else if(env.type==='shop'){
    add('delivery',r.w/2-2.2,-r.d/2+7,0);
    const pz=front-2.65,n=Math.floor((r.w-6)/2.5),slots=[];for(let i=0;i<n;i++)slots.push(i);
    slots.forEach(i=>{if(rr()<0.38)add(pickModel(carCatalog,'parked',rr,'sedan'),-2-(r.w-4)/2+1+i*2.5+0.0,pz,180);});
  }else if(env.type==='lane'){ // машины в парковочных карманах (места 6 × 2,5 м), не на пересечениях с аллеями
    const ints=crossings(env,r,Z.context,['promenade'],catalog);
    [-1,1].forEach(sd=>{for(let x=-r.w/2+0.5;x+6<=r.w/2-0.5;x+=6){const cx=x+3;if(ints.some(i=>cx>i.a-3.5&&cx<i.b+3.5))continue;
      if(rr()<0.45)add(pickModel(carCatalog,'parked',rr,'sedan'),cx+(rr()-0.5)*0.5,sd*4.75,sd<0?-90:90);}});
  }else if(env.type==='guest_parking'){ // часть мест занята (первые два — МГН, свободны)
    const ang=r.d<ANGLED,n=Z.guestSpots(env,catalog),pz=r.d/2-2.65;
    for(let i=2;i<n;i++)if(rr()<0.55)add(pickModel(carCatalog,'parked',rr,'sedan'),ang?-r.w/2+SHIFT/2+(i+0.5)*2.9:-r.w/2+1.25+i*2.5,ang?r.d/2-2.75:pz,ang?Math.atan2(SHIFT,r.d-AI)*180/Math.PI:180);
  }else if(env.type==='school'){add('van',-8,front-4,0);}
  else if(env.type==='kindergarten'){add('sedan',-26,front-3.2,0);add('suv',-20,front-3.2,0);}
  return out;
}
/** Машины у бордюров улиц: streets — [{x0,x1,z0,z1,dir:'x'|'z'}] (проезжая часть). Детерминированно от seed; без наложений,
    не на перекрёстках, переходах и остановках. opts: {max=70, density=0.4, avoid=[{x,z,r}]}. Результат: [{model, x, z, rot}]. */
function streetCars(streets,seed,carCatalog,opts){
  opts=opts||{};const rr=rng(hash(String(seed))),max=opts.max||70,dens=opts.density==null?0.4:opts.density,avoid=opts.avoid||[],out=[],margin=14;
  const lens={};const lenOf=m=>{const c=carCatalog&&carCatalog.models&&carCatalog.models[m];return c&&c.real?c.real.l:4.5;};
  const widthOf=m=>{const c=carCatalog&&carCatalog.models&&carCatalog.models[m];return c&&c.real?c.real.w:1.8;};
  const crossRect=(a,b)=>a!==b&&a.dir!==b.dir;
  streets.forEach((s,si)=>{
    const L=s.dir==='x'?s.x1-s.x0:s.z1-s.z0,W=s.dir==='x'?s.z1-s.z0:s.x1-s.x0;
    [-1,1].forEach(side=>{ // side=-1 — первая кромка (меньшая координата поперёк), 1 — вторая
      let t=6+rr()*6;
      while(t<L-6&&out.length<max){
        const model=pickModel(carCatalog,'street',rr,'sedan'),len=lenOf(model),wd=widthOf(model);
        const along=t+len/2,across=side<0?wd/2+0.45:W-wd/2-0.45;
        let x,z,yaw;
        if(s.dir==='x'){x=s.x0+along;z=s.z0+across;yaw=side<0?-90:90;} // справа по ходу: на южной кромке едем +x
        else{x=s.x0+across;z=s.z0+along;yaw=side<0?0:180;}
        const cross=streets.some((o,oi)=>oi!==si&&crossRect(s,o)&&(s.dir==='x'?(x>o.x0-margin&&x<o.x1+margin):(z>o.z0-margin&&z<o.z1+margin)));
        const near=avoid.some(a=>Math.hypot(a.x-x,a.z-z)<(a.r||12));
        if(!cross&&!near&&rr()<dens)out.push({model,x:Math.round(x*100)/100,z:Math.round(z*100)/100,rot:yaw});
        t+=len+1.2+rr()*(rr()<0.5?2:9);
      }});});
  return out;
}
Z.envCars=envCars;Z.streetCars=streetCars;Z.hash=hash;Z.rng=rng;
})(typeof globalThis!=='undefined'?globalThis:typeof window!=='undefined'?window:this);
