from e2e_lib import *
import re
with sync_playwright() as p:
    b,pg,errs=start(p,390,844); login(pg)
    pg.screenshot(path='shots/18_m_dash.png',full_page=True)
    # mobile nav: find nav items
    for name,f in [('Timetable','18_m_tt'),('People & PINs','18_m_people')]:
        el=pg.get_by_text(name,exact=True)
        el.first.click(); pg.wait_for_timeout(700); pg.screenshot(path=f'shots/{f}.png',full_page=True)
    pg.get_by_role('button',name=re.compile('PIN slips')).first.click(); pg.wait_for_timeout(600); pg.screenshot(path='shots/18_m_slips.png',full_page=True)
    ov=pg.evaluate("document.documentElement.scrollWidth>document.documentElement.clientWidth")
    print('horizontal overflow on slips:',ov, errs); b.close()
