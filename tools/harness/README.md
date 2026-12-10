# Local test harness

Runs the real `supabase/setup.sql` on a local Postgres 16 and serves the site with a small
emulation of Supabase's `/rest/v1/rpc/*`. Everything uses **synthetic** students and teachers.
It never touches the live school.

```
service postgresql start
./reset.sh                                   # fresh database + synthetic seed
python3 server.py ../.. 8000 <libs.json>     # site on http://localhost:8000
python3 api_test.py                          # API checks (run ./reset.sh before each run)
python3 t20.py                               # one browser check (needs Playwright + Chrome)
```

- `api_test.py` checks the RPCs: roles, privacy, publish/restore, merge rules, audit trail.
- `t0.py` ... `t20.py` drive the website in a browser and save screenshots to `shots/`.
- `mkimg.py` makes the sample photos and PDF used by the import tests (run it once; they go in `img/`).
- `t6.py` ends with one expected 500: it deliberately triggers a failed publish.
- `libs.json` points at local copies of the OCR libraries so the browser tests work offline.
- The suite is not re-runnable on a dirty database: always `./reset.sh` first.
- It cannot reproduce Supabase's "DELETE needs a WHERE" rule; `tests/sql.test.js` guards that.
