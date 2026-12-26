// The small map on the home page, same design as the one on alarmeringenp2000.nl:
// dark map, pins in the service colour, firefighting and rescue aircraft that
// are in the air. Small it is only a picture; a click opens it full screen.
// Incidents come from home.js (/v1/map); aircraft from /v1/map/aircraft, which
// does not make the server ask for positions more often.
// Icons: Material Design Icons (Apache 2.0).
(function () {
  'use strict';
  const box = document.getElementById('minikaart');
  if (!box) return;
  const el = box.querySelector('.mk-kaart');
  const pill = box.querySelector('.mk-pil');
  const openButton = box.querySelector('.mk-open');
  const closeButton = box.querySelector('.mk-sluit');
  const Feed = window.HomeFeed;
  const LIB = box.dataset.lib;
  const HOME = [[137.5, -39.4], [154, -25.5]];
  const SMALL = { top: 46, bottom: 20, left: 16, right: 16 };
  const LARGE = { top: 70, bottom: 130, left: 40, right: 40 };
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const COLOUR = { fire: '#e8231a', planned: '#e8231a', rescue: '#2f6fde', storm: '#12897a', hazmat: '#7c4dbe', other: '#74777f' };
  const ICON = {
    'fire': 'M17.66 11.2C17.43 10.9 17.15 10.64 16.89 10.38C16.22 9.78 15.46 9.35 14.82 8.72C13.33 7.26 13 4.85 13.95 3C13 3.23 12.17 3.75 11.46 4.32C8.87 6.4 7.85 10.07 9.07 13.22C9.11 13.32 9.15 13.42 9.15 13.55C9.15 13.77 9 13.97 8.8 14.05C8.57 14.15 8.33 14.09 8.14 13.93C8.08 13.88 8.04 13.83 8 13.76C6.87 12.33 6.69 10.28 7.45 8.64C5.78 10 4.87 12.3 5 14.47C5.06 14.97 5.12 15.47 5.29 15.97C5.43 16.57 5.7 17.17 6 17.7C7.08 19.43 8.95 20.67 10.96 20.92C13.1 21.19 15.39 20.8 17.03 19.32C18.86 17.66 19.5 15 18.56 12.72L18.43 12.46C18.22 12 17.66 11.2 17.66 11.2M14.5 17.5C14.22 17.74 13.76 18 13.4 18.1C12.28 18.5 11.16 17.94 10.5 17.28C11.69 17 12.4 16.12 12.61 15.23C12.78 14.43 12.46 13.77 12.33 13C12.21 12.26 12.23 11.63 12.5 10.94C12.69 11.32 12.89 11.7 13.13 12C13.9 13 15.11 13.44 15.37 14.8C15.41 14.94 15.43 15.08 15.43 15.23C15.46 16.05 15.1 16.95 14.5 17.5H14.5Z',
    'planned': 'M10,21V18H3L8,13H5L10,8H7L12,3L17,8H14L19,13H16L21,18H14V21H10Z',
    'rescue': 'M5,11L6.5,6.5H17.5L19,11M17.5,16A1.5,1.5 0 0,1 16,14.5A1.5,1.5 0 0,1 17.5,13A1.5,1.5 0 0,1 19,14.5A1.5,1.5 0 0,1 17.5,16M6.5,16A1.5,1.5 0 0,1 5,14.5A1.5,1.5 0 0,1 6.5,13A1.5,1.5 0 0,1 8,14.5A1.5,1.5 0 0,1 6.5,16M18.92,6C18.72,5.42 18.16,5 17.5,5H6.5C5.84,5 5.28,5.42 5.08,6L3,12V20A1,1 0 0,0 4,21H5A1,1 0 0,0 6,20V19H18V20A1,1 0 0,0 19,21H20A1,1 0 0,0 21,20V12L18.92,6Z',
    'storm': 'M4.5,13.59C5,13.87 5.14,14.5 4.87,14.96C4.59,15.44 4,15.6 3.5,15.33V15.33C2,14.47 1,12.85 1,11A5,5 0 0,1 6,6C7,3.65 9.3,2 12,2C15.43,2 18.24,4.66 18.5,8.03L19,8A4,4 0 0,1 23,12A4,4 0 0,1 19,16A1,1 0 0,1 18,15A1,1 0 0,1 19,14A2,2 0 0,0 21,12A2,2 0 0,0 19,10H17V9A5,5 0 0,0 12,4C9.5,4 7.45,5.82 7.06,8.19C6.73,8.07 6.37,8 6,8A3,3 0 0,0 3,11C3,12.11 3.6,13.08 4.5,13.6V13.59M9.5,11H12.5L10.5,15H12.5L8.75,22L9.5,17H7L9.5,11M17.5,18.67C17.5,19.96 16.5,21 15.25,21C14,21 13,19.96 13,18.67C13,17.12 15.25,14.5 15.25,14.5C15.25,14.5 17.5,17.12 17.5,18.67Z',
    'hazmat': 'M23,16.06C23,16.29 23,16.5 22.96,16.7C22.78,14.14 20.64,12.11 18,12.11C17.63,12.11 17.27,12.16 16.92,12.23C16.96,12.5 17,12.73 17,13C17,15.35 15.31,17.32 13.07,17.81C13.42,20.05 15.31,21.79 17.65,21.96C17.43,22 17.22,22 17,22C14.92,22 13.07,20.94 12,19.34C10.93,20.94 9.09,22 7,22C6.78,22 6.57,22 6.35,21.96C8.69,21.79 10.57,20.06 10.93,17.81C8.68,17.32 7,15.35 7,13C7,12.73 7.04,12.5 7.07,12.23C6.73,12.16 6.37,12.11 6,12.11C3.36,12.11 1.22,14.14 1.03,16.7C1,16.5 1,16.29 1,16.06C1,12.85 3.59,10.24 6.81,10.14C6.3,9.27 6,8.25 6,7.17C6,4.94 7.23,3 9.06,2C7.81,2.9 7,4.34 7,6C7,7.35 7.56,8.59 8.47,9.5C9.38,8.59 10.62,8.04 12,8.04C13.37,8.04 14.62,8.59 15.5,9.5C16.43,8.59 17,7.35 17,6C17,4.34 16.18,2.9 14.94,2C16.77,3 18,4.94 18,7.17C18,8.25 17.7,9.27 17.19,10.14C20.42,10.24 23,12.85 23,16.06M9.27,10.11C10.05,10.62 11,10.92 12,10.92C13,10.92 13.95,10.62 14.73,10.11C14,9.45 13.06,9.03 12,9.03C10.94,9.03 10,9.45 9.27,10.11M12,14.47C12.82,14.47 13.5,13.8 13.5,13A1.5,1.5 0 0,0 12,11.5A1.5,1.5 0 0,0 10.5,13C10.5,13.8 11.17,14.47 12,14.47M10.97,16.79C10.87,14.9 9.71,13.29 8.05,12.55C8.03,12.7 8,12.84 8,13C8,14.82 9.27,16.34 10.97,16.79M15.96,12.55C14.29,13.29 13.12,14.9 13,16.79C14.73,16.34 16,14.82 16,13C16,12.84 15.97,12.7 15.96,12.55Z',
    'other': 'M11,15H13V17H11V15M11,7H13V13H11V7M12,2C6.47,2 2,6.5 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2M12,20A8,8 0 0,1 4,12A8,8 0 0,1 12,4A8,8 0 0,1 20,12A8,8 0 0,1 12,20Z'
  };
  const AIR = {
    heli: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h17M11.5 5v3.2M15 13h6M20.5 11v4M7 19.5h8" stroke="#fff" stroke-width="2" stroke-linecap="round" fill="none"/><ellipse cx="10.5" cy="13" rx="5.2" ry="4.2" fill="#fff"/></svg>',
    plane: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c.8 0 1.3.7 1.3 1.6V9l7.7 4.6v2l-7.7-2.4V18l2.2 1.7V21L12 20l-3.500 1v-1.300l2.200-1.700v-4.800L3 15.600v-2L10.700 9V3.600C10.700 2.700 11.200 2 12 2z" fill="#fff"/></svg>',
  };
  let map = null;
  let started = false;
  let ready = false;
  let rebuilt = 0;
  let aircraft = [];
  let frame = null;
  let airTimer = null;

  const large = () => box.classList.contains('is-groot');

  function library(done) {
    if (window.maplibregl) return done();
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = LIB + '.css';
    css.integrity = box.dataset.cssSri;
    css.crossOrigin = 'anonymous';
    document.head.appendChild(css);
    const js = document.createElement('script');
    js.src = LIB + '.js';
    js.integrity = box.dataset.jsSri;
    js.crossOrigin = 'anonymous';
    js.onload = done;
    js.onerror = failed;
    document.head.appendChild(js);
  }
  function failed() {
    box.classList.add('is-klaar');
    pill.textContent = 'The map could not load';
  }
  function paint(m) {
    for (const l of m.getStyle().layers || []) {
      try {
        if (l.type === 'background') m.setPaintProperty(l.id, 'background-color', '#27352f');
        else if (l.id.startsWith('water') && l.type === 'fill') m.setPaintProperty(l.id, 'fill-color', '#16204a');
        else if (l.id === 'waterway') m.setPaintProperty(l.id, 'line-color', '#16204a');
        else if (/landcover|landuse|park/.test(l.id) && l.type === 'fill') m.setPaintProperty(l.id, 'fill-color', '#2d3d35');
        else if (l.id === 'building') m.setPaintProperty(l.id, 'fill-color', '#263129');
        else if (/boundary/.test(l.id) && l.type === 'line') m.setPaintProperty(l.id, 'line-color', '#8e8aa8');
        else if (/^(highway|road|railway|tunnel|bridge|aeroway)/.test(l.id) && l.type === 'line') m.setPaintProperty(l.id, 'line-opacity', 0.25);
      } catch { /* layer without this property */ }
    }
  }
  function pin(cat, big) {
    const size = big ? 36 : 28;
    const h = size + 9;
    const icon = size * 0.56;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${h}" viewBox="0 0 ${size} ${h}"><path d="M${size / 2 - 5} ${size - 1.5}h10l-5 7z" fill="#fff"/><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2 - 1.25}" fill="${COLOUR[cat]}" stroke="#fff" stroke-width="2.5"/><g transform="translate(${(size - icon) / 2} ${(size - icon) / 2}) scale(${icon / 24})"><path d="${ICON[cat]}" fill="#fff"/></g></svg>`;
  }
  function images(m) {
    const all = [];
    for (const cat of Object.keys(COLOUR))
      for (const big of [false, true])
        all.push(new Promise((done) => {
          const img = new Image();
          img.onload = () => {
            const c = document.createElement('canvas');
            c.width = img.width * 2;
            c.height = img.height * 2;
            const ctx = c.getContext('2d');
            ctx.drawImage(img, 0, 0, c.width, c.height);
            try { m.addImage(cat + (big ? '-big' : ''), ctx.getImageData(0, 0, c.width, c.height), { pixelRatio: 2 }); } catch { /* map gone */ }
            done();
          };
          img.onerror = done;
          img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(pin(cat, big));
        }));
    return Promise.all(all);
  }
  function layers(m) {
    m.addSource('incidents', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
      cluster: true,
      clusterRadius: 16,
      clusterMaxZoom: 11,
      clusterProperties: { fire: ['+', ['get', 'fire']], storm: ['+', ['get', 'storm']] },
    });
    m.addLayer({ id: 'clusters', type: 'circle', source: 'incidents', filter: ['has', 'point_count'], paint: {
      'circle-color': '#17191d',
      'circle-radius': ['step', ['get', 'point_count'], 13, 5, 15, 15, 18],
      'circle-stroke-width': 3,
      'circle-stroke-color': ['case',
        ['>=', ['get', 'fire'], ['/', ['get', 'point_count'], 2]], COLOUR.fire,
        ['>=', ['get', 'storm'], ['/', ['get', 'point_count'], 2]], COLOUR.storm,
        COLOUR.rescue],
    } });
    m.addLayer({ id: 'cluster-count', type: 'symbol', source: 'incidents', filter: ['has', 'point_count'],
      layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 13, 'text-font': ['Noto Sans Regular'], 'text-allow-overlap': true },
      paint: { 'text-color': '#ffffff' } });
    m.addLayer({ id: 'pins', type: 'symbol', source: 'incidents', filter: ['!', ['has', 'point_count']],
      layout: { 'icon-image': ['get', 'image'], 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'icon-ignore-placement': true,
        'icon-size': ['interpolate', ['linear'], ['zoom'], 4, 0.65, 8, 0.85, 11, 1], 'symbol-sort-key': ['get', 't'] } });
  }
  function draw(moved) {
    const data = window.HomeRows;
    if (!map || !ready || !data) return;
    const rows = Feed.pick(data.rows, data.filter).filter((r) => r[10] === 1);
    map.getSource('incidents').setData({
      type: 'FeatureCollection',
      features: rows.map((r) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [r[3], r[2]] },
        properties: {
          html: Feed.rowHtml(r),
          image: r[4] + (r[9] ? '-big' : ''),
          fire: r[4] === 'fire' || r[4] === 'planned' ? 1 : 0,
          storm: r[4] === 'storm' ? 1 : 0,
          t: Math.round(Date.parse(r[11]) / 60000),
        },
      })),
    });
    const f = data.filter;
    pill.textContent = `Active now · ${rows.length || 'no'} ${rows.length === 1 ? 'incident' : 'incidents'}` +
      (f.spot ? ` · within ${Feed.RADIUS_KM} km` : '');
    frame = null;
    if (f.spot) {
      const a = Feed.RADIUS_KM / 111;
      const o = a / Math.cos((f.spot.lat * Math.PI) / 180);
      frame = [[f.spot.lon - o, f.spot.lat - a], [f.spot.lon + o, f.spot.lat + a]];
    } else if (f.place.trim().length >= 2 && rows.length) {
      const lon = rows.map((r) => r[3]);
      const lat = rows.map((r) => r[2]);
      frame = [[Math.min(...lon), Math.min(...lat)], [Math.max(...lon), Math.max(...lat)]];
    }
    if (moved) fit(700);
  }
  function fit(ms) {
    if (map) map.fitBounds(frame || HOME, { padding: large() ? LARGE : SMALL, maxZoom: 11, duration: calm ? 0 : ms });
  }
  async function loadAircraft() {
    try {
      const res = await fetch('/v1/map/aircraft');
      if (!res.ok || !map) return;
      const d = await res.json();
      aircraft.forEach((x) => x.remove());
      aircraft = (d.aircraft || []).map((a) => {
        const dot = document.createElement('div');
        const turn = a.rotor || a.track == null ? '' : ` style="transform:rotate(${Math.round(a.track)}deg)"`;
        dot.innerHTML = `<span class="mk-bol" style="background:${a.role === 'rescue' ? '#d99a12' : '#e85a16'}"><span class="mk-icoon"${turn}>${a.rotor ? AIR.heli : AIR.plane}</span></span>`;
        dot.title = a.name || '';
        return new window.maplibregl.Marker({ element: dot }).setLngLat([a.lon, a.lat]).addTo(map);
      });
      if (d.attribution) box.querySelector('.mk-bron-lucht').textContent = d.attribution + ' ';
    } catch { /* the incidents still show */ }
  }
  function clicks(m) {
    m.on('click', 'clusters', (e) => {
      if (!large()) return;
      const f = e.features[0];
      m.getSource('incidents').getClusterExpansionZoom(f.properties.cluster_id).then((z) =>
        m.easeTo({ center: f.geometry.coordinates, zoom: z + 0.3, duration: calm ? 0 : 600 }));
    });
    m.on('click', 'pins', (e) => {
      if (!large()) return;
      new window.maplibregl.Popup({ offset: 10, closeButton: false, className: 'mk-popup' })
        .setLngLat(e.features[0].geometry.coordinates)
        .setHTML(`<ul class="live-list">${e.features[0].properties.html}</ul><a class="mk-alert" href="/app?from=pin" rel="nofollow">Get alerts for this area</a>`) // escaped by home-feed.js
        .addTo(m);
    });
    for (const id of ['clusters', 'pins']) {
      m.on('mouseenter', id, () => { if (large()) m.getCanvas().style.cursor = 'pointer'; });
      m.on('mouseleave', id, () => { m.getCanvas().style.cursor = ''; });
    }
  }
  function interactive(on) {
    if (!map) return;
    for (const h of ['dragPan', 'scrollZoom', 'doubleClickZoom', 'touchZoomRotate', 'keyboard', 'boxZoom'])
      map[h]?.[on ? 'enable' : 'disable']();
  }
  // A browser can throw the drawing context away (seen on Windows): build again.
  function lost() {
    try {
      const c = map && map.getCanvas();
      const gl = c && (c.getContext('webgl2') || c.getContext('webgl'));
      return !!gl && gl.isContextLost();
    } catch { return false; }
  }
  function rebuild() {
    if (!map || !lost() || rebuilt >= 5) return;
    rebuilt++;
    clearInterval(airTimer);
    aircraft = [];
    const old = map;
    map = null;
    ready = started = false;
    try { old.remove(); } catch { /* gone */ }
    box.classList.remove('is-klaar');
    start();
  }
  function start() {
    if (started) return;
    started = true;
    library(() => {
      let m;
      try {
        m = new window.maplibregl.Map({
          container: el, style: 'https://tiles.openfreemap.org/styles/dark', bounds: HOME,
          fitBoundsOptions: { padding: SMALL }, attributionControl: false, dragRotate: false,
          pitchWithRotate: false, fadeDuration: calm ? 0 : 300,
        });
      } catch { return failed(); }
      map = m;
      interactive(large());
      m.touchZoomRotate.disableRotation();
      m.on('webglcontextlost', () => setTimeout(rebuild, 1000));
      new ResizeObserver(() => { if (map === m) m.resize(); }).observe(el);
      m.on('load', async () => {
        paint(m);
        await images(m);
        if (map !== m) return;
        layers(m);
        clicks(m);
        ready = true;
        draw(false);
        void loadAircraft();
        const idle = new Promise((done) => { m.once('idle', done); setTimeout(done, 8000); });
        await idle;
        box.classList.add('is-klaar');
        if (frame) fit(1200);
        airTimer = setInterval(() => { if (!document.hidden) void loadAircraft(); }, 20000);
      });
    });
  }
  let before = null;
  function open() {
    if (!map || large()) return;
    before = document.activeElement;
    box.classList.add('is-groot');
    document.documentElement.classList.add('mk-open-pagina');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    interactive(true);
    setTimeout(() => { map.resize(); fit(900); });
    closeButton.focus();
  }
  function close() {
    if (!large()) return;
    box.classList.remove('is-groot');
    document.documentElement.classList.remove('mk-open-pagina');
    box.removeAttribute('role');
    box.removeAttribute('aria-modal');
    interactive(false);
    document.querySelectorAll('.mk-popup').forEach((p) => p.remove());
    setTimeout(() => { map.resize(); fit(600); });
    before?.focus?.();
  }
  openButton.addEventListener('click', open);
  closeButton.addEventListener('click', close);
  // A phone goes straight to its store, a computer to both stores on this page.
  const appLink = box.querySelector('.mk-app a');
  if (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent)) appLink.href = '/app?from=map';
  appLink.addEventListener('click', close);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  document.addEventListener('home:rows', (e) => draw(e.detail.moved));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) rebuild(); });
  let scrolled;
  addEventListener('scroll', () => { clearTimeout(scrolled); scrolled = setTimeout(rebuild, 300); }, { passive: true });

  // On a phone: list or map.
  const views = [...document.querySelectorAll('.weergave-knop')];
  const grid = document.querySelector('.online-grid');
  views.forEach((b) => b.addEventListener('click', () => {
    const onMap = b.dataset.view === 'map';
    views.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    grid.classList.toggle('toon-kaart', onMap);
    if (onMap) { start(); setTimeout(() => { if (map) { map.resize(); fit(0); } }); }
  }));
  const seen = new IntersectionObserver((items) => {
    if (items.some((i) => i.isIntersecting)) { seen.disconnect(); start(); }
  }, { rootMargin: '200px' });
  seen.observe(box);
})();
