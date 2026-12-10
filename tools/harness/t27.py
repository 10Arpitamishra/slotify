from e2e_lib import *
import json,os,subprocess,datetime
seed=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'seed.json')))
tid=seed['tid']
def q(s): return subprocess.run(['su','postgres','-c',f'psql -At -d slotify_test -c "{s}"'],capture_output=True,text=True).stdout.strip()
with sync_playwright() as p:
    b,pg,errs=start(p); login(pg)
    pg.evaluate("call('slotify_publish',{p_note:'t'}).then(r=>JSON.stringify(r))")
    # pick the next school day on which UMA teaches class 2 in P1 (Mondays in the seed)
    d=datetime.date.today()
    while d.weekday()!=0 or d<=datetime.date.today(): d+=datetime.timedelta(days=1)
    D=d.isoformat()
    uma=tid['UMA']; free=q(f"select id from app.people where role='teacher' and active and id<>'{uma}' and app.teacher_free(id,'{D}',1) order by id limit 1")
    def sess(who,w=420):
        pin=pg.evaluate("([t])=>call('slotify_reset_pin',{p_id:t}).then(r=>r.data)",[who]); q(f"update app.people set must_change=false where id='{who}'")
        b2,pg2,e2=start(p,w,900); login(pg2,who,pin); pg2.wait_for_timeout(1200); return b2,pg2,e2
    # the asking teacher
    b1,p1,e1=sess(uma)
    p1.evaluate("(d)=>{S.ui.tdate=d;render()}",D); p1.wait_for_timeout(500)
    p1.locator('button[data-a="swap-open"][data-p="1"]').first.click(); p1.wait_for_timeout(500)
    assert 'Ask someone to take P1' in p1.inner_text('body')
    p1.evaluate("(t)=>{document.querySelector('select[name=to]').value=t;document.querySelector('select[name=to]').dispatchEvent(new Event('change',{bubbles:true}))}",free)
    p1.fill('input[name=reason]','Dentist'); p1.get_by_role('button',name='Send').click(); p1.wait_for_timeout(1500)
    assert q(f"select status from app.swaps where date='{D}'")=='asked'; print('asked')
    assert 'Period swaps' in p1.inner_text('body'); p1.screenshot(path='shots/27_asker.png',full_page=True)
    # the colleague accepts
    b2,p2,e2=sess(free)
    p2.evaluate("(d)=>{S.ui.tdate=d;render()}",D); p2.wait_for_timeout(500)
    t2=p2.inner_text('body'); assert 'asks you to take' in t2; print('colleague sees ask')
    p2.get_by_role('button',name='Yes, I can').click(); p2.wait_for_timeout(1200)
    assert q(f"select status from app.swaps where date='{D}'")=='accepted'; print('accepted')
    # the office approves
    pg.reload(); pg.wait_for_timeout(2000); pg.evaluate("S.ui.tab='requests';render()"); pg.wait_for_timeout(500)
    assert 'Period swaps waiting for you' in pg.inner_text('body'); pg.screenshot(path='shots/27_office.png',full_page=True)
    pg.get_by_role('button',name='Approve',exact=True).first.click(); pg.wait_for_timeout(1500)
    assert q(f"select sub_id from app.covers where date='{D}' and class_id='2' and period=1")==free; print('approved and saved as cover')
    for bb,ee in [(b1,e1),(b2,e2)]:
        assert not ee,ee; bb.close()
    print('ERRORS',errs); assert not errs
    b.close()
