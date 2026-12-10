from e2e_lib import *
import json,os
tid=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'seed.json')))['tid']
with sync_playwright() as p:
    b,pg,errs=start(p,w=390,h=844); login(pg)
    date=pg.evaluate("(()=>{let d=new Date();while(true){const w=d.getDay();if(w>=1&&w<=5)break;d.setDate(d.getDate()+1)}return d.toISOString().slice(0,10)})()")
    pg.evaluate("call('slotify_publish',{p_note:'t'})")
    for s in ['revision','activity','pt']: pg.evaluate("([s])=>call('slotify_save_merge_rule',{p_subject:s,p_classes:[],p_max:null,p_note:''})",[s])
    pg.evaluate("([t,d])=>call('slotify_set_absences',{p_teacher:t,p_dates:[d],p_part:'full',p_why:'Sick'})",[tid['Bhumi'],date])
    pg.reload(); pg.wait_for_timeout(2000)
    pg.evaluate("()=>{S.ui.tab='cover';S.ui.date="+json.dumps(date)+";render()}"); pg.wait_for_timeout(600)
    w=pg.evaluate("document.documentElement.scrollWidth"); print('scrollWidth',w,'(viewport 390)')
    pg.screenshot(path='shots/22_plan_mobile.png',full_page=False)
    t=pg.inner_text('body'); print('plan shown:', 'Whole-school plan' in t)
    print('ERRORS',errs); b.close()
