import os
"""Seed the local test school through the same API the website uses. Mirrors the user's screenshots."""
import json, subprocess, urllib.request, sys
API = 'http://localhost:8000/rest/v1/rpc/'
def rpc(fn, **args):
    req = urllib.request.Request(API + fn, data=json.dumps(args).encode(), headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req) as r: return json.loads(r.read() or b'null')
    except urllib.error.HTTPError as e:
        raise RuntimeError(f'{fn}: {e.code} {e.read().decode()}')

code = subprocess.run(['su', 'postgres', '-c', "psql -At -d slotify_test -c 'select setup_code from app.settings'"], capture_output=True, text=True).stdout.strip()
adm = rpc('slotify_create_first_admin', p_code=code, p_id='ADM-0001', p_name='Arpita (Office)', p_pin='admin123')
tok = adm['token']; print('admin token ok')
ps = []; t = 9 * 60
for i in range(1, 8):
    ps.append({'start': f'{t//60:02d}:{t%60:02d}', 'end': f'{(t+40)//60:02d}:{(t+40)%60:02d}'}); t += 40
    if i == 2: t += 20
rpc('slotify_save_settings', p_token=tok, p={'name': 'Sunrise Public School', 'days': ['Mon','Tue','Wed','Thu','Fri','Sat'], 'periods': ps,
    'breaks': [{'after': 2, 'label': 'Lunch', 'lunch': True, 'start': '10:20', 'end': '10:40'}], 'lunchAfter': 2, 'satPeriods': 4,
    'noSportsAfterLunch': True, 'maxPerDay': 6, 'maxInRow': 3,
    'params': {'name': 'Sunrise Public School', 'days': ['Mon','Tue','Wed','Thu','Fri','Sat'], 'n': 7, 'start': '09:00', 'len': 40, 'brkAfter': 0, 'brkLen': 0, 'lunchAfter': 2, 'lunchLen': 20, 'sat': 4}})
SUBJ = [('computer','Computer','theory'),('hindi','hindi','theory'),('maths','Maths','theory'),('evs','evs','theory'),('english','English','theory'),
        ('pt','PT','sports'),('activity','Activity','activity'),('revision','Revision','theory'),('sst','SST','theory'),('science','Science','theory')]
rpc('slotify_import', p_token=tok, p_kind='subjects', p_rows=[{'id': i, 'name': n, 'short': '', 'kind': k, 'c': c} for c, (i, n, k) in enumerate(SUBJ)])
rpc('slotify_import', p_token=tok, p_kind='classes', p_rows=[{'id': str(i), 'name': str(i), 'strength': 30, 'ct': ''} for i in range(1, 9)])
T = {'UMA': ['maths'], 'Bhumi': ['computer'], 'Rajeshwari': ['hindi'], 'Pooja': ['hindi'], 'Preetik': ['maths'], 'Laxmi': ['evs','science'], 'Dia': ['english'], 'Himanshi': ['english','sst']}
EXTRA = ['Meena','Kavita','Suresh','Anil','Neha','Ritu','Sanjay','Farah','Gopal','Irfan','Jaya','Kiran']
tid = {}
rows = []
for n, (name, subs) in enumerate(T.items(), start=1):
    tid[name] = f'TCH-{n:04d}'; rows.append({'id': tid[name], 'role': 'teacher', 'name': name, 'subjects': subs})
for n, name in enumerate(EXTRA, start=len(T) + 1):
    tid[name] = f'TCH-{n:04d}'; rows.append({'id': tid[name], 'role': 'teacher', 'name': name, 'subjects': ['maths','english'] if n % 2 else ['sst','science']})
rpc('slotify_import', p_token=tok, p_kind='people', p_rows=rows)
D = ['Mon','Tue','Wed','Thu','Fri','Sat']
def grid(spec):
    cells = {}
    for p, row in enumerate(spec, start=1):
        for d, cell in enumerate(row):
            if cell is None: continue
            s, t = cell
            cells[f'{d}-{p}'] = {'s': s, 't': tid[t] if t else '', 'r': ''}
    return cells
C1 = [[('computer','Bhumi')]*6,
      [('hindi','Pooja'),('maths','Preetik'),('evs','Laxmi'),('maths','Preetik'),('hindi','Rajeshwari'),('pt','UMA')],
      [('maths','UMA'),('evs','Laxmi'),('english','Dia'),('evs','Laxmi'),('english','Dia'),('activity','Bhumi')],
      [('evs','Laxmi'),('maths','UMA'),('hindi','Pooja'),('maths','Preetik'),('maths','Preetik'),('revision','Rajeshwari')],
      [('english','Himanshi'),('english','Dia'),('english','Dia'),('english','Himanshi'),('evs','Laxmi'),None],
      [('maths','UMA'),('hindi','Rajeshwari'),('maths','UMA'),('hindi','Rajeshwari'),('maths','UMA'),None],
      [('revision','UMA')]*5 + [None]]
C2 = [[('maths','UMA')]*6,
      [('sst','Himanshi'),('english','Dia'),('','Pooja'),('computer','Bhumi'),('science','Laxmi'),('pt','Bhumi')],
      [('science','Laxmi'),('hindi','Pooja'),('english','Himanshi'),('maths','Preetik'),('','Pooja'),('activity','Himanshi')],
      [('','Pooja'),('sst','Himanshi'),('hindi','Rajeshwari'),('sst','Himanshi'),('english','Dia'),('revision','UMA')],
      [('english','Dia'),('computer','Bhumi'),('maths','Preetik'),('hindi','Pooja'),('sst','Himanshi'),None],
      [('hindi','Rajeshwari'),('science','Laxmi'),('sst','Himanshi'),('english','Dia'),('maths','Preetik'),None],
      [('revision','Bhumi')]*5 + [None]]
rpc('slotify_save_cells', p_token=tok, p_class='1', p_cells=grid(C1))
rpc('slotify_save_cells', p_token=tok, p_class='2', p_cells=grid(C2))
for k, c in enumerate(range(3, 9)):
    a, b = EXTRA[2*k], EXTRA[2*k+1]
    sa = 'maths' if (EXTRA.index(a) + len(T) + 1) % 2 else 'sst'; sb = 'maths' if (EXTRA.index(b) + len(T) + 1) % 2 else 'sst'
    spec = []
    for p in range(1, 8):
        who, s = (a, sa) if p % 2 else (b, sb)
        if p == 7: s = 'revision'
        spec.append([(s, who)] * 5 + ([(s, who)] if p <= 4 else [None]))
    rpc('slotify_save_cells', p_token=tok, p_class=str(c), p_cells=grid(spec))
FIRST = ['Aarav','Ananya','Rohan','Priya','Rahul','Sneha','Karan','Isha','Kabir','Meera','Arjun','Diya']
LAST = ['Sharma','Verma','Gupta','Singh','Mishra','Patel','Shah','Jain','Rao','Nair']
stu = []; n = 1
for c in range(1, 9):
    for j in range(5):
        stu.append({'id': f'STU-2026-{n:04d}', 'role': 'student', 'name': f'{FIRST[(n+j)%12]} {LAST[(n*3+c)%10]}', 'class_id': str(c), 'roll': str(j+1)}); n += 1
stu.append({'id': f'STU-2026-{n:04d}', 'role': 'student', 'name': 'Tara Das', 'class_id': ''})
out = rpc('slotify_import', p_token=tok, p_kind='people', p_rows=stu)
pins = {x['id']: x['pin'] for x in out}
# two students have signed in and chosen their own PIN
for sid in ['STU-2026-0001', 'STU-2026-0002']:
    s = rpc('slotify_login', p_id=sid, p_pin=pins[sid]); rpc('slotify_change_pin', p_token=s['token'], p_old=pins[sid], p_new='9876')
json.dump({'admin_pin': 'admin123', 'pins': pins, 'tid': tid}, open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'seed.json'), 'w'))
print('seeded', len(stu), 'students,', len(rows), 'teachers')
