import os
import json, subprocess, threading, urllib.request
API = 'http://localhost:8000/rest/v1/rpc/'
seed = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'seed.json')))
def rpc(fn, **args):
    req = urllib.request.Request(API + fn, data=json.dumps(args).encode(), headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req) as r: return 200, json.loads(r.read() or b'null')
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read() or b'null')
def sql(q): return subprocess.run(['su','postgres','-c',f'psql -At -d slotify_test -c "{q}"'],capture_output=True,text=True).stdout.strip()
ok = lambda c, m: print(('PASS ' if c else 'FAIL ') + m)
tok = rpc('slotify_login', p_id='ADM-0001', p_pin='admin123')[1]['token']
tid = seed['tid']

# --- C: publishing ---
ok(sql('select live_version from app.settings') == '0', 'nothing live before publishing')
# a clash in the draft must block publishing, and leave live untouched
rpc('slotify_save_cells', p_token=tok, p_class='3', p_cells={'0-1': {'s': 'maths', 't': tid['UMA'], 'r': ''}})
st, body = rpc('slotify_publish', p_token=tok, p_note='should fail')
ok(st == 400 and body['message'] == 'clashes' and 'UMA is in 2 and 3 at the same time (Mon P1)' in (body['details'] or ''), f'clash blocks publishing with a readable reason: {body.get("details")!r}')
ok(sql('select live_version from app.settings') == '0' and sql('select count(*) from app.slots_live') == '0', 'failed publish changed nothing')
rpc('slotify_save_cells', p_token=tok, p_class='3', p_cells={'0-1': {'s': 'maths', 't': tid['Meena'], 'r': ''}})
# a subject with no teacher also blocks
rpc('slotify_save_cells', p_token=tok, p_class='4', p_cells={'5-4': {'s': 'pt', 't': '', 'r': ''}})
st, body = rpc('slotify_publish', p_token=tok, p_note='x'); ok(st == 400 and 'PT has no teacher' in body['details'], 'period with a subject but no teacher blocks publishing')
rpc('slotify_save_cells', p_token=tok, p_class='4', p_cells={'5-4': {'s': 'pt', 't': tid['Anil'], 'r': ''}})
# warnings ("doesn't usually teach") never block
st, v = rpc('slotify_publish', p_token=tok, p_note='First timetable')
ok(st == 200 and v == 1, f'publish all 8 classes succeeds with warnings present (version {v})')
ok(sql('select count(*) from app.slots_live') == sql('select count(*) from app.slots_draft'), 'every draft cell is live')
ok(sql('select count(distinct class_id) from app.slots_live') == '8', 'all eight classes published')
st, d = rpc('slotify_data', p_token=tok); ok(d['meta']['version'] == 1 and d['meta']['note'] == 'First timetable', 'published status comes back on reload')
st, v2 = rpc('slotify_publish', p_token=tok, p_note='again'); ok(v2 == 2, 'publishing again works (safe retry)')
# students and teachers see the live version only
s = rpc('slotify_login', p_id='STU-2026-0006', p_pin=seed['pins']['STU-2026-0006'])[1]
st, sd = rpc('slotify_data', p_token=s['token']); ok(list(sd['live'].keys()) == ['2'] and 'draft' not in sd and 'people' not in sd, 'student sees only their own class, live, no draft, no people/PINs')
st, e = rpc('slotify_publish', p_token=s['token'], p_note='x'); ok(st == 400 and e['message'] == 'not_allowed', 'student cannot publish')
st, e = rpc('slotify_issue_slips', p_token=s['token'], p_ids=['STU-2026-0007'], p_replace=False); ok(e['message'] == 'not_allowed', 'student cannot make PIN slips')
st, e = rpc('slotify_import_people', p_token=s['token'], p_rows=[], p_meta={}); ok(e['message'] == 'not_allowed', 'student cannot import people')
# restore a version (was the other WHERE-less delete)
st, _ = rpc('slotify_restore', p_token=tok, p_version=1); ok(st == 200, 'restore a version into the draft works')

# --- B: teacher eligibility ---
before = sql("select subjects from app.people where id='TCH-0001'")
rpc('slotify_allow_subject', p_token=tok, p_teacher='TCH-0001', p_subject='revision', p_allow=True)
rpc('slotify_allow_subject', p_token=tok, p_teacher='TCH-0001', p_subject='revision', p_allow=True)
ok(sql("select subjects from app.people where id='TCH-0001'") == '{maths,revision}', f'allow adds Revision once and keeps Maths (was {before})')
rpc('slotify_save_item', p_token=tok, p_kind='subjects', p_id='activity', p={'name': 'Activity', 'short': '', 'kind': 'activity', 'c': 6, 'open': True})
rpc('slotify_save_item', p_token=tok, p_kind='subjects', p_id='activity', p={'name': 'Activity', 'short': 'Act', 'kind': 'activity', 'c': 6})
ok(sql("select open from app.subjects where id='activity'") == 't', 'any-teacher flag set, and kept when edited without it')

# --- D/E: import, IDs, duplicates ---
dupname = sql("select name from app.people where id='STU-2026-0005'")
rows = [{'ref': 0, 'role': 'student', 'name': dupname.upper(), 'class_id': '1', 'roll': '7'},
        {'ref': 1, 'role': 'student', 'name': 'Zoya Khan', 'class_id': '5', 'roll': ''},
        {'ref': 2, 'role': 'student', 'name': 'No Class Kid', 'class_id': ''},
        {'ref': 3, 'role': 'teacher', 'name': 'Mrs. Lata Iyer', 'subjects': ['maths', 'nonsense']},
        {'ref': 4, 'role': 'student', 'name': 'Existing Id', 'class_id': '1', 'id': 'STU-2026-0003'}]
existing = sql("select name from app.people where id='STU-2026-0003'")
st, r = rpc('slotify_import_people', p_token=tok, p_rows=rows, p_meta={'files': [{'name': 'class1.jpg', 'hash': 'abc'}], 'detected': 5})
by = {x['ref']: x for x in r['results']}
ok(by[1]['status'] == 'created' and by[1]['id'] == 'STU-2026-0042', f"new student gets next year-style ID: {by[1].get('id')}")
ok(by[3]['status'] == 'created' and by[3]['id'] == 'TCH-0021', f"new teacher keeps the school's TCH-0001 style: {by[3].get('id')}")
ok(sql(f"select subjects from app.people where id='{by[3]['id']}'") == '{maths}', 'unknown subject names are dropped, known ones kept')
ok(by[2]['status'] == 'needs_class', 'student without a class is not imported')
ok(by[4]['status'] == 'exists' and sql("select name from app.people where id='STU-2026-0003'") == existing, 'existing School ID: skipped, record unchanged')
ok(by[0]['status'] == 'possible_duplicate' and by[0]['id'] == 'STU-2026-0005', f'name already in Slotify (any capitals) -> possible duplicate, not created: {by[0]}')
ok(sql("select imported||'/'||skipped from app.imports order by at desc limit 1") == '2/3', 'import history row records counts')
# same name again -> possible duplicate, never silently created
st, r2 = rpc('slotify_import_people', p_token=tok, p_rows=[{'ref': 0, 'role': 'student', 'name': 'zoya  KHAN', 'class_id': '5'}], p_meta={})
ok(r2['results'][0]['status'] == 'possible_duplicate' and r2['results'][0]['id'] == 'STU-2026-0042', 'same name again is flagged as possible duplicate')
st, r3 = rpc('slotify_import_people', p_token=tok, p_rows=[{'ref': 0, 'role': 'student', 'name': 'Zoya Khan', 'class_id': '5', 'allow_duplicate': True}], p_meta={'history': 'no'})
ok(r3['results'][0]['status'] == 'created' and r3['results'][0]['id'] == 'STU-2026-0043', 'office can confirm a second person with the same name')
# simultaneous imports never produce the same ID
res = []
def imp(k):
    st, r = rpc('slotify_import_people', p_token=tok, p_rows=[{'ref': i, 'role': 'student', 'name': f'Batch{k} Kid{chr(65+i)}', 'class_id': '6'} for i in range(15)], p_meta={'history': 'no'})
    res.append((st, r))
th = [threading.Thread(target=imp, args=(k,)) for k in range(4)]
[t.start() for t in th]; [t.join() for t in th]
ids = [x['id'] for st, r in res for x in r['results']]
ok(all(st == 200 for st, _ in res) and len(ids) == 60 and len(set(ids)) == 60, f'4 imports at once: 60 people, 60 different IDs ({min(ids)}…{max(ids)})')
ok(sql("select count(*) from (select id from app.people group by id having count(*)>1) x") == '0', 'no duplicate IDs in the database')
# a failing row rolls back the whole call: nobody half-saved
n0 = sql("select count(*) from app.people")
st, e = rpc('slotify_import_people', p_token=tok, p_rows=[{'ref': 0, 'role': 'student', 'name': 'Rollback Test', 'class_id': '1'}], p_meta={'import_id': '00000000-0000-0000-0000-000000000000'})
ok(st == 400 and sql("select count(*) from app.people") == n0, 'failed import call saves nothing')

# --- F: PIN slips ---
st, r = rpc('slotify_issue_slips', p_token=tok, p_ids=['STU-2026-0001', 'STU-2026-0003', 'STU-2026-0004'], p_replace=False)
made = {x['id']: x['pin'] for x in r['slips']}; sk = {x['id']: x['why'] for x in r['skipped']}
ok(sk.get('STU-2026-0001') == 'own_pin' and set(made) == {'STU-2026-0003', 'STU-2026-0004'}, 'student with own PIN skipped; others get slips')
ok(rpc('slotify_login', p_id='STU-2026-0003', p_pin=seed['pins']['STU-2026-0003'])[1].get('error') == 'bad_login' and 'token' in rpc('slotify_login', p_id='STU-2026-0003', p_pin=made['STU-2026-0003'])[1], 'new slip PIN works, old unused first PIN does not')
ok('token' in rpc('slotify_login', p_id='STU-2026-0001', p_pin='9876')[1], 'own chosen PIN untouched')
ok(sql("select count(*) from app.people where id='STU-2026-0003' and slip_printed_at is null") == '1', 'making a slip is not the same as printing')
rpc('slotify_mark_printed', p_token=tok, p_ids=['STU-2026-0003'])
ok(sql("select count(*) from app.people where id='STU-2026-0003' and slip_printed_at is not null and handed_out_at is null") == '1', 'printing does not mark handed out')
st, n = rpc('slotify_mark_handed', p_token=tok, p_ids=['STU-2026-0003', 'STU-2026-0004'], p_on=True)
ok(n == 2 and sql("select handed_out_by from app.people where id='STU-2026-0004'") == 'ADM-0001', 'bulk hand-out records date and who')
st, r = rpc('slotify_issue_slips', p_token=tok, p_ids=['STU-2026-0004'], p_replace=False)
ok(r['skipped'][0]['why'] == 'handed_out', 'a handed-out slip is not replaced by accident')
rpc('slotify_mark_handed', p_token=tok, p_ids=['STU-2026-0004'], p_on=False)
ok(sql("select handed_out_at is null from app.people where id='STU-2026-0004'") == 't', 'undo hand-out works')
st, d = rpc('slotify_data', p_token=tok); p = d['people']['STU-2026-0003']
ok(p['printed'] and p['handed'] and p['handed_by'] == 'Arpita (Office)', 'slip status comes back on reload')

# --- Phase 1: class size, merge rules, audit trail ---
st, d = rpc('slotify_data', p_token=tok)
cnt = int(sql("select count(*) from app.people where role='student' and class_id='1' and active"))
ok(d['classes']['1']['strength'] == cnt, f"class size comes from the student list ({cnt}), not the typed number")
rpc('slotify_save_item', p_token=tok, p_kind='classes', p_id='1', p={'name': '1', 'strength': 99, 'ct': ''})
st, d = rpc('slotify_data', p_token=tok)
ok(d['classes']['1']['strength'] == cnt and d['classes']['1']['listed'] == 99, 'a wrong typed number cannot override the student list')
rpc('slotify_save_item', p_token=tok, p_kind='classes', p_id='1', p={'name': '1', 'strength': cnt, 'ct': ''})
sql("insert into app.classes(id,name,strength) values ('zz','ZZ',12) on conflict do nothing")
st, d = rpc('slotify_data', p_token=tok)
ok(d['classes']['zz']['strength'] == 12, 'a class with no students yet falls back to the typed number')
sql("delete from app.classes where id='zz'")
st, _ = rpc('slotify_save_merge_rule', p_token=tok, p_subject='maths', p_classes=['1', '2', '3'], p_max=0, p_note='Classes 1 to 3 may join for Maths')
ok(st == 204 or st == 200, 'admin can save a merge rule')
st, _ = rpc('slotify_save_merge_rule', p_token=tok, p_subject='pt', p_classes=[], p_max=60, p_note='')
st, d = rpc('slotify_data', p_token=tok)
ok(d['mergeRules']['maths'] == {'classes': ['1', '2', '3'], 'max': None, 'note': 'Classes 1 to 3 may join for Maths', 'gap': None}, 'maths rule: classes 1-3, room limit applies')
st, _ = rpc('slotify_save_merge_rule', p_token=tok, p_subject='activity', p_classes=[], p_max=0, p_note='', p_gap=99)
st2, d2 = rpc('slotify_data', p_token=tok)
ok(st in (200, 204) and d2['mergeRules']['activity']['gap'] == 99, 'a rule can allow any classes to sit together (gap 99)')
st, b = rpc('slotify_save_merge_rule', p_token=tok, p_subject='activity', p_classes=[], p_max=0, p_note='', p_gap=500)
ok(st == 400, 'an impossible class gap is refused')
st, _ = rpc('slotify_save_merge_rule', p_token=tok, p_subject='activity', p_classes=[], p_max=0, p_note='', p_gap=None)
st2, d2 = rpc('slotify_data', p_token=tok)
ok(d2['mergeRules']['activity']['gap'] is None, 'saving without a gap goes back to the usual neighbours-only')
ok(d['mergeRules']['pt']['classes'] == [] and d['mergeRules']['pt']['max'] == 60, 'PT rule: any class, at most 60')
st, e = rpc('slotify_save_merge_rule', p_token=tok, p_subject='maths', p_classes=['nope'], p_max=0, p_note='')
ok(st == 400 and e['message'] == 'not_found', 'a rule naming an unknown class is refused')
st, e = rpc('slotify_save_merge_rule', p_token=tok, p_subject='nope', p_classes=[], p_max=0, p_note='')
ok(st == 400 and e['message'] == 'not_found', 'a rule for an unknown subject is refused')
rpc('slotify_save_item', p_token=tok, p_kind='rooms', p_id='class-3', p={'name': 'Class 3 room', 'type': 'class', 'capacity': 30, 'shared': False, 'home': '3'})
st, d = rpc('slotify_data', p_token=tok)
ok(d['rooms']['class-3']['home'] == '3' and d['rooms']['class-3']['capacity'] == 30, 'a classroom can belong to a class')
rpc('slotify_save_item', p_token=tok, p_kind='rooms', p_id='class-3', p={'name': 'Class 3 room', 'type': 'class', 'capacity': 32, 'shared': False})
st, d = rpc('slotify_data', p_token=tok)
ok(d['rooms']['class-3']['home'] == '3', 'saving a room without the home field keeps its home class')
# who may do what

st, srow = rpc('slotify_reset_pin', p_token=tok, p_id='STU-2026-0005'); spin = srow
stud = rpc('slotify_login', p_id='STU-2026-0005', p_pin=spin)[1]['token']
st, e = rpc('slotify_save_merge_rule', p_token=stud, p_subject='maths', p_classes=[], p_max=0, p_note=''); ok(st == 400 and e['message'] == 'not_allowed', 'a student cannot save a merge rule')
st, sd = rpc('slotify_data', p_token=stud); ok('mergeRules' not in sd and 'audit' not in sd, 'students never receive merge rules or the audit trail')

# --- Phase 4: joined classes are saved as records, and missed lessons are tracked ---
import datetime
dd = datetime.date.today()
while dd.weekday() != 0 or dd <= datetime.date.today(): dd += datetime.timedelta(days=1)
D = dd.isoformat()
UMA, BHUMI = tid['UMA'], tid['Bhumi']
J = lambda **k: dict(k)
good = {'cid': '1', 'host': '2', 'p': 1, 'hs': 'maths', 'ht': UMA, 'gs': 'computer', 'absent': BHUMI, 'freed': '', 'lesson': 'replaced'}
st, _ = rpc('slotify_apply_plan', p_token=stud, p_date=D, p_covers=[], p_merges=[good]); ok(st == 400, 'a student cannot save an arrangement')
for bad, why in [({**good, 'cid': '4'}, 'a class outside the rule'), ({**good, 'ht': BHUMI}, 'a host lesson that is not in the timetable'), ({**good, 'host': '1'}, 'a class joining itself'),
                 ({**good, 'hs': 'computer', 'ht': BHUMI, 'host': '2'}, 'a subject with no joining rule'), ({**good, 'p': 99}, 'a period that does not exist')]:
    st, e = rpc('slotify_apply_plan', p_token=tok, p_date=D, p_covers=[], p_merges=[bad]); ok(st == 400, 'backend refuses ' + why)
st, e = rpc('slotify_apply_plan', p_token=tok, p_date=D, p_covers=[], p_merges=[good, {**good, 'cid': '2', 'host': '3', 'ht': tid['Rajeshwari'] if False else sql("select teacher_id from app.slots_live where class_id='3' and day=0 and period=1")}])
ok(st == 400, 'backend refuses a chain (a class that is joining cannot also be joined)')
ok(sql("select count(*) from app.merges") == '0' and sql("select count(*) from app.covers") == '0', 'a refused arrangement saved nothing')
st, _ = rpc('slotify_apply_plan', p_token=tok, p_date=D, p_covers=[{'date': D, 'cid': '3', 'p': 1, 'absent': UMA, 'sub': '', 'self': True, 'subj': 'maths', 'r': ''}], p_merges=[good])
ok(st in (200, 204), 'admin saves an arrangement with a join and a self-study period')
ok(sql("select count(*) from app.merges where status='active'") == '1', 'the join is saved as one record')
ok(sql("select reason||'/'||status from app.missed where class_id='1' and period=1") == 'merged/open', 'the class that joined a different lesson has a missed lesson')
ok(sql("select reason||'/'||status from app.missed where class_id='3' and period=1") == 'self_study/open', 'self-study is recorded as a missed lesson')
st, d = rpc('slotify_data', p_token=tok)
ok(len(d['merges']) == 1 and d['merges'][0]['guest'] == '1' and d['merges'][0]['host'] == '2', 'admin sees the join')
ok(len(d['missed']) == 2, 'admin sees both missed lessons')
st, e = rpc('slotify_reset_pin', p_token=tok, p_id=UMA); tkn = rpc('slotify_login', p_id=UMA, p_pin=e)[1]['token']
st, d = rpc('slotify_data', p_token=tkn)
ok(len(d['merges']) == 1 and any(m['tid'] == UMA for m in d['missed']), 'the host teacher sees the join, and the teacher of a missed lesson sees it')
st, d = rpc('slotify_data', p_token=stud)
ok(len(d['merges']) == 1, 'a student of the class that moved sees the join')
other = sql("select id from app.people where role='student' and class_id='5' limit 1")
st, o = rpc('slotify_reset_pin', p_token=tok, p_id=other); otk = rpc('slotify_login', p_id=other, p_pin=o)[1]['token']
st, d = rpc('slotify_data', p_token=otk)
ok(d['merges'] == [] and 'missed' not in d, 'a student of an unrelated class sees no joins and no missed lessons')
mid = sql("select id from app.missed where class_id='1' and period=1")
st, _ = rpc('slotify_set_missed', p_token=tok, p_id=mid, p_status='made_up', p_note='Extra period Sat', p_made_up_on=D)
ok(sql("select status from app.missed where id='%s'" % mid) == 'made_up', 'a missed lesson can be marked made up')
st, _ = rpc('slotify_set_covers', p_token=tok, p_rows=[{'date': D, 'cid': '3', 'p': 1, 'absent': UMA, 'sub': '', 'self': True, 'subj': 'maths', 'r': ''}])
ok(sql("select status from app.missed where id='%s'" % mid) == 'made_up', 'changing cover later never reopens a made-up lesson')
st, _ = rpc('slotify_cancel_merge', p_token=stud, p_id=sql("select id from app.merges limit 1")); ok(st == 400, 'a student cannot cancel a join')
st, _ = rpc('slotify_cancel_merge', p_token=tok, p_id=sql("select id from app.merges limit 1"))
ok(sql("select status from app.merges limit 1") == 'cancelled', 'admin can cancel a join')
st, _ = rpc('slotify_set_missed', p_token=tok, p_id=mid, p_status='open', p_note='', p_made_up_on=None)
st, _ = rpc('slotify_set_covers', p_token=tok, p_rows=[{'date': D, 'cid': '3', 'p': 1, 'absent': UMA, 'sub': '', 'self': False, 'subj': 'maths', 'r': ''}])
ok(sql("select count(*) from app.missed where date='%s'" % D) == '0', 'removing a cover and cancelling a join clears the open missed lessons')
st, d = rpc('slotify_data', p_token=tok); acts = [a['action'] for a in d['audit']]
ok('plan_apply' in acts and 'merge_cancel' in acts and 'missed_set' in acts, 'the audit trail records the arrangement, the cancel and the missed-lesson change')

# --- Phase 5: selected-period absences, stand-in for the principal, notifications ---
def teacher_token(name):
    st, pin = rpc('slotify_reset_pin', p_token=tok, p_id=tid[name]); return rpc('slotify_login', p_id=tid[name], p_pin=pin)[1]['token']
ttok = teacher_token('Rajeshwari'); dtok = teacher_token('Meena')
st, _ = rpc('slotify_set_absences', p_token=tok, p_teacher=tid['Preetik'], p_dates=[D], p_part='p:3,4', p_why='Training'); ok(st in (200, 204), 'an absence for selected periods is accepted')
ok(sql("select part from app.absences where teacher_id='%s'" % tid['Preetik']) == 'p:3,4', 'the selected periods are stored')
for bad in ['p:0', 'p:3,', 'bogus', 'p:1,2,3,4,5,6,7,8,9,10,11,12,13']:
    st, _ = rpc('slotify_set_absences', p_token=tok, p_teacher=tid['Preetik'], p_dates=[D], p_part=bad, p_why='x'); ok(st == 400, 'a bad part of day is refused: ' + bad)
st, _ = rpc('slotify_send_request', p_token=ttok, p={'type': 'leave', 'from': D, 'to': D, 'part': 'p:2,3', 'reason': 'Doctor'}); ok(st in (200, 204), 'a teacher can ask for leave for selected periods')
st, _ = rpc('slotify_send_request', p_token=ttok, p={'type': 'leave', 'from': D, 'to': D, 'part': 'zzz', 'reason': ''}); ok(st == 400, 'a teacher cannot send a bad part of day')
st, _ = rpc('slotify_send_request', p_token=ttok, p={'type': 'hack', 'from': D, 'to': D, 'part': 'full', 'reason': ''}); ok(st == 400, 'a teacher cannot send an unknown request type')
st, d = rpc('slotify_data', p_token=tok)
ok(any(n['kind'] == 'request_new' and 'Rajeshwari' in n['title'] or 'asked for leave' in n['title'] for n in d['notifications']), 'the office is notified about a new request')
req = [r for r in d['requests'] if r['tid'] == tid['Rajeshwari'] and r['status'] == 'pending'][0]['id']
st, _ = rpc('slotify_decide', p_token=dtok, p_id=req, p_status='approved', p_reply='', p_dates=[D]); ok(st == 400, 'a teacher who is not standing in cannot approve')
st, _ = rpc('slotify_set_delegate', p_token=dtok, p_delegate=tid['Meena'], p_from=D, p_to=D); ok(st == 400, 'a teacher cannot name a stand-in')
st, _ = rpc('slotify_set_delegate', p_token=stud, p_delegate=tid['Meena'], p_from=D, p_to=D); ok(st == 400, 'a student cannot name a stand-in')
today = datetime.date.today().isoformat(); later = (datetime.date.today() + datetime.timedelta(days=3)).isoformat(); future = (datetime.date.today() + datetime.timedelta(days=10)).isoformat()
st, _ = rpc('slotify_set_delegate', p_token=tok, p_delegate=tid['Meena'], p_from=future, p_to=future); ok(st in (200, 204), 'the principal can name a stand-in for later dates')
st, d = rpc('slotify_data', p_token=dtok); ok(d['me']['deputy'] is False, 'before the dates begin, the stand-in has no extra rights')
st, _ = rpc('slotify_decide', p_token=dtok, p_id=req, p_status='approved', p_reply='', p_dates=[D]); ok(st == 400, 'and cannot approve yet')
st, _ = rpc('slotify_set_delegate', p_token=tok, p_delegate=tid['Meena'], p_from=today, p_to=later); ok(st in (200, 204), 'the principal can name a stand-in from today')
ok(sql("select count(*) from app.delegations where not revoked") == '1', 'a new stand-in replaces the old one')
st, d = rpc('slotify_data', p_token=dtok); ok(d['me']['deputy'] is True and d['me']['role'] == 'teacher', 'the stand-in is still a teacher, with the office switched on')
ok(any(r['id'] == req for r in d['requests']), 'the stand-in sees every request')
ok(any(n['kind'] == 'delegate' and n['ack'] and not n['acked'] for n in d['notifications']), 'the stand-in is told, and must acknowledge')
nid = [n['id'] for n in d['notifications'] if n['kind'] == 'delegate'][0]
st, _ = rpc('slotify_ack', p_token=tok, p_id=nid); ok(st == 400, 'nobody else can acknowledge for them')
st, _ = rpc('slotify_ack', p_token=dtok, p_id=nid); ok(sql("select count(*) from app.notifications where id='%s' and ack_at is not null" % nid) == '1', 'the stand-in can acknowledge')
st, _ = rpc('slotify_decide', p_token=dtok, p_id=req, p_status='approved', p_reply='OK', p_dates=[D]); ok(st in (200, 204), 'the stand-in can approve leave')
ok(sql("select part from app.absences where teacher_id='%s' and date='%s'" % (tid['Rajeshwari'], D)) == 'p:2,3', 'approving selected-period leave marks only those periods')
st, d = rpc('slotify_data', p_token=ttok); ok(any(n['kind'] == 'request_decided' and 'approved' in n['title'] for n in d['notifications']), 'the teacher is told the answer')
for fn, args in [('slotify_publish', {'p_note': 'x'}), ('slotify_reset_pin', {'p_id': tid['UMA']}), ('slotify_save_merge_rule', {'p_subject': 'maths', 'p_classes': [], 'p_max': 0, 'p_note': ''}),
                 ('slotify_delete_item', {'p_kind': 'subjects', 'p_id': 'maths'}), ('slotify_revoke_delegate', {})]:
    st, _ = rpc(fn, p_token=dtok, **args); ok(st == 400, 'the stand-in cannot use ' + fn)
st, _ = rpc('slotify_apply_plan', p_token=dtok, p_date=D, p_covers=[{'date': D, 'cid': '3', 'p': 2, 'absent': tid['Rajeshwari'], 'sub': tid['Bhumi'], 'self': False, 'subj': 'maths', 'r': ''}], p_merges=[])
ok(st in (200, 204), 'the stand-in can arrange cover')
btok = teacher_token('Bhumi'); st, d = rpc('slotify_data', p_token=btok)
ok(any(n['kind'] == 'cover' and n['ack'] and not n['acked'] for n in d['notifications']), 'the cover teacher is notified and must acknowledge')
st, _ = rpc('slotify_set_covers', p_token=dtok, p_rows=[{'date': D, 'cid': '3', 'p': 2, 'absent': tid['Rajeshwari'], 'sub': tid['Anil'], 'self': False, 'subj': 'maths', 'r': ''}])
st, d = rpc('slotify_data', p_token=btok); ok(any(n['kind'] == 'cover_cancelled' for n in d['notifications']), 'a teacher whose cover was taken away is told')
nids = [n['id'] for n in d['notifications'] if not n['read']]
st, _ = rpc('slotify_mark_read', p_token=btok, p_ids=None); st, d = rpc('slotify_data', p_token=btok); ok(all(n['read'] for n in d['notifications']), 'everything can be marked read')
st, d = rpc('slotify_data', p_token=stud); ok(all(n['kind'] not in ('cover', 'request_new') for n in d['notifications']), 'a student gets none of the staff notifications')
st, _ = rpc('slotify_revoke_delegate', p_token=tok); st, _ = rpc('slotify_decide', p_token=dtok, p_id=req, p_status='declined', p_reply='', p_dates=[]); ok(st == 400, 'once the principal ends it, the stand-in has no rights')
st, d = rpc('slotify_data', p_token=tok); ok(d['delegations'] == [], 'no stand-in is listed after it ends')

# --- Phase 6: a teacher asks another to take a period (one way, or a two-way swap) ---
D2 = (dd + datetime.timedelta(days=7)).isoformat(); D3 = (dd + datetime.timedelta(days=14)).isoformat(); PAST = (datetime.date.today() - datetime.timedelta(days=3)).isoformat()
utok = teacher_token('UMA')
free1 = sql("select id from app.people where role='teacher' and active and id<>'%s' and app.teacher_free(id,'%s',1) order by id limit 1" % (UMA, D2))
busy1 = sql("select teacher_id from app.slots_live where day=0 and period=1 and teacher_id<>'%s' limit 1" % UMA)
ask = {'date': D2, 'cid': '2', 'p': 1, 'to': free1, 'reason': 'Dentist'}
st, _ = rpc('slotify_ask_swap', p_token=stud, p=ask); ok(st == 400, 'a student cannot ask for a swap')
st, _ = rpc('slotify_ask_swap', p_token=utok, p={**ask, 'cid': '3'}); ok(st == 400, 'a teacher cannot give away a lesson that is not theirs')
st, _ = rpc('slotify_ask_swap', p_token=utok, p={**ask, 'to': busy1}); ok(st == 400, 'a swap to a teacher who already has a class then is refused')
st, _ = rpc('slotify_ask_swap', p_token=utok, p={**ask, 'date': PAST}); ok(st == 400, 'a swap in the past is refused')
st, _ = rpc('slotify_ask_swap', p_token=utok, p={**ask, 'to': UMA}); ok(st == 400, 'a teacher cannot ask themselves')
st, _ = rpc('slotify_ask_swap', p_token=utok, p=ask); ok(st in (200, 204), 'a teacher can ask a free colleague to take a period')
st, _ = rpc('slotify_ask_swap', p_token=utok, p=ask); ok(st == 400, 'the same period cannot be asked twice')
xtok = teacher_token(sql("select name from app.people where id='%s'" % free1)) if False else None
st, pin = rpc('slotify_reset_pin', p_token=tok, p_id=free1); xtok = rpc('slotify_login', p_id=free1, p_pin=pin)[1]['token']
st, d = rpc('slotify_data', p_token=xtok); ok(any(n['kind'] == 'swap_ask' for n in d['notifications']) and len(d['swaps']) == 1, 'the colleague is told, and sees the ask')
sw = d['swaps'][0]['id']
st, _ = rpc('slotify_answer_swap', p_token=ttok, p_id=sw, p_accept=True); ok(st == 400, 'someone else cannot answer for the colleague')
st, _ = rpc('slotify_decide_swap', p_token=xtok, p_id=sw, p_approve=True); ok(st == 400, 'a teacher cannot approve a swap')
st, _ = rpc('slotify_decide_swap', p_token=tok, p_id=sw, p_approve=True); ok(st == 400, 'the office cannot approve before the colleague agrees')
st, _ = rpc('slotify_answer_swap', p_token=xtok, p_id=sw, p_accept=True); ok(st in (200, 204), 'the colleague accepts')
st, d = rpc('slotify_data', p_token=tok); ok(any(n['kind'] == 'swap_new' for n in d['notifications']) and any(w['status'] == 'accepted' for w in d['swaps']), 'the office is told it is waiting for approval')
st, _ = rpc('slotify_decide_swap', p_token=tok, p_id=sw, p_approve=True); ok(st in (200, 204), 'the office approves')
ok(sql("select sub_id||'/'||absent_id from app.covers where date='%s' and class_id='2' and period=1" % D2) == free1 + '/' + UMA, 'approval saves the cover: the colleague takes the class, UMA is the absent teacher')
st, d = rpc('slotify_data', p_token=xtok); ok(any(n['kind'] == 'cover' and n['ack'] for n in d['notifications']), 'the colleague gets the cover duty to acknowledge')
st, _ = rpc('slotify_answer_swap', p_token=xtok, p_id=sw, p_accept=False); ok(st == 400, 'a finished swap cannot be answered again')
# two-way
row = sql("select a.teacher_id||'|'||a.class_id||'|'||a.period||'|'||b.teacher_id||'|'||b.class_id||'|'||b.period from app.slots_live a join app.slots_live b on a.day=0 and b.day=0 and a.period<>b.period and a.teacher_id<>b.teacher_id "
          "where app.teacher_free(b.teacher_id,'%s',a.period) and app.teacher_free(a.teacher_id,'%s',b.period) order by 1 limit 1" % (D3, D3))
at, ac, ap, bt, bc, bp = row.split('|')
st, pin = rpc('slotify_reset_pin', p_token=tok, p_id=at); atok = rpc('slotify_login', p_id=at, p_pin=pin)[1]['token']
st, pin = rpc('slotify_reset_pin', p_token=tok, p_id=bt); btok2 = rpc('slotify_login', p_id=bt, p_pin=pin)[1]['token']
st, _ = rpc('slotify_ask_swap', p_token=atok, p={'date': D3, 'cid': ac, 'p': int(ap), 'to': bt, 'back_class': bc, 'back_p': int(bp)}); ok(st in (200, 204), 'a two-way swap can be asked')
st, _ = rpc('slotify_ask_swap', p_token=atok, p={'date': D3, 'cid': ac, 'p': int(ap), 'to': bt, 'back_class': bc}); ok(st == 400, 'a half-filled return lesson is refused')
sw2 = sql("select id from app.swaps where date='%s'" % D3)
st, _ = rpc('slotify_answer_swap', p_token=btok2, p_id=sw2, p_accept=True); st, _ = rpc('slotify_decide_swap', p_token=tok, p_id=sw2, p_approve=True)
ok(sql("select count(*) from app.covers where date='%s' and ((class_id='%s' and sub_id='%s') or (class_id='%s' and sub_id='%s'))" % (D3, ac, bt, bc, at)) == '2', 'a two-way swap saves both covers')
# decline, reject, cancel
D4 = (dd + datetime.timedelta(days=21)).isoformat()
utok = teacher_token('UMA')
st, _ = rpc('slotify_ask_swap', p_token=utok, p={**ask, 'date': D4}); sw3 = sql("select id from app.swaps where date='%s'" % D4)
st, _ = rpc('slotify_answer_swap', p_token=xtok, p_id=sw3, p_accept=False); ok(sql("select status from app.swaps where id='%s'" % sw3) == 'declined', 'a colleague can decline')
st, _ = rpc('slotify_ask_swap', p_token=utok, p={**ask, 'date': D4}); sw4 = sql("select id from app.swaps where date='%s' and status='asked'" % D4)
st, _ = rpc('slotify_cancel_swap', p_token=ttok, p_id=sw4); ok(st == 400, 'someone else cannot cancel a swap')
st, _ = rpc('slotify_cancel_swap', p_token=utok, p_id=sw4); ok(sql("select status from app.swaps where id='%s'" % sw4) == 'cancelled', 'the person who asked can cancel')
st, _ = rpc('slotify_ask_swap', p_token=utok, p={**ask, 'date': D4}); sw5 = sql("select id from app.swaps where date='%s' and status='asked'" % D4)
st, _ = rpc('slotify_answer_swap', p_token=xtok, p_id=sw5, p_accept=True); st, _ = rpc('slotify_decide_swap', p_token=tok, p_id=sw5, p_approve=False)
ok(sql("select status from app.swaps where id='%s'" % sw5) == 'rejected' and sql("select count(*) from app.covers where date='%s'" % D4) == '0', 'a rejected swap saves nothing')
st, e = rpc('slotify_delete_merge_rule', p_token=stud, p_subject='maths'); ok(st == 400, 'a student cannot delete a merge rule')
rpc('slotify_delete_merge_rule', p_token=tok, p_subject='pt')
ok(sql("select count(*) from app.merge_rules where subject_id='pt'") == '0', 'admin can delete a merge rule')
rpc('slotify_delete_item', p_token=tok, p_kind='subjects', p_id='maths')
ok(sql("select count(*) from app.merge_rules where subject_id='maths'") == '0', 'deleting a subject removes its merge rule')
st, d = rpc('slotify_data', p_token=tok)
acts = [a['action'] for a in d['audit']]
ok('publish' in acts and 'merge_rule_save' in acts and 'pin_reset' in acts and 'delete_subjects' in acts, f'audit trail records publish, rules, PIN reset, delete: {sorted(set(acts))}')
ok(all(a['by'] == 'Arpita (Office)' for a in d['audit'] if a['action'] == 'publish'), 'audit shows the admin by name')
ok(sql("select count(*) from app.audit where action='publish' and target='v1'") == '1', 'publish logged once with its version')
st, e = rpc('slotify_data', p_token=stud); ok(st == 200, 'student payload still loads')
print('done')
