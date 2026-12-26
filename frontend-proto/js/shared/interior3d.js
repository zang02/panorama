/* shared/interior3d.js — 3D-вид квартиры в разрезе («кукольный домик»): стены в полную высоту с тёмным срезом сверху,
   комнаты, пол, двери, окна, сантехника, мебель. Строится автоматически по планировке квартиры (контракт 1.2: plan, facade, side, ceiling)
   и отделке (rough / whitebox / turnkey). Обычный скрипт на three.js (r13x), без import/export: регистрирует ZHK3D.interior.

   API
     ZHK3D.interior.build(unit, building, finish, {furniture, labels}) → THREE.Group   (центр квартиры — в начале координат, пол на y=0)
     ZHK3D.interior.dispose(group)                  — освобождает геометрии и материалы группы (процедурные текстуры — в кэше, см. disposeCache)
     ZHK3D.interior.layout(unit, building)          — раскладка без three.js: {W, Dp, H, rooms, windows, doors, entrance} (для тестов и 2D)
     ZHK3D.interior.finishesOf(unit)                — отделки, в которых продаётся квартира: ключи Unit.finishPrices в порядке каталога
     ZHK3D.interior.viewer(container, opts)         — готовое окно просмотра: рендерер, изометрическая камера, повороты, dispose
     ZHK3D.interior.configure({materials, furniture}) — подмена таблиц материалов и мебели (архивы CC0 ambientCG / Kenney — позже)
     ZHK3D.interior.MATERIALS / FURNITURE           — таблицы: материалы и мебель описаны в одном месте, ниже
   Система координат модели: вход сверху (z=0), фасад снизу (z=Dp), x — вдоль фасада; у квартир с двором (side=back) план повёрнут на 180°. */
(function(root){
'use strict';
const Z=root.ZHK3D=root.ZHK3D||{};
const T=()=>root.THREE;
const RL=()=>Z.roomLayout;
const WALL_OUT=0.3,WALL_IN=0.1,SLAB=0.25,DOOR_W=0.9,DOOR_H=2.05;
const FINISHES=['rough','whitebox','turnkey'];

/* ------------------------------------------------------------------------------------------------------------------
   ТАБЛИЦА МАТЕРИАЛОВ. Ключ → {color, map (CC0-текстура из interior-assets.js), tex (процедурная canvas — запасная, если файла нет), tile (метров на повтор), rough, metal}.
   color — итоговый средний цвет: фото-текстура приводится к нему; natural:true — оставить родной цвет текстуры. Новая текстура — в tools/gen_interior_assets.py.
   ------------------------------------------------------------------------------------------------------------------ */
const MATERIALS={
  cut:{color:'#23252b',rough:0.9},                                   // срез стены сверху
  outer:{color:'#d9dade',map:'plaster',tex:'plaster',tile:[2.4,2.4],rough:0.95},        // наружная грань стен
  slab:{color:'#8c8d90',tex:'concrete',tile:[2,2],rough:1},           // плита перекрытия под квартирой
  wall:{
    rough:{color:'#b3b2ad',map:'concrete',tex:'concrete',tile:[2.4,2.4],rough:1},          // черновая: бетон
    roughIn:{color:'#cbc9c1',tex:'blocks',tile:[1.2,1.2],rough:1},      // перегородки из блоков
    whitebox:{color:'#efeee9',map:'plaster',tex:'plaster',tile:[2.4,2.4],rough:0.95},     // предчистовая: штукатурка
    turnkey:{                                                           // чистовая: окрашенные стены по комнатам
      default:{color:'#ece8df',map:'plaster',tex:'plaster',tile:[2.4,2.4],rough:0.9},
      'Гостиная':{color:'#e8dfcf',map:'plaster',tex:'plaster',tile:[2.4,2.4],rough:0.9},
      'Столовая':{color:'#e8dfcf',map:'plaster',tex:'plaster',tile:[2.4,2.4],rough:0.9},
      'Спальня':{color:'#dfe3e8',map:'plaster',tex:'plaster',tile:[2.4,2.4],rough:0.9},
      'Мастер-спальня':{color:'#e3dde4',map:'plaster',tex:'plaster',tile:[2.4,2.4],rough:0.9},
      'Кухня-гостиная':{color:'#e8dfcf',map:'plaster',tex:'plaster',tile:[2.4,2.4],rough:0.9},
      'Кухня':{color:'#efe6cf',map:'plaster',tex:'plaster',tile:[2.4,2.4],rough:0.9},
      'Прихожая':{color:'#e6e2da',map:'plaster',tex:'plaster',tile:[2.4,2.4],rough:0.9},
      'Коридор':{color:'#e6e2da',map:'plaster',tex:'plaster',tile:[2.4,2.4],rough:0.9},
      'Холл':{color:'#e6e2da',map:'plaster',tex:'plaster',tile:[2.4,2.4],rough:0.9},
      'С/у':{color:'#c9dce0',map:'tiles',tex:'tile',tint:'#cfe3e8',tile:[1.2,1.2],rough:0.35}}
  },
  floor:{
    rough:{color:'#8f8e8a',map:'concrete',tex:'screed',tile:[2,2],rough:1},
    whitebox:{color:'#bdbab3',map:'concrete',tex:'screed',tile:[2.4,2.4],rough:0.95},
    wet:{color:'#6f9aa3',tex:'plain',tile:[2,2],rough:0.4},             // гидроизоляция санузла (предчистовая)
    laminate:{color:'#c19f78',map:'laminate',tex:'laminate',tile:[2.6,2.6],rough:0.55},
    tile:{color:'#b9b3a8',map:'tiles',tex:'tile',tint:'#cfcac2',tile:[1.2,1.2],rough:0.3},  // керамогранит: санузел и прихожая
    tileDark:{color:'#8f8c86',map:'tiles',tex:'tile',tint:'#8f8c86',tile:[2.4,2.4],rough:0.3}
  },
  door:{color:'#9a6a3c',rough:0.6},
  doorEntrance:{color:'#4a4d55',rough:0.5,metal:0.4},
  frame:{color:'#f6f6f4',rough:0.5},
  glass:{color:'#cfe8f7',rough:0.05,opacity:0.5},
  sill:{color:'#f1f0ec',rough:0.6},
  radiator:{color:'#fbfbfa',rough:0.4},
  socket:{color:'#3b3d42',rough:0.7},
  hydro:{color:'#4e8c9b',rough:0.5},
  porcelain:{color:'#fbfbfb',rough:0.2},
  chrome:{color:'#c9ccd1',rough:0.2,metal:0.8},
  lamp:{color:'#ffe9b8',emissive:'#ffcf75',rough:0.4}
};
/* Мебель: ключ → {build(THREE, mats, w, d) → Group, size:[ширина, глубина], tall}. Начало — центр основания, «лицо» — к +z. */
const PALETTE={wood:'#a8774a',woodDark:'#6f4a2c',white:'#f2f0ea',grey:'#7d828a',greyDark:'#3b3e44',blue:'#4f7f96',teal:'#2f7f86',cream:'#e7dcc6',
  green:'#4f8a52',orange:'#e08a3c',red:'#b5483d',black:'#222428',kitchen:'#d9c7a3',counter:'#f2f2f0'};

/* ------------------------------------------------------------------------------------------------------------------
   Процедурные текстуры (canvas) — кэш на модуль; детерминированный шум.
   ------------------------------------------------------------------------------------------------------------------ */
const texCache=new Map();
function rng(seed){let s=seed>>>0||1;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};}
function mixHex(c,k){const n=parseInt(c.slice(1),16),r=Math.max(0,Math.min(255,((n>>16)&255)*k)),g=Math.max(0,Math.min(255,((n>>8)&255)*k)),b=Math.max(0,Math.min(255,(n&255)*k));return `rgb(${r|0},${g|0},${b|0})`;}
function drawTex(kind,color,tint){
  if(typeof document==='undefined')return null;
  const S=256,c=document.createElement('canvas');c.width=c.height=S;const x=c.getContext('2d'),R=rng(kind.length*977+7);
  x.fillStyle=color;x.fillRect(0,0,S,S);
  const speck=(n,a,sz)=>{for(let i=0;i<n;i++){const k=R();x.fillStyle=k<0.5?`rgba(0,0,0,${a*R()})`:`rgba(255,255,255,${a*R()})`;x.fillRect(R()*S,R()*S,sz,sz);}};
  if(kind==='concrete'){speck(2600,0.18,2);x.strokeStyle='rgba(0,0,0,.12)';x.lineWidth=1;x.beginPath();x.moveTo(0,S/2);x.lineTo(S,S/2);x.moveTo(S/2,0);x.lineTo(S/2,S);x.stroke();
    for(let i=0;i<5;i++){x.fillStyle=`rgba(0,0,0,${0.03+R()*0.05})`;x.beginPath();x.ellipse(R()*S,R()*S,20+R()*30,10+R()*20,R()*3,0,7);x.fill();}}
  else if(kind==='blocks'){speck(1200,0.12,2);x.strokeStyle='rgba(60,55,45,.35)';x.lineWidth=2;for(let r=0;r<4;r++){const y=r*S/4;x.beginPath();x.moveTo(0,y);x.lineTo(S,y);x.stroke();const o=(r%2)*S/4;for(let k=0;k<3;k++){x.beginPath();x.moveTo(o+k*S/2,y);x.lineTo(o+k*S/2,y+S/4);x.stroke();}}}
  else if(kind==='plaster'){speck(1800,0.045,2);}
  else if(kind==='screed'){speck(2200,0.13,2);x.strokeStyle='rgba(0,0,0,.18)';x.lineWidth=1.2;x.beginPath();x.moveTo(30,200);x.lineTo(80,170);x.lineTo(120,180);x.moveTo(170,40);x.lineTo(190,90);x.stroke();}
  else if(kind==='laminate'){ // доски 0.19 × 1.2 м в тайле 1.2 м: 6 рядов
    const rows=6,h=S/rows;for(let r=0;r<rows;r++){const off=(r*0.37%1)*S;for(let k=-1;k<2;k++){const x0=off+k*S;x.fillStyle=mixHex(color,0.88+R()*0.22);x.fillRect(x0,r*h,S,h);
      x.fillStyle='rgba(60,30,10,.09)';for(let g=0;g<4;g++)x.fillRect(x0,r*h+R()*h,S,1);}
      x.fillStyle='rgba(50,25,8,.55)';x.fillRect(0,r*h,S,1.2);x.fillRect(off%S,r*h,1.2,h);if(off>0)x.fillRect((off-S)%S+S,r*h,1.2,h);}}
  else if(kind==='tile'){ // плитка 0.6 м: 2×2 в тайле 1.2 м
    const n=2,s=S/n;for(let i=0;i<n;i++)for(let j=0;j<n;j++){x.fillStyle=mixHex(tint||color,0.94+R()*0.1);x.fillRect(i*s,j*s,s,s);}
    x.strokeStyle='rgba(70,70,70,.55)';x.lineWidth=2.4;for(let i=0;i<=n;i++){x.beginPath();x.moveTo(i*s,0);x.lineTo(i*s,S);x.moveTo(0,i*s);x.lineTo(S,i*s);x.stroke();}}
  else speck(400,0.03,2);
  const t=new (T().CanvasTexture)(c);t.wrapS=t.wrapT=T().RepeatWrapping;t.anisotropy=4;return srgbTex(t);
}
function texFor(spec){
  if(!spec.tex||spec.tex==='plain')return null;
  const key=spec.tex+'|'+spec.color+'|'+(spec.tint||'');
  if(!texCache.has(key))texCache.set(key,drawTex(spec.tex,spec.color,spec.tint));
  return texCache.get(key);
}
/** Освободить кэш процедурных текстур (вызывается при закрытии окна просмотра). */
const REV=()=>parseInt(T().REVISION,10)||0,MODERN=()=>REV()>=152;
function srgbTex(t){if(MODERN())t.colorSpace='srgb';else t.encoding=T().sRGBEncoding;return t;}
/** Цвет #hex в линейном пространстве при любой версии three. */
function lin(hex){const c=new (T().Color)(hex);if(!MODERN())c.convertSRGBToLinear();return c;}
const imgWait=new Set();
/** Фото-текстура из ZHK3D.interiorAssets; картинка встроена (data:), декодируется асинхронно — onReady перерисует кадр. */
function photoTex(name){
  const A=Z.interiorAssets&&Z.interiorAssets.textures[name];if(!A||typeof Image==='undefined')return null;
  const key='photo|'+name;if(texCache.has(key))return texCache.get(key);
  const t=srgbTex(new (T().Texture)());t.wrapS=t.wrapT=T().RepeatWrapping;t.anisotropy=8;texCache.set(key,t);
  const done=()=>{t.image=A.img;t.needsUpdate=true;imgWait.forEach(f=>f());};
  if(A.img&&A.img.complete)done();
  else{if(!A.img){A.img=new Image();A.img.src=A.src;}A.img.addEventListener('load',done,{once:true});}
  return t;
}
function disposeCache(){texCache.forEach(t=>t&&t.dispose&&t.dispose());texCache.clear();}

/* ------------------------------------------------------------------------------------------------------------------
   Раскладка (без three.js)
   ------------------------------------------------------------------------------------------------------------------ */
const EPS=1e-6,r2=n=>Math.round(n*100)/100;
function finishesOf(u){
  const keys=u&&u.finishPrices?Object.keys(u.finishPrices):[];
  const order=(Z.finishOrder||FINISHES);
  return order.filter(k=>keys.includes(k)).concat(keys.filter(k=>!order.includes(k)));
}
/** Раскладка: {W, Dp, H, rot, commercial, rooms[{id,name,x0,z0,x1,z1,w,d,area,wet}], windows[{wall,a,b}], doors[{a,b,wall,c,w,kind}], entrance{wall,c}} */
/** Раскладка для отделки: в черновой перегородок нет — одно помещение внутри несущих стен. */
function layout(u0,b,finish){
  const rl=RL(),u=rl.canon(u0); // квартира с окнами только на торец (угловая секция) — повёрнутая в обычную
  let W,Dp,x0=0,z0=0;
  if(u.plan&&u.plan.length>=3){const xs=u.plan.map(p=>p[0]),zs=u.plan.map(p=>p[1]);x0=Math.min(...xs);z0=Math.min(...zs);W=Math.max(...xs)-x0;Dp=Math.max(...zs)-z0;}
  else{Dp=u.category==='commercial'?9:7.2;W=Math.max(4,(u.area||40)/Dp);}
  const H=u.ceiling||(b&&b.ceiling)||2.7,through=u.side==='through'||Dp>10,rot=u.side==='back'&&!through,commercial=u.category==='commercial';
  const open=finish==='rough'&&!commercial,raw=commercial?[[0,0,W,Dp,'Торговый зал']]:rl.roomsFor(u,W,Dp);
  const k=(u.area||W*Dp)/(W*Dp);
  const rooms=raw.map(([a,bb,c,d,n],i)=>({id:i,name:n,x0:a,z0:bb,x1:c,z1:d,w:c-a,d:d-bb,area:r2((c-a)*(d-bb)*k),wet:n==='С/у'}));
  // окна: по фасадным участкам (как метки на 2D-плане), перенос в систему модели
  const windows=[];
  const spans=(u.facade&&u.facade.length)?u.facade:[{side:'front',from:x0,to:x0+W}];
  spans.forEach(f=>{
    let wall,a,bb,lo,hi;
    if(f.side==='front'||f.side==='back'){
      const flip=rot&&f.side==='back';wall=f.side==='back'&&!rot?'z0':'z1';lo=f.from-x0;hi=f.to-x0;
      if(flip){const t=lo;lo=W-hi;hi=W-t;}
      (commercial?rl.winMarks(lo,hi):rl.windowsFor(raw,wall==='z0'?0:Dp,lo,hi)).forEach(([p,q])=>windows.push({wall,a:p,b:q}));
    }else{
      const isStart=f.side==='start';wall=(isStart!==rot)?'x0':'x1';lo=f.from-z0;hi=f.to-z0;
      if(rot){const t=lo;lo=Dp-hi;hi=Dp-t;}
      rl.winMarks(lo,hi).forEach(([p,q])=>windows.push({wall,a:p,b:q}));
    }
  });
  const L={mirror:!!raw.mirror,W,Dp,H,rot,through,commercial,rooms,windows,doors:[],entrance:null,x0,z0};
  doorsOf(L);clipWindows(L);terraceOf(L,u);
  if(open){L.rooms=[{id:0,name:'Без перегородок',x0:0,z0:0,x1:W,z1:Dp,w:W,d:Dp,area:r2(u.area||W*Dp),wet:false}];L.edges=[];L.doors=[];L.open=true;L.stair=null;}
  return L;
}
/** Терраса (Unit.terrace): выход из комнаты (окно становится дверью) и сдвиг боксов террасы в систему модели. */
function terraceOf(L,u){
  const t=u.terrace;L.terrace=null;L.stair=null;if(!t||!Z.terraces)return;
  const tw=u.side==='through'?'z1':'z1',score=w=>{const r=L.rooms.find(q=>q.z1>L.Dp-EPS&&(w.a+w.b)/2>q.x0&&(w.a+w.b)/2<q.x1);return (r&&/Гостиная|Студия/.test(r.name)?10:0)+(w.b-w.a);};
  if(t.kind!=='roof'){const ws=L.windows.filter(w=>w.wall===tw).sort((p,q)=>score(q)-score(p));if(ws[0])ws[0].door=true;}
  else{const r=L.rooms.find(q=>/Гостиная|Студия/.test(q.name))||L.rooms[0];L.stair={room:r.id,x:r.x0+0.72,z:r.z0+0.72,r:0.62};}
  L.terrace={t,name:Z.terraces.nameOf(t),area:t.area,far:t.kind==='roof'};
}
/** Общие стены комнат: {a,b,axis:'x'|'z' (направление стены), fixed, from, to}. */
function edgesOf(rooms){
  const out=[];
  for(let i=0;i<rooms.length;i++)for(let j=i+1;j<rooms.length;j++){
    const A=rooms[i],B=rooms[j];
    for(const [P,Q] of [[A,B],[B,A]]){
      if(Math.abs(P.x1-Q.x0)<EPS){const from=Math.max(P.z0,Q.z0),to=Math.min(P.z1,Q.z1);if(to-from>EPS)out.push({a:P,b:Q,axis:'z',fixed:P.x1,from,to});}
      if(Math.abs(P.z1-Q.z0)<EPS){const from=Math.max(P.x0,Q.x0),to=Math.min(P.x1,Q.x1);if(to-from>EPS)out.push({a:P,b:Q,axis:'x',fixed:P.z1,from,to});}
    }
  }
  return out;
}
const isHall=r=>r.name==='Прихожая'||r.name==='Холл'||r.name==='Коридор';
function doorsOf(L){
  const rooms=L.rooms,raw=rooms.map(r=>[r.x0,r.z0,r.x1,r.z1,r.name]);L.edges=edgesOf(rooms);raw.mirror=L.mirror;
  if(L.commercial){L.entrance={wall:'z1',c:L.W/2,w:1.6,glass:true};return;}
  const en=RL().entranceFor(raw)||{wall:'z0',c:L.W/2};L.entrance={wall:en.wall,c:en.c,w:DOOR_W};
  // двери — из коридора/прихожей (js/shared/roomlayout.js); прихожая с коридором — одно помещение без стены
  RL().doorsFor(raw).forEach(d=>{
    if(d.open)L.edges=L.edges.filter(e=>!((e.a.id===d.a&&e.b.id===d.b)||(e.a.id===d.b&&e.b.id===d.a)));
    else L.doors.push({a:d.a,b:d.b,axis:d.axis,fixed:d.fixed,c:d.c,w:d.w,kind:'door'});
  });
}
/** Окна не должны попадать на перегородки, упирающиеся в наружную стену: сдвигаем/режем по большему куску. */
function clipWindows(L){
  const parts={z0:[],z1:[],x0:[],x1:[]};
  L.edges.forEach(e=>{
    if(e.axis==='z'){ // стена вдоль z на x=fixed упирается в z=0 и z=Dp
      if(e.from<EPS)parts.z0.push(e.fixed);if(e.to>L.Dp-EPS)parts.z1.push(e.fixed);}
    else{if(e.from<EPS)parts.x0.push(e.fixed);if(e.to>L.W-EPS)parts.x1.push(e.fixed);}
  });
  const out=[];
  L.windows.forEach(w=>{
    let segs=[[w.a,w.b]];
    parts[w.wall].forEach(p=>{
      const next=[];
      segs.forEach(([a,b])=>{
        if(p>a-0.25&&p<b+0.25){const l=[a,p-0.25],r=[p+0.25,b];[l,r].forEach(s=>{if(s[1]-s[0]>=0.8)next.push(s);});}
        else next.push([a,b]);
      });
      segs=next;
    });
    segs.forEach(([a,b])=>out.push({wall:w.wall,a,b}));
  });
  // вход не должен пересекаться с окном
  const en=L.entrance;
  L.windows=out.filter(w=>!(en&&en.wall===w.wall&&en.c+en.w/2>w.a&&en.c-en.w/2<w.b));
}

/* ------------------------------------------------------------------------------------------------------------------
   Сборка геометрии
   ------------------------------------------------------------------------------------------------------------------ */
function makeCtx(finish,furniture,labels){
  const THREE=T(),mats=new Map(),geos=[];
  const ctx={THREE,finish,furniture,labels,geos,mats,
    mat(spec,tag){
      const key=(tag||'')+JSON.stringify(spec);
      if(mats.has(key))return mats.get(key);
      const o={color:lin(spec.color),roughness:spec.rough==null?0.8:spec.rough,metalness:spec.metal||0};
      if(spec.emissive){o.emissive=lin(spec.emissive);o.emissiveIntensity=0.8;}
      if(spec.opacity!=null){o.transparent=true;o.opacity=spec.opacity;o.depthWrite=false;o.side=THREE.DoubleSide;}
      const m=new THREE.MeshStandardMaterial(o);
      const ph=spec.map&&photoTex(spec.map),t=ph||texFor(spec);
      if(t){m.map=t;m.color.setRGB(1,1,1);} // процедурная текстура уже нарисована нужным цветом
      if(ph&&!spec.natural){const c=lin(spec.color),v=Z.interiorAssets.textures[spec.map].avg;m.color.r=c.r/v[0];m.color.g=c.g/v[1];m.color.b=c.b/v[2];}
      m.userData.tile=spec.tile||[1,1];
      mats.set(key,m);return m;
    },
    solid(color,rough,metal){return ctx.mat({color,rough:rough==null?0.7:rough,metal:metal||0},'s');}
  };
  return ctx;
}
/** Параллелепипед с UV в метрах: mats — один материал или массив [px,nx,py,ny,pz,nz]. pos — центр основания. */
function box(ctx,w,h,d,mats,x,y,z,parent,shadow){
  const THREE=ctx.THREE,geo=new THREE.BoxGeometry(w,h,d),arr=Array.isArray(mats)?mats:[mats,mats,mats,mats,mats,mats];
  const uv=geo.attributes.uv,sz=[[d,h],[d,h],[w,d],[w,d],[w,h],[w,h]];
  for(let f=0;f<6;f++){const tile=arr[f].userData.tile||[1,1];for(let v=0;v<4;v++){const i=f*4+v;uv.setXY(i,uv.getX(i)*sz[f][0]/tile[0],uv.getY(i)*sz[f][1]/tile[1]);}}
  const m=new THREE.Mesh(geo,Array.isArray(mats)?arr:mats);
  m.position.set(x,y+h/2,z);m.castShadow=shadow!==false;m.receiveShadow=true;ctx.geos.push(geo);
  if(parent)parent.add(m);return m;
}
function cylinder(ctx,r,h,mat,x,y,z,parent,seg){
  const THREE=ctx.THREE,geo=new THREE.CylinderGeometry(r,r,h,seg||14),m=new THREE.Mesh(geo,mat);
  m.position.set(x,y+h/2,z);m.castShadow=true;m.receiveShadow=true;ctx.geos.push(geo);if(parent)parent.add(m);return m;
}

function wallSpecs(ctx,L){
  const MA=ctx.finish;
  const roomWall=(room,partition)=>{
    if(!room)return MATERIALS.outer;
    if(MA==='rough')return partition?MATERIALS.wall.roughIn:MATERIALS.wall.rough;
    if(MA==='whitebox')return MATERIALS.wall.whitebox;
    const t=MATERIALS.wall.turnkey;return t[room.name]||t.default;
  };
  return roomWall;
}
function roomAt(L,x,z){return L.rooms.find(r=>x>r.x0-EPS&&x<r.x1+EPS&&z>r.z0-EPS&&z<r.z1+EPS)||null;}

/** Стена вдоль оси axis ('x' — вдоль x при z=fixed, 'z' — вдоль z при x=fixed) от from до to, толщиной t; проёмы {a,b,y0,y1}. */
function wall(ctx,parent,L,axis,fixed,from,to,t,H,openings,faceA,faceB,cutMat,endMat){
  const segs=[];let cur=from;
  openings.sort((p,q)=>p.a-q.a).forEach(o=>{if(o.a>cur+EPS)segs.push([cur,o.a,0,H]);if(o.y0>EPS)segs.push([o.a,o.b,0,o.y0]);if(o.y1<H-EPS)segs.push([o.a,o.b,o.y1,H]);cur=Math.max(cur,o.b);});
  if(to>cur+EPS)segs.push([cur,to,0,H]);
  segs.forEach(([a,b,y0,y1])=>{
    const len=b-a,h=y1-y0,mid=(a+b)/2,top=y1<H-EPS?endMat:cutMat; // тёмный срез — только на полной высоте стены
    if(axis==='x'){ // грань +z — faceA, −z — faceB
      box(ctx,len,h,t,[endMat,endMat,top,endMat,faceA,faceB],mid,y0,fixed,parent);
    }else{ // грань +x — faceA, −x — faceB
      box(ctx,t,h,len,[faceA,faceB,top,endMat,endMat,endMat],fixed,y0,mid,parent);
    }
  });
}

function build(u,b,finish,opts){
  const THREE=T();opts=opts||{};
  finish=FINISHES.includes(finish)?finish:'turnkey';
  const L=layout(u,b,finish),{W,Dp,H}=L;
  const ctx=makeCtx(finish,!!opts.furniture,opts.labels!==false);
  const g=new THREE.Group();g.name='interior';
  const inner=new THREE.Group();const ext=L.terrace?L.terrace.t.depth+WALL_OUT+(L.terrace.far?0.9:0):0;inner.position.set(-W/2,0,-(Dp+ext)/2);g.add(inner);
  const M=k=>ctx.mat(k),cut=M(MATERIALS.cut),outer=M(MATERIALS.outer),roomWall=wallSpecs(ctx,L);
  const wm=(room,part)=>M(roomWall(room,part));
  const slabMat=M(MATERIALS.slab);

  // плита перекрытия
  box(ctx,W+2*WALL_OUT,SLAB,Dp+2*WALL_OUT,[outer,outer,slabMat,slabMat,outer,outer],W/2,-SLAB,Dp/2,inner);
  // полы комнат
  L.rooms.forEach(r=>{
    let spec;
    if(finish==='rough')spec=MATERIALS.floor.rough;
    else if(finish==='whitebox')spec=r.wet?MATERIALS.floor.wet:MATERIALS.floor.whitebox;
    else if(L.commercial)spec=MATERIALS.floor.tile;
    else spec=(r.wet||isHall(r))?(r.wet?MATERIALS.floor.tile:MATERIALS.floor.tileDark):MATERIALS.floor.laminate;
    const fm=M(spec);
    box(ctx,r.w,0.04,r.d,[fm,fm,fm,fm,fm,fm],(r.x0+r.x1)/2,0,(r.z0+r.z1)/2,inner,false).userData.floor=r.name;
  });

  // проёмы по стенам
  const openings={z0:[],z1:[],x0:[],x1:[]};
  const winTop=H-0.4,winSill=L.commercial?0.15:0.8;
  const sillOf=w=>w.door?0.05:winSill,topOf=w=>w.door?Math.min(winTop,2.5):winTop;
  L.windows.forEach(w=>openings[w.wall].push({a:w.a,b:w.b,y0:sillOf(w),y1:topOf(w),win:true}));
  const en=L.entrance;
  if(en)openings[en.wall].push({a:en.c-en.w/2,b:en.c+en.w/2,y0:0,y1:L.commercial?Math.min(H-0.3,2.6):DOOR_H,door:true});

  // наружные стены: толщина 0.3, снаружи — фасадная штукатурка, внутри — по комнате
  const outerWall=(name)=>{
    const o=openings[name];let axis,fixed,from,to,faceA,faceB;
    if(name==='z0'||name==='z1'){
      axis='x';from=-WALL_OUT;to=W+WALL_OUT;
      if(name==='z0'){fixed=-WALL_OUT/2;faceA=null;faceB=outer;}else{fixed=Dp+WALL_OUT/2;faceA=outer;faceB=null;}
    }else{
      axis='z';from=-WALL_OUT;to=Dp+WALL_OUT;
      if(name==='x0'){fixed=-WALL_OUT/2;faceA=null;faceB=outer;}else{fixed=W+WALL_OUT/2;faceA=outer;faceB=null;}
    }
    // внутренняя грань зависит от комнаты — режем стену на куски по комнатам
    const rs=L.rooms.filter(r=>name==='z0'?r.z0<EPS:name==='z1'?r.z1>Dp-EPS:name==='x0'?r.x0<EPS:r.x1>W-EPS);
    const lo=a=>a;const pieces=[];
    rs.forEach(r=>{const a=axis==='x'?r.x0:r.z0,bb=axis==='x'?r.x1:r.z1;pieces.push({a:a<EPS?from:a,b:bb>(axis==='x'?W:Dp)-EPS?to:bb,room:r});});
    pieces.forEach(p=>{
      const inM=wm(p.room,false),fa=faceA||inM,fb=faceB||inM;
      const os=o.filter(q=>q.b>p.a+EPS&&q.a<p.b-EPS).map(q=>({a:Math.max(q.a,p.a),b:Math.min(q.b,p.b),y0:q.y0,y1:q.y1}));
      wall(ctx,inner,L,axis,fixed,lo(p.a),p.b,WALL_OUT,H,os,fa,fb,cut,outer);
    });
  };
  ['z0','z1','x0','x1'].forEach(outerWall);

  // межкомнатные перегородки
  L.edges.forEach(e=>{
    const ds=L.doors.filter(d=>d.axis===e.axis&&Math.abs(d.fixed-e.fixed)<EPS&&d.c>e.from-EPS&&d.c<e.to+EPS&&((d.a===e.a.id&&d.b===e.b.id)||(d.a===e.b.id&&d.b===e.a.id)));
    const os=ds.map(d=>({a:d.c-d.w/2,b:d.c+d.w/2,y0:0,y1:d.kind==='arch'?Math.min(H-0.2,2.4):DOOR_H}));
    // грань A — со стороны «после» (+x/+z): комната b; B — комната a
    const part=true;
    const pad=WALL_IN/2;
    // стыки: удлиняем на половину толщины, если конец упирается в другую стену
    const ext=(v,lim0,lim1,which)=>which==='from'?(v<lim0+EPS?v:v-pad):(v>lim1-EPS?v:v+pad);
    const from=e.axis==='x'?ext(e.from,0,W,'from'):ext(e.from,0,Dp,'from'),to=e.axis==='x'?ext(e.to,0,W,'to'):ext(e.to,0,Dp,'to');
    wall(ctx,inner,L,e.axis,e.fixed,from,to,WALL_IN,H,os,wm(e.b,part),wm(e.a,part),cut,wm(e.a,part));
  });

  // окна
  const frame=M(MATERIALS.frame),glass=M(MATERIALS.glass),sill=M(MATERIALS.sill);
  L.windows.forEach(w=>{
    const winSill=sillOf(w),winTop=topOf(w),len=w.b-w.a,c=(w.a+w.b)/2,h=winTop-winSill,fr=0.06,horiz=w.wall==='z0'||w.wall==='z1';
    const fixedPos=w.wall==='z0'?-WALL_OUT/2:w.wall==='z1'?Dp+WALL_OUT/2:w.wall==='x0'?-WALL_OUT/2:W+WALL_OUT/2;
    const inward=w.wall==='z0'||w.wall==='x0'?1:-1;           // направление внутрь комнаты
    const grp=new THREE.Group();grp.userData.kind='window';inner.add(grp);
    const bx=(lw,lh,ld,mt,lx,ly,lz,sh)=>{box(ctx,lw,lh,ld,mt,lx,ly,lz,grp,sh);};
    const along=(s)=>horiz?[c+s,fixedPos]:[fixedPos,c+s];
    const fw=(l,hh,dd,mt,s,y,off)=>{const [px,pz]=along(s);const o=off||0;
      if(horiz)bx(l,hh,dd,mt,px,y,pz+inward*o,false);else bx(dd,hh,l,mt,px+inward*o,y,pz,false);};
    // рама: нижний/верхний брус и боковые
    fw(len,fr,0.1,frame,0,winSill,0);fw(len,fr,0.1,frame,0,winTop-fr,0);
    fw(fr,h,0.1,frame,-len/2+fr/2,winSill,0);fw(fr,h,0.1,frame,len/2-fr/2,winSill,0);
    if(len>1.5)fw(fr*0.8,h,0.09,frame,0,winSill,0);
    // стекло (плоскость)
    const gp=new THREE.PlaneGeometry(len-2*fr,h-2*fr);ctx.geos.push(gp);const gm=new THREE.Mesh(gp,glass);
    const [gx,gz]=along(0);gm.position.set(gx,winSill+h/2,gz);if(!horiz)gm.rotation.y=Math.PI/2;grp.add(gm);
    // подоконник внутри (0.2 м) и отлив снаружи
    if(!L.commercial&&!w.door){fw(len+0.1,0.04,0.28,sill,0,winSill-0.04,inward*0.16);fw(len+0.06,0.02,0.1,frame,0,winSill-0.02,-inward*0.2);}
  });

  // входная дверь
  if(en){
    const dm=M(en.glass?MATERIALS.frame:MATERIALS.doorEntrance),horiz=en.wall==='z0'||en.wall==='z1';
    const fixedPos=en.wall==='z0'?-WALL_OUT/2:en.wall==='z1'?Dp+WALL_OUT/2:en.wall==='x0'?-WALL_OUT/2:W+WALL_OUT/2;
    const h=L.commercial?Math.min(H-0.3,2.6):DOOR_H;
    const grp=new THREE.Group();grp.userData.kind='entrance';inner.add(grp);
    if(en.glass){ // витрина-вход: рама и стекло
      const gp=new THREE.PlaneGeometry(en.w-0.12,h-0.1);ctx.geos.push(gp);const gm=new THREE.Mesh(gp,glass);gm.position.set(en.c,h/2,fixedPos);grp.add(gm);
      box(ctx,en.w,0.06,0.1,dm,en.c,h-0.06,fixedPos,grp,false);box(ctx,0.06,h,0.1,dm,en.c-en.w/2+0.03,0,fixedPos,grp,false);box(ctx,0.06,h,0.1,dm,en.c+en.w/2-0.03,0,fixedPos,grp,false);box(ctx,0.05,h,0.08,dm,en.c,0,fixedPos,grp,false);
    }else{
      const lw=en.w-0.08;
      if(horiz)box(ctx,lw,h-0.05,0.06,dm,en.c,0,fixedPos,grp);else box(ctx,0.06,h-0.05,lw,dm,fixedPos,0,en.c,grp);
      const hc=M(MATERIALS.chrome);
      if(horiz)box(ctx,0.04,0.04,0.1,hc,en.c+lw/2-0.12,1.0,fixedPos,grp,false);else box(ctx,0.1,0.04,0.04,hc,fixedPos,1.0,en.c+lw/2-0.12,grp,false);
    }
  }

  // межкомнатные двери (только чистовая)
  const doorMat=M(MATERIALS.door),hc=M(MATERIALS.chrome);
  if(finish==='turnkey'){
    L.doors.filter(d=>d.kind==='door').forEach(d=>{
      const lw=d.w-0.06,pivot=new THREE.Group(),horiz=d.axis==='x';
      const sx=horiz?d.c-d.w/2+0.03:d.fixed,sz=horiz?d.fixed:d.c-d.w/2+0.03;
      pivot.position.set(sx,0,sz);
      // створка открыта на ~80° в сторону комнаты, в которую ведёт дверь (b)
      const toRoom=L.rooms[L.rooms[d.b].wet?d.a:d.b],centerSide=horiz?((toRoom.z0+toRoom.z1)/2>d.fixed?1:-1):((toRoom.x0+toRoom.x1)/2>d.fixed?1:-1);
      const leaf=horiz?box(ctx,lw,DOOR_H-0.05,0.04,doorMat,lw/2,0,0,pivot):box(ctx,0.04,DOOR_H-0.05,lw,doorMat,0,0,lw/2,pivot);
      if(horiz)box(ctx,0.03,0.03,0.09,hc,lw-0.1,1.0,0,pivot,false);else box(ctx,0.09,0.03,0.03,hc,0,1.0,lw-0.1,pivot,false);void leaf;
      // знак поворота: створка откидывается в комнату, куда ведёт дверь
      pivot.rotation.y=horiz?(centerSide>0?-1.4:1.4):(centerSide>0?1.4:-1.4);
      inner.add(pivot);
      // коробка
      if(horiz){box(ctx,d.w,0.05,0.12,doorMat,d.c,DOOR_H,d.fixed,inner,false);}
      else box(ctx,0.12,0.05,d.w,doorMat,d.fixed,DOOR_H,d.c,inner,false);
    });
  }

  // отделочные элементы
  addFinishDetails(ctx,inner,L,finish,M);
  if(finish==='turnkey')addFixtures(ctx,inner,L,M);
  if(L.terrace)addTerrace(ctx,inner,L,u,M);
  if(opts.furniture&&!L.open)addFurniture(ctx,inner,L,M);
  if(ctx.labels&&!(opts.tech&&(opts.tech.dims||opts.tech.electro||opts.tech.water)))addLabels(ctx,inner,L); // с техническими слоями названия комнат закрывали бы трассы
  if(opts.tech&&Z.tech){const tg=Z.tech.draw(ctx,inner,L,u,finish,opts.tech,{lin,srgb:srgbTex,sidePoint,sideLen,freeSides,WALL_OUT,WALL_IN,DOOR_H});g.userData.techTex=tg.userData.tex;g.userData.tech=tg.userData.stat;}

  // свет: полусфера + солнце с мягкой тенью
  const LK=REV()>=155?Math.PI:1; // с r155 сила света — в физических единицах
  const hemi=new THREE.HemisphereLight(0xffffff,0xcfc8bb,0.62*LK);g.add(hemi);
  const sun=new THREE.DirectionalLight(0xfff4e2,0.52*LK);
  const R=Math.max(W,Dp+ext)*0.8;sun.position.set(-R*0.6,R*1.5,R*0.9);sun.castShadow=true;
  sun.shadow.mapSize.set(2048,2048);const sc=sun.shadow.camera;sc.left=-R;sc.right=R;sc.top=R;sc.bottom=-R;sc.near=0.5;sc.far=R*5;sun.shadow.bias=-0.0006;sun.shadow.radius=3;
  g.add(sun);g.add(sun.target);g.userData.sun=sun;g.userData.R=R;
  Object.assign(g.userData,{ctx,layout:L,finish,furniture:!!opts.furniture,size:{W,Dp:Dp+ext,H},inner});
  g.traverse(o=>{if(o.isMesh)o.matrixAutoUpdate=true;});
  return g;
}

/** Терраса рядом с макетом: сад, отступ и выносная — у фасада, терраса на кровле — отдельной плитой перед фасадом; винтовая лестница на кровлю. */
function addTerrace(ctx,parent,L,u,M){
  const {t,far}=L.terrace,zs=t.plan.map(p=>p[1]),back=u.side==='back',zn=back?Math.max(...zs):Math.min(...zs),grp=new ctx.THREE.Group();grp.userData.kind='terrace';parent.add(grp);
  const x0b=Math.min(...u.plan.map(p=>p[0])),off=L.Dp+WALL_OUT+(far?0.9:0),glass=M(MATERIALS.glass),hex=c=>'#'+c.toString(16).padStart(6,'0');
  const items=[],mapped=q=>q.tex?ctx.mat({color:hex(q.c),map:q.tex,tile:[Z.terraces.TEX_M[q.tex],Z.terraces.TEX_M[q.tex]],rough:0.95},'t'):ctx.solid(hex(q.c),0.85);
  Z.terraces.boxes(t,{side:u.side,y:0,seed:u.number,lod:!ctx.furniture,items}).forEach(q=>{
    // к квартире — ближний край: d считаем от него наружу; у квартир во двор план повёрнут на 180°
    const d0=back?zn-q.z1:q.z0-zn,d1=back?zn-q.z0:q.z1-zn,a=back?L.W-(q.x1-x0b):q.x0-x0b;
    const m=box(ctx,q.x1-q.x0,q.y1-q.y0,d1-d0,q.glass?glass:mapped(q),a+(q.x1-q.x0)/2,q.y0,off+(d0+d1)/2,grp,!q.glass);
    if(q.tex==='hedge-leaves'){const uv=m.geometry.attributes.uv,s=(q.x0*3.7+q.z0*5.3)%1;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)+s,uv.getY(i)+s*0.6);} // куртины не повторяют рисунок
  });
  // садовая мебель — модели Kenney
  items.forEach(i=>{const x=back?L.W-(i.x-x0b):i.x-x0b,z=off+i.d,y=t.kind==='garden'&&i.d<1.75?0.12:0.07;
    if(i.kind==='table'){kit(ctx,grp,'table',1.05,0.74,0.7,x,y,z,0);kit(ctx,grp,'chairCushion',0.5,0.9,0.5,x-0.85,y,z,Math.PI/2);kit(ctx,grp,'chairCushion',0.5,0.9,0.5,x+0.85,y,z,-Math.PI/2);}
    else if(i.kind==='sofa'){kit(ctx,grp,'loungeSofa',1.9,0.75,0.8,x,y,z+0.35,Math.PI);kit(ctx,grp,'tableCoffee',0.9,0.36,0.5,x,y,z-0.65,0);}
    else kit(ctx,grp,'pottedPlant',0.5,0.95,0.5,x,y,z,0);});
  if(far)box(ctx,L.W-0.2,0.2,t.depth+0.3,M(MATERIALS.slab),L.W/2,-0.2,off+t.depth/2,grp,false);
  else if(t.kind==='garden')box(ctx,L.W+0.4,0.1,t.depth+0.3,ctx.solid('#8a7a5c',1),L.W/2,-0.1,off+t.depth/2,grp,false);
  else if(t.kind==='setback')box(ctx,L.W+2*WALL_OUT,SLAB,t.depth,M(MATERIALS.slab),L.W/2,-SLAB,off+t.depth/2,grp,false);
  L.terrace.z=off+t.depth/2;
  const st=L.stair;if(st){const g2=new ctx.THREE.Group();g2.userData.kind='stair';parent.add(g2);const wd=M(MATERIALS.door),mt=M(MATERIALS.doorEntrance),n=14;
    cylinder(ctx,0.05,L.H,mt,st.x,0,st.z,g2,10);
    for(let i=0;i<n;i++){const a=i/n*Math.PI*1.7,m=box(ctx,st.r-0.05,0.04,0.2,wd,0,0,0,g2);m.position.set(st.x+Math.cos(a)*st.r/2,(i+1)*L.H/(n+1),st.z+Math.sin(a)*st.r/2);m.rotation.y=-a;}}
}

function dispose(g){
  if(!g)return;
  const ctx=g.userData&&g.userData.ctx;
  if(ctx){ctx.geos.forEach(x=>x.dispose());ctx.mats.forEach(m=>m.dispose());ctx.geos.length=0;ctx.mats.clear();}
  const tt=g.userData&&g.userData.techTex;if(tt)tt.forEach(t=>t.dispose());
  const labelTex=g.userData&&g.userData.labelTex;if(labelTex)labelTex.forEach(t=>t.dispose());
  g.traverse(o=>{if(o.isMesh){if(o.geometry)o.geometry.dispose();}if(o.isLight&&o.shadow&&o.shadow.map)o.shadow.map.dispose();});
  if(g.parent)g.parent.remove(g);
  g.userData={};
}

/* ---------- предчистовая: радиаторы, подрозетники, гидроизоляция ---------- */
function addFinishDetails(ctx,parent,L,finish,M){
  if(finish==='rough')return;
  const rad=M(MATERIALS.radiator),sock=M(MATERIALS.socket),hyd=M(MATERIALS.hydro);
  // радиаторы под окнами
  L.windows.forEach(w=>{
    if(w.b-w.a<0.9||L.commercial||w.door)return;
    const len=Math.min(1.1,(w.b-w.a)-0.3),c=(w.a+w.b)/2,y=0.15,inset=0.05;
    const wallFixed=w.wall==='z0'?0:w.wall==='z1'?L.Dp:w.wall==='x0'?0:L.W,dir=(w.wall==='z0'||w.wall==='x0')?1:-1;
    if(w.wall==='z0'||w.wall==='z1'){box(ctx,len,0.55,0.07,rad,c,y,wallFixed+dir*(0.14+0.035),parent);for(let i=0;i<8;i++)box(ctx,0.012,0.5,0.02,M({color:'#dcdcd8',rough:0.5}),c-len/2+(i+0.5)*len/8,y+0.025,wallFixed+dir*(0.14+0.075),parent,false);}
    else{box(ctx,0.07,0.55,len,rad,wallFixed+dir*(0.14+0.035),y,c,parent);}
  });
  // подрозетники: по две точки на комнату на стене без проёмов
  L.rooms.forEach(r=>{
    if(r.wet)return;
    const sides=['z0','z1','x0','x1'].filter(s=>wallFree(L,r,s));
    sides.slice(0,2).forEach((s,i)=>{
      const along=(s==='z0'||s==='z1')?r.w:r.d,t=along*(0.3+0.4*i);
      const p=sidePoint(r,s,t,0.03);
      if(s==='z0'||s==='z1')box(ctx,0.08,0.08,0.03,sock,p[0],0.35+i*0.8,p[1],parent,false);else box(ctx,0.03,0.08,0.08,sock,p[0],0.35+i*0.8,p[1],parent,false);
    });
  });
  // гидроизоляция санузла: поддон 0.25 м по периметру
  L.rooms.filter(r=>r.wet).forEach(r=>{
    const h=0.22,t=0.012;
    box(ctx,r.w,h,t,hyd,(r.x0+r.x1)/2,0,r.z0+0.052,parent,false);box(ctx,r.w,h,t,hyd,(r.x0+r.x1)/2,0,r.z1-0.052,parent,false);
    box(ctx,t,h,r.d,hyd,r.x0+0.052,0,(r.z0+r.z1)/2,parent,false);box(ctx,t,h,r.d,hyd,r.x1-0.052,0,(r.z0+r.z1)/2,parent,false);
  });
}
/** Точка у стены s комнаты r на расстоянии t вдоль неё и отступе off внутрь: [x,z]. */
function sidePoint(r,s,t,off){
  if(s==='z0')return [r.x0+t,r.z0+off];if(s==='z1')return [r.x0+t,r.z1-off];if(s==='x0')return [r.x0+off,r.z0+t];return [r.x1-off,r.z0+t];
}
/** Интервалы вдоль стены s комнаты, занятые проёмами: [[a,b,kind]] в координатах вдоль стены. */
function blockedOn(L,r,s){
  const out=[];
  const lo=(s==='z0'||s==='z1')?r.x0:r.z0,hi=(s==='z0'||s==='z1')?r.x1:r.z1;
  L.windows.forEach(w=>{if(w.wall===s&&w.b>lo&&w.a<hi)out.push([Math.max(w.a,lo)-lo,Math.min(w.b,hi)-lo,'win']);});
  const en=L.entrance;if(en&&en.wall===s&&en.c+en.w/2>lo&&en.c-en.w/2<hi)out.push([Math.max(en.c-en.w/2,lo)-lo-0.1,Math.min(en.c+en.w/2,hi)-lo+0.1,'door']);
  L.doors.forEach(d=>{
    const horiz=d.axis==='x';
    const on=(s==='z1'&&horiz&&Math.abs(d.fixed-r.z1)<EPS)||(s==='z0'&&horiz&&Math.abs(d.fixed-r.z0)<EPS)||(s==='x1'&&!horiz&&Math.abs(d.fixed-r.x1)<EPS)||(s==='x0'&&!horiz&&Math.abs(d.fixed-r.x0)<EPS);
    if(on&&(d.a===r.id||d.b===r.id)&&d.c>lo&&d.c<hi)out.push([d.c-d.w/2-lo-0.1,d.c+d.w/2-lo+0.1,'door']);
  });
  return out;
}
function wallFree(L,r,s){return blockedOn(L,r,s).length===0&&((s==='z0'||s==='z1')?r.w:r.d)>1;}
const sideLen=(r,s)=>(s==='z0'||s==='z1')?r.w:r.d;
const OPP={z0:'z1',z1:'z0',x0:'x1',x1:'x0'};

/* ---------- расстановка вдоль стен (общая для сантехники и мебели) ---------- */
function roomState(L,r){
  const placed=[],zones=[];
  // зона раскрытия дверей и проходов — запрет для мебели
  L.doors.forEach(d=>{
    if(d.a!==r.id&&d.b!==r.id)return;
    const horiz=d.axis==='x',ext=d.kind==='arch'?0.5:r.wet?0.5:0.95, // в санузел дверь открывается наружу
      half=d.w/2+0.05;
    if(horiz){const into=(r.z0+r.z1)/2>d.fixed?1:-1;zones.push({x0:d.c-half,x1:d.c+half,z0:into>0?d.fixed:d.fixed-ext,z1:into>0?d.fixed+ext:d.fixed});}
    else{const into=(r.x0+r.x1)/2>d.fixed?1:-1;zones.push({z0:d.c-half,z1:d.c+half,x0:into>0?d.fixed:d.fixed-ext,x1:into>0?d.fixed+ext:d.fixed});}
  });
  L.windows.filter(w=>w.door&&w.wall==='z1'&&r.z1>L.Dp-EPS&&w.b>r.x0&&w.a<r.x1).forEach(w=>{const c=(w.a+w.b)/2;zones.push({x0:c-0.5,x1:c+0.5,z0:L.Dp-0.8,z1:L.Dp});});
  if(L.stair&&L.stair.room===r.id){const q=L.stair;placed.push({x0:q.x-q.r-0.05,x1:q.x+q.r+0.05,z0:q.z-q.r-0.05,z1:q.z+q.r+0.05});}
  const en=L.entrance;
  if(en&&!L.commercial){const half=en.w/2+0.05,ext=1.0;
    if(en.wall==='z0'&&en.c>r.x0&&en.c<r.x1&&r.z0<EPS)zones.push({x0:en.c-half,x1:en.c+half,z0:0,z1:ext});
    if(en.wall==='x0'&&en.c>r.z0&&en.c<r.z1&&r.x0<EPS)zones.push({z0:en.c-half,z1:en.c+half,x0:0,x1:ext});
    if(en.wall==='x1'&&en.c>r.z0&&en.c<r.z1&&r.x1>L.W-EPS)zones.push({z0:en.c-half,z1:en.c+half,x0:L.W-ext,x1:L.W});}
  return {r,placed,zones};
}
const hit=(a,b)=>a.x0<b.x1-1e-3&&a.x1>b.x0+1e-3&&a.z0<b.z1-1e-3&&a.z1>b.z0+1e-3;
/** Место у стены s: footprint len×dep, прижатый к стене (inset), начиная с края 'start'|'end'|'center'. → {x,z,rot,rect} или null. */
function slot(L,S,side,len,dep,o){
  o=o||{};const r=S.r,inset=o.inset==null?0.04:o.inset,al=sideLen(r,side),blocked=blockedOn(L,r,side).filter(q=>o.tall?true:q[2]==='door');
  const step=0.05,cands=[];
  for(let t=0;t<=al-len+1e-6;t+=step)cands.push(t);
  const pref=o.at||'start',mid=(al-len)/2;
  cands.sort((p,q)=>pref==='center'?Math.abs(p-mid)-Math.abs(q-mid):pref==='end'?q-p:p-q);
  if(o.from!=null)cands.sort((p,q)=>Math.abs(p-o.from)-Math.abs(q-o.from));
  for(const t of cands){
    if(blocked.some(([a,b])=>t<b&&t+len>a))continue;
    let rect;
    if(side==='z0')rect={x0:r.x0+t,x1:r.x0+t+len,z0:r.z0+inset,z1:r.z0+inset+dep};
    else if(side==='z1')rect={x0:r.x0+t,x1:r.x0+t+len,z0:r.z1-inset-dep,z1:r.z1-inset};
    else if(side==='x0')rect={x0:r.x0+inset,x1:r.x0+inset+dep,z0:r.z0+t,z1:r.z0+t+len};
    else rect={x0:r.x1-inset-dep,x1:r.x1-inset,z0:r.z0+t,z1:r.z0+t+len};
    if(S.placed.some(p=>hit(rect,p))||S.zones.some(z=>hit(rect,z)))continue;
    const rot={z0:0,z1:Math.PI,x0:Math.PI/2,x1:-Math.PI/2}[side];
    return {x:(rect.x0+rect.x1)/2,z:(rect.z0+rect.z1)/2,rot,rect,side};
  }
  return null;
}
function placeFree(L,S,x,z,w,d,rot){ // свободная расстановка с проверкой пересечений
  const rect=(Math.abs(Math.sin(rot))>0.5)?{x0:x-d/2,x1:x+d/2,z0:z-w/2,z1:z+w/2}:{x0:x-w/2,x1:x+w/2,z0:z-d/2,z1:z+d/2};
  if(rect.x0<S.r.x0+0.03||rect.x1>S.r.x1-0.03||rect.z0<S.r.z0+0.03||rect.z1>S.r.z1-0.03)return null;
  if(S.placed.some(p=>hit(rect,p))||S.zones.some(zz=>hit(rect,zz)))return null;
  return {x,z,rot,rect};
}
function put(ctx,parent,S,key,pos,MM){
  if(!pos)return null;
  const F=FURNITURE[key];if(!F)return null;
  const grp=F.build(ctx,MM);grp.position.set(pos.x,0,pos.z);grp.rotation.y=pos.rot;grp.userData.kind=key;parent.add(grp);
  if(pos.rect)S.placed.push(pos.rect);
  return grp;
}
const freeSides=(L,r,tall)=>['z0','z1','x0','x1'].filter(s=>{const b=blockedOn(L,r,s).filter(q=>tall?true:q[2]==='door');return sideLen(r,s)>1.1&&!b.length;}).sort((p,q)=>sideLen(r,q)-sideLen(r,p));

/* ---------- сантехника (чистовая) ---------- */
function addFixtures(ctx,parent,L,M){
  L.rooms.filter(r=>r.wet).forEach(r=>{
    const S=roomState(L,r),wetM={};
    const longSide=['z0','z1','x0','x1'].sort((p,q)=>sideLen(r,q)-sideLen(r,p));
    const doorSides=new Set(['z0','z1','x0','x1'].filter(s=>blockedOn(L,r,s).some(q=>q[2]==='door')));
    const sides=longSide.filter(s=>!doorSides.has(s)),order=sides.length?sides:longSide;
    // ванна 1,7 или 1,5 м, а если с ней не помещаются унитаз и раковина — душ; берём первый вариант, где встаёт всё
    const place=(S,key,len,dep,ats)=>{for(const s of order.concat(longSide))for(const at of ats){const p=slot(L,S,s,len,dep,{at,inset:0.02,tall:true});if(p){S.placed.push(p.rect);return p;}}return null;};
    let best=null;
    for(const [key,len,dep] of [['bath',1.7,0.75],['bath',1.5,0.75],['shower',0.9,0.9],['shower',0.8,0.8],['shower',0.75,0.75]]){
      const s0={r,placed:[],zones:S.zones},set=[],p=place(s0,key,len,dep,['start','end']);
      if(p)set.push([key,p,len/FURNITURE[key].size[0],dep/FURNITURE[key].size[1]]);
      for(const k of ['toilet','sink']){const f=FURNITURE[k].size;for(const q of [1,0.8]){const pp=place(s0,k,f[0]*q+(q===1?0.1:0.02),f[1]*q,['end','start']);if(pp){set.push([k,pp,q,q]);break;}}}
      if(!best||set.length>best.length)best=set;if(set.length===3)break;
    }
    best.forEach(([k,p,sx,sz])=>{const o=put(ctx,parent,S,k,p,wetM);if(o)o.scale.set(sx,1,sz);});
  });
  // настенные светильники по одному в комнате (потолка нет)
  const lm=M(MATERIALS.lamp);
  L.rooms.forEach(r=>{
    const sides=freeSides(L,r,true);if(!sides.length)return;
    const s=sides[0],p=sidePoint(r,s,sideLen(r,s)/2,0.06);
    const sc=box(ctx,(s==='z0'||s==='z1')?0.28:0.07,0.07,(s==='z0'||s==='z1')?0.07:0.28,lm,p[0],L.H-0.45,p[1],parent,false);void sc;
  });
}

/* ---------- мебель («С мебелью») ---------- */
function addFurniture(ctx,parent,L,M){
  const MM={};
  /** Кухонный гарнитур и холодильник вдоль стены; full=false — в кухне-гостиной: до четырёх модулей у глухой стены. */
  const kitchenIn=(r,S,tall,longest,full)=>{
      const run=(full?longest[0]||tall[0]:tall[0]||longest[0]);
      if(run){
        const al=sideLen(r,run),n=Math.max(2,Math.min(full?5:4,Math.floor((al-0.1-(al>2.4?0.75:0))/0.6+1e-6))),len=n*0.6;MM.modules=n;
        let k=slot(L,S,run,len,0.62,{at:'start',inset:0.03,tall:true});
        for(let m=n;!k&&m>=2;m--)for(const s2 of [run,'z0','x0','x1','z1'])for(const at of ['start','end'])if(!k){k=slot(L,S,s2,m*0.6,0.62,{at,inset:0.03,tall:true});if(k)MM.modules=m;}
        if(k)put(ctx,parent,S,'kitchenRun',k,MM);
        let f=null;for(const s2 of [run,'x1','x0','z0','z1'])f=f||slot(L,S,s2,0.7,0.7,{at:'end',inset:0.03,tall:true});put(ctx,parent,S,'fridge',f,MM);
      }
  };
  L.rooms.forEach(r=>{
    const S=roomState(L,r),n=r.name,cx=(r.x0+r.x1)/2,cz=(r.z0+r.z1)/2;r.placed=S.placed;
    const longest=freeSides(L,r,false),tall=freeSides(L,r,true);
    if(n==='Гостиная'||n==='Студия'||n==='Кухня-гостиная'){
      let kSide=null;if(n==='Кухня-гостиная'){kitchenIn(r,S,tall,longest,false);kSide=S.placed.length?tall[0]||longest[0]:null;
        // диван — у стены напротив гарнитура, лицом к нему; стол — ближе к окну
        const so=kSide&&slot(L,S,OPP[kSide],2.1,0.95,{at:'end',inset:0.05});put(ctx,parent,S,'sofa',so,MM);
        const dt=placeFree(L,S,cx,cz,1.2,0.8,Math.PI/2)||placeFree(L,S,cx,r.z1-0.9,1.0,0.7,0);if(dt)put(ctx,parent,S,'diningTable',dt,MM);}
      const tvSide=(tall[0]||longest[0]);
      if(tvSide&&!kSide){
        const tv=slot(L,S,tvSide,Math.min(1.8,sideLen(r,tvSide)-0.4),0.42,{at:'center',inset:0.04});put(ctx,parent,S,'tvUnit',tv,MM);
        if(tv){ // диван напротив телевизора; ковёр и столик посередине
          const sofaSide=OPP[tvSide],sofa=slot(L,S,sofaSide,2.1,0.95,{at:'center',inset:0.05});
          const sp=sofa||placeFree(L,S,cx,cz,2.1,0.95,tv.rot+Math.PI);
          const rug=placeFree(L,{r,placed:[],zones:[]},cx,cz,2.2,1.5,(tvSide==='z0'||tvSide==='z1')?0:Math.PI/2);
          if(rug)put(ctx,parent,{placed:[]},'rug',rug,MM);
          put(ctx,parent,S,'sofa',sp,MM);
          const ct=placeFree(L,S,cx,cz,1.0,0.55,(tvSide==='z0'||tvSide==='z1')?0:Math.PI/2);put(ctx,parent,S,'coffeeTable',ct,MM);
        }
      }
      if(n==='Студия'){const bed=slot(L,S,(longest.find(s=>s!==tvSide))||'x0',1.7,2.1,{at:'start'});put(ctx,parent,S,'bed',bed,MM);}
      const pl=slot(L,S,['z0','z1','x0','x1'].find(s=>sideLen(r,s)>1.5&&!blockedOn(L,r,s).length)||'x1',0.5,0.5,{at:'end',inset:0.05});put(ctx,parent,S,'plant',pl,MM);
    }else if(/спальня/i.test(n)||n==='Детская'){
      const master=/Мастер/.test(n);
      const bedW=master?1.9:1.6,bedD=2.05,bedSides=(longest.length?longest:['z0','z1','x0','x1']);
      // изголовье у стены без окон — сначала стены без проёмов, затем любая
      let bed=null;
      for(const s of tall.concat(longest)){bed=slot(L,S,s,bedW+0.9,bedD,{at:'center'});if(bed){bed=slot(L,S,s,bedW,bedD,{at:'center',from:(sideLen(r,s)-bedW)/2});break;}}
      if(!bed)for(const s of bedSides){bed=slot(L,S,s,bedW,bedD,{at:'center'});if(bed)break;}
      let single=false;
      if(!bed)for(const [w,one] of [[bedW,false],[0.95,true]]){for(const s of ['z0','x0','x1','z1']){bed=slot(L,S,s,w,bedD,{at:'end'});if(bed)break;}if(bed){single=one;break;}} // проходная комната: любой свободный угол
      put(ctx,parent,S,single?'bedSingle':master?'bedKing':'bed',bed,MM);
      if(bed){const side=bed.side,nl=side==='z0'||side==='z1',b=bed.rect;
        const nsA=nl?{x:b.x0-0.25,z:bed.z+(side==='z0'?-bedD/2+0.2:bedD/2-0.2),rot:bed.rot,rect:{x0:b.x0-0.5,x1:b.x0,z0:(side==='z0'?b.z0:b.z1-0.4),z1:(side==='z0'?b.z0+0.4:b.z1)}}:
          {x:bed.x+(side==='x0'?-bedD/2+0.2:bedD/2-0.2),z:b.z0-0.25,rot:bed.rot,rect:{x0:side==='x0'?b.x0:b.x1-0.4,x1:side==='x0'?b.x0+0.4:b.x1,z0:b.z0-0.5,z1:b.z0}};
        const wallOk=(q)=>q&&q.rect.x0>=r.x0&&q.rect.x1<=r.x1&&q.rect.z0>=r.z0&&q.rect.z1<=r.z1&&!S.zones.some(z=>hit(q.rect,z))&&!S.placed.some(p=>hit(q.rect,p));
        if(wallOk(nsA))put(ctx,parent,S,'nightstand',nsA,MM);
        const nsB=nl?{x:b.x1+0.25,z:nsA.z,rot:bed.rot,rect:{x0:b.x1,x1:b.x1+0.5,z0:nsA.rect.z0,z1:nsA.rect.z1}}:{x:nsA.x,z:b.z1+0.25,rot:bed.rot,rect:{x0:nsA.rect.x0,x1:nsA.rect.x1,z0:b.z1,z1:b.z1+0.5}};
        if(wallOk(nsB))put(ctx,parent,S,'nightstand',nsB,MM);}
      for(const s of tall.concat(longest)){const w=slot(L,S,s,master?2.2:1.8,0.6,{at:'end',tall:true});if(w){put(ctx,parent,S,'wardrobe',w,MM);break;}}
      const rug=placeFree(L,{r,placed:[],zones:[]},cx,cz,1.8,1.2,0);if(rug&&bed)put(ctx,parent,{placed:[]},'rugSmall',rug,MM);
    }else if(n==='Кухня'){
      kitchenIn(r,S,tall,longest,true);
      if(r.w>=2.8&&r.d>=2.4){const t=placeFree(L,S,cx,cz+0.35,1.2,0.8,0);if(t){put(ctx,parent,S,'diningTable',t,MM);}}
    }else if(n==='Столовая'){
      const t=placeFree(L,S,cx,cz,1.6,0.9,0);if(t)put(ctx,parent,S,'diningTable',t,MM);
    }else if(isHall(r)&&n!=='Коридор'){
      const w=slot(L,S,(tall[0]||longest[0]||'x0'),Math.min(1.4,Math.max(0.8,(tall[0]?sideLen(r,tall[0]):1.2)-0.2)),0.5,{at:'end',tall:true});put(ctx,parent,S,'hallWardrobe',w,MM);
      const bn=slot(L,S,(longest[0]||'x0'),0.8,0.35,{at:'start'});put(ctx,parent,S,'bench',bn,MM);
    }else if(n==='Гардероб'){
      const s=(tall[0]||longest[0]);const w=s&&slot(L,S,s,Math.min(2.0,sideLen(r,s)-0.1),0.45,{at:'start',tall:true});put(ctx,parent,S,'rack',w,MM);
    }else if(n==='С/у'&&L.rooms.length){
      const wm=slot(L,S,(tall[0]||'x1'),0.62,0.62,{at:'start',tall:true});put(ctx,parent,S,'washer',wm,MM);
    }
  });
}

/* ---------- подписи комнат: табличка над комнатой на уровне среза стен, всегда лицом к камере ---------- */
function labelTexture(name,area,THREE){
  const c=document.createElement('canvas');c.width=512;c.height=208;const x=c.getContext('2d');
  x.textAlign='center';x.font='700 66px system-ui,Segoe UI,Arial,sans-serif';
  const w=Math.min(504,Math.max(260,x.measureText(name).width+64)),l=256-w/2,r=34;
  x.fillStyle='rgba(255,255,255,.86)';x.beginPath();x.moveTo(l+r,4);x.arcTo(l+w,4,l+w,204,r);x.arcTo(l+w,204,l,204,r);x.arcTo(l,204,l,4,r);x.arcTo(l,4,l+w,4,r);x.fill();
  x.fillStyle='#1b2030';x.fillText(name,256,88,w-30);
  x.font='500 54px system-ui,Segoe UI,Arial,sans-serif';x.fillStyle='#4a5162';x.fillText(String(area).replace('.',',')+' м²',256,164);
  const t=new THREE.CanvasTexture(c);t.anisotropy=4;return srgbTex(t);
}
function addLabels(ctx,parent,L){
  if(typeof document==='undefined')return;
  const THREE=ctx.THREE,tex=[],grp=new THREE.Group();grp.userData.kind='labels';
  const list=L.rooms.map(r=>[r,L.H*0.92]);if(L.terrace)list.push([{id:'t',name:L.terrace.name,area:L.terrace.area,w:3.2,x0:0,x1:L.W,z0:L.terrace.z,z1:L.terrace.z},L.terrace.far?2.9:1.9]);
  list.forEach(([r,ly])=>{
    const t=labelTexture(r.name,r.area,THREE);tex.push(t);
    const mat=new THREE.SpriteMaterial({map:t,transparent:true,depthTest:false,depthWrite:false});ctx.mats.set('lab'+r.id,mat);
    const w=r.id==='t'||L.open?1.9:Math.min(1.5,Math.max(1.05,r.w*0.62)),m=new THREE.Sprite(mat);ctx.geos.push(m.geometry);m.scale.set(w,w*208/512,1);m.renderOrder=10;
    m.position.set((r.x0+r.x1)/2,ly,(r.z0+r.z1)/2);m.userData.label=r.name;grp.add(m);
  });
  parent.add(grp);
  parent.parent.userData.labelTex=tex;parent.parent.userData.labels=grp;
}
/** Подстроить макет под азимут камеры az (радианы от +z к +x): подписи сами смотрят на камеру, поворачивается солнце. */
function faceLabels(g,az){
  const u=g&&g.userData;
  // солнце следует за камерой: освещены видимые стороны, тени падают вглубь макета
  if(u&&u.sun){const R=u.R;u.sun.position.set(Math.sin(az-0.55)*R,R*1.45,Math.cos(az-0.55)*R);}
}

/* ------------------------------------------------------------------------------------------------------------------
   ТАБЛИЦА МЕБЕЛИ: простые низкополигональные формы. build(ctx, mm) → Group; начало — центр основания, «лицо» — +z.
   ------------------------------------------------------------------------------------------------------------------ */
function S(ctx,c,r,m){return ctx.solid(c,r,m);}
function mk(fn){return {build:fn};}
function furnishWrap(size,fn){const f=mk((ctx,mm)=>{const g=new (T().Group)();fn(ctx,g,mm);return g;});f.size=size;return f;}
/* Цвета материалов Kenney (имя материала модели → цвет, шероховатость, металл); у предмета можно заменить. */
const KIT={wood:['#b98a5c',0.6],woodDark:['#7d5838',0.6],carpet:['#5f8797',0.95],carpetDarker:['#47697a',0.95],carpetWhite:['#f4f3ef',0.85],carpetBlue:['#5f8797',0.95],
  metal:['#b9bec4',0.35,0.5],metalLight:['#e6e8ea',0.35,0.2],metalMedium:['#7a8087',0.4,0.4],metalDark:['#33363c',0.45,0.2],glass:['#bcd3dc',0.1],lamp:['#ffe9b8',0.6],plant:['#4c8a4f',0.9],_defaultMat:['#f5f5f3',0.4]};
const decoded=new Map();
function bytes(b64){const t=atob(b64),u=new Uint8Array(t.length);for(let i=0;i<t.length;i++)u[i]=t.charCodeAt(i);return u.buffer;}
/** Модель из interior-assets.js в габарите w×h×d (м), центр основания в (x,y,z), лицо — +z. Нет файла — false (рисуется простая форма). */
function kit(ctx,g,name,w,h,d,x,y,z,rot,colors){
  const A=Z.interiorAssets&&Z.interiorAssets.models[name];if(!A)return false;
  if(!decoded.has(name))decoded.set(name,A.parts.map(p=>[p[0],new Int16Array(bytes(p[1])),new Int8Array(bytes(p[2])),new Uint16Array(bytes(p[3]))]));
  const THREE=ctx.THREE,grp=new THREE.Group();ctx.kit=ctx.kit||new Map();
  decoded.get(name).forEach((p,i)=>{
    const key=name+i;let geo=ctx.kit.get(key);
    if(!geo){geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(Float32Array.from(p[1],v=>v/32767),3));geo.setAttribute('normal',new THREE.BufferAttribute(Float32Array.from(p[2],v=>v/127),3));geo.setIndex(new THREE.BufferAttribute(p[3],1));ctx.geos.push(geo);ctx.kit.set(key,geo);}
    const c=(colors&&colors[p[0]])||KIT[p[0]]||KIT._defaultMat,mt=p[0]==='glass'?ctx.mat({color:c[0],rough:0.1,opacity:0.45},'k'):ctx.solid(c[0],c[1],c[2]);
    const m=new THREE.Mesh(geo,mt);m.scale.set(w,h,d);m.position.set(-w/2,0,-d/2);m.castShadow=p[0]!=='glass';m.receiveShadow=true;grp.add(m);
  });
  grp.position.set(x||0,y||0,z||0);grp.rotation.y=rot||0;g.add(grp);return true;
}
const FURNITURE={
  bed:furnishWrap([1.6,2.05],(c,g)=>{if(kit(c,g,'bedDouble',1.6,0.95,2.05))return;const w=1.6,d=2.05;
    box(c,w,0.3,d,S(c,PALETTE.wood),0,0,0,g);box(c,w-0.1,0.2,d-0.2,S(c,PALETTE.white,0.9),0,0.3,0.05,g);
    box(c,w,0.9,0.08,S(c,PALETTE.woodDark),0,0,-d/2+0.04,g);
    box(c,0.6,0.12,0.38,S(c,'#ffffff',0.9),-0.38,0.5,-d/2+0.4,g);box(c,0.6,0.12,0.38,S(c,'#ffffff',0.9),0.38,0.5,-d/2+0.4,g);
    box(c,w-0.1,0.05,d*0.55,S(c,PALETTE.blue,0.95),0,0.5,0.35,g);}),
  bedSingle:furnishWrap([0.95,2.05],(c,g)=>{if(kit(c,g,'bedSingle',0.95,0.9,2.05))return;box(c,0.95,0.5,2.05,S(c,PALETTE.white,0.9),0,0,0,g);}),
  bedKing:furnishWrap([1.9,2.05],(c,g)=>{if(kit(c,g,'bedDouble',1.9,1.0,2.05,0,0,0,0,{wood:['#6d4d36',0.6],carpet:['#7a6f86',0.95]}))return;const w=1.9,d=2.05;
    box(c,w,0.3,d,S(c,PALETTE.woodDark),0,0,0,g);box(c,w-0.1,0.2,d-0.2,S(c,PALETTE.white,0.9),0,0.3,0.05,g);
    box(c,w,1.0,0.1,S(c,PALETTE.grey,0.9),0,0,-d/2+0.05,g);
    [-0.45,0.45].forEach(x=>box(c,0.7,0.13,0.4,S(c,'#ffffff',0.9),x,0.5,-d/2+0.42,g));
    box(c,w-0.1,0.05,d*0.5,S(c,PALETTE.teal,0.95),0,0.5,0.4,g);}),
  nightstand:furnishWrap([0.45,0.4],(c,g)=>{if(kit(c,g,'cabinetBedDrawerTable',0.45,0.48,0.4)&&kit(c,g,'lampRoundTable',0.22,0.4,0.22,0,0.48,0))return;box(c,0.45,0.45,0.4,S(c,PALETTE.wood),0,0,0,g);box(c,0.2,0.28,0.2,S(c,PALETTE.cream,0.9),0,0.45,0,g);}),
  wardrobe:furnishWrap([1.8,0.6],(c,g)=>{if(kit(c,g,'bookcaseClosedDoors',0.9,2.15,0.58,-0.45,0,0,0,{wood:['#e4dfd4',0.6]})&&kit(c,g,'bookcaseClosedDoors',0.9,2.15,0.58,0.45,0,0,0,{wood:['#e4dfd4',0.6]}))return;box(c,1.8,2.2,0.6,S(c,PALETTE.white,0.6),0,0,0,g);for(let i=0;i<3;i++)box(c,0.01,2.0,0.01,S(c,'#bbb'),-0.6+i*0.6+0.3,0.1,0.31,g,false);box(c,1.76,0.02,0.01,S(c,'#cfcfcb'),0,1.1,0.305,g,false);}),
  hallWardrobe:furnishWrap([1.2,0.5],(c,g)=>{if(kit(c,g,'bookcaseClosedDoors',1.0,2.1,0.48))return;box(c,1.2,2.2,0.5,S(c,PALETTE.wood,0.6),0,0,0,g);box(c,0.02,2.0,0.01,S(c,PALETTE.woodDark),0,0.1,0.255,g,false);}),
  bench:furnishWrap([0.8,0.35],(c,g)=>{if(kit(c,g,'benchCushionLow',0.8,0.45,0.35))return;box(c,0.8,0.42,0.35,S(c,PALETTE.cream,0.8),0,0,0,g);}),
  rack:furnishWrap([1.8,0.45],(c,g)=>{box(c,1.8,0.04,0.45,S(c,PALETTE.white),0,2.0,0,g);box(c,1.8,0.03,0.03,S(c,'#bdbdbd',0.3,0.8),0,1.75,0.05,g);
    const cols=[PALETTE.blue,PALETTE.cream,PALETTE.orange,PALETTE.grey,PALETTE.green,PALETTE.red];for(let i=0;i<6;i++)box(c,0.04,0.7,0.3,S(c,cols[i]),-0.75+i*0.3,1.0,0.05,g,false);
    box(c,0.03,2.0,0.45,S(c,PALETTE.white),-0.89,0,0,g);box(c,0.03,2.0,0.45,S(c,PALETTE.white),0.89,0,0,g);for(let i=0;i<4;i++)box(c,1.8,0.03,0.45,S(c,PALETTE.white),0,0.25+i*0.18,0,g,false);}),
  sofa:furnishWrap([2.1,0.95],(c,g)=>{if(kit(c,g,'loungeSofa',2.1,0.85,0.95))return;const w=2.1,d=0.95,col=S(c,PALETTE.blue,0.9);
    box(c,w,0.4,d,col,0,0.08,0,g);box(c,w,0.45,0.22,col,0,0.4,-d/2+0.11,g);box(c,0.2,0.3,d-0.1,col,-w/2+0.1,0.4,0.03,g);box(c,0.2,0.3,d-0.1,col,w/2-0.1,0.4,0.03,g);
    box(c,0.08,0.08,0.08,S(c,PALETTE.woodDark),-w/2+0.1,0,d/2-0.1,g);box(c,0.08,0.08,0.08,S(c,PALETTE.woodDark),w/2-0.1,0,d/2-0.1,g);
    box(c,0.45,0.4,0.12,S(c,PALETTE.orange,0.9),-0.6,0.5,-0.15,g);box(c,0.45,0.4,0.12,S(c,PALETTE.cream,0.9),0.6,0.5,-0.15,g);}),
  tvUnit:furnishWrap([1.8,0.42],(c,g)=>{if(kit(c,g,'cabinetTelevision',1.7,0.5,0.42,0,0,0,0,{wood:['#8a6443',0.6]})&&kit(c,g,'televisionModern',1.25,0.78,0.2,0,0.5,-0.02))return;box(c,1.8,0.45,0.42,S(c,PALETTE.woodDark,0.6),0,0,0,g);box(c,1.1,0.65,0.05,S(c,PALETTE.black,0.3),0,0.85,-0.05,g);box(c,0.08,0.4,0.08,S(c,PALETTE.black),0,0.45,-0.05,g,false);}),
  coffeeTable:furnishWrap([1.0,0.55],(c,g)=>{if(kit(c,g,'tableCoffee',1.0,0.4,0.55))return;box(c,1.0,0.04,0.55,S(c,PALETTE.wood,0.5),0,0.38,0,g);[[-0.42,-0.22],[0.42,-0.22],[-0.42,0.22],[0.42,0.22]].forEach(p=>box(c,0.05,0.38,0.05,S(c,PALETTE.woodDark),p[0],0,p[1],g,false));}),
  rug:furnishWrap([2.2,1.5],(c,g)=>{box(c,2.2,0.02,1.5,S(c,'#cbb79a',1),0,0.04,0,g,false);box(c,1.9,0.022,1.2,S(c,'#b49a76',1),0,0.04,0,g,false);}),
  rugSmall:furnishWrap([1.8,1.2],(c,g)=>{box(c,1.8,0.02,1.2,S(c,'#c9bfd0',1),0,0.04,0,g,false);}),
  plant:furnishWrap([0.5,0.5],(c,g)=>{if(kit(c,g,'pottedPlant',0.5,1.15,0.5))return;cylinder(c,0.16,0.3,S(c,PALETTE.cream,0.8),0,0,0,g);for(let i=0;i<5;i++){const a=i*1.26;box(c,0.06,0.7+0.1*(i%2),0.06,S(c,PALETTE.green,0.9),Math.cos(a)*0.1,0.3,Math.sin(a)*0.1,g,false).rotation.set(Math.sin(a)*0.35,0,-Math.cos(a)*0.35);}}),
  kitchenRun:furnishWrap([3.0,0.62],(c,g,mm)=>{const n=(mm&&mm.modules)||5,w=n*0.6,KC={wood:['#dcd3c2',0.6],woodDark:['#c5baa6',0.6]};
    const base=n>=4?['kitchenCabinetDrawer','kitchenSink','kitchenCabinet','kitchenStove','kitchenCabinet']:n===3?['kitchenSink','kitchenCabinetDrawer','kitchenStove']:['kitchenSink','kitchenStove'];
    let ok=true;for(let i=0;i<n;i++){const x=-w/2+0.3+i*0.6,b=base[i];ok=kit(c,g,b,0.6,b==='kitchenSink'?0.98:0.9,0.6,x,0,0,0,KC)&&ok;
      if(b==='kitchenStove')kit(c,g,'hoodModern',0.6,0.7,0.42,x,1.5,-0.09);else kit(c,g,'kitchenCabinetUpper',0.6,0.7,0.34,x,1.5,-0.13,0,KC);}
    if(ok)return;
    box(c,w,0.82,0.6,S(c,PALETTE.kitchen,0.6),0,0,0,g);box(c,w+0.02,0.04,0.64,S(c,PALETTE.counter,0.3),0,0.82,0.01,g);
    box(c,w,0.55,0.32,S(c,PALETTE.kitchen,0.6),0,1.45,-0.14,g);
    box(c,0.6,0.03,0.4,S(c,'#2a2c30',0.3),-0.6,0.865,0.02,g,false);box(c,0.6,0.01,0.34,S(c,'#cfd3d8',0.3,0.8),0.5,0.865,0.02,g,false);
    for(let i=1;i<6;i++)box(c,0.008,0.8,0.01,S(c,'#bba983'),-w/2+i*w/6,0.02,0.31,g,false);}),
  fridge:furnishWrap([0.7,0.7],(c,g)=>{if(kit(c,g,'kitchenFridge',0.65,1.9,0.66))return;box(c,0.62,1.85,0.65,S(c,'#e9ebee',0.35,0.2),0,0,0,g);box(c,0.58,0.01,0.01,S(c,'#8b8f95'),0,1.2,0.33,g,false);}),
  diningTable:furnishWrap([1.2,0.8],(c,g)=>{if(kit(c,g,'table',1.2,0.75,0.8)&&[[-0.3,0.52,Math.PI],[0.3,0.52,Math.PI],[-0.3,-0.52,0],[0.3,-0.52,0]].every(q=>kit(c,g,'chairCushion',0.42,0.9,0.44,q[0],0,q[1],q[2])))return;const w=1.2,d=0.8;
    box(c,w,0.04,d,S(c,PALETTE.counter,0.4),0,0.74,0,g);[[-1,-1],[1,-1],[-1,1],[1,1]].forEach(p=>box(c,0.05,0.74,0.05,S(c,PALETTE.woodDark),p[0]*(w/2-0.06),0,p[1]*(d/2-0.06),g,false));
    [[-0.3,0.62,Math.PI],[0.3,0.62,Math.PI],[-0.3,-0.62,0],[0.3,-0.62,0]].forEach(([x,z,r],i)=>{const ch=new (T().Group)();ch.position.set(x,0,z);ch.rotation.y=r;
      box(c,0.4,0.04,0.4,S(c,i%2?PALETTE.orange:PALETTE.green,0.7),0,0.44,0,ch,false);box(c,0.4,0.4,0.04,S(c,i%2?PALETTE.orange:PALETTE.green,0.7),0,0.46,-0.18,ch,false);[[-1,-1],[1,-1],[-1,1],[1,1]].forEach(q=>box(c,0.03,0.44,0.03,S(c,PALETTE.woodDark),q[0]*0.17,0,q[1]*0.17,ch,false));g.add(ch);});}),
  washer:furnishWrap([0.62,0.62],(c,g)=>{if(kit(c,g,'washer',0.6,0.86,0.6))return;box(c,0.6,0.85,0.6,S(c,'#f3f4f6',0.3),0,0,0,g);cylinder(c,0.2,0.02,S(c,'#8fb4d3',0.1),0,0.4,0.31,g).rotation.x=Math.PI/2;}),
  // сантехника (чистовая)
  toilet:furnishWrap([0.4,0.7],(c,g)=>{if(kit(c,g,'toilet',0.4,0.78,0.66))return;const p=S(c,'#fbfbfb',0.2);box(c,0.38,0.38,0.2,p,0,0,-0.25,g);box(c,0.36,0.36,0.46,p,0,0,0.0,g);box(c,0.34,0.02,0.3,S(c,'#e4e6e9',0.2),0,0.38,0.08,g,false);box(c,0.2,0.04,0.04,S(c,'#c9ccd1',0.2,0.8),0,0.6,-0.12,g,false);}),
  sink:furnishWrap([0.55,0.45],(c,g)=>{if(kit(c,g,'bathroomSink',0.55,0.9,0.44)&&kit(c,g,'bathroomMirror',0.5,0.7,0.06,0,1.15,-0.19))return;box(c,0.55,0.12,0.42,S(c,'#fbfbfb',0.2),0,0.8,0,g);box(c,0.5,0.8,0.4,S(c,PALETTE.cream,0.7),0,0,-0.01,g);box(c,0.03,0.2,0.03,S(c,'#c9ccd1',0.2,0.8),0,0.92,-0.15,g,false);box(c,0.5,0.5,0.01,S(c,'#cfe3e8',0.1,0.2),0,1.2,-0.2,g,false);}),
  bath:furnishWrap([1.7,0.75],(c,g)=>{if(kit(c,g,'bathtub',1.7,0.58,0.75))return;const p=S(c,'#fbfbfb',0.2);box(c,1.7,0.55,0.75,p,0,0,0,g);box(c,1.55,0.04,0.6,S(c,'#cfe3ec',0.1),0,0.52,0,g,false);box(c,0.03,0.2,0.03,S(c,'#c9ccd1',0.2,0.8),0.7,0.55,-0.3,g,false);box(c,1.7,1.0,0.02,S(c,'#8fc6d8',0.05),0,0.55,0.34,g,false);}),
  shower:furnishWrap([0.9,0.9],(c,g)=>{if(kit(c,g,'showerRound',0.9,2.0,0.9))return;box(c,0.9,0.06,0.9,S(c,'#fbfbfb',0.2),0,0,0,g);box(c,0.9,1.9,0.02,S(c,'#9fd0e6',0.05),0,0.06,0.44,g,false);box(c,0.02,1.9,0.9,S(c,'#9fd0e6',0.05),0.44,0.06,0,g,false);box(c,0.03,1.1,0.03,S(c,'#c9ccd1',0.2,0.8),-0.38,1.0,-0.38,g,false);})
};
function configure(patch){
  patch=patch||{};
  if(patch.materials)Object.keys(patch.materials).forEach(k=>{MATERIALS[k]=Object.assign(MATERIALS[k]||{},patch.materials[k]);});
  if(patch.furniture)Object.assign(FURNITURE,patch.furniture);
}

/* ------------------------------------------------------------------------------------------------------------------
   Окно просмотра: рендерер, изометрическая камера, вращение и зум с ограничениями, повороты по 90°, dispose.
   opts: {unit, building, finish, furniture, labels, onChange}. Рендер по требованию (без постоянного цикла).
   ------------------------------------------------------------------------------------------------------------------ */
function viewer(container,opts){
  const THREE=T();opts=opts||{};
  const st={unit:opts.unit,building:opts.building,finish:opts.finish||'turnkey',furniture:!!opts.furniture,tech:opts.tech||null,labels:opts.labels!==false,az:opts.azimuth==null?0.35:opts.azimuth};
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:!!opts.preserve});
  if(!MODERN())renderer.outputEncoding=THREE.sRGBEncoding;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min((root.devicePixelRatio||1),2));
  renderer.domElement.style.cssText='display:block;width:100%;height:100%;touch-action:none;outline:none';
  renderer.domElement.setAttribute('data-interior-canvas','');
  if(opts.background!==false)container.style.background=opts.background||'linear-gradient(160deg,#f3f6fa,#cdd7e3)';
  container.appendChild(renderer.domElement);
  const scene=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(26,1,0.1,400);
  const controls=new THREE.OrbitControls(camera,renderer.domElement);
  controls.enablePan=false;controls.enableDamping=false;controls.rotateSpeed=0.8;
  controls.minPolarAngle=(90-70)*Math.PI/180;controls.maxPolarAngle=(90-32)*Math.PI/180;   // высота камеры над горизонтом 32–70°
  let group=null,disposed=false,dirty=true,raf=0,anim=null,size=null;
  const ELEV=opts.elevation||57;
  function fit(){
    const s=size||{W:8,Dp:7,H:2.7},R=Math.hypot(s.W,s.Dp)/2+0.4;
    const fovR=camera.fov*Math.PI/180/2,asp=Math.max(0.3,camera.aspect);
    const dist=R/Math.sin(Math.min(fovR,Math.atan(Math.tan(fovR)*asp)))*1.04+1;
    controls.minDistance=dist*0.45;controls.maxDistance=dist*1.5;return dist;
  }
  function place(az,elev,dist){
    const e=elev*Math.PI/180,s=size||{H:2.7};
    camera.position.set(Math.sin(az)*Math.cos(e)*dist,Math.sin(e)*dist+s.H*0.35,Math.cos(az)*Math.cos(e)*dist);
    controls.target.set(0,s.H*0.35,0);camera.lookAt(controls.target);
  }
  function azOf(){return Math.atan2(camera.position.x-controls.target.x,camera.position.z-controls.target.z);}
  function rebuild(){
    if(group){dispose(group);scene.remove(group);group=null;}
    group=build(st.unit,st.building,st.finish,{furniture:st.furniture,labels:st.labels,tech:st.tech});
    scene.add(group);size=group.userData.size;
    const L=group.userData.layout;void L;
    dirty=true;
  }
  function resize(){
    if(disposed)return;const w=Math.max(40,container.clientWidth),h=Math.max(40,container.clientHeight);
    renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();dirty=true;
  }
  /** На маленьком экране подписи крупнее: не уже 56 px, но не больше чем в 1,7 раза от исходного размера. */
  function sizeLabels(){
    const l=group&&group.userData.labels;if(!l)return;
    const ppm=container.clientHeight/(2*Math.tan(camera.fov*Math.PI/360)*camera.position.distanceTo(controls.target));
    l.children.forEach(m=>{const w=m.userData.w||(m.userData.w=m.scale.x),k=Math.min(1.7,Math.max(1,56/(w*ppm)));m.scale.set(w*k,w*k*208/512,1);});
  }
  function frame(t){
    raf=0;if(disposed)return;
    if(anim){const k=Math.min(1,(t-anim.t0)/anim.dur),e=k<0.5?2*k*k:1-Math.pow(-2*k+2,2)/2,az=anim.from+(anim.to-anim.from)*e;
      const d=camera.position.distanceTo(controls.target),el=Math.asin((camera.position.y-controls.target.y)/d);
      camera.position.set(controls.target.x+Math.sin(az)*Math.cos(el)*d,camera.position.y,controls.target.z+Math.cos(az)*Math.cos(el)*d);camera.lookAt(controls.target);
      if(k>=1){anim=null;}dirty=true;}
    if(dirty){dirty=false;faceLabels(group,azOf());sizeLabels();renderer.render(scene,camera);viewerApi.frames++;if(opts.onChange)opts.onChange(viewerApi);}
    if(anim||dirty)schedule();
  }
  function schedule(){if(!raf&&!disposed)raf=root.requestAnimationFrame(frame);}
  controls.addEventListener('change',()=>{dirty=true;schedule();});
  const onImg=()=>{dirty=true;schedule();};imgWait.add(onImg);
  rebuild();resize();place(st.az,ELEV,fit());controls.update();
  const ro=typeof ResizeObserver!=='undefined'?new ResizeObserver(()=>{resize();schedule();}):null;if(ro)ro.observe(container);
  const viewerApi={
    frames:0,renderer,scene,camera,controls,
    get group(){return group;},get state(){return Object.assign({},st);},
    set(o){
      let re=false;
      if(o.finish&&o.finish!==st.finish){st.finish=o.finish;re=true;}
      if(o.furniture!=null&&!!o.furniture!==st.furniture){st.furniture=!!o.furniture;re=true;}
      if('tech' in o){st.tech=o.tech||null;re=true;} // слои технических данных: {dims, electro, water} или null
      if(re){rebuild();schedule();}
      return viewerApi;
    },
    /** Повернуть на 90° (dir=+1 по часовой, −1 против). */
    rotate(dir){const from=azOf();anim={from,to:from+(dir||1)*Math.PI/2,t0:performance.now(),dur:380};schedule();},
    stats(){const m=renderer.info.memory;return {geometries:m.geometries,textures:m.textures,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};},
    render(){dirty=true;frame(performance.now());},
    /** Закрыть: освободить геометрии, материалы, текстуры, контекст. Возвращает остаток renderer.info.memory.geometries (должен быть 0). */
    dispose(){
      if(disposed)return 0;
      if(raf)root.cancelAnimationFrame(raf);
      dispose(group);if(group)scene.remove(group);group=null;
      const left=renderer.info.memory.geometries;
      disposed=true;imgWait.delete(onImg);if(ro)ro.disconnect();controls.dispose();disposeCache();
      renderer.dispose();if(renderer.forceContextLoss)renderer.forceContextLoss();
      if(renderer.domElement.parentNode)renderer.domElement.parentNode.removeChild(renderer.domElement);
      viewerApi.left=left;return left;
    },
    get disposed(){return disposed;}
  };
  schedule();
  return viewerApi;
}

Z.interior={DIM:{WALL_OUT,WALL_IN,DOOR_W,DOOR_H},build,dispose,disposeCache,layout,finishesOf,viewer,configure,faceLabels,MATERIALS,FURNITURE,FINISHES,WALL_OUT,WALL_IN};
})(typeof globalThis!=='undefined'?globalThis:this);
