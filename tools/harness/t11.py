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
    upload(pg,['1_printed_class3.png','3_multi.png','8_class2.pdf','4_teachers.png','7_ids.png'])
    rs=rows(pg); print(len(rs),'rows'); [print(r) for r in rs if r[0] is False or 'odd' in r[3].lower() or 'Check' in r[3]]
    # fix the I/l misread by editing, then import
    dlg(pg).get_by_role('button',name=re.compile('Confirm and import')).click(); pg.wait_for_timeout(4000)
    dlg(pg).locator('button[data-a=imp-done]').click(); pg.wait_for_timeout(800)
    # re-upload same file
    upload(pg,['1_printed_class3.png'])
    t=dlg(pg).inner_text(); print('=== REUPLOAD ==='); print(t[:200].replace('\n',' | ')); print([l for l in t.split('\n') if 'already imported' in l.lower()])
    for r in rows(pg): print(r)
    pg.screenshot(path='shots/10_reupload.png')
    dlg(pg).get_by_role('button',name='Cancel').click(); pg.wait_for_timeout(500)
    # history
    print('=== HISTORY ==='); h=pg.get_by_text(re.compile('Import history')); print(h.count())
    if h.count(): h.first.click(); pg.wait_for_timeout(500); print(pg.inner_text('body')[-900:])
    print(errs); b.close()
