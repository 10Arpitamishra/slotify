from e2e_lib import *
def txt(pg): return pg.inner_text('body')
with sync_playwright() as p:
    b,pg,errs=start(p); login(pg)
    pg.get_by_text('Timetable',exact=True).first.click(); pg.wait_for_timeout(600)
    # open a flagged cell (Class 1 Mon P7)
    cells=pg.locator('button.cell.has-warn'); print('warn cells',cells.count())
    cells.nth(cells.count()-5).click(); pg.wait_for_timeout(500)
    pg.screenshot(path='shots/02_cell.png'); print('--- CELL PANEL ---'); print(pg.locator('.modal,[role=dialog]').first.inner_text()[:1500])
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    # bulk review
    pg.get_by_role('button',name='Review all 6').click(); pg.wait_for_timeout(500)
    pg.screenshot(path='shots/02_bulk.png'); print('--- BULK ---'); print(pg.locator('.modal,[role=dialog]').first.inner_text()[:1500])
    print(errs); b.close()
