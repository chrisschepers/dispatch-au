const field = document.querySelector('#town');
const results = document.querySelector('#town-list');
const feedback = document.querySelector('#town-status');
let archive;
const normalise = text => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
async function findTowns() {
  results.replaceChildren();
  feedback.textContent = '';
  const query = normalise(field.value);
  if (query.length < 2) return;
  feedback.textContent = 'Searching…';
  try {
    archive ??= fetch('/v1/archive-places').then(async response => {
      if (!response.ok) throw Error();
      const data = await response.json();
      return data.map(([name,state,slug]) => ({ name,state,slug,key:normalise(name) }));
    });
    const data = await archive;
    if (normalise(field.value) !== query) return;
    const matches = data.filter(x => x.key.startsWith(query)).sort((a,b) => a.key.length-b.key.length || a.key.localeCompare(b.key)).slice(0,6);
    feedback.textContent = matches.length ? 'Select a location' : 'No match in the last 90 days. Try a nearby town or browse by state.';
    for (const {name,state,slug} of matches) {
      const link = document.createElement('a');
      link.href = '/incidents/' + encodeURIComponent(state) + '/' + encodeURIComponent(slug);
      link.textContent = name + ', ' + state.toUpperCase();
      results.append(link);
    }
  } catch {
    archive = undefined;
    if (normalise(field.value) === query) feedback.textContent = 'Search unavailable. Browse by state below.';
  }
}
field.addEventListener('input', () => { void findTowns(); });
field.addEventListener('keydown', event => {
  if (event.key === 'Enter' && results.childElementCount === 1) results.firstElementChild.click();
});
field.parentElement.hidden = false;
