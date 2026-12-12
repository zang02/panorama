"""Рендер 360°-панорам из 3D-сцены.  Запуск:  python3 tools/render_panos.py [ширина=4096]
Читает data/tour.json, для каждой точки сохраняет panos/<slug>/<id>.jpg (equirect 2:1).
Нужны: /usr/bin/google-chrome (swiftshader подойдёт), playwright; three r128 берётся из NM (локальная копия),
либо с CDN если интернет есть. Скрипт сам поднимает http-сервер на корне проекта (zhk/)."""
import sys,os,json,base64,time,http.server,threading,functools
from playwright.sync_api import sync_playwright
HERE=os.path.dirname(os.path.abspath(__file__));D=os.path.abspath(os.path.join(HERE,'..'));ROOT=os.path.abspath(os.path.join(D,'..','..'))
NM=os.environ.get('NM','/home/claude/t/node_modules/three/')
W=int(sys.argv[1]) if len(sys.argv)>1 else 4096
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Q,directory=ROOT));port=srv.server_address[1]
threading.Thread(target=srv.serve_forever,daemon=True).start()
LOCAL={'OrbitControls.js':NM+'examples/js/controls/OrbitControls.js','GLTFLoader.js':NM+'examples/js/loaders/GLTFLoader.js','three.min.js':NM+'build/three.min.js'}
def route(r):
    u=r.request.url
    if '127.0.0.1' in u:return r.continue_()
    for k,v in LOCAL.items():
        if u.endswith(k):return r.fulfill(path=v,content_type='application/javascript')
    return r.abort()
tour=json.load(open(os.path.join(D,'data','tour.json'),encoding='utf8'))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    pg=b.new_page(viewport={'width':1024,'height':512});pg.route('**/*',route)
    errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(f'http://127.0.0.1:{port}/variants/d-hybrid/pano-render.html')
    info=pg.evaluate('window.ready');print('scene ready',info)
    for name,t in tour['tours'].items():
        for pt in t['points']:
            t0=time.time();url=pg.evaluate('([p,w])=>renderPano(p,w)',[pt['pos'],W])
            data=base64.b64decode(url.split(',',1)[1]);out=os.path.join(D,pt['file']);os.makedirs(os.path.dirname(out),exist_ok=True)
            open(out,'wb').write(data);print(f"{pt['id']:11s} {len(data)/1024:7.0f} KB  {time.time()-t0:5.1f}s  -> {pt['file']}")
    if errs:print('ERRORS',errs)
    b.close()
srv.shutdown()
