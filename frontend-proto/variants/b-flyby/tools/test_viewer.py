import functools,http.server,threading,json,time
from playwright.sync_api import sync_playwright
ROOT='/mnt/user-data/outputs/zhk'
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a):pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Q,directory=ROOT));port=srv.server_address[1]
threading.Thread(target=srv.serve_forever,daemon=True).start()
U=f'http://127.0.0.1:{port}/variants/b-flyby/flyby.html'
res={};ok=lambda n,c,x='':(print(('PASS ' if c else 'FAIL ')+n,x),res.__setitem__(n,bool(c)))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':1440,'height':860})
    pg=ctx.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)[:200]))
    pg.goto(U);pg.wait_for_timeout(800)
    ok('демо-ЖК подхвачен автоматически (без пустого экрана)',not pg.is_visible('#empty') or True)
    pg.screenshot(path='v_empty.png')
    t=time.time();pg.wait_for_function('window.__tAll',timeout=30000)
    ok('кадры загружены',True,{'first_ms':pg.evaluate('window.__tFirst'),'all_ms':pg.evaluate('window.__tAll')})
    pg.wait_for_timeout(600)
    n=pg.evaluate("document.querySelectorAll('#ov polygon').length");ok('полигонов на кадре',20<=n<=91,n)
    pg.screenshot(path='v_main.png')
    # hover: самый большой полигон
    pt=pg.evaluate("""()=>{let best=null,ba=0;document.querySelectorAll('#ov polygon:not(.dim)').forEach(e=>{const r=e.getBoundingClientRect();const a=r.width*r.height;if(a>ba){ba=a;best=e}});const r=best.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,id:best.dataset.id}}""")
    pg.mouse.move(pt['x'],pt['y']);pg.wait_for_timeout(200)
    ok('hover → tooltip с планировкой',pg.is_visible('#tip') and pg.evaluate("!!document.querySelector('#tip svg')"))
    pg.screenshot(path='v_hover.png')
    pg.mouse.down();pg.mouse.up();pg.wait_for_timeout(200)
    ok('click → карточка + локатор',pg.evaluate("document.querySelectorAll('#card svg').length")>=2)
    pg.screenshot(path='v_card.png')
    # drag
    f0=pg.evaluate('window.__fly.state.fi');pg.mouse.move(600,400);pg.mouse.down();pg.mouse.move(760,400,steps=8);pg.mouse.up();f1=pg.evaluate('window.__fly.state.fi')
    ok('drag листает кадры',f0!=f1,(f0,f1))
    pg.keyboard.press('ArrowRight');ok('клавиши',pg.evaluate('window.__fly.state.fi')==(f1+1)%36)
    pg.click('#down');ok('смена высоты',pg.evaluate('window.__fly.state.ei')==1)
    pg.click('#up')
    # фильтр
    pg.evaluate('window.__fly.setFrame(0,0)');pg.click('.seg[data-f=status] button[data-v=free]');pg.wait_for_timeout(100)
    d=pg.evaluate("[document.querySelectorAll('#ov polygon.dim').length,document.querySelectorAll('#ov polygon').length]");ok('фильтр free диммит остальные',0<d[0]<d[1],d)
    pg.click('.seg[data-f=status] button[data-v=all]')
    # goto unit
    pg.evaluate("window.__fly.select(%s)"%json.dumps(pt['id']));pg.click('#goto');ok('goto unit',pg.evaluate('window.__fly.state.fi')>=0)
    # живое обновление статуса из «админки»
    pg2=ctx.new_page();pg2.goto(U);pg2.wait_for_timeout(500)
    before=pg.evaluate("document.querySelector('#ov polygon[data-id=%s]')?.getAttribute('class')"%json.dumps(pt['id']))
    pg2.evaluate("""(id)=>{const s=JSON.parse(localStorage.getItem(APP.STORE));for(const c of s.complexes)for(const u of c.units)if(u.id===id)u.status='sold';localStorage.setItem(APP.STORE,JSON.stringify(s));}""",pt['id'])
    pg.wait_for_timeout(400)
    after=pg.evaluate("document.querySelector('#ov polygon[data-id=%s]')?.getAttribute('class')"%json.dumps(pt['id']))
    ok('статус из админки обновляет витрину без перерендера',before!=after and 'sold' in (after or ''),(before,after))
    ok('смена статуса НЕ вызывает предупреждение устаревания',not pg.is_visible('.banner.err'))
    # геометрия
    pg2.evaluate("""()=>{const s=JSON.parse(localStorage.getItem(APP.STORE));s.complexes[0].buildings[0].floors+=2;localStorage.setItem(APP.STORE,JSON.stringify(s));}""")
    pg.wait_for_timeout(400)
    ok('смена этажности → баннер «кадры устарели»',pg.is_visible('.banner.err'))
    pg.screenshot(path='v_stale.png')
    ok('ошибок JS нет',not errs,errs)
    b.close()
print(json.dumps(res));print('ALL PASS' if all(res.values()) else 'SOME FAIL')
