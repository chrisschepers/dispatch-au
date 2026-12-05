import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  causeOf,
  closureOf,
  roadsFromLiveTraffic,
  roadsFromQLDTraffic,
  roadsFromVicRoads,
  roadsNear,
  roadSourcesOn,
  RoadService,
} from "../roads.mjs";

const fixture = (name) =>
  JSON.parse(
    readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"),
  );

void test("words: cause and closure", () => {
  assert.equal(causeOf("FLOODING Road affected by flooding"), "flood");
  assert.equal(causeOf("Hazard: bushfire nearby, smoke"), "fire");
  assert.equal(causeOf("Incident Collision"), "crash");
  assert.equal(causeOf("Pothole"), "other");
  assert.equal(closureOf("Road closed"), "road");
  assert.equal(closureOf("Closed in both directions"), "road");
  assert.equal(closureOf("Lanes closed"), "lanes");
  assert.equal(closureOf("Right lane blocked"), "lanes");
  assert.equal(closureOf("No blockage"), null);
});

void test("Live Traffic NSW: crashes with closed lanes, fire and flood layers", () => {
  const roads = roadsFromLiveTraffic(
    fixture("livetraffic-incident-2026-11-19.json"),
  );
  const crash = roads.find((r) => r.place === "Spring Hill");
  assert.equal(crash.cause, "crash");
  assert.equal(crash.closure, "lanes");
  assert.equal(crash.lanes, "1 of 3 lanes closed");
  assert.equal(crash.direction, "Westbound");
  assert.equal(crash.region, "nsw");
  assert.ok(crash.id.startsWith("nsw:road:lt-"));
  // A layer of its own says what it is, even when the words do not.
  const fire = roadsFromLiveTraffic(
    {
      features: [
        {
          id: 77,
          geometry: { type: "Point", coordinates: [150.3, -33.7] },
          properties: {
            mainCategory: "HAZARD",
            displayName: "Road closed",
            roads: [
              {
                mainStreet: "Great Western Highway",
                suburb: "KATOOMBA",
                impactedLanes: [
                  {
                    extent: "Road closed",
                    affectedDirection: "Both directions",
                  },
                ],
              },
            ],
            adviceA: "Avoid the area",
            created: 1795081590000,
          },
        },
        {
          id: 78,
          geometry: { type: "Point", coordinates: [150.3, -33.7] },
          properties: { ended: true, mainCategory: "HAZARD" },
        },
      ],
    },
    "fire",
  );
  assert.equal(fire.length, 1);
  assert.equal(fire[0].cause, "fire");
  assert.equal(fire[0].closure, "road");
  assert.equal(fire[0].place, "Katoomba");
  assert.deepEqual(fire[0].advice, ["Avoid the area"]);
});

void test("QLDTraffic: no roadworks, a flood closure counts", () => {
  const roads = roadsFromQLDTraffic(
    fixture("qldtraffic-events-spec-example.json"),
  );
  assert.ok(roads.every((r) => r.cause === "crash"));
  assert.ok(roads.every((r) => r.closure)); // "No blockage" is left out
  const flood = roadsFromQLDTraffic({
    features: [
      {
        geometry: { type: "Point", coordinates: [152.9, -27.5] },
        properties: {
          id: 9,
          status: "Published",
          event_type: "Flooding",
          impact: { impact_type: "Road closed" },
          road_summary: { road_name: "Mount Crosby Road", locality: "Chuwar" },
          advice: "Use an alternative route",
        },
      },
    ],
  });
  assert.equal(flood[0].cause, "flood");
  assert.equal(flood[0].closure, "road");
});

void test("Victoria: one record per closed stretch, inactive left out", () => {
  const roads = roadsFromVicRoads(
    fixture("vic-unplanned-road-openapi-example.json"),
  );
  assert.ok(roads.length >= 2);
  assert.ok(
    roads.some((r) => r.road === "Flinders Street" && r.closure === "road"),
  );
  assert.ok(!roads.some((r) => r.place === "Clayton"));
});

void test("roads near an incident: same cause, within reach, nearest first", () => {
  const r = (id, cause, lat, lon) => ({ id, cause, lat, lon, line: null });
  const roads = [
    r("a", "fire", -33.7, 150.3),
    r("b", "fire", -33.9, 150.3),
    r("c", "flood", -33.7, 150.3),
    r("d", "crash", -33.7005, 150.3),
  ];
  assert.deepEqual(
    roadsNear(roads, { lat: -33.7, lon: 150.31, kind: "fire" }).map(
      (x) => x.id,
    ),
    ["a", "b"],
  );
  assert.deepEqual(
    roadsNear(roads, { lat: -33.7, lon: 150.31, kind: "storm" }).map(
      (x) => x.id,
    ),
    ["c"],
  );
  assert.deepEqual(
    roadsNear(roads, { lat: -33.7, lon: 150.3, kind: "crash" }).map(
      (x) => x.id,
    ),
    ["d"],
  );
  assert.deepEqual(
    roadsNear(roads, { lat: -34.5, lon: 150.3, kind: "fire" }),
    [],
  );
  assert.deepEqual(
    roadsNear(roads, { lat: -33.7, lon: 150.3, kind: "other" }),
    [],
  );
});

void test("off without keys; a failed source keeps its last answer", async () => {
  assert.deepEqual(roadSourcesOn({}), []);
  assert.deepEqual(
    roadSourcesOn({ QLDTRAFFIC_API_KEY: "x", ROADS_ENABLED: "off" }),
    [],
  );
  assert.deepEqual(roadSourcesOn({ QLDTRAFFIC_API_KEY: "x" }), ["qld"]);
  let ok = true;
  const body = fixture("qldtraffic-events-spec-example.json");
  const svc = new RoadService({
    env: { QLDTRAFFIC_API_KEY: "x" },
    fetcher: async () =>
      ok ? { ok: true, json: async () => body } : { ok: false, status: 503 },
  });
  await svc.refresh();
  const n = svc.all().length;
  assert.ok(n > 0);
  ok = false;
  await svc.refresh();
  assert.equal(svc.all().length, n);
  assert.equal(svc.status()[0].error, "HTTP 503");
  assert.equal(svc.all("nsw").length, 0);
});
