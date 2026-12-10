from e2e_lib import *
import re
def body(pg): return pg.inner_text('body')
with sync_playwright() as p:
    b,pg,errs=start(p); login(pg)
    pg.get_by_text('Timetable',exact=True).first.click(); pg.wait_for_timeout(600)
    # make a double-booking: class 1 Mon P1 (Computer/Bhumi); set class 2 Mon P1 teacher to Bhumi? find what class 2 Mon P1 is
    pg.locator('select').first.select_option('3'); pg.wait_for_timeout(500)
    cell=pg.locator('button.cell').first   # Mon P1 class 3
    cell.click(); pg.wait_for_timeout(400)
    dlg=pg.locator('.modal,[role=dialog]').last
    print(dlg.inner_text()[:300]); 
    sels=dlg.locator('select'); print('selects',sels.count())
    sels.nth(0).select_option(label='Computer'); 
    sels.nth(1).select_option(index=1) if False else None
    opts=sels.nth(1).locator('option').all_inner_texts(); print([o for o in opts if 'Bhumi' in o])
    sels.nth(1).select_option(label=[o for o in opts if o.startswith('Bhumi')][0])
    pg.screenshot(path='shots/04_clash_edit.png')
    dlg.get_by_role('button',name=re.compile('Save|Done|Apply')).first.click(); pg.wait_for_timeout(1200)
    t=body(pg); print('MUST FIX' in t.upper(), re.findall(r'Must fix \(\d+\)',t), re.findall(r'(Ready to publish|Fix \d+ problem|Not ready[^\n]*)',t))
    pg.screenshot(path='shots/04_clash.png',full_page=True)
    print([l for l in t.split('\n') if 'booked' in l.lower() or 'two places' in l.lower()][:4])
    print(errs); b.close()
