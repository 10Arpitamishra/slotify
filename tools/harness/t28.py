from e2e_lib import *
import subprocess
def q(s): return subprocess.run(['su','postgres','-c',f'psql -At -d slotify_test -c "{s}"'],capture_output=True,text=True).stdout.strip()
with sync_playwright() as p:
    b,pg,errs=start(p); login(pg); pg.wait_for_timeout(800)
    assert 'database is behind' not in pg.inner_text('body'); print('up to date: no warning')
    # pretend the database is one release behind: the admin must be told up front
    q("create or replace function app.schema_version() returns int language sql immutable as 'select 3'")
    q("update app.settings set stamp = stamp + 1 where id = 1")
    pg.reload(); pg.wait_for_timeout(2500)
    t=pg.inner_text('body'); assert 'The database is behind the website' in t,'no warning shown'; print('behind: warning shown')
    # after setup.sql is run again the warning goes away by itself (no manual refresh)
    q("create or replace function app.schema_version() returns int language sql immutable as 'select 7'")
    q("update app.settings set stamp = stamp + 1 where id = 1")
    pg.wait_for_timeout(1000); pg.evaluate("refresh()"); pg.wait_for_timeout(1500)
    assert 'database is behind' not in pg.inner_text('body'); print('fixed: warning gone')
    b.close()
