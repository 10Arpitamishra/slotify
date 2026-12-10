from e2e_lib import *
import re,json
def body(pg): return pg.inner_text('body')
def dlg(pg): return pg.locator('.modal,[role=dialog]').last
with sync_playwright() as p:
    b,pg,errs=start(p); login(pg)
    pg.get_by_text('Timetable',exact=True).first.click(); pg.wait_for_timeout(600)
    state={'n':0,'calls':0}
    def h(route):
        state['calls']+=1
        if state['n']==0:
            state['n']+=1; route.fulfill(status=500,content_type='application/json',body=json.dumps({'message':'boom','code':'XX000'}))
        else: route.continue_()
    pg.route('**/rpc/slotify_publish',h)
    pg.get_by_role('button',name=re.compile('Check and publish')).first.click(); pg.wait_for_timeout(500)
    dlg(pg).get_by_role('button',name='Next: review changes').click(); pg.wait_for_timeout(500)
    dlg(pg).get_by_role('button',name='Next: publish').click(); pg.wait_for_timeout(500)
    print('=== STEP 3 ==='); print(dlg(pg).inner_text()[:900]); pg.screenshot(path='shots/06_step3.png')
    print([x for x in dlg(pg).locator('button').all_inner_texts()])
    btn=dlg(pg).get_by_role('button',name=re.compile('^Publish'))
    btn.click(); pg.wait_for_timeout(1200)
    print('=== AFTER FAILURE ==='); print(dlg(pg).inner_text()[:900]); pg.screenshot(path='shots/06_fail.png')
    print('toasts',pg.locator('.toast').all_inner_texts())
    # dashboard must still say not published
    # retry with rapid double click
    btn=dlg(pg).get_by_role('button',name=re.compile('Publish|Try again'))
    print('retry buttons',dlg(pg).locator('button').all_inner_texts())
    btn.last.dblclick(); pg.wait_for_timeout(2500)
    print('server publish calls (1 failed + retries):',state['calls'])
    print('=== AFTER RETRY ==='); print(dlg(pg).inner_text()[:700] if pg.locator('.modal,[role=dialog]').count() else body(pg)[:300]); pg.screenshot(path='shots/06_done.png')
    print('toasts',pg.locator('.toast').all_inner_texts()); print(errs); b.close()
