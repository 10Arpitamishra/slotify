from e2e_lib import *
import re,sys
def dlg(pg): return pg.locator('.modal,[role=dialog]').last
files=sys.argv[1:]
with sync_playwright() as p:
    b,pg,errs=start(p); login(pg)
    pg.get_by_text('People & PINs',exact=True).first.click(); pg.wait_for_timeout(500)
    pg.get_by_role('button',name='Upload photo or document').click(); pg.wait_for_timeout(500)
    print(dlg(pg).inner_text()[:600]); print(dlg(pg).locator('button').all_inner_texts())
    pg.screenshot(path='shots/08_pick.png')
    inp=dlg(pg).locator('input[type=file]'); print('file inputs',inp.count(), inp.first.get_attribute('accept'), inp.first.get_attribute('multiple'))
    inp.first.set_input_files(['img/'+f for f in files]); pg.wait_for_timeout(500)
    print(dlg(pg).inner_text()[:500]); print(dlg(pg).locator('button').all_inner_texts())
    dlg(pg).get_by_role('button',name=re.compile('Read|Scan|Next|Upload')).last.click()
    pg.wait_for_selector('text=/Confirm and import|Nothing found|could not/i',timeout=120000)
    pg.wait_for_timeout(800)
    pg.screenshot(path='shots/08_preview.png',full_page=True)
    print('=== PREVIEW ==='); print(dlg(pg).inner_text()[:2500]); print(errs); b.close()
