// Anonymous message box. Zero dependencies. Needs Node 18+.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const ADMIN = process.env.ADMIN_PASSWORD;
if (!ADMIN || ADMIN.length < 8) { console.error('Set ADMIN_PASSWORD (at least 8 characters).'); process.exit(1); }
const SECRET = process.env.SESSION_SECRET || crypto.createHash('sha256').update('anon:' + ADMIN).digest('hex');
const NAME = process.env.SITE_NAME || 'me';
const DATA = path.join(process.env.DATA_DIR || __dirname, 'messages.json');

// Storage: Postgres when DATABASE_URL is set (recommended for hosting), otherwise a local JSON file.
let pool = null, fileMsgs = [];
if (process.env.DATABASE_URL) {
  const { Pool } = require('pg');
  pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 3, idleTimeoutMillis: 10000, connectionTimeoutMillis: 15000 });
  pool.on('error', e => console.error('DB pool error (will reconnect):', e.message)); // free DBs drop idle connections
} else {
  try { fileMsgs = JSON.parse(fs.readFileSync(DATA, 'utf8')); } catch {}
}
const saveFile = () => { const t = DATA + '.tmp'; fs.writeFileSync(t, JSON.stringify(fileMsgs)); fs.renameSync(t, DATA); };
async function initStore() {
  if (pool) await pool.query('CREATE TABLE IF NOT EXISTS messages (id text PRIMARY KEY, text text NOT NULL, at bigint NOT NULL)');
}
async function addMsg(m) {
  if (pool) return void await pool.query('INSERT INTO messages (id, text, at) VALUES ($1,$2,$3)', [m.id, m.text, m.at]);
  fileMsgs.push(m); if (fileMsgs.length > 5000) fileMsgs.shift(); saveFile();
}
async function listMsgs() { // newest first
  if (pool) return (await pool.query('SELECT id, text, at FROM messages ORDER BY at DESC LIMIT 5000')).rows.map(r => ({ id: r.id, text: r.text, at: Number(r.at) }));
  return [...fileMsgs].reverse();
}
async function delMsg(id) {
  if (pool) return void await pool.query('DELETE FROM messages WHERE id = $1', [id]);
  fileMsgs = fileMsgs.filter(m => m.id !== id); saveFile();
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sign = v => crypto.createHmac('sha256', SECRET).update(v).digest('hex');
const safeEq = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// In-memory rate limits (IPs are never written to disk, so messages stay anonymous)
const hits = new Map();
function limited(key, max, windowMs) {
  const now = Date.now(), arr = (hits.get(key) || []).filter(t => now - t < windowMs);
  if (arr.length >= max) { hits.set(key, arr); return true; }
  arr.push(now); hits.set(key, arr); return false;
}
setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (!v.some(t => now - t < 3600e3)) hits.delete(k); }, 600e3).unref();
const ipOf = req => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();

function makeSession() { const exp = String(Date.now() + 7 * 864e5); return exp + '.' + sign('sess:' + exp); }
function authed(req) {
  const m = /(?:^|;\s*)sid=([^;]+)/.exec(req.headers.cookie || '');
  if (!m) return false;
  const [exp, sig] = m[1].split('.');
  return !!sig && Number(exp) > Date.now() && safeEq(sig, sign('sess:' + exp));
}
const cookie = (req, val, maxAge) =>
  `sid=${val}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}` + (req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '');

function body(req, limit = 10000) {
  return new Promise((res, rej) => {
    let d = '';
    req.on('data', c => { d += c; if (d.length > limit) { rej(new Error('big')); req.destroy(); } });
    req.on('end', () => res(d));
    req.on('error', rej);
  });
}
function sameOrigin(req) { // blocks cross-site form posts; tolerant of hosting proxies
  const sfs = req.headers['sec-fetch-site'];
  if (sfs) return sfs === 'same-origin' || sfs === 'none';
  const o = req.headers.origin; if (!o) return true;
  try { const h = new URL(o).host; return h === req.headers.host || h === req.headers['x-forwarded-host']; } catch { return false; }
}

const CSS = `
:root{--bg:#f6f5ff;--card:#fff;--text:#1d1b2e;--muted:#6b6880;--accent:#6c4cf1;--on:#fff;--line:#e4e1f5;--ok:#1a8a55;--err:#c23b3b}
@media(prefers-color-scheme:dark){:root{color-scheme:dark;--bg:#14121f;--card:#1e1b2e;--text:#efedfa;--muted:#9a96b3;--accent:#8b72ff;--on:#11101a;--line:#322e4a;--ok:#4cc98a;--err:#ff7b7b}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:520px;margin:0 auto;padding:28px 18px 48px}h1{font-size:1.6rem;margin:0 0 6px}.sub{color:var(--muted);margin:0 0 20px}
.card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:18px;margin-bottom:16px}
textarea,input[type=password]{width:100%;border:1px solid var(--line);border-radius:12px;padding:12px;font:inherit;background:var(--bg);color:var(--text)}
textarea{min-height:140px;resize:vertical}textarea:focus,input:focus{outline:2px solid var(--accent);outline-offset:1px}
button{font:inherit;border:0;border-radius:12px;padding:11px 18px;background:var(--accent);color:var(--on);font-weight:600;cursor:pointer}
button.ghost{background:transparent;color:var(--accent);border:1px solid var(--line)}button:disabled{opacity:.5}
.row{display:flex;gap:10px;align-items:center;justify-content:space-between;margin-top:10px;flex-wrap:wrap}.count,small{color:var(--muted);font-size:.85rem}
.msg{border-bottom:1px solid var(--line);padding:12px 0}.msg:last-child{border:0}.msg p{margin:0 0 6px;white-space:pre-wrap;overflow-wrap:anywhere}
.msg form{float:right}.msg button{padding:4px 10px;font-size:.8rem}.hp{position:absolute;left:-9999px}.err{color:var(--err)}.ok{color:var(--ok)}`;
const page = (title, inner) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><style>${CSS}</style></head><body><main>${inner}</main></body></html>`;

const sendPage = () => page(`Message ${NAME} anonymously`, `
<h1>Send ${esc(NAME)} an anonymous message 🤫</h1><p class="sub">No name, no sign-up. Say what's on your mind.</p>
<div class="card"><textarea id="t" maxlength="1000" placeholder="Type your message..."></textarea>
<input class="hp" id="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
<div class="row"><span class="count" id="c">0 / 1000</span><button id="b">Send</button></div><div id="s" role="status" style="margin-top:12px"></div></div>
<script>
const t=document.getElementById('t'),s=document.getElementById('s'),b=document.getElementById('b');
t.oninput=()=>document.getElementById('c').textContent=t.value.length+' / 1000';
b.onclick=async()=>{const v=t.value.trim();if(!v){s.className='err';s.textContent='Write something first.';return}
b.disabled=true;s.className='';s.textContent='Sending…';
try{const r=await fetch('/send',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:v,hp:document.getElementById('hp').value})});
const j=await r.json();if(r.ok){t.value='';document.getElementById('c').textContent='0 / 1000';s.className='ok';s.textContent='Sent! Your message was delivered anonymously.'}
else{s.className='err';s.textContent=j.error||'Could not send.'}}catch(e){s.className='err';s.textContent='Network error. Try again.'}b.disabled=false};
</script>`);

const loginPage = err => page('Inbox login', `<h1>Inbox 🔒</h1><p class="sub">Owner only.</p>
<form class="card" method="POST" action="/login"><input type="password" name="password" placeholder="Password" autofocus required>
${err ? '<p class="err">Wrong password.</p>' : ''}<div class="row"><span></span><button>Log in</button></div></form>`);

const inboxPage = msgs => page('Inbox', `<h1>Your inbox 📬</h1>
<div class="row" style="margin:0 0 16px"><span class="sub" style="margin:0">${msgs.length} message${msgs.length === 1 ? '' : 's'}</span>
<form method="POST" action="/logout"><button class="ghost">Log out</button></form></div>
<div class="card">${msgs.length ? msgs.map(m => `<div class="msg"><form method="POST" action="/delete" onsubmit="return confirm('Delete this message?')"><input type="hidden" name="id" value="${esc(m.id)}"><button class="ghost">Delete</button></form><p>${esc(m.text)}</p><small>${esc(new Date(m.at).toUTCString())}</small></div>`).join('') : '<p class="sub" style="text-align:center">Waiting for the first message…</p>'}</div>
<p class="sub">Share the link to <b>/</b> (the home page) with people. Keep <b>/inbox</b> to yourself.</p>`);

const server = http.createServer(async (req, res) => {
  const send = (code, type, data, extra = {}) => { res.writeHead(code, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store', ...extra }); res.end(data); };
  const html = (c, d, e) => send(c, 'text/html; charset=utf-8', d, e);
  const redirect = (loc, e = {}) => send(303, 'text/plain', '', { Location: loc, ...e });
  try {
    const url = new URL(req.url, 'http://x').pathname;
    if (req.method === 'GET') {
      if (url === '/') return html(200, sendPage());
      if (url === '/inbox') return html(200, authed(req) ? inboxPage(await listMsgs()) : loginPage(false));
      if (url === '/healthz') return send(200, 'text/plain', 'ok');
      return send(404, 'text/plain', 'Not found');
    }
    if (req.method !== 'POST' || !sameOrigin(req)) return send(403, 'text/plain', 'Forbidden');

    if (url === '/send') {
      if (limited('send:' + ipOf(req), 5, 600e3)) return send(429, 'application/json', JSON.stringify({ error: 'Slow down — try again in a few minutes.' }));
      let j; try { j = JSON.parse(await body(req)); } catch { return send(400, 'application/json', JSON.stringify({ error: 'Bad request.' })); }
      if (j.hp) return send(200, 'application/json', '{"ok":true}'); // bot honeypot: pretend success
      const text = typeof j.text === 'string' ? j.text.trim().slice(0, 1000) : '';
      if (!text) return send(400, 'application/json', JSON.stringify({ error: 'Message is empty.' }));
      await addMsg({ id: crypto.randomUUID(), text, at: Date.now() }); // no IP, no user agent stored
      return send(200, 'application/json', '{"ok":true}');
    }
    if (url === '/login') {
      if (limited('login:' + ipOf(req), 10, 900e3)) return send(429, 'text/plain', 'Too many attempts. Try again later.');
      const pw = new URLSearchParams(await body(req)).get('password') || '';
      if (safeEq(sign('pw:' + pw), sign('pw:' + ADMIN))) return redirect('/inbox', { 'Set-Cookie': cookie(req, makeSession(), 7 * 86400) });
      return html(401, loginPage(true));
    }
    if (url === '/logout') return redirect('/inbox', { 'Set-Cookie': cookie(req, '', 0) });
    if (url === '/delete') {
      if (!authed(req)) return send(401, 'text/plain', 'Log in first');
      const id = new URLSearchParams(await body(req)).get('id');
      await delMsg(id);
      return redirect('/inbox');
    }
    return send(404, 'text/plain', 'Not found');
  } catch (e) { send(500, 'text/plain', 'Server error'); }
});
initStore().then(() => server.listen(PORT, () => console.log('Running on port ' + PORT + (pool ? ' (Postgres storage)' : ' (file storage)'))))
  .catch(e => { console.error('Could not start (database problem?):', e.message); process.exit(1); });

