import { page, esc, appCta, STATES, dateTime } from './site-layout.mjs';
import { credits, sourceInfo } from './site-data.mjs';
import { mapHead, mapScript } from './site-map.mjs';

export function incidentView(store, id) {
  if (!store.history || !id || id.length > 160) return null;
  const db = store.db;
  const row = db.prepare('SELECT * FROM history WHERE id=? AND private=0').get(id);
  if (!row) return null;
  const events = db.prepare(`SELECT at,status,level,resources,listed,0 AS resourceOnly FROM history_events WHERE id=?
    UNION ALL SELECT at,NULL,NULL,resources,1,1 FROM resource_samples WHERE id=?
    ORDER BY at DESC LIMIT 100`).all(id,id).reverse();
  const timeline = events.map((e, i) => {
    const details = [...new Set([e.level,e.status].filter(Boolean))];
    // A zero from the agency can coexist with Responding. Preserve it in
    // history, but avoid implying that nobody is responding.
    if (e.resources > 0) details.push(e.resources + (e.resources === 1 ? ' resource reported' : ' resources reported'));
    if (e.resourceOnly && e.resources === 0) details.push('Resource count reported as zero.');
    return { at:e.at, soort: !e.listed ? 'afsluiting' : e.resourceOnly ? 'opschaling' : e.at === (row.created || row.first_seen) ? 'alarmering' : 'opschaling',
      kop: !e.listed ? 'No longer listed' : e.resourceOnly ? 'Resource update' : e.level || (i === 0 ? 'First recorded report' : 'Status update'),
      tekst: !e.listed ? 'Removed from the current agency list.' : details.join(' · ') || row.title };
  });
  return {row,timeline};
}

export function incidentPage(store, path, data) {
  const {row:r,timeline} = data;
  const state = STATES[r.region];
  const tz = state?.tz || 'Australia/Brisbane';
  const info = state ? sourceInfo(store,r.region) : null;
  const point = Number.isFinite(r.lat) && Number.isFinite(r.lon);
  const title = [r.title,r.location].filter(Boolean).join(' · ');
  const status = r.listed ? [r.level,r.status].filter(Boolean).join(' · ') || 'Listed' : 'No longer listed';
  const source = r.agency || state?.official || r.region.toUpperCase();
  return page({path,title,description:status+' · '+source+' · Last seen '+r.last_seen,robots:'noindex,follow',
    credits:state ? credits(store,[r.region]) : [],head:point ? mapHead : '',
    attribution:point ? 'OpenFreeMap © OpenMapTiles, data © OpenStreetMap contributors.' : '',
    body:`<h1 class="page">${esc(title)}</h1><p class="lead">${esc(status)}</p>
    <p>${esc(source)} · Last seen ${esc(dateTime(r.last_seen,tz))} (${esc(tz)})</p>
    <p class="note">Reports can be delayed. Check <a href="${esc(info?.adviceUrl || '/sources')}">official advice</a> for current warnings. In an emergency call 000.</p>
    ${point ? `<div id="incident-map" data-title="${esc(title)}" data-status="${esc(status)}" data-source="${esc(source)}" data-time="${esc(r.last_seen)}" data-lat="${r.lat}" data-lon="${r.lon}" style="height:310px;border-radius:20px;overflow:hidden">Approximate location</div><p>Approximate location only. The pin does not show the warning boundary.</p><button id="save-card" class="btn" hidden>Save incident card</button> <button id="share-card" class="btn" hidden>Share incident card</button><p id="card-error" role="status"></p>${mapScript}<script src="/assets/incident.js" defer></script>` : ''}
    <h2>Latest changes</h2>${timeline.slice(-12).reverse().map(e => `<p><b>${esc(dateTime(e.at,tz))}</b> · ${esc(e.tekst)}</p>`).join('')}${appCta()}`});
}
