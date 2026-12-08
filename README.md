# Slotify — free school timetable app

Slotify helps a school run its timetable: the office builds it on a computer, and teachers and students see it on their phones.

| Who | Signs in with | Sees |
|---|---|---|
| School office (admin) | `ADM-…` ID + PIN | Full timetable editor, clash checks, cover plan, calendar, requests, notices, people & PINs |
| Teacher | `TCH-…` ID + PIN | My day (with cover duties), My week, Leave & help, Calendar, Notices |
| Student | `STU-…` ID + PIN | Periods (with substitute teacher), Calendar, Notices |

It is free to run: the website is hosted on **GitHub Pages** and the data is kept in a free **Supabase** database.

---

## What it does

- **One sign-in page.** Everyone types their School ID and PIN; Slotify opens the right view.
- **School setup once a year:** days, periods, breaks, lunch, subjects, classes, rooms/labs/grounds. Everything can be pasted from Excel.
- **Timetable editor** with live checks: a teacher or room booked twice, a lab too small for the class, sports after lunch, too many periods in a day or in a row.
- **Draft and publish.** Edit in a draft; teachers and students only see the published version. Every version is kept and can be restored.
- **Cover plan.** Mark a teacher away (or approve their leave) and Slotify suggests the fairest free teacher for each period, based on how many periods they have that day and how many covers they did this week. One click fills them all.
- **Calendar.** Holidays, exams, trips, parent meetings and outside (government) duty. No cover is needed when a class is out, and teachers on duty count as away.
- **Teachers** see cover duties, ask for leave, say "I can't come today", report a timetable problem, and leave class notes for a cover teacher.
- **Students** see today's periods, the substitute teacher's name, the week, the calendar and notices.
- **Backup codes** so you can get back in if you forget your School ID or PIN (see below).
- **People & PINs.** Add staff and students (or paste from Excel). Slotify makes a 6-digit PIN for each and prints PIN slips. On first sign-in, each person chooses their own PIN. Forgot it? The office presses "New PIN".
- **Works like an app on phones.** "Add to Home screen" — no Play Store needed. The last timetable stays available offline.
- **Backup** button: download everything as a file.

---

## Set it up (about 15 minutes, no coding)

### 1. Make the database (Supabase, free)
1. Create a free account at [supabase.com](https://supabase.com) and a **New project** (region: the one nearest you, e.g. *South Asia (Mumbai)*). Tick **Enable RLS on new tables automatically**.
2. In the project, open **SQL Editor → New query**.
3. Open [`supabase/setup.sql`](supabase/setup.sql) from this repository, copy **all** of it, paste it in, and press **Run**.
4. At the bottom you'll see: `Done. Your SETUP CODE is: XXXXXXXX`. **Copy that code** — you need it in step 4.

### 2. Connect the website to the database
1. In Supabase, open **Project Settings → API Keys**. Copy the **Publishable key** (`sb_publishable_…`).
2. Open **Project Settings → Data API** (or the green **Connect** button) and copy the **Project URL** (`https://xxxx.supabase.co`).
3. In this repository, edit [`config.js`](config.js) and put both values in. Commit the change.

> ⚠️ Only the *publishable* key goes in `config.js`. **Never** put a `secret` / `service_role` key or your database password in this repository — it is public.

### 3. Turn on the website (GitHub Pages, free)
1. In this repository on GitHub: **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **Deploy from a branch**, branch **main**, folder **/ (root)**, then **Save**.
3. After a minute or two your site is live at `https://<your-github-name>.github.io/slotify/`.

### 4. Create the first admin
1. Open the website and press **Set up my school**.
2. Type the **setup code** from step 1, your School ID (e.g. `ADM-0001`), your name and a PIN (at least 6 characters).
3. Do this straight away — the setup code works only once.

### 5. Fill in your school
Follow the checklist on the **Today** screen:
School setup → subjects, classes, rooms → **People & PINs** (teachers) → **Timetable** (paste or type) → **Publish** → **People & PINs** (students) → print and hand out **PIN slips**.

---

## Forgot your School ID or PIN?

There are three ways back in, from easiest to last resort:

1. **Backup code (everyone, recommended for admins).** In **My account → Backup code**, make a 16-letter code such as `7E69-PLFD-SJMP-A64U`, then print it or write it down and keep it somewhere safe. On the sign-in page, press **Forgot your School ID or PIN?** and type the code: Slotify shows your School ID and lets you choose a new PIN. Each code works once; afterwards, make a new one. Admins are asked to make one when they first set up.
2. **The school office (teachers and students).** In **People & PINs**, the office can search by name to find someone's School ID, and press **New PIN** to print a new slip.
3. **Last resort — the Supabase owner.** If no admin can sign in at all, whoever can open the school's Supabase project goes to **SQL Editor** and runs:
   ```sql
   select * from app.rescue_admins();      -- shows every admin's School ID
   select app.rescue_pin('ADM-0001');      -- gives that admin a new PIN (and unlocks them)
   ```
   These only work inside the Supabase dashboard, never from the website. So keep your Supabase login (or the GitHub account you used to sign in to Supabase) safe too.

---

## Daily use

- **Office:** check *Today*. If someone is away, open *Cover plan* and press *Fill the rest with the fairest choice*. Approve requests. Post notices.
- **Teachers:** open the app in the morning — cover duties are marked in red.
- **Students:** see the day's periods; a red bar means a substitute teacher.
- Changes show up on phones within about a minute (or straight away when the app is reopened).

---

## Good to know (free plan limits)

- **Pausing:** Supabase pauses a free project after **1 week with no use**. Daily school use keeps it awake. After long holidays, open the Supabase dashboard and press **Restore / Resume project**.
- **No automatic backups** on the free plan. Use **School setup → Download backup** every week.
- **Size:** the free database (500 MB) is far more than one school needs.
- **Not included:** SMS messages (they cost money per message) and push notifications. Teachers and students see changes when they open the app.

## Privacy and safety

- All school data sits in a private part of the database that the website cannot read directly. The website can only call Slotify's own functions, and each function checks *who* is asking: students only get their own class, teachers can't change the timetable, only admins can manage people.
- PINs are stored scrambled (bcrypt), never as plain text. After 8 wrong tries an account is locked for 15 minutes.
- Slotify keeps as little as possible about students: School ID, name and class. No phone numbers, no addresses.
- **Children's data:** in India, the DPDP Act 2023 and DPDP Rules 2025 set rules for handling data of anyone under 18, including parental consent. The school is responsible for the data it enters. Before adding students, check with the school's management what consent they need. (This is not legal advice.)

## Use it for another school

Each school should have its **own** copy: press **Fork** on GitHub (or "Use this template"), make a new Supabase project, and follow the steps above. That keeps every school's data separate.

## Updating

Pull the newest code into your copy. If `supabase/setup.sql` changed, run it again in the SQL Editor — it is safe to re-run and keeps your data.

## For developers

Plain HTML, CSS and JavaScript — no build step, no frameworks, no dependencies.

```
index.html            page shell
config.js             Supabase URL + publishable key
css/app.css           styles
js/core.js            helpers, state, timetable checks, cover logic
js/api.js             calls to Supabase (/rest/v1/rpc/slotify_*), session, refresh
js/admin.js           office screens
js/roles.js           teacher and student screens
js/main.js            sign-in, routing, actions, start-up
sw.js                 offline cache
supabase/setup.sql    tables (schema `app`, RLS on, no grants) + slotify_* API functions
```

To try it locally: `python3 -m http.server` in this folder and open `http://localhost:8000` (with `config.js` pointing at your Supabase project).

## License

MIT — free to use, copy and change. See [LICENSE](LICENSE).
