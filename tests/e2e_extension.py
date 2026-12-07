import json, threading, http.server, socketserver, time, sys, os
from playwright.sync_api import sync_playwright
import os, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
FIX = str(ROOT / 'tests' / 'fixtures')
OUT = str(ROOT / 'tests' / 'out'); os.makedirs(OUT, exist_ok=True)
CHROME = os.environ.get('CHROME_BIN') or None   # ไม่ตั้ง = ใช้ Chromium ของ Playwright
EXT=str(ROOT / 'extension')
T=FIX
reqs=[]
LINES={"notes":"แนวจีนกำลังภายใน","lines":[
 {"box":[133,137,200,487],"src":"I WILL NEVER FORGIVE YOU!","who":"A","th":"ข้าไม่มีวันให้อภัยเจ้า!","sfx":False},
 {"box":[650,500,717,900],"src":"WAIT FOR ME!","who":"B","th":"รอข้าด้วย!","sfx":False}]}
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def do_GET(self):
        if self.path.startswith('/page'):
            body=('<html><body style="margin:0;background:#222">'+''.join(f'<img src="/p{i}.jpg" style="display:block;width:800px">' for i in (1,2))+'</body></html>').encode(); ct='text/html'
        else:
            try: body=open(T+self.path,'rb').read(); ct='image/jpeg'
            except Exception: self.send_response(404); self.end_headers(); return
        self.send_response(200); self.send_header('Content-Type',ct); self.send_header('Access-Control-Allow-Origin','*'); self.end_headers(); self.wfile.write(body)
    def do_POST(self):
        n=int(self.headers.get('Content-Length',0)); b=json.loads(self.rfile.read(n) or b'{}')
        reqs.append({'path':self.path,'auth':self.headers.get('Authorization',''),'model':b.get('model')})
        if self.headers.get('Authorization','').endswith('BADKEY'):
            self.send_response(429); self.send_header('Content-Type','application/json'); self.end_headers(); self.wfile.write(b'{"error":{"message":"quota"}}'); return
        out={"choices":[{"message":{"content":json.dumps(LINES,ensure_ascii=False)}}],"usage":{"prompt_tokens":1500,"completion_tokens":300}}
        self.send_response(200); self.send_header('Content-Type','application/json'); self.send_header('Access-Control-Allow-Origin','*'); self.end_headers(); self.wfile.write(json.dumps(out).encode())
import shutil; shutil.rmtree(os.path.join(OUT,'pwprof_ext'),ignore_errors=True)
socketserver.TCPServer.allow_reuse_address=True
srv=socketserver.ThreadingTCPServer(('127.0.0.1',8130),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
ok=True
def check(name,cond,extra=''):
    global ok; ok&=bool(cond); print(('PASS ' if cond else 'FAIL ')+name,extra)
with sync_playwright() as p:
    ctx=p.chromium.launch_persistent_context(os.path.join(OUT,'pwprof_ext'),**({'executable_path':CHROME} if CHROME else {'channel':'chromium'}),headless=True,
        args=['--no-sandbox',f'--disable-extensions-except={EXT}',f'--load-extension={EXT}'])
    sw=ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker',timeout=15000)
    extid=sw.url.split('/')[2]; check('extension loaded (service worker)',True,extid)
    pop=ctx.new_page(); pop.goto(f'chrome-extension://{extid}/popup.html'); pop.wait_for_timeout(500)
    errs=[]; pop.on('pageerror',lambda e:errs.append(str(e)))
    ds='sk-'+'0123456789abcdef'*2
    rows=pop.query_selector_all('#keyRows input:not(.kmodel)'); rows[0].fill(ds)
    pop.click('#addKey'); r2=pop.query_selector_all('#keyRows input:not(.kmodel)'); r2[-1].fill('sk-ant-xxxxxxxx')
    pop.query_selector_all('.kmodel')[-1].fill('claude-haiku-5-5')
    pop.click('#addKey'); r3=pop.query_selector_all('#keyRows input:not(.kmodel)'); r3[-1].fill('gsk_abcdef')
    tags=[t.inner_text() for t in pop.query_selector_all('#keyRows .tag')]; print('tags',tags)
    check('popup detects DeepSeek/Claude/Groq',['DeepSeek' in tags[0],'Claude' in tags[1],'Groq' in tags[2]]==[True,True,True])
    pop.click('#save'); time.sleep(0.8)
    st=sw.evaluate("chrome.storage.local.get(null)")
    ks=st.get('keys',[]); check('keys + per-key model saved',len(ks)==3 and ks[1].get('m')=='claude-haiku-5-5' and 'm' not in ks[0],json.dumps(ks)[:200])
    # ตั้งค่าตัวทดสอบ: คีย์แรกเสีย (429) คีย์สองดี ผ่านค่ายแบบกำหนดเอง
    sw.evaluate("""()=>chrome.storage.local.set({keys:[{k:'BADKEY',p:'custom',m:'stub-bad'},{k:'GOODKEY',p:'custom',m:'stub-good'}],base_custom:'http://127.0.0.1:8130/v1',failover:true,fab:true,auto:false})""")
    pg=ctx.new_page(); cerrs=[]; pg.on('pageerror',lambda e:cerrs.append(str(e)))
    pg.goto('http://127.0.0.1:8130/page'); pg.wait_for_timeout(1500)
    fab=pg.query_selector('.mttx-fab .mttx-btn:not(.sm)'); check('floating button injected',fab is not None)
    if fab:
        fab.click()
        try: pg.wait_for_function("document.querySelectorAll('.mttx-box,.mttx-cv').length>=2",timeout=40000)
        except Exception as e: print('wait err',str(e)[:80])
    n=pg.evaluate("document.querySelectorAll('.mttx-box, .mttx-cv').length")
    check('translation overlay drawn',n>=2,f'elements={n}')
    txt=pg.evaluate("[...document.querySelectorAll('.mttx-in')].map(e=>e.textContent).join('|')")
    print('overlay text:',txt[:120])
    models=[r['model'] for r in reqs]; auths=[r['auth'][-7:] for r in reqs]
    check('failover bad->good with per-key models',('stub-bad' in models) and ('stub-good' in models),f'{sorted(set(zip(auths,models)))}')
    time.sleep(0.5)
    us=sw.evaluate("chrome.storage.local.get('usage')").get('usage',{})
    rec=us.get('total',{}).get('custom|stub-good',{}); check('usage recorded in storage',rec.get('n',0)>=2 and rec.get('i')==1500*rec.get('n') and rec.get('o')==300*rec.get('n'),json.dumps(rec))
    pp=ctx.new_page(); pp.goto(f'chrome-extension://{extid}/popup.html'); time.sleep(0.6)
    ut=pp.inner_text('#usage'); print('popup usage:',ut.replace('\n',' | ')[:200]); check('popup shows usage', 'ใช้จริงวันนี้' in ut and '3,000' in ut)

    # ---- แคช: เปิดหน้าเดิมแปลซ้ำ ต้องไม่เรียก AI เพิ่ม
    n0=len(reqs)
    pg.reload(); pg.wait_for_timeout(1500)
    pg.query_selector('.mttx-fab .mttx-btn:not(.sm)').click()
    try: pg.wait_for_function("document.querySelectorAll('.mttx-box,.mttx-cv').length>=2",timeout=30000)
    except Exception as e: print('wait err',str(e)[:60])
    time.sleep(0.5)
    check('cache hit: no new AI calls on repeat',len(reqs)==n0,f'before={n0} after={len(reqs)}')
    us2=sw.evaluate("chrome.storage.local.get('usage')").get('usage',{})
    check('cache savings counted',us2.get('cache',0)>=2,str(us2.get('cache')))
    # ---- กติกาคำใน popup + บันทึกแล้วตัวนับต้องไม่หาย
    p2=ctx.new_page(); p2.goto(f'chrome-extension://{extid}/popup.html'); time.sleep(0.6)
    p2.evaluate("document.querySelector('details.rules').open=true")
    p2.fill('#gloss','Lin Feng=หลินเฟิง'); p2.fill('#banned','ครับ ค่ะ'); p2.fill('#replace','ครับ=ขอรับ')
    p2.click('#save'); time.sleep(0.8)
    st3=sw.evaluate("chrome.storage.local.get(null)")
    check('rules saved',st3.get('gloss')=='Lin Feng=หลินเฟิง' and st3.get('banned')=='ครับ ค่ะ' and st3.get('replace')=='ครับ=ขอรับ')
    check('save kept usage + cache (not overwritten)', st3.get('usage',{}).get('total',{}).get('custom|stub-good',{}).get('n',0)>=2 and len(st3.get('cacheIdx',[]))>=2, f"cacheIdx={len(st3.get('cacheIdx',[]))}")
    # ---- เปลี่ยนกติกาคำ = คีย์แคชเปลี่ยน ต้องแปลใหม่
    n1=len(reqs)
    pg.reload(); pg.wait_for_timeout(1500)
    pg.query_selector('.mttx-fab .mttx-btn:not(.sm)').click()
    try: pg.wait_for_function("document.querySelectorAll('.mttx-box,.mttx-cv').length>=2",timeout=30000)
    except Exception as e: print('wait err',str(e)[:60])
    time.sleep(0.5)
    check('changed rules -> re-translate (new cache key)',len(reqs)>n1,f'before={n1} after={len(reqs)}')
    pg.screenshot(path=OUT+'/ext_page.png',full_page=True)
    print('errors popup:',errs,'page:',cerrs)
    ctx.close()
print('ALL PASS' if ok else 'SOME FAILED'); sys.exit(0 if ok else 1)
