import {test} from 'node:test';
import assert from 'node:assert/strict';
import {IncidentStore} from '../store.mjs';
import {incidentView,incidentPage} from '../incident-view.mjs';
const id = 'nsw:incident:123';
await test('resource timeline deduplicates, handles removal and escapes the incident page', () => {
  const store = new IncidentStore();
  try {
    const update = (m,resources,category='fire') => store.ingest('nsw',{
      fetchedAt:'2026-12-17T00:0'+m+':00.000Z',warnings:[],stale:false,
      incidents:resources===null ? [] : [{id,sourceFeed:'nsw',title:'Fire <script>',category,point:[-28.95,152.5],location:'Ewingar',resources,status:'Reported',kind:'incident'}]});
    update(0,2); update(1,3); update(2,3); update(3,0); update(4,null);
    const data=incidentView(store,id);
    assert.equal(data.timeline.length,4);
    assert.equal(data.timeline[2].tekst,'0 resources');
    assert.equal(data.timeline[3].kop,'No longer listed');
    const page=incidentPage(store,'/incident?id=test',data);
    assert.match(page,/incident-map/);
    assert.ok(!page.includes('Fire <script>'));
    update(5,1,'ambulance');
    assert.equal(incidentView(store,id),null);
    assert.equal(incidentView(store,'absent'),null);
  } finally {store.close();}
});

await test('area snapshots only store changed polygons and space out rapid edits',()=>{
  const store=new IncidentStore();
  try {
    for(const [m,x] of [[0,151],[1,152],[16,152],[35,152]]) {
      const geometry={type:'Polygon',coordinates:[[[x,-32],[153,-32],[153,-31],[x,-32]]]};
      store.ingest('nsw',{fetchedAt:'2026-12-17T00:'+String(m).padStart(2,'0')+':00.000Z',warnings:[],stale:false,
        incidents:[{id,geometry,sourceFeed:'nsw',title:'Fire',category:'fire',point:[-32,152],location:'Ewingar',kind:'incident'}]});
    }
    assert.equal(store.db.prepare('select count(*) n from area_samples').get().n,2);
  } finally {store.close();}
});

await test('public endpoints share a map with case-sensitive IDs, separate archive from private calls',async()=>{
  const {createServer}=await import('../server.mjs');
  const store=new IncidentStore();
  const server=createServer(store);
  try {
    const row={id:'nsw:incident:AbC',sourceFeed:'nsw',title:'Bush Fire',category:'fire',point:[-28.95,152.5],location:'Ewingar',kind:'incident',resources:1};
    store.ingest('nsw',{fetchedAt:new Date().toISOString(),warnings:[],stale:false,
      incidents:[row,{...row,id:'nsw:medical',category:'ambulance',title:'Medical'}]});
    await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
    const get=path=>fetch('http://127.0.0.1:'+server.address().port+path);
    const data=await (await get('/v1/timeline?id='+encodeURIComponent(row.id))).json();
    assert.equal(data.timeline.length,1);
    const html=await (await get(data.sharePath)).text();
    assert.match(html,/incident-map/);
    assert.ok(!html.includes('Medical'));
    assert.equal((await get('/v1/timeline?id=nsw:medical')).status,404);
    assert.deepEqual(await (await get('/v1/areas?id=nsw:medical')).json(),[]);
    const places=await (await get('/v1/archive-places')).json();
    assert.equal(places.find(p=>p[2]==='ewingar')[3],1);
    assert.equal((await get('/assets/incident.js')).status,200);
  } finally {server.close();store.close();}
});
