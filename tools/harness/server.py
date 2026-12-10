"""Test harness: serves the Slotify site and emulates Supabase's /rest/v1/rpc/<fn> endpoint
against a local Postgres, running every call as the `anon` role in its own transaction,
with PostgREST-style JSON errors. Dev/test only."""
import json, os, sys, threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
import psycopg2, psycopg2.extras

ROOT = sys.argv[1]
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8000
LIBS = sys.argv[3] if len(sys.argv) > 3 else None
DSN = "dbname=slotify_test user=postgres host=127.0.0.1 password=test"
LOG = []

def fn_args(cur, name):
    cur.execute("""select p.proargnames, array(select format_type(t,null) from unnest(p.proargtypes) t), format_type(p.prorettype,null), p.pronargdefaults
                     from pg_proc p join pg_namespace n on n.oid=p.pronamespace
                    where n.nspname='public' and p.proname=%s""", (name,))
    return cur.fetchall()

class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()
    def do_GET(self):
        if self.path.split('?')[0] == '/config.js':
            body = ("window.SLOTIFY_CONFIG={url:location.origin,key:'test-publishable'};"
                    + (f"window.SLOTIFY_LIBS={json.dumps(json.load(open(LIBS)))};" if LIBS else '')).encode()
            self.send_response(200); self.send_header('Content-Type', 'application/javascript'); self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body); return
        if self.path.startswith('/_libs/') and LIBS:
            self.directory = os.path.dirname(LIBS)
            self.path = self.path[len('/_libs'):]
            return SimpleHTTPRequestHandler.do_GET(self)
        return super().do_GET()
    def do_POST(self):
        if not self.path.startswith('/rest/v1/rpc/'):
            self.send_response(404); self.end_headers(); return
        fn = self.path.rsplit('/', 1)[1]
        args = json.loads(self.rfile.read(int(self.headers.get('Content-Length') or 0)) or b'{}')
        conn = psycopg2.connect(DSN); conn.autocommit = False
        try:
            cur = conn.cursor()
            # like PostgREST: every argument must be given, except trailing ones that have a default
            cands = [c for c in fn_args(cur, fn) if set(args.keys()) <= set(c[0] or []) and set((c[0] or [])[:len(c[0] or [])-c[3]]) <= set(args.keys())]
            if not cands:
                return self.reply(404, {'code': 'PGRST202', 'message': f'Could not find the function public.{fn}({", ".join(sorted(args))}) in the schema cache'})
            names, types, rt, _nd = cands[0]; names = names or []
            types = [t for n, t in zip(names, types) if n in args]; names = [n for n in names if n in args]
            cur.execute('set local role anon')
            cur.execute("set local statement_timeout = '8s'")
            params = ', '.join(f'{n} => %s::{t}' for n, t in zip(names, types))
            vals = [json.dumps(args[n]) if t in ('jsonb', 'json') else (None if args[n] is None else str(args[n]).lower() if isinstance(args[n], bool) else str(args[n])) for n, t in zip(names, types)]
            cur.execute((f'select public.{fn}({params}), null' if rt=='void' else f'select to_jsonb(public.{fn}({params}))'), vals)
            row = cur.fetchone(); conn.commit()
            LOG.append((fn, 200))
            return self.reply(200, None if rt=='void' else row[0])
        except psycopg2.Error as e:
            conn.rollback()
            d = e.diag
            LOG.append((fn, 400, d.message_primary))
            return self.reply(400, {'code': e.pgcode, 'message': d.message_primary, 'details': d.message_detail, 'hint': d.message_hint})
        finally:
            conn.close()
    def reply(self, status, obj):
        body = json.dumps(obj).encode()
        self.send_response(status); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body)

if __name__ == '__main__':
    print(f'serving {ROOT} on :{PORT}', flush=True)
    ThreadingHTTPServer(('127.0.0.1', PORT), H).serve_forever()
