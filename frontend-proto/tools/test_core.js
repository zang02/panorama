const fs=require('fs'),path=require('path');
const THREE=require(process.env.THREE_PATH||'three');
const R=require('path').resolve(__dirname,'..')+'/';
const ctx=new Proxy({},{get:(t,k)=>k==='createLinearGradient'?()=>({addColorStop(){}}):()=>{}});
const els=[];
global.document={createElement:()=>({getContext:()=>ctx,width:0,height:0,style:{},remove(){}}),head:{appendChild(){}},body:{appendChild(e){els.push(e)}},getElementById:()=>null};
global.window=global;global.THREE=THREE;
const store={};global.localStorage={getItem:k=>store[k]||null,setItem:(k,v)=>store[k]=v};
global.innerWidth=1200;global.innerHeight=800;global.getComputedStyle=()=>({getPropertyValue:()=>''});
const html=fs.readFileSync(R+(process.argv[2]||'index.html'),'utf8');
const srcs=[...html.matchAll(/<script src="(js\/[^"]+)"/g)].map(m=>m[1]);
srcs.forEach(s=>require(R+s));
const S=APP.Scene;S.three=THREE;S.scene=new THREE.Scene();
S.buildingGroup=new THREE.Group();S.envGroup=new THREE.Group();S.labelGroup=new THREE.Group();
let fails=0;const ok=(n,c)=>{console.log((c?'PASS ':'FAIL ')+n);if(!c)fails++};
try{S._terrain();const st=APP.load();S.rebuild(st.active);ok('base rebuild '+S.hitboxes.length+' hitboxes',S.hitboxes.length>50);
 for(const pt of ['above','underground','guest']){const c=APP.makeComplex('t');c.buildings[2].ptype=pt;S.rebuild(c);ok('parking '+pt,S.hitboxes.length>50);}
 for(const fr of Object.keys(APP.FRAMES))for(const m of Object.keys(APP.MATERIALS)){const c=APP.makeComplex('t');c.buildings[0].frame=fr;c.buildings[0].material=m;S.rebuild(c);}
 ok('all frames x materials',true);
 for(const t of Object.keys(APP.ENV_TYPES)){const c=APP.makeComplex('t');c.env=[{id:'e1',type:t,name:t,x:0,z:0,rot:0}];if(t==='installation')c.env[0].customCss='.zhk-inst{--obj-color:red}';S.rebuild(c);}
 ok('all env types ('+Object.keys(APP.ENV_TYPES).length+')',true);
}catch(e){ok('build: '+e.stack.split('\n').slice(0,3).join(' | '),false)}
const st2=APP.load();S.rebuild(st2.active);
for(const u of st2.active.units)for(const m of ['selected','hover','match','dim'])S.paint(u,m);
ok('paint all modes',true);ok('locator',APP.locatorSVG(st2.active,st2.active.units[10]).length>100);
ok('save/load roundtrip',(APP.save(st2),APP.load().complexes.length===1));

/* ---- этап 3: секционные корпуса, планы, обратная совместимость с сеткой ---- */
try{
 const dem=APP.demoProject(),cx=dem.complexes[0];S.rebuild(cx);
 const sec=cx.buildings.filter(b=>b.layout);
 ok('demo: секционные корпуса '+sec.length,sec.length===4&&cx.buildings.some(b=>!b.layout));
 const g=APP.geometryOf(cx.buildings.find(b=>b.code==='A'));
 ok('geometryOf A: длина 90, секции 9/12/14 эт., высоты 28.5/37.5/43.5',g.length===90&&g.sections.map(x=>x.floors).join()==='9,12,14'&&g.sections.map(x=>x.height).join()==='28.5,37.5,43.5');
 ok('rotRad: градусы (180° и 90°)',Math.abs(APP.rotRad(180)-Math.PI)<1e-9&&Math.abs(APP.rotRad(90)-Math.PI/2)<1e-9);
 const apts=cx.units.filter(u=>u.category!=='parking');
 ok('у каждой квартиры есть хитбокс',apts.every(u=>S.hitboxes.some(h=>h.userData.id===u.id)));
 const corner=apts.filter(u=>u.corner),two=corner.every(u=>S.hitboxes.filter(h=>h.userData.id===u.id).length===(u.facade.length));
 ok('угловая — хитбокс на каждом фасадном участке ('+corner.length+' шт.)',two);
 ok('не сквозные: у квартиры не больше одного фасада front/back',apts.every(u=>u.facade.filter(f=>f.side==='front'||f.side==='back').length<=1));
 // окна не выходят за корпус: хитбокс квартиры внутри габарита корпуса
 let bad=0;S.hitboxes.forEach(h=>{const u=cx.units.find(q=>q.id===h.userData.id);if(!u||u.category==='parking')return;
   const b=cx.buildings.find(q=>q.id===u.buildingId),ge=APP.geometryOf(b);if(!ge)return;
   const p=h.position;if(Math.abs(p.x)>ge.length/2+0.3||Math.abs(p.z)>ge.depth/2+0.3||p.y<0||p.y>ge.sections[u.section-1].height)bad++;});
 ok('хитбоксы внутри габаритов корпуса и секции (нарушений '+bad+')',bad===0);
 // окна на разных этажах и участках не пересекаются
 let over=0;const bx=S.hitboxes.map(h=>{const p=h.geometry.parameters;return{id:h.userData.id,b:h.parent,x0:h.position.x-p.width/2,x1:h.position.x+p.width/2,y0:h.position.y-p.height/2,y1:h.position.y+p.height/2,z0:h.position.z-p.depth/2,z1:h.position.z+p.depth/2};});
 const byB=new Map();bx.forEach(q=>{if(!byB.has(q.b))byB.set(q.b,[]);byB.get(q.b).push(q);});
 byB.forEach(l=>{for(let i=0;i<l.length;i++)for(let j=i+1;j<l.length;j++){const a=l[i],c=l[j];if(a.id===c.id)continue;
   if(a.x0<c.x1-0.01&&c.x0<a.x1-0.01&&a.y0<c.y1-0.01&&c.y0<a.y1-0.01&&a.z0<c.z1-0.01&&c.z0<a.z1-0.01)over++;}});
 ok('хитбоксы разных квартир не пересекаются (пересечений '+over+')',over===0);
 const pl=apts.filter(u=>u.category==='apartment').every(u=>APP.planSVG(u).includes('data-plan="contour"'));
 ok('планировки по контуру у всех квартир',pl);
 ok('план этажа секции',apts.every(u=>APP.floorPlanSVG(cx,u).includes('data-plan="floor"')));
 ok('locator → план этажа',APP.locatorSVG(cx,apts[40]).includes('data-plan="floor"'));
 for(const u of apts)for(const m of ['selected','hover','match','dim'])S.paint(u,m);
 ok('paint по квартирам секционных корпусов',true);
 ok('габариты квартала ≈130 м',(()=>{const i=S.site.info;return i.maxX-i.minX>120&&i.maxX-i.minX<140;})());
 // старые корпуса-сетки остаются рабочими
 const leg=JSON.parse(fs.readFileSync(R+'../contract/seed/demo-legacy.json','utf8')).complexes[0];S.rebuild(leg);
 ok('demo-legacy (сетка) строится: '+S.hitboxes.length+' хитбоксов',S.hitboxes.length===leg.units.length&&leg.buildings.every(b=>!APP.geometryOf(b)));
 ok('планировка и локатор сетки',APP.planSVG(leg.units.find(u=>u.category==='apartment')).includes('<svg')&&APP.locatorSVG(leg,leg.units[5]).includes('<svg'));
}catch(e){ok('stage3: '+e.stack.split('\n').slice(0,3).join(' | '),false)}
console.log(fails?'FAILED '+fails:'ALL PASS');process.exit(fails?1:0);
