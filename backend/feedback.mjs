// Feature ideas and feedback from the app (17-12-2026, wish Chris: ask
// people what they miss). The app sends one short text; nothing else about
// the person: no device id, no install token, no position, no IP address.
//
//  - POST /v1/feedback          { text, kind?, app?, platform? }
//  - GET  /v1/admin/feedback    the latest messages, only with the header
//                               x-feedback-key equal to FEEDBACK_READ_KEY
//                               (set by the owner in Railway; without it the
//                               address does not exist).
//
// Every message is also logged as one JSON line, so it can be read in the
// Railway logs before a key exists.
//
// Abuse: at most 5 messages an hour per address (kept in memory only, never
// stored) and 300 a day in total; longer texts are refused, not cut.
import { createHash, timingSafeEqual } from 'node:crypto';

export const FEEDBACK_MIN = 3;
export const FEEDBACK_MAX = 1000;
const PER_HOUR = 5;
const PER_DAY = 300;
const HOUR = 3600_000;
const KINDS = new Set(['feature', 'feedback']);

const clean = (v, max) =>
  String(v ?? '')
    // Control characters out, but keep the line breaks someone typed.
    .split('')
    .map((c) => {
      const n = c.charCodeAt(0);
      return n === 10 || (n >= 32 && n !== 127) ? c : ' ';
    })
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);

export class FeedbackBox {
  constructor(db, { now = () => Date.now(), env = process.env, log = console.log } = {}) {
    this.db = db;
    this.now = now;
    this.env = env;
    this.log = log;
    this.hits = new Map();
    db.exec(`CREATE TABLE IF NOT EXISTS feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created TEXT NOT NULL,
      kind TEXT NOT NULL,
      text TEXT NOT NULL,
      app TEXT,
      platform TEXT)`);
    this.q = {
      add: db.prepare('INSERT INTO feedback(created, kind, text, app, platform) VALUES(?,?,?,?,?)'),
      since: db.prepare('SELECT COUNT(*) AS n FROM feedback WHERE created>=?'),
      list: db.prepare('SELECT id, created, kind, text, app, platform FROM feedback ORDER BY id DESC LIMIT ?'),
      count: db.prepare('SELECT COUNT(*) AS n FROM feedback'),
    };
  }

  /** The address only as a short hash, and only in memory. */
  #tooMany(address) {
    const now = this.now();
    const key = createHash('sha256').update(String(address || '?')).digest('hex').slice(0, 16);
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < HOUR);
    if (recent.length >= PER_HOUR) {
      this.hits.set(key, recent);
      return true;
    }
    recent.push(now);
    this.hits.set(key, recent);
    if (this.hits.size > 5000) {
      for (const [k, v] of this.hits) if (!v.some((t) => now - t < HOUR)) this.hits.delete(k);
    }
    return false;
  }

  /**
   * Stores one message. Returns { ok: true } or { error, status } for the
   * answer to the app; never throws on bad input.
   */
  add(body, address) {
    const text = clean(body?.text, FEEDBACK_MAX + 1);
    if (text.length < FEEDBACK_MIN) return { status: 400, error: 'Message too short' };
    if (text.length > FEEDBACK_MAX) return { status: 400, error: 'Message too long' };
    const kind = KINDS.has(body?.kind) ? body.kind : 'feature';
    const app = clean(body?.app, 40) || null;
    const platform = body?.platform === 'ios' || body?.platform === 'android' ? body.platform : null;
    if (this.#tooMany(address)) return { status: 429, error: 'Too many messages, try again later' };
    const now = new Date(this.now());
    const dayAgo = new Date(this.now() - 24 * HOUR).toISOString();
    if (this.q.since.get(dayAgo).n >= PER_DAY) return { status: 429, error: 'Too many messages, try again later' };
    this.q.add.run(now.toISOString(), kind, text, app, platform);
    this.log(JSON.stringify({ feedback: kind, app, platform, text }));
    return { ok: true };
  }

  /** Is this the owner's key? False when no key is set (then: no address). */
  keyOk(given) {
    const key = String(this.env.FEEDBACK_READ_KEY ?? '');
    if (key.length < 16) return false;
    const a = Buffer.from(String(given ?? ''));
    const b = Buffer.from(key);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  readable() {
    return String(this.env.FEEDBACK_READ_KEY ?? '').length >= 16;
  }

  list(limit = 200) {
    return { total: this.q.count.get().n, items: this.q.list.all(Math.min(500, Math.max(1, limit))) };
  }
}
