// The incident list on the home page. The server (site-home.mjs) and the
// browser (home.js) build it with this same code, from the rows of /v1/map:
// [id, region, lat, lon, category, title, place, place slug, status, level,
//  listed, time, article path]. Every value is escaped here.
globalThis.HomeFeed = (function () {
  'use strict';
  const STATES = {
    vic: ['VIC', 'Australia/Melbourne'],
    nsw: ['NSW', 'Australia/Sydney'],
    qld: ['QLD', 'Australia/Brisbane'],
    sa: ['SA', 'Australia/Adelaide'],
    act: ['ACT', 'Australia/Sydney'],
  };
  const LABEL = {
    fire: 'Fire',
    planned: 'Planned burn',
    rescue: 'Rescue',
    storm: 'SES',
    hazmat: 'Hazmat',
    other: 'Other',
  };
  const RADIUS_KM = 50;
  const MAX = 10;

  function esc(s) {
    return String(s == null ? '' : s).replace(
      /[&<>"']/g,
      (c) =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  }
  /** Capitals from a feed ("GRASS FIRE") in normal type; short codes stay. */
  function nice(s) {
    const t = String(s || '').trim();
    if (t !== t.toUpperCase() || !/[A-Z]{4,}/.test(t)) return t;
    return t.toLowerCase().replace(/(^|[\s(/-])([a-z])/g, (x) => x.toUpperCase());
  }
  function plain(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  }
  function ago(iso) {
    const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
    if (!Number.isFinite(min)) return '';
    if (min < 1) return 'just now';
    if (min < 60) return min + ' min ago';
    if (min < 48 * 60) return Math.floor(min / 60) + ' h ago';
    return Math.floor(min / 1440) + ' days ago';
  }
  function clock(iso, tz) {
    const d = new Date(iso);
    if (Number.isNaN(+d)) return '';
    return d.toLocaleString('en-AU', {
      timeZone: tz,
      ...(Date.now() - d > 20 * 3600e3 ? { day: 'numeric', month: 'short' } : {}),
      hour: 'numeric',
      minute: '2-digit',
    });
  }
  function km(a, b, c, d) {
    const r = Math.PI / 180;
    const h =
      Math.sin(((c - a) * r) / 2) ** 2 +
      Math.cos(a * r) * Math.cos(c * r) * Math.sin(((d - b) * r) / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(h));
  }
  function levelHtml(level) {
    if (!level) return '';
    const k = /emergency/i.test(level) ? 'e' : /watch/i.test(level) ? 'w' : 'a';
    return `<span class="lvl ${k}">${esc(level)}</span>`;
  }
  function known(r) {
    return !!STATES[r[1]] && !!LABEL[r[4]];
  }
  /** Rows for a filter { service, place, spot }, newest first. */
  function pick(rows, filter) {
    const f = filter || {};
    const q = plain(f.place);
    return rows
      .filter((r) => {
        if (!known(r)) return false;
        if (f.service && (r[4] === 'planned' ? 'fire' : r[4]) !== f.service) return false;
        if (f.spot) return km(f.spot.lat, f.spot.lon, r[2], r[3]) <= RADIUS_KM;
        return q.length < 2 || plain(r[6]).startsWith(q);
      })
      .sort((a, b) => Date.parse(b[11]) - Date.parse(a[11]));
  }
  function rowHtml(r, link) {
    const [short, tz] = STATES[r[1]];
    const over = r[10] !== 1;
    const href = link || r[12] || `/incident?id=${encodeURIComponent(r[0])}`;
    const place = r[7]
      ? `<a href="/incidents/${esc(r[1])}/${esc(r[7])}">${esc(r[6])}</a>, ${short}`
      : r[6]
        ? `${esc(nice(r[6]))}, ${short}`
        : short;
    const status = nice(r[8]);
    return `<li class="melding${over ? ' is-over' : ''}" data-dienst="${esc(r[4])}"><p class="melding-kop"><time datetime="${esc(r[11])}">${esc(clock(r[11], tz))}</time><span class="melding-dienst">${LABEL[r[4]]}</span>${levelHtml(r[9])}<span class="melding-oud" data-ago="${esc(r[11])}">${esc(ago(r[11]))}</span></p><a class="melding-tekst" href="${esc(href)}">${esc(/^other$/i.test(r[5]) ? 'Incident' : nice(r[5]) || LABEL[r[4]])}</a><p class="melding-plek">${place}${status ? ` · ${esc(status)}` : ''}</p></li>`;
  }
  function listHtml(rows, filter) {
    return pick(rows, filter).slice(0, MAX).map((r) => rowHtml(r)).join('');
  }
  return { listHtml, rowHtml, pick, known, ago, esc, nice, clock, STATES, LABEL, RADIUS_KM };
})();
