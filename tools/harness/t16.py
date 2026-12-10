from e2e_lib import *
import re,sys
def dlg(pg): return pg.locator('.modal,[role=dialog]').last
def rows(pg):
    out=[]
    for tr in dlg(pg).locator('table tbody tr').all():
        ins=tr.locator('input[type=text],input:not([type])').evaluate_all('e=>e.map(x=>x.value)') if tr.locator('input').count() else []
        sel=tr.locator('select').evaluate_all('e=>e.map(x=>x.options[x.selectedIndex]?.text)')
        chk=tr.locator('input[type=checkbox]').first.is_checked() if tr.locator('input[type=checkbox]').count() else None
        st=tr.locator('td').nth(6).inner_text().replace('\n',' ') if tr.locator('td').count()>6 else ''
        out.append((chk,ins,sel,st))
    return out
def upload(pg,files,role=''):
    pg.get_by_role('button',name='Upload photo or document').click(); pg.wait_for_timeout(400)
    if role: dlg(pg).locator('select[name=role]').select_option(role)
    dlg(pg).locator('input[type=file]').first.set_input_files(['img/'+f for f in files])
    dlg(pg).get_by_role('button',name='Read names').click()
    pg.wait_for_selector('text=/Confirm and import|Nothing found|could not|Start again/i',timeout=180000); pg.wait_for_timeout(600)
with sync_playwright() as p:
    b,pg,errs=start(p); login(pg)
    pg.get_by_text('People & PINs',exact=True).first.click(); pg.wait_for_timeout(500)
    upload(pg,['3_multi.png','8_class2.pdf'])
    dlg(pg).get_by_role('button',name=re.compile('Confirm and import')).click(); pg.wait_for_timeout(3500)
    print(dlg(pg).inner_text()[:200].replace('\n',' | '))
    dlg(pg).locator('button[data-a=imp-done]').click(); pg.wait_for_timeout(600)
    pg.get_by_role('button',name=re.compile('PIN slips')).first.click(); pg.wait_for_timeout(800)
    sel=pg.locator('select'); print('selects',[sel.nth(k).locator('option').all_inner_texts()[:2] for k in range(sel.count())])
    sel.nth(0).select_option(label='Class 5')
    pg.wait_for_timeout(500)
    print('shown:',re.findall(r'\d+ people shown',pg.inner_text('body')))
    pg.get_by_text('Select all shown').click(); pg.wait_for_timeout(300)
    pg.get_by_role('button',name='Print or download slips').click(); pg.wait_for_timeout(1200)
    print('=== ISSUE DIALOG ==='); print(dlg(pg).inner_text()[:1200]); print(dlg(pg).locator('button').all_inner_texts())
    dlg(pg).get_by_role('button',name='Make slips').click(); pg.wait_for_timeout(2500)
    print('=== SLIPS ==='); print(dlg(pg).inner_text()[:900]); print(dlg(pg).locator('button').all_inner_texts())
    pg.screenshot(path='shots/14_slips.png')
    dlg(pg).locator('button[data-a=slips-done]').click(); pg.wait_for_timeout(800)
    def stats(): 
        t=pg.inner_text('body'); return dict((k,int(v)) for v,k in re.findall(r'(\d+)\s*\n(Have a PIN|Slips printed|Handed out|Signed in with own PIN|Still pending)',t))
    print('after issue:',stats())
    pg.get_by_text('Select all shown').click(); pg.wait_for_timeout(300)
    pg.get_by_role('button',name='Mark as handed out').click(); pg.wait_for_timeout(600)
    print('=== CONFIRM ==='); print(dlg(pg).inner_text()[:500]); 
    btns=dlg(pg).locator('button').all_inner_texts(); print(btns)
    dlg(pg).get_by_role('button',name='Yes, mark them').click(); pg.wait_for_timeout(1500)
    print('after handed:',stats(), [l for l in pg.inner_text('body').split('\n') if 'pending distribution' in l])
    pg.reload(); pg.wait_for_timeout(1200)
    if pg.locator('input[name=id]').count(): login(pg)
    t=pg.inner_text('body'); i=t.find('Hand out PIN slips'); print('DASH:',t[i:i+160].replace('\n',' | '))
    pg.get_by_text('People & PINs',exact=True).first.click(); pg.wait_for_timeout(600)
    pg.get_by_role('button',name=re.compile('PIN slips')).first.click(); pg.wait_for_timeout(600); print('after reload:',stats())
    pg.get_by_text('View pending').first.click(); pg.wait_for_timeout(500); print('view pending ->',re.findall(r'\d+ people shown',pg.inner_text('body')))
    pg.screenshot(path='shots/15_after_handed.png',full_page=True)
    print(errs); b.close()
