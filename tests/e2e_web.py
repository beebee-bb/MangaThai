import re, json, sys, time, threading, http.server, socketserver, functools, base64
from playwright.sync_api import sync_playwright
import os, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
FIX = str(ROOT / 'tests' / 'fixtures')
OUT = str(ROOT / 'tests' / 'out'); os.makedirs(OUT, exist_ok=True)
CHROME = os.environ.get('CHROME_BIN') or None   # ไม่ตั้ง = ใช้ Chromium ของ Playwright

DOCS=str(ROOT / 'docs')
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
Handler=functools.partial(H,directory=DOCS)
socketserver.TCPServer.allow_reuse_address=True
srv=socketserver.ThreadingTCPServer(('127.0.0.1',8123),Handler)
threading.Thread(target=srv.serve_forever,daemon=True).start()

calls=[]
def fake_gemini(route, request):
    key=request.headers.get('x-goog-api-key','')
    calls.append(key)
    if key.endswith('BAD1'):
        route.fulfill(status=429, content_type='application/json', body='{"error":{"message":"Quota exceeded per day"}}'); return
    body={"candidates":[{"content":{"parts":[{"text":json.dumps({
        "notes":"แนวจีนกำลังภายใน ตัวเอกชื่อ ทดสอบ",
        "lines":[
          {"box":[133,137,200,487],"src":"I WILL NEVER FORGIVE YOU!","who":"ศิษย์พี่→ศิษย์น้อง","th":"ข้าไม่มีวันให้อภัยเจ้า!","sfx":False},
          {"box":[650,500,717,900],"src":"SENIOR BROTHER, WAIT FOR ME!","who":"ศิษย์น้อง","th":"ศิษย์พี่ รอข้าด้วย!","sfx":False}]},ensure_ascii=False)}]}}]}
    body["usageMetadata"]={"promptTokenCount":1500,"candidatesTokenCount":300,"thoughtsTokenCount":50}
    route.fulfill(status=200, content_type='application/json', body=json.dumps(body))

errors=[]
fails=[]
def check(name,cond):
    print(('PASS ' if cond else 'FAIL ')+name)
    if not cond: fails.append(name)
with sync_playwright() as pw:
    b=pw.chromium.launch(**({'executable_path':CHROME} if CHROME else {}), args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':1280,'height':900}, accept_downloads=True)
    ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
    ctx.route('**/fonts.gstatic.com/**', lambda r: r.abort())
    ctx.route('**/generativelanguage.googleapis.com/**', fake_gemini)
    pg=ctx.new_page()
    pg.on('console', lambda m: errors.append(('console',m.type,m.text)) if m.type in ('error','warning') else None)
    pg.on('pageerror', lambda e: errors.append(('pageerror',str(e))))
    pg.goto('http://127.0.0.1:8123/', wait_until='load')
    pg.wait_for_timeout(1500)
    pg.screenshot(path=OUT+'/s1_welcome.png')
    # welcome: save a bad key first, then add good one via settings
    pg.fill('#wKey','AIzaSyFAKEFAKEFAKEFAKEFAKEBAD1')
    pg.click('#wSave')
    pg.wait_for_timeout(300)
    print('keyCount after welcome:', pg.inner_text('#keyCount'))
    pg.screenshot(path=OUT+'/s2_home_desktop.png', full_page=True)
    # open settings and add second key
    pg.click('#keyShortcut'); pg.wait_for_timeout(300)
    pg.click('#addKey')
    ins=pg.query_selector_all('#keyRows input:not(.kmodel)')
    ins[-1].fill('AIzaSyGOODGOODGOODGOODGOOD0K01')
    # tag detection check + claude/openai detection
    pg.click('#addKey'); ins=pg.query_selector_all('#keyRows input:not(.kmodel)'); ins[-1].fill('sk-ant-api03-xxxxxxxx')
    pg.click('#addKey'); ins=pg.query_selector_all('#keyRows input:not(.kmodel)'); ins[-1].fill('sk-proj-xxxxxxxxxxxx')
    pg.click('#addKey'); ins=pg.query_selector_all('#keyRows input:not(.kmodel)'); ins[-1].fill('weirdkey123')
    tags=[t.inner_text() for t in pg.query_selector_all('#keyRows .tag')]
    print('tags:',tags)
    pg.screenshot(path=OUT+'/s3_settings_ai.png')
    # remove the last 3 test keys (claude/openai/weird) so only gemini keys are used
    for _ in range(3):
        btns=pg.query_selector_all('#keyRows .keyrow')[-1].query_selector_all('button')
        btns[-1].click()
    print('rows now:', len(pg.query_selector_all('#keyRows .keyrow')))
    for tab in ['style','story','view','data']:
        pg.click(f'#stabs button[data-tab={tab}]'); pg.wait_for_timeout(150)
        pg.screenshot(path=f'{OUT}/s3_settings_{tab}.png')
    pg.click('#sSave'); pg.wait_for_timeout(400)
    print('keyCount after save:', pg.inner_text('#keyCount'))

    # translate 3 images
    pg.click('#startPanel .tabs button[data-mode=image]')
    pg.set_input_files('#file',[FIX+'/p1.jpg',FIX+'/p2.jpg',FIX+'/p3.jpg'])
    pg.wait_for_timeout(300)
    print('drop text:', pg.inner_text('#dropText'))
    pg.click('#start')
    pg.wait_for_function("document.querySelector('#info') && document.querySelector('#info').textContent.includes('แปลแล้ว 3/3')", timeout=60000)
    pg.wait_for_timeout(800)
    print('AI calls:', len(calls), 'keys used:', [k[-6:] for k in calls])
    pg.screenshot(path=OUT+'/s4_reader.png')
    # first page image natural size and that src is blob out
    info=pg.evaluate("S.pages.map(p=>({st:p.status,lines:p.lines&&p.lines.length,hit:p.lines&&p.lines[0].hit&&Math.round(p.lines[0].hit.w),W:p.W}))")
    print('pages:',info)
    # edit via dblclick on first bubble: bubble 1 centre at (250,200) of 800x1200 image
    box=pg.evaluate("(()=>{const r=S.pages[0].img.getBoundingClientRect();return [r.left,r.top,r.width,r.height]})()")
    x=box[0]+box[2]*250/800; y=box[1]+box[3]*200/1200
    before=pg.evaluate("S.pages[0].img.src")
    pg.mouse.dblclick(x,y); pg.wait_for_timeout(400)
    print('edit dialog open:', pg.evaluate("document.getElementById('dlgEdit').open"), '| src:', pg.inner_text('#eSrc'))
    pg.fill('#eText','ข้าจะไม่ยกโทษให้เจ้าเด็ดขาด!')
    pg.check('#eGloss')
    pg.screenshot(path=OUT+'/s5_edit.png')
    pg.click('#eSave'); pg.wait_for_timeout(1200)
    after=pg.evaluate("S.pages[0].img.src")
    print('re-rendered (src changed):', before!=after, '| gloss:', pg.evaluate("ls.get('gloss:'+seriesKey(),'')"))
    pg.screenshot(path=OUT+'/s6_after_edit.png')
    # reader controls
    pg.click('#btnOrig'); pg.wait_for_timeout(200)
    print('showOrig src is original blob:', pg.evaluate("S.pages[0].img.src===S.pages[0].url"))
    pg.click('#btnOrig')
    pg.keyboard.press('End'); pg.wait_for_timeout(400)
    print('pgText after End:', pg.inner_text('#pgText'))
    check('pgText 3/3', '3/3' in pg.inner_text('#pgText'))
    # save as CBZ
    pg.click('#btnSave'); pg.wait_for_timeout(200)
    with pg.expect_download() as dl:
        pg.click('#svCbz')
    d=dl.value; path=OUT+'/out_'+d.suggested_filename; d.save_as(path); print('cbz saved:', d.suggested_filename)
    # back home; stats
    pg.keyboard.press('Escape'); pg.wait_for_timeout(500)
    print('reader hidden:', pg.evaluate("document.getElementById('reader').classList.contains('hidden')"))
    pg.click('#nav button[data-go=history]')   # สถิติอยู่ในหน้า 'อ่านล่าสุด'
    print('stats:', pg.inner_text('#stToday'), pg.inner_text('#stTotal'), pg.inner_text('#stCache'), '|', pg.inner_text('#stAi'))
    check('AI usage line shows 3 calls', '3 ครั้ง' in pg.inner_text('#stAi'))
    ut=pg.inner_text('#stUsage'); kt=pg.inner_text('#stKeys')
    print('USAGE:',ut.replace('\n',' | ')[:260]); print('KEYS:',kt.replace('\n',' | ')[:200])
    check('real tokens 4,500 / 1,050', '4,500' in ut and '1,050' in ut)
    pg.click('#nav button[data-go=home]')
    assert '4,500' in ut and '1,050' in ut, 'usage tokens wrong (expected in 4,500 out 1,050 for 3 calls)'
    assert 'พักอีก' in kt, 'paused key not shown'
    # reopen same images -> must come from cache (no new AI calls)
    n0=len(calls)
    pg.click('#startPanel .tabs button[data-mode=image]')
    pg.set_input_files('#file',[FIX+'/p1.jpg',FIX+'/p2.jpg',FIX+'/p3.jpg'])
    pg.wait_for_timeout(300); pg.click('#start')
    pg.wait_for_function("document.querySelector('#info').textContent.includes('แปลแล้ว 3/3')", timeout=30000)
    print('new AI calls on reopen (expect 0):', len(calls)-n0)
    check('reopen uses cache (0 AI calls)', len(calls)-n0==0)
    print('edited text kept from cache:', pg.evaluate("S.pages[0].lines[0].th"))
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    # CBZ import
    pg.click('#startPanel .tabs button[data-mode=zip]')
    pg.set_input_files('#zipfile',FIX+'/chapter.cbz'); pg.wait_for_timeout(500)
    print('cbz drop text:', pg.inner_text('#dropText'))
    pg.click('#start')
    pg.wait_for_function("document.querySelector('#info').textContent.includes('แปลแล้ว 3/3')", timeout=30000)
    print('cbz pages:', pg.evaluate("S.pages.length"), '| new AI calls (same images → cache):', len(calls)-n0)
    check('cbz 3 pages, cache hit', pg.evaluate('S.pages.length')==3 and len(calls)-n0==0)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    # library add
    pg.click('#nav button[data-go=library]')
    pg.click('#libAdd'); pg.fill('#lTitle','ศิษย์พี่ใหญ่ของข้า'); pg.select_option('#lStatus','fav'); pg.click('#lSave'); pg.wait_for_timeout(200)
    print('library:', pg.inner_text('#libList')[:80].replace('\n',' | '))
    pg.click('#nav button[data-go=home]')
    pg.screenshot(path=OUT+'/s7_home_after.png', full_page=True)

    # ---- link flow through fake Apps Script proxy
    import urllib.parse
    imgs={n:base64.b64encode(open(f'{FIX}/p{n}.jpg','rb').read()).decode() for n in (1,2,3)}
    def fake_proxy(route, request):
        q=urllib.parse.parse_qs(urllib.parse.urlparse(request.url).query)
        act=q.get('action',[''])[0]
        if act=='page':
            html='<html><head><title>Test Series Chapter 12 - FakeSite</title></head><body>'+''.join(f'<img src="/img/{n}.jpg" width="800" height="1200">' for n in (1,2,3))+'<a rel="next" href="/ch13">Next</a></body></html>'
            route.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin':'*'}, body=json.dumps({'ok':True,'html':html}))
        elif act=='img':
            n=re.search(r'/img/(\d)\.jpg',q['url'][0]).group(1)
            route.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin':'*'}, body=json.dumps({'ok':True,'mime':'image/jpeg','b64':imgs[int(n)]}))
        else:
            route.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin':'*'}, body=json.dumps({'ok':True,'data':{'history':[],'series':{}}}))
    ctx.route('**/script.google.com/**', fake_proxy)
    pg.evaluate("ls.set('proxy','https://script.google.com/macros/s/TEST/exec')")
    pg.click('#startPanel .tabs button[data-mode=url]')
    pg.fill('#url','https://fakesite.example/series/test-series/chapter-12')
    n1=len(calls)
    pg.click('#start')
    pg.wait_for_function("document.querySelector('#info').textContent.includes('แปลแล้ว 3/3')", timeout=60000)
    print('link: pages', pg.evaluate('S.pages.length'), '| next:', pg.evaluate('S.nextUrl'), '| new AI calls (cache expected 0):', len(calls)-n1)
    print('history:', pg.evaluate("ls.get('history',[]).map(h=>h.t)"), '| lib:', pg.evaluate("ls.get('lib',[]).map(b=>b.t+':'+b.st)"))
    # scroll to page 2 then leave & reopen => restore
    pg.evaluate("scrollToPage(1)"); pg.wait_for_timeout(1000)
    print('cur page after scroll:', pg.evaluate('S.cur'))
    pg.keyboard.press('Escape'); pg.wait_for_timeout(400)
    print('prog saved:', pg.evaluate("JSON.stringify(ls.get('prog',{}))")[:120])
    pg.click('#start'); pg.wait_for_function("document.querySelector('#info').textContent.includes('แปลแล้ว 3/3')", timeout=60000); pg.wait_for_timeout(1500)
    print('restored: cur =', pg.evaluate('S.cur'), '| scrollTop>0:', pg.evaluate("document.getElementById('pages').scrollTop>100"))
    pg.screenshot(path=OUT+'/s10_link_reader.png')
    # horizontal RTL mode
    pg.evaluate("ls.set('mode','hr'); applyViewSettings(); buildReader()"); pg.wait_for_timeout(600)
    pg.screenshot(path=OUT+'/s11_rtl.png')
    pg.evaluate("ls.set('mode','v'); applyViewSettings(); buildReader()")
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    # mobile
    m=ctx.new_page(); m.set_viewport_size({'width':390,'height':844})
    m.goto('http://127.0.0.1:8123/', wait_until='load'); m.wait_for_timeout(1200)
    m.screenshot(path=OUT+'/s8_mobile.png', full_page=False)
    m.screenshot(path=OUT+'/s9_mobile_full.png', full_page=True)
    b.close()
print('ERRORS:', json.dumps(errors, ensure_ascii=False)[:1500])
srv.shutdown()
bad=[e for e in errors if '429' not in json.dumps(e)]   # 429 = ตั้งใจจำลองคีย์โควต้าหมด
if bad: print('UNEXPECTED ERRORS', bad); fails.append('console errors')
print('ALL PASS' if not fails else 'FAILED: '+', '.join(fails)); sys.exit(1 if fails else 0)
