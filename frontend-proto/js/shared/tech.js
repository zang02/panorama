/* shared/tech.js — технические данные помещения (этап 16): таблица и слои в 3D-виде (размеры, электрика, вода и вентиляция).
   Размеры берутся из той же раскладки, что и 3D-вид (ZHK3D.interior.layout), сети и материалы — типовые решения для многоквартирного дома:
   это не проектная документация ЖК, о чём сказано в NOTE. Медные жилы: свет 1,5 мм², розетки 2,5 мм², электроплита 6 мм²;
   розеток — не меньше одной на 6 м² комнаты и одной на 10 м² коридора, на кухне — четыре. */
(function(root){
'use strict';
const Z=root.ZHK3D=root.ZHK3D||{};
const LAYERS={dims:'Размеры',electro:'Электрика',water:'Вода и вентиляция'};
const COLOR={light:'#f2b400',socket:'#e0483b',stove:'#a13fd0',data:'#159e93',cold:'#2f7fe0',hot:'#ef6a3a',sewer:'#5b6472',vent:'#94a3b8',dim:'#1f2a44'};
const NOTE='Размеры — по 3D-модели. Сети и материалы — типовые решения, не проект этого ЖК: точные данные впишем из проектной документации.';
const n1=v=>(Math.round(v*100)/100).toString().replace('.',','),mm=v=>Math.round(v*1000)+' мм';
const isPass=r=>r.name==='Прихожая'||r.name==='Холл'||r.name==='Коридор',isKitchen=r=>/^Кухня|^Студия/.test(r.name);
/** Сколько розеток в комнате. */
const sockets=r=>r.wet?1:isKitchen(r)?Math.max(4,Math.ceil(r.area/6)):isPass(r)?Math.max(1,Math.ceil(r.area/10)):r.name==='Гардероб'?1:Math.max(2,Math.ceil(r.area/6));
/** Разделы таблицы: [{id, title, rows: [[название, значение]]}]. finish — выбранная отделка (rough, whitebox, turnkey). */
function specs(u,b,finish){
  const I=Z.interior,L=I.layout(u,b,'turnkey'),D=I.DIM,com=L.commercial,rough=finish==='rough'&&!com,out=[];
  const uniq=l=>[...new Set(l)],wh=w=>w.door?Math.min(L.H-0.4,2.5)-0.05:L.H-0.4-(com?0.15:0.8);
  const wins=uniq(L.windows.map(w=>`${n1(Math.round((w.b-w.a)*10)/10)} × ${n1(Math.round(wh(w)*10)/10)} м${w.door?' (выход на террасу)':''}`));
  const wd=uniq(L.doors.filter(d=>d.kind==='door').map(d=>Math.round(d.w*100)/100)).sort();
  const dims=[['Высота потолка',n1(L.H)+' м'],['Ширина × глубина',`${n1(Math.round(L.W*10)/10)} × ${n1(Math.round(L.Dp*10)/10)} м`],['Наружные и межквартирные стены',mm(D.WALL_OUT)]];
  if(!com&&!rough)dims.push(['Межкомнатные перегородки',mm(D.WALL_IN)]);
  if(!com)dims.push(['Входная дверь',`${n1(D.DOOR_W)} × ${n1(D.DOOR_H)} м`]);
  if(!com&&!rough)dims.push(['Межкомнатные двери',`${wd.map(n1).join(' и ')} × ${n1(D.DOOR_H)} м`]);
  if(com)dims.push(['Вход',`1,6 × ${n1(Math.min(L.H-0.3,2.6))} м`]);
  if(wins.length)dims.push(['Окна',wins.join(', ')]);
  dims.push(['Низ окон от пола',com?'0,15 м':'0,8 м']);
  const co=L.rooms.find(r=>r.name==='Коридор');if(co&&!rough)dims.push(['Ширина коридора',n1(Math.min(co.w,co.d))+' м']);
  out.push({id:'dims',title:'Размеры',rows:dims});
  const n=com?Math.max(4,Math.ceil(L.rooms[0].area/10)):L.rooms.reduce((s,r)=>s+sockets(r),0),done=finish==='turnkey';
  const el=[['Питание','220 В, щиток у входа']];
  if(rough)el.push(['Разводка по квартире','нет: электрика доведена до щитка']);
  else el.push(['Кабель','медный, скрытая проводка'],['Освещение','3 × 1,5 мм², автомат 10 А'],['Розетки','3 × 2,5 мм², автомат 16 А, УЗО'],...(com?[]:[['Электроплита','3 × 6 мм², автомат 32 А']]),
    [done||com?'Точек розеток':'Подрозетников',`${n}, на высоте 0,3 м`],['Выключатели',done||com?'0,9 м от пола':'места под них, 0,9 м от пола'],com?['Интернет','ввод в щиток']:['Интернет и домофон','ввод в щиток, кабель в прихожей']);
  out.push({id:'electro',title:'Электрика',rows:el});
  const wet=L.rooms.filter(r=>r.wet).length;
  const w=[['Стояки воды и канализации',com?'в подсобной зоне':wet>1?`в санузлах (${wet})`:'в санузле']];
  if(rough)w.push(['Разводка воды','нет: выводы у стояков']);else w.push(['Трубы воды','Ø 20 мм, холодная и горячая'],['Канализация','стояк Ø 110 мм, отводы Ø 50 мм']);
  w.push(['Отопление',rough?'стояки и выводы под радиаторы':com?'радиаторы у витрин':`радиаторы под окнами: ${L.windows.filter(q=>!q.door&&q.b-q.a>=0.9).length}`],['Вентиляция',com?'вытяжной канал':'вытяжные каналы в санузле и кухне']);
  out.push({id:'water',title:'Вода, отопление, вентиляция',rows:w});
  out.push({id:'build',title:'Конструкции',rows:[['Каркас','монолитный железобетон'],['Наружные стены','газоблок с утеплителем'],...(rough||com?[]:[['Перегородки','газоблок или кирпич'],]),['Окна','металлопластиковые, двухкамерный стеклопакет']]});
  return out;}
/** Легенда цветов слоя. */
const LEGEND={electro:[['light','Освещение'],['socket','Розетки'],['stove','Плита'],['data','Интернет']],water:[['cold','Холодная'],['hot','Горячая'],['sewer','Канализация'],['vent','Вентканал']],dims:[]};

/** Легенда включённых слоёв on для помещения u: [[цвет, название]]. */
const legend=(on,u)=>Object.keys(LAYERS).filter(k=>on&&on[k]).flatMap(k=>LEGEND[k]).filter(([c])=>c!=='stove'||u.category!=='commercial').map(([c,t])=>[COLOR[c],t]);
/** Слои в 3D: H — помощники interior3d ({box, cylinder, sidePoint, sideLen, freeSides, T}); добавляет группу kind='tech'. */
function draw(ctx,parent,L,u,finish,on,H){
  const T=ctx.THREE,g=new T.Group();g.name='tech';g.userData.kind='tech';parent.add(g);
  const rough=L.open,mats=new Map(),tex=[],stat={wires:0,sockets:0,switches:0,lamps:0,pipes:0,dims:0};
  const M=c=>{if(!mats.has(c)){const m=new T.MeshBasicMaterial({color:H.lin(c),toneMapped:false});ctx.mats.set('tech'+c,m);mats.set(c,m);}return mats.get(c);};
  const ghost=c=>{if(!mats.has('g'+c)){const m=new T.MeshBasicMaterial({color:H.lin(c),transparent:true,opacity:0.22,depthTest:false,depthWrite:false,toneMapped:false});ctx.mats.set('techg'+c,m);mats.set('g'+c,m);}return mats.get('g'+c);};
  const bar=(a,b,c,w)=>{const d=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],l=Math.hypot(d[0],d[1],d[2]);if(l<0.02)return;const geo=new T.BoxGeometry(Math.abs(d[0])+w,Math.abs(d[1])+w,Math.abs(d[2])+w);ctx.geos.push(geo);
    const m=new T.Mesh(geo,M(c));m.position.set((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2);m.renderOrder=6;g.add(m);const h=new T.Mesh(geo,ghost(c));h.position.copy(m.position);h.renderOrder=5;g.add(h);}; // бледная копия видна сквозь стены и мебель
  const run=(p,c,w)=>{for(let i=1;i<p.length;i++)bar(p[i-1],p[i],c,w||0.035);stat.wires++;};
  const cube=(x,y,z,s,c)=>{const geo=new T.BoxGeometry(s,s,s);ctx.geos.push(geo);const m=new T.Mesh(geo,M(c));m.position.set(x,y,z);g.add(m);};
  const label=(text,x,y,z,w,c)=>{if(typeof document==='undefined')return;const cv=document.createElement('canvas');cv.width=8;cv.height=112;let q=cv.getContext('2d');const F='700 56px system-ui,Segoe UI,Arial,sans-serif';q.font=F;
    const tw=Math.min(980,Math.ceil(((q.measureText&&q.measureText(text))||{width:300}).width)+52),x0=0;cv.width=tw;q=cv.getContext('2d');q.font=F;q.fillStyle=c||COLOR.dim;q.beginPath();const r=26;q.moveTo(x0+r,6);q.arcTo(x0+tw,6,x0+tw,106,r);q.arcTo(x0+tw,106,x0,106,r);q.arcTo(x0,106,x0,6,r);q.arcTo(x0,6,x0+tw,6,r);q.closePath();q.fill();
    q.fillStyle='#fff';q.textAlign='center';q.textBaseline='middle';q.fillText(text,tw/2,58,tw-24);const t=H.srgb(new T.CanvasTexture(cv));tex.push(t);const m=new T.SpriteMaterial({map:t,transparent:true,depthTest:false,depthWrite:false,toneMapped:false});ctx.mats.set('techl'+tex.length,m);
    const s=new T.Sprite(m);s.scale.set(0.42*tw/112,0.42,1);s.position.set(x,y,z);s.renderOrder=12;s.userData.techLabel=text;g.add(s);stat.dims++;};
  const en=L.entrance,horiz=en&&(en.wall==='z0'||en.wall==='z1'),co=L.rooms.find(r=>r.name==='Коридор'),wet=L.rooms.filter(r=>r.wet);
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  if(on.dims){
    const y=L.H+0.05,o=0.75,wOut=H.WALL_OUT;
    bar([0,y,L.Dp+o],[L.W,y,L.Dp+o],COLOR.dim,0.03);[0,L.W].forEach(x=>bar([x,y,L.Dp+0.1],[x,y,L.Dp+o+0.15],COLOR.dim,0.03));label(n1(Math.round(L.W*10)/10)+' м',L.W/2,y,L.Dp+o,1.3);
    bar([-o,y,0],[-o,y,L.Dp],COLOR.dim,0.03);[0,L.Dp].forEach(z=>bar([-o-0.15,y,z],[-0.1,y,z],COLOR.dim,0.03));label(n1(Math.round(L.Dp*10)/10)+' м',-o,y,L.Dp/2,1.3);
    bar([L.W+0.5,0,L.Dp],[L.W+0.5,L.H,L.Dp],COLOR.dim,0.03);[0,L.H].forEach(h=>bar([L.W+0.3,h,L.Dp],[L.W+0.7,h,L.Dp],COLOR.dim,0.03));label('Потолок '+n1(L.H)+' м',L.W+0.6,L.H/2,L.Dp,1.9);
    label('Стена '+mm(wOut),L.W+wOut/2,L.H+0.35,L.Dp*0.12,1.7);
    if(en)label((L.commercial?'Вход ':'Дверь ')+n1(en.w)+' × '+n1(L.commercial?Math.min(L.H-0.3,2.6):H.DOOR_H)+' м',horiz?en.c:(en.wall==='x0'?-0.2:L.W+0.2),H.DOOR_H+0.35,horiz?(en.wall==='z0'?-0.2:L.Dp+0.2):en.c,2.0);
    const e=L.edges&&L.edges.filter(q=>q.axis==='z').sort((p,q)=>(q.to-q.from)-(p.to-p.from))[0];if(e)label('Перегородка '+mm(H.WALL_IN),e.fixed,L.H+0.3,(e.from+e.to)/2+0.4,2.2);
    const d=L.doors.filter(q=>q.kind==='door').find(q=>!L.rooms[q.b].wet);if(d)label('Проём '+n1(d.w)+' × '+n1(H.DOOR_H)+' м',d.axis==='x'?d.c:d.fixed,H.DOOR_H+0.3,d.axis==='x'?d.fixed:d.c,2.0);
    const w=L.windows.filter(q=>q.wall==='z1').sort((p,q)=>(q.b-q.a)-(p.b-p.a))[0]||L.windows[0];
    if(w){const hz=w.wall==='z0'||w.wall==='z1',f=w.wall==='z0'?-0.15:w.wall==='z1'?L.Dp+0.15:w.wall==='x0'?-0.15:L.W+0.15,h=w.door?Math.min(L.H-0.4,2.5)-0.05:L.H-0.4-(L.commercial?0.15:0.8);label('Окно '+n1(Math.round((w.b-w.a)*10)/10)+' × '+n1(Math.round(h*10)/10)+' м',hz?(w.a+w.b)/2:f,1.5,hz?f:(w.a+w.b)/2,2.0);}
  }
  // щиток — на стене у входной двери
  let px=0.4,pz=0.2;
  if(en){const s=en.w/2+0.4,r=L.rooms.find(q=>horiz?(en.c>q.x0&&en.c<q.x1&&(en.wall==='z0'?q.z0<1e-6:q.z1>L.Dp-1e-6)):(en.c>q.z0&&en.c<q.z1))||{x0:0,x1:L.W,z0:0,z1:L.Dp};
    if(horiz){px=en.c+s<r.x1-0.15?en.c+s:Math.max(r.x0+0.2,en.c-s);pz=en.wall==='z0'?0.1:L.Dp-0.1;}else{pz=en.c+s<r.z1-0.15?en.c+s:Math.max(r.z0+0.2,en.c-s);px=en.wall==='x0'?0.1:L.W-0.1;}}
  if(on.electro){
    const pg=new T.BoxGeometry(horiz?0.4:0.12,0.55,horiz?0.12:0.4);ctx.geos.push(pg);const pm=new T.Mesh(pg,M('#e8ebef'));pm.position.set(px,1.6,pz);g.add(pm);cube(px,1.6,pz+(horiz?(en&&en.wall==='z1'?-0.05:0.05):0),0.12,COLOR.stove);label('Щиток',px,2.15,pz,1.1,COLOR.stove);
    if(!rough){
      const top=L.H-0.08,zc=co?(co.z0+co.z1)/2:null;
      /** Трасса от щитка к точке комнаты: по коридору, через дверь. k — сдвиг, чтобы линии не сливались. */
      const path=(r,x,z,k)=>{const y=top-k,p=[[px,1.8,pz],[px,y,pz]],d=L.doors.find(q=>q.a===r.id||q.b===r.id);
        if(co&&r!==co){p.push([px,y,zc+k]);if(d){const dx=d.axis==='x'?d.c+k:d.fixed,dz=d.axis==='x'?d.fixed:d.c+k;p.push([dx,y,zc+k],[dx,y,dz]);if(d.axis==='x')p.push([dx,y,z]);else p.push([x,y,dz]);}else p.push([clamp(x,r.x0,r.x1),y,zc+k]);}
        else p.push([px,y,z]);p.push([x,y,z]);return p;};
      L.rooms.forEach(r=>{const cx=(r.x0+r.x1)/2,cz=(r.z0+r.z1)/2;
        run(path(r,cx,cz,0),COLOR.light);cube(cx,top,cz,0.2,COLOR.light);stat.lamps++;
        const d=L.doors.find(q=>q.b===r.id&&q.kind==='door');
        if(d){const s=d.w/2+0.18,t=d.axis==='x'?[clamp(d.c+s,r.x0+0.1,r.x1-0.1),d.fixed+(cz>d.fixed?0.08:-0.08)]:[d.fixed+(cx>d.fixed?0.08:-0.08),clamp(d.c+s,r.z0+0.1,r.z1-0.1)];bar([t[0],top,t[1]],[t[0],0.9,t[1]],COLOR.light,0.025);cube(t[0],0.9,t[1],0.12,COLOR.light);stat.switches++;}
        // розетки — вдоль стен без дверей и окон, по кругу
        let sides=H.freeSides(L,r,true);if(!sides.length)sides=H.freeSides(L,r,false);if(!sides.length)sides=['x0'];
        const n=L.commercial?Math.max(4,Math.ceil(r.area/10)):sockets(r),pts=[];
        for(let i=0;i<n;i++){const s=sides[i%sides.length],k=Math.floor(i/sides.length),m=Math.ceil((n-i%sides.length)/sides.length),p=H.sidePoint(r,s,H.sideLen(r,s)*(k+1)/(m+1),0.09);pts.push(p);}
        const p0=pts[0];run(path(r,p0[0],p0[1],0.1),COLOR.socket);
        pts.forEach((p,i)=>{if(i){const q=pts[i-1];bar([q[0],top-0.1,q[1]],[p[0],top-0.1,q[1]],COLOR.socket,0.03);bar([p[0],top-0.1,q[1]],[p[0],top-0.1,p[1]],COLOR.socket,0.03);}
          bar([p[0],top-0.1,p[1]],[p[0],0.3,p[1]],COLOR.socket,0.025);cube(p[0],0.3,p[1],0.12,COLOR.socket);stat.sockets++;});
        if(isKitchen(r)&&!L.commercial){const s=sides[0],p=H.sidePoint(r,s,H.sideLen(r,s)*0.72,0.09);run(path(r,p[0],p[1],0.2),COLOR.stove,0.05);bar([p[0],top-0.2,p[1]],[p[0],0.6,p[1]],COLOR.stove,0.045);cube(p[0],0.6,p[1],0.16,COLOR.stove);}
        if(/Гостиная|гостиная|Студия|Торговый/.test(r.name)){const s=sides[sides.length-1],p=H.sidePoint(r,s,H.sideLen(r,s)*0.4,0.09);run(path(r,p[0],p[1],0.3),COLOR.data);bar([p[0],top-0.3,p[1]],[p[0],0.3,p[1]],COLOR.data,0.025);cube(p[0],0.3,p[1],0.12,COLOR.data);}
      });}}
  if(on.water){
    const spots=wet.length?wet:[{x0:L.W*0.72,z0:0,x1:L.W,z1:2,name:'',w:2,d:2}],R=[];
    spots.forEach(r=>{const ds=L.doors.filter(d=>d.b===r.id),x=ds.some(d=>d.axis==='z'&&Math.abs(d.fixed-r.x0)<1e-6)?r.x1-0.2:r.x0+0.2,dir=x<(r.x0+r.x1)/2?1:-1,z=(r.z0<1e-6||!ds.some(d=>d.axis==='x'&&Math.abs(d.fixed-r.z0)<1e-6))?r.z0+0.2:r.z1-0.2;
      const v=(dx,c,w)=>bar([x+dir*dx,0,z],[x+dir*dx,L.H+0.25,z],c,w);v(0,COLOR.sewer,0.12);v(0.2,COLOR.cold,0.06);v(0.32,COLOR.hot,0.06);v(0.55,COLOR.vent,0.24);R.push({r,x,z,dir});stat.pipes+=3;
      label('Стояк',x+dir*0.25,L.H+0.55,z,1.1,COLOR.cold);
      if(!rough){const far=dir>0?r.x1-0.12:r.x0+0.12;bar([x+dir*0.2,0.45,z-0.06],[far,0.45,z-0.06],COLOR.cold,0.04);bar([x+dir*0.32,0.55,z-0.06],[far,0.55,z-0.06],COLOR.hot,0.04);bar([x,0.1,z+0.05],[far,0.1,z+0.05],COLOR.sewer,0.08);}});
    const k=L.rooms.find(isKitchen);
    if(k&&!rough&&R.length){const cx=(k.x0+k.x1)/2,q=R.slice().sort((a,b)=>Math.abs(a.x-cx)-Math.abs(b.x-cx))[0],s=(H.freeSides(L,k,true)[0])||'x0',p=H.sidePoint(k,s,H.sideLen(k,s)*0.4,0.12);
      [[0.2,COLOR.cold,0.04,0.5],[0.32,COLOR.hot,0.04,0.6],[0,COLOR.sewer,0.08,0.35]].forEach(([o,c,w,h],i)=>{const y=0.08+i*0.03,x=q.x+q.dir*o,zz=p[1]+(i-1)*0.12;bar([x,y,q.z],[x,y,zz],c,w);bar([x,y,zz],[p[0],y,zz],c,w);bar([p[0],y,zz],[p[0],h,zz],c,w);});stat.pipes+=3;}}
  g.userData.stat=stat;g.userData.tex=tex;return g;}
Z.tech={LAYERS,legend,NOTE,specs,draw,sockets};
})(typeof globalThis!=='undefined'?globalThis:this);
