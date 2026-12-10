from e2e_lib import *
import re
with sync_playwright() as p:
    b,pg,errs=start(p); login(pg)
    t=pg.inner_text('body'); i=t.find('Get your school ready'); print(t[i:i+1400])
    # open People & PINs and the upload dialog
    pg.get_by_text('People & PINs',exact=True).first.click(); pg.wait_for_timeout(700)
    pg.screenshot(path='shots/07_people.png',full_page=True)
    print(pg.inner_text('main')[:1500] if pg.locator('main').count() else pg.inner_text('body')[:1500])
    print(errs); b.close()
