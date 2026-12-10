from e2e_lib import *
import re,json
def body(pg): return pg.inner_text('body')
with sync_playwright() as p:
    b,pg,errs=start(p); login(pg)
    pg.get_by_text('Timetable',exact=True).first.click(); pg.wait_for_timeout(600)
    # clash in class 3 Mon P1
    pg.locator('select').first.select_option('3'); pg.wait_for_timeout(400)
    pg.locator('button.cell').first.click(); pg.wait_for_timeout(300)
    dlg=pg.locator('.modal,[role=dialog]').last; s=dlg.locator('select')
    s.nth(0).select_option(label='Computer'); o=s.nth(1).locator('option').all_inner_texts()
    s.nth(1).select_option(label=[x for x in o if x.startswith('Bhumi')][0])
    dlg.get_by_role('button',name=re.compile('Save|Done|Apply')).first.click(); pg.wait_for_timeout(1000)
    # A: publish blocked by errors
    pg.get_by_role('button',name=re.compile('Check and publish')).first.click(); pg.wait_for_timeout(700)
    print('=== BLOCKED STEP ==='); print(pg.locator('.modal,[role=dialog]').last.inner_text()[:900])
    pg.screenshot(path='shots/05_blocked.png')
    btns=pg.locator('.modal button,[role=dialog] button').all_inner_texts(); print('buttons',btns)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    # fix clash: set class 3 Mon P1 back to Maths/Meena
    pg.locator('button.cell').first.click(); pg.wait_for_timeout(300)
    dlg=pg.locator('.modal,[role=dialog]').last; s=dlg.locator('select')
    s.nth(0).select_option(label='Maths'); o=s.nth(1).locator('option').all_inner_texts()
    s.nth(1).select_option(label=[x for x in o if x.startswith('Meena')][0])
    dlg.get_by_role('button',name=re.compile('Save|Done|Apply')).first.click(); pg.wait_for_timeout(1000)
    print('must fix left:',re.findall(r'Must fix \(\d+\)',body(pg)))
    # B: simulated failure then retry
    state={'n':0}
    def h(route):
        if 'slotify_publish' in route.request.url and state['n']==0:
            state['n']+=1; route.fulfill(status=500,content_type='application/json',body=json.dumps({'message':'boom','code':'XX000'}))
        else: route.continue_()
    pg.route('**/rpc/slotify_publish',h)
    pg.get_by_role('button',name=re.compile('Check and publish')).first.click(); pg.wait_for_timeout(600)
    print('=== STEP 1 ==='); print(pg.locator('.modal,[role=dialog]').last.inner_text()[:700])
    def nxt():
        bs=pg.locator('.modal button.btn:not(.sec),[role=dialog] button.btn:not(.sec)'); return bs.last
    for i in range(3):
        t=pg.locator('.modal,[role=dialog]').last.inner_text()
        if 'Publish' in t and 'now' in t.lower() or i==2: break
        nxt().click(); pg.wait_for_timeout(700)
    print('=== STEP N ==='); print(pg.locator('.modal,[role=dialog]').last.inner_text()[:700])
    print(pg.locator('.modal button,[role=dialog] button').all_inner_texts())
    pg.screenshot(path='shots/05_publish_step.png')
    print(errs); b.close()
