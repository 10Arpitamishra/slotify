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

-- Added in the 2026-12 update. "add column if not exists" keeps all existing data.
-- open: any teacher may take this subject (Revision, PT, Activity…), so no "doesn't usually teach" check.
alter table app.subjects add column if not exists open boolean not null default false;
-- roll: roll number from a register. slip_*/handed_*: PIN slip printing and hand-out tracking.
alter table app.people add column if not exists roll text;
alter table app.people add column if not exists slip_printed_at timestamptz;
alter table app.people add column if not exists handed_out_at timestamptz;
alter table app.people add column if not exists handed_out_by text;
-- one row per "Upload photo or document" import (file names + fingerprints, never the files themselves)
create table if not exists app.imports(id uuid primary key default gen_random_uuid(), at timestamptz not null default now(), by text,
  kind text not null default 'people', files jsonb not null default '[]', detected int not null default 0, imported int not null default 0,
  skipped int not null default 0, status text not null default 'done', summary jsonb not null default '{}');

-- ------------------------------------------------------------ Phase 1: school rules and an audit trail (additive, keeps all data)
-- A room can belong to one class ("Class 3 classroom"). Optional.
alter table app.rooms add column if not exists home_class text;

-- When may classes join for one period (a teacher is away and no teacher is free)?
-- one row per subject. classes = which classes may join in it ('{}' = any class). max_group = most students together (null = the room's limit).
create table if not exists app.merge_rules(
  subject_id text primary key references app.subjects(id) on delete cascade,
  classes text[] not null default '{}',
  max_group int check (max_group is null or max_group > 0),
  note text not null default '',
  updated_at timestamptz not null default now(), updated_by text);
-- how far apart (in class number) two classes may be and still sit together for this subject. null = the school's default (neighbours only); 99 = any classes (e.g. Activity)
alter table app.merge_rules add column if not exists max_gap int check (max_gap is null or max_gap >= 0);

-- who changed what, and when. Never edited, only added to.
create table if not exists app.audit(
  id bigint generated always as identity primary key,
  at timestamptz not null default now(), by text, action text not null, target text, detail jsonb not null default '{}');
create index if not exists audit_at_idx on app.audit(at desc);

-- ------------------------------------------------------------ Phase 4: classes that joined for a period, and lessons the students missed
-- one row per class that sat in another class's lesson on a date. guest = the class that moved, host = the class it joined.
create table if not exists app.merges(
  id uuid primary key default gen_random_uuid(),
  date date not null, period int not null,
  host_class text not null, guest_class text not null,
  host_subject text, host_teacher text,
  guest_subject text, absent_id text,
  released_id text,                       -- the teacher this joining freed, who covers another class
  lesson text not null check (lesson in ('delivered','replaced')),
  status text not null default 'active' check (status in ('active','cancelled')),
  created_by text, created_at timestamptz not null default now(),
  unique (date, period, guest_class));
create index if not exists merges_date_idx on app.merges(date);
-- a lesson a class did not get taught: supervised only, self-study, or replaced by the lesson it joined. Stays open until made up or waived.
create table if not exists app.missed(
  id uuid primary key default gen_random_uuid(),
  date date not null, class_id text not null, period int not null,
  subject_id text, teacher_id text,
  reason text not null check (reason in ('supervised','self_study','merged')),
  status text not null default 'open' check (status in ('open','made_up','waived')),
  note text not null default '', made_up_on date,
  updated_by text, updated_at timestamptz not null default now(),
  unique (date, class_id, period));
create index if not exists missed_status_idx on app.missed(status, date);

-- ------------------------------------------------------------ Phase 5: stand-in for the principal, and in-app notifications
-- while a delegation is active the chosen teacher can use the office tools (approve leave, cover plan, notices). Never settings, people or PINs.
create table if not exists app.delegations(
  id uuid primary key default gen_random_uuid(),
  principal_id text not null, delegate_id text not null,
  from_d date not null, to_d date not null check (to_d >= from_d),
  revoked boolean not null default false,
  created_by text, created_at timestamptz not null default now());
create table if not exists app.notifications(
  id uuid primary key default gen_random_uuid(),
  to_id text not null, kind text not null, title text not null, body text not null default '', ref text not null default '',
  needs_ack boolean not null default false,
  created_at timestamptz not null default now(), read_at timestamptz, ack_at timestamptz);
create unique index if not exists notifications_once on app.notifications(to_id, kind, ref);

-- ------------------------------------------------------------ Phase 6: one teacher asks another to take a period (optionally swapping lessons)
create table if not exists app.swaps(
  id uuid primary key default gen_random_uuid(),
  date date not null, class_id text not null, period int not null,
  from_id text not null, to_id text not null,
  back_class text, back_period int,       -- optional: the first teacher takes this lesson of the second in return
  reason text not null default '',
  status text not null default 'asked' check (status in ('asked','accepted','declined','approved','rejected','cancelled')),
  created_at timestamptz not null default now(), decided_at timestamptz, decided_by text);
create index if not exists swaps_date_idx on app.swaps(date);
create index if not exists notifications_to_idx on app.notifications(to_id, created_at desc);

create or replace function app.log_t(p_token text, p_action text, p_target text, p_detail jsonb) returns void
language plpgsql security definer set search_path = app as $$
declare w text;
begin
  select person_id into w from app.sessions where token_hash = app.hash(p_token) and expires_at > now();
  insert into app.audit(by, action, target, detail) values (w, left(p_action, 60), left(p_target, 80), coalesce(p_detail, '{}'));
end $$;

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

-- today's date at the school (the server runs in UTC). Change with settings.params->>'tz' if the school is elsewhere.
create or replace function app.school_today() returns date
language sql stable security definer set search_path = app as
$$ select (now() at time zone coalesce((select params->>'tz' from app.settings where id = 1), 'Asia/Kolkata'))::date $$;

create or replace function app.deputy(p_id text) returns boolean
language sql stable security definer set search_path = app as
$$ select exists (select 1 from app.delegations d join app.people t on t.id = d.delegate_id and t.active
                   where d.delegate_id = p_id and not d.revoked and app.school_today() between d.from_d and d.to_d) $$;

-- admin, or a teacher standing in for the principal today. Used only by the office tools, never by settings, people or PINs.
create or replace function app.office(p_token text) returns app.people
language plpgsql stable security definer set search_path = app, extensions as $$
declare r app.people;
begin
  r := app.who(p_token);
  if r.role <> 'admin' and not app.deputy(r.id) then raise exception 'not_allowed'; end if;
  return r;
end $$;

create or replace function app.notify(p_to text, p_kind text, p_title text, p_body text, p_ref text, p_ack boolean) returns void
language sql security definer set search_path = app as
$$ insert into app.notifications(to_id, kind, title, body, ref, needs_ack) values (p_to, p_kind, left(p_title, 120), left(coalesce(p_body,''), 300), coalesce(p_ref,''), coalesce(p_ack,false))
   on conflict (to_id, kind, ref) do nothing $$;

-- everyone who handles the office today: admins and any active stand-in
create or replace function app.notify_office(p_kind text, p_title text, p_body text, p_ref text) returns void
language sql security definer set search_path = app as
$$ select app.notify(p.id, p_kind, p_title, p_body, p_ref, false) from app.people p where p.active and (p.role = 'admin' or app.deputy(p.id)) $$;

create or replace function app.valid_part(p text) returns boolean
language sql immutable as
$$ select p in ('full','first','second') or p ~ '^p:[1-9][0-9]?(,[1-9][0-9]?){0,11}$' $$;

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
    insert into app.subjects(id, name, short, kind, color, open)
    values (p_id, left(trim(p->>'name'),40), left(coalesce(p->>'short',''),8), coalesce(nullif(p->>'kind',''),'theory'), coalesce((p->>'c')::int, 0),
            coalesce((p->>'open')::boolean, false))
    on conflict (id) do update set name = excluded.name, short = excluded.short, kind = excluded.kind, color = excluded.color,
      open = case when p ? 'open' then excluded.open else app.subjects.open end;
  elsif p_kind = 'classes' then
    insert into app.classes(id, name, strength, class_teacher)
    values (p_id, left(trim(p->>'name'),20), coalesce((p->>'strength')::int, 0), nullif(p->>'ct',''))
    on conflict (id) do update set name = excluded.name, strength = excluded.strength, class_teacher = excluded.class_teacher;
  elsif p_kind = 'rooms' then
    insert into app.rooms(id, name, type, capacity, shared, home_class)
    values (p_id, left(trim(p->>'name'),40), coalesce(nullif(p->>'type',''),'class'), coalesce((p->>'capacity')::int, 0), coalesce((p->>'shared')::boolean, false),
            nullif(p->>'home',''))
    on conflict (id) do update set name = excluded.name, type = excluded.type, capacity = excluded.capacity, shared = excluded.shared,
      home_class = case when p ? 'home' then excluded.home_class else app.rooms.home_class end;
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
      active = coalesce((p->>'active')::boolean, active),
      roll = case when p ? 'roll' then nullif(left(trim(p->>'roll'),12),'') else roll end
     where id = v_id;
    return null;
  end if;
  v_pin := app.new_pin();
  insert into app.people(id, role, name, class_id, subjects, max_per_day, pin_hash, roll)
  values (v_id, p->>'role', left(trim(p->>'name'),80), nullif(p->>'class_id',''), app.txt_array(p->'subjects'),
          coalesce((p->>'maxPerDay')::int, 0), extensions.crypt(v_pin, extensions.gen_salt('bf', 6)), nullif(left(trim(coalesce(p->>'roll','')),12),''));
  return v_pin;
end $$;

-- ------------------------------------------------------------ sign-in
-- Which version of this script the database has. The website knows the version it needs and
-- tells the admin up front if the database is behind (instead of failing later with a vague error).
-- Raise this number whenever a release needs a database change.
create or replace function app.schema_version() returns int
language sql immutable as $$ select 7 $$;

create or replace function public.slotify_status() returns jsonb
language sql stable security definer set search_path = app as $$
  select jsonb_build_object(
    'needs_admin', not exists (select 1 from app.people where role = 'admin'),
    'school', (select school_name from app.settings where id = 1),
    'schema', app.schema_version())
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
    'me', jsonb_build_object('id', me.id, 'role', me.role, 'deputy', app.deputy(me.id), 'name', me.name, 'class_id', me.class_id, 'must_change', me.must_change, 'has_recovery', me.recovery_hash is not null),
    'stamp', s.stamp,
    'settings', to_jsonb(s) - 'setup_code',
    'meta', jsonb_build_object('schema', app.schema_version(), 'version', s.live_version, 'at', s.published_at, 'note', s.publish_note,
              'by', (select name from app.people where id = s.published_by)),
    'subjects', (select coalesce(jsonb_object_agg(id, jsonb_build_object('name',name,'short',short,'kind',kind,'c',color,'open',open)), '{}') from app.subjects),
    'rooms', (select coalesce(jsonb_object_agg(id, jsonb_build_object('name',name,'type',type,'capacity',capacity,'shared',shared,'home',coalesce(home_class,''))), '{}') from app.rooms),
    -- the student list is the truth for class size; the typed number is only used while a class has no students yet
    'classes', (select coalesce(jsonb_object_agg(c.id, jsonb_build_object('name',c.name,
                  'strength', coalesce(nullif((select count(*) from app.people p where p.class_id = c.id and p.role = 'student' and p.active), 0), c.strength),
                  'listed', c.strength, 'ct', coalesce(c.class_teacher,''))), '{}') from app.classes c),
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

  res := res || jsonb_build_object('notifications', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',kind,'title',title,'body',body,'at',created_at,'read',read_at is not null,'ack',needs_ack,'acked',ack_at is not null) order by created_at desc), '[]')
            from (select * from app.notifications where to_id = me.id and (created_at > now() - interval '14 days' or (needs_ack and ack_at is null)) order by created_at desc limit 50) n));

  if me.role = 'student' then
    return res || jsonb_build_object(
      'live', app.grid(true, me.class_id),
      'covers', (select coalesce(jsonb_object_agg(date || '_' || class_id || '_' || period,
                   jsonb_build_object('date',date,'cid',class_id,'p',period,'sub',sub_id,'self',self_study,'subj',subject_id,'r',room_id)), '{}')
                   from app.covers where class_id = me.class_id and date >= current_date - 2),
      'merges', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'date',date,'p',period,'host',host_class,'guest',guest_class,'hs',host_subject,'ht',host_teacher,'lesson',lesson)), '[]')
                   from app.merges where status = 'active' and date >= current_date - 2 and (guest_class = me.class_id or host_class = me.class_id)));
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
    'swaps', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'date',date,'cid',class_id,'p',period,'from',from_id,'to',to_id,'bcid',back_class,'bp',back_period,
                'reason',reason,'status',status,'at',created_at) order by date, period), '[]')
                from app.swaps where date >= since and ((me.role = 'admin' or app.deputy(me.id)) or from_id = me.id or to_id = me.id)),
    'delegations', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'principal',principal_id,'delegate',delegate_id,'from',from_d,'to',to_d) order by from_d), '[]')
                from app.delegations where not revoked and to_d >= app.school_today() and (me.role = 'admin' or delegate_id = me.id)),
    'merges', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'date',date,'p',period,'host',host_class,'guest',guest_class,'hs',host_subject,'ht',host_teacher,
                 'gs',guest_subject,'absent',absent_id,'freed',released_id,'lesson',lesson,'status',status) order by date, period), '[]')
                from app.merges where date >= since and status = 'active'
                 and ((me.role = 'admin' or app.deputy(me.id)) or host_teacher = me.id or absent_id = me.id or released_id = me.id)),
    'missed', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'date',date,'cid',class_id,'p',period,'sid',subject_id,'tid',teacher_id,'reason',reason,
                 'status',status,'note',note,'madeUp',made_up_on) order by date, period), '[]')
                from app.missed where ((me.role = 'admin' or app.deputy(me.id)) or teacher_id = me.id) and (status = 'open' or date >= since)),
    'requests', (select coalesce(jsonb_agg(jsonb_build_object('id',id,'tid',teacher_id,'type',type,'from',from_d,'to',to_d,'part',part,
                   'reason',reason,'status',status,'reply',reply,'at',created_at) order by created_at desc), '[]')
                   from app.requests
                  where ((me.role = 'admin' or app.deputy(me.id)) or teacher_id = me.id)
                    and (status = 'pending' or created_at > now() - interval '120 days'))
  );

  if me.role = 'admin' then
    res := res || jsonb_build_object(
      'draft', app.grid(false),
      'people', (select coalesce(jsonb_object_agg(x.id, jsonb_build_object('role',x.role,'name',x.name,'class_id',coalesce(x.class_id,''),
                   'subjects',to_jsonb(x.subjects),'maxPerDay',x.max_per_day,'active',x.active,'must_change',x.must_change,
                   'last_login',x.last_login,'locked',coalesce(x.locked_until > now(), false),'roll',coalesce(x.roll,''),
                   'created',x.created_at,'printed',x.slip_printed_at,'handed',x.handed_out_at,'handed_by',coalesce(hb.name, x.handed_out_by))), '{}')
                   from app.people x left join app.people hb on hb.id = x.handed_out_by),
      'imports', (select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'at',i.at,'by',coalesce(p.name,i.by),'kind',i.kind,'files',i.files,
                   'detected',i.detected,'imported',i.imported,'skipped',i.skipped,'status',i.status) order by i.at desc), '[]')
                   from (select * from app.imports order by at desc limit 50) i left join app.people p on p.id = i.by),
      'versions', (select coalesce(jsonb_agg(jsonb_build_object('version',v.version,'at',v.at,'note',v.note,'saved',v.snapshot is not null,
                     'by',coalesce(p.name, v.by)) order by v.version desc), '[]')
                     from (select * from app.versions order by version desc limit 30) v left join app.people p on p.id = v.by),
      'mergeRules', (select coalesce(jsonb_object_agg(subject_id, jsonb_build_object('classes', to_jsonb(classes), 'max', max_group, 'note', note, 'gap', max_gap)), '{}') from app.merge_rules),
      'audit', (select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'at',a.at,'by',coalesce(p.name,a.by,'—'),'action',a.action,'target',coalesce(a.target,''),'detail',a.detail) order by a.id desc), '[]')
                  from (select * from app.audit order by id desc limit 60) a left join app.people p on p.id = a.by));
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
  perform app.log_t(p_token, 'settings_saved', null, '{}');
  perform app.bump();
end $$;

create or replace function public.slotify_save_item(p_token text, p_kind text, p_id text, p jsonb) returns void
language plpgsql security definer set search_path = app, extensions as $$
begin
  perform app.admin(p_token);
  perform app.upsert_item(p_kind, p_id, p);
  perform app.log_t(p_token, 'save_' || p_kind, p_id, '{}');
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
  perform app.log_t(p_token, 'delete_' || p_kind, p_id, '{}');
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
  -- a new slip has to be handed over again, so the hand-out mark is cleared
  update app.people set pin_hash = extensions.crypt(v_pin, extensions.gen_salt('bf', 6)), must_change = true, failed = 0, locked_until = null,
         slip_printed_at = null, handed_out_at = null, handed_out_by = null
   where id = upper(p_id);
  if not found then raise exception 'not_found'; end if;
  delete from app.sessions where person_id = upper(p_id);
  perform app.log_t(p_token, 'pin_reset', upper(p_id), '{}');
  perform app.bump();
  return v_pin;
end $$;

create or replace function public.slotify_delete_person(p_token text, p_id text) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people;
begin
  me := app.admin(p_token);
  if upper(p_id) = me.id then raise exception 'cant_delete_self'; end if;
  delete from app.people where id = upper(p_id);
  perform app.log_t(p_token, 'person_delete', upper(p_id), '{}');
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

-- Problems that must be fixed before a timetable can go live. Same rules as the
-- red "Must fix" checks on the website, so nobody can publish around them.
create or replace function app.blocking_problems() returns text[]
language sql stable security definer set search_path = app as $$
  with s as (select days, jsonb_array_length(periods) as np, sat_periods from app.settings where id = 1),
  cells as (
    select d.* from app.slots_draft d, s
     where d.class_id in (select id from app.classes)
       and d.day >= 0 and d.day < cardinality(s.days)
       and d.period >= 1
       and d.period <= case when s.sat_periods > 0 and s.days[d.day + 1] = 'Sat' then least(s.sat_periods, s.np) else s.np end),
  lbl as (select c.*, coalesce(k.name, c.class_id) as cname, (select days[c.day + 1] from s) || ' P' || c.period as slot
            from cells c left join app.classes k on k.id = c.class_id)
  select coalesce(array_agg(msg order by msg), '{}') from (
    select coalesce(p.name, x.teacher_id) || ' is in ' || string_agg(x.cname, ' and ' order by x.cname) || ' at the same time (' || min(x.slot) || ')' as msg
      from lbl x left join app.people p on p.id = x.teacher_id
     where x.teacher_id is not null
     group by x.teacher_id, p.name, x.day, x.period having count(*) > 1
    union all
    select r.name || ' is booked by ' || string_agg(x.cname, ' and ' order by x.cname) || ' at the same time (' || min(x.slot) || ')'
      from lbl x join app.rooms r on r.id = x.room_id
     where not r.shared
     group by r.id, r.name, x.day, x.period having count(*) > 1
    union all
    select x.cname || ' ' || x.slot || ': ' || coalesce(sb.name, x.subject_id) || ' has no teacher'
      from lbl x left join app.subjects sb on sb.id = x.subject_id
     where x.subject_id is not null and x.teacher_id is null
    union all
    select x.cname || ' ' || x.slot || ': teacher ' || x.teacher_id || ' is not an active teacher'
      from lbl x
     where x.teacher_id is not null
       and not exists (select 1 from app.people p where p.id = x.teacher_id and p.role = 'teacher' and p.active)
  ) m
$$;

-- Supabase's API refuses DELETE/UPDATE without a WHERE clause (pg-safeupdate),
-- even inside functions. That is why publishing used to fail with an unexplained
-- error. Every full-table delete below says "where true" on purpose.
create or replace function public.slotify_publish(p_token text, p_note text) returns int
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people; v int; probs text[];
begin
  me := app.admin(p_token);
  select live_version + 1 into v from app.settings where id = 1 for update;
  probs := app.blocking_problems();
  if cardinality(probs) > 0 then
    raise exception 'clashes' using detail = array_to_string(probs[1:12], E'\n'), hint = cardinality(probs)::text;
  end if;
  -- one transaction: if anything below fails, the old live timetable stays exactly as it was
  delete from app.slots_live where true;
  insert into app.slots_live select * from app.slots_draft where class_id in (select id from app.classes);
  insert into app.versions(version, at, by, note, snapshot) values (v, now(), me.id, left(coalesce(p_note,''),140), app.grid(false));
  update app.versions set snapshot = null where version <= v - 40;
  update app.settings set live_version = v, published_at = now(), published_by = me.id, publish_note = left(coalesce(p_note,''),140) where id = 1;
  perform app.log_t(p_token, 'publish', 'v' || v, jsonb_build_object('note', left(coalesce(p_note,''),140)));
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
  delete from app.slots_draft where true;
  for c, cells in select key, value from jsonb_each(snap) loop
    if exists (select 1 from app.classes where id = c) then
      for k, v in select key, value from jsonb_each(cells) loop
        insert into app.slots_draft values (c, split_part(k,'-',1)::int, split_part(k,'-',2)::int,
          nullif(v->>'s',''), nullif(v->>'t',''), nullif(v->>'r',''));
      end loop;
    end if;
  end loop;
  perform app.log_t(p_token, 'restore_draft', 'v' || p_version, '{}');
  perform app.bump();
end $$;

-- ------------------------------------------------------------ admin: absences and cover
create or replace function public.slotify_set_absences(p_token text, p_teacher text, p_dates jsonb, p_part text, p_why text) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people; d text;
begin
  me := app.office(p_token);
  if not app.valid_part(coalesce(nullif(p_part,''),'full')) then raise exception 'bad_kind'; end if;
  for d in select jsonb_array_elements_text(p_dates) loop
    insert into app.absences(date, teacher_id, part, why, created_by)
    values (d::date, p_teacher, coalesce(nullif(p_part,''),'full'), left(coalesce(nullif(p_why,''),'Leave'),40), me.id)
    on conflict (date, teacher_id) do update set part = excluded.part, why = excluded.why;
  end loop;
  perform app.log_t(p_token, 'absence_set', p_teacher, jsonb_build_object('dates', p_dates, 'part', p_part, 'why', p_why));
  perform app.bump();
end $$;

create or replace function public.slotify_delete_absence(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare a app.absences;
begin
  perform app.office(p_token);
  select * into a from app.absences where id = p_id;
  if found then
    delete from app.covers where date = a.date and absent_id = a.teacher_id;
    delete from app.absences where id = p_id;
  end if;
  perform app.log_t(p_token, 'absence_delete', a.teacher_id, jsonb_build_object('date', a.date));
  perform app.bump();
end $$;

-- p_rows: [{date,cid,p,absent,sub,self,subj,r}] — sub empty and self false removes the cover
create or replace function public.slotify_set_covers(p_token text, p_rows jsonb) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people; r jsonb; dd text; prev text; cname text; nsub text;
begin
  me := app.office(p_token);
  for r in select * from jsonb_array_elements(p_rows) loop
    select sub_id into prev from app.covers where date = (r->>'date')::date and class_id = r->>'cid' and period = (r->>'p')::int;
    select name into cname from app.classes where id = r->>'cid';
    nsub := nullif(r->>'sub','');
    if prev is not null and prev is distinct from nsub then
      perform app.notify(prev, 'cover_cancelled', 'Cover cancelled: Class ' || coalesce(cname, '?') || ', P' || (r->>'p'), (r->>'date'), (r->>'date') || '_' || (r->>'cid') || '_' || (r->>'p') || '_' || prev, false);
    end if;
    if nsub is not null and nsub is distinct from prev then
      perform app.notify(nsub, 'cover', 'Cover duty: Class ' || coalesce(cname, '?') || ', P' || (r->>'p'), (r->>'date'), (r->>'date') || '_' || (r->>'cid') || '_' || (r->>'p') || '_' || nsub, true);
    end if;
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
  for dd in select distinct (x->>'date') from jsonb_array_elements(p_rows) x loop perform app.rebuild_missed(dd::date); end loop;
  perform app.log_t(p_token, 'cover_set', null, jsonb_build_object('rows', jsonb_array_length(p_rows)));
  perform app.bump();
end $$;

-- ------------------------------------------------------------ admin: calendar, requests, notices
create or replace function public.slotify_save_event(p_token text, p jsonb) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people; v_id uuid := coalesce(nullif(p->>'id','')::uuid, gen_random_uuid());
begin
  me := app.office(p_token);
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
begin perform app.office(p_token); delete from app.events where id = p_id; perform app.bump(); end $$;

-- approve also marks the teacher away on p_dates (school days worked out by the website)
create or replace function public.slotify_decide(p_token text, p_id uuid, p_status text, p_reply text, p_dates jsonb) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people; q app.requests; d text;
begin
  me := app.office(p_token);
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
  perform app.notify(q.teacher_id, 'request_decided', case p_status when 'approved' then 'Your request was approved' when 'declined' then 'Your request was declined' else 'Your report was sorted' end,
                     left(coalesce(p_reply,''),200), p_id::text || p_status, false);
  perform app.bump();
end $$;

create or replace function public.slotify_post_notice(p_token text, p jsonb) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people;
begin
  me := app.office(p_token);
  if coalesce(trim(p->>'title'),'') = '' then raise exception 'bad_notice'; end if;
  insert into app.notices(title, body, audience, pinned, created_by)
  values (left(trim(p->>'title'),80), left(coalesce(p->>'body',''),1500), coalesce(nullif(p->>'audience',''),'all'),
          coalesce((p->>'pin')::boolean, false), me.id);
  perform app.bump();
end $$;

create or replace function public.slotify_delete_notice(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = app, extensions as $$
begin perform app.office(p_token); delete from app.notices where id = p_id; perform app.bump(); end $$;

-- ------------------------------------------------------------ teachers
create or replace function public.slotify_send_request(p_token text, p jsonb) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people; rid uuid;
begin
  me := app.who(p_token);
  if me.role <> 'teacher' then raise exception 'not_allowed'; end if;
  if (select count(*) from app.requests where teacher_id = me.id and created_at > now() - interval '1 day') >= 20 then raise exception 'too_many'; end if;
  if not app.valid_part(coalesce(nullif(p->>'part',''),'full')) or coalesce(p->>'type','') not in ('leave','today','problem') then raise exception 'bad_kind'; end if;
  insert into app.requests(teacher_id, type, from_d, to_d, part, reason)
  values (me.id, p->>'type', nullif(p->>'from','')::date, nullif(p->>'to','')::date,
          coalesce(nullif(p->>'part',''),'full'), left(coalesce(p->>'reason',''),500)) returning id into rid;
  perform app.notify_office('request_new', me.name || case p->>'type' when 'leave' then ' asked for leave' when 'today' then ' cannot come today' else ' reported a timetable problem' end,
                            left(coalesce(p->>'reason',''), 200), rid::text);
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

-- ------------------------------------------------------------ admin: teacher eligibility ("Fix this" on timetable checks)
-- adds (or removes) one subject from a teacher's "subjects they teach" list, leaving the rest alone
create or replace function public.slotify_allow_subject(p_token text, p_teacher text, p_subject text, p_allow boolean) returns void
language plpgsql security definer set search_path = app, extensions as $$
begin
  perform app.admin(p_token);
  if not exists (select 1 from app.subjects where id = p_subject) then raise exception 'not_found'; end if;
  update app.people
     set subjects = case when p_allow then (case when p_subject = any(subjects) then subjects else array_append(subjects, p_subject) end)
                         else array_remove(subjects, p_subject) end
   where id = upper(p_teacher) and role = 'teacher';
  if not found then raise exception 'not_found'; end if;
  perform app.log_t(p_token, 'allow_subject', upper(p_teacher), jsonb_build_object('subject', p_subject, 'allow', p_allow));
  perform app.bump();
end $$;

-- ------------------------------------------------------------ Phase 1: when may classes join
-- p_classes: ["1","2","3"] or [] for any class. p_max: most students together, 0 or empty = the room's limit.
drop function if exists public.slotify_save_merge_rule(text, text, jsonb, integer, text);
create or replace function public.slotify_save_merge_rule(p_token text, p_subject text, p_classes jsonb, p_max int, p_note text, p_gap int default null) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare cl text[] := app.txt_array(p_classes);
begin
  perform app.admin(p_token);
  if not exists (select 1 from app.subjects where id = p_subject) then raise exception 'not_found'; end if;
  if exists (select 1 from unnest(cl) x where not exists (select 1 from app.classes where id = x)) then raise exception 'not_found'; end if;
  if p_gap is not null and (p_gap < 0 or p_gap > 99) then raise exception 'bad_name'; end if;
  insert into app.merge_rules(subject_id, classes, max_group, note, max_gap, updated_by)
  values (p_subject, cl, nullif(p_max, 0), left(coalesce(p_note,''), 200), p_gap, (select person_id from app.sessions where token_hash = app.hash(p_token)))
  on conflict (subject_id) do update set classes = excluded.classes, max_group = excluded.max_group, note = excluded.note,
    max_gap = excluded.max_gap, updated_at = now(), updated_by = excluded.updated_by;
  perform app.log_t(p_token, 'merge_rule_save', p_subject, jsonb_build_object('classes', cl, 'max', nullif(p_max, 0), 'gap', p_gap));
  perform app.bump();
end $$;

create or replace function public.slotify_delete_merge_rule(p_token text, p_subject text) returns void
language plpgsql security definer set search_path = app, extensions as $$
begin
  perform app.admin(p_token);
  delete from app.merge_rules where subject_id = p_subject;
  perform app.log_t(p_token, 'merge_rule_delete', p_subject, '{}');
  perform app.bump();
end $$;


-- ------------------------------------------------------------ Phase 4: save a chosen arrangement, joined classes and missed lessons
-- Rebuilds the "open" missed lessons of one date from what is actually saved (cover rows and active joins). Made-up and waived rows are never touched.
create or replace function app.rebuild_missed(p_date date) returns void
language plpgsql security definer set search_path = app, extensions as $$
begin
  delete from app.missed where date = p_date and status = 'open';
  -- self-study, and cover by a teacher who does not teach that subject (supervised, not taught)
  insert into app.missed(date, class_id, period, subject_id, teacher_id, reason)
  select c.date, c.class_id, c.period, c.subject_id, c.absent_id,
         case when c.self_study then 'self_study' else 'supervised' end
    from app.covers c
   where c.date = p_date and c.subject_id is not null and c.subject_id <> ''
     and (c.self_study or (c.sub_id is not null and not exists (
           select 1 from app.people t join app.subjects sj on sj.id = c.subject_id
            where t.id = c.sub_id and (c.subject_id = any(t.subjects) or sj.open))))
  on conflict (date, class_id, period) do nothing;
  -- a class that sat in another subject's lesson did not get its own
  insert into app.missed(date, class_id, period, subject_id, teacher_id, reason)
  select m.date, m.guest_class, m.period, m.guest_subject, m.absent_id, 'merged'
    from app.merges m
   where m.date = p_date and m.status = 'active' and m.lesson = 'replaced' and m.guest_subject is not null and m.guest_subject <> ''
  on conflict (date, class_id, period) do nothing;
end $$;

-- p_covers: same rows as slotify_set_covers. p_merges: [{cid,host,p,hs,ht,gs,absent,freed,lesson}]  (cid = the class that moves, host = the class it joins)
create or replace function public.slotify_apply_plan(p_token text, p_date date, p_covers jsonb, p_merges jsonb) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people; s app.settings; r jsonb; di int; npd int; mr app.merge_rules; gap int; total int; hn int; gn int;
        hc text; gc text; per int; hs text; ht text;
begin
  me := app.office(p_token);
  select * into s from app.settings where id = 1;
  di := extract(isodow from p_date)::int - 1;
  if di < 0 or di > 5 or not ((array['Mon','Tue','Wed','Thu','Fri','Sat'])[di + 1] = any(s.days)) then raise exception 'not_found'; end if;
  npd := case when di = 5 and s.sat_periods > 0 then s.sat_periods else jsonb_array_length(s.periods) end;
  if jsonb_typeof(coalesce(p_merges, '[]')) <> 'array' or jsonb_array_length(coalesce(p_merges, '[]')) > 200 then raise exception 'too_many_rows'; end if;

  for r in select * from jsonb_array_elements(coalesce(p_merges, '[]')) loop
    gc := r->>'cid'; hc := r->>'host'; per := (r->>'p')::int; hs := nullif(r->>'hs',''); ht := nullif(r->>'ht','');
    if gc is null or hc is null or gc = hc then raise exception 'not_allowed'; end if;
    if not exists (select 1 from app.classes where id = gc) or not exists (select 1 from app.classes where id = hc) then raise exception 'not_found'; end if;
    if per < 1 or per > npd then raise exception 'not_found'; end if;
    -- the class being joined must really be having that lesson with that teacher
    if not exists (select 1 from app.slots_live where class_id = hc and day = di and period = per and subject_id = hs and teacher_id = ht and ht is not null) then raise exception 'not_allowed'; end if;
    -- a class that is itself joining someone cannot be joined
    if exists (select 1 from jsonb_array_elements(p_merges) x where (x->>'cid') = hc and (x->>'p')::int = per) then raise exception 'not_allowed'; end if;
    -- a joining rule must allow it, for these classes, this far apart, this many students
    select * into mr from app.merge_rules where subject_id = hs;
    if not found then raise exception 'not_allowed'; end if;
    if cardinality(mr.classes) > 0 and (not gc = any(mr.classes) or not hc = any(mr.classes)) then raise exception 'not_allowed'; end if;
    gap := coalesce(mr.max_gap, 1);
    gn := nullif(regexp_replace((select name from app.classes where id = gc), '\D', '', 'g'), '')::int;
    hn := nullif(regexp_replace((select name from app.classes where id = hc), '\D', '', 'g'), '')::int;
    if gn is not null and hn is not null and abs(gn - hn) > gap then raise exception 'not_allowed'; end if;
    if mr.max_group is not null then
      select coalesce(sum(coalesce(nullif((select count(*) from app.people p where p.class_id = c.id and p.role = 'student' and p.active), 0), c.strength)), 0) into total
        from app.classes c
       where c.id = hc or c.id in (select x->>'cid' from jsonb_array_elements(p_merges) x where x->>'host' = hc and (x->>'p')::int = per);
      if total > mr.max_group then raise exception 'not_allowed'; end if;
    end if;
  end loop;

  perform public.slotify_set_covers(p_token, coalesce(p_covers, '[]'));

  for r in select * from jsonb_array_elements(coalesce(p_merges, '[]')) loop
    insert into app.merges(date, period, host_class, guest_class, host_subject, host_teacher, guest_subject, absent_id, released_id, lesson, status, created_by)
    values (p_date, (r->>'p')::int, r->>'host', r->>'cid', nullif(r->>'hs',''), nullif(r->>'ht',''), nullif(r->>'gs',''), nullif(r->>'absent',''), nullif(r->>'freed',''),
            case when r->>'lesson' = 'delivered' then 'delivered' else 'replaced' end, 'active', me.id)
    on conflict (date, period, guest_class) do update set host_class = excluded.host_class, host_subject = excluded.host_subject, host_teacher = excluded.host_teacher,
      guest_subject = excluded.guest_subject, absent_id = excluded.absent_id, released_id = excluded.released_id, lesson = excluded.lesson, status = 'active', created_by = excluded.created_by;
  end loop;
  for r in select * from jsonb_array_elements(coalesce(p_merges, '[]')) loop
    if nullif(r->>'ht','') is not null then
      perform app.notify(r->>'ht', 'join', 'Another class joins yours at P' || (r->>'p'), p_date::text || ': ' || (select name from app.classes where id = r->>'cid') || ' joins ' || (select name from app.classes where id = r->>'host'),
                         p_date::text || '_' || (r->>'p') || '_' || (r->>'host') || '_' || (r->>'cid'), true);
    end if;
  end loop;
  perform app.rebuild_missed(p_date);
  perform app.log_t(p_token, 'plan_apply', p_date::text, jsonb_build_object('covers', jsonb_array_length(coalesce(p_covers, '[]')), 'joins', jsonb_array_length(coalesce(p_merges, '[]'))));
  perform app.bump();
end $$;

create or replace function public.slotify_cancel_merge(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare d date;
begin
  perform app.office(p_token);
  update app.merges set status = 'cancelled' where id = p_id returning date into d;
  if d is null then raise exception 'not_found'; end if;
  perform app.rebuild_missed(d);
  perform app.log_t(p_token, 'merge_cancel', p_id::text, '{}');
  perform app.bump();
end $$;

-- mark a missed lesson as made up (with the date) or waived, or open it again
create or replace function public.slotify_set_missed(p_token text, p_id uuid, p_status text, p_note text, p_made_up_on date) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people;
begin
  me := app.office(p_token);
  if p_status not in ('open','made_up','waived') then raise exception 'bad_kind'; end if;
  update app.missed set status = p_status, note = left(coalesce(p_note,''), 200), made_up_on = case when p_status = 'made_up' then coalesce(p_made_up_on, current_date) else null end,
         updated_by = me.id, updated_at = now() where id = p_id;
  if not found then raise exception 'not_found'; end if;
  perform app.log_t(p_token, 'missed_set', p_id::text, jsonb_build_object('status', p_status));
  perform app.bump();
end $$;


-- ------------------------------------------------------------ Phase 5: stand-in for the principal, notifications
create or replace function public.slotify_set_delegate(p_token text, p_delegate text, p_from date, p_to date) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people;
begin
  me := app.admin(p_token);
  if not exists (select 1 from app.people where id = p_delegate and role = 'teacher' and active) then raise exception 'not_found'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 60 then raise exception 'bad_kind'; end if;
  update app.delegations set revoked = true where not revoked and to_d >= app.school_today();
  insert into app.delegations(principal_id, delegate_id, from_d, to_d, created_by) values (me.id, p_delegate, p_from, p_to, me.id);
  perform app.notify(p_delegate, 'delegate', 'You are standing in for the principal', 'From ' || p_from || ' to ' || p_to || '. You can approve leave and arrange cover. Settings and people stay with the principal.', 'd' || p_from || p_to || p_delegate, true);
  perform app.log_t(p_token, 'delegate_set', p_delegate, jsonb_build_object('from', p_from, 'to', p_to));
  perform app.bump();
end $$;

create or replace function public.slotify_revoke_delegate(p_token text) returns void
language plpgsql security definer set search_path = app, extensions as $$
begin
  perform app.admin(p_token);
  update app.delegations set revoked = true where not revoked;
  perform app.log_t(p_token, 'delegate_revoke', null, '{}');
  perform app.bump();
end $$;

-- p_ids: ["uuid",...] or null for all of mine
create or replace function public.slotify_mark_read(p_token text, p_ids jsonb) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people;
begin
  me := app.who(p_token);
  update app.notifications set read_at = now()
   where to_id = me.id and read_at is null and (p_ids is null or jsonb_typeof(p_ids) <> 'array' or id::text in (select jsonb_array_elements_text(p_ids)));
end $$;

create or replace function public.slotify_ack(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people;
begin
  me := app.who(p_token);
  update app.notifications set ack_at = now(), read_at = coalesce(read_at, now()) where id = p_id and to_id = me.id and needs_ack;
  if not found then raise exception 'not_found'; end if;
end $$;


-- ------------------------------------------------------------ Phase 6: swaps
-- is this teacher free in this period on this date? (no lesson of their own, no cover duty, not away)
create or replace function app.teacher_free(p_tid text, p_date date, p_period int) returns boolean
language plpgsql stable security definer set search_path = app as $$
declare di int := extract(isodow from p_date)::int - 1; a app.absences; la int;
begin
  if exists (select 1 from app.slots_live where teacher_id = p_tid and day = di and period = p_period) then return false; end if;
  if exists (select 1 from app.covers where sub_id = p_tid and date = p_date and period = p_period) then return false; end if;
  if exists (select 1 from app.merges m where m.status = 'active' and m.date = p_date and m.period = p_period and m.released_id = p_tid) then return false; end if;
  select * into a from app.absences where teacher_id = p_tid and date = p_date;
  if found then
    la := coalesce(nullif((select lunch_after from app.settings where id = 1), 0), (jsonb_array_length((select periods from app.settings where id = 1)) + 1) / 2);
    if a.part = 'full' or (a.part = 'first' and p_period <= la) or (a.part = 'second' and p_period > la) or (a.part like 'p:%' and p_period::text = any(string_to_array(substr(a.part, 3), ','))) then return false; end if;
  end if;
  return true;
end $$;

create or replace function public.slotify_ask_swap(p_token text, p jsonb) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people; d date := (p->>'date')::date; di int; per int := (p->>'p')::int; cid text := p->>'cid'; toid text := p->>'to';
        bc text := nullif(p->>'back_class',''); bp int := nullif(p->>'back_p','')::int; sid text; sw uuid;
begin
  me := app.who(p_token);
  if me.role <> 'teacher' then raise exception 'not_allowed'; end if;
  di := extract(isodow from d)::int - 1;
  if di < 0 or d < app.school_today() or d > app.school_today() + 30 then raise exception 'not_found'; end if;
  if toid is null or toid = me.id or not exists (select 1 from app.people where id = toid and role = 'teacher' and active) then raise exception 'not_found'; end if;
  select subject_id into sid from app.slots_live where class_id = cid and day = di and period = per and teacher_id = me.id;
  if not found then raise exception 'not_allowed'; end if;
  if not app.teacher_free(toid, d, per) then raise exception 'not_allowed'; end if;
  if (bc is null) <> (bp is null) then raise exception 'not_allowed'; end if;
  if bc is not null then
    if not exists (select 1 from app.slots_live where class_id = bc and day = di and period = bp and teacher_id = toid) then raise exception 'not_allowed'; end if;
    if bp = per or not app.teacher_free(me.id, d, bp) then raise exception 'not_allowed'; end if;
  end if;
  if exists (select 1 from app.swaps where date = d and class_id = cid and period = per and status in ('asked','accepted')) then raise exception 'not_allowed'; end if;
  if (select count(*) from app.swaps where from_id = me.id and created_at > now() - interval '1 day') >= 10 then raise exception 'too_many'; end if;
  insert into app.swaps(date, class_id, period, from_id, to_id, back_class, back_period, reason)
  values (d, cid, per, me.id, toid, bc, bp, left(coalesce(p->>'reason',''), 200)) returning id into sw;
  perform app.notify(toid, 'swap_ask', me.name || ' asks you to take P' || per || ' on ' || d, 'Class ' || (select name from app.classes where id = cid) || case when bc is not null then ', and you take theirs in return' else '' end, sw::text, false);
  perform app.bump();
end $$;

create or replace function public.slotify_answer_swap(p_token text, p_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people; w app.swaps;
begin
  me := app.who(p_token);
  select * into w from app.swaps where id = p_id and to_id = me.id and status = 'asked';
  if not found then raise exception 'not_found'; end if;
  if p_accept and not app.teacher_free(me.id, w.date, w.period) then raise exception 'not_allowed'; end if;
  update app.swaps set status = case when p_accept then 'accepted' else 'declined' end, decided_at = now(), decided_by = me.id where id = p_id;
  perform app.notify(w.from_id, 'swap_answer', me.name || case when p_accept then ' accepted your swap' else ' cannot take your period' end, w.date::text || ' P' || w.period, p_id::text || p_accept::text, false);
  if p_accept then perform app.notify_office('swap_new', 'A swap is waiting for approval', w.date::text || ' P' || w.period, p_id::text); end if;
  perform app.bump();
end $$;

create or replace function public.slotify_cancel_swap(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people; w app.swaps;
begin
  me := app.who(p_token);
  select * into w from app.swaps where id = p_id and status in ('asked','accepted');
  if not found then raise exception 'not_found'; end if;
  if w.from_id <> me.id and not (me.role = 'admin' or app.deputy(me.id)) then raise exception 'not_allowed'; end if;
  update app.swaps set status = 'cancelled', decided_at = now(), decided_by = me.id where id = p_id;
  perform app.notify(w.to_id, 'swap_answer', 'A swap was cancelled', w.date::text || ' P' || w.period, p_id::text || 'cancelled', false);
  perform app.bump();
end $$;

-- the office approves a swap both teachers agreed to: it is saved as cover (and, for a two-way swap, a second cover)
create or replace function public.slotify_decide_swap(p_token text, p_id uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people; w app.swaps; di int; s1 text; s2 text;
begin
  me := app.office(p_token);
  select * into w from app.swaps where id = p_id and status = 'accepted';
  if not found then raise exception 'not_found'; end if;
  if not p_approve then
    update app.swaps set status = 'rejected', decided_at = now(), decided_by = me.id where id = p_id;
    perform app.notify(w.from_id, 'swap_answer', 'The office did not approve the swap', w.date::text || ' P' || w.period, p_id::text || 'rejected', false);
    perform app.notify(w.to_id, 'swap_answer', 'The office did not approve the swap', w.date::text || ' P' || w.period, p_id::text || 'rejected', false);
    perform app.bump(); return;
  end if;
  di := extract(isodow from w.date)::int - 1;
  if not app.teacher_free(w.to_id, w.date, w.period) then raise exception 'not_allowed'; end if;
  select subject_id into s1 from app.slots_live where class_id = w.class_id and day = di and period = w.period and teacher_id = w.from_id;
  if not found then raise exception 'not_allowed'; end if;
  if w.back_class is not null then
    select subject_id into s2 from app.slots_live where class_id = w.back_class and day = di and period = w.back_period and teacher_id = w.to_id;
    if not found or not app.teacher_free(w.from_id, w.date, w.back_period) then raise exception 'not_allowed'; end if;
  end if;
  perform public.slotify_set_covers(p_token, jsonb_build_array(jsonb_build_object('date', w.date, 'cid', w.class_id, 'p', w.period, 'absent', w.from_id, 'sub', w.to_id, 'self', false, 'subj', coalesce(s1, ''), 'r', '')));
  if w.back_class is not null then
    perform public.slotify_set_covers(p_token, jsonb_build_array(jsonb_build_object('date', w.date, 'cid', w.back_class, 'p', w.back_period, 'absent', w.to_id, 'sub', w.from_id, 'self', false, 'subj', coalesce(s2, ''), 'r', '')));
  end if;
  update app.swaps set status = 'approved', decided_at = now(), decided_by = me.id where id = p_id;
  perform app.notify(w.from_id, 'swap_answer', 'Your swap was approved', w.date::text || ' P' || w.period, p_id::text || 'approved', false);
  perform app.log_t(p_token, 'swap_approve', p_id::text, jsonb_build_object('date', w.date));
  perform app.bump();
end $$;

-- ------------------------------------------------------------ School IDs
-- Next free School ID for a role. Keeps the style the school already uses:
--   STU-2026-0452 (year + number) or STU-0452 (number only). New schools get the year style.
-- Callers must hold the 'slotify:new-id' lock so two imports at once can't make the same ID.
create or replace function app.next_person_id(p_role text) returns text
language plpgsql volatile security definer set search_path = app as $$
declare pfx text := case p_role when 'student' then 'STU' when 'teacher' then 'TCH' else 'ADM' end;
        yr text := to_char(current_date, 'YYYY'); n_year int; n_plain int; w int; nxt bigint; v text;
begin
  select count(*) filter (where id ~ ('^' || pfx || '-[0-9]{4}-[0-9]+$')), count(*) filter (where id ~ ('^' || pfx || '-[0-9]+$'))
    into n_year, n_plain from app.people where role = p_role;
  if n_plain > n_year or (n_year = 0 and n_plain = 0 and p_role = 'admin') then
    select coalesce(max(substring(id from '^' || pfx || '-([0-9]+)$')::bigint), 0) + 1,
           greatest(4, coalesce(max(length(substring(id from '^' || pfx || '-([0-9]+)$'))), 4))
      into nxt, w from app.people where id ~ ('^' || pfx || '-[0-9]+$');
    loop v := pfx || '-' || lpad(nxt::text, w, '0'); exit when not exists (select 1 from app.people where id = v); nxt := nxt + 1; end loop;
  else
    select coalesce(max(substring(id from '^' || pfx || '-' || yr || '-([0-9]+)$')::bigint), 0) + 1 into nxt
      from app.people where id ~ ('^' || pfx || '-' || yr || '-[0-9]+$');
    loop v := pfx || '-' || yr || '-' || lpad(nxt::text, 4, '0'); exit when not exists (select 1 from app.people where id = v); nxt := nxt + 1; end loop;
  end if;
  return v;
end $$;

create or replace function app.norm_name(t text) returns text
language sql immutable as $$ select lower(regexp_replace(coalesce(t,''), '[^A-Za-z0-9]', '', 'g')) $$;

-- Import people checked on the "Upload photo or document" preview.
-- p_rows: [{ref, role, name, class_id, roll, id?, subjects?, allow_duplicate?}]
-- p_meta: {import_id?, files:[{name,hash}], detected, final}
-- Never changes an existing person. Makes School IDs only for new people. All rows in one call succeed or fail together.
create or replace function public.slotify_import_people(p_token text, p_rows jsonb, p_meta jsonb) returns jsonb
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people; r jsonb; v_role text; v_name text; v_cls text; v_id text; v_pin text; dup app.people;
        res jsonb := '[]'; n_new int := 0; n_skip int := 0; v_imp uuid := nullif(p_meta->>'import_id','')::uuid; subs text[];
begin
  me := app.admin(p_token);
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 150 then raise exception 'too_many_rows'; end if;
  perform pg_advisory_xact_lock(hashtext('slotify:new-id'));
  for r in select * from jsonb_array_elements(p_rows) loop
    v_role := r->>'role'; v_name := left(regexp_replace(trim(coalesce(r->>'name','')), '\s+', ' ', 'g'), 80);
    v_cls := nullif(r->>'class_id',''); v_id := upper(regexp_replace(coalesce(r->>'id',''), '\s', '', 'g'));
    if v_role not in ('student','teacher') then
      res := res || jsonb_build_array(jsonb_build_object('ref', r->'ref', 'status', 'needs_role')); n_skip := n_skip + 1; continue; end if;
    if length(regexp_replace(v_name, '[^A-Za-z]', '', 'g')) < 2 then
      res := res || jsonb_build_array(jsonb_build_object('ref', r->'ref', 'status', 'bad_name')); n_skip := n_skip + 1; continue; end if;
    if v_role = 'student' and (v_cls is null or not exists (select 1 from app.classes where id = v_cls)) then
      res := res || jsonb_build_array(jsonb_build_object('ref', r->'ref', 'status', 'needs_class')); n_skip := n_skip + 1; continue; end if;
    if v_id <> '' then
      if v_id !~ '^[A-Z0-9_-]{2,40}$' then
        res := res || jsonb_build_array(jsonb_build_object('ref', r->'ref', 'status', 'bad_id')); n_skip := n_skip + 1; continue; end if;
      select * into dup from app.people where id = v_id;
      if found then
        res := res || jsonb_build_array(jsonb_build_object('ref', r->'ref', 'status', 'exists', 'id', dup.id, 'name', dup.name, 'class_id', coalesce(dup.class_id,'')));
        n_skip := n_skip + 1; continue; end if;
    end if;
    if not coalesce((r->>'allow_duplicate')::boolean, false) then
      select * into dup from app.people where role = v_role and app.norm_name(name) = app.norm_name(v_name)
       order by (class_id is not distinct from v_cls) desc limit 1;
      if found then
        res := res || jsonb_build_array(jsonb_build_object('ref', r->'ref', 'status', 'possible_duplicate', 'id', dup.id, 'name', dup.name, 'class_id', coalesce(dup.class_id,'')));
        n_skip := n_skip + 1; continue; end if;
    end if;
    if v_id = '' then v_id := app.next_person_id(v_role); end if;
    select coalesce(array_agg(s), '{}') into subs from unnest(app.txt_array(r->'subjects')) s where s in (select id from app.subjects);
    v_pin := app.new_pin();
    insert into app.people(id, role, name, class_id, subjects, pin_hash, roll)
    values (v_id, v_role, v_name, case when v_role = 'student' then v_cls end, case when v_role = 'teacher' then subs else '{}' end,
            extensions.crypt(v_pin, extensions.gen_salt('bf', 6)), nullif(left(trim(coalesce(r->>'roll','')),12),''));
    n_new := n_new + 1;
    res := res || jsonb_build_array(jsonb_build_object('ref', r->'ref', 'status', 'created', 'id', v_id, 'name', v_name, 'role', v_role,
                                    'class_id', coalesce(v_cls,''), 'pin', v_pin));
  end loop;
  if coalesce(p_meta->>'history','yes') = 'no' then
    null;   -- one person added by hand: not an "import", so no history row
  elsif v_imp is null then
    insert into app.imports(by, files, detected, imported, skipped, status)
    values (me.id, coalesce(p_meta->'files','[]'), coalesce((p_meta->>'detected')::int, jsonb_array_length(p_rows)), n_new, n_skip,
            case when coalesce((p_meta->>'final')::boolean, true) then 'done' else 'in progress' end)
    returning id into v_imp;
  else
    update app.imports set imported = imported + n_new, skipped = skipped + n_skip,
           status = case when coalesce((p_meta->>'final')::boolean, true) then 'done' else 'in progress' end
     where id = v_imp and by = me.id;
    if not found then raise exception 'not_found'; end if;
  end if;
  perform app.bump();
  return jsonb_build_object('import_id', v_imp, 'results', res, 'created', n_new, 'skipped', n_skip);
end $$;

-- ------------------------------------------------------------ PIN slips
-- PINs are stored scrambled (bcrypt) and can't be read back, so a slip needs a fresh first PIN.
-- Only for people who have NOT chosen their own PIN yet. Slips already handed out are skipped
-- unless p_replace is true (the old slip then stops working).
create or replace function public.slotify_issue_slips(p_token text, p_ids jsonb, p_replace boolean) returns jsonb
language plpgsql security definer set search_path = app, extensions as $$
declare r app.people; v_id text; v_pin text; made jsonb := '[]'; skipped jsonb := '[]';
begin
  perform app.admin(p_token);
  if jsonb_typeof(p_ids) <> 'array' or jsonb_array_length(p_ids) > 150 then raise exception 'too_many_rows'; end if;
  for v_id in select upper(x) from jsonb_array_elements_text(p_ids) x loop
    select * into r from app.people where id = v_id;
    if not found or r.role = 'admin' or not r.active then
      skipped := skipped || jsonb_build_array(jsonb_build_object('id', v_id, 'why', 'not_found')); continue; end if;
    if not r.must_change then
      skipped := skipped || jsonb_build_array(jsonb_build_object('id', v_id, 'why', 'own_pin')); continue; end if;
    if r.handed_out_at is not null and not coalesce(p_replace, false) then
      skipped := skipped || jsonb_build_array(jsonb_build_object('id', v_id, 'why', 'handed_out')); continue; end if;
    v_pin := app.new_pin();
    update app.people set pin_hash = extensions.crypt(v_pin, extensions.gen_salt('bf', 6)), failed = 0, locked_until = null,
           slip_printed_at = null, handed_out_at = null, handed_out_by = null
     where id = v_id;
    delete from app.sessions where person_id = v_id;
    made := made || jsonb_build_array(jsonb_build_object('id', r.id, 'name', r.name, 'role', r.role, 'class_id', coalesce(r.class_id,''), 'pin', v_pin));
  end loop;
  perform app.bump();
  return jsonb_build_object('slips', made, 'skipped', skipped);
end $$;

-- records that slips were printed or downloaded (does NOT mark them handed out)
create or replace function public.slotify_mark_printed(p_token text, p_ids jsonb) returns void
language plpgsql security definer set search_path = app, extensions as $$
begin
  perform app.admin(p_token);
  update app.people set slip_printed_at = now()
   where id in (select upper(x) from jsonb_array_elements_text(p_ids) x) and role <> 'admin';
  perform app.bump();
end $$;

-- the office ticks "handed out" (p_on true) or undoes it (false)
create or replace function public.slotify_mark_handed(p_token text, p_ids jsonb, p_on boolean) returns int
language plpgsql security definer set search_path = app, extensions as $$
declare me app.people; n int;
begin
  me := app.admin(p_token);
  if jsonb_typeof(p_ids) <> 'array' or jsonb_array_length(p_ids) > 2000 then raise exception 'too_many_rows'; end if;
  update app.people set handed_out_at = case when p_on then now() end, handed_out_by = case when p_on then me.id end
   where id in (select upper(x) from jsonb_array_elements_text(p_ids) x) and role <> 'admin';
  get diagnostics n = row_count;
  perform app.bump();
  return n;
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

-- wake every open browser so it reloads and sees the new database
select app.bump();
notify pgrst, 'reload schema';

-- ------------------------------------------------------------ done
select case
  when exists (select 1 from app.people where role = 'admin') then 'Done. Your school is already set up — sign in on the Slotify website.'
  else 'Done. Your SETUP CODE is: ' || setup_code || '  — type it on the Slotify website to create the first admin.'
end as "Slotify"
from app.settings where id = 1;
