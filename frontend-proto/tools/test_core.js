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
console.log(fails?'FAILED '+fails:'ALL PASS');process.exit(fails?1:0);
