// emergenciesnearme.online/app: one address that opens the right store, for the
// app buttons of the website (wish of Chris, 26-12-2026) and for links
// elsewhere. A phone goes straight to its store, anything else to the
// download section of the home page, which shows both.
//
// It counts taps per day, button and store. Nothing about the visitor is kept.
import { APP_STORE, PLAY_STORE } from './site-layout.mjs';
import { melbourneDay, shiftDay } from './dashboard.mjs';

/** Where a tap can come from; anything else counts as "link". */
export const APP_SOURCES = ['bar', 'pin', 'map', 'link'];
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|curl|wget|python/i;

export function appTarget(userAgent, from) {
  const ua = String(userAgent ?? '');
  const source = APP_SOURCES.includes(from) ? from : 'link';
  if (/iPhone|iPad|iPod/.test(ua))
    return { store: 'ios', source, url: APP_STORE };
  if (/Android/i.test(ua)) {
    // Google Play reports this as the campaign of the install.
    const referrer = encodeURIComponent(
      `utm_source=website&utm_medium=${source}`,
    );
    return {
      store: 'android',
      source,
      url: `${PLAY_STORE}&referrer=${referrer}`,
    };
  }
  return { store: 'other', source, url: '/#download' };
}

export class AppClicks {
  constructor(db) {
    this.db = db;
    db.exec(
      `CREATE TABLE IF NOT EXISTS app_clicks(
        day TEXT NOT NULL, source TEXT NOT NULL, store TEXT NOT NULL, n INTEGER NOT NULL,
        PRIMARY KEY(day, source, store)) WITHOUT ROWID`,
    );
  }

  add({ source, store }, userAgent, now = Date.now()) {
    if (!userAgent || BOT.test(userAgent)) return;
    this.db
      .prepare(
        `INSERT INTO app_clicks(day,source,store,n) VALUES (?,?,?,1)
        ON CONFLICT(day,source,store) DO UPDATE SET n=n+1`,
      )
      .run(melbourneDay(now), source, store);
  }

  /** Taps today and in the last 7 days (Melbourne days), per button. */
  stats(now = Date.now()) {
    const today = melbourneDay(now);
    const out = {
      today: 0,
      last7d: 0,
      bySource7d: Object.fromEntries(APP_SOURCES.map((s) => [s, 0])),
    };
    for (const r of this.db
      .prepare('SELECT day, source, n FROM app_clicks WHERE day>=?')
      .all(shiftDay(today, -6))) {
      out.last7d += r.n;
      if (r.day === today) out.today += r.n;
      if (r.source in out.bySource7d) out.bySource7d[r.source] += r.n;
    }
    return out;
  }
}
