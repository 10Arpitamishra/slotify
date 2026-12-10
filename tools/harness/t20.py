from e2e_lib import *
import re
def dlg(pg): return pg.locator('.modal,[role=dialog]').last
with sync_playwright() as p:
    b,pg,errs=start(p); login(pg)
    pg.get_by_text('School setup',exact=True).first.click(); pg.wait_for_timeout(700)
    t=pg.inner_text('body'); i=t.find('School data check'); print(t[i:i+1500]); pg.screenshot(path='shots/20_setup.png',full_page=True)
    # add a joining rule for Maths: classes 1,2,3
    pg.get_by_role('button',name='Add a rule').click(); pg.wait_for_timeout(400)
    dlg(pg).locator('select[name=subj]').select_option(label='Maths')
    dlg(pg).locator('input[name=anycls]').uncheck()
    for c in ['1','2','3']: dlg(pg).locator(f'input[name=cls][value="{c}"]').check()
    dlg(pg).get_by_role('button',name='Save').click(); pg.wait_for_timeout(1200)
    # an "any class" PT rule with max 60
    pg.get_by_role('button',name='Add a rule').click(); pg.wait_for_timeout(400)
    dlg(pg).locator('select[name=subj]').select_option(label='PT'); dlg(pg).locator('input[name=max]').fill('60')
    dlg(pg).get_by_role('button',name='Save').click(); pg.wait_for_timeout(1200)
    t=pg.inner_text('body'); i=t.find('When classes may join'); print('---RULES---'); print(t[i:i+700])
    # edit maths rule, ensure it shows checked classes
    pg.locator('#sec-merge').get_by_role('button',name='Edit').first.click(); pg.wait_for_timeout(300)
    print('checked:',[dlg(pg).locator(f'input[name=cls][value="{c}"]').is_checked() for c in ['1','2','3','4']], 'any:',dlg(pg).locator('input[name=anycls]').is_checked())
    dlg(pg).get_by_role('button',name='Cancel').click(); pg.wait_for_timeout(200)
    # recent changes
    pg.locator('summary:has-text("Show the last")').click(); pg.wait_for_timeout(300)
    t=pg.inner_text('body'); i=t.find('Recent changes'); print('---AUDIT---'); print(t[i:i+500])
    # data-check "Open" button
    pg.locator('#sec-check summary').first.click() if pg.locator('#sec-check details:not([open])').count() else None
    print(errs); b.close()
