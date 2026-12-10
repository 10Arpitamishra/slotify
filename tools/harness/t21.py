from e2e_lib import *
import json,os
seed=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'seed.json')))
tid=seed['tid']
with sync_playwright() as p:
    b,pg,errs=start(p); login(pg)
    date=pg.evaluate("(()=>{let d=new Date();while(true){const w=d.getDay();if(w>=1&&w<=5)break;d.setDate(d.getDate()+1)}return d.toISOString().slice(0,10)})()")
    print('date',date)
    print('publish',pg.evaluate("call('slotify_publish',{p_note:'t'}).then(r=>JSON.stringify(r))"))
    # rules: Revision, Activity, PT may join across any class (as the school said); Maths for classes 1-3
    for s in ['revision','activity','pt']: print(pg.evaluate("([s])=>call('slotify_save_merge_rule',{p_subject:s,p_classes:[],p_max:null,p_note:''}).then(r=>r.ok)",[s]))
    away=['UMA','Bhumi','Rajeshwari','Pooja','Preetik','Laxmi','Dia']
    for n in away: pg.evaluate("([t,d])=>call('slotify_set_absences',{p_teacher:t,p_dates:[d],p_part:'full',p_why:'Sick'}).then(r=>r.ok)",[tid[n],date])
    pg.reload(); pg.wait_for_timeout(2000)
    pg.get_by_text('Cover plan',exact=True).first.click(); pg.wait_for_timeout(800)
    pg.evaluate("(d)=>{S.ui.date=d;render()}",date); pg.wait_for_timeout(500)
    t=pg.inner_text('body'); i=t.find('Whole-school plan'); print(t[i:i+1800]); pg.screenshot(path='shots/21_plan.png',full_page=True)
    pg.get_by_role('button',name='Check everyone').click(); pg.wait_for_timeout(600)
    t=pg.inner_text('body'); i=t.find('If someone is away'); print('---STANDBY---'); print(t[i:i+900])
    pg.get_by_role('button',name='Show').first.click(); pg.wait_for_timeout(500)
    t=pg.inner_text('body'); i=t.find('is away all day'); print('---WHATIF---'); print(t[max(0,i-60):i+500])
    pg.screenshot(path='shots/21_whatif.png',full_page=True)
    print('ERRORS',errs)
    b.close()
