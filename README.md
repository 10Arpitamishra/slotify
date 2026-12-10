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

## The checklist on the Today page

Each step is checked against what is really saved, so it ticks itself. Statuses: *Not started*, *In progress*, *Needs attention*, *Completed*. Every step has a **What is this?** explanation and a button that opens the right screen.

### Timetable markers

| Marker | Meaning | Blocks publishing? |
|---|---|---|
| Red **!** | **Must fix** — a teacher or room is double-booked, a period has no teacher, or the teacher is inactive | Yes |
| Amber **?** | **Please check** — for example a teacher is in a subject that is not on their list | No |
| Blue **i** | For your information | No |

Tap a marker to see the class, day, period, subject, teacher, the reason, what to check and a **Fix this** button. *Review all N periods* handles a repeated warning (for example “UMA is in Revision for 6 periods”) at once. Nothing is changed until you press a button. For subjects any teacher may take (Revision, PT, Activity), tick **Any teacher** once instead of approving each teacher.

### Publishing

**Check and publish** has three steps: check, review the changes, publish. Success is shown only after the database confirms it. The old live timetable stays untouched if anything fails, and you can press *Try again*. The database also refuses to publish a timetable with *Must fix* problems.

## Adding people from a photo or PDF

**People & PINs → Upload photo or document.** Choose one or more photos, screenshots, scans or PDFs of a register. Slotify reads the names **inside your browser** (the photo is never uploaded and is not kept), puts students in the class named in the heading (“Class 5”), and shows a preview:

- Fix spelling by typing; unclear or odd-looking names are amber and **not ticked**.
- Names that already exist, or repeat in the upload, are marked and not ticked.
- Student or teacher is never guessed from a name; if there is no heading, you choose.
- Nothing is saved until **Confirm and import**. Then you get a summary you can download as CSV, and the list appears under *Import history*. Uploading the same file again shows a warning.

School IDs (`STU-2026-0042`, `TCH-0021`, …) are made by the database one at a time, so two admins importing together never get the same ID. If your school already uses another style (for example plain `0451`), new IDs follow it. IDs you type or that are written on the paper are kept.

*What it needs:* the reading code (about 10 MB, downloaded once, then cached) loads from `cdn.jsdelivr.net`. No account and no API key. Handwriting is read less reliably than print, which is why you always review first.

## School data check, joining rules and change history

On **Setup** you will find three helpers. They only read your data and never change it on their own.

- **School data check** lists what is missing or odd, in plain words: classes without students, subjects nobody teaches, periods with a teacher but no subject, rooms that are too small, and more. Things to fix are shown first. Items that are only for your information are folded away.
- **When classes may join** is where you say which subjects can be taught to several classes together (for example Maths for classes 1 to 3, or PT for any class) and the largest group. Nothing is joined automatically. These rules are what later features will check first.
- **Recent changes** shows who published, restored, reset a PIN, deleted or changed rules, and when.

Class size always comes from the **student list**. A typed number is only used for a class that has no students yet. A room can belong to a class (its own classroom) and its size is checked against that class.

## When a teacher is away: the whole-school plan

On **Cover plan**, Slotify now shows the effect of every absence on the whole school and up to three ready arrangements, best first. Each arrangement was checked again against every rule by a second, independent checker before you see it.

- Any free teacher can cover any class, not only one who teaches the subject. A teacher who does not teach the subject *supervises* (sets work and watches). A supervised lesson is never counted as taught.
- If nobody is free, a class may join another class's lesson, but only where **When classes may join** allows it and the group fits the room.
- Revision, Activity and PT (subjects open to any class) can be combined to free a teacher.
- If no complete arrangement exists, Slotify says exactly why and shows the closest one for information. It never invents a cover.
- **If someone is away** gives a ready answer for every teacher, so a message sent 30 minutes before school already has an arrangement waiting.
- This is a **preview**. Nothing is saved or sent; choosing an arrangement comes with the approval step in a later release.

## Suggest a yearly timetable

On **Timetable → Suggest a timetable**, Slotify offers three alternatives built from your current draft (or the live timetable if the draft is empty). It never changes who teaches what or how many periods a class has; it only chooses *when* each lesson happens.

- Every alternative is checked again by a separate checker: no teacher in two places, every lesson placed exactly once.
- Goals it weighs: the same subject not twice on a day, teachers' daily limits and periods in a row, no sports after lunch (if you turned that rule on), and how many periods could be covered by joining neighbouring classes if a teacher is away.
- Each alternative shows that last figure next to today's timetable. If rooms are too small for any two neighbouring classes to sit together, it says so instead of promising anything.
- **Use this one** replaces your *draft* only. The live timetable does not change until you publish, and **Put my old draft back** undoes it.
- The same data always gives the same answer.

Classes may only join with a **neighbouring** class (for example 4 with 5, never 2 with 7), and only where *When classes may join* allows it.

## PIN slips

**People & PINs → PIN slips** (or the *Hand out PIN slips* step). Pick a class (or everyone), select people, and press **Print or download slips**. Each slip has the school name, the person, class, School ID, first PIN and sign-in steps. Choose **Download PDF**, **Print slips** or **Copy for Excel**.

- PINs are stored scrambled and cannot be read back, so making slips issues a **new first PIN** for people who have not chosen their own. A PIN someone chose themselves is never changed, and slips already marked handed out are skipped.
- Printing does **not** mean handed out. Tick **Handed out** (one by one or for a whole selection) when you give the slip. Slotify saves the date and your name. It can be undone.
- Counts: total, have a PIN, printed, handed out, signed in with own PIN, still pending.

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

Pull the newest code into your copy. If `supabase/setup.sql` changed, run it again in the SQL Editor — it is safe to re-run and keeps your data. **This version changes `setup.sql` (publishing fix, import and PIN slip functions), so please run it again.** Until you do, the app says “Your database needs the latest Slotify update” instead of a vague error.

## For developers

Plain HTML, CSS and JavaScript — no build step, no frameworks, no dependencies.

```
index.html            page shell
config.js             Supabase URL + publishable key
css/app.css           styles
js/engine.js          absence engine: plain deterministic rules, also run by the tests
js/generator.js       yearly timetable generator (3 alternatives, independently checked)
js/core.js            helpers, state, timetable checks, cover logic
js/api.js             calls to Supabase (/rest/v1/rpc/slotify_*), session, refresh
js/admin.js           office screens
js/roles.js           teacher and student screens
js/main.js            sign-in, routing, actions, start-up
js/importer.js        photo/PDF reading, roster parsing, import flow, PIN slip PDF
tests/                node --test tests/importer.test.js tests/sql.test.js tests/engine.test.js tests/generator.test.js
tools/harness/        local test database, API tests and browser tests (see its README)
sw.js                 offline cache
supabase/setup.sql    tables (schema `app`, RLS on, no grants) + slotify_* API functions
```

Tests: `node --test tests/importer.test.js tests/sql.test.js` (a guard that no `DELETE`/`UPDATE` in `setup.sql` is missing a `WHERE`, which Supabase rejects at run time, plus the roster parser).

To try it locally: `python3 -m http.server` in this folder and open `http://localhost:8000` (with `config.js` pointing at your Supabase project).

## License

MIT — free to use, copy and change. See [LICENSE](LICENSE).


## Phase 3 (rules, quieter warnings, saving a cover plan)

- **Warnings:** the "N periods in a row" warning is gone (it can never be met with one subject per teacher and 7 periods). Clashes and "who can cover" remain.
- **Where lessons sit:** the generator keeps PT and Activity on Saturday and Revision in the last weekday period, wherever the school already holds them.
- **Rooms:** only PT needs the ground. Activity is in a classroom.
- **Joining rules:** each rule can say how far apart classes may be (usual: neighbours only; Activity: any classes).
- **Cover:** a teacher who already teaches that class that day is preferred. A period with nobody to cover is called self-study.
- **Use this arrangement:** saves who covers each period (and self-study periods). Options that join classes stay preview-only until class-joining records exist.


## Phases 4 to 6 (joins, approvals, swaps)

- **Joined classes (Phase 4):** pressing "Use this arrangement" saves each join as a record (who joined whom, which lesson). The database refuses a join that is not in the real timetable, has no joining rule, is too far apart, too big, or is chained. Teachers and students see joins on their day.
- **Missed lessons (Phase 4):** a class that only got supervision, self-study, or sat in another subject's lesson gets a "lesson to make up" entry. It stays until the office marks it made up or not needed.
- **Approval centre (Phase 5):** leave requests show the whole-school effect before you decide ("Check the effect"). "Approve and arrange cover" approves and saves the recommended cover in one step. Leave can be for a full day, a half, or chosen periods.
- **Principal stand-in (Phase 5):** the principal names a teacher and dates. That teacher gets an Office tab (approvals, cover plan, swaps, notices) and nothing else: no settings, people, PINs or publishing. The principal can end it at any time. Dates use the school's time zone (default Asia/Kolkata; `settings.params->>'tz'` changes it).
- **Notifications (Phase 5):** in-app only. Cover duties and class joins ask for a "Got it". Email is not built.
- **Period swaps (Phase 6):** a teacher asks a free colleague to take a period (optionally taking one of theirs in return). The colleague answers, then the office approves, and it is saved as cover.

### Going live checklist
Every release can change the database as well as the website. Always do both, in this order:
1. Merge the pull request on GitHub (this updates the website; the page may take a minute to refresh).
2. Supabase dashboard, SQL Editor, **New query**: paste the whole **current** `supabase/setup.sql` from GitHub (open the file on the `main` branch, copy all of it) and press **Run**, choosing "Run and enable RLS" if asked. It is safe to run again and keeps all your data. It ends with a green "Done" line.
3. Reload the site. If the database is behind the website, the admin sees an amber **"The database is behind the website"** bar on every screen until step 2 is done; it disappears by itself afterwards.
4. Check the PT ground size (Setup, Rooms) and the joining rules (Setup, When classes may join).
5. Open the site, sign in, and look at the Cover plan and Requests screens.

Keeping the two in step: `js/api.js` has `NEED_SCHEMA` and `supabase/setup.sql` has `app.schema_version()`. Raise both together whenever a release needs a database change (`tests/contract.test.js` fails if they differ, or if the website calls a database function that does not exist or passes the wrong parameters).

If publishing says "Your database needs the latest Slotify update", the text ends with a short tag such as `(slotify_publish: 404)`. Send that tag when asking for help: it names the exact function that failed.

### Known limits
- Room size is checked by the cover planner before you can save a join; the database checks the rule's own group limit.
- Missed-lesson tracking starts when an arrangement or cover is saved; nothing is back-filled.
- A teacher standing in for the principal cannot undo what they approve; the principal can edit or cancel any of it.
