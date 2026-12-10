from e2e_lib import *
with sync_playwright() as p:
    b,pg,errs=start(p); login(pg)
    pg.screenshot(path='shots/00_dash.png',full_page=True)
    print(pg.inner_text('body')[:1800]); print(errs)
    b.close()
