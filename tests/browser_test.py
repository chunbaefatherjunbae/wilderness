from playwright.sync_api import sync_playwright
from pathlib import Path
import subprocess, time, sys, os
root=Path(__file__).resolve().parents[1]
server=subprocess.Popen([sys.executable,'-m','http.server','8765','--bind','127.0.0.1','--directory',str(root/'dist')],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 time.sleep(.35)
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None),args=['--no-sandbox','--disable-dev-shm-usage'])
  ctx=b.new_context(viewport={'width':844,'height':390},device_scale_factor=2,is_mobile=True,has_touch=True)
  page=ctx.new_page(); errs=[];page.on('pageerror',lambda e:errs.append(str(e)))
  page.goto('http://127.0.0.1:8765/'); page.get_by_text('새 탐사',exact=True).wait_for();page.wait_for_function("!Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='새 탐사').disabled")
  page.locator('#seed').fill('harvest');page.get_by_text('새 탐사',exact=True).click();page.locator('#hud').wait_for(state='visible');page.wait_for_timeout(500)
  assert page.locator('#target').is_visible(), 'initial target missing'
  page.screenshot(path=str(root/'preview.png'))
  page.locator('#action').tap();page.wait_for_function("document.querySelector('#count').textContent === '1'");page.wait_for_function("document.querySelector('#saveStatus').textContent==='저장됨'");print('PASS start, collect via touch, IndexedDB commit')
  page.locator('#bag').tap();page.get_by_role('heading',name='가방',exact=True).wait_for();assert '1개' in page.locator('#panel').inner_text();page.get_by_text('닫기',exact=True).tap();
  # hold action: menu opens without extra pickup
  assert page.locator('#action').is_enabled(), 'no target for hold regression'
  r=page.locator('#action').bounding_box();page.mouse.move(r['x']+r['width']/2,r['y']+r['height']/2);page.mouse.down();page.wait_for_timeout(550);page.mouse.up();page.get_by_text('조사하기',exact=True).wait_for();page.get_by_text('취소',exact=True).click();assert page.locator('#count').inner_text()=='1';print('PASS hold action menu, no duplicate collection')
  # use actual CDP multi-touch input (independent touches)
  cdp=ctx.new_cdp_session(page);j=page.locator('#joystick').bounding_box();ax=page.locator('#action').bounding_box();
  start={'x':j['x']+j['width']*.75,'y':j['y']+j['height']*.5,'id':1};other={'x':ax['x']+ax['width']*.5,'y':ax['y']+ax['height']*.5,'id':2}
  cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[start]});page.wait_for_timeout(250);cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[start,other]});page.wait_for_timeout(100);cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[start,other]});page.wait_for_timeout(200);cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]});page.wait_for_timeout(150)
  page.locator('#journal').tap();assert int(page.locator('#panel').inner_text().split('이동 거리(테스트 단위)')[-1].strip().split()[0])>0;print('PASS touch movement and second touch dispatch; movement logged',page.locator('#panel').inner_text().replace('\n',' | '));page.get_by_text('닫기',exact=True).tap();
  page.set_viewport_size({'width':390,'height':844});page.locator('#rotate').wait_for(state='visible');t=page.locator('#time').inner_text();page.wait_for_timeout(1100);assert page.locator('#time').inner_text()==t;page.set_viewport_size({'width':844,'height':390});page.get_by_text('계속하기',exact=True).wait_for();page.get_by_text('계속하기',exact=True).tap();print('PASS portrait pauses time, landscape resume')
  page.locator('#pause').tap();page.wait_for_function("document.querySelector('#saveStatus').textContent==='저장됨'");t=page.locator('#time').inner_text();page.wait_for_timeout(1000);assert page.locator('#time').inner_text()==t;page.reload();page.get_by_text('이어서 탐사',exact=True).click();page.locator('#hud').wait_for(state='visible');assert int(page.locator('#count').inner_text())>=1;print('PASS reload restores saved inventory/time')
  page.wait_for_function('!!navigator.serviceWorker.controller');page.locator('#pause').tap();page.wait_for_function("document.querySelector('#saveStatus').textContent==='저장됨'");ctx.set_offline(True);page.reload();page.get_by_text('이어서 탐사',exact=True).click();page.locator('#hud').wait_for(state='visible');assert int(page.locator('#count').inner_text())>=1;print('PASS offline reload with restored inventory')
  assert not errs,errs; print('PASS no uncaught browser errors');b.close()
finally:
 server.terminate();server.wait()
