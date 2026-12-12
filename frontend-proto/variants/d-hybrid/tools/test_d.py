import json,time,sys
sys.path.insert(0,'/home/claude/t/d')
import tb
from playwright.sync_api import sync_playwright
R={};OUT='/home/claude/t/d/'
def noise(c): return [x for x in c if 'GL Driver Message' not in x and 'fonts.g' not in x and 'ERR_FAILED' not in x]
def session(fn,block_psv=False):
    srv,port=tb.start()
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg=b.new_page(viewport={'width':1280,'height':800});con=[];reqs=[]
        pg.on('pageerror',lambda e:con.append('PAGEERROR '+str(e)[:300]))
        pg.on('console',lambda m:con.append(m.type.upper()+' '+m.text[:200]) if m.type in('error','warning') else None)
        pg.on('response',lambda r:reqs.append((r.url.split('127.0.0.1:%d/'%port)[-1],r.status,int(r.headers.get('content-length','0') or 0))) if '127.0.0.1' in r.url else None)
        pg.route('**/*',tb.route_factory(block_psv,[]))
        res=fn(pg,f'http://127.0.0.1:{port}/',con,reqs);b.close()
    srv.shutdown();return res
FPS="()=>new Promise(r=>{let n=0;const t0=performance.now();(function f(){n++;if(performance.now()-t0<3000)requestAnimationFrame(f);else r(Math.round(n/3*10)/10)})()})"
# 1. hybrid: GLB, fps, fallback
def t_hybrid(pg,base,con,reqs):
    o={};t0=time.time();pg.goto(base+'variants/d-hybrid/hybrid.html');pg.wait_for_function("()=>APP.GLB&&APP.GLB.stats.loaded+APP.GLB.stats.fallback>=2",timeout=20000)
    o['glb_ready_s']=round(time.time()-t0,2);pg.wait_for_timeout(800)
    o['stats']=pg.evaluate("()=>APP.GLB.stats");o['fps_glb']=pg.evaluate(FPS);o['hitboxes']=pg.evaluate("()=>APP.Scene.hitboxes.length")
    pg.screenshot(path=OUT+'r_hybrid_glb.png')
    # переключатель GLB выкл (код)
    pg.click('#glb-on');pg.wait_for_timeout(1200);o['fps_code']=pg.evaluate(FPS);o['stats_code']=pg.evaluate("()=>APP.GLB.stats");pg.screenshot(path=OUT+'r_hybrid_code.png');pg.click('#glb-on');pg.wait_for_timeout(1500)
    o['console_ok']=noise(con)
    # strict: корпус с моделью, которой нет в manifest → тихий fallback без 404
    n0=len(reqs);con.clear()
    pg.evaluate("""()=>{const a=APP.Scene.buildingGroup;const act=APP.load().active;act.buildings[0].model='assets/models/nope.glb';act.buildings[1].model='assets/models/nope2.glb';window._act=act;APP.Scene.rebuild(act);}""")
    pg.wait_for_timeout(1200)
    o['strict_missing']={'stats':pg.evaluate("()=>APP.GLB.stats"),'404s':[r for r in reqs[n0:] if r[1]==404],'hitboxes':pg.evaluate("()=>APP.Scene.hitboxes.length"),'console':noise(con)}
    # non-strict: реальный 404 → fallback
    con.clear();n0=len(reqs)
    pg.evaluate("""()=>{APP.GLB.strict=false;APP.GLB.stats={requested:0,loaded:0,fallback:0,ms:[]};const act=window._act;act.buildings[0].model='assets/models/404a.glb';act.buildings[1].model='assets/models/404b.glb';APP.Scene.rebuild(act);}""")
    pg.wait_for_timeout(1500)
    o['real_404']={'stats':pg.evaluate("()=>APP.GLB.stats"),'404s':[r[0] for r in reqs[n0:] if r[1]==404],'hitboxes':pg.evaluate("()=>APP.Scene.hitboxes.length"),'console':[c[:120] for c in con if 'GL Driver' not in c]}
    pg.screenshot(path=OUT+'r_hybrid_fallback.png')
    # битый файл (не glb) в manifest-режиме отключён → отдаём текстовый файл как glb
    return o
R['hybrid']=json.load(open(OUT+'results1.json'))['hybrid'] if len(sys.argv)>1 else session(t_hybrid)

json.dump(R,open(OUT+'results1.json','w'),ensure_ascii=False,indent=1)

# ---- 2. hybrid → оверлей 360 → тур → выбор квартиры
def t_overlay(pg,base,con,reqs):
    o={};pg.goto(base+'variants/d-hybrid/hybrid.html');pg.wait_for_function("()=>APP.GLB&&APP.GLB.stats.loaded>=2",timeout=20000)
    pg.click('#btn360');pg.wait_for_selector('#tour-fr');pg.wait_for_timeout(4500)
    fr=[f for f in pg.frames if 'tour.html' in f.url][0]
    o['tour_state']=fr.evaluate("()=>({engine:TOURSTATE.engine,node:TOURSTATE.node,errors:TOURSTATE.errors,ms:TOURSTATE.ms})")
    pg.screenshot(path=OUT+'r_overlay.png')
    o['markers_dom']=fr.evaluate("()=>({b:document.querySelectorAll('.mk-b').length,u:document.querySelectorAll('.mk-u').length})")
    fr.locator('.mk-b:visible').first.click(timeout=20000,no_wait_after=True);pg.wait_for_timeout(300)
    o['panel_building']=fr.evaluate("()=>document.getElementById('panel').innerText.slice(0,80)")
    fr.locator('.ub').first.click(timeout=20000,no_wait_after=True);pg.wait_for_timeout(300)
    o['panel_unit_svg']=fr.evaluate("()=>document.querySelectorAll('#panel svg').length")
    pg.screenshot(path=OUT+'r_overlay_card.png')
    fr.locator('text=Показать в 3D-сцене').click(no_wait_after=True,timeout=20000);pg.wait_for_timeout(1200)
    o['after_select']={'overlay_hidden':pg.evaluate("()=>getComputedStyle(document.getElementById('tour-ov')).display"),'card_shown':pg.evaluate("()=>getComputedStyle(document.getElementById('card')).display"),'card_title':pg.evaluate("()=>document.querySelector('#card h2')&&document.querySelector('#card h2').textContent")}
    o['console']=noise(con)
    return o
R['overlay']=session(t_overlay)
# ---- 3. тур PSV: все точки
def t_psv(pg,base,con,reqs):
    o={'points':{}};pg.goto(base+'variants/d-hybrid/tour.html');pg.wait_for_function("()=>window.TOURSTATE&&TOURSTATE.engine",timeout=20000);pg.wait_for_timeout(3500)
    o['engine']=pg.evaluate("()=>TOURSTATE.engine");o['ms']=pg.evaluate("()=>TOURSTATE.ms")
    for pid in ['courtyard','roof','crossroads','entrance']:
        pg.click(f".pt:has-text('{ {'courtyard':'Во дворе','roof':'С крыши','crossroads':'Перекрёсток','entrance':'У въезда'}[pid] }')");pg.wait_for_timeout(3500)
        o['points'][pid]={'node':pg.evaluate("()=>TOURSTATE.node"),'mk':pg.evaluate("()=>[document.querySelectorAll('.mk-b').length,document.querySelectorAll('.mk-u').length]")}
        pg.screenshot(path=OUT+f'r_psv_{pid}.png')
    o['fps']=pg.evaluate(FPS)
    # клик по маркеру корпуса и по точке квартиры в PSV
    pg.locator('.mk-b:visible').first.click(timeout=20000,no_wait_after=True);pg.wait_for_timeout(300);o['panel_b']=pg.evaluate("()=>document.getElementById('panel').style.display")
    pg.locator('.ub').first.click(timeout=20000,no_wait_after=True);pg.wait_for_timeout(300);o['panel_u_svg']=pg.evaluate("()=>document.querySelectorAll('#panel svg').length")
    o['console']=noise(con);o['errors']=pg.evaluate("()=>TOURSTATE.errors");return o
R['psv']=session(t_psv)
# ---- 4. тур: PSV недоступен → запасной
def t_fb(pg,base,con,reqs):
    o={};t0=time.time();pg.goto(base+'variants/d-hybrid/tour.html');pg.wait_for_function("()=>window.TOURSTATE&&TOURSTATE.engine",timeout=25000);pg.wait_for_timeout(2500)
    o['engine']=pg.evaluate("()=>TOURSTATE.engine");o['badge']=pg.evaluate("()=>document.getElementById('badge').textContent");o['errors']=pg.evaluate("()=>TOURSTATE.errors");o['s_to_ready']=round(time.time()-t0,2)
    o['fps']=pg.evaluate(FPS)
    pg.locator('.mk-l:visible').first.click(timeout=20000,no_wait_after=True);pg.wait_for_timeout(2500);o['after_link_node']=pg.evaluate("()=>TOURSTATE.node")
    pg.screenshot(path=OUT+'r_fb_courtyard.png')
    pg.locator('.mk-u:visible').first.click(timeout=20000,no_wait_after=True);pg.wait_for_timeout(300);o['unit_card_svg']=pg.evaluate("()=>document.querySelectorAll('#panel svg').length")
    # drag
    y0=pg.evaluate("()=>TOURSTATE.getYaw()");pg.mouse.move(500,300);pg.mouse.down();pg.mouse.move(700,300,steps=8);pg.mouse.up();pg.wait_for_timeout(300);o['drag_yaw']=[round(y0,3),round(pg.evaluate("()=>TOURSTATE.getYaw()"),3)]
    o['console']=noise(con);return o
R['fallback']=session(t_fb,block_psv=True)
json.dump(R,open(OUT+'results2.json','w'),ensure_ascii=False,indent=1)
print(json.dumps({k:R[k] for k in ['overlay','psv','fallback']},ensure_ascii=False,indent=1))
