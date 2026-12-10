from playwright.sync_api import sync_playwright
import sys
URL='http://localhost:8000/'
def start(p,w=1280,h=900):
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':w,'height':h},accept_downloads=True)
    pg=ctx.new_page(); errs=[]
    pg.on('console',lambda m: errs.append(('console',m.text)) if m.type in('error',) else None)
    pg.on('pageerror',lambda e: errs.append(('pageerror',str(e))))
    pg.goto(URL); pg.wait_for_selector('input[name=id]')
    return b,pg,errs
def login(pg,i='ADM-0001',pin='admin123'):
    pg.fill('input[name=id]',i); pg.fill('input[name=pin]',pin); pg.click('button[data-a=login]'); pg.wait_for_timeout(1500)
