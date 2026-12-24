/* parking/underground3d.js — подземный паркинг по Building.geometry (контракт 1.3, type=underground):
   плита и стены уровней, колонны, проезды, лестницы, лифты с подписями, рампа, места по статусам и машины на занятых.
   Подземная часть видна только в режиме «Паркинг» (Scene.setParkingMode); на поверхности остаётся въезд (портал рампы).
   Система координат паркинга — как у корпусов; здесь он лежит в pivot корпуса (позиция y=0.2), поэтому root смещён на −0.2. */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const {STATUS}=APP;
const plural=(n,a,b,c)=>{const m=n%100,k=n%10;return m>10&&m<20?c:k===1?a:k>1&&k<5?b:c;};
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


/** Накопитель плоской геометрии на полу (пунктиры, стрелки): один меш на материал. */
function flat(T){
  const pos=[];
  const tri=(a,b,c)=>pos.push(a[0],a[1],a[2],b[0],b[1],b[2],c[0],c[1],c[2]);
  return{
    quad(a,b,c,d){tri(a,b,c);tri(a,c,d);},tri,
    /** пунктир по ломаной: poly [[x,z]…], yAt(x,z), w — ширина, dash/gap — длины */
    dashed(poly,yAt,w,dash,gap){
      for(let i=0;i<poly.length-1;i++){
        const [ax,az]=poly[i],[bx,bz]=poly[i+1],L=Math.hypot(bx-ax,bz-az);if(L<0.1)continue;
        const dx=(bx-ax)/L,dz=(bz-az)/L,nx=-dz*w/2,nz=dx*w/2;
        for(let t=0;t<L-0.05;t+=dash+gap){const t1=Math.min(L,t+dash),x0=ax+dx*t,z0=az+dz*t,x1=ax+dx*t1,z1=az+dz*t1;
          this.quad([x0+nx,yAt(x0,z0),z0+nz],[x1+nx,yAt(x1,z1),z1+nz],[x1-nx,yAt(x1,z1),z1-nz],[x0-nx,yAt(x0,z0),z0-nz]);}
      }
    },
    /** стрелка с остриём в (x,z), направление (dx,dz) — единичный вектор, длина len */
    arrow(x,z,dx,dz,len,wid,yAt){
      const nx=-dz,nz=dx,hl=len*0.45,sw=wid*0.18,bx=x-dx*len,bz=z-dz*len,hx=x-dx*hl,hz=z-dz*hl,P=(px,pz)=>[px,yAt(px,pz),pz];
      this.tri(P(x,z),P(hx+nx*wid/2,hz+nz*wid/2),P(hx-nx*wid/2,hz-nz*wid/2));
      this.quad(P(bx+nx*sw,bz+nz*sw),P(hx+nx*sw,hz+nz*sw),P(hx-nx*sw,hz-nz*sw),P(bx-nx*sw,bz-nz*sw));
    },
    mesh(color,opacity){
      const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
      const m=new T.Mesh(g,new T.MeshBasicMaterial({color,transparent:opacity<1,opacity,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,depthWrite:false}));
      m.renderOrder=3;return m;},
    empty:()=>!pos.length
  };
}
/** Стрелки вдоль ломаной через step метров: пара — основная по ходу полосы и обратная (движение двустороннее). */
function laneArrows(F,F2,poly,yAt,step,len,wid,off){
  let cum=0,next=step/2;
  for(let i=0;i<poly.length-1;i++){
    const [ax,az]=poly[i],[bx,bz]=poly[i+1],L=Math.hypot(bx-ax,bz-az);if(L<0.1)continue;const dx=(bx-ax)/L,dz=(bz-az)/L;
    while(next<cum+L-len){const t=next-cum,x=ax+dx*t,z=az+dz*t;
      F.arrow(x+dx*len/2-dz*off,z+dz*len/2+dx*off,dx,dz,len,wid,yAt);
      F2.arrow(x+dx*len/2+dz*off+0,z+dz*len/2-dx*off,-dx,-dz,len,wid,yAt);
      next+=step;}
    cum+=L;
  }
}
const numTex=new Map();
/** Текстура-подпись номера (К01) для пола кладовой. */
function numTexture(T,text){
  if(numTex.has(text))return numTex.get(text);
  const c=document.createElement('canvas');c.width=128;c.height=64;const g=c.getContext('2d');
  g.font='bold 40px Manrope,Arial,sans-serif';g.textAlign='center';g.textBaseline='middle';g.lineWidth=7;g.strokeStyle='rgba(8,12,24,0.9)';g.strokeText(text,64,34);g.fillStyle='#fff';g.fillText(text,64,34);
  const t=new T.CanvasTexture(c);numTex.set(text,t);return t;
}

function build(S,ctx){
  const T=S.three,b=ctx.b,g=b.geometry,pivot=ctx.pivot,W=g.width,D=g.depth,wall=g.wall||0.3,LH=g.levelHeight||3.3,UH=LH-0.3;
  const root=new T.Group(),under=new T.Group(),surf=new T.Group();root.name='parking-'+b.id;root.position.y=-0.2;under.visible=false;
  root.add(under,surf);pivot.add(root);
  const M=(color,o)=>new T.MeshStandardMaterial(Object.assign({color,roughness:0.9},o||{}));
  const PH=(m,id,o)=>(window.ZHK3D&&ZHK3D.photoMat)?ZHK3D.photoMat(m,id,o):m; // фото-текстуры, без них — прежний материал
  const glass=(c,op)=>M(c,{transparent:true,opacity:op,depthWrite:false});
  root.userData.skipDim=true;const P={b,root,under,surf,levels:[],hit:[],W,D,g,units:ctx.units};
  const box=(par,mat,w,h,d,x,y0,z,ry)=>{const m=new T.Mesh(new T.BoxGeometry(w,h,d),mat);m.position.set(x,y0+h/2,z);if(ry)m.rotation.y=ry;par.add(m);return m;};
  const label=(par,text,x,y,z,o)=>{const sp=S._label(text,Object.assign({sx:4.2,sy:1.2,bg:'rgba(14,92,170,0.9)',fg:'#fff',fs:40},o||{}));sp.position.set(x,y,z);
    sp.material.depthTest=false;sp.renderOrder=20;par.add(sp);return sp;};
  const accTex=accTexture(T);
  const ramp=g.ramp,inner=g.innerRamps||[],hasLanes=Array.isArray(g.lanes)&&g.lanes.length>0;
  const cars=[],pend={};
  const shadowOff=o=>o.traverse(m=>{if(m.isMesh){m.castShadow=false;m.receiveShadow=false;}});

  g.levels.forEach((lv,li)=>{
    const fy=lv.floorY,lg=new T.Group();lg.name='level-'+lv.level;under.add(lg);
    const L={level:lv.level,floorY:fy,group:lg,slabMat:PH(M(0x646a72,{transparent:true,opacity:1}),'concrete-rough',{tint:0.3,gain:0.95,normal:false}),walls:[]};
    // плита уровня: с проёмом внутренней рампы
    (pend[lv.level]||[]).forEach(q=>{label(lg,q.text,q.x,fy+2.5,q.z,{sx:5.4,sy:1.5,bg:'rgba(180,83,9,0.94)'});});
    const holes=inner.filter(r=>r.from===lv.level);
    const sh=new T.Shape();sh.moveTo(-W/2,D/2);sh.lineTo(W/2,D/2);sh.lineTo(W/2,-D/2);sh.lineTo(-W/2,-D/2);sh.closePath();
    holes.forEach(h=>{const p=new T.Path();p.moveTo(h.x0,-h.z0);p.lineTo(h.x1,-h.z0);p.lineTo(h.x1,-h.z1);p.lineTo(h.x0,-h.z1);p.closePath();sh.holes.push(p);});
    const sg=new T.ExtrudeGeometry(sh,{depth:0.3,bevelEnabled:false});sg.rotateX(-Math.PI/2);
    const slab=new T.Mesh(sg,L.slabMat);slab.position.y=fy-0.3;lg.add(slab);
    // проезды: тёмное покрытие и осевая разметка
    const aisleMat=PH(M(0x3d4249),'concrete-rough',{tint:0.7,gain:0.9,normal:false}),mark=new T.MeshBasicMaterial({color:0xe9e5d2,transparent:true,opacity:0.5});
    g.aisles.forEach(a=>{box(lg,aisleMat,a.x1-a.x0,0.02,a.z1-a.z0,(a.x0+a.x1)/2,fy,(a.z0+a.z1)/2);
      if(hasLanes)return;
      const along=(a.x1-a.x0)>(a.z1-a.z0);if(along){for(let x=a.x0+2;x<a.x1-2;x+=5)box(lg,mark,2.4,0.01,0.12,x,fy+0.025,(a.z0+a.z1)/2);}
      else for(let z=a.z0+2;z<a.z1-2;z+=5)box(lg,mark,0.12,0.01,2.4,(a.x0+a.x1)/2,fy+0.025,z);});
    // полосы движения (контракт 1.5): пунктир по оси и пары стрелок (движение двустороннее); въезд — зелёный, спуск — янтарный
    if(hasLanes){
      const mine=g.lanes.filter(l=>l.level===lv.level&&l.kind==='aisle'),flatY=()=>fy+0.04;
      const A=flat(T),A2=flat(T);mine.forEach(l=>{A.dashed(l.points,flatY,0.18,1.6,1.4);laneArrows(A,A2,l.points,flatY,15,2.2,1.1,1.35);});
      if(!A.empty()){const mm=A.mesh(0xe9e5d2,0.7);mm.name='lanes-aisle';lg.add(mm);const m2=A2.mesh(0xe9e5d2,0.38);lg.add(m2);}
      const E=flat(T),E2=flat(T);g.lanes.filter(l=>l.level===lv.level&&l.kind==='entry').forEach(l=>{E.dashed(l.points,flatY,0.22,1.2,0.9);laneArrows(E,E2,l.points,flatY,3.4,1.9,1.1,1.3);});
      if(!E.empty()){const mm=E.mesh(0x4ade80,0.92);mm.name='lanes-entry';lg.add(mm);lg.add(E2.mesh(0x4ade80,0.4));
        const l=g.lanes.find(z=>z.level===lv.level&&z.kind==='entry'),q=l.points[0];label(lg,'Въезд',q[0]-0.5,fy+2.6,q[1]-3.2,{sx:3.6,sy:1.4,bg:'rgba(22,101,52,0.92)'});}
    }
    // стены (прозрачные): на уровне −1 проём въезда рампы
    const wm=glass(0x9aa2ac,0.32);L.wallMat=wm;
    box(lg,wm,W,UH,wall,0,fy,-D/2+wall/2);box(lg,wm,W,UH,wall,0,fy,D/2-wall/2);
    [-1,1].forEach(sx=>{const x=sx*(W/2-wall/2),gate=ramp&&lv.level===1&&((ramp.side==='end')===(sx>0));
      if(gate){box(lg,wm,wall,UH,ramp.z0+D/2,x,fy,(-D/2+ramp.z0)/2);box(lg,wm,wall,UH,D/2-ramp.z1,x,fy,(ramp.z1+D/2)/2);}else box(lg,wm,wall,UH,D,x,fy,0);});
    // колонны — одним InstancedMesh
    const cs=g.columnSize||0.6,cm=new T.InstancedMesh(new T.BoxGeometry(cs,UH,cs),PH(M(0xb9bdc3),'concrete-smooth',{tint:0.3,gain:1.0,normal:false}),g.columns.length),mx=new T.Matrix4();
    g.columns.forEach((c,i)=>{mx.makeTranslation(c[0],fy+UH/2,c[1]);cm.setMatrixAt(i,mx);});lg.add(cm);
    // лестницы и лифтовые холлы
    g.stairs.forEach(s=>{box(lg,M(0xd8c27a,{transparent:true,opacity:0.55}),s.x1-s.x0,UH,s.z1-s.z0,(s.x0+s.x1)/2,fy,(s.z0+s.z1)/2);});
    g.lifts.forEach(l=>{const cx=(l.x0+l.x1)/2,cz=(l.z0+l.z1)/2;
      box(lg,M(0x8ec5ff,{transparent:true,opacity:0.28}),l.x1-l.x0,0.03,l.z1-l.z0,cx,fy,cz);
      box(lg,M(0x3b82f6,{transparent:true,opacity:0.6,emissive:0x1d4ed8,emissiveIntensity:0.25}),2.6,UH,2.6,cx,fy,cz);
      label(lg,l.label,cx,fy+UH+0.9,cz);});
    // внутренняя рампа вниз к следующему уровню: полотно, боковые стенки, разметка, пунктир оси со стрелками, подписи
    holes.forEach(h=>{const next=g.levels[li+1];if(!next)return;
      const len=h.z1-h.z0,wd=h.x1-h.x0,drop=fy-next.floorY,Ls=Math.hypot(len,drop),ang=Math.atan2(drop,len),
        dirPlus=!ramp||((h.z0+h.z1)/2>(ramp.z0+ramp.z1)/2),cx=(h.x0+h.x1)/2,zTop=dirPlus?h.z0:h.z1,zBot=dirPlus?h.z1:h.z0,sg=dirPlus?1:-1;
      const rg=new T.Group();rg.name='inner-ramp-'+lv.level+'-'+next.level;rg.position.set(cx,(fy+next.floorY)/2,(h.z0+h.z1)/2);
      rg.rotation.order='YXZ';rg.rotation.y=dirPlus?0:Math.PI;rg.rotation.x=ang; // локальная +z — вниз по спуску
      under.add(rg);(P.ramps=P.ramps||[]).push({grp:rg,from:lv.level,to:next.level,root:rg});
      const surf=new T.Mesh(new T.BoxGeometry(wd,0.3,Ls),PH(M(0x383d44),'concrete-rough',{tint:0.7,gain:0.9,normal:false}));surf.position.y=-0.15;rg.add(surf);
      // боковые стенки с жёлтой кромкой и поперечные полосы
      const wm=PH(M(0xb9b6ae),'stone-blocks',{tint:0.3,gain:1.1,sizeM:1.4}),cap=new T.MeshBasicMaterial({color:0xf2c230}),stripe=new T.MeshBasicMaterial({color:0xa4aab2});
      [-1,1].forEach(k=>{const w=new T.Mesh(new T.BoxGeometry(0.3,1.1,Ls),wm);w.position.set(k*(wd/2-0.15),0.55,0);rg.add(w);
        const c=new T.Mesh(new T.BoxGeometry(0.34,0.06,Ls),cap);c.position.set(k*(wd/2-0.15),1.13,0);rg.add(c);});
      for(let t=1.2;t<Ls-0.6;t+=2.4){const st=new T.Mesh(new T.BoxGeometry(wd-0.9,0.012,0.22),stripe);st.position.set(0,0.012,-Ls/2+t);rg.add(st);}
      // стоп-линия и жёлтая штриховка у верхней кромки
      const hz=new T.Mesh(new T.BoxGeometry(wd-0.9,0.014,0.5),new T.MeshBasicMaterial({color:0xf2c230}));hz.position.set(0,0.014,-Ls/2+0.4);rg.add(hz);
      // ось спуска (link): пунктир и стрелки вниз по наклону; точка (x,z) → y на полотне
      const yOn=(x,z)=>{if(x<h.x0-0.2||x>h.x1+0.2||z<h.z0-0.01||z>h.z1+0.01)return fy+0.04;const t=Math.min(1,Math.max(0,sg>0?(z-h.z0)/len:(h.z1-z)/len));return fy-drop*t+0.04/Math.cos(ang);};
      const lk=(g.lanes||[]).filter(l=>l.kind==='link'&&l.level===lv.level&&l.to===next.level);
      if(lk.length){const F=flat(T),F2=flat(T);lk.forEach(l=>{F.dashed(l.points,yOn,0.24,1.2,0.8);laneArrows(F,F2,l.points,yOn,3.8,2.0,1.15,1.35);});
        const m1=F.mesh(0xffb020,0.95);m1.name='lanes-link';under.add(m1);const m2=F2.mesh(0xffb020,0.4);under.add(m2);(P.ramps[P.ramps.length-1].extra=[m1,m2]);}
      // подписи: наверху — спуск, внизу (на нижнем уровне) — подъём
      const top=label(lg,'Спуск на −'+next.level+' ↓',cx,fy+2.5,zTop-sg*1.6,{sx:5.4,sy:1.5,bg:'rgba(180,83,9,0.94)'});top.name='ramp-label-down';
      pend[next.level]=(pend[next.level]||[]).concat([{text:'Подъём на −'+lv.level+' ↑',x:cx,z:zBot+sg*2.2}]);
    });
    // места: пластина статуса (она же хитбокс) + контур; машины на занятых
    const walls=new Set();
    // кладовая: ячейка с перегородками и дверью на проезд (дверь — цвета статуса, она же кликабельна)
    const storageCell=(par,u,r,fy,m,pl,seen)=>{
      const w=r.x1-r.x0,d=r.z1-r.z0,H=2.3,th=0.1,cx=(r.x0+r.x1)/2,front=(u.side==='back')?r.z0:r.z1,back=(u.side==='back')?r.z1:r.z0,dw=1.1;
      const wallM=glass(0xcfd6df,0.5);
      const part=(x)=>{const k='x'+Math.round(x*10);if(seen.has(k+'_'+Math.round(r.z0*10)))return;seen.add(k+'_'+Math.round(r.z0*10));box(par,wallM,th,H,d,x,fy,(r.z0+r.z1)/2);};
      part(r.x0);part(r.x1);
      box(par,wallM,w,H,th,cx,fy,back+(back<front?th/2:-th/2));
      const sd=front>back?-1:1,fz=front+sd*th/2;
      box(par,wallM,(w-dw)/2,H,th,r.x0+(w-dw)/4,fy,fz);box(par,wallM,(w-dw)/2,H,th,r.x1-(w-dw)/4,fy,fz);box(par,wallM,dw,H-2.1,th,cx,fy+2.1,fz);
      const door=new T.Mesh(new T.BoxGeometry(dw-0.1,2.1,0.07),m);door.position.set(cx,fy+1.05,front+sd*th/2);door.userData={id:u.id,spot:true};par.add(door);P.hit.push(door);
      const hd=new T.Mesh(new T.BoxGeometry(0.05,0.05,0.12),new T.MeshStandardMaterial({color:0xe2e8f0,metalness:0.6,roughness:0.4}));hd.position.set(cx+dw/2-0.2,fy+1.0,front+sd*(th+0.05));par.add(hd);
      const nt=new T.Mesh(new T.PlaneGeometry(1.7,0.85),new T.MeshBasicMaterial({map:numTexture(T,ZHK3D.numbering.shortOf(u).replace(/^№ /,'')),transparent:true,depthWrite:false}));
      nt.rotation.x=-Math.PI/2;nt.position.set(cx,fy+0.14,(r.z0+r.z1)/2);par.add(nt);
      box(par,glass(0xcfd6df,0.28),w,0.06,d,cx,fy+H,(r.z0+r.z1)/2);
    };
    const lines=[],list=ctx.units.filter(u=>u.floor===lv.level&&u.plan);
    const aisles=g.aisles;
    list.forEach(u=>{
      const r=bb(u.plan),w=r.x1-r.x0,d=r.z1-r.z0,cx=(r.x0+r.x1)/2,cz=(r.z0+r.z1)/2,cfg=STATUS[u.status];
      const m=new T.MeshStandardMaterial({color:cfg.base,emissive:cfg.em,emissiveIntensity:0.35,transparent:true,opacity:0.8,roughness:0.8});
      const pl=new T.Mesh(new T.BoxGeometry(w-0.16,0.08,d-0.16),m);pl.position.set(cx,fy+0.06,cz);pl.userData={id:u.id,spot:true};lg.add(pl);P.hit.push(pl);
      S.unitMeshes.set(u.id,{grp:pl,mat:m,edges:{material:{}}});
      lines.push(r.x0,fy+0.05,r.z0,r.x1,fy+0.05,r.z0,r.x1,fy+0.05,r.z0,r.x1,fy+0.05,r.z1,r.x1,fy+0.05,r.z1,r.x0,fy+0.05,r.z1,r.x0,fy+0.05,r.z1,r.x0,fy+0.05,r.z0);
      if(u.category==='storage'){storageCell(lg,u,r,fy,m,pl,walls);return;}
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
    const surfm=new T.Mesh(rg,PH(new T.MeshStandardMaterial({vertexColors:true,roughness:0.95,name:'asphalt'}),'concrete-rough',{tint:0,gain:0.9,normal:false}));surfm.receiveShadow=true;trench.add(surfm);
    // подпорные стенки: профиль от дна рампы до бордюра выше земли
    const wallM=PH(new T.MeshStandardMaterial({color:0xb9b6ae,roughness:0.92,name:'wall-concrete'}),'stone-blocks',{tint:0.3,gain:1.1,sizeM:1.6});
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
    const po=ramp.portal||{x0:xUp-dirU*8,x1:xUp},px=Math.min(po.x0,po.x1)+0.6+(dirU>0?0:7.2)*0,pcz=zc,dark=new T.MeshStandardMaterial({color:0x2e343b,roughness:0.55,metalness:0.4,name:'metal'}),conc=PH(new T.MeshStandardMaterial({color:0xcfcbc1,roughness:0.9,name:'wall-concrete'}),'concrete-smooth',{tint:0.3});
    const px0=dirU>0?po.x0+1.0:po.x1-1.0;
    [ramp.z0-0.35,ramp.z1].forEach(z=>{const m=new T.Mesh(new T.BoxGeometry(0.55,3.9,0.55),conc);m.position.set(px0,yAtX(px0)+0.0,z+0.175);m.position.y=LIP+3.9/2-0.38+0.0;trench.add(m);});
    function yAtX(x){return yAt((x-xDeep)/(xUp-xDeep));}
    const beam=new T.Mesh(new T.BoxGeometry(0.6,0.7,wd+1.3),conc);beam.position.set(px0,3.6,zc);trench.add(beam);
    const board=S._label('P',{sx:1.9,sy:1.9,bg:'rgba(29,111,209,0.98)',fg:'#fff',fs:62});board.position.set(px0,3.6,zc);board.material.depthTest=true;trench.add(board);
    // шлагбаум у въезда
    const red=new T.MeshStandardMaterial({color:0xd6453d,name:'metal'}),pm=new T.Mesh(new T.BoxGeometry(0.3,1.0,0.3),red);pm.position.set(px0+dirU*1.4,0.9,ramp.z0-0.8);trench.add(pm);
    const arm=new T.Mesh(new T.BoxGeometry(0.1,0.1,wd*0.6),new T.MeshStandardMaterial({color:0xf2f2f2,name:'metal'}));arm.position.set(px0+dirU*1.4,1.35,ramp.z0-0.8+wd*0.3);trench.add(arm);
    // подпись над въездом: кликабельна (вход в режим «Паркинг»)
    const lab=document.createElement('canvas');lab.width=720;lab.height=190;
    const ent={sprite:null,set(n,st){const c2=lab.getContext('2d');c2.clearRect(0,0,720,190);c2.fillStyle='rgba(12,27,58,0.92)';const r=22;c2.beginPath();c2.moveTo(r,4);c2.arcTo(716,4,716,186,r);c2.arcTo(716,186,4,186,r);c2.arcTo(4,186,4,4,r);c2.arcTo(4,4,716,4,r);c2.closePath();c2.fill();
      c2.fillStyle='#1d6fd1';c2.fillRect(14,14,122,162);c2.fillStyle='#fff';c2.font='bold 96px Arial,sans-serif';c2.textAlign='center';c2.textBaseline='middle';c2.fillText('P',75,98);
      c2.textAlign='left';c2.font='bold 44px Manrope,Arial,sans-serif';c2.fillText('Подземный паркинг'+(b.code?' '+b.code:''),156,40);
      c2.fillStyle='#7dd3fc';c2.font='bold 33px Manrope,Arial,sans-serif';c2.fillText(g.levels.length+' '+(g.levels.length>1?'уровня':'уровень')+' · '+(n==null?'':n+' мест свободно'),156,92);
      c2.fillStyle='#fcd34d';c2.fillText(st==null?'':st+' '+plural(st,'кладовая','кладовых','кладовых')+(st%10===1&&st%100!==11?' свободна':' свободно'),156,142);
      if(ent.tex)ent.tex.needsUpdate=true;}};
    ent.tex=new T.CanvasTexture(lab);const sp=new T.Sprite(new T.SpriteMaterial({map:ent.tex,transparent:true,depthWrite:false}));
    const k=S._labelK?S._labelK():1;sp.scale.set(7.4*k,1.95*k,1);sp.position.set(px0,5.9+0.6*k,zc);sp.renderOrder=15;trench.add(sp);ent.sprite=sp;
    const fr=(ctx.units||[]).filter(u=>u.status==='free');ent.set(fr.filter(u=>u.category==='parking').length,fr.filter(u=>u.category==='storage').length);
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
    S.parkingMode=!!on;if(S._trafficVis)S._trafficVis();if(S.pinGroup)S.pinGroup.visible=!on;
    if(on){S._bg=S.scene.background;S._fog=S.scene.fog&&S.scene.fog.color.getHex();S.scene.background=new T.Color(0x0f1626);if(S.scene.fog)S.scene.fog.color.setHex(0x0f1626);
      S._occ=S.occluders;S.occluders=[];S._hbAll=S.hitboxes;
      // квартиры и коммерция не видны и не мешают
      S._hiddenHb=[];walk(S.buildingGroup,o=>{if(o.isMesh&&o.userData.id&&!o.userData.spot&&o.visible){o.visible=false;S._hiddenHb.push(o);}});
      S._hiddenMats=[];S.unitMeshes.forEach(v=>{if(!(v.grp&&v.grp.userData&&v.grp.userData.spot)&&v.mat&&v.mat.visible!==false){v.mat.visible=false;S._hiddenMats.push(v.mat);}
        if(v.edges&&v.edges.visible)v.edges.visible=false;});
      S.labelGroup.visible=false;S.contextGroup.visible=false;S.carGroup.visible=false;if(S.nbGroup)S.nbGroup.visible=false;}
    else{S.scene.background=S._bg;if(S.scene.fog&&S._fog!=null)S.scene.fog.color.setHex(S._fog);S.occluders=S._occ||[];S.hitboxes=S._hbAll||S.hitboxes;
      (S._hiddenHb||[]).forEach(o=>{o.visible=true;});(S._hiddenMats||[]).forEach(m=>{m.visible=true;});S._hiddenMats=[];S._hiddenHb=[];S.labelGroup.visible=true;S.contextGroup.visible=true;S.carGroup.visible=true;if(S.nbGroup)S.nbGroup.visible=true;}
    dim(S,on);
    if(on&&!S.parkSel)S.parkSel=S.parkings[0].b.id;
    S.parkings.forEach(P=>{P.under.visible=on&&P.b.id===S.parkSel;P.surf.visible=!on||P.b.id===S.parkSel;if(P.entry)P.entry.sprite.visible=!on;});
  }
  if(on)setLevel(S,level);
  if(S.onParkingMode)S.onParkingMode(!!on,S.parkLevel||0);
  return true;
}
/** Выбор паркинга очереди (id корпуса-паркинга): рентген, план и места — только выбранного. */
function select(S,id){
  if(!S.parkings||!S.parkings.some(P=>P.b.id===id))return false;S.parkSel=id;
  if(S.parkingMode){S.parkings.forEach(P=>{P.under.visible=P.b.id===id;P.surf.visible=P.b.id===id;});setLevel(S,S.parkLevel||0);if(S.onParkingMode)S.onParkingMode(true,S.parkLevel||0);}
  return true;
}
function setLevel(S,level){
  S.parkLevel=level||0;const hb=[];
  S.parkings.forEach(P=>{const mine=P.b.id===S.parkSel;P.levels.forEach(L=>{const vis=mine&&(!level||L.level===level);L.group.visible=vis;
    L.slabMat.opacity=level?1:(L.level===1?0.3:1);L.wallMat.opacity=level?0.22:0.3;if(vis)hb.push(...P.hit.filter(h=>h.parent===L.group));});
    P.roof.visible=!level&&mine;
    (P.ramps||[]).forEach(R=>{const vis=mine&&(!level||level===R.from||level===R.to);R.grp.visible=vis;(R.extra||[]).forEach(o=>{o.visible=vis;});});});
  S.hitboxes=hb;
}
APP.Parking3D={build,setMode,setLevel,select};
})();
