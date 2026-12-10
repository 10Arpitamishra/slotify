from e2e_lib import *
import re
def count(pg):
    m=re.search(r'Please check \((\d+)\)',pg.inner_text('body')); return int(m.group(1)) if m else 0
with sync_playwright() as p:
    b,pg,errs=start(p); login(pg)
    pg.get_by_text('Timetable',exact=True).first.click(); pg.wait_for_timeout(600)
    n0=count(pg); print('warnings before',n0)
    pg.get_by_role('button',name='Review all 6').click(); pg.wait_for_timeout(400)
    pg.get_by_role('button',name='Yes, UMA can teach Revision').click(); pg.wait_for_timeout(1200)
    n1=count(pg); print('after allow UMA->Revision',n1, '(expect',n0-6,')')
    # Any teacher for Revision via cell panel
    pg.locator('button.cell.has-warn').filter(has_text='Revision').first.click(); pg.wait_for_timeout(400)
    pg.get_by_role('button',name='Any teacher can take Revision').click(); pg.wait_for_timeout(400); print(pg.locator('.modal,[role=dialog]').last.inner_text()[:300]); pg.get_by_role('button',name='Yes, any teacher').click(); pg.wait_for_timeout(1500)
    n2=count(pg); print('after Any teacher Revision',n2)
    print(pg.locator('.toast').all_inner_texts())
    # reload: persisted?
    pg.reload(); pg.wait_for_selector('input[name=id]',timeout=3000) if False else None
    pg.wait_for_timeout(1500)
    if pg.locator('input[name=id]').count(): login(pg)
    pg.get_by_text('Timetable',exact=True).first.click(); pg.wait_for_timeout(800)
    print('after reload',count(pg)); print(errs)
    pg.screenshot(path='shots/03_after.png')
    b.close()
