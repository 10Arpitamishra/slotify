from e2e_lib import *
import json,os
seed=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'seed.json')))
tid=seed['tid']
with sync_playwright() as p:
    b,pg,errs=start(p); login(pg)
    date=pg.evaluate("(()=>{let d=new Date();while(true){const w=d.getDay();if(w>=1&&w<=5)break;d.setDate(d.getDate()+1)}return d.toISOString().slice(0,10)})()")
    print('publish',pg.evaluate("call('slotify_publish',{p_note:'t'}).then(r=>JSON.stringify(r))"))
    pg.evaluate("([t,d])=>call('slotify_set_absences',{p_teacher:t,p_dates:[d],p_part:'full',p_why:'Sick'}).then(r=>r.ok)",[tid['UMA'],date])
    pg.reload(); pg.wait_for_timeout(2000)
    pg.get_by_text('Cover plan',exact=True).first.click(); pg.wait_for_timeout(800)
    pg.evaluate("(d)=>{S.ui.date=d;render()}",date); pg.wait_for_timeout(500)
    t=pg.inner_text('body')
    assert 'no valid cover' not in t, 'old wording still shown'
    btns=pg.get_by_role('button',name='Use this arrangement')
    n=btns.count(); print('use buttons',n)
    assert n>=1,'no use button'
    btns.first.click(); pg.wait_for_timeout(500)
    print(pg.inner_text('.modal') if pg.locator('.modal').count() else 'no modal')
    pg.get_by_role('button',name='Use it').click(); pg.wait_for_timeout(1500)
    saved=pg.evaluate("Object.values(S.d.covers).filter(x=>x.date==='"+date+"').length")
    print('covers in memory',saved)
    pg.reload(); pg.wait_for_timeout(2000)
    after=pg.evaluate("Object.values(S.d.covers).filter(x=>x.date==='"+date+"')")
    print('covers after reload',len(after), sorted(set((x['sub'] or 'self') for x in after))[:6])
    assert len(after)==saved and saved>0
    # nobody is given two classes in one period
    seen=set()
    for x in after:
        k=(x['p'],x['sub'])
        if x['sub']: assert k not in seen,'teacher twice in a period'; seen.add(k)
    pg.screenshot(path='shots/24_use.png',full_page=True)
    print('ERRORS',errs); assert not errs
    b.close()
