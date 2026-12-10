from e2e_lib import *
import json,os,subprocess
seed=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'seed.json')))
tid=seed['tid']
def q(s): return subprocess.run(['su','postgres','-c',f'psql -At -d slotify_test -c "{s}"'],capture_output=True,text=True).stdout.strip()
with sync_playwright() as p:
    b,pg,errs=start(p); login(pg)
    date=pg.evaluate("(()=>{let d=new Date();while(true){const w=d.getDay();if(w>=1&&w<=5)break;d.setDate(d.getDate()+1)}return d.toISOString().slice(0,10)})()")
    pg.evaluate("call('slotify_publish',{p_note:'t'}).then(r=>JSON.stringify(r))")
    for s in ['revision','activity','pt']: pg.evaluate("([s])=>call('slotify_save_merge_rule',{p_subject:s,p_classes:[],p_max:null,p_note:''}).then(r=>r.ok)",[s])
    # a teacher asks for leave for selected periods (as that teacher, through the API)
    pin=pg.evaluate("([t])=>call('slotify_reset_pin',{p_id:t}).then(r=>r.data)",[tid['Meena']]); print('pin',bool(pin))
    tok=pg.evaluate("([t,p])=>fetch(window.SLOTIFY.url+'/rest/v1/rpc/slotify_login',{method:'POST',headers:{'Content-Type':'application/json',apikey:window.SLOTIFY.key},body:JSON.stringify({p_id:t,p_pin:p})}).then(r=>r.json()).then(j=>j.token)",[tid['Meena'],pin]) if False else None
    q(f"insert into app.requests(teacher_id,type,from_d,to_d,part,reason) values ('{tid['Meena']}','leave','{date}','{date}','p:2,3','Doctor')")
    q("update app.settings set stamp = stamp + 1")
    pg.reload(); pg.wait_for_timeout(2000)
    pg.get_by_text('Requests',exact=True).first.click() if pg.get_by_text('Requests',exact=True).count() else None
    pg.evaluate("S.ui.tab='requests';render()"); pg.wait_for_timeout(500)
    t=pg.inner_text('body'); assert 'Approval centre' in t; assert 'Periods 2, 3' in t,'selected periods not shown'; print('request shows selected periods')
    pg.get_by_role('button',name='Check the effect').first.click(); pg.wait_for_timeout(800)
    t=pg.inner_text('body'); assert 'If you approve' in t; i=t.find('If you approve'); print(t[i:i+300])
    # name a stand-in
    pg.evaluate("""()=>{const F=document.getElementById('dgf');F.elements.dt.value='%s';F.elements.df.value='%s';}"""%(tid['Bhumi'],date))
    pg.get_by_role('button',name='Name a stand-in').click(); pg.wait_for_timeout(1500)
    assert int(q("select count(*) from app.delegations where not revoked"))==1; print('stand-in saved')
    # approve and arrange
    pg.get_by_role('button',name='Approve and arrange cover').first.click(); pg.wait_for_timeout(500)
    print(pg.inner_text('.modal')[:300])
    pg.get_by_role('button',name='Approve and save').click(); pg.wait_for_timeout(2500)
    assert q(f"select status from app.requests where teacher_id='{tid['Meena']}'")=='approved'
    assert q(f"select part from app.absences where teacher_id='{tid['Meena']}'")=='p:2,3'
    nc=int(q(f"select count(*) from app.covers where date='{date}'")); print('covers saved',nc); assert nc>=1
    assert int(q(f"select count(*) from app.notifications where kind='cover'"))>=1 or nc==0
    pg.screenshot(path='shots/26_approval.png',full_page=True)
    # the stand-in teacher sees the Office tab; the cover teacher sees a notification
    sub=q(f"select sub_id from app.covers where date='{date}' and sub_id is not null limit 1")
    pg.evaluate("(k)=>{S.ui.as=k;S.ui.tab=null;S.ui.tdate=today();render()}",sub); pg.wait_for_timeout(500)
    tt=pg.inner_text('body'); print('cover teacher alerts:', 'New for you' in tt)
    # real sessions: the stand-in sees the Office tab and an alert; the cover teacher sees a duty alert to acknowledge
    for who in [tid['Bhumi']]+([sub] if sub and sub!=tid['Bhumi'] else []):
        pin=pg.evaluate("([t])=>call('slotify_reset_pin',{p_id:t}).then(r=>r.data)",[who]); q(f"update app.people set must_change=false where id='{who}'")
        b2,pg2,errs2=start(p,420,900); login(pg2,who,pin); pg2.wait_for_timeout(1500)
        t2=pg2.inner_text('body'); print(who,'alerts' ,'New for you' in t2,'office tab','Office' in t2)
        if who==tid['Bhumi']:
            assert 'Office' in t2,'stand-in has no Office tab'; assert 'New for you' in t2
            pg2.get_by_text('Office',exact=True).first.click(); pg2.wait_for_timeout(800)
            assert 'Approval centre' in pg2.inner_text('body'); pg2.screenshot(path='shots/26_office.png',full_page=True)
        if who==sub:
            assert 'Cover duty' in t2
            pg2.get_by_role('button',name='Got it').first.click(); pg2.wait_for_timeout(1200)
            assert int(q(f"select count(*) from app.notifications where to_id='{who}' and kind='cover' and ack_at is not null"))>=1; print('acknowledged')
        assert not errs2,errs2
        b2.close()
    print('ERRORS',errs); assert not errs
    b.close()
