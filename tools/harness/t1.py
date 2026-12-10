from e2e_lib import *
with sync_playwright() as p:
    b,pg,errs=start(p); login(pg)
    pg.get_by_text('Timetable',exact=True).first.click(); pg.wait_for_timeout(800)
    pg.screenshot(path='shots/01_tt.png',full_page=True)
    print(pg.inner_text('body')[:2500]); print(errs)
    b.close()
