from e2e_lib import *
import re,sys
exec(open('t16.py').read().split("with sync_playwright()")[0].split("from e2e_lib import *")[1])
with sync_playwright() as p:
    b,pg,errs=start(p); login(pg)
    pg.get_by_text('People & PINs',exact=True).first.click(); pg.wait_for_timeout(500)
    pg.get_by_role('button',name=re.compile('PIN slips')).first.click(); pg.wait_for_timeout(600)
    pg.locator('select').nth(0).select_option(label='Class 1'); pg.wait_for_timeout(400)
    pg.get_by_text('Select all shown').click(); pg.get_by_role('button',name='Print or download slips').click(); pg.wait_for_timeout(500)
    dlg(pg).get_by_role('button',name='Make slips').click(); pg.wait_for_timeout(2500)
    rowsT=[r.split('\t') for r in dlg(pg).inner_text().split('\n') if r.startswith('STU-')]
    print(rowsT[:2]); sid,name,cls,pin=rowsT[0]
    # does the admin slip list show the PIN anywhere afterwards? (must not)
    dlg(pg).locator('button[data-a=slips-done]').click(); pg.wait_for_timeout(500)
    print('PIN visible after closing:',pin in pg.inner_text('body'))
    b.close()
    b,pg,errs2=start(p)
    login(pg,sid,'000000'); print('wrong PIN ->',pg.locator('.toast').all_inner_texts())
    login(pg,sid,pin); print(pg.inner_text('body')[:300].replace('\n',' | '))
    ins=pg.locator('input[type=password]'); print('pin inputs',ins.count())
    ins.nth(0).fill('4827'); ins.nth(1).fill('4827') if ins.count()>1 else None
    pg.get_by_role('button').filter(has_text=re.compile('Save|Continue|Set')).first.click(); pg.wait_for_timeout(1500)
    print(pg.inner_text('body')[:200].replace('\n',' | ')); print(errs2); b.close()
    b,pg,errs3=start(p); login(pg)
    pg.get_by_text('People & PINs',exact=True).first.click(); pg.wait_for_timeout(500)
    pg.get_by_role('button',name=re.compile('PIN slips')).first.click(); pg.wait_for_timeout(600)
    t=pg.inner_text('body'); print(re.findall(r'(\d+)\s*\n(Have a PIN|Slips printed|Handed out|Signed in with own PIN|Still pending)',t))
    b.close()
