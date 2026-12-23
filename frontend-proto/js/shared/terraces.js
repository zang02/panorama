/* shared/terraces.js — террасы квартир (контракт 1.11): геометрия из боксов, общая для сцены прототипа, React-сцены и 3D-вида квартиры.
   Без three.js. ZHK3D.terraces = {NAME, SHORT, boxes, rampDir, strips, nameOf}. Координаты — как у Unit.terrace.plan (система корпуса, м). */
(function(root){
'use strict';
const Z=root.ZHK3D=root.ZHK3D||{};
const NAME={garden:'Терраса с садом и живой изгородью',setback:'Открытая терраса (отступ фасада)',roof:'Терраса на кровле',cantilever:'Выносная терраса'};
const SHORT={garden:'Терраса с садом',setback:'Терраса',roof:'Терраса на кровле',cantilever:'Выносная терраса'};
const HEDGE=[0x3f6b35,0x4a7a3c,0x365f30,0x527f42],LAWN=0x6f9a4f,DECK=0xa9805a,STONE=0xb9b4aa,FRAME=0x2f343b,WHITE=0xeceae4,WOOD=0x8a6442,FABRIC=0xe3ddcf,POT=0x6b6f74,LEAF=0x5c8c48;
const TEX={grass:'garden-grass',deck:'terrace-wood',paving:'paving-cobble',hedge:'hedge-leaves'},TEX_M={'garden-grass':2,'terrace-wood':1.6,'paving-cobble':2,'hedge-leaves':1.2},PAVING=0x8a8378;
const HEDGE_H=1.5,HEDGE_T=0.55;
function rng(s){let h=2166136261;s=String(s);for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}return()=>{h=(Math.imul(h,1664525)+1013904223)>>>0;return h/4294967296;};}
/** Боксы террасы. t — Unit.terrace, o: {side:'front'|'back', y — отметка пола, seed, lod — без мебели,
    items — массив: мебель не боксами, а записями {kind:'table'|'sofa'|'pot',x,d,w}, их рисует 3D-вид моделями}.
    → [{x0,x1,y0,y1,z0,z1,c,tex?}|{…,glass:true}]; tex — набор assets/textures, c — цвет без текстуры. */
function boxes(t,o){
  o=o||{};const out=[],rnd=rng(o.seed||t.kind),y=o.y||0,back=o.side==='back';
  const xs=t.plan.map(p=>p[0]),zs=t.plan.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),W=x1-x0,D=t.depth,zn=back?Math.max(...zs):Math.min(...zs),s=back?-1:1;
  // d — расстояние от внутреннего края (у квартиры) наружу
  const add=(a,b,d0,d1,h0,h1,c,g,tex)=>{const p=zn+s*d0,q=zn+s*d1,r={x0:Math.min(a,b),x1:Math.max(a,b),y0:y+h0,y1:y+h1,z0:Math.min(p,q),z1:Math.max(p,q)};if(g)r.glass=true;else r.c=c;if(tex)r.tex=tex;out.push(r);};
  const table=(cx,d,lounge)=>{if(o.items){o.items.push({kind:lounge?'sofa':'table',x:cx,d});return;} // стол и два стула или диван с журнальным столиком
    if(lounge){add(cx-0.9,cx+0.9,d-0.4,d+0.35,0.12,0.42,WOOD);add(cx-0.86,cx+0.86,d-0.3,d+0.33,0.42,0.56,FABRIC);add(cx-0.9,cx+0.9,d-0.42,d-0.26,0.42,0.85,FABRIC);return;}
    add(cx-0.4,cx+0.4,d-0.4,d+0.4,0.72,0.77,WOOD);add(cx-0.05,cx+0.05,d-0.05,d+0.05,0.1,0.72,FRAME);
    [-1,1].forEach(k=>{const a=cx+k*0.72;add(a-0.22,a+0.22,d-0.22,d+0.22,0.42,0.48,FABRIC);add(a-0.18,a+0.18,d-0.18,d+0.18,0.1,0.42,FRAME);add(a+k*0.17,a+k*0.23,d-0.22,d+0.22,0.48,0.88,FABRIC);});};
  const pot=(cx,d,w)=>{if(o.items){for(let i=0,n=Math.max(1,Math.round(w/0.6));i<n;i++)o.items.push({kind:'pot',x:cx-w/2+(i+0.5)*w/n,d});return;}add(cx-w/2,cx+w/2,d-0.2,d+0.2,0.06,0.5,POT);const n=Math.max(1,Math.round(w/0.4));for(let i=0;i<n;i++){const a=cx-w/2+(i+0.5)*w/n,h=0.35+rnd()*0.3;add(a-0.17,a+0.17,d-0.16,d+0.16,0.5,0.5+h,i%2?LEAF:HEDGE[1]);}};
  const rail=(a,b,d0,d1)=>{ // стеклянное ограждение 1,2 м с поручнем
    const alongX=Math.abs(b-a)>Math.abs(d1-d0),e=0.02;
    if(alongX){add(a,b,d0-e,d0+e,0.08,1.12,0,true);add(a,b,d0-0.035,d0+0.035,1.12,1.18,FRAME);const n=Math.max(1,Math.round((b-a)/1.6));for(let i=0;i<=n;i++){const p=a+(b-a)*i/n;add(p-0.025,p+0.025,d0-0.03,d0+0.03,0,1.12,FRAME);}}
    else{add(a-e,a+e,d0,d1,0.08,1.12,0,true);add(a-0.035,a+0.035,d0,d1,1.12,1.18,FRAME);}};
  if(t.kind==='garden'){
    const deck=Math.min(1.7,D*0.48);
    // настил у дома, полоса брусчатки, газон
    add(x0+0.05,x1-0.05,0,deck,0,0.12,DECK,false,TEX.deck);
    add(x0+0.05,x1-0.05,deck,deck+0.5,0,0.07,PAVING,false,TEX.paving);
    add(x0+0.05,x1-0.05,deck+0.5,D-0.05,0,0.05,LAWN,false,TEX.grass);
    // живая изгородь: куртины разной высоты и ширины по трём сторонам
    const run=(len,put)=>{const k=Math.max(1,Math.round(len/0.62));for(let i=0;i<k;i++){const h=HEDGE_H-0.1+rnd()*0.22,w=HEDGE_T/2*(0.9+rnd()*0.2);put(len*i/k,len*(i+1)/k,w,h,HEDGE[Math.floor(rnd()*4)]);}};
    const g=HEDGE_T/2+0.03;
    run(W,(a,b,w,h,c)=>add(x0+a,x0+b,D-g-w,D-g+w,0,h,c,false,TEX.hedge));
    [x0+g,x1-g].forEach(cx=>run(D-HEDGE_T,(a,b,w,h,c)=>add(cx-w,cx+w,a,b,0,h,c,false,TEX.hedge)));
    if(!o.lod){const c=x0+W*0.36;if(W>4)table(c,deck*0.55);if(W>6.5)add(x1-HEDGE_T-1.7,x1-HEDGE_T-0.3,deck+0.6,deck+1.05,0.05,0.42,STONE);}
    return out;
  }
  const slab=t.kind==='cantilever';
  if(slab)add(x0,x1,0,D,-0.22,0.02,WHITE);
  // на кровле дальняя половина — брусчатка, ближняя (зона отдыха) — доска
  const dk=t.kind==='roof'?D*0.6:D;add(x0,x1,0,dk,0.02,0.07,DECK,false,TEX.deck);if(dk<D)add(x0,x1,dk,D,0.02,0.07,PAVING,false,TEX.paving);
  rail(x0,x1,D-0.06,D-0.06);
  if(t.kind!=='setback'){rail(x0+0.04,x0+0.04,0,D-0.06);rail(x1-0.04,x1-0.04,0,D-0.06);}
  if(t.kind==='roof'){rail(x0,x1,0.04,0.04);
    // надстройка над винтовой лестницей
    add(x0+0.25,x0+2.15,0.25,2.25,0.07,2.35,WHITE);add(x0+0.15,x0+2.25,0.15,2.35,2.35,2.5,FRAME);add(x0+2.13,x0+2.19,0.7,1.6,0.07,2.1,FRAME);
    if(!o.lod){table(x0+W*0.55,D*0.35);if(W>6)table(x1-1.6,D*0.7,true);pot(x0+W*0.5,D-0.4,Math.min(2.4,W*0.35));pot(x1-1.0,0.4,1.4);}
  }else if(!o.lod){if(W>5)table(x0+W*0.7,D*0.5);pot(x0+0.75,D-0.35,1.1);pot(x1-0.6,D-0.35,0.8);}
  return out;
}
/** Куда вдоль корпуса уходит пандус входа (−1 к началу, +1 к концу) — как в contract/tools/terraces.py: сады стоят с другой стороны. */
function rampDir(ent,sec){return (ent.from+ent.to)/2<(sec.x0+sec.x1)/2?-1:1;}
/** Полосы верхнего этажа секции: [{x0,x1,front,back}] — на сколько фасад отступает внутрь (отступ у квартир setback). */
function strips(sec,units){
  const ins=units.filter(u=>u.terrace&&u.terrace.kind==='setback'&&u.section===sec.index&&u.floor===sec.floors).map(u=>{const xs=u.plan.map(p=>p[0]);return{x0:Math.min(...xs),x1:Math.max(...xs),side:u.side==='back'?'back':'front',d:u.terrace.depth};});
  const cut=[...new Set([sec.x0,sec.x1,...ins.flatMap(i=>[i.x0,i.x1])].map(v=>Math.round(v*100)/100))].sort((a,b)=>a-b),out=[];
  for(let i=0;i<cut.length-1;i++){const m=(cut[i]+cut[i+1])/2,of=s=>{const h=ins.find(q=>q.side===s&&q.x0<m&&q.x1>m);return h?h.d:0;};out.push({x0:cut[i],x1:cut[i+1],front:of('front'),back:of('back')});}
  return out;
}
Z.terraces={NAME,SHORT,TEX_M,TEX_REF:{'garden-grass':LAWN,'terrace-wood':DECK,'paving-cobble':PAVING,'hedge-leaves':HEDGE[3]},boxes,rampDir,strips,nameOf:t=>t?SHORT[t.kind]||'Терраса':''};
})(typeof globalThis!=='undefined'?globalThis:this);
