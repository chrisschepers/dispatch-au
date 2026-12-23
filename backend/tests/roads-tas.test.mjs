import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TasRoads,
  closestName,
  locate,
  parseTasClosures,
  roadNames,
  stretchOf,
} from "../roads-tas.mjs";
import { RoadService, roadsFromTasPolice } from "../roads.mjs";

const row = (label, value) =>
  `<div class="road-accordion-content"><span class="road-accordion-content__label">
    ${label}: </span> <span class="road-accordion-content__value"> ${value} </span></div>`;
const closure = (name, status, location, reason) =>
  `<div class="accordion-item road-accordion__item"><div class="road-accordion__title">
    ${name} &#8211; ${status} <span class="road-accordion__statuscode"></span></div>
    ${row("Status", status)}${row("Affected Location", location)}${row("Reason", reason)}${row("Date Reviewed", "23 December 2026")}</div>`;
const page = (...items) =>
  `<div class="road-closures"><h2>Current Road Conditions</h2>${items.join("")}</div>`;

// A made-up network, [lon, lat] as the LIST gives it: Main Road runs east
// with side roads at 0, 0.02 and 0.04; a second Main Road lies far away.
const NET = {
  "MAIN ROAD": [
    [[147, -41], [147.02, -41]],
    [[147.02, -41], [147.04, -41]],
    [[147.04, -41], [147.06, -41]],
    [[147.5, -42.7], [147.52, -42.7]],
  ],
  "WEST ROAD": [[[147, -41], [147, -41.05]]],
  "EAST ROAD": [[[147.04, -41], [147.04, -41.05]]],
  "LONELY PLAINS ROAD": [[[146, -41], [146.05, -41]]],
};
const REAL = { "LONELY PLAINS ROAD": "Lonely Plains Road" };
const list = async (url) => {
  const where = new URL(url).searchParams.get("where");
  const name = /PRI_NAME\)='([^']+)'/.exec(where)?.[1];
  const features = name
    ? (NET[name] ?? []).map((coordinates) => ({
        geometry: { type: "LineString", coordinates },
      }))
    : Object.values(REAL).map((PRI_NAME) => ({ properties: { PRI_NAME } }));
  return { ok: true, json: async () => ({ features }) };
};

void test("Tasmania Police: the list as it stands on the page", () => {
  const [c] = parseTasClosures(
    page(closure("Main Road", "No Access", "Main Road between West Road &amp; East Road", "Fire")),
  );
  assert.deepEqual(c, {
    name: "Main Road",
    status: "No Access",
    location: "Main Road between West Road & East Road",
    reason: "Fire",
    reviewed: "23 December 2026",
  });
  assert.deepEqual(parseTasClosures(page()), []);
  // Another page is no "nothing closed".
  assert.throws(() => parseTasClosures("<html>Maintenance</html>"));
});

void test("road names, ends and typing errors", () => {
  assert.deepEqual(roadNames("West End Rd Palana Road to Boat Harbour Road"), [
    "West End Road",
    "Palana Road",
    "Boat Harbour Road",
  ]);
  assert.deepEqual(
    stretchOf({ name: "Road", location: "Five Mile Jim Road to Wingaroo" }),
    { main: "Five Mile Jim Road", ends: ["Wingaroo Road"] },
  );
  assert.equal(
    closestName("Russell Plains Road", ["Russells Plains Road", "Russell Road"]),
    "Russells Plains Road",
  );
  assert.equal(closestName("Back Road", ["Buck Road", "Beck Road"]), null);
});

void test("only the stretch between the side roads; never a guess", () => {
  const flip = (n) => NET[n].map((l) => l.map(([x, y]) => [y, x]));
  const main = flip("MAIN ROAD");
  assert.deepEqual(locate(main, [flip("WEST ROAD"), flip("EAST ROAD")]), [
    [-41, 147],
    [-41, 147.02],
    [-41, 147.04],
  ]);
  // One end known: the whole road there, not the namesake far away.
  assert.equal(locate(main, [flip("WEST ROAD")]).length, 4);
  // No end known and two roads of that name.
  assert.equal(locate(main, []), null);
  assert.equal(locate([], []), null);
});

void test("closures become roads near a fire; open roads and doubles do not", async () => {
  const html = page(
    closure("Main Road", "No Access", "Main Road between West Road and East Road", "Out of control bushfire"),
    closure("Road", "No Access", "Main Road from East Road to West Road", "Fire"),
    closure("Lonely Plain Road", "Authorised Access (incl. Local Access)", "Lonely Plain Road", "Flooding"),
    closure("West Road", "Open with Caution", "West Road", "Smoke"),
  );
  const roads = await roadsFromTasPolice(html, new TasRoads({ fetcher: list }));
  assert.deepEqual(
    roads.map((r) => [r.road, r.cause, r.closure, r.delay]),
    [
      ["Main Road", "fire", "road", null],
      ["Lonely Plains Road", "flood", "road", "local access only"],
    ],
  );
  let body = html;
  const svc = new RoadService({
    keys: ["tas"],
    now: () => Date.parse("2026-12-23T08:00:00Z"),
    fetcher: async (url) =>
      new URL(url).host === "www.police.tas.gov.au"
        ? { ok: true, text: async () => body }
        : list(url),
  });
  await svc.refresh();
  assert.equal(svc.near({ lat: -41.02, lon: 147.02, kind: "fire" }).length, 1);
  assert.equal(svc.all("tas")[0].longTerm, false);
  body = "<html>Maintenance</html>";
  await svc.refresh();
  assert.equal(svc.all("tas").length, 2);
  assert.match(svc.status()[0].error, /missing/);
});
