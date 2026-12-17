import bcrypt from 'bcryptjs';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-lessfun-token'
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS }
  });
}

async function readBody(request) {
  try { return await request.json(); } catch (e) { return {}; }
}

function getToken(request) {
  const auth = request.headers.get('Authorization') || '';
  if (auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim();
  return request.headers.get('x-lessfun-token') || '';
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });

    const url = new URL(request.url);
    const db = env.lessfun_db;

    if (url.pathname === '/health') return new Response('ok', { headers: CORS });

    // POST /auth/signup
    if (url.pathname === '/auth/signup' && request.method === 'POST') {
      const { username, password } = await readBody(request);
      const u = String(username || '').trim();
      const p = String(password || '');
      if (!u || !p) return json({ ok: false, error: 'Missing fields' }, 400);
      const existing = await db.prepare('SELECT username FROM users WHERE username = ?').bind(u).first();
      if (existing) return json({ ok: false, error: 'Username taken' }, 409);
      const hash = bcrypt.hashSync(p, 10);
      await db.prepare('INSERT INTO users (username) VALUES (?)').bind(u).run();
      await db.prepare('INSERT INTO user_secrets (username, password_hash) VALUES (?, ?)').bind(u, hash).run();
      const token = crypto.randomUUID();
      const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      await db.prepare('INSERT INTO sessions (token, username, expires_at) VALUES (?, ?, ?)').bind(token, u, expires).run();
      return json({ ok: true, token, user: { username: u, isAdmin: false, developer: false, adminPowers: '', avatar: '', banned: false } });
    }

    // POST /auth/signin
    if (url.pathname === '/auth/signin' && request.method === 'POST') {
      const { username, password } = await readBody(request);
      const u = String(username || '').trim();
      const p = String(password || '');
      const secret = await db.prepare('SELECT password_hash FROM user_secrets WHERE username = ?').bind(u).first();
      if (!secret || !bcrypt.compareSync(p, secret.password_hash)) {
        return json({ ok: false, error: 'Invalid username or password' }, 401);
      }
      const user = await db.prepare('SELECT username, avatar, banned, is_admin, admin_powers, developer FROM users WHERE username = ?').bind(u).first();
      if (user && user.banned) return json({ ok: false, error: 'Account banned' }, 403);
      const token = crypto.randomUUID();
      const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      await db.prepare('INSERT INTO sessions (token, username, expires_at) VALUES (?, ?, ?)').bind(token, u, expires).run();
      return json({
        ok: true,
        token,
        user: {
          username: u,
          avatar: (user && user.avatar) || '',
          banned: !!(user && user.banned),
          isAdmin: !!(user && user.is_admin),
          adminPowers: (user && user.admin_powers) || '',
          developer: !!(user && user.developer)
        }
      });
    }

    // GET /auth/session
    if (url.pathname === '/auth/session' && request.method === 'GET') {
      const token = getToken(request);
      if (!token) return json({ ok: false, error: 'No token' }, 401);
      const sess = await db.prepare('SELECT username, expires_at FROM sessions WHERE token = ?').bind(token).first();
      if (!sess) return json({ ok: false, error: 'Invalid session' }, 401);
      if (new Date(sess.expires_at) < new Date()) {
        await db.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
        return json({ ok: false, error: 'Session expired' }, 401);
      }
      const user = await db.prepare('SELECT username, avatar, banned, is_admin, admin_powers, developer FROM users WHERE username = ?').bind(sess.username).first();
      if (!user) return json({ ok: false, error: 'User not found' }, 404);
      if (user.banned) return json({ ok: false, error: 'Account banned' }, 403);
      return json({
        ok: true,
        user: {
          username: user.username,
          avatar: user.avatar || '',
          banned: !!user.banned,
          isAdmin: !!user.is_admin,
          adminPowers: user.admin_powers || '',
          developer: !!user.developer
        }
      });
    }

    // POST /scores
    if (url.pathname === '/scores' && request.method === 'POST') {
      const { username, game, score } = await readBody(request);
      if (!username || !game || score === undefined) return json({ ok: false, error: 'Missing fields' }, 400);
      await db.prepare('INSERT INTO scores (username, game, score) VALUES (?, ?, ?)').bind(username, game, score).run();
      return json({ ok: true });
    }

    // GET /scores?game=...&limit=...
    if (url.pathname === '/scores' && request.method === 'GET') {
      const game = url.searchParams.get('game');
      const limit = Math.min(parseInt(url.searchParams.get('limit') || '10', 10) || 10, 100);
      let q = 'SELECT username, score FROM scores';
      const params = [];
      if (game) { q += ' WHERE game = ?'; params.push(game); }
      q += ' ORDER BY score DESC LIMIT ?';
      params.push(limit);
      const stmt = db.prepare(q);
      const res = params.length ? await stmt.bind(...params).all() : await stmt.all();
      return json({ ok: true, data: res.results || [] });
    }

    // GET /wallet?username=...
    if (url.pathname === '/wallet' && request.method === 'GET') {
      const username = url.searchParams.get('username');
      if (!username) return json({ ok: false, error: 'Missing username' }, 400);
      const row = await db.prepare('SELECT data FROM wallets WHERE username = ?').bind(username).first();
      if (!row) return json({ ok: true, data: null });
      try { return json({ ok: true, data: JSON.parse(row.data) }); } catch (e) { return json({ ok: true, data: null }); }
    }

    // POST /wallet { username, data }
    if (url.pathname === '/wallet' && request.method === 'POST') {
      const { username, data } = await readBody(request);
      if (!username || data === undefined) return json({ ok: false, error: 'Missing fields' }, 400);
      await db.prepare('INSERT INTO wallets (username, data, updated_at) VALUES (?, ?, datetime("now")) ON CONFLICT(username) DO UPDATE SET data=excluded.data, updated_at=datetime("now")').bind(username, JSON.stringify(data)).run();
      return json({ ok: true });
    }

    // POST /auth/logout
    if (url.pathname === '/auth/logout' && request.method === 'POST') {
      const token = getToken(request);
      if (token) await db.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
      return json({ ok: true });
    }

    return json({ ok: false, error: 'Not found' }, 404);
  }
};
