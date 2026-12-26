/* shared/citymodel.js — город вокруг района в 3D (этап 17), общий для прототипа и React: дома, улицы, вода и зелень OpenStreetMap из данных карты
   (shared/citymap.js). Объёмы по контуру и высоте, без теней и интерактива: несколько вызовов отрисовки на весь город.
     build(T, o) → Group | null   o: {data — cityMap.data, geo, buildings — корпуса района, env, catalog, spur, radius, y, pal, ring}
     Прямоугольники района и его объектов вырезаются: внутри — собственные улицы и дворы ЖК. */
(function(root){
'use strict';
const Z=root.ZHK3D=root.ZHK3D||{},R=Math.PI/180;
const PAL={built:0x9aa58a,park:0x5f8f4e,wood:0x4f7f45,sport:0x7fa866,water:0x5b9fd0,road:0x8a8d90,big:0x5d6268,path:0xb9b2a4,walls:[0xd9cfbf,0xcfc6b8,0xe3dccf,0xc9b9a4,0xbfc4c8,0xd6c3b0,0xe8e4da],roofs:[0x8b8f94,0x7c8086,0x9a958d],tiles:[0x9b5a43,0x7d6a5b,0x6f7f8c,0x8a4b3d,0x5f7565]};
const W={0:22,1:18,2:14,3:11,4:7.5};
const hash=(x,z)=>{const s=Math.sin(x*12.9898+z*78.233)*43758.5453;return s-Math.floor(s);};
let tex=null;
/** Сетка окон фасада: ячейка 3,2 × 3 м, в углу — чистая стена для домов без окон. */
function facade(T){
  if(tex)return tex;const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,128,128);
  g.fillStyle='#5f6d7c';g.fillRect(34,34,60,58);g.fillStyle='#8fa0b0';g.fillRect(34,34,60,12);g.fillStyle='#f4f1ea';g.fillRect(62,34,5,58);g.fillStyle='rgba(0,0,0,.10)';g.fillRect(0,120,128,8);
  tex=new T.CanvasTexture(c);tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=4;if('colorSpace'in tex)tex.colorSpace='srgb';return tex;}
/** Прямоугольники, занятые районом: кольцо улиц, их концы и объекты. */
function rectsOf(o){
  let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9;const out=[],add=(cx,cz,w,d,rot,pad)=>{const a=(+rot||0)*R,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a)),hw=(w*c+d*s)/2+pad,hd=(w*s+d*c)/2+pad;return[cx-hw,cx+hw,cz-hd,cz+hd];};
  o.buildings.forEach(b=>{if(b.kind!=='residential')return;const g=b.geometry,r=add(b.x,b.z,g?g.length:30,g?g.depth:14,b.rot,0);x0=Math.min(x0,r[0]);x1=Math.max(x1,r[1]);z0=Math.min(z0,r[2]);z1=Math.max(z1,r[3]);});
  if(x0>x1)return null;const p=o.ring==null?28:o.ring,sp=o.spur||0,ring=[x0-p,x1+p,z0-p,z1+p];out.push(ring);
  if(sp){[ring[2],ring[3]-10].forEach(z=>{out.push([ring[0]-sp,ring[0],z-1,z+11],[ring[1],ring[1]+sp,z-1,z+11]);});[ring[0],ring[1]-10].forEach(x=>{out.push([x-1,x+11,ring[2]-sp,ring[2]],[x-1,x+11,ring[3],ring[3]+sp]);});}
  const n=out.length;(o.env||[]).forEach(e=>{if(e.x>ring[0]&&e.x<ring[1]&&e.z>ring[2]&&e.z<ring[3])return;const f=Z.footprint&&Z.handles&&Z.handles(e.type)?Z.footprint(e,o.catalog):{w:e.w||12,d:e.d||12};out.push(add(e.x,e.z,f.w,f.d,e.rot,5));});
  return{ring,list:out,n};}
function build(T,o){
  const D=o.data,M=Z.cityMap;if(!D||!o.geo)return null;const pl=M.place(o.geo,D);if(!pl||!pl.inside)return null;
  const ex=rectsOf(o);if(!ex)return null;const pal=Object.assign({},PAL,o.pal),ring=ex.ring,cx=(ring[0]+ring[1])/2,cz=(ring[2]+ring[3])/2,rad=o.radius||D.detail,y=o.y||0;
  const a=((o.geo.northDeg)||0)*R,co=Math.cos(a),si=Math.sin(a),loc=(X,Y)=>{const dx=X-pl.x,dz=Y-pl.z;return[dx*co+dz*si,-dx*si+dz*co];};
  const pts=P=>{const q=[];for(let i=0;i<P.length;i+=2)q.push(loc(P[i],P[i+1]));return q;},c0=[pl.x+cx*co-cz*si,pl.z+cx*si+cz*co];
  const nearBox=(b,r)=>b[1]>c0[0]-r&&b[0]<c0[0]+r&&b[3]>c0[1]-r&&b[2]<c0[1]+r;
  const hit=(x,z)=>ex.list.some((q,i)=>{const k=i<ex.n?0:4.5;return x>q[0]+k&&x<q[1]-k&&z>q[2]+k&&z<q[3]-k;}),far=(x,z)=>Math.hypot(x-cx,z-cz);
  const g=new T.Group();g.name='city-model';const col=new T.Color(),lin=h=>{col.setHex(h);return[col.r,col.g,col.b];};
  const mats=[],geos=[];
  /* ---------- земля: плоские слои один над другим; порядок рисования вместо разной высоты, чтобы не мерцали вдали ---------- */
  const flat=(order)=>{const pos=[],cl=[],ix=[];return{pos,cl,ix,tri(P,F,c){const n=pos.length/3;P.forEach(p=>{pos.push(p[0],y,p[1]);cl.push(c[0],c[1],c[2]);});F.forEach(f=>{const A=P[f[0]],B=P[f[1]],C=P[f[2]],up=(B[1]-A[1])*(C[0]-A[0])-(B[0]-A[0])*(C[1]-A[1])>0;ix.push(n+f[0],n+f[up?1:2],n+f[up?2:1]);});} /* лицом вверх */,
    done(name){if(!ix.length)return;const ge=new T.BufferGeometry();ge.setAttribute('position',new T.Float32BufferAttribute(pos,3));ge.setAttribute('color',new T.Float32BufferAttribute(cl,3));const nr=new Float32Array(pos.length);for(let i=1;i<nr.length;i+=3)nr[i]=1;ge.setAttribute('normal',new T.BufferAttribute(nr,3));ge.setIndex(ix);
      const m=new T.MeshLambertMaterial({vertexColors:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:0,polygonOffsetUnits:-6-order*2});const me=new T.Mesh(ge,m);me.name=name;me.renderOrder=order;me.receiveShadow=false;me.raycast=()=>{};me.frustumCulled=false;g.add(me);mats.push(m);geos.push(ge);}};};
  const area2=P=>{let s=0;for(let i=0,n=P.length;i<n;i++){const p=P[i],q=P[(i+1)%n];s+=p[0]*q[1]-q[0]*p[1];}return s;};
  const V=p=>new T.Vector2(p[0],p[1]),tris=(P,H)=>T.ShapeUtils.triangulateShape(P.map(V),(H||[]).map(h=>h.map(V)));
  /** Отсечение многоугольника полуплоскостью: axis 0 — x, 1 — z; sign·(p − at) ≥ 0 остаётся. */
  const half=(P,ax,at,sg)=>{const q=[];for(let i=0;i<P.length;i++){const u=P[i],v=P[(i+1)%P.length],du=sg*(u[ax]-at),dv=sg*(v[ax]-at);if(du>=0)q.push(u);if((du>=0)!==(dv>=0)){const t=du/(du-dv);q.push([u[0]+(v[0]-u[0])*t,u[1]+(v[1]-u[1])*t]);}}return q;};
  /** Участок зелени или воды: обрезка по квадрату обзора и по прямоугольникам района. */
  function patch(L,rings,c){
    let P=pts(rings[0]);[[0,cx-rad,1],[0,cx+rad,-1],[1,cz-rad,1],[1,cz+rad,-1]].forEach(h=>{if(P.length>2)P=half(P,...h);});let cut=P.length!==rings[0].length/2;
    for(const q of ex.list){if(P.length<3)return;const b=[Math.min(...P.map(p=>p[0])),Math.max(...P.map(p=>p[0])),Math.min(...P.map(p=>p[1])),Math.max(...P.map(p=>p[1]))];if(b[1]<=q[0]||b[0]>=q[1]||b[3]<=q[2]||b[2]>=q[3])continue;
      const w=[[0,q[0],-1,q[0]-b[0]],[0,q[1],1,b[1]-q[1]],[1,q[2],-1,q[2]-b[2]],[1,q[3],1,b[3]-q[3]]].sort((u,v)=>v[3]-u[3])[0];if(w[3]<=2)return;P=half(P,w[0],w[1],w[2]);cut=true;}
    if(P.length<3||Math.abs(area2(P))<120)return;const H=cut?[]:rings.slice(1).map(pts);let F;try{F=tris(P,H);}catch(e){return;}L.tri(P.concat(...H),F,c);}
  const green=flat(1),water=flat(2);
  [[3,pal.built],[2,pal.wood],[0,pal.park]].forEach(([k,c])=>{const q=lin(c);D.areas.forEach(v=>{if(v.kind===k&&nearBox(v.bb,rad))patch(green,v.rings,q);});});
  D.surf.forEach(v=>{if(v.kind!==1&&nearBox(v.bb,rad))patch(green,v.rings,lin(v.kind===4?pal.sport:pal.wood));});
  const wc=lin(pal.water);D.areas.forEach(v=>{if(v.kind===1&&nearBox(v.bb,rad))patch(water,v.rings,wc);});
  green.done('city-green');water.done('city-water');
  /** Лента вдоль линии; куски внутри прямоугольников района и за радиусом пропускаются. */
  function ribbon(L,P,w,c,r){
    const run=[];let cur=[];const flush=()=>{if(cur.length>1)run.push(cur);cur=[];};
    for(let i=0;i<P.length;i++){const p=P[i],q=P[i+1],ok=u=>!hit(u[0],u[1])&&far(u[0],u[1])<r;if(ok(p))cur.push(p);else flush();if(!q)break;
      const n=Math.ceil(Math.hypot(q[0]-p[0],q[1]-p[1])/12);let was=ok(p);for(let k=1;k<n;k++){const u=[p[0]+(q[0]-p[0])*k/n,p[1]+(q[1]-p[1])*k/n],now=ok(u);if(now!==was){if(now)cur=[u];else{cur.push(u);flush();}was=now;}}}
    flush();run.forEach(l=>{const S=[],F=[];l.forEach((p,i)=>{const u=l[Math.max(0,i-1)],v=l[Math.min(l.length-1,i+1)];let dx=v[0]-u[0],dz=v[1]-u[1],m=Math.hypot(dx,dz)||1;dx/=m;dz/=m;let k=1;if(i&&i<l.length-1){const e=[p[0]-u[0],p[1]-u[1]],n=Math.hypot(e[0],e[1])||1;k=Math.min(1.8,1/Math.max(0.35,Math.abs((e[0]*dx+e[1]*dz)/n)));}
      S.push([p[0]-dz*w/2*k,p[1]+dx*w/2*k],[p[0]+dz*w/2*k,p[1]-dx*w/2*k]);if(i)F.push([i*2-2,i*2-1,i*2],[i*2-1,i*2+1,i*2]);});L.tri(S,F,c);});}
  const small=flat(3),mid=flat(4),big=flat(5),pc=lin(pal.path),rc=lin(pal.road),bc=lin(pal.big);
  D.rivers.forEach(v=>{if(v.w>2&&nearBox(v.bb,rad))ribbon(small,pts(v.P),v.w,wc,rad);});
  D.lines.forEach(v=>{if(v.cls===5&&nearBox(v.bb,Math.min(rad,1100)))ribbon(small,pts(v.P),Math.max(3.4,v.w),pc,Math.min(rad,1100));});
  const rr=[];D.roads.forEach(v=>{const r=v.cls<3?rad*1.25:rad;if(!nearBox(v.bb,r))return;const P=pts(v.P);rr.push(P);ribbon(v.cls<3?big:mid,P,W[v.cls],v.cls<3?bc:rc,r);});
  // концы улиц района продолжаются до ближайшей городской улицы
  const links=[];if(o.spur){const sp=o.spur,mx=[ring[0]+5,ring[1]-5],mz=[ring[2]+5,ring[3]-5];
    [[ring[0]-sp,mz[0],-1,0],[ring[0]-sp,mz[1],-1,0],[ring[1]+sp,mz[0],1,0],[ring[1]+sp,mz[1],1,0],[mx[0],ring[2]-sp,0,-1],[mx[1],ring[2]-sp,0,-1],[mx[0],ring[3]+sp,0,1],[mx[1],ring[3]+sp,0,1]].forEach(([x,z,dx,dz])=>{
      const ax=x-dx*sp,az=z-dz*sp;let best=1e9;rr.forEach(P=>{for(let i=1;i<P.length;i++){const p=P[i-1],q=P[i],ex2=q[0]-p[0],ez=q[1]-p[1],den=dx*ez-dz*ex2;if(Math.abs(den)<1e-6)continue;const t=((p[0]-ax)*ez-(p[1]-az)*ex2)/den,s=((p[0]-ax)*dz-(p[1]-az)*dx)/den;if(s>=0&&s<=1&&t>0&&t<best)best=t;}});
      if(best>sp&&best<sp+330){const e=[ax+dx*best,az+dz*best];links.push(best);ribbon(mid,[[x+dx*0.5,z+dz*0.5],e],8.5,rc,rad);}});}
  small.done('city-small');mid.done('city-streets');big.done('city-roads');
  /* ---------- дома ---------- */
  let cap=0;const list=[];D.houses.forEach(h=>{if(!nearBox(h.bb,rad))return;const p=loc((h.bb[0]+h.bb[1])/2,(h.bb[2]+h.bb[3])/2),d=far(p[0],p[1]);if(d>rad)return;
    const hx=(h.bb[1]-h.bb[0])/2,hz=(h.bb[3]-h.bb[2])/2,r=Math.max(hx,hz);if(d>900&&h.h<9&&hx*hz<30)return; // дальние сараи не видны
    if(ex.list.some(q=>p[0]+r>q[0]&&p[0]-r<q[1]&&p[1]+r>q[2]&&p[1]-r<q[3]))return;let P=pts(h.P);if(P.length<3)return;if(area2(P)>0)P.reverse();list.push({P,h,p});cap+=P.length;});
  const nW=cap*4,wp=new Float32Array(nW*3),wn=new Int8Array(nW*4),wc2=new Uint8Array(nW*4),wu=new Float32Array(nW*2),wi=new Uint32Array(cap*6);let v=0,ii=0;
  const rp=[],rn=[],rcol=[],ri=[],srgb=(h,k)=>{col.setHex(h).multiplyScalar(k);return[Math.min(255,col.r*255),Math.min(255,col.g*255),Math.min(255,col.b*255)];};
  list.forEach(({P,h,p})=>{
    const q=hash(Math.round(p[0]),Math.round(p[1])),H=Math.max(2.6,h.h),low=h.kind===5&&H<9,plain=h.kind===6||h.kind===7||H<3,c=srgb(pal.walls[Math.floor(q*pal.walls.length)],0.86+0.16*hash(p[1],p[0])),n=P.length,rows=Math.max(1,Math.round(H/3));let u=0;
    for(let i=0;i<n;i++){const s=P[i],e=P[(i+1)%n],dx=e[0]-s[0],dz=e[1]-s[1],L=Math.hypot(dx,dz)||1,u1=plain?0:u+Math.max(1,Math.round(L/3.2)),t=plain?0:rows;
      [[s,0,u,0],[e,0,u1,0],[e,H,u1,t],[s,H,u,t]].forEach((k,j)=>{const m=v+j;wp[m*3]=k[0][0];wp[m*3+1]=y+k[1];wp[m*3+2]=k[0][1];wn[m*4]=-dz/L*127;wn[m*4+2]=dx/L*127;wc2[m*4]=c[0];wc2[m*4+1]=c[1];wc2[m*4+2]=c[2];wc2[m*4+3]=255;wu[m*2]=plain?0.02:k[2];wu[m*2+1]=plain?0.5:k[3];});
      wi[ii++]=v;wi[ii++]=v+1;wi[ii++]=v+2;wi[ii++]=v;wi[ii++]=v+2;wi[ii++]=v+3;v+=4;if(!plain)u=u1%64;}
    const b=rp.length/3,rc3=srgb(low?pal.tiles[Math.floor(q*7.3)%pal.tiles.length]:pal.roofs[Math.floor(q*5.1)%pal.roofs.length],0.9+0.2*q),put=(x,Y,z,N)=>{rp.push(x,y+Y,z);rn.push(N[0]*127,N[1]*127,N[2]*127,0);rcol.push(rc3[0],rc3[1],rc3[2],255);};
    if(low&&n<=6){const X=P.reduce((s,k)=>s+k[0],0)/n,Y=P.reduce((s,k)=>s+k[1],0)/n,up=Math.min(2.4,Math.sqrt(Math.abs(area2(P))/2)*0.22); // частный дом — вальмовая крыша
      for(let i=0;i<n;i++){const s=P[i],e=P[(i+1)%n],dx=e[0]-s[0],dz=e[1]-s[1],L=Math.hypot(dx,dz)||1,N=[-dz/L*0.42,0.9,dx/L*0.42],k=rp.length/3;put(s[0],H,s[1],N);put(e[0],H,e[1],N);put(X,H+up,Y,N);ri.push(k,k+1,k+2);}}
    else{P.forEach(k=>put(k[0],H,k[1],[0,1,0]));if(n===4||n===3){ri.push(b,b+1,b+2);if(n===4)ri.push(b,b+2,b+3);}else{let F=[];try{F=tris(P);}catch(e){}F.forEach(f=>{const [i,j,k]=f,A=P[i],B=P[j],C=P[k],s=(B[1]-A[1])*(C[0]-A[0])-(B[0]-A[0])*(C[1]-A[1]);if(s>0)ri.push(b+i,b+j,b+k);else ri.push(b+i,b+k,b+j);});}}});
  const linear=!!(T.ColorManagement&&T.ColorManagement.enabled!==false&&T.REVISION>150); // в three 0.15x+ цвет вершин — линейный; в r128 — как есть
  const mk=(pos,nor,cl,ix,map,name)=>{const ge=new T.BufferGeometry();ge.setAttribute('position',new T.BufferAttribute(pos,3));ge.setAttribute('normal',new T.BufferAttribute(nor,4,true));ge.setAttribute('color',new T.BufferAttribute(cl,4,true));if(map)ge.setAttribute('uv',new T.BufferAttribute(map,2));ge.setIndex(new T.BufferAttribute(ix,1));
    const m=new T.MeshLambertMaterial({vertexColors:true,map:map?facade(T):null}),me=new T.Mesh(ge,m);me.name=name;me.castShadow=me.receiveShadow=false;me.raycast=()=>{};me.frustumCulled=false;g.add(me);mats.push(m);geos.push(ge);};
  if(list.length){mk(wp,wn,wc2,wi,wu,'city-walls');mk(Float32Array.from(rp),Int8Array.from(rn),Uint8Array.from(rcol),Uint32Array.from(ri),null,'city-roofs');}
  g.userData={houses:list.length,tris:Math.round((ii+ri.length)/3),radius:rad,cx,cz,links:links.length,linear,rects:ex.list,dispose(){geos.forEach(q=>q.dispose());mats.forEach(q=>q.dispose());}};
  return g;}
Z.cityModel={build,PAL};
})(typeof globalThis!=='undefined'?globalThis:this);
