// Home page: filter and refresh the incident list, the tabs of the app tour.
// The page works without this script; the rows come from /v1/map, which the
// small map (home-map.js) uses as well, so one request serves both.
(function () {
  'use strict';
  const Feed = window.HomeFeed;
  const $ = (id) => document.getElementById(id);
  const list = $('live-list');
  const status = $('live-status');
  const buttons = [...document.querySelectorAll('.filter-diensten .filter-knop')];
  const place = $('feed-place');
  const spotButton = $('feed-spot');
  const spotStatus = $('feed-spot-status');
  const filter = { service: '', place: '', spot: null };
  let rows = null;

  function show(moved) {
    if (!rows || !Feed) return;
    const html = Feed.listHtml(rows, filter);
    if (html) list.innerHTML = html;
    else {
      const li = document.createElement('li');
      li.className = 'live-placeholder';
      li.textContent = 'No reports with this filter in the last 24 hours.';
      list.replaceChildren(li);
    }
    window.HomeRows = { rows, filter: { ...filter } };
    document.dispatchEvent(new CustomEvent('home:rows', { detail: { moved: !!moved } }));
  }
  async function refresh() {
    if (document.hidden) return;
    try {
      const res = await fetch('/v1/map?hours=24', { signal: AbortSignal.timeout(12000) });
      if (!res.ok) throw new Error(String(res.status));
      rows = (await res.json()).incidents || [];
      show(false);
      status.textContent =
        'Updated ' + new Date().toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });
      status.classList.add('is-live');
    } catch {
      status.textContent = 'Could not refresh. Trying again in a minute.';
      status.classList.remove('is-live');
    }
  }
  function endSpot() {
    filter.spot = null;
    spotButton.setAttribute('aria-pressed', 'false');
    spotStatus.hidden = true;
  }
  buttons.forEach((b) =>
    b.addEventListener('click', () => {
      filter.service = b.dataset.service;
      buttons.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      show(true);
    }),
  );
  let wait;
  place.addEventListener('input', () => {
    clearTimeout(wait);
    wait = setTimeout(() => {
      if (place.value) endSpot();
      filter.place = place.value;
      show(true);
    }, 250);
  });
  $('feed-filter').addEventListener('submit', (e) => e.preventDefault());
  if (navigator.geolocation) {
    spotButton.hidden = false;
    spotButton.addEventListener('click', () => {
      if (filter.spot) {
        endSpot();
        return show(true);
      }
      spotButton.setAttribute('aria-busy', 'true');
      navigator.geolocation.getCurrentPosition(
        (p) => {
          spotButton.removeAttribute('aria-busy');
          spotButton.setAttribute('aria-pressed', 'true');
          place.value = filter.place = '';
          // Stays in this browser: the filter runs on the rows we already have.
          filter.spot = { lat: p.coords.latitude, lon: p.coords.longitude };
          spotStatus.textContent = `Within ${Feed.RADIUS_KM} km of you. Your location stays in your browser.`;
          spotStatus.hidden = false;
          show(true);
        },
        () => {
          spotButton.removeAttribute('aria-busy');
          spotStatus.textContent = 'Your browser did not share a location. Type a suburb or town instead.';
          spotStatus.hidden = false;
        },
        { maximumAge: 300000, timeout: 10000 },
      );
    });
  }
  void refresh();
  setInterval(refresh, 60000);
  setInterval(() => {
    document.querySelectorAll('[data-ago]').forEach((el) => { el.textContent = Feed.ago(el.dataset.ago); });
  }, 30000);
  document.addEventListener('visibilitychange', () => void refresh());

  // The app bar on phones waits until the store buttons are out of view.
  const bar = document.querySelector('.app-bar');
  const stores = new Set();
  const inView = new IntersectionObserver((items) => {
    for (const i of items) stores[i.isIntersecting ? 'add' : 'delete'](i.target);
    bar.classList.toggle('is-hidden', stores.size > 0);
  });
  if (bar) document.querySelectorAll('.download-row').forEach((row) => inView.observe(row));

  const tabs = [...document.querySelectorAll('.feature-tabs [role=tab]')];
  function select(tab, focus) {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      $(t.getAttribute('aria-controls')).hidden = !on;
    });
    if (focus) tab.focus({ preventScroll: true });
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => select(tab));
    tab.addEventListener('keydown', (e) => {
      const to = {
        ArrowRight: (i + 1) % tabs.length,
        ArrowLeft: (i + tabs.length - 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1,
      }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      select(tabs[to], true);
    });
  });
})();
