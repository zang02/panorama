"""Генерирует два демо-.glb (башня и пластина) через Three.js GLTFExporter в headless-Chrome.
Запуск: python3 tools/make_demo_glb.py   (нужен /usr/bin/google-chrome и three@0.128 в NM)"""
import base64,os,sys,json
from playwright.sync_api import sync_playwright
NM=os.environ.get('NM','/home/claude/t/node_modules/three/')
OUT=os.path.join(os.path.dirname(__file__),'..','assets','models')
JS="""
async()=>{
const T=THREE;
const M=(c,r,m)=>new T.MeshStandardMaterial({color:c,roughness:r??0.7,metalness:m??0.1});
function tower(){ // 20 x 36 x 7: тёплый бетон, ребра, ленты этажей, окна
  const g=new T.Group();g.name='tower_demo';
  const W=20,H=36,D=7,wall=M(0xd9cbb4,.85);
  const body=new T.Mesh(new T.BoxGeometry(W,H,D),wall);body.position.y=H/2;g.add(body);
  const fin=M(0x8a6f4d,.6);
  for(let i=0;i<=4;i++){const f=new T.Mesh(new T.BoxGeometry(.5,H,D+.5),fin);f.position.set(-W/2+i*W/4,H/2,0);g.add(f);}
  const band=M(0x5b4636,.6);
  for(let f=1;f<=12;f++){const b=new T.Mesh(new T.BoxGeometry(W+.6,.22,D+.6),band);b.position.set(0,f*3,0);g.add(b);}
  const glass=M(0x2b4a66,.15,.5);
  for(let f=0;f<12;f++)for(let i=0;i<4;i++){const w=new T.Mesh(new T.BoxGeometry(3.4,1.7,.15),glass);w.position.set(-W/2+W/8+i*W/4,f*3+1.9,D/2+.05);g.add(w);
    const w2=w.clone();w2.position.z=-D/2-.05;g.add(w2);}
  const roof=new T.Mesh(new T.BoxGeometry(W+.8,.6,D+.8),band);roof.position.y=H+.3;g.add(roof);
  const pent=new T.Mesh(new T.BoxGeometry(8,2.4,D*.6),wall);pent.position.set(4,H+1.5,0);g.add(pent);
  const can=new T.Mesh(new T.BoxGeometry(5,.3,2.4),M(0x222831,.4,.4));can.position.set(0,3.4,D/2+1.2);g.add(can);
  return g;}
function slab(){ // 26 x 27 x 8: стеклянная пластина с балконными лентами
  const g=new T.Group();g.name='slab_demo';
  const W=26,H=27,D=8;
  const body=new T.Mesh(new T.BoxGeometry(W,H,D),M(0x4a6d88,.12,.55));body.position.y=H/2;g.add(body);
  const frame=M(0x1f2a36,.5,.4);
  for(let i=0;i<=13;i++){const m=new T.Mesh(new T.BoxGeometry(.12,H,D+.1),frame);m.position.set(-W/2+i*W/13,H/2,0);g.add(m);}
  for(let f=0;f<=9;f++){const m=new T.Mesh(new T.BoxGeometry(W+.2,.14,D+.1),frame);m.position.set(0,f*3,0);g.add(m);}
  for(let f=1;f<9;f++){const b=new T.Mesh(new T.BoxGeometry(W*.8,.14,1.1),M(0xe8eef2,.5));b.position.set(0,f*3+.05,D/2+.55);g.add(b);}
  const roof=new T.Mesh(new T.BoxGeometry(W+.6,.5,D+.6),frame);roof.position.y=H+.25;g.add(roof);
  const mech=new T.Mesh(new T.BoxGeometry(9,1.6,4),M(0x9aa3ad,.8));mech.position.set(-5,H+1.3,0);g.add(mech);
  return g;}
async function exp(o){return await new Promise(r=>new T.GLTFExporter().parse(o,res=>r(res),{binary:true}));}
const out={};
for(const [n,o] of [['tower_demo.glb',tower()],['slab_demo.glb',slab()]]){
  const ab=await exp(o);let s='';const u=new Uint8Array(ab);for(let i=0;i<u.length;i+=0x8000)s+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));
  out[n]=btoa(s);}
return out;}
"""
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    pg=b.new_page();pg.set_content('<html><body></body></html>')
    pg.add_script_tag(path=NM+'build/three.min.js');pg.add_script_tag(path=NM+'examples/js/exporters/GLTFExporter.js')
    res=pg.evaluate(JS);b.close()
os.makedirs(OUT,exist_ok=True);man=[]
for n,v in res.items():
    d=base64.b64decode(v);open(os.path.join(OUT,n),'wb').write(d);print(n,len(d),'bytes')
    man.append({'file':n,'name':'Демо: '+('башня' if 'tower' in n else 'стеклянная пластина'),'license':'CC0 (сгенерировано)'})
json.dump({'models':man},open(os.path.join(OUT,'manifest.json'),'w'),ensure_ascii=False,indent=1)
