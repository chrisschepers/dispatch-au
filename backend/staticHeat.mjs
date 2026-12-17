/**
 * Places that are always hot and never a bushfire (17-12-2026, wish Chris):
 * gas flares, steelworks, smelters, landfill gas, burning coal-mine spoil
 * and offshore platforms. The satellite sees them every day, so without this
 * list Gladstone and Karratha would glow red all year round.
 *
 * How the list was made: ten days of VIIRS hotspots from the DEA archive
 * (one a week, 8-10-2026 to 10-12-2026, confidence 50+), counted per square
 * kilometre. A bushfire moves on; a square that is hot on five or more of the
 * ten days, at the same spot, is a fixed source. Added from the 72-hour
 * window of 17-12: Gladstone's port industry and the Port Pirie smelter.
 * The name is what is there, as far as we know; the point is the centre of
 * the detections, not of the site.
 *
 * `km` is the radius in which detections are dropped: the spread of the
 * VIIRS detections plus room for Himawari, whose pixel is about 2 km.
 * Small on purpose: a real fire next to the site still shows once it spreads.
 *
 * Planned burns and stubble burning stay in: they are real fire.
 */
export const STATIC_HEAT = [
  // Western Australia, Pilbara and the North West Shelf
  { name: 'Burrup Peninsula LNG and ammonia (Karratha)', lat: -20.612, lon: 116.768, km: 4 },
  { name: 'Wheatstone LNG (Onslow)', lat: -21.689, lon: 114.999, km: 3 },
  { name: 'Gorgon LNG (Barrow Island)', lat: -20.79, lon: 115.445, km: 3 },
  { name: 'North West Shelf platform', lat: -19.588, lon: 116.447, km: 3 },
  { name: 'North West Shelf platform', lat: -19.582, lon: 116.138, km: 3 },
  { name: 'North West Shelf platform', lat: -19.652, lon: 115.93, km: 3 },
  // Northern Territory, offshore
  { name: 'Barossa gas field (Timor Sea)', lat: -9.82, lon: 130.269, km: 3 },
  // Queensland
  { name: 'Curtis Island LNG (Gladstone)', lat: -23.766, lon: 151.199, km: 4 },
  { name: 'Yarwun alumina refinery (Gladstone)', lat: -23.828, lon: 151.152, km: 3 },
  { name: 'Gladstone port industry', lat: -23.87, lon: 151.29, km: 3 },
  { name: 'Mount Isa smelter', lat: -20.732, lon: 139.476, km: 3 },
  { name: 'Bowen Basin coal mine (Moranbah)', lat: -21.653, lon: 147.983, km: 3 },
  { name: 'Bowen Basin coal mine', lat: -23.302, lon: 148.332, km: 3 },
  { name: 'Surat Basin gas plant', lat: -27.067, lon: 149.423, km: 3 },
  { name: 'Cape York mine site', lat: -13.048, lon: 141.718, km: 3 },
  // New South Wales
  { name: 'Port Kembla steelworks', lat: -34.46, lon: 150.883, km: 3 },
  { name: 'Lucas Heights landfill (Sydney)', lat: -34.046, lon: 150.973, km: 3 },
  { name: 'Hunter Valley coal mine (Muswellbrook)', lat: -32.249, lon: 150.842, km: 3 },
  { name: 'Hunter Valley coal mine (Singleton)', lat: -32.471, lon: 151.075, km: 3 },
  // Victoria
  { name: 'Brooklyn industrial area (Melbourne)', lat: -37.832, lon: 144.788, km: 3 },
  { name: 'Ravenhall landfill (Melbourne)', lat: -37.785, lon: 144.727, km: 3 },
  { name: 'Longford gas plant (Gippsland)', lat: -38.228, lon: 147.169, km: 3 },
  // South Australia
  { name: 'Olympic Dam', lat: -30.445, lon: 136.858, km: 3 },
  { name: 'Port Pirie smelter', lat: -33.17, lon: 138.01, km: 3 },
  // Tasmania
  { name: 'Port Latta pellet plant', lat: -40.85, lon: 145.38, km: 3 },
];

const rad = (d) => (d * Math.PI) / 180;

/** The fixed heat source a detection belongs to, or null. */
export function staticHeatSite(lat, lon, sites = STATIC_HEAT) {
  for (const s of sites) {
    // A cheap box first: 0.05° is more than 4 km in latitude everywhere.
    if (Math.abs(lat - s.lat) > 0.05 || Math.abs(lon - s.lon) > 0.06) continue;
    const dy = (lat - s.lat) * 111.2;
    const dx = (lon - s.lon) * 111.2 * Math.cos(rad(s.lat));
    if (Math.hypot(dx, dy) <= s.km) return s;
  }
  return null;
}
