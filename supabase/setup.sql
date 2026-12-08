-- =====================================================================
--  Slotify — database setup for Supabase
--  How to use: Supabase dashboard → SQL Editor → New query →
--  paste this whole file → Run. Safe to run again after an update.
--  At the end it shows a SETUP CODE. You need it once, to create the
--  first admin account on the Slotify website.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- All school data lives in a private schema that the public API cannot
-- reach. The website only talks to the slotify_* functions at the end.
create schema if not exists app;
revoke all on schema app from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname='anon') then execute 'revoke all on schema app from anon'; end if;
  if exists (select 1 from pg_roles where rolname='authenticated') then execute 'revoke all on schema app from authenticated'; end if;
end $$;

-- ------------------------------------------------------------ tables
create table if not exists app.settings(
  id int primary key default 1 check (id = 1),
  school_name text not null default '',
  days text[] not null default '{Mon,Tue,Wed,Thu,Fri,Sat}',
  periods jsonb not null default '[]',
  breaks jsonb not null default '[]',
  lunch_after int not null default 0,
  sat_periods int not null default 0,
  rules jsonb not null default '{"noSportsAfterLunch":true,"maxPerDay":6,"maxInRow":3}',
  params jsonb not null default '{}',
  live_version int not null default 0,
  published_at timestamptz,
  published_by text,
  publish_note text not null default '',
  stamp bigint not null default 0,
  setup_code text
);
insert into app.settings(id, setup_code)
values (1, upper(encode(extensions.gen_random_bytes(4), 'hex')))
on conflict (id) do nothing;

create table if not exists app.people(
  id text primary key check (id ~ '^[A-Z0-9_-]{2,40}$'),
  role text not null check (role in ('admin','teacher','student')),
  name text not null,
  class_id text,
  subjects text[] not null default '{}',
  max_per_day int not null default 0,
  pin_hash text not null,
  must_change boolean not null default true,
  active boolean not null default true,
  failed int not null default 0,
  locked_until timestamptz,
  last_login timestamptz,
  created_at timestamptz not null default now()
);
alter table app.people add column if not exists recovery_hash text;
create unique index if not exists people_recovery_idx on app.people(recovery_hash) where recovery_hash is not null;

create table if not exists app.sessions(
  token_hash text primary key,
  person_id text not null references app.people(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create table if not exists app.subjects(id text primary key, name text not null, short text not null default '', kind text not null default 'theory', color int not null default 0);
create table if not exists app.classes(id text primary key, name text not null, strength int not null default 0, class_teacher text);
create table if not exists app.rooms(id text primary key, name text not null, type text not null default 'class', capacity int not null default 0, shared boolean not null default false);
create table if not exists app.slots_draft(class_id text not null, day int not null, period int not null, subject_id text, teacher_id text, room_id text, primary key (class_id, day, period));
create table if not exists app.slots_live(class_id text not null, day int not null, period int not null, subject_id text, teacher_id text, room_id text, primary key (class_id, day, period));
create table if not exists app.versions(version int primary key, at timestamptz not null default now(), by text, note text not null default '', snapshot jsonb);
create table if not exists app.events(id uuid primary key default gen_random_uuid(), title text not null, kind text not null, from_d date not null, to_d date, classes text[] not null default '{}', teachers text[] not null default '{}', note text not null default '', created_by text, created_at timestamptz not null default now());
create table if not exists app.absences(id uuid primary key default gen_random_uuid(), date date not null, teacher_id text not null, part text not null default 'full', why text not null default 'Leave', created_by text, unique (date, teacher_id));
create table if not exists app.covers(date date not null, class_id text not null, period int not null, absent_id text, sub_id text, self_study boolean not null default false, subject_id text, room_id text, created_by text, primary key (date, class_id, period));
create table if not exists app.requests(id uuid primary key default gen_random_uuid(), teacher_id text not null, type text not null check (type in ('leave','today','problem')), from_d date, to_d date, part text not null default 'full', reason text not null default '', status text not null default 'pending', reply text not null default '', created_at timestamptz not null default now(), decided_by text, decided_at timestamptz);
create table if not exists app.notices(id uuid primary key default gen_random_uuid(), title text not null, body text not null default '', audience text not null default 'all' check (audience in ('all','staff','students')), pinned boolean not null default false, created_by text, created_at timestamptz not null default now());
create table if not exists app.notes(id uuid primary key default gen_random_uuid(), date date not null, class_id text not null, period int not null, teacher_id text not null, text text not null, created_at timestamptz not null default now(), unique (date, class_id, period));

-- Lock every table: Row Level Security on, no policies, no grants.
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'app' loop
    execute format('alter table app.%I enable row level security', t);
    execute format('revoke all on app.%I from public', t);
    if exists (select 1 from pg_roles where rolname='anon') then execute format('revoke all on app.%I from anon', t); end if;
    if exists (select 1 from pg_roles where rolname='authenticated') then execute format('revoke all on app.%I from authenticated', t); end if;
  end loop;
end $$;

-- ------------------------------------------------------------ helpers
create or replace function app.hash(t text) returns text
language sql immutable set search_path = app, extensions as
$$ select encode(extensions.digest(coalesce(t, ''), 'sha256'), 'hex') $$;

create or replace function app.who(p_token text) returns app.people
language plpgsql stable security definer set search_path = app, extensions as $$
declare r app.people;
begin
  select p.* into r from app.sessions s join app.people p on p.id = s.person_id
   where s.token_hash = app.hash(p_token) and s.expires_at > now() and p.active;
  if not found then raise exception 'signed_out'; end if;
  return r;
end $$;

create or replace function app.admin(p_token text) returns app.people
language plpgsql stable security definer set search_path = app, extensions as $$
declare r app.people;
begin
  r := app.who(p_token);
  if r.role <> 'admin' then raise exception 'not_allowed'; end if;
  return r;
end $$;

create or replace function app.staff(p_token text) returns app.people
language plpgsql stable security definer set search_path = app, extensions as $$
declare r app.people;
begin
  r := app.who(p_token);
  if r.role not in ('admin','teacher') then raise exception 'not_allowed'; end if;
  return r;
end $$;

create or replace function app.bump() returns void
language sql security definer set search_path = app as
$$ update app.settings set stamp = (extract(epoch from clock_timestamp()) * 1000)::bigint where id = 1 $$;

create or replace function app.new_pin() returns text
language plpgsql volatile set search_path = app, extensions as $$
declare b bytea := extensions.gen_random_bytes(3);
begin
  return lpad(((get_byte(b,0) * 65536 + get_byte(b,1) * 256 + get_byte(b,2)) % 1000000)::text, 6, '0');
end $$;

create or replace function app.txt_array(j jsonb) returns text[]
language sql immutable as
$$ select coalesce(array(select jsonb_array_elements_text(case when jsonb_typeof(j) = 'array' then j else '[]'::jsonb end)), '{}') $$;

create or replace function app.grid(p_live boolean, p_class text default null) returns jsonb
language sql stable security definer set search_path = app as $$
  select coalesce(jsonb_object_agg(class_id, cells), '{}'::jsonb) from (
    select class_id, jsonb_object_agg(day || '-' || period,
             jsonb_build_object('s', coalesce(subject_id,''), 't', coalesce(teacher_id,''), 'r', coalesce(room_id,''))) as cells
      from (select * from app.slots_live where p_live
            union all
            select * from app.slots_draft where not p_live) x
     where p_class is null or class_id = p_class
     group by class_id) g
$$;

create or replace function app.upsert_item(p_kind text, p_id text, p jsonb) returns void
language plpgsql security definer set search_path = app as $$
begin
  if p_id !~ '^[a-z0-9-]{1,60}$' then raise exception 'bad_id'; end if;
  if coalesce(trim(p->>'name'), '') = '' then raise exception 'bad_name'; end if;
  if p_kind = 'subjects' then
    insert into app.subjects(id, name, short, kind, color)
    values (p_id, left(trim(p->>'name'),40), left(coalesce(p->>'short',''),8), coalesce(nullif(p->>'kind',''),'theory'), coalesce((p->>'c')::int, 0))
    on conflict (id) do update set name = excluded.name, short = excluded.short, kind = excluded.kind, color = excluded.color;
  elsif p_kind = 'classes' then
    insert into app.classes(id, name, strength, class_teacher)
    values (p_id, left(trim(p->>'name'),20), coalesce((p->>'strength')::int, 0), nullif(p->>'ct',''))
    on conflict (id) do update set name = excluded.name, strength = excluded.strength, class_teacher = excluded.class_teacher;
  elsif p_kind = 'rooms' then
    insert into app.rooms(id, name, type, capacity, shared)
    values (p_id, left(trim(p->>'name'),40), coalesce(nullif(p->>'type',''),'class'), coalesce((p->>'capacity')::int, 0), coalesce((p->>'shared')::boolean, false))
    on conflict (id) do update set name = excluded.name, type = excluded.type, capacity = excluded.capacity, shared = excluded.shared;
  else
    raise exception 'bad_kind';
  end if;
end $$;

-- returns the new PIN for a new person, null for an update
create or replace function app.upsert_person(p jsonb) returns text
language plpgsql security definer set search_path = app, extensions as $$
declare v_id text := upper(regexp_replace(coalesce(p->>'id',''), '\s', '', 'g')); v_pin text;
begin
  if v_id !~ '^[A-Z0-9_-]{2,40}$' then raise exception 'bad_id'; end if;
  if coalesce(p->>'role','') not in ('admin','teacher','student') then raise exception 'bad_role'; end if;
  if coalesce(trim(p->>'name'),'') = '' then raise exception 'bad_name'; end if;
  if exists (select 1 from app.people where id = v_id) then
    update app.people set role = p->>'role', name = left(trim(p->>'name'),80),
      class_id = nullif(p->>'class_id',''), subjects = app.txt_array(p->'subjects'),
      max_per_day = coalesce((p->>'maxPerDay')::int, 0),
      active = coalesce((p->>'active')::boolean, active)
     where id = v_id;
    return null;
  end if;
  v_pin := app.new_pin();
  insert into app.people(id, role, name, class_id, subjects, max_per_day, pin_hash)
  values (v_id, p->>'role', left(trim(p->>'name'),80), nullif(p->>'class_id',''), app.txt_array(p->'subjects'),
          coalesce((p->>'maxPerDay')::int, 0), extensions.crypt(v_pin, extensions.gen_salt('bf', 6)));
  return v_pin;
end $$;

-- ------------------------------------------------------------ sign-in
create or replace function public.slotify_status() returns jsonb
language sql stable security definer set search_path = app as $$
  select jsonb_build_object(
    'needs_admin', not exists (select 1 from app.people where role = 'admin'),
    'school', (select school_name from app.settings where id = 1))
$$;

create or replace function public.slotify_login(p_id text, p_pin text) returns jsonb
language plpgsql security definer set search_path = app, extensions as $$
declare r app.people; tok text;
begin
  select * into r from app.people where id = upper(regexp_replace(coalesce(p_id,''), '\s', '', 'g'));
  if not found or not r.active then
    perform pg_sleep(0.4);
    return jsonb_build_object('error', 'bad_login');
  end if;
  if r.locked_until is not null and r.locked_until > now() then
    return jsonb_build_object('error', 'locked');
  end if;
  if r.pin_hash <> extensions.crypt(coalesce(p_pin,''), r.pin_hash) then
    update app.people set failed = failed + 1,
      locked_until = case when failed + 1 >= 8 then now() + interval '15 minutes' else null end
     where id = r.id;
    return jsonb_build_object('error', 'bad_login');
  end if;
  tok := encode(extensions.gen_random_bytes(32), 'hex');
  insert into app.sessions(token_hash, person_id, expires_at) values (app.hash(tok), r.id, now() + interval '120 days');
  update app.people set failed = 0, locked_until = null, last_login = now() where id = r.id;
  delete from app.sessions where expires_at < now();
  return jsonb_build_object('token', tok, 'role', r.role, 'id', r.id, 'name', r.name, 'must_change', r.must_change);
end $$;

create or replace function public.slotify_create_first_admin(p_code text, p_id text, p_name text, p_pin text) returns jsonb
language plpgsql security definer set search_path = app, extensions as $$
declare v_id text := upper(regexp_replace(coalesce(p_id,''), '\s', '', 'g'));
begin
  if exists (select 1 from app.people where role = 'admin') then raise exception 'admin_exists'; end if;
  if coalesce(upper(trim(p_code)),'') <> coalesce((select setup_code from app.settings where id = 1), '#') then raise exception 'bad_code'; end if;
  if v_id !~ '^[A-Z0-9_-]{2,40}$' then raise exception 'bad_id'; end if;
  if length(coalesce(p_pin,'')) < 6 then raise exception 'short_pin'; end if;
  if coalesce(trim(p_name),'') = '' then raise exception 'bad_name'; end if;
  insert into app.people(id, role, name, pin_hash, must_change)
  values (v_id, 'admin', left(trim(p_name),80), extensions.crypt(p_pin, extensions.gen_salt('bf', 8)), false);
  update app.settings set setup_code = null where id = 1;
  perform app.bump();
  return public.slotify_login(v_id, p_pin);
end $$;

create or replace function public.slotify_logout(p_token text) returns void
language sql security definer set search_path = app as
$$ delete from app.sessions where token_hash = app.hash(p_token) $$;

create or replace function public.slotify_change_pin(p_token text, p_old text, p_new text) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people;
begin
  me := app.who(p_token);
  if me.pin_hash <> extensions.crypt(coalesce(p_old,''), me.pin_hash) then raise exception 'bad_old_pin'; end if;
  if length(coalesce(p_new,'')) < (case when me.role = 'student' then 4 else 6 end) then raise exception 'short_pin'; end if;
  update app.people set pin_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 8)), must_change = false where id = me.id;
  delete from app.sessions where person_id = me.id and token_hash <> app.hash(p_token);
end $$;

create or replace function public.slotify_stamp(p_token text) returns bigint
language plpgsql stable security definer set search_path = app, extensions as $$
begin
  perform app.who(p_token);
  return (select stamp from app.settings where id = 1);
end $$;

-- ------------------------------------------------------------ read everything this person may see
create or replace function public.slotify_data(p_token text) returns jsonb
language plpgsql stable security definer set search_path = app, extensions as $$
declare me app.people; s app.settings; res jsonb; since date := current_date - 60;
begin
  me := app.who(p_token);
  select * into s from app.settings where id = 1;
  res := jsonb_build_object(
    'me', jsonb_build_object('id', me.id, 'role', me.role, 'name', me.name, 'class_id', me.class_id, 'must_change', me.must_change, 'has_recovery', me.recovery_hash is not null),
    'stamp', s.stamp,
    'settings', to_jsonb(s) - 'setup_code',
    'meta', jsonb_build_object('version', s.live_version, 'at', s.published_at, 'note', s.publish_note,
              'by', (select name from app.people where id = s.published_by)),
    'subjects', (select coalesce(jsonb_object_agg(id, jsonb_build_object('name',name,'short',short,'kind',kind,'c',color)), '{}') from app.subjects),
    'rooms', (select coalesce(jsonb_object_agg(id, jsonb_build_object('name',name,'type',type,'capacity',capacity,'shared',shared)), '{}') from app.rooms),
    'classes', (select coalesce(jsonb_object_agg(id, jsonb_build_object('name',name,'strength',strength,'ct',coalesce(class_teacher,''))), '{}') from app.classes),
    'teachers', (select coalesce(jsonb_object_agg(id, jsonb_build_object('name',name,'subjects',to_jsonb(subjects),'maxPerDay',max_per_day)), '{}')
                   from app.people where role = 'teacher' and active),
    'notices', (select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'title',n.title,'body',n.body,'pin',n.pinned,'audience',n.audience,
                    'at',n.created_at,'by',coalesce(p.name,'School office')) order by n.pinned desc, n.created_at desc), '[]')
                  from (select * from app.notices
                         where me.role = 'admin' or audience = 'all'
                            or (audience = 'staff' and me.role = 'teacher')
                            or (audience = 'students' and me.role = 'student')
                         order by created_at desc limit 100) n
                  left join app.people p on p.id = n.created_by),
    'calendar', (select coalesce(jsonb_object_agg(id, jsonb_build_object('title',title,'kind',kind,'from',from_d,'to',to_d,
                    'classes',to_jsonb(classes),'teachers',case when me.role = 'student' then '[]'::jsonb else to_jsonb(teachers) end,'note',note)), '{}')
                   from app.events
                  where coalesce(to_d, from_d) >= since
                    and (me.role <> 'student' or (kind <> 'duty' and (cardinality(classes) = 0 or me.class_id = any(classes)))))
  );

  if me.role = 'student' then
    return res || jsonb_build_object(
      'live', app.grid(true, me.class_id),
      'covers', (select coalesce(jsonb_object_agg(date || '_' || class_id || '_' || period,
                   jsonb_build_object('date',date,'cid',class_id,'p',period,'sub',sub_id,'self',self_study,'subj',subject_id,'r',room_id)), '{}')
                   from app.covers where class_id = me.class_id and date >= current_date - 2));
  end if;

  res := res || jsonb_build_object(
    'live', app.grid(true),
    'absences', (select coalesce(jsonb_object_agg(id, jsonb_build_object('date',date,'tid',teacher_id,'part',part,'why',why)), '{}')
                   from app.absences where date >= since),
    'covers', (select coalesce(jsonb_object_agg(date || '_' || class_id || '_' || period,
                 jsonb_build_object('date',date,'cid',class_id,'p',period,'absent',absent_id,'sub',sub_id,'self',self_study,'subj',subject_id,'r',room_id)), '{}')
                 from app.covers where date >= since),
    'notes', (select coalesce(jsonb_object_agg(id, jsonb_build_object('date',date,'cid',class_id,'p',period,'tid',teacher_id,'text',text)), '{}')
                from app.notes where date >= since),
    'requests', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'tid',teacher_id,'type',type,'from',from_d,'to',to_d,'part',part,
                   'reason',reason,'status',status,'reply',reply,'at',created_at) order by created_at desc), '[]')
                   from app.requests
                  where (me.role = 'admin' or teacher_id = me.id)
                    and (status = 'pending' or created_at > now() - interval '120 days'))
  );

  if me.role = 'admin' then
    res := res || jsonb_build_object(
      'draft', app.grid(false),
      'people', (select coalesce(jsonb_object_agg(id, jsonb_build_object('role',role,'name',name,'class_id',coalesce(class_id,''),
                   'subjects',to_jsonb(subjects),'maxPerDay',max_per_day,'active',active,'must_change',must_change,
                   'last_login',last_login,'locked',coalesce(locked_until > now(), false))), '{}') from app.people),
      'versions', (select coalesce(jsonb_agg(jsonb_build_object('version',v.version,'at',v.at,'note',v.note,'saved',v.snapshot is not null,
                     'by',coalesce(p.name, v.by)) order by v.version desc), '[]')
                     from (select * from app.versions order by version desc limit 30) v left join app.people p on p.id = v.by));
  end if;
  return res;
end $$;

-- ------------------------------------------------------------ admin: school setup
create or replace function public.slotify_save_settings(p_token text, p jsonb) returns void
language plpgsql security definer set search_path = app, extensions as $$
begin
  perform app.admin(p_token);
  update app.settings set
    school_name = left(coalesce(p->>'name',''), 80),
    days = app.txt_array(p->'days'),
    periods = coalesce(p->'periods', '[]'),
    breaks = coalesce(p->'breaks', '[]'),
    lunch_after = coalesce((p->>'lunchAfter')::int, 0),
    sat_periods = coalesce((p->>'satPeriods')::int, 0),
    rules = jsonb_build_object('noSportsAfterLunch', coalesce((p->>'noSportsAfterLunch')::boolean, true),
                               'maxPerDay', coalesce((p->>'maxPerDay')::int, 0),
                               'maxInRow', coalesce((p->>'maxInRow')::int, 0)),
    params = coalesce(p->'params', '{}')
  where id = 1;
  perform app.bump();
end $$;

create or replace function public.slotify_save_item(p_token text, p_kind text, p_id text, p jsonb) returns void
language plpgsql security definer set search_path = app, extensions as $$
begin
  perform app.admin(p_token);
  perform app.upsert_item(p_kind, p_id, p);
  perform app.bump();
end $$;

create or replace function public.slotify_delete_item(p_token text, p_kind text, p_id text) returns void
language plpgsql security definer set search_path = app, extensions as $$
begin
  perform app.admin(p_token);
  if p_kind = 'subjects' then delete from app.subjects where id = p_id;
  elsif p_kind = 'classes' then
    delete from app.classes where id = p_id;
    delete from app.slots_draft where class_id = p_id;
  elsif p_kind = 'rooms' then delete from app.rooms where id = p_id;
  else raise exception 'bad_kind'; end if;
  perform app.bump();
end $$;

-- rows: [{...}] — for 'people' returns [{id,name,pin}] for newly created people
create or replace function public.slotify_import(p_token text, p_kind text, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people; r jsonb; v_pin text; out jsonb := '[]';
begin
  me := app.admin(p_token);
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 60 then raise exception 'too_many_rows'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if p_kind = 'people' then
      if upper(r->>'id') = me.id and r->>'role' <> 'admin' then raise exception 'cant_demote_self'; end if;
      v_pin := app.upsert_person(r);
      if v_pin is not null then
        out := out || jsonb_build_array(jsonb_build_object('id', upper(regexp_replace(r->>'id','\s','','g')), 'name', r->>'name', 'role', r->>'role', 'class_id', r->>'class_id', 'pin', v_pin));
      end if;
    else
      perform app.upsert_item(p_kind, r->>'id', r);
    end if;
  end loop;
  perform app.bump();
  return out;
end $$;

create or replace function public.slotify_reset_pin(p_token text, p_id text) returns text
language plpgsql security definer set search_path = app, extensions as $$
declare v_pin text := app.new_pin();
begin
  perform app.admin(p_token);
  update app.people set pin_hash = extensions.crypt(v_pin, extensions.gen_salt('bf', 6)), must_change = true, failed = 0, locked_until = null
   where id = upper(p_id);
  if not found then raise exception 'not_found'; end if;
  delete from app.sessions where person_id = upper(p_id);
  return v_pin;
end $$;

create or replace function public.slotify_delete_person(p_token text, p_id text) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people;
begin
  me := app.admin(p_token);
  if upper(p_id) = me.id then raise exception 'cant_delete_self'; end if;
  delete from app.people where id = upper(p_id);
  perform app.bump();
end $$;

-- ------------------------------------------------------------ admin: timetable
-- p_cells: {"day-period": {"s":subject,"t":teacher,"r":room} | null}
create or replace function public.slotify_save_cells(p_token text, p_class text, p_cells jsonb) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare k text; v jsonb; d int; pr int;
begin
  perform app.admin(p_token);
  if not exists (select 1 from app.classes where id = p_class) then raise exception 'no_class'; end if;
  for k, v in select key, value from jsonb_each(p_cells) loop
    d := split_part(k, '-', 1)::int; pr := split_part(k, '-', 2)::int;
    if v is null or jsonb_typeof(v) <> 'object' or (coalesce(v->>'s','') = '' and coalesce(v->>'t','') = '') then
      delete from app.slots_draft where class_id = p_class and day = d and period = pr;
    else
      insert into app.slots_draft(class_id, day, period, subject_id, teacher_id, room_id)
      values (p_class, d, pr, nullif(v->>'s',''), nullif(v->>'t',''), nullif(v->>'r',''))
      on conflict (class_id, day, period) do update
        set subject_id = excluded.subject_id, teacher_id = excluded.teacher_id, room_id = excluded.room_id;
    end if;
  end loop;
  perform app.bump();
end $$;

create or replace function public.slotify_publish(p_token text, p_note text) returns int
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people; v int;
begin
  me := app.admin(p_token);
  select live_version + 1 into v from app.settings where id = 1 for update;
  delete from app.slots_live;
  insert into app.slots_live select * from app.slots_draft where class_id in (select id from app.classes);
  insert into app.versions(version, at, by, note, snapshot) values (v, now(), me.id, left(coalesce(p_note,''),140), app.grid(false));
  update app.versions set snapshot = null where version <= v - 40;
  update app.settings set live_version = v, published_at = now(), published_by = me.id, publish_note = left(coalesce(p_note,''),140) where id = 1;
  perform app.bump();
  return v;
end $$;

create or replace function public.slotify_restore(p_token text, p_version int) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare snap jsonb; c text; cells jsonb; k text; v jsonb;
begin
  perform app.admin(p_token);
  select snapshot into snap from app.versions where version = p_version;
  if snap is null then raise exception 'not_found'; end if;
  delete from app.slots_draft;
  for c, cells in select key, value from jsonb_each(snap) loop
    if exists (select 1 from app.classes where id = c) then
      for k, v in select key, value from jsonb_each(cells) loop
        insert into app.slots_draft values (c, split_part(k,'-',1)::int, split_part(k,'-',2)::int,
          nullif(v->>'s',''), nullif(v->>'t',''), nullif(v->>'r',''));
      end loop;
    end if;
  end loop;
  perform app.bump();
end $$;

-- ------------------------------------------------------------ admin: absences and cover
create or replace function public.slotify_set_absences(p_token text, p_teacher text, p_dates jsonb, p_part text, p_why text) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people; d text;
begin
  me := app.admin(p_token);
  for d in select jsonb_array_elements_text(p_dates) loop
    insert into app.absences(date, teacher_id, part, why, created_by)
    values (d::date, p_teacher, coalesce(nullif(p_part,''),'full'), left(coalesce(nullif(p_why,''),'Leave'),40), me.id)
    on conflict (date, teacher_id) do update set part = excluded.part, why = excluded.why;
  end loop;
  perform app.bump();
end $$;

create or replace function public.slotify_delete_absence(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare a app.absences;
begin
  perform app.admin(p_token);
  select * into a from app.absences where id = p_id;
  if found then
    delete from app.covers where date = a.date and absent_id = a.teacher_id;
    delete from app.absences where id = p_id;
  end if;
  perform app.bump();
end $$;

-- p_rows: [{date,cid,p,absent,sub,self,subj,r}] — sub empty and self false removes the cover
create or replace function public.slotify_set_covers(p_token text, p_rows jsonb) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people; r jsonb;
begin
  me := app.admin(p_token);
  for r in select * from jsonb_array_elements(p_rows) loop
    if coalesce(r->>'sub','') = '' and not coalesce((r->>'self')::boolean, false) then
      delete from app.covers where date = (r->>'date')::date and class_id = r->>'cid' and period = (r->>'p')::int;
    else
      insert into app.covers(date, class_id, period, absent_id, sub_id, self_study, subject_id, room_id, created_by)
      values ((r->>'date')::date, r->>'cid', (r->>'p')::int, nullif(r->>'absent',''), nullif(r->>'sub',''),
              coalesce((r->>'self')::boolean, false), nullif(r->>'subj',''), nullif(r->>'r',''), me.id)
      on conflict (date, class_id, period) do update set absent_id = excluded.absent_id, sub_id = excluded.sub_id,
        self_study = excluded.self_study, subject_id = excluded.subject_id, room_id = excluded.room_id, created_by = excluded.created_by;
    end if;
  end loop;
  perform app.bump();
end $$;

-- ------------------------------------------------------------ admin: calendar, requests, notices
create or replace function public.slotify_save_event(p_token text, p jsonb) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people; v_id uuid := coalesce(nullif(p->>'id','')::uuid, gen_random_uuid());
begin
  me := app.admin(p_token);
  if coalesce(trim(p->>'title'),'') = '' or coalesce(p->>'from','') = '' then raise exception 'bad_event'; end if;
  insert into app.events(id, title, kind, from_d, to_d, classes, teachers, note, created_by)
  values (v_id, left(trim(p->>'title'),80), coalesce(nullif(p->>'kind',''),'other'), (p->>'from')::date, nullif(p->>'to','')::date,
          app.txt_array(p->'classes'), app.txt_array(p->'teachers'), left(coalesce(p->>'note',''),140), me.id)
  on conflict (id) do update set title = excluded.title, kind = excluded.kind, from_d = excluded.from_d, to_d = excluded.to_d,
    classes = excluded.classes, teachers = excluded.teachers, note = excluded.note;
  perform app.bump();
end $$;

create or replace function public.slotify_delete_event(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = app, extensions as $$
begin perform app.admin(p_token); delete from app.events where id = p_id; perform app.bump(); end $$;

-- approve also marks the teacher away on p_dates (school days worked out by the website)
create or replace function public.slotify_decide(p_token text, p_id uuid, p_status text, p_reply text, p_dates jsonb) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people; q app.requests; d text;
begin
  me := app.admin(p_token);
  if p_status not in ('approved','declined','resolved') then raise exception 'bad_status'; end if;
  select * into q from app.requests where id = p_id;
  if not found then raise exception 'not_found'; end if;
  if p_status = 'approved' and q.type in ('leave','today') then
    for d in select jsonb_array_elements_text(coalesce(p_dates,'[]')) loop
      insert into app.absences(date, teacher_id, part, why, created_by)
      values (d::date, q.teacher_id, q.part, case when q.type = 'today' then 'Not coming' else 'Leave' end, me.id)
      on conflict (date, teacher_id) do update set part = excluded.part, why = excluded.why;
    end loop;
  end if;
  update app.requests set status = p_status, reply = left(coalesce(p_reply,''),200), decided_by = me.id, decided_at = now() where id = p_id;
  perform app.bump();
end $$;

create or replace function public.slotify_post_notice(p_token text, p jsonb) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people;
begin
  me := app.admin(p_token);
  if coalesce(trim(p->>'title'),'') = '' then raise exception 'bad_notice'; end if;
  insert into app.notices(title, body, audience, pinned, created_by)
  values (left(trim(p->>'title'),80), left(coalesce(p->>'body',''),1500), coalesce(nullif(p->>'audience',''),'all'),
          coalesce((p->>'pin')::boolean, false), me.id);
  perform app.bump();
end $$;

create or replace function public.slotify_delete_notice(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = app, extensions as $$
begin perform app.admin(p_token); delete from app.notices where id = p_id; perform app.bump(); end $$;

-- ------------------------------------------------------------ teachers
create or replace function public.slotify_send_request(p_token text, p jsonb) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people;
begin
  me := app.who(p_token);
  if me.role <> 'teacher' then raise exception 'not_allowed'; end if;
  if (select count(*) from app.requests where teacher_id = me.id and created_at > now() - interval '1 day') >= 20 then raise exception 'too_many'; end if;
  insert into app.requests(teacher_id, type, from_d, to_d, part, reason)
  values (me.id, p->>'type', nullif(p->>'from','')::date, nullif(p->>'to','')::date,
          coalesce(nullif(p->>'part',''),'full'), left(coalesce(p->>'reason',''),500));
  perform app.bump();
end $$;

create or replace function public.slotify_save_note(p_token text, p_date date, p_class text, p_period int, p_text text) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people;
begin
  me := app.staff(p_token);
  if coalesce(trim(p_text),'') = '' then
    delete from app.notes where date = p_date and class_id = p_class and period = p_period;
  else
    insert into app.notes(date, class_id, period, teacher_id, text) values (p_date, p_class, p_period, me.id, left(p_text,400))
    on conflict (date, class_id, period) do update set text = excluded.text, teacher_id = excluded.teacher_id, created_at = now();
  end if;
  perform app.bump();
end $$;

-- ------------------------------------------------------------ backup codes (forgot School ID or PIN)
create or replace function app.norm_code(c text) returns text
language sql immutable as $$ select upper(regexp_replace(coalesce(c,''), '[^A-Za-z0-9]', '', 'g')) $$;

-- makes a new one-time backup code for the signed-in person; the old one stops working
create or replace function public.slotify_make_backup(p_token text) returns text
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people; abc text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; b bytea := extensions.gen_random_bytes(16); c text := ''; i int;
begin
  me := app.who(p_token);
  for i in 0..15 loop
    c := c || substr(abc, (get_byte(b, i) % 32) + 1, 1);
    if i in (3, 7, 11) then c := c || '-'; end if;
  end loop;
  update app.people set recovery_hash = app.hash(app.norm_code(c)) where id = me.id;
  return c;
end $$;

-- use a backup code: tells you your School ID, sets a new PIN and signs you in. The code is used up.
create or replace function public.slotify_recover(p_code text, p_new_pin text) returns jsonb
language plpgsql security definer set search_path = app, extensions as $$
declare r app.people;
begin
  if length(app.norm_code(p_code)) <> 16 then return jsonb_build_object('error', 'bad_code'); end if;
  select * into r from app.people where recovery_hash = app.hash(app.norm_code(p_code)) and active;
  if not found then perform pg_sleep(0.6); return jsonb_build_object('error', 'bad_code'); end if;
  if length(coalesce(p_new_pin,'')) < (case when r.role = 'student' then 4 else 6 end) then return jsonb_build_object('error', 'short_pin'); end if;
  update app.people set pin_hash = extensions.crypt(p_new_pin, extensions.gen_salt('bf', 8)), must_change = false,
         failed = 0, locked_until = null, recovery_hash = null where id = r.id;
  delete from app.sessions where person_id = r.id;
  return public.slotify_login(r.id, p_new_pin);
end $$;

-- LAST RESORT, only for whoever can open the Supabase dashboard (SQL Editor). Not reachable from the website.
--   select * from app.rescue_admins();          -- shows every admin's School ID
--   select app.rescue_pin('ADM-0001');          -- gives that person a new PIN and unlocks them
create or replace function app.rescue_admins() returns table(school_id text, name text, can_sign_in boolean, last_login timestamptz)
language sql security definer set search_path = app as
$$ select id, name, active, last_login from app.people where role = 'admin' order by id $$;

create or replace function app.rescue_pin(p_id text) returns text
language plpgsql security definer set search_path = app, extensions as $$
declare v_pin text := app.new_pin();
begin
  update app.people set pin_hash = extensions.crypt(v_pin, extensions.gen_salt('bf', 8)), must_change = true,
         failed = 0, locked_until = null, active = true where id = upper(trim(p_id));
  if not found then raise exception 'No person with School ID %', p_id; end if;
  delete from app.sessions where person_id = upper(trim(p_id));
  return 'New PIN for ' || upper(trim(p_id)) || ': ' || v_pin || '  (they choose their own PIN after signing in)';
end $$;

-- ------------------------------------------------------------ permissions
-- helpers are private; only the slotify_* functions can be called from the website
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app' loop
    execute format('revoke all on function %s from public', f.sig);
  end loop;
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'slotify\_%' loop
    execute format('revoke all on function %s from public', f.sig);
    if exists (select 1 from pg_roles where rolname='anon') then execute format('grant execute on function %s to anon', f.sig); end if;
    if exists (select 1 from pg_roles where rolname='authenticated') then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;

notify pgrst, 'reload schema';

-- ------------------------------------------------------------ done
select case
  when exists (select 1 from app.people where role = 'admin') then 'Done. Your school is already set up — sign in on the Slotify website.'
  else 'Done. Your SETUP CODE is: ' || setup_code || '  — type it on the Slotify website to create the first admin.'
end as "Slotify"
from app.settings where id = 1;
