import { page, esc, appCta, STATES, dateTime } from './site-layout.mjs';
import { credits, regionsLive } from './site-data.mjs';

export const guides = new Map([
  ['/fires-near-me',['Fires near me in Australia','Find reported fires in your state. Select a map, then use the location button to centre it on your area. A fire report can cover a building, vehicle or vegetation fire.','Fire reports are different from warnings. Open the state agency’s advice to check the affected area and publication time.']],
  ['/bushfires-near-me',['Bushfires near me','Look for bush, grass and vegetation fires on the map. A single pin represents a reported location. It cannot tell you where a fire will spread.','Open the incident in Emergencies Near Me to compare published areas over time when available. Warning boundaries can change independently of the fire.']],
  ['/emergency-helicopter-near-me',['Why is a helicopter flying near me?','Open the aircraft layer in the app and tap a helicopter to check its callsign, role and recent route. A helicopter overhead may be transiting or training.','A flight path cannot confirm the location of a patient or the reason for a flight. Rescue and medical tracks are restricted. Some flights have no public tracking data.']],
  ['/water-bombers-live',['Water bombers live in Australia','Open the aircraft layer to look for tankers and firefighting helicopters. Tap an aircraft to see the available route, then open a nearby fire to see whether the app has associated the flight with it.','Repeated passes can suggest water runs. These are estimates based on flight patterns. A nearby aircraft alone does not confirm a drop.']],
  ['/road-closures-victoria',['Road closures in Victoria','Check the Victorian map for reported crashes and fires. Open the road layer in the app to see available closures and read the reported impact.','For current road access and detours, check the Victorian traffic service before leaving. A missing incident does not mean a road is open.']],
]);

export function guidePage(store,path) {
  const [title,intro,detail]=guides.get(path);
  const road=path==='/road-closures-victoria';
  const regions=road ? ['vic'] : regionsLive(STATES);
  const fire=path==='/fires-near-me' || path==='/bushfires-near-me';
  const reports = fire && store.history ? store.db.prepare(`SELECT id,title,region,location,last_seen FROM history INDEXED BY history_listed
    WHERE listed=1 AND region IN (${regions.map(() => '?').join(',')}) AND private=0 AND category='fire' AND kind='incident'
    AND (?=0 OR lower(title) LIKE '%bush%' OR lower(title) LIKE '%grass%' OR lower(title) LIKE '%vegetation%')
    ORDER BY last_seen DESC LIMIT 10`).all(...regions, path==='/bushfires-near-me'?1:0) : [];
  return page({path,title,description:intro,credits:credits(store,regions),
    body:`<h1 class="page">${esc(title)}</h1><p class="lead">${esc(intro)}</p>
    <p>${esc(detail)}</p>
    <div class="actions"><a class="btn primary" href="${road ? '/map/vic' : '/map'}">Open incident map →</a><a href="/sources">Official warnings</a></div>
    ${road?'<p><a class="btn" href="https://traffic.transport.vic.gov.au/">VicTraffic</a></p>':''}
    ${reports.length?'<h2>Recently listed by agencies</h2>'+reports.map(r=>`<p><a href="/incident?id=${encodeURIComponent(r.id)}">${esc(r.title)} · ${esc(r.location)} (${esc(r.region.toUpperCase())})</a><br>Last seen ${esc(dateTime(r.last_seen, STATES[r.region].tz))}</p>`).join(''):''}
    <h2>Emergency maps</h2><div class="chips">${regions.map(r=>`<a href="/map/${r}">${esc(STATES[r].name)}</a>`).join('')}</div>
    <p>Reports can be incomplete or delayed. Check <a href="/sources">official warnings</a> for your area.</p>
    <h2>Related topics</h2><div class="topics">${Array.from(guides).filter(([url])=>url!==path).map(([url,[label]])=>`<a href="${url}">${esc(label)} ↗</a>`).join('')}</div>
    ${appCta('Get an alert when something happens near you. New subscribers try the yearly plan free for a week.')}`});
}
