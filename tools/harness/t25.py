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
    for n in ['UMA','Bhumi','Rajeshwari','Pooja','Preetik','Laxmi','Dia']: pg.evaluate("([t,d])=>call('slotify_set_absences',{p_teacher:t,p_dates:[d],p_part:'full',p_why:'Sick'}).then(r=>r.ok)",[tid[n],date])
    pg.reload(); pg.wait_for_timeout(2000)
    pg.get_by_text('Cover plan',exact=True).first.click(); pg.wait_for_timeout(800)
    pg.evaluate("(d)=>{S.ui.date=d;render()}",date); pg.wait_for_timeout(500)
    # pick the first option that joins classes
    idx=pg.evaluate("""(()=>{const el=[...document.querySelectorAll('.plan-opt')];return el.findIndex(e=>/joins Class/.test(e.innerText))})()""")
    print('option with a join:',idx); assert idx>=0
    pg.locator('.plan-opt').nth(idx).get_by_role('button',name='Use this arrangement').click(); pg.wait_for_timeout(400)
    pg.get_by_role('button',name='Use it').click(); pg.wait_for_timeout(1500)
    n=int(q("select count(*) from app.merges where status='active'")); print('joins saved',n); assert n>=1
    pg.reload(); pg.wait_for_timeout(2000)
    pg.get_by_text('Cover plan',exact=True).first.click(); pg.wait_for_timeout(800)
    pg.evaluate("(d)=>{S.ui.date=d;render()}",date); pg.wait_for_timeout(500)
    t=pg.inner_text('body'); assert 'Classes joined on' in t,'no joined card'; print('joined card ok')
    m=pg.evaluate("S.d.merges[0]"); print(m)
    # teacher preview
    pg.evaluate("(k)=>{S.ui.as=k;S.ui.tab=null;S.ui.tdate=today();render()}",m['ht']); pg.wait_for_timeout(500)
    tt=pg.inner_text('body'); assert 'joins your' in tt,'teacher does not see the join'; print('teacher sees join')
    pg.screenshot(path='shots/25_teacher.png',full_page=True)
    stu=q(f"select id from app.people where role='student' and class_id='{m['guest']}' limit 1")
    pg.evaluate("(k)=>{S.ui.as=k;S.ui.tab=null;S.ui.tdate=today();render()}",stu); pg.wait_for_timeout(500)
    st=pg.inner_text('body'); assert 'your class joins' in st,'student does not see the join'; print('student sees join')
    pg.evaluate("()=>{S.ui.as=null;S.ui.tab='cover';render()}"); pg.wait_for_timeout(500)
    # cancel a join, then mark a missed lesson
    nm=int(q("select count(*) from app.missed where status='open'")); print('open missed',nm)
    if nm:
        pg.get_by_role('button',name='Made up').first.click(); pg.wait_for_timeout(1200)
        assert int(q("select count(*) from app.missed where status='made_up'"))==1
        print('made up ok')
    pg.get_by_role('button',name='Cancel Class').first.click() if False else None
    pg.locator('button[data-a="merge-cancel"]').first.click(); pg.wait_for_timeout(400)
    pg.get_by_role('button',name='Cancel the join').click(); pg.wait_for_timeout(1500)
    assert int(q("select count(*) from app.merges where status='active'"))==n-1,'cancel did not work'
    pg.screenshot(path='shots/25_cover.png',full_page=True)
    print('ERRORS',errs); assert not errs
    b.close()
