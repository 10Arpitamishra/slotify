from e2e_lib import *
import re
def dlg(pg): return pg.locator('.modal,[role=dialog]').last
with sync_playwright() as p:
    b,pg,errs=start(p,820,1100); login(pg)
    pg.get_by_text('Timetable',exact=True).first.click(); pg.wait_for_timeout(500)
    pg.get_by_role('button',name=re.compile('Check and publish')).first.click(); pg.wait_for_timeout(500)
    dlg(pg).get_by_role('button',name='Next: review changes').click(); pg.wait_for_timeout(400)
    dlg(pg).get_by_role('button',name='Next: publish').click(); pg.wait_for_timeout(400)
    pg.screenshot(path='shots/19_tablet_publish.png')
    dlg(pg).get_by_role('button',name='Publish now').click(); pg.wait_for_timeout(2500)
    print(dlg(pg).inner_text()[:200].replace('\n',' | '))
    dlg(pg).locator('button:has-text("Done")').click(); pg.wait_for_timeout(500)
    pg.get_by_text('People & PINs',exact=True).first.click(); pg.wait_for_timeout(500)
    pg.get_by_role('button',name=re.compile('PIN slips')).first.click(); pg.wait_for_timeout(500)
    pg.locator('select').nth(0).select_option(label='Class 2'); pg.wait_for_timeout(400)
    pg.get_by_text('Select all shown').click(); pg.get_by_role('button',name='Print or download slips').click(); pg.wait_for_timeout(400)
    dlg(pg).get_by_role('button',name='Make slips').click(); pg.wait_for_timeout(2500)
    sid,name,cls,pin=[r.split('\t') for r in dlg(pg).inner_text().split('\n') if r.startswith('STU-')][0]
    b.close()
    b,pg,e2=start(p,820,1100); login(pg,sid,pin)
    ins=pg.locator('input[type=password]'); ins.nth(0).fill('4827'); ins.nth(1).fill('4827')
    pg.get_by_role('button').filter(has_text=re.compile('Save and continue')).first.click(); pg.wait_for_timeout(1800)
    print('STUDENT VIEW:',pg.inner_text('body')[:420].replace('\n',' | ')); pg.screenshot(path='shots/19_student.png')
    print(errs,e2); b.close()
