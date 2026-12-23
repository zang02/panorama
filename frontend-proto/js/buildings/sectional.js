/* buildings/sectional.js — секционный корпус (контракт 1.2): каждая секция своей высоты, стены с настоящими проёмами,
   окна по фасадным участкам квартир, балконы и лоджии, витрины коммерции, входы со двора с козырьками,
   парапеты и машинные помещения лифтов. Корпус без шаблона (нет geometry) строит прежний builder сетки. */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const {STATUS,MATERIALS}=APP;
const gridBuilder=APP.buildingBuilders.residential;
const WT=0.4;            // толщина стены, м
const GLASS_O=-0.2,FRAME_O=-0.17; // положение стекла и рамы относительно плоскости фасада (внутрь — минус)

/* ---------- сборщик геометрии: много боксов и квадов в одном BufferGeometry ---------- */
function MB(){return{pos:[],nor:[],idx:[]};}
function quad(m,p0,p1,p2,p3,n){
  // порядок вершин подбирается так, чтобы нормаль совпала с n (наружу)
  const ux=p1[0]-p0[0],uy=p1[1]-p0[1],uz=p1[2]-p0[2],vx=p3[0]-p0[0],vy=p3[1]-p0[1],vz=p3[2]-p0[2];
  const cx=uy*vz-uz*vy,cy=uz*vx-ux*vz,cz=ux*vy-uy*vx;
  if(cx*n[0]+cy*n[1]+cz*n[2]<0){const t=p1;p1=p3;p3=t;}
  const b=m.pos.length/3;m.pos.push(...p0,...p1,...p2,...p3);for(let i=0;i<4;i++)m.nor.push(n[0],n[1],n[2]);
  m.idx.push(b,b+1,b+2,b,b+2,b+3);
}
function box(m,x0,x1,y0,y1,z0,z1){
  if(x1-x0<1e-4||y1-y0<1e-4||z1-z0<1e-4)return;
  quad(m,[x1,y0,z0],[x1,y1,z0],[x1,y1,z1],[x1,y0,z1],[1,0,0]);quad(m,[x0,y0,z0],[x0,y1,z0],[x0,y1,z1],[x0,y0,z1],[-1,0,0]);
  quad(m,[x0,y1,z0],[x1,y1,z0],[x1,y1,z1],[x0,y1,z1],[0,1,0]);quad(m,[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1],[0,-1,0]);
  quad(m,[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1],[0,0,1]);quad(m,[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[0,0,-1]);
}
function toGeometry(T,m){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(m.pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(m.nor,3));
  g.setIndex(m.idx.length>65000?new T.Uint32BufferAttribute(m.idx,1):new T.Uint16BufferAttribute(m.idx,1));
  g.computeBoundingSphere();g.computeBoundingBox();return g;
}
/* ---------- цвет ---------- */
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function shade(hex,f){const r=clamp(Math.round((hex>>16&255)*f),0,255),g=clamp(Math.round((hex>>8&255)*f),0,255),b=clamp(Math.round((hex&255)*f),0,255);return r<<16|g<<8|b;}
function mixc(a,b,t){const ch=s=>Math.round((a>>s&255)*(1-t)+(b>>s&255)*t);return ch(16)<<16|ch(8)<<8|ch(0);}
function hash(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}return h>>>0;}
const SIGNS=[0xe8e4dc,0x2b3a4a,0x0f766e,0xb45309,0x7c2d12,0x1e40af,0xf2f2ef];
/* профили окон по материалу: доля ширины пролёта, высота и подоконник — доли высоты этажа */
const PROF={glass:{ww:0.84,h:0.62,s:0.18},clinker:{ww:0.56,h:0.5,s:0.3},stone:{ww:0.6,h:0.52,s:0.28},brick:{ww:0.56,h:0.5,s:0.3},concrete:{ww:0.62,h:0.54,s:0.26},
  acp:{ww:0.66,h:0.58,s:0.24},granite:{ww:0.58,h:0.52,s:0.28},plaster:{ww:0.6,h:0.52,s:0.28}};

function sectional(b,pivot,active){
  const T=this.three,S=this,geo=APP.geometryOf(b);
  const matInfo=MATERIALS[b.material]||MATERIALS.glass,prof=PROF[MATERIALS[b.material]?b.material:'glass'];
  const core0=(b.color!=null)?b.color:matInfo.core,trim0=matInfo.trim;
  const L=geo.length,D=geo.depth,H=geo.floorHeight,G=geo.groundFloorHeight,secs=geo.sections,n=secs.length;
  const units=active.units.filter(u=>u.buildingId===b.id);
  /* высоты этажей секции: по floorY (контракт 1.6); без поля — прежняя формула */
  const fyOf=(sec,f)=>sec.floorY&&sec.floorY[f-1]!=null?sec.floorY[f-1]:(f<=1?0:G+(f-2)*H);
  const fhOf=(sec,f)=>sec.floorY&&sec.floorY[f]!=null&&sec.floorY[f-1]!=null?sec.floorY[f]-sec.floorY[f-1]:(f<=1?G:H);
  const gOf=sec=>fhOf(sec,1);
  const rng0=hash(b.code+'|'+b.id);
  const bySec=secs.map(()=>[]);units.forEach(u=>{if(bySec[u.section-1])bySec[u.section-1].push(u);});

  /* материалы */
  const stdM=(name,color,rough,metal)=>new T.MeshStandardMaterial({name,color,roughness:rough==null?0.7:rough,metalness:metal||0});
  const mats={};
  const wallName='wall_'+(MATERIALS[b.material]?b.material:'glass');
  const secMain=secs.map((s,i)=>stdM(wallName,shade(core0,[1,0.95,1.05,0.98][i%4]),matInfo.rough,matInfo.metal));
  const secAccent=secs.map((s,i)=>stdM(wallName,shade(mixc(core0,trim0,0.55),[1,1.08,0.94,1.03][i%4]),matInfo.rough,matInfo.metal));
  const gKey=b.groundMaterial&&MATERIALS[b.groundMaterial]?b.groundMaterial:null,gInfo=gKey?MATERIALS[gKey]:matInfo;
  // облицовка первого этажа: свой материал (клинкер, камень, гранит…) со своим цветом; без groundMaterial — тёмный вариант материала корпуса
  const gColor=gKey?(gKey==='acp'||gKey==='plaster'?shade(core0,0.8):gInfo.core):mixc(core0,trim0,0.82);
  const mGround=stdM(gKey?'wall_'+gKey:wallName,gColor,gInfo.rough,gInfo.metal);
  mats.trim=stdM('trim',mixc(trim0,0xd8d6d0,0.5),0.6);mats.cap=stdM('trim',0xe4e2dc,0.6);
  mats.frame=stdM('frame',0xeceae4,0.5);mats.dark=stdM('frame',0x20262e,0.5,0.4);mats.roof=stdM('roof',0x555a60,0.95);
  mats.interior=stdM('interior',0x141a24,1);mats.glass=new T.MeshPhysicalMaterial({name:'glass',color:matInfo.glass,transparent:true,opacity:0.4,roughness:0.08,metalness:0.1,depthWrite:false}); // без записи глубины: иначе ограждения и лоджии гасят подсветку окон за ними
  mats.stair=new T.MeshPhysicalMaterial({name:'window',color:0x3b4a5c,transparent:true,opacity:0.88,roughness:0.15,metalness:0.2});
  mats.shop=new T.MeshPhysicalMaterial({name:'shopglass',color:0xcfe3ee,emissive:0x6b5a38,emissiveIntensity:0.35,transparent:true,opacity:0.55,roughness:0.08,metalness:0.1});
  mats.awning=stdM('trim',0x2b3138,0.5,0.3);mats.step=stdM('path',0xaaa292,0.9);mats.door=new T.MeshPhysicalMaterial({name:'door',color:0x101722,metalness:0.4,roughness:0.2});
  const signMats=SIGNS.map(c=>stdM('trim',c,0.55));
  /* фото-текстуры (shared/textures.js): фасад по материалу, цоколь, карнизы и перекрытия, крыльцо; без них — прежние материалы */
  const Z3=window.ZHK3D||{},PH=Z3.photoMat,fid=PH&&Z3.facadeTexId(b.material);
  if(PH){
    const ft=b.material==='clinker'?0.8:b.material==='acp'?1:b.material==='plaster'?0.9:b.material==='granite'?0.6:0.4; // клинкер: цвет корпуса должен читаться сквозь тёмный кирпич; АКП — цвет панелей из color
    if(fid){secMain.forEach(m=>PH(m,fid,{tint:ft}));secAccent.forEach(m=>PH(m,fid,{tint:ft*0.9}));}
    const gid=gKey?(gKey==='clinker'?'proc-clinker':Z3.facadeTexId(gKey)):(fid?(b.material==='stone'?'stone-masonry':'stone-blocks'):null);
    if(gid)PH(mGround,gid,{tint:gKey?({clinker:0.85,granite:0.6,acp:1,plaster:0.9,stone:0.5}[gKey]||0.5):0.3});
    PH(mats.trim,'concrete-smooth',{tint:0.25});PH(mats.cap,'concrete-smooth',{tint:0.15});PH(mats.step,'tiles-sand',{tint:0.3});PH(mats.roof,'concrete-rough',{tint:0.3});}
  // сводка для тестов и отладки (window.__zhk.scene): материал фасада и первого этажа, текстуры, отметки этажей по секциям
  (this.buildStats=this.buildStats||{})[b.id]={code:b.code,material:b.material,groundMaterial:b.groundMaterial||null,facadeTex:secMain[0].userData.photo||null,groundTex:mGround.userData.photo||null,
    wallName:wallName,groundName:mGround.name,floorY:secs.map(sc=>sc.floorY||null),heights:secs.map(sc=>sc.height)};
  const lists=new Map();const B=(mat)=>{if(!lists.has(mat))lists.set(mat,MB());return lists.get(mat);};

  /* фасадная система координат: u вдоль фасада, y вверх, o — вынос наружу от плоскости стены */
  const pt=(side,u,y,o)=>side==='front'?[u,y,D/2+o]:side==='back'?[u,y,-D/2-o]:side==='start'?[-L/2-o,y,u]:[L/2+o,y,u];
  const nrm=side=>side==='front'?[0,0,1]:side==='back'?[0,0,-1]:side==='start'?[-1,0,0]:[1,0,0];
  function fbox(m,side,u0,u1,y0,y1,o0,o1){
    if(side==='front')box(m,u0,u1,y0,y1,D/2+o0,D/2+o1);else if(side==='back')box(m,u0,u1,y0,y1,-D/2-o1,-D/2-o0);
    else if(side==='start')box(m,-L/2-o1,-L/2-o0,y0,y1,u0,u1);else box(m,L/2+o0,L/2+o1,y0,y1,u0,u1);
  }
  const fquad=(m,side,u0,u1,y0,y1,o)=>quad(m,pt(side,u0,y0,o),pt(side,u1,y0,o),pt(side,u1,y1,o),pt(side,u0,y1,o),nrm(side));

  /** Стена с проёмами: колонки между границами проёмов; над и под проёмом — по куску, между ними столбы. */
  function wall(m,side,u0,u1,y0,y1,holes,off){
    const o1=-(off||0),o0=o1-WT;
    const bp=[u0,u1];holes.forEach(h=>{bp.push(clamp(h.u0,u0,u1),clamp(h.u1,u0,u1));});
    const xs=[...new Set(bp.map(v=>Math.round(v*1000)/1000))].sort((a,c)=>a-c);
    let run=null;
    const flush=()=>{if(run){fbox(m,side,run[0],run[1],y0,y1,o0,o1);run=null;}};
    for(let i=0;i<xs.length-1;i++){
      const a=xs[i],c=xs[i+1];if(c-a<1e-4)continue;const mid=(a+c)/2;
      const hs=holes.filter(h=>h.u0<=mid&&h.u1>=mid).sort((p,q)=>p.v0-q.v0);
      if(!hs.length){if(run&&Math.abs(run[1]-a)<1e-4)run[1]=c;else{flush();run=[a,c];}continue;}
      flush();let cur=y0;
      hs.forEach(h=>{if(h.v0>cur+1e-4)fbox(m,side,a,c,cur,h.v0,o0,o1);cur=Math.max(cur,h.v1);});
      if(y1>cur+1e-4)fbox(m,side,a,c,cur,y1,o0,o1);
    }
    flush();
  }
  /** Остекление проёма: стекло и рама (импост у широких). glassM — меш-сборщик стекла, frameM — рамы. */
  function glaze(gm,side,h,opt){
    opt=opt||{};const fm=B(opt.frame||mats.frame),w=h.u1-h.u0,e=opt.bar||0.06,GO=GLASS_O-(opt.off||0),FO=FRAME_O-(opt.off||0);
    fquad(gm,side,h.u0,h.u1,h.v0,h.v1,GO);
    fquad(fm,side,h.u0,h.u0+e,h.v0,h.v1,FO);fquad(fm,side,h.u1-e,h.u1,h.v0,h.v1,FO);
    fquad(fm,side,h.u0,h.u1,h.v0,h.v0+e,FO);fquad(fm,side,h.u0,h.u1,h.v1-e,h.v1,FO);
    (opt.mull||[]).forEach(u=>fquad(fm,side,u-e/2,u+e/2,h.v0,h.v1,FO));
    (opt.trans||[]).forEach(v=>fquad(fm,side,h.u0,h.u1,v-e/2,v+e/2,FO));
    if(opt.sill!==false)fbox(B(mats.frame),side,h.u0-0.06,h.u1+0.06,h.v0-0.05,h.v0+0.015,-0.02-(opt.off||0),0.1-(opt.off||0));
    return w;
  }

  /* дескрипторы фасадов: для секции и стороны — список проёмов (holes) и дополнительные детали */
  const secHoles=secs.map(()=>({front:[],back:[]})),endHoles={start:[],end:[]};
  const unitInfo=new Map(); // id → {gm (сборщик стекла), boxes:[{side,u0,u1,y0,y1}]}
  const unitGlass=new Map();
  function ugm(u){if(!unitGlass.has(u.id))unitGlass.set(u.id,MB());return unitGlass.get(u.id);}
  function addUnitBox(u,side,u0,u1,y0,y1,off){if(!unitInfo.has(u.id))unitInfo.set(u.id,{boxes:[]});unitInfo.get(u.id).boxes.push({side,u0,u1,y0,y1,off:off||0});}
  /* террасы (контракт 1.11): отступы фасада верхнего этажа и боксы садов, настилов, ограждений (js/shared/terraces.js) */
  const TR=(window.ZHK3D||{}).terraces,insets=[];

  /* ---------- квартиры ---------- */
  units.forEach(u=>{
    const sec=secs[u.section-1];if(!sec)return;
    const f=u.floor,y0=fyOf(sec,f),FH=fhOf(sec,f);
    (u.facade||[]).forEach(sp=>{
      const side=sp.side,a=Math.min(sp.from,sp.to),c=Math.max(sp.from,sp.to),w=c-a;
      const tk=u.terrace&&TR?u.terrace.kind:null,tside=u.side==='back'?'back':'front',off=tk==='setback'&&side===tside?u.terrace.depth:0;
      let holesTarget=side==='front'||side==='back'?secHoles[u.section-1][side]:endHoles[side];
      if(!holesTarget)return;
      if(off){const ins={sec:u.section-1,side,u0:a,u1:c,y0,off,holes:[]};insets.push(ins);holesTarget=ins.holes;}
      const gm=ugm(u);
      if(u.category==='commercial'){
        // витрина на всю высоту помещения (потолок: первая линия 4,2 м, вторая 3,9 м; без Unit.ceiling — прежние 3,55 м): ячейки между узкими простенками, импосты ~1,5 м, у одной — дверь
        const Gs=gOf(sec),top=u.ceiling!=null?Math.min(u.ceiling,Gs-0.1):3.55,tall=u.ceiling!=null;
        const nb=Math.max(1,Math.round(w/(tall?3.0:2.7))),bay=w/nb,pier=0.28,doorBay=hash(u.number)%nb;let lo=1e9,hi=-1e9;
        for(let i=0;i<nb;i++){
          const h={u0:a+i*bay+(i===0?0.35:pier/2),u1:a+(i+1)*bay-(i===nb-1?0.35:pier/2),v0:0.14,v1:top};
          holesTarget.push(h);lo=Math.min(lo,h.u0);hi=Math.max(hi,h.u1);
          const nm=tall?Math.max(1,Math.round((h.u1-h.u0)/1.5)):2,mull=[];for(let k=1;k<nm;k++)mull.push(h.u0+(h.u1-h.u0)*k/nm);
          if(!tall)mull.splice(0,mull.length,(h.u0+h.u1)/2);
          glaze(gm,side,h,{frame:i===doorBay?mats.dark:mats.frame,bar:i===doorBay?0.1:0.07,mull,trans:tall?[2.6,top-0.7]:[2.6],sill:false});
          if(i===doorBay)fbox(B(mats.awning),side,h.u0-0.5,h.u1+0.5,tall?3.2:3.5,tall?3.36:3.66,0,1.5);
        }
        const sy0=top+(tall?0.04:0.17),sy1=tall?Math.min(top+0.6,Gs-0.05):top+0.77;
        if(sy1>sy0+0.1)fbox(B(signMats[hash(u.number+'s')%signMats.length]),side,a+0.5,c-0.5,sy0,sy1,0,0.14);
        addUnitBox(u,side,lo,hi,0.14,top);
        return;
      }
      // квартира: окна по ширине пролёта, ~1 окно на 2,9 м
      const nb=Math.max(1,Math.round(w/2.9)),bay=w/nb;
      const slotKey=b.code+u.section+side+Math.round((a-sec.x0)*10)+(sp.side==='start'||sp.side==='end'?'e':'');
      const hv=hash(slotKey);
      const wantBalc=f>1&&!(tk&&tk!=='roof')&&(side==='front'||side==='back')&&bay>=2.3&&((hv%100)<(u.rooms===0?45:78));
      const bi=nb>1?((hv>>7)%nb):0,loggia=((hv>>13)&3)>0;
      let lo=1e9,hi=-1e9,vlo=1e9,vhi=-1e9;
      for(let i=0;i<nb;i++){
        const cb=a+(i+0.5)*bay;let ww=clamp(bay*prof.ww,1.1,2.4),v0=y0+prof.s*FH,v1=v0+prof.h*FH;
        const isB=wantBalc&&i===bi,isT=tk&&tk!=='roof'&&side===tside&&i===Math.floor((nb-1)/2);
        if(isB||isT){ww=Math.max(ww,2.0);v0=y0+0.15;v1=y0+Math.min(2.4,FH-0.5);}
        const h={u0:cb-ww/2,u1:cb+ww/2,v0,v1};holesTarget.push(h);
        glaze(gm,side,h,{off,mull:(isB||isT?[h.u0+ww*0.62]:(ww>1.35?[cb]:[])),trans:(isB||isT?[v0+1.0]:(h.v1-h.v0>1.7?[h.v0+(h.v1-h.v0)*0.7]:[])),sill:!isB&&!isT});
        lo=Math.min(lo,h.u0);hi=Math.max(hi,h.u1);vlo=Math.min(vlo,v0);vhi=Math.max(vhi,v1);
        if(isB){ // лоджия (остеклённая) или открытый балкон; выносится наружу
          const P=loggia?1.5:1.2,wb=clamp(bay-0.25,1.9,3.2),b0=cb-wb/2,b1=cb+wb/2,last=f===sec.floors;
          fbox(B(mats.trim),side,b0,b1,y0-0.05,y0+0.15,0,P);
          if(loggia){
            fbox(B(secAccent[u.section-1]),side,b0,b0+0.14,y0+0.15,y0+FH-0.05,0,P);fbox(B(secAccent[u.section-1]),side,b1-0.14,b1,y0+0.15,y0+FH-0.05,0,P);
            fquad(B(mats.glass),side,b0+0.14,b1-0.14,y0+0.15,y0+FH-0.1,P-0.03);
            const fmm=B(mats.frame);for(let k=1;k<4;k++){const uu=b0+0.14+(b1-b0-0.28)*k/4;fquad(fmm,side,uu-0.025,uu+0.025,y0+0.15,y0+FH-0.1,P-0.025);}
            fquad(fmm,side,b0+0.14,b1-0.14,y0+1.05,y0+1.12,P-0.025);
            if(last)fbox(B(mats.trim),side,b0,b1,y0+FH-0.1,y0+FH+0.1,0,P);
          }else{
            fquad(B(mats.glass),side,b0,b1,y0+0.15,y0+1.1,P-0.03);
            fbox(B(mats.frame),side,b0,b1,y0+1.08,y0+1.14,P-0.07,P);
            fbox(B(mats.frame),side,b0,b0+0.05,y0+0.15,y0+1.14,0,P);fbox(B(mats.frame),side,b1-0.05,b1,y0+0.15,y0+1.14,0,P);
          }
        }
      }
      addUnitBox(u,side,lo,hi,vlo,vhi,off);
    });
  });

  if(TR){const tm=new Map(),mat=q=>{const k=(q.tex||'')+q.c;if(!tm.has(k)){const m=stdM('terrace',q.c,0.9);if(q.tex&&PH)PH(m,q.tex,{tint:q.tex==='terrace-wood'?0.7:0.3});tm.set(k,m);}return tm.get(k);};
    units.forEach(u=>{if(!u.terrace)return;const sec=secs[u.section-1];if(!sec)return;
      const y=u.terrace.kind==='roof'?sec.height+0.25:u.terrace.kind==='garden'?0:fyOf(sec,u.floor)+0.07;
      TR.boxes(u.terrace,{side:u.side,y,seed:u.number}).forEach(q=>box(B(q.glass?mats.glass:mat(q)),q.x0,q.x1,q.y0,q.y1,q.z0,q.z1));});}
  const roofTer=units.filter(u=>u.terrace&&u.terrace.kind==='roof');

  /* ---------- по секциям: интерьер, стены, ядро, вход, крыша ---------- */
  const occluders=[];
  const pivotMeshes=[];
  const entranceOf=si=>(geo.entrances||[]).find(e=>e.section===si+1);
  secs.forEach((sec,si)=>{
    const G=gOf(sec),fb=f=>fyOf(sec,f); // отметки этажей этой секции (floorY)
    const hS=sec.height,first=si===0,last=si===n-1,main=secMain[si],acc=secAccent[si];
    const m=B(main),ma=B(acc),mg=B(mGround),mt=B(mats.trim),mc=B(mats.cap);
    // тёмный объём за окнами (он же перекрывает лучи наведения)
    const lowPrev=si>0&&secs[si-1].height<hS,lowNext=si<n-1&&secs[si+1].height<hS;
    const ix0=sec.x0+(first||lowPrev?WT:0),ix1=sec.x1-(last||lowNext?WT:0);
    const topY=fb(sec.floors),bands=TR?TR.strips(sec,units):[{x0:sec.x0,x1:sec.x1,front:0,back:0}],cut=bands.some(q=>q.front||q.back);
    const dark=(x0,x1,y0,y1,z0,z1)=>{const inner=new T.Mesh(new T.BoxGeometry(x1-x0,y1-y0,z1-z0),mats.interior);inner.position.set((x0+x1)/2,(y0+y1)/2,(z0+z1)/2);pivot.add(inner);occluders.push(inner);};
    if(!cut)dark(ix0,ix1,0,hS,-D/2+WT,D/2-WT);
    else{dark(ix0,ix1,0,topY,-D/2+WT,D/2-WT);bands.forEach(q=>dark(Math.max(ix0,q.x0),Math.min(ix1,q.x1),topY,hS,-D/2+WT+q.back,D/2-WT-q.front));}
    const coreG=(geo.cores||[]).find(c=>c.section===si+1)||{x0:sec.x0+10,x1:sec.x0+16};
    const cx=(coreG.x0+coreG.x1)/2;
    ['front','back'].forEach(side=>{
      const holes=secHoles[si][side].slice();
      const front=side==='front';
      // ядро: вертикаль окон лестницы
      const stairHere=side==='back'||geo.corridor===0;
      if(stairHere){
        const g0=G+0.4,g1=hS-1.0;
        if(g1>g0+2){const h={u0:cx-0.95,u1:cx+0.95,v0:g0,v1:g1};holes.push(h);
          const trans=[];for(let f=2;f<=sec.floors;f++)if(fb(f)>g0+0.3&&fb(f)<g1)trans.push(fb(f),fb(f)+fhOf(sec,f)/2);
          glaze(B(mats.stair),side,h,{trans,bar:0.07,sill:false,mull:[cx]});}
      }
      // вход в подъезд со двора (по данным geometry.entrances)
      const ent=entranceOf(si);
      if(ent&&ent.side===side){
        const ec=(ent.from+ent.to)/2,h={u0:ec-1.9,u1:ec+1.9,v0:0,v1:3.35};holes.push(h);
        glaze(B(mats.shop),side,h,{frame:mats.dark,bar:0.1,mull:[ec-0.65,ec,ec+0.65],trans:[2.45],sill:false});
        // входная группа с пандусом (общий модуль): площадка, ступени, пандус вдоль фасада, поручни, козырёк
        if(globalThis.ZHK3D&&ZHK3D.buildPorch){
          const away=TR?TR.rampDir(ent,sec):(ec<(sec.x0+sec.x1)/2?-1:1),sd=front?1:-1; // направление пандуса в системе корпуса
          const pg=ZHK3D.buildPorch(T,APP.envCatalog&&APP.envCatalog.porch,{rampDir:away*sd,canopyY:3.55});
          pg.position.set(ec,0,sd*D/2);if(!front)pg.rotation.y=Math.PI;pivot.add(pg);
        }else{
          fbox(B(mats.awning),side,ec-2.7,ec+2.7,3.5,3.7,0,1.9);fbox(B(mats.trim),side,ec-2.7,ec+2.7,3.7,3.78,0,1.9);
          fbox(B(mats.step),side,ec-2.2,ec+2.2,0,0.12,0,0.9);fbox(B(mats.step),side,ec-1.9,ec+1.9,0.12,0.24,0,0.5);
          fbox(B(mats.trim),side,ec-2.55,ec-2.45,0,3.5,0,0.25);fbox(B(mats.trim),side,ec+2.45,ec+2.55,0,3.5,0,0.25);
        }
      }
      // подсобные окна первого этажа со стороны двора там, где нет квартир первого этажа
      if(side==='back'&&geo.groundCommercial){
        for(let x=sec.x0+2.4;x<sec.x1-1.4;x+=3.6){
          if(ent&&Math.abs(x-(ent.from+ent.to)/2)<3.4)continue;
          if(bySec[si].some(u=>u.floor===1&&(u.facade||[]).some(q=>q.side==='back'&&x>q.from-0.7&&x<q.to+0.7)))continue; // на первом этаже со двора квартиры
          if(holes.some(o=>o.v0<1&&o.u0<x+0.6&&o.u1>x-0.6))continue; // со стороны двора уже есть витрина второй линии
          const h={u0:x-0.6,u1:x+0.6,v0:2.35,v1:3.15};holes.push(h);glaze(B(mats.stair),side,h,{sill:false,mull:[x]});}
      }
      // отступ верхнего этажа: в плоскости фасада проём на всю квартиру, наружная стена — глубже, по краям щёки
      const own=insets.filter(q=>q.sec===si&&q.side===side);
      own.forEach(q=>{holes.push({u0:q.u0,u1:q.u1,v0:q.y0,v1:hS});wall(m,side,q.u0,q.u1,q.y0,hS,q.holes,q.off);
        [q.u0,q.u1-0.2].forEach(x=>fbox(ma,side,x,x+0.2,q.y0,hS+0.25,-q.off-WT,0));});
      const gh=holes.filter(h=>h.v1<=G+0.01),uh=holes.filter(h=>h.v1>G+0.01);
      wall(mg,side,sec.x0,sec.x1,0,G,gh);
      // выше первого этажа: цветные торцевые простенки секции и основное поле
      const e=0.42;
      wall(m,side,sec.x0+e,sec.x1-e,G,hS,uh);fbox(ma,side,sec.x0,sec.x0+e,G,hS,-WT,0);fbox(ma,side,sec.x1-e,sec.x1,G,hS,-WT,0);
      // поэтажные пояса и карниз
      for(let f=2;f<=sec.floors;f++)fbox(mt,side,sec.x0,sec.x1,fb(f)-0.07,fb(f)+0.07,0,0.07);
      bands.forEach(q=>fbox(mt,side,q.x0,q.x1,hS-0.34,hS,-q[side],0.14-q[side]));
      fbox(mt,side,sec.x0,sec.x1,G-0.08,G+0.08,0,0.1);
    });
    // торцы здания: окна только у угловых квартир
    [first?'start':null,last?'end':null].filter(Boolean).forEach(side=>{
      const holes=endHoles[side].slice();
      // окно в торце коридора на каждом этаже
      if(geo.corridor>0)for(let f=2;f<=sec.floors;f++){const h={u0:-0.6,u1:0.6,v0:fb(f)+0.9,v1:fb(f)+2.2};holes.push(h);glaze(B(mats.stair),side,h,{sill:false,mull:[0]});}
      const u0=-D/2+WT,u1=D/2-WT;
      wall(mg,side,u0,u1,0,G,holes.filter(h=>h.v1<=G+0.01));wall(m,side,u0,u1,G,hS,holes.filter(h=>h.v1>G+0.01));
      for(let f=2;f<=sec.floors;f++)fbox(mt,side,-D/2,D/2,fb(f)-0.07,fb(f)+0.07,0,0.07);
      fbox(mt,side,-D/2,D/2,hS-0.34,hS,0,0.14);
    });
    // ступень: глухой торец более высокой секции над соседней
    if(si<n-1){
      const hn=secs[si+1].height,xb=sec.x1;
      if(hn>hS)box(m,xb,xb+WT,0,hn,-D/2+WT,D/2-WT);else if(hS>hn)box(m,xb-WT,xb,0,hS,-D/2+WT,D/2-WT);
      if(hn!==hS){const hi=Math.max(hn,hS);box(mt,xb-0.07,xb+0.07,hi-0.34,hi,-D/2,D/2);}
    }
    // кровля, парапет, машинное помещение
    bands.forEach(q=>box(B(mats.roof),q.x0,q.x1,hS,hS+0.25,-D/2+q.back,D/2-q.front));
    const pH=0.9,pT=0.25,y0=hS+0.25,y1=y0+pH;
    const hPrev=si>0?secs[si-1].height:-1,hNext=si<n-1?secs[si+1].height:-1;
    bands.forEach(q=>{const zf=D/2-q.front,zb=-D/2+q.back;
      box(m,q.x0,q.x1,y0,y1,zf-pT,zf);box(m,q.x0,q.x1,y0,y1,zb,zb+pT);
      box(mc,q.x0-0.04,q.x1+0.04,y1,y1+0.07,zf-pT-0.06,zf+0.06);box(mc,q.x0-0.04,q.x1+0.04,y1,y1+0.07,zb-0.06,zb+pT+0.06);});
    if(first||hPrev<hS){box(m,sec.x0,sec.x0+pT,y0,y1,-D/2,D/2);box(mc,sec.x0-0.06,sec.x0+pT+0.06,y1,y1+0.07,-D/2,D/2);}
    if(last||hNext<hS){box(m,sec.x1-pT,sec.x1,y0,y1,-D/2,D/2);box(mc,sec.x1-pT-0.06,sec.x1+0.06,y1,y1+0.07,-D/2,D/2);}
    const mr=cx;const mz1=Math.min(coreG.z1,0.9)-0.6;
    box(mg,coreG.x0+0.5,coreG.x1-0.5,y0,y0+3.1,-D/2+0.8,mz1);box(mt,coreG.x0+0.4,coreG.x1-0.4,y0+3.1,y0+3.3,-D/2+0.7,mz1+0.1);
    box(B(mats.door),mr-0.5,mr+0.5,y0,y0+2.0,mz1,mz1+0.05);
    const vr=(hash(b.code+si)%3);
    if(!roofTer.some(u=>u.section===si+1&&u.terrace.plan.some(p=>p[0]<sec.x0+4.6+vr)&&u.terrace.plan.some(p=>p[0]>sec.x0+2.6+vr)&&u.side!=='back')){box(m,sec.x0+3+vr,sec.x0+4.2+vr,y0,y0+1.7,3.5,4.7);box(mc,sec.x0+2.95+vr,sec.x0+4.25+vr,y0+1.7,y0+1.78,3.45,4.75);}
    if(hS===Math.max(...secs.map(s=>s.height))&&si===secs.findIndex(s=>s.height===hS)){ // мачта на самой высокой секции
      box(B(mats.dark),mr+1.0,mr+1.1,y0+3.3,y0+8.5,-D/2+1.2,-D/2+1.3);}
  });

  /** Терраса как часть квартиры: область наведения и подсветка цветом статуса (видна при фильтре террас, наведении и выборе). */
  function terraceMark(u,cfg){
    const sec=secs[u.section-1];if(!sec)return null;
    const t=u.terrace,xs=t.plan.map(p=>p[0]),zs=t.plan.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),z0=Math.min(...zs),z1=Math.max(...zs);
    const y=t.kind==='roof'?hS0(sec):t.kind==='garden'?0:fyOf(sec,u.floor)+0.02,h=t.kind==='garden'?1.8:1.35,e=0.06;
    const geoB=new T.BoxGeometry(x1-x0+2*e,h,z1-z0+2*e),at=[(x0+x1)/2,y+h/2,(z0+z1)/2];
    const fill=new T.Mesh(geoB,new T.MeshBasicMaterial({name:'terraceMark',color:cfg.base,transparent:true,opacity:0.3,depthWrite:false}));
    const line=new T.LineSegments(new T.EdgesGeometry(geoB),new T.LineBasicMaterial({color:cfg.base,transparent:true,opacity:0.95}));
    const g=new T.Group();g.add(fill,line);g.position.set(at[0],at[1],at[2]);g.visible=false;g.renderOrder=2;fill.renderOrder=line.renderOrder=2;pivot.add(g);
    const hb=new T.Mesh(geoB,hitMat);hb.position.set(at[0],at[1],at[2]);hb.visible=false;
    hb.userData={id:u.id,side:u.side,nrm:[0,0,u.side==='back'?-1:1],terrace:t.kind};pivot.add(hb);this.hitboxes.push(hb);
    return {g,fill,line};
  }
  const hS0=sec=>sec.height+0.25;

  /* ---------- мэши ---------- */
  const castMats=new Set([mats.glass,mats.shop,mats.stair]);
  lists.forEach((mb,mat)=>{if(!mb.idx.length)return;
    const mesh=new T.Mesh(toGeometry(T,mb),mat);mesh.castShadow=!castMats.has(mat);mesh.receiveShadow=true;mesh.userData.detail=true;pivot.add(mesh);});
  /* ---------- квартиры: стекло статуса, хитбоксы по фасадным участкам, контур ---------- */
  const hitMat=new T.MeshBasicMaterial({visible:false});
  units.forEach(u=>{
    const info=unitInfo.get(u.id);if(!info||!info.boxes.length)return;
    const cfg=STATUS[u.status]||STATUS.free;
    const gm=new T.MeshPhysicalMaterial({name:'window',color:cfg.base,emissive:cfg.em,emissiveIntensity:0.25,transparent:true,opacity:0.9,roughness:0.12,metalness:0.2});
    const gmb=unitGlass.get(u.id);let first=null;const lines=[];
    if(gmb&&gmb.idx.length){const gmesh=new T.Mesh(toGeometry(T,gmb),gm);gmesh.userData.detail=true;pivot.add(gmesh);}
    info.boxes.forEach((bx,k)=>{
      const o0=-0.12,o1=0.0,w=bx.u1-bx.u0+0.1,h=bx.y1-bx.y0+0.1,d=o1-o0;
      const p0=pt(bx.side,(bx.u0+bx.u1)/2,(bx.y0+bx.y1)/2,(o0+o1)/2-bx.off);
      const alongX=bx.side==='front'||bx.side==='back';
      const hb=new T.Mesh(new T.BoxGeometry(alongX?w:d,h,alongX?d:w),hitMat);hb.position.set(p0[0],p0[1],p0[2]);
      hb.visible=false;hb.userData={id:u.id,side:bx.side,nrm:alongX?[0,0,bx.side==='front'?1:-1]:[bx.side==='end'?1:-1,0,0]};pivot.add(hb);this.hitboxes.push(hb);
      const hx=alongX?w/2:d/2,hy=h/2,hz=alongX?d/2:w/2,c=[p0[0],p0[1],p0[2]];
      const V=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]].map(s=>[c[0]+s[0]*hx,c[1]+s[1]*hy,c[2]+s[2]*hz]);
      [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]].forEach(e=>lines.push(...V[e[0]],...V[e[1]]));
      if(!first){first=hb;}
    });
    const lg=new T.BufferGeometry();lg.setAttribute('position',new T.Float32BufferAttribute(lines,3));
    const edge=new T.LineSegments(lg,new T.LineBasicMaterial({color:cfg.base,transparent:true,opacity:0.7}));pivot.add(edge);
    this.unitMeshes.set(u.id,{grp:first,mat:gm,edges:edge,facade:true,ter:u.terrace&&TR?terraceMark.call(this,u,cfg):null});
  });
  occluders.forEach(o=>this.occluders.push(o));
  return geo;
}

APP.buildingBuilders.residential=function(b,pivot,active){
  if(APP.geometryOf(b))return sectional.call(this,b,pivot,active);
  return gridBuilder.call(this,b,pivot,active);
};
})();
