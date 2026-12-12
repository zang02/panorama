"""Тест-обвязка: сервер корня zhk + Chrome(swiftshader) + локальные копии CDN-скриптов."""
import sys,json,http.server,threading,functools,os,time
from playwright.sync_api import sync_playwright
ROOT='/mnt/user-data/outputs/zhk'
NM='/home/claude/t/node_modules/three/'; PSV='/home/claude/t/d/node_modules/'
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
    def end_headers(self):
        self.send_header('Cache-Control','no-store');super().end_headers()
def start():
    srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Q,directory=ROOT))
    threading.Thread(target=srv.serve_forever,daemon=True).start();return srv,srv.server_address[1]
LOCAL={'three@0.128.0/examples/js/controls/OrbitControls.js':NM+'examples/js/controls/OrbitControls.js',
 'three@0.128.0/examples/js/loaders/GLTFLoader.js':NM+'examples/js/loaders/GLTFLoader.js',
 'three.min.js':NM+'build/three.min.js'}
def route_factory(block_psv=False,log=None):
    def route(r):
        u=r.request.url
        if '127.0.0.1' in u: return r.continue_()
        for k,v in LOCAL.items():
            if k in u: return r.fulfill(path=v,content_type='application/javascript')
        if not block_psv:
            if '@photo-sphere-viewer/core' in u and u.endswith('index.module.js'): return r.fulfill(path=PSV+'@photo-sphere-viewer/core/index.module.js',content_type='application/javascript',headers={'access-control-allow-origin':'*'})
            if '@photo-sphere-viewer/core' in u and u.endswith('.css'): return r.fulfill(path=PSV+'@photo-sphere-viewer/core/index.css',content_type='text/css',headers={'access-control-allow-origin':'*'})
            if '@photo-sphere-viewer/markers-plugin' in u and u.endswith('.module.js'): return r.fulfill(path=PSV+'@photo-sphere-viewer/markers-plugin/index.module.js',content_type='application/javascript',headers={'access-control-allow-origin':'*'})
            if '@photo-sphere-viewer/markers-plugin' in u and u.endswith('.css'): return r.fulfill(path=PSV+'@photo-sphere-viewer/markers-plugin/index.css',content_type='text/css',headers={'access-control-allow-origin':'*'})
            if '@photo-sphere-viewer/virtual-tour-plugin' in u and u.endswith('.module.js'): return r.fulfill(path=PSV+'@photo-sphere-viewer/virtual-tour-plugin/index.module.js',content_type='application/javascript',headers={'access-control-allow-origin':'*'})
            if '@photo-sphere-viewer/virtual-tour-plugin' in u and u.endswith('.css'): return r.fulfill(path=PSV+'@photo-sphere-viewer/virtual-tour-plugin/index.css',content_type='text/css',headers={'access-control-allow-origin':'*'})
            if 'three@' in u and 'three.module.min.js' in u: return r.fulfill(path=PSV+'three/build/three.module.min.js',content_type='application/javascript',headers={'access-control-allow-origin':'*'})
            if 'three@' in u and 'three.core.min.js' in u: return r.fulfill(path=PSV+'three/build/three.core.min.js',content_type='application/javascript',headers={'access-control-allow-origin':'*'})
            if 'three@' in u and 'three.module.js' in u: return r.fulfill(path=PSV+'three/build/three.module.js',content_type='application/javascript',headers={'access-control-allow-origin':'*'})
            if 'three@' in u and 'three.core.js' in u: return r.fulfill(path=PSV+'three/build/three.core.js',content_type='application/javascript',headers={'access-control-allow-origin':'*'})
        if log is not None: log.append(u)
        return r.abort()
    return route
def run(page_path,wait=6000,shot=None,block_psv=False,js=None,viewport=(1280,800),pre=None):
    srv,port=start();out={}
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg=b.new_page(viewport={'width':viewport[0],'height':viewport[1]})
        con=[];blocked=[]
        pg.on('pageerror',lambda e:con.append('PAGEERROR '+str(e)[:300]))
        pg.on('console',lambda m:con.append(m.type.upper()+' '+m.text[:240]) if m.type in('error','warning') else None)
        pg.route('**/*',route_factory(block_psv,blocked))
        if pre: pre(pg)
        t0=time.time();pg.goto(f'http://127.0.0.1:{port}/{page_path}');pg.wait_for_timeout(wait);out['t']=round(time.time()-t0,1)
        if js: out['js']=pg.evaluate(js)
        if shot: pg.screenshot(path=shot)
        out['console']=con;out['blocked']=blocked[:6]
        out['page']=pg;
        r=out
        if not callable(getattr(sys.modules[__name__],'KEEP',None)): pass
        b.close()
    srv.shutdown();out.pop('page',None);return out
if __name__=='__main__':
    a=sys.argv
    print(json.dumps(run(a[1],shot=a[2] if len(a)>2 else None,js=a[3] if len(a)>3 else None),ensure_ascii=False,indent=1))
