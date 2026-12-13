/* parking/underground3d.js — подземный паркинг по Building.geometry (контракт 1.3, type=underground):
   плита и стены уровней, колонны, проезды, лестницы, лифты с подписями, рампа, места по статусам и машины на занятых.
   Подземная часть видна только в режиме «Паркинг» (Scene.setParkingMode); на поверхности остаётся въезд (портал рампы).
   Система координат паркинга — как у корпусов; здесь он лежит в pivot корпуса (позиция y=0.2), поэтому root смещён на −0.2. */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const {STATUS}=APP;
const hash=s=>{let h=2166136261;s=String(s);for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}return h>>>0;};
const bb=pl=>{const xs=pl.map(p=>p[0]),zs=pl.map(p=>p[1]);return{x0:Math.min(...xs),x1:Math.max(...xs),z0:Math.min(...zs),z1:Math.max(...zs)};};
const inRect=(r,x,z,pad)=>x>r.x0-pad&&x<r.x1+pad&&z>r.z0-pad&&z<r.z1+pad;

/** Пиктограмма МГН на синем квадрате (canvas-текстура, общая). */
function accTexture(T){
  const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');
  g.fillStyle='#1d6fd1';g.fillRect(0,0,64,64);g.strokeStyle='#fff';g.fillStyle='#fff';g.lineWidth=5;g.lineCap='round';
  g.beginPath();g.arc(28,13,5,0,7);g.fill();g.beginPath();g.moveTo(28,22);g.lineTo(28,38);g.lineTo(42,38);g.lineTo(46,52);g.stroke();
  g.beginPath();g.moveTo(28,28);g.lineTo(40,28);g.stroke();g.beginPath();g.arc(26,42,11,0.6,5.4);g.stroke();
  return new T.CanvasTexture(c);
}

function build(S,ctx){
  const T=S.three,b=ctx.b,g=b.geometry,pivot=ctx.pivot,W=g.width,D=g.depth,wall=g.wall||0.3,LH=g.levelHeight||3.3,UH=LH-0.3;
  const root=new T.Group(),under=new T.Group(),surf=new T.Group();root.name='parking-'+b.id;root.position.y=-0.2;under.visible=false;
  root.add(under,surf);pivot.add(root);
  const M=(color,o)=>new T.MeshStandardMaterial(Object.assign({color,roughness:0.9},o||{}));
  const glass=(c,op)=>M(c,{transparent:true,opacity:op,depthWrite:false});
  root.userData.skipDim=true;const P={b,root,under,surf,levels:[],hit:[],W,D,g,units:ctx.units};
  const box=(par,mat,w,h,d,x,y0,z,ry)=>{const m=new T.Mesh(new T.BoxGeometry(w,h,d),mat);m.position.set(x,y0+h/2,z);if(ry)m.rotation.y=ry;par.add(m);return m;};
  const label=(par,text,x,y,z,o)=>{const sp=S._label(text,Object.assign({sx:4.2,sy:1.2,bg:'rgba(14,92,170,0.9)',fg:'#fff',fs:40},o||{}));sp.position.set(x,y,z);
    sp.material.depthTest=false;sp.renderOrder=20;par.add(sp);return sp;};
  const accTex=accTexture(T);
  const ramp=g.ramp,inner=g.innerRamps||[];
  const cars=[];
  const shadowOff=o=>o.traverse(m=>{if(m.isMesh){m.castShadow=false;m.receiveShadow=false;}});

  g.levels.forEach((lv,li)=>{
    const fy=lv.floorY,lg=new T.Group();lg.name='level-'+lv.level;under.add(lg);
    const L={level:lv.level,floorY:fy,group:lg,slabMat:M(0x646a72,{transparent:true,opacity:1}),walls:[]};
    // плита уровня: с проёмом внутренней рампы
    const holes=inner.filter(r=>r.from===lv.level);
    const sh=new T.Shape();sh.moveTo(-W/2,D/2);sh.lineTo(W/2,D/2);sh.lineTo(W/2,-D/2);sh.lineTo(-W/2,-D/2);sh.closePath();
    holes.forEach(h=>{const p=new T.Path();p.moveTo(h.x0,-h.z0);p.lineTo(h.x1,-h.z0);p.lineTo(h.x1,-h.z1);p.lineTo(h.x0,-h.z1);p.closePath();sh.holes.push(p);});
    const sg=new T.ExtrudeGeometry(sh,{depth:0.3,bevelEnabled:false});sg.rotateX(-Math.PI/2);
    const slab=new T.Mesh(sg,L.slabMat);slab.position.y=fy-0.3;lg.add(slab);
    // проезды: тёмное покрытие и осевая разметка
    const aisleMat=M(0x3d4249),mark=new T.MeshBasicMaterial({color:0xe9e5d2,transparent:true,opacity:0.5});
    g.aisles.forEach(a=>{box(lg,aisleMat,a.x1-a.x0,0.02,a.z1-a.z0,(a.x0+a.x1)/2,fy,(a.z0+a.z1)/2);
      const along=(a.x1-a.x0)>(a.z1-a.z0);if(along){for(let x=a.x0+2;x<a.x1-2;x+=5)box(lg,mark,2.4,0.01,0.12,x,fy+0.025,(a.z0+a.z1)/2);}
      else for(let z=a.z0+2;z<a.z1-2;z+=5)box(lg,mark,0.12,0.01,2.4,(a.x0+a.x1)/2,fy+0.025,z);});
    // стены (прозрачные): на уровне −1 проём въезда рампы
    const wm=glass(0x9aa2ac,0.32);L.wallMat=wm;
    box(lg,wm,W,UH,wall,0,fy,-D/2+wall/2);box(lg,wm,W,UH,wall,0,fy,D/2-wall/2);
    [-1,1].forEach(sx=>{const x=sx*(W/2-wall/2),gate=ramp&&lv.level===1&&((ramp.side==='end')===(sx>0));
      if(gate){box(lg,wm,wall,UH,ramp.z0+D/2,x,fy,(-D/2+ramp.z0)/2);box(lg,wm,wall,UH,D/2-ramp.z1,x,fy,(ramp.z1+D/2)/2);}else box(lg,wm,wall,UH,D,x,fy,0);});
    // колонны — одним InstancedMesh
    const cs=g.columnSize||0.6,cm=new T.InstancedMesh(new T.BoxGeometry(cs,UH,cs),M(0xb9bdc3),g.columns.length),mx=new T.Matrix4();
    g.columns.forEach((c,i)=>{mx.makeTranslation(c[0],fy+UH/2,c[1]);cm.setMatrixAt(i,mx);});lg.add(cm);
    // лестницы и лифтовые холлы
    g.stairs.forEach(s=>{box(lg,M(0xd8c27a,{transparent:true,opacity:0.55}),s.x1-s.x0,UH,s.z1-s.z0,(s.x0+s.x1)/2,fy,(s.z0+s.z1)/2);});
    g.lifts.forEach(l=>{const cx=(l.x0+l.x1)/2,cz=(l.z0+l.z1)/2;
      box(lg,M(0x8ec5ff,{transparent:true,opacity:0.28}),l.x1-l.x0,0.03,l.z1-l.z0,cx,fy,cz);
      box(lg,M(0x3b82f6,{transparent:true,opacity:0.6,emissive:0x1d4ed8,emissiveIntensity:0.25}),2.6,UH,2.6,cx,fy,cz);
      label(lg,l.label,cx,fy+UH+0.9,cz);});
    // внутренняя рампа вниз к следующему уровню
    holes.forEach(h=>{const next=g.levels[li+1];if(!next)return;const len=h.z1-h.z0,drop=fy-next.floorY,Ls=Math.hypot(len,drop),dirPlus=!ramp||((h.z0+h.z1)/2>(ramp.z0+ramp.z1)/2);
      const m=box(lg,M(0x50565e),h.x1-h.x0,0.3,Ls,(h.x0+h.x1)/2,0,(h.z0+h.z1)/2);m.position.y=(fy+next.floorY)/2-0.15;m.rotation.x=Math.atan2(drop,len)*(dirPlus?1:-1);
      });
    // места: пластина статуса (она же хитбокс) + контур; машины на занятых
    const lines=[],list=ctx.units.filter(u=>u.floor===lv.level&&u.plan);
    const aisles=g.aisles;
    list.forEach(u=>{
      const r=bb(u.plan),w=r.x1-r.x0,d=r.z1-r.z0,cx=(r.x0+r.x1)/2,cz=(r.z0+r.z1)/2,cfg=STATUS[u.status];
      const m=new T.MeshStandardMaterial({color:cfg.base,emissive:cfg.em,emissiveIntensity:0.35,transparent:true,opacity:0.8,roughness:0.8});
      const pl=new T.Mesh(new T.BoxGeometry(w-0.16,0.08,d-0.16),m);pl.position.set(cx,fy+0.06,cz);pl.userData={id:u.id,spot:true};lg.add(pl);P.hit.push(pl);
      S.unitMeshes.set(u.id,{grp:pl,mat:m,edges:{material:{}}});
      lines.push(r.x0,fy+0.05,r.z0,r.x1,fy+0.05,r.z0,r.x1,fy+0.05,r.z0,r.x1,fy+0.05,r.z1,r.x1,fy+0.05,r.z1,r.x0,fy+0.05,r.z1,r.x0,fy+0.05,r.z1,r.x0,fy+0.05,r.z0);
      if(u.spotType==='accessible'){const ic=new T.Mesh(new T.PlaneGeometry(0.9,0.9),new T.MeshBasicMaterial({map:accTex}));ic.rotation.x=-Math.PI/2;
        const nearAisle=aisles.some(a=>inRect(a,cx,cz+d/2+0.6,0));ic.position.set(cx,fy+0.12,cz+(nearAisle?1:-1)*(d/2-0.9));lg.add(ic);}
      if(u.status!=='free'){const h=hash(u.id),p=u.status==='sold'?0.85:0.6;
        if((h%1000)/1000<p){const names=['sedan','hatchback-sports','suv','suv-luxury','sedan-sports','van'],model=names[(h>>>8)%names.length];
          const aisleBelow=aisles.some(a=>inRect(a,cx,cz+d/2+1.0,0));const yaw=aisleBelow?180:0; // капотом в стену, к проезду — багажником
          cars.push({model,x:cx+(((h>>>16)%100)/100-0.5)*0.3,z:cz+(((h>>>20)%100)/100-0.5)*0.3,rot:yaw+(((h>>>4)%9)-4)*0.8,y:fy+0.02,lv:L});}}
    });
    const lgm=new T.BufferGeometry();lgm.setAttribute('position',new T.Float32BufferAttribute(lines,3));
    lg.add(new T.LineSegments(lgm,new T.LineBasicMaterial({color:0xffffff,transparent:true,opacity:0.5})));
    P.levels.push(L);
  });
  // кровля паркинга — прозрачная плита
  const topY=g.levels[0].floorY+UH;P.roof=box(under,glass(0xaab1ba,0.1),W,0.3,D,0,topY,0);
  // внешняя рампа, врезанная в землю: спуск с подпорными стенками, портал-рама со знаком P, подпись и шлагбаум (видны всегда)
  if(ramp){
    const sx=ramp.side==='end'?1:-1,x0=ramp.x0,x1=ramp.x1,len=Math.abs(x1-x0),drop=-g.levels[0].floorY,zc=(ramp.z0+ramp.z1)/2,wd=ramp.z1-ramp.z0,TOP=0.16,LIP=0.38;
    const xd=sx>0?x0:x1,xg=sx>0?x1:x0; // xd — глубокий конец (к зданию), xg — у земли... для sx>0 глубокий x0, для sx<0 глубокий x0 тоже (x0 — у здания)
    const xDeep=x0,xUp=x1,dirU=Math.sign(xUp-xDeep)||1,yAt=t=>-drop+(drop+TOP)*t; // t=0 внизу, 1 наверху
    const trench=new T.Group();trench.name='ramp-trench';surf.add(trench);
    // полотно рампы: сетка с затемнением к глубокому концу
    const N=16,pos=[],col=[],idx=[];
    for(let i=0;i<=N;i++){const t=i/N,x=xDeep+(xUp-xDeep)*t,y=yAt(t),c=new T.Color(0x41454c).lerp(new T.Color(0x040405),Math.pow(1-t,0.85));
      [ramp.z0,ramp.z1].forEach(z=>{pos.push(x,y,z);col.push(c.r,c.g,c.b);});}
    for(let i=0;i<N;i++){const a0=i*2,b0=i*2+1,a1=i*2+2,b1=i*2+3;if(dirU>0)idx.push(a0,b0,a1,b0,b1,a1);else idx.push(a0,a1,b0,b0,a1,b1);}
    const rg=new T.BufferGeometry();rg.setAttribute('position',new T.Float32BufferAttribute(pos,3));rg.setAttribute('color',new T.Float32BufferAttribute(col,3));rg.setIndex(idx);rg.computeVertexNormals();
    const surfm=new T.Mesh(rg,new T.MeshStandardMaterial({vertexColors:true,roughness:0.95,name:'asphalt'}));surfm.receiveShadow=true;trench.add(surfm);
    // подпорные стенки: профиль от дна рампы до бордюра выше земли
    const wallM=new T.MeshStandardMaterial({color:0xb9b6ae,roughness:0.92,name:'wall-concrete'});
    const wall=(z)=>{const sh=new T.Shape();sh.moveTo(xDeep,-drop-0.3);sh.lineTo(xUp,TOP-0.3);sh.lineTo(xUp,LIP);sh.lineTo(xDeep,LIP);sh.closePath();
      const e=new T.ExtrudeGeometry(sh,{depth:0.35,bevelEnabled:false}),m=new T.Mesh(e,wallM);m.position.z=z;m.castShadow=m.receiveShadow=true;trench.add(m);
      // жёлто-чёрная кромка по верху стенки
      const cap=new T.Mesh(new T.BoxGeometry(len,0.04,0.37),new T.MeshStandardMaterial({color:0xf2c230,roughness:0.6,name:'line'}));cap.position.set((xDeep+xUp)/2,LIP+0.02,z+0.175);trench.add(cap);};
    wall(ramp.z0-0.35);wall(ramp.z1);
    // торцевая стена у здания с чёрным проёмом в гараж
    const endW=new T.Mesh(new T.BoxGeometry(0.4,drop+LIP+0.3,wd+0.7),wallM);endW.position.set(xDeep-dirU*0.2,(-drop-0.3+LIP)/2,zc);trench.add(endW);
    const mouth=new T.Mesh(new T.PlaneGeometry(wd-0.6,2.7),new T.MeshBasicMaterial({color:0x07080a}));mouth.position.set(xDeep+dirU*0.02,-drop+1.35,zc);mouth.rotation.y=dirU>0?Math.PI/2:-Math.PI/2;trench.add(mouth);
    const mfr=new T.MeshStandardMaterial({color:0x2b3036,roughness:0.6,metalness:0.5,name:'metal'});
    [[0.12,2.8,0.18,xDeep+dirU*0.05,-drop,ramp.z0+0.25],[0.12,2.8,0.18,xDeep+dirU*0.05,-drop,ramp.z1-0.25]].forEach(a=>{const m=new T.Mesh(new T.BoxGeometry(a[0],a[1],a[2]),mfr);m.position.set(a[3],a[4]+a[1]/2,a[5]);trench.add(m);});
    // разметка: осевая пунктирная и поперечные полосы
    const mk=new T.MeshBasicMaterial({color:0xe9e5d2}),ang=Math.atan2(drop+TOP,len)*dirU,Ls=Math.hypot(len,drop+TOP);
    for(let t=0.06;t<0.97;t+=0.075){const x=xDeep+(xUp-xDeep)*t,y=yAt(t)+0.02;const m=new T.Mesh(new T.BoxGeometry(Ls*0.04,0.012,0.14),mk);m.position.set(x,y,zc);m.rotation.z=ang;trench.add(m);}
    for(let t=0.1;t<0.97;t+=0.14){const x=xDeep+(xUp-xDeep)*t,y=yAt(t)+0.02;const m=new T.Mesh(new T.BoxGeometry(0.22,0.012,wd-0.8),new T.MeshBasicMaterial({color:0x6b7077}));m.position.set(x,y,zc);m.rotation.z=ang;trench.add(m);}
    // портал-рама над въездом (габарит 2,5 м), знак P и подпись
    const po=ramp.portal||{x0:xUp-dirU*8,x1:xUp},px=Math.min(po.x0,po.x1)+0.6+(dirU>0?0:7.2)*0,pcz=zc,dark=new T.MeshStandardMaterial({color:0x2e343b,roughness:0.55,metalness:0.4,name:'metal'}),conc=new T.MeshStandardMaterial({color:0xcfcbc1,roughness:0.9,name:'wall-concrete'});
    const px0=dirU>0?po.x0+1.0:po.x1-1.0;
    [ramp.z0-0.35,ramp.z1].forEach(z=>{const m=new T.Mesh(new T.BoxGeometry(0.55,3.9,0.55),conc);m.position.set(px0,yAtX(px0)+0.0,z+0.175);m.position.y=LIP+3.9/2-0.38+0.0;trench.add(m);});
    function yAtX(x){return yAt((x-xDeep)/(xUp-xDeep));}
    const beam=new T.Mesh(new T.BoxGeometry(0.6,0.7,wd+1.3),conc);beam.position.set(px0,3.6,zc);trench.add(beam);
    const board=S._label('P',{sx:1.9,sy:1.9,bg:'rgba(29,111,209,0.98)',fg:'#fff',fs:62});board.position.set(px0,3.6,zc);board.material.depthTest=true;trench.add(board);
    // шлагбаум у въезда
    const red=new T.MeshStandardMaterial({color:0xd6453d,name:'metal'}),pm=new T.Mesh(new T.BoxGeometry(0.3,1.0,0.3),red);pm.position.set(px0+dirU*1.4,0.9,ramp.z0-0.8);trench.add(pm);
    const arm=new T.Mesh(new T.BoxGeometry(0.1,0.1,wd*0.6),new T.MeshStandardMaterial({color:0xf2f2f2,name:'metal'}));arm.position.set(px0+dirU*1.4,1.35,ramp.z0-0.8+wd*0.3);trench.add(arm);
    // подпись над въездом: кликабельна (вход в режим «Паркинг»)
    const lab=document.createElement('canvas');lab.width=720;lab.height=150;
    const ent={sprite:null,set(n){const c2=lab.getContext('2d');c2.clearRect(0,0,720,150);c2.fillStyle='rgba(12,27,58,0.92)';const r=22;c2.beginPath();c2.moveTo(r,4);c2.arcTo(716,4,716,146,r);c2.arcTo(716,146,4,146,r);c2.arcTo(4,146,4,4,r);c2.arcTo(4,4,716,4,r);c2.closePath();c2.fill();
      c2.fillStyle='#1d6fd1';c2.fillRect(14,14,122,122);c2.fillStyle='#fff';c2.font='bold 96px Arial,sans-serif';c2.textAlign='center';c2.textBaseline='middle';c2.fillText('P',75,78);
      c2.textAlign='left';c2.font='bold 44px Manrope,Arial,sans-serif';c2.fillText('Подземный паркинг',156,48);
      c2.fillStyle='#7dd3fc';c2.font='bold 34px Manrope,Arial,sans-serif';c2.fillText(g.levels.length+' '+(g.levels.length>1?'уровня':'уровень')+' · '+(n==null?'':n+' свободно'),156,102);
      if(ent.tex)ent.tex.needsUpdate=true;}};
    ent.tex=new T.CanvasTexture(lab);const sp=new T.Sprite(new T.SpriteMaterial({map:ent.tex,transparent:true,depthWrite:false}));
    const k=S._labelK?S._labelK():1;sp.scale.set(7.4*k,1.54*k,1);sp.position.set(px0,5.9+0.4*k,zc);sp.renderOrder=15;trench.add(sp);ent.sprite=sp;
    const free=(ctx.units||[]).filter(u=>u.category==='parking'&&u.status==='free').length;ent.set(free);
    // область клика: подпись + проём рампы
    const hit=new T.Mesh(new T.BoxGeometry(len,6,wd+1),new T.MeshBasicMaterial({visible:false}));hit.position.set((xDeep+xUp)/2,2,zc);hit.visible=false;hit.userData.parkEntry=true;trench.add(hit);sp.userData.parkEntry=true;
    P.entry=ent;P.entryHits=[hit,sp];P.trench=trench;
    // отверстие в земле под рампу (мировой прямоугольник считает site.js по geometry.ramp)
  }
  // машины на занятых местах — GLB Kenney, по уровням
  if(APP.Cars){APP.Cars.catalog().then(cc=>{if(!cc||!root.parent)return;
    const by=new Map();cars.forEach(c=>{if(!by.has(c.lv))by.set(c.lv,[]);by.get(c.lv).push(c);});
    by.forEach((list,L)=>{const cg=new T.Group();cg.name='cars';L.group.add(cg);L.cars=cg;APP.Cars.place(cg,list).then(()=>shadowOff(cg));});});}
  shadowOff(under);
  (S.parkings=S.parkings||[]).push(P);
  return P;
}

/* ---------- режим «Паркинг» ---------- */
const mats=new Map(); // материал → исходное состояние
const walk=(o,fn)=>{if(o.userData&&o.userData.skipDim)return;fn(o);o.children.forEach(c=>walk(c,fn));};
function dim(S,on){
  const ground=S.scene.children.find(o=>o.children&&o.children[0]&&o.children[0].material&&o.children[0].material.name==='ground');
  [ground,S.siteGroup,S.buildingGroup,S.envGroup,S.contextGroup,S.carGroup].filter(Boolean).forEach(grp=>walk(grp,o=>{
    if(!o.isMesh)return;
    (Array.isArray(o.material)?o.material:[o.material]).forEach(m=>{if(!m)return;
      if(on){if(!mats.has(m))mats.set(m,{t:m.transparent,o:m.opacity,d:m.depthWrite});
        m.transparent=true;m.opacity=Math.min(m.opacity,grp===S.buildingGroup?0.05:0.1);m.depthWrite=false;}
      else if(mats.has(m)){const s=mats.get(m);m.transparent=s.t;m.opacity=s.o;m.depthWrite=s.d;}});
    if(on){o.userData.cs=o.castShadow;o.castShadow=false;}else if(o.userData.cs!==undefined){o.castShadow=o.userData.cs;}
  }));
  if(!on)mats.clear();
}
/** Включает/выключает режим «Паркинг»; level — показать один уровень (1, 2…) либо 0/null — все. */
function setMode(S,on,level){
  const T=S.three;
  if(!S.parkings||!S.parkings.length)return false;
  if(!!S.parkingMode!==!!on){
    S.parkingMode=!!on;
    if(on){S._bg=S.scene.background;S._fog=S.scene.fog&&S.scene.fog.color.getHex();S.scene.background=new T.Color(0x0f1626);if(S.scene.fog)S.scene.fog.color.setHex(0x0f1626);
      S._occ=S.occluders;S.occluders=[];S._hbAll=S.hitboxes;
      // квартиры и коммерция не видны и не мешают
      S._hiddenHb=[];walk(S.buildingGroup,o=>{if(o.isMesh&&o.userData.id&&!o.userData.spot&&o.visible){o.visible=false;S._hiddenHb.push(o);}});
      S._hiddenMats=[];S.unitMeshes.forEach(v=>{if(!(v.grp&&v.grp.userData&&v.grp.userData.spot)&&v.mat&&v.mat.visible!==false){v.mat.visible=false;S._hiddenMats.push(v.mat);}
        if(v.edges&&v.edges.visible)v.edges.visible=false;});
      S.labelGroup.visible=false;S.contextGroup.visible=false;S.carGroup.visible=false;}
    else{S.scene.background=S._bg;if(S.scene.fog&&S._fog!=null)S.scene.fog.color.setHex(S._fog);S.occluders=S._occ||[];S.hitboxes=S._hbAll||S.hitboxes;
      (S._hiddenHb||[]).forEach(o=>{o.visible=true;});(S._hiddenMats||[]).forEach(m=>{m.visible=true;});S._hiddenMats=[];S._hiddenHb=[];S.labelGroup.visible=true;S.contextGroup.visible=true;S.carGroup.visible=true;}
    dim(S,on);
    S.parkings.forEach(P=>{P.under.visible=on;if(P.entry)P.entry.sprite.visible=!on;});
  }
  if(on)setLevel(S,level);
  if(S.onParkingMode)S.onParkingMode(!!on,S.parkLevel||0);
  return true;
}
function setLevel(S,level){
  S.parkLevel=level||0;const hb=[];
  S.parkings.forEach(P=>{P.levels.forEach(L=>{const vis=!level||L.level===level;L.group.visible=vis;
    L.slabMat.opacity=level?1:(L.level===1?0.3:1);L.wallMat.opacity=level?0.22:0.3;if(vis)hb.push(...P.hit.filter(h=>h.parent===L.group));});
    P.roof.visible=!level;});
  S.hitboxes=hb;
}
APP.Parking3D={build,setMode,setLevel};
})();
