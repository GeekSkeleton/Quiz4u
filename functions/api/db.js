// functions/api/db.js  —  shared database for Quiz4U (Cloudflare Pages Function + D1)
//
// Needs ONE thing: a D1 database bound to this Pages project with the variable name  DB
// (Pages project → Settings → Bindings → Add → D1 database → Variable name: DB).
// The tables are created automatically the first time the app talks to it.

let ready = false;

const J = (text, status = 200) =>
  new Response(text, {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
const err = (msg, status = 400) => J(JSON.stringify({ ok: false, error: msg }), status);

const SEG = /^[A-Za-z0-9_.:@+~-]{1,120}$/;
// collection path = odd number of segments (games, games/123/players); doc path = even
function okPath(p, wantDoc) {
  if (typeof p !== 'string' || p.length > 400) return false;
  const s = p.split('/');
  if (!s.every((x) => SEG.test(x))) return false;
  return wantDoc ? s.length % 2 === 0 : s.length % 2 === 1;
}
const colOf = (docPath) => docPath.slice(0, docPath.lastIndexOf('/'));
const idOf = (docPath) => docPath.slice(docPath.lastIndexOf('/') + 1);

// Collections that may never be listed (only single docs can be read)
const noList = (col) => col === 'accounts' || col === 'data/users' || col.startsWith('data/users/');

async function setup(DB) {
  if (ready) return;
  await DB.batch([
    DB.prepare(
      'CREATE TABLE IF NOT EXISTS docs(path TEXT PRIMARY KEY, col TEXT NOT NULL, data TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 0, upd INTEGER NOT NULL DEFAULT 0)'
    ),
    DB.prepare('CREATE INDEX IF NOT EXISTS docs_col ON docs(col)'),
    DB.prepare('CREATE TABLE IF NOT EXISTS cols(col TEXT PRIMARY KEY, rev INTEGER NOT NULL DEFAULT 0)'),
  ]);
  ready = true;
}

const bump = (DB, col) =>
  DB.prepare('INSERT INTO cols(col,rev) VALUES(?,1) ON CONFLICT(col) DO UPDATE SET rev=rev+1').bind(col);

// Never hand out other people's e-mail addresses
function scrub(col, jsonText) {
  if (col !== 'accounts') return jsonText;
  try {
    const o = JSON.parse(jsonText);
    delete o.email;
    return JSON.stringify(o);
  } catch (e) {
    return jsonText;
  }
}

async function readCol(DB, col, f) {
  const c = await DB.prepare('SELECT rev FROM cols WHERE col=?').bind(col).first();
  return { rev: c ? c.rev : 0 };
}

async function watchOne(DB, w) {
  const k = Number(w.k);
  const r = typeof w.r === 'number' ? w.r : -1;
  if (w.t === 'd') {
    if (!okPath(w.p, true)) return `{"k":${k},"s":1}`;
    const row = await DB.prepare('SELECT data,rev FROM docs WHERE path=?').bind(w.p).first();
    const rev = row ? row.rev : 0;
    if (rev === r) return `{"k":${k},"s":1}`;
    return `{"k":${k},"rev":${rev},"exists":${row ? 'true' : 'false'},"data":${row ? scrub(colOf(w.p), row.data) : 'null'}}`;
  }
  // collection
  if (!okPath(w.p, false) || noList(w.p)) return `{"k":${k},"s":1}`;
  const { rev } = await readCol(DB, w.p);
  if (rev === r) return `{"k":${k},"s":1}`;
  let stmt;
  if (Array.isArray(w.f) && /^[A-Za-z0-9_]{1,60}$/.test(String(w.f[0]))) {
    const v = w.f[1];
    const val = typeof v === 'boolean' ? (v ? 1 : 0) : v;
    stmt = DB.prepare(`SELECT path,data FROM docs WHERE col=? AND json_extract(data,'$."${w.f[0]}"')=? LIMIT 2000`).bind(
      w.p,
      val
    );
  } else {
    stmt = DB.prepare('SELECT path,data FROM docs WHERE col=? LIMIT 2000').bind(w.p);
  }
  const { results } = await stmt.all();
  const items = results.map((x) => `{"id":${JSON.stringify(idOf(x.path))},"data":${x.data}}`);
  return `{"k":${k},"rev":${rev},"docs":[${items.join(',')}]}`;
}

export async function onRequestPost({ request, env, waitUntil }) {
  const DB = env.DB;
  if (!DB)
    return err(
      'NO_DB: The D1 database is not connected. In Cloudflare Pages open Settings → Bindings → add a D1 database with the variable name DB, then redeploy.',
      500
    );

  let body;
  try {
    const text = await request.text();
    if (text.length > 1900000) return err('That is too large to save (limit about 1.9 MB). Remove some images and try again.', 413);
    body = JSON.parse(text);
  } catch (e) {
    return err('Bad request');
  }

  try {
    await setup(DB);
    const op = body.op;

    if (op === 'ping') return J('{"ok":true}');

    if (op === 'sync') {
      const ws = Array.isArray(body.w) ? body.w.slice(0, 20) : [];
      const out = await Promise.all(ws.map((w) => watchOne(DB, w)));
      return J(`{"ok":true,"r":[${out.join(',')}]}`);
    }

    if (op === 'get') {
      if (!okPath(body.p, true)) return err('Bad path');
      const row = await DB.prepare('SELECT data FROM docs WHERE path=?').bind(body.p).first();
      return J(`{"ok":true,"exists":${row ? 'true' : 'false'},"data":${row ? scrub(colOf(body.p), row.data) : 'null'}}`);
    }

    if (op === 'set' || op === 'update') {
      const p = body.p;
      if (!okPath(p, true)) return err('Bad path');
      const d = body.d;
      if (!d || typeof d !== 'object' || Array.isArray(d)) return err('Bad data');
      const col = colOf(p);
      const now = Date.now();

      if (op === 'set') {
        const text = JSON.stringify(d);
        if (text.length > 1900000) return err('That is too large to save (limit about 1.9 MB). Remove some images and try again.', 413);
        await DB.batch([
          bump(DB, col),
          DB.prepare(
            'INSERT INTO docs(path,col,data,rev,upd) VALUES(?,?,?,(SELECT rev FROM cols WHERE col=?),?) ' +
              'ON CONFLICT(path) DO UPDATE SET data=excluded.data, rev=excluded.rev, upd=excluded.upd'
          ).bind(p, col, text, col, now),
        ]);
      } else {
        const keys = Object.keys(d).filter((k) => d[k] !== undefined);
        if (keys.some((k) => k.includes('"') || k.includes('\\'))) return err('Bad field name');
        if (keys.length && keys.length <= 40) {
          // atomic shallow merge done inside the database
          const sets = keys.map(() => `'$."'||?||'"', json(?)`);
          const args = [];
          keys.forEach((k) => args.push(k, JSON.stringify(d[k])));
          const res = await DB.batch([
            bump(DB, col),
            DB.prepare(
              `UPDATE docs SET data=json_set(data,${sets.join(',')}), rev=(SELECT rev FROM cols WHERE col=?), upd=? WHERE path=?`
            ).bind(...args, col, now, p),
          ]);
          if (!res[1].meta.changes) return err('missing', 404);
        } else if (keys.length) {
          const row = await DB.prepare('SELECT data FROM docs WHERE path=?').bind(p).first();
          if (!row) return err('missing', 404);
          const merged = { ...JSON.parse(row.data), ...d };
          await DB.batch([
            bump(DB, col),
            DB.prepare('UPDATE docs SET data=?, rev=(SELECT rev FROM cols WHERE col=?), upd=? WHERE path=?').bind(
              JSON.stringify(merged),
              col,
              now,
              p
            ),
          ]);
        }
      }

      // tidy up old finished games now and then
      if (Math.random() < 0.02 && waitUntil)
        waitUntil(
          DB.prepare("DELETE FROM docs WHERE path LIKE 'games/%' AND upd<?").bind(now - 14 * 864e5).run().catch(() => 0)
        );
      return J('{"ok":true}');
    }

    if (op === 'delete') {
      const p = body.p;
      if (!okPath(p, true)) return err('Bad path');
      const prefix = p + '/';
      await DB.batch([
        bump(DB, colOf(p)),
        DB.prepare('DELETE FROM docs WHERE path=? OR substr(path,1,?)=?').bind(p, prefix.length, prefix),
      ]);
      return J('{"ok":true}');
    }

    return err('Unknown operation');
  } catch (e) {
    return err('Database error: ' + (e && e.message ? e.message : e), 500);
  }
}
