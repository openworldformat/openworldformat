// The ext-atmosphere evaluator (spec/extensions/atmosphere.md, version
// 0.1): the hour, the sun and the keys at a time `t`, against the page's
// worked numbers, the environment-state RFC's cases 1 to 10 as far as an
// evaluator shows them, and each bullet of "Values a reader cannot read".
//
// Expected values are the page's printed numbers or the page's formulas
// written out again below — never the function under test. Tolerances
// are the page's ("Conformance"). No assertion sits on the horizon step:
// there the direction alone is asserted, and the brightness either side.

import test from "node:test";
import assert from "node:assert/strict";
import { EXTENSION_NAME, EXTENSION_VERSION, environmentAt } from "../src/atmosphere.js";

const DEG = Math.PI / 180;

// ---------------------------------------------------------------------------
// The page's tolerances
// ---------------------------------------------------------------------------

/** The hour within 5e-5 h on the 24-hour circle. */
function assertHour(actual, expected) {
  const d = Math.abs(actual - expected) % 24;
  assert.ok(Math.min(d, 24 - d) <= 5e-5, `hour ${actual}, expected ${expected}`);
  assert.ok(actual >= 0 && actual < 24, `hour ${actual} outside [0, 24)`);
}

/** The angle between two directions, in degrees. */
function angleDeg(a, b) {
  const cross = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return Math.atan2(Math.hypot(...cross), dot) / DEG;
}

/** The direction within 1e-3°. */
function assertDirection(actual, expected) {
  const a = angleDeg(actual, expected);
  assert.ok(a <= 1e-3, `direction ${actual} is ${a}° from ${expected}`);
  assert.ok(Math.abs(Math.hypot(...actual) - 1) <= 1e-9, "a unit vector");
}

/** A vector the page prints rounded to four places. */
function assertPrinted(actual, printed) {
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(actual[i] - printed[i]) <= 5e-5 + 1e-12, `component ${i}: ${actual[i]} vs printed ${printed[i]}`);
  }
}

/** An illuminance or ambient_intensity: relative 1e-6 or absolute 1e-3, whichever is larger. */
function assertLux(actual, expected) {
  assert.equal(typeof actual, "number");
  assert.ok(Math.abs(actual - expected) <= Math.max(1e-6 * Math.abs(expected), 1e-3), `${actual}, expected ${expected}`);
}

/** A density within 1e-6. */
function assertDensity(actual, expected) {
  assert.equal(typeof actual, "number");
  assert.ok(Math.abs(actual - expected) <= 1e-6, `${actual}, expected ${expected}`);
}

/** A colour, each component within 1e-4. */
function assertColor(actual, expected) {
  assert.ok(Array.isArray(actual) && actual.length === 4, `colour ${actual}`);
  for (let i = 0; i < 4; i++) {
    assert.ok(Math.abs(actual[i] - expected[i]) <= 1e-4, `component ${i}: ${actual[i]}, expected ${expected[i]}`);
  }
}

// ---------------------------------------------------------------------------
// The page's formulas, written out for the expected values
// ---------------------------------------------------------------------------

/** The hour form's beam: the negation of (E, U, −N). */
function hourBeam(latDeg, decDeg, hour) {
  const phi = latDeg * DEG, d = decDeg * DEG, h = 15 * (hour - 12) * DEG;
  const E = -Math.cos(d) * Math.sin(h);
  const N = Math.cos(phi) * Math.sin(d) - Math.sin(phi) * Math.cos(d) * Math.cos(h);
  const U = Math.sin(phi) * Math.sin(d) + Math.cos(phi) * Math.cos(d) * Math.cos(h);
  return [-E, -U, N];
}

/** The fixed form's beam. */
function fixedBeam(altDeg, azDeg) {
  const alt = altDeg * DEG, az = azDeg * DEG;
  return [-Math.cos(alt) * Math.sin(az), -Math.sin(alt), Math.cos(alt) * Math.cos(az)];
}

// ---------------------------------------------------------------------------
// Worlds
// ---------------------------------------------------------------------------

/** A world with an environment (core fields and an optional block) and entities. */
function world({ core = {}, block, entities = [] } = {}) {
  const environment = { ...core };
  if (block !== undefined) environment[EXTENSION_NAME] = block;
  return { version: 3, entities, environment };
}

/** A root directional light carrying a sun block. */
function sunLight(id, sun, light = { light_type: "directional", intensity: 1234, direction: [0, -1, 0] }) {
  return { id, name: `sun-${id}`, light, [EXTENSION_NAME]: { sun } };
}

/** A world whose block is only a time_of_day block. */
const clock = (start_hour, rate, extra = {}) => world({ block: { time_of_day: { start_hour, rate } }, ...extra });

/** The page's sketch: environment, sun and meta, at rest at 17:00. */
function sketch() {
  return {
    version: 3,
    meta: { name: "sketch", time_of_day: 17 },
    environment: {
      background_color: [0.85, 0.55, 0.35, 1.0],
      ambient_color: [1.0, 0.6, 0.3, 1.0],
      ambient_intensity: 400,
      fog_color: [0.8, 0.75, 0.7, 1.0],
      fog_density: 0.012,
      [EXTENSION_NAME]: {
        sky: { preset: "sunset", zenith_color: [0.25, 0.3, 0.6, 1.0], horizon_color: [0.85, 0.55, 0.35, 1.0] },
        time_of_day: { start_hour: 17, rate: 60 },
        keys: [
          { hour: 0, ambient_intensity: 50, fog_density: 0.0, sun_illuminance: 0 },
          { hour: 6, ambient_intensity: 200, fog_density: 0.02, sun_illuminance: 2000 },
          { hour: 12, ambient_intensity: 300, fog_density: 0.0, sun_illuminance: 10000 },
          { hour: 17, ambient_intensity: 400, fog_density: 0.012, sun_illuminance: 8000 },
        ],
      },
    },
    entities: [
      {
        id: 12, name: "sun",
        light: { light_type: "directional", intensity: 8000, direction: [0.9659, -0.2241, -0.1294] },
        [EXTENSION_NAME]: { sun: { latitude_deg: 30, declination_deg: 0, illuminance: 10000 } },
      },
    ],
  };
}

/** `t` that brings a rate-60 day from `start` to `hour`. */
const tFor = (start, hour) => ((((hour - start) % 24) + 24) % 24) * 60;

/** The equatorial day of case 1, held at `hour`. */
const equator = (hour) => clock(hour, 0, { entities: [sunLight(1, { latitude_deg: 0, declination_deg: 0, illuminance: 10000 })] });

test("the module names its extension and version", () => {
  assert.equal(EXTENSION_NAME, "ext-atmosphere");
  assert.equal(EXTENSION_VERSION, "0.1.0");
});

// ---------------------------------------------------------------------------
// The hour
// ---------------------------------------------------------------------------

test("the hour: the page's four examples (RFC cases 3 and 4)", () => {
  assertHour(environmentAt(clock(0, 60), 1800).hour, 6);
  assertHour(environmentAt(clock(0, 60), 1980).hour, 9);
  assertHour(environmentAt(clock(22, 60), 600).hour, 8);
  assertHour(environmentAt(clock(1, -60), 120).hour, 23);
  assertHour(environmentAt(clock(3.3, -1.1), 10800).hour, 0); // compared on the circle
});

test("the hour wraps: 24 reads as 0, a tiny negative never gives 24", () => {
  assert.equal(environmentAt(clock(24, 0), 0).hour, 0);
  assert.equal(environmentAt(clock(0, 0), 0).hour, 0);
  // start 0 and rate −3.6e-14 at t = 1 is wrap(−1e-17): in double,
  // x − 24 × floor(x / 24) is exactly 24 there, which reads as 0.
  assert.equal(-1e-17 - 24 * Math.floor(-1e-17 / 24), 24);
  assert.equal(environmentAt(clock(0, -3.6e-14), 1).hour, 0);
  // Every hour lands in [0, 24), forwards and backwards over many days.
  for (const rate of [60, -60, 1, -1.1, 1440]) {
    for (let t = 0; t <= 7200; t += 37) {
      const h = environmentAt(clock(5.5, rate), t).hour;
      assert.ok(h >= 0 && h < 24, `rate ${rate}, t ${t}: ${h}`);
      const expected = 5.5 + (rate * t) / 3600;
      assertHour(h, expected - 24 * Math.floor(expected / 24));
    }
  }
});

test("the hour: an edit to the day (RFC case 8)", () => {
  assertHour(environmentAt(clock(6, 60), 600).hour, 16);
  assertHour(environmentAt(clock(6, 0), 600).hour, 6); // the rate set to 0
  assertHour(environmentAt(clock(6, 30), 600).hour, 11); // the rate set to 30
  assertHour(environmentAt(clock(16, 0), 600).hour, 16); // start 16, rate 0 holds 16
  assertHour(environmentAt(clock(16, 0), 1e6).hour, 16);
});

test("the hour: an absent time_of_day block reads as start 12, rate 0; meta.time_of_day is never read", () => {
  const w = world({ block: {} });
  w.meta = { time_of_day: 5 };
  assert.equal(environmentAt(w, 0).hour, 12);
  assert.equal(environmentAt(w, 99999).hour, 12);
  const s = sketch();
  s.meta.time_of_day = 3; // a copy that disagrees with the block
  assertHour(environmentAt(s, 0).hour, 17);
  const rateOnly = world({ block: { time_of_day: { rate: 60 } } });
  assertHour(environmentAt(rateOnly, 600).hour, 22); // start 12 by default
});

// ---------------------------------------------------------------------------
// The sun: the two forms and the step
// ---------------------------------------------------------------------------

test("the two forms agree: latitude 30 at noon and altitude 60, azimuth 180 (RFC case 2)", () => {
  const printed = [0, -0.866, -0.5];
  const hour = environmentAt(clock(12, 0, { entities: [sunLight(1, { latitude_deg: 30, declination_deg: 0, illuminance: 10000 })] }), 0);
  const fixed = environmentAt(world({ entities: [sunLight(2, { altitude_deg: 60, azimuth_deg: 180, illuminance: 10000 })] }), 0);
  assertPrinted(hour.sun.direction, printed);
  assertPrinted(fixed.sun.direction, printed);
  assertDirection(hour.sun.direction, hourBeam(30, 0, 12));
  assertDirection(fixed.sun.direction, fixedBeam(60, 180));
  assertDirection(hour.sun.direction, fixed.sun.direction);
  assertLux(hour.sun.illuminance, 10000);
  assertLux(fixed.sun.illuminance, 10000);
});

test("the fixed form does not read the hour", () => {
  const sun = sunLight(1, { altitude_deg: 20, azimuth_deg: 90, illuminance: 500 });
  for (const t of [0, 300, 900]) {
    const at = environmentAt(clock(0, 60, { entities: [sun] }), t);
    assertDirection(at.sun.direction, fixedBeam(20, 90));
    assertLux(at.sun.illuminance, 500);
  }
  // Below the horizon in the fixed form: the step holds too.
  const low = environmentAt(world({ entities: [sunLight(1, { altitude_deg: -10, azimuth_deg: 0, illuminance: 500 })] }), 0);
  assertDirection(low.sun.direction, fixedBeam(-10, 0));
  assertLux(low.sun.illuminance, 0);
});

test("the equatorial day (RFC case 1): rises east at 6, overhead at 12, sets west at 18", () => {
  // At 6 and 18 the sun sits on the step: the direction alone.
  assertDirection(environmentAt(equator(6), 0).sun.direction, [-1, 0, 0]);
  assertDirection(environmentAt(equator(18), 0).sun.direction, [1, 0, 0]);
  assertDirection(environmentAt(equator(12), 0).sun.direction, [0, -1, 0]);
  assertLux(environmentAt(equator(12), 0).sun.illuminance, 10000);
  // The brightness on either side of the step.
  assertLux(environmentAt(equator(3), 0).sun.illuminance, 0);
  assertLux(environmentAt(equator(5), 0).sun.illuminance, 0);
  assertLux(environmentAt(equator(7), 0).sun.illuminance, 10000);
  assertLux(environmentAt(equator(17), 0).sun.illuminance, 10000);
  assertLux(environmentAt(equator(19), 0).sun.illuminance, 0);
  const nine = environmentAt(equator(9), 0);
  assertPrinted(nine.sun.direction, [-0.7071, -0.7071, 0]);
  assertDirection(nine.sun.direction, hourBeam(0, 0, 9));
  assertLux(nine.sun.illuminance, 10000);
  assert.equal(nine.sun.id, 1);
});

test("a moving day and a seek (RFC case 3): t = 1980 matches hour 9 evaluated directly", () => {
  const sun = sunLight(1, { latitude_deg: 0, declination_deg: 0, illuminance: 10000 });
  const six = environmentAt(clock(0, 60, { entities: [sun] }), 1800);
  assertHour(six.hour, 6);
  assertDirection(six.sun.direction, [-1, 0, 0]); // on the step: direction only
  const seek = environmentAt(clock(0, 60, { entities: [sun] }), 1980);
  const direct = environmentAt(equator(9), 0);
  assertHour(seek.hour, 9);
  assertDirection(seek.sun.direction, direct.sun.direction);
  assertDirection(seek.sun.direction, hourBeam(0, 0, 9));
  assertLux(seek.sun.illuminance, 10000);
});

test("a day that starts at night (RFC case 7)", () => {
  const w = clock(0, 60, { entities: [sunLight(1, { latitude_deg: 0, declination_deg: 0, illuminance: 10000 })] });
  assertLux(environmentAt(w, 0).sun.illuminance, 0);
  assertDirection(environmentAt(w, 0).sun.direction, [0, 1, 0]); // from straight below
  assertLux(environmentAt(w, 720).sun.illuminance, 10000);
  assertHour(environmentAt(w, 720).hour, 12);
});

test("the sketch's world: the beam at 17, the keys then the step at 4 (RFC case 6)", () => {
  const s = sketch();
  const at17 = environmentAt(s, 0);
  assertHour(at17.hour, 17);
  assertPrinted(at17.sun.direction, [0.9659, -0.2241, -0.1294]);
  assertDirection(at17.sun.direction, hourBeam(30, 0, 17));
  assertLux(at17.sun.illuminance, 8000);
  assert.equal(at17.sun.id, 12);

  const t4 = tFor(17, 4);
  const at4 = environmentAt(s, t4);
  assertHour(at4.hour, 4);
  assertDirection(at4.sun.direction, hourBeam(30, 0, 4));
  // 25.7° below the horizon: the beam travels up, at asin of its Y.
  const altitude = -Math.asin(at4.sun.direction[1]) / DEG;
  assert.ok(Math.abs(altitude - -25.7) < 0.05, `altitude ${altitude}`);
  assertLux(at4.sun.illuminance, 0); // keyed 1333.3, then the step

  // The keyed value the step overrides, seen where the sun is up: the
  // same keys on a fixed sun above the horizon at hour 4.
  const up = sketch();
  up.entities[0][EXTENSION_NAME].sun = { altitude_deg: 45, azimuth_deg: 90, illuminance: 10000 };
  assertLux(environmentAt(up, t4).sun.illuminance, 2000 * 4 / 6); // 1333.3
  assert.ok(Math.abs(environmentAt(up, t4).sun.illuminance - 1333.3) < 0.05);
});

test("the sun's colour: the block's, then a keyed sun_color; with neither, the light's own", () => {
  const light = { light_type: "directional", color: [0.9, 0.8, 0.7, 1], intensity: 1, direction: [0, -1, 0] };
  const at = (sun, keys) => environmentAt(world({
    block: { time_of_day: { start_hour: 9, rate: 0 }, ...(keys ? { keys } : {}) },
    entities: [sunLight(1, sun, light)],
  }), 0);
  assertColor(at({ illuminance: 1 }).sun.color, [0.9, 0.8, 0.7, 1]);
  assertColor(at({ illuminance: 1, color: [1, 0.5, 0.25, 1] }).sun.color, [1, 0.5, 0.25, 1]);
  const keys = [{ hour: 6, sun_color: [1, 0, 0, 1] }, { hour: 12, sun_color: [0, 0, 1, 1] }];
  assertColor(at({ illuminance: 1, color: [1, 0.5, 0.25, 1] }, keys).sun.color, [0.5, 0, 0.5, 1]);
  assertColor(at({ illuminance: 1 }, keys).sun.color, [0.5, 0, 0.5, 1]);
  // A light with no colour has the schema's default, white.
  const bare = environmentAt(world({ entities: [sunLight(1, { illuminance: 1 }, { light_type: "directional" })] }), 0);
  assertColor(bare.sun.color, [1, 1, 1, 1]);
});

test("the block wins: the light's direction and intensity, its rotation and parent are not read", () => {
  const t = tFor(17, 15);
  const base = environmentAt(sketch(), t);
  const s = sketch();
  Object.assign(s.entities[0].light, { direction: [0, 1, 0], intensity: 3 });
  s.entities[0].transform = { rotation_degrees: [45, 90, 0], position: [5, 5, 5] };
  s.entities.unshift({ id: 1, name: "rig", transform: { rotation_degrees: [0, 180, 0] } });
  s.entities[1].parent = 1;
  const at = environmentAt(s, t);
  assertDirection(at.sun.direction, base.sun.direction);
  assertLux(at.sun.illuminance, base.sun.illuminance);
  assertDirection(at.sun.direction, hourBeam(30, 0, 15));
  assertLux(at.sun.illuminance, 10000 + (3 / 5) * (8000 - 10000));
});

// ---------------------------------------------------------------------------
// The keys
// ---------------------------------------------------------------------------

test("the keys: the page's fog example, across midnight (RFC case 5)", () => {
  const keys = [{ hour: 6, fog_density: 0 }, { hour: 18, fog_density: 0.02 }];
  const at = (hour) => environmentAt(world({ core: { fog_density: 0.5, ambient_intensity: 70 }, block: { time_of_day: { start_hour: hour, rate: 0 }, keys } }), 0);
  assertDensity(at(12).fog_density, 0.01);
  assertDensity(at(0).fog_density, 0.01); // across the wrap
  assertDensity(at(21).fog_density, 0.015);
  assertDensity(at(6).fog_density, 0);
  assertDensity(at(18).fog_density, 0.02);
  assertDensity(at(3).fog_density, 0.005);
  // A field no key carries reads its core value.
  assertLux(at(12).ambient_intensity, 70);
});

test("the keys: one key gives its value at every hour", () => {
  for (const hour of [0, 5, 12, 23.5]) {
    const at = environmentAt(world({ core: { fog_density: 0.5 }, block: { time_of_day: { start_hour: hour }, keys: [{ hour: 20, fog_density: 0.03 }] } }), 0);
    assertDensity(at.fog_density, 0.03);
  }
});

test("the keys: the sketch's keys across midnight, per field", () => {
  const s = sketch();
  // Hour 20 lies between the keys at 17 and 0: s = 3 / 7.
  const at20 = environmentAt(s, tFor(17, 20));
  assertLux(at20.ambient_intensity, 400 + (3 / 7) * (50 - 400));
  assertDensity(at20.fog_density, 0.012 + (3 / 7) * (0 - 0.012));
  const at9 = environmentAt(s, tFor(17, 9));
  assertLux(at9.ambient_intensity, 250);
  assertDensity(at9.fog_density, 0.01);
  assertLux(at9.sun.illuminance, 6000);
  // ambient_color and fog_color: no key carries them, the core stands.
  assertColor(at9.ambient_color, [1.0, 0.6, 0.3, 1.0]);
  assertColor(at9.fog_color, [0.8, 0.75, 0.7, 1.0]);
});

test("the keys: fields keyed at different hours interpolate apart; colours in the stored numbers", () => {
  const keys = [
    { hour: 2, ambient_color: [0, 0, 0, 1], fog_density: 0.1 },
    { hour: 8, fog_density: 0.2 },
    { hour: 14, ambient_color: [1, 0.5, 0.2, 1] },
  ];
  const at = environmentAt(world({ core: { ambient_color: [0.3, 0.3, 0.3, 1], ambient_intensity: 10 }, block: { time_of_day: { start_hour: 5, rate: 0 }, keys } }), 0);
  assertColor(at.ambient_color, [0.25, 0.125, 0.05, 1]); // 3 / 12 of the way, sRGB numbers
  assertDensity(at.fog_density, 0.15); // 3 / 6 of the way
  assertLux(at.ambient_intensity, 10);
  // The other way round the circle: hour 20 between 14 and 2 (span 12).
  const late = environmentAt(world({ block: { time_of_day: { start_hour: 20, rate: 0 }, keys } }), 0);
  assertColor(late.ambient_color, [0.5, 0.25, 0.1, 1]);
  assertDensity(late.fog_density, 0.2 + (12 / 18) * (0.1 - 0.2));
});

test("the keys win over the core values they cover", () => {
  const at = environmentAt(world({
    core: { ambient_intensity: 999, fog_density: 0.9, fog_color: [0, 0, 0, 1], background_color: [0, 0, 0, 1] },
    block: { time_of_day: { start_hour: 6 }, keys: [{ hour: 6, ambient_intensity: 1, fog_density: 0.001, fog_color: [1, 1, 1, 1], background_color: [0.2, 0.4, 0.6, 1] }] },
  }), 0);
  assertLux(at.ambient_intensity, 1);
  assertDensity(at.fog_density, 0.001);
  assertColor(at.fog_color, [1, 1, 1, 1]);
  assertColor(at.background_color, [0.2, 0.4, 0.6, 1]); // no horizon colour: keyed as written
});

// ---------------------------------------------------------------------------
// The sky and the background
// ---------------------------------------------------------------------------

test("the sky and the background (RFC case 9): the keyed horizon colour, a keyed background skipped", () => {
  const keys = [
    { hour: 12, horizon_color: [0.2, 0.4, 0.6, 1] },
    { hour: 15, background_color: [1, 0, 0, 1] },
    { hour: 18, horizon_color: [0.8, 0.4, 0.2, 1] },
  ];
  const w = world({
    core: { background_color: [0, 1, 0, 1] },
    block: { sky: { zenith_color: [0.1, 0.1, 0.5, 1], horizon_color: [0.5, 0.5, 0.5, 1] }, time_of_day: { start_hour: 15, rate: 0 }, keys },
  });
  const at = environmentAt(w, 0);
  assertColor(at.horizon_color, [0.5, 0.4, 0.4, 1]);
  assertColor(at.background_color, [0.5, 0.4, 0.4, 1]);
  assertColor(at.zenith_color, [0.1, 0.1, 0.5, 1]); // no key carries it: the sky's
});

test("the sky: the sky's own horizon colour is the background; with no horizon colour the background is the core's", () => {
  const sky = environmentAt(world({ core: { background_color: [0, 0, 0, 1] }, block: { sky: { preset: "noon", horizon_color: [0.6, 0.7, 0.8, 1] } } }), 0);
  assertColor(sky.background_color, [0.6, 0.7, 0.8, 1]);
  assertColor(sky.horizon_color, [0.6, 0.7, 0.8, 1]);
  assert.equal(sky.zenith_color, null);
  const flat = environmentAt(world({ core: { background_color: [0.1, 0.2, 0.3, 1] }, block: { sky: { zenith_color: [0, 0, 1, 1] } } }), 0);
  assertColor(flat.background_color, [0.1, 0.2, 0.3, 1]);
  assert.equal(flat.horizon_color, null);
  assertColor(flat.zenith_color, [0, 0, 1, 1]);
});

test("the sky: the preset label gives no value", () => {
  const a = environmentAt(world({ core: { background_color: [0.1, 0.2, 0.3, 1] }, block: { sky: { preset: "sunset" } } }), 0);
  const b = environmentAt(world({ core: { background_color: [0.1, 0.2, 0.3, 1] }, block: { sky: {} } }), 0);
  assert.deepEqual(a, b);
});

// ---------------------------------------------------------------------------
// The at-rest copies (RFC case 10)
// ---------------------------------------------------------------------------

test("the copies (RFC case 10): the sketch at t = 0 gives its own core copies back", () => {
  const s = sketch();
  const at = environmentAt(s, 0);
  assertHour(at.hour, s.meta.time_of_day);
  assertLux(at.sun.illuminance, s.entities[0].light.intensity);
  assertLux(at.ambient_intensity, s.environment.ambient_intensity);
  assertDensity(at.fog_density, s.environment.fog_density);
  assertColor(at.background_color, s.environment.background_color);
  assertColor(at.ambient_color, s.environment.ambient_color);
  assertColor(at.fog_color, s.environment.fog_color);
  // The light's direction copy is printed rounded to four places; it
  // matches to that rounding. By angle the rounded copy is 0.0021° off,
  // over the 1e-3° tolerance, so a world that pins case 10 writes the
  // copy unrounded — the formula's own beam, which matches within 1e-3°.
  assertPrinted(at.sun.direction, s.entities[0].light.direction);
  assert.ok(angleDeg(s.entities[0].light.direction, hourBeam(30, 0, 17)) > 1e-3);
  assertDirection(at.sun.direction, hourBeam(30, 0, 17));
});

// ---------------------------------------------------------------------------
// Values a reader cannot read
// ---------------------------------------------------------------------------

test("cannot read: an unknown inner key is skipped, at every level", () => {
  const plain = sketch();
  const noisy = sketch();
  const b = noisy.environment[EXTENSION_NAME];
  b.clouds = { cover: 0.5 };
  b.sky.gradient = "radial";
  b.time_of_day.speed = 9;
  b.keys[1].wind = 3;
  noisy.entities[0][EXTENSION_NAME].sun.elevation_deg = 80;
  noisy.entities[0][EXTENSION_NAME].moon = {};
  for (const t of [0, 300, 1700]) assert.deepEqual(environmentAt(noisy, t), environmentAt(plain, t));
});

test("cannot read: a bad key list is skipped whole; the block and core values stand", () => {
  const core = { ambient_intensity: 77, fog_density: 0.3, background_color: [0.1, 0.1, 0.1, 1] };
  const sky = { zenith_color: [0, 0, 1, 1] };
  const sun = sunLight(1, { altitude_deg: 30, azimuth_deg: 0, illuminance: 500, color: [1, 1, 0, 1] });
  const bad = {
    "not increasing": [{ hour: 6, fog_density: 0.1 }, { hour: 3, fog_density: 0.2 }],
    "an hour repeated": [{ hour: 6, fog_density: 0.1 }, { hour: 6, fog_density: 0.2 }],
    "a key with no hour": [{ hour: 6, fog_density: 0.1 }, { fog_density: 0.2 }],
    "a non-finite number": [{ hour: 6, fog_density: Number.NaN }, { hour: 9, fog_density: 0.2 }],
    "a non-finite colour component": [{ hour: 6, fog_color: [1, Infinity, 0, 1] }, { hour: 9, fog_density: 0.2 }],
    "a non-finite hour": [{ hour: Infinity, fog_density: 0.1 }],
    "an hour of 24": [{ hour: 6, fog_density: 0.1 }, { hour: 24, fog_density: 0.2 }],
    "a negative hour": [{ hour: -1, fog_density: 0.1 }, { hour: 6, fog_density: 0.2 }],
  };
  for (const [why, keys] of Object.entries(bad)) {
    for (const k of keys) Object.assign(k, { ambient_intensity: 1, zenith_color: [1, 0, 0, 1], sun_illuminance: 5, sun_color: [0, 1, 0, 1], background_color: [1, 1, 1, 1] });
    const at = environmentAt(world({ core, block: { sky, time_of_day: { start_hour: 7 }, keys }, entities: [sun] }), 0);
    assertLux(at.ambient_intensity, 77);
    assertDensity(at.fog_density, 0.3);
    assertColor(at.background_color, [0.1, 0.1, 0.1, 1]);
    assertColor(at.zenith_color, [0, 0, 1, 1]);
    assertLux(at.sun.illuminance, 500);
    assertColor(at.sun.color, [1, 1, 0, 1]);
    assert.equal(at.fog_color, null, why);
  }
});

test("cannot read: background_color on a key beside a horizon_color is skipped", () => {
  const keys = [{ hour: 6, background_color: [1, 0, 0, 1], fog_density: 0.1 }, { hour: 18, background_color: [0, 0, 1, 1] }];
  // Beside the sky's horizon colour.
  const sky = environmentAt(world({ core: { background_color: [0, 1, 0, 1] }, block: { sky: { horizon_color: [0.3, 0.3, 0.3, 1] }, time_of_day: { start_hour: 12 }, keys } }), 0);
  assertColor(sky.background_color, [0.3, 0.3, 0.3, 1]);
  assertDensity(sky.fog_density, 0.1); // the rest of the key stands
  // Beside a key's horizon colour.
  const withKey = [...keys.map((k) => ({ ...k })), { hour: 20, horizon_color: [0.9, 0.9, 0.9, 1] }];
  const key = environmentAt(world({ core: { background_color: [0, 1, 0, 1] }, block: { time_of_day: { start_hour: 12 }, keys: withKey } }), 0);
  assertColor(key.background_color, [0.9, 0.9, 0.9, 1]);
  assertColor(key.horizon_color, [0.9, 0.9, 0.9, 1]);
  // With no horizon colour anywhere, the keyed background stands.
  const none = environmentAt(world({ core: { background_color: [0, 1, 0, 1] }, block: { time_of_day: { start_hour: 12 }, keys } }), 0);
  assertColor(none.background_color, [0.5, 0, 0.5, 1]);
});

test("cannot read: sun_illuminance and sun_color with no sun block are skipped", () => {
  const keys = [{ hour: 6, sun_illuminance: 100, sun_color: [1, 0, 0, 1], fog_density: 0.01 }];
  const light = { id: 3, name: "lamp", light: { light_type: "directional", intensity: 50, color: [0, 0, 1, 1], direction: [0, -1, 0] } };
  const at = environmentAt(world({ block: { time_of_day: { start_hour: 6 }, keys }, entities: [light] }), 0);
  assert.equal(at.sun, null);
  assertDensity(at.fog_density, 0.01);
});

test("cannot read: a non-finite start_hour or rate reads as its default", () => {
  const at = (start_hour, rate, t) => environmentAt(world({ block: { time_of_day: { start_hour, rate } } }), t).hour;
  assertHour(at(Number.NaN, 60, 600), 22); // start 12
  assertHour(at(Infinity, 0, 0), 12);
  assertHour(at(-Infinity, 0, 0), 12);
  assertHour(at(3, Number.NaN, 600), 3); // rate 0
  assertHour(at(3, Infinity, 600), 3);
  assertHour(at(3, -Infinity, 600), 3);
});

test("cannot read: an unreadable sun block is skipped and the next readable one drives", () => {
  const good = sunLight(9, { altitude_deg: 45, azimuth_deg: 90, illuminance: 700 });
  const unreadable = {
    "no illuminance": sunLight(1, { altitude_deg: 10, azimuth_deg: 0 }),
    "a fixed form missing azimuth": sunLight(1, { altitude_deg: 10, illuminance: 1 }),
    "a fixed form missing altitude": sunLight(1, { azimuth_deg: 10, illuminance: 1 }),
    "on a point light": sunLight(1, { latitude_deg: 0, illuminance: 1 }, { light_type: "point", intensity: 5 }),
    "on a spot light": sunLight(1, { latitude_deg: 0, illuminance: 1 }, { light_type: "spot", intensity: 5, direction: [0, -1, 0] }),
    "on an entity with no light": { id: 1, name: "rock", shape: { Sphere: { radius: 1 } }, [EXTENSION_NAME]: { sun: { latitude_deg: 0, illuminance: 1 } } },
  };
  for (const [why, entity] of Object.entries(unreadable)) {
    assert.equal(environmentAt(world({ entities: [entity] }), 0).sun, null, why);
    const at = environmentAt(world({ entities: [entity, good] }), 0);
    assert.equal(at.sun.id, 9, why);
    assertDirection(at.sun.direction, fixedBeam(45, 90));
    assertLux(at.sun.illuminance, 700);
  }
});

test("cannot read: a fixed form that also carries the hour form's fields uses the fixed form", () => {
  const sun = sunLight(1, { altitude_deg: 30, azimuth_deg: 135, latitude_deg: 60, declination_deg: 20, illuminance: 900 });
  for (const t of [0, 1000]) {
    const at = environmentAt(clock(2, 60, { entities: [sun] }), t);
    assertDirection(at.sun.direction, fixedBeam(30, 135));
    assertLux(at.sun.illuminance, 900);
  }
});

test("two suns: the lowest id drives, in any entity order", () => {
  const a = sunLight(7, { altitude_deg: 30, azimuth_deg: 90, illuminance: 100, color: [1, 0, 0, 1] });
  const b = sunLight(4, { altitude_deg: 60, azimuth_deg: 270, illuminance: 200, color: [0, 1, 0, 1] });
  for (const entities of [[a, b], [b, a]]) {
    const at = environmentAt(world({ entities }), 0);
    assert.equal(at.sun.id, 4);
    assertDirection(at.sun.direction, fixedBeam(60, 270));
    assertLux(at.sun.illuminance, 200);
    assertColor(at.sun.color, [0, 1, 0, 1]);
  }
});

test("a world with no block: the hour 12, no sun, the core values", () => {
  const core = { background_color: [0.1, 0.2, 0.3, 1], ambient_color: [1, 1, 1, 1], ambient_intensity: 80, fog_color: [0.5, 0.5, 0.5, 1], fog_density: 0.02 };
  const w = { version: 3, meta: { time_of_day: 18 }, environment: { ...core }, entities: [{ id: 1, name: "sun", light: { light_type: "directional", intensity: 10000, direction: [0, -1, 0] } }] };
  assert.deepEqual(environmentAt(w, 0), { hour: 12, sun: null, zenith_color: null, horizon_color: null, ...core });
  assert.deepEqual(environmentAt(w, 5000), environmentAt(w, 0));
  // No environment at all.
  assert.deepEqual(environmentAt({ entities: [] }, 0), {
    hour: 12, sun: null, background_color: null, zenith_color: null, horizon_color: null,
    ambient_color: null, ambient_intensity: null, fog_color: null, fog_density: null,
  });
});

test("never throws on a block it cannot read", () => {
  const shapes = [
    {}, { entities: null, environment: null }, { environment: 5 }, { environment: [] },
    world({ block: 5 }), world({ block: null }), world({ block: [] }), world({ block: "x" }),
    world({ block: { sky: 1, time_of_day: "noon", keys: "dawn" } }),
    world({ block: { time_of_day: { start_hour: "6", rate: "60" }, keys: [null, 4] } }),
    world({ block: { keys: [{ hour: 1, fog_density: "thick", ambient_color: [1, 2] }] } }),
    world({ entities: [null, 7, { id: 1, light: null, [EXTENSION_NAME]: { sun: 4 } }, { id: 2, light: { light_type: "directional" }, [EXTENSION_NAME]: null }] }),
    world({ entities: [sunLight(1, { illuminance: "bright" }), sunLight(2, { altitude_deg: "high", azimuth_deg: 0, illuminance: 1 })] }),
  ];
  for (const w of shapes) {
    const at = environmentAt(/** @type {any} */ (w), 100);
    assert.ok(at.hour >= 0 && at.hour < 24);
  }
});

// ---------------------------------------------------------------------------
// Values the page does not settle: the nearest stated behaviour
// ---------------------------------------------------------------------------

test("not stated: a field of the wrong type is skipped as if absent", () => {
  // A key's field of the wrong type: that key does not carry it.
  const keys = [{ hour: 6, fog_density: "thick", ambient_color: [1, 0, 0] }, { hour: 12, fog_density: 0.02, ambient_color: [0, 0, 1, 1] }];
  const at = environmentAt(world({ core: { fog_density: 0.5, ambient_color: [1, 1, 1, 1] }, block: { time_of_day: { start_hour: 8 }, keys } }), 0);
  assertDensity(at.fog_density, 0.02); // one readable key: a constant
  assertColor(at.ambient_color, [0, 0, 1, 1]);
  // A colour not of four on the sky or the sun block: absent.
  const sky = environmentAt(world({ core: { background_color: [0, 0, 0, 1] }, block: { sky: { horizon_color: [1, 1, 1] } } }), 0);
  assert.equal(sky.horizon_color, null);
  assertColor(sky.background_color, [0, 0, 0, 1]);
  const sun = environmentAt(world({ entities: [sunLight(1, { illuminance: 1, color: [1, 0, 0] }, { light_type: "directional", color: [0, 1, 0, 1] })] }), 0);
  assertColor(sun.sun.color, [0, 1, 0, 1]);
  // A rate or start that is a string reads as its default; so does a latitude.
  assertHour(environmentAt(world({ block: { time_of_day: { start_hour: 3, rate: "60" } } }), 600).hour, 3);
  const lat = environmentAt(clock(9, 0, { entities: [sunLight(1, { latitude_deg: "north", illuminance: 1 })] }), 0);
  assertDirection(lat.sun.direction, hourBeam(0, 0, 9));
  // A light with no light_type is the schema's default, directional.
  assert.equal(environmentAt(world({ entities: [sunLight(2, { illuminance: 1 }, { intensity: 1 })] }), 0).sun.id, 2);
});

test("not stated: a number past its range is evaluated as the formulas give", () => {
  const lat = environmentAt(clock(9, 0, { entities: [sunLight(1, { latitude_deg: 100, illuminance: 10 })] }), 0);
  assertDirection(lat.sun.direction, hourBeam(100, 0, 9));
  const neg = environmentAt(world({ entities: [sunLight(1, { altitude_deg: 30, azimuth_deg: 0, illuminance: -5 })] }), 0);
  assertLux(neg.sun.illuminance, -5);
  const wide = environmentAt(world({ block: { time_of_day: { start_hour: 30 } } }), 0);
  assertHour(wide.hour, 6);
  const bright = environmentAt(world({ block: { sky: { horizon_color: [2, -1, 0.5, 1] } } }), 0);
  assertColor(bright.horizon_color, [2, -1, 0.5, 1]);
});

// "The sun's light": a sun block inside a creation's part is not read in
// version 0.1, nor on the copy of it an instance expands to; the copy is
// the plain light its part describes.
/** A creation whose one part is a directional light carrying a sun block. */
const lampKit = {
  id: 1, name: "lampkit", bbox_half: [1, 1, 1], entities: [],
  parts: [sunLight(1, { altitude_deg: 45, azimuth_deg: 90, illuminance: 5000 }, { light_type: "directional", intensity: 700, direction: [0, -1, 0] })],
};
/** @param {number} n @param {any[]} [entities] */
const kitWorld = (n, entities = []) => ({
  ...world({ block: { time_of_day: { start_hour: 12, rate: 0 } }, entities: [
    ...entities,
    ...Array.from({ length: n }, (_, i) => ({ id: 2 + i, name: `kit-${i}`, instance_of: { creation: 1 } })),
  ] }),
  creations: [lampKit],
});

test("a sun block only in an instanced creation's part drives no sun", () => {
  for (const n of [1, 2]) {
    const at = environmentAt(kitWorld(n), 0);
    assert.equal(at.sun, null, `${n} instance(s)`);
    assertHour(at.hour, 12);
  }
});

test("an ordinary sun beside an instanced creation's sun block drives unchanged", () => {
  const at = environmentAt(kitWorld(2, [sunLight(10, { altitude_deg: 30, azimuth_deg: 180, illuminance: 800 })]), 0);
  assert.equal(at.sun.id, 10);
  assertDirection(at.sun.direction, fixedBeam(30, 180));
  assertLux(at.sun.illuminance, 800);
});

test("a sun block an instance's override adds to a part drives no sun", () => {
  const plainKit = { id: 1, name: "lampkit", bbox_half: [1, 1, 1], entities: [],
    parts: [{ id: 1, name: "lamp", light: { light_type: "directional", intensity: 700, direction: [0, -1, 0] } }] };
  const w = { ...world({ entities: [{ id: 2, name: "kit", instance_of: { creation: 1, overrides: [
    { part: "lamp", patch: { [EXTENSION_NAME]: { sun: { altitude_deg: 45, azimuth_deg: 90, illuminance: 5000 } } } },
  ] } }] }), creations: [plainKit] };
  assert.equal(environmentAt(w, 0).sun, null);
});

test("a listed entity carrying creation_id is read like any other", () => {
  const copy = { ...sunLight(3, { altitude_deg: 45, azimuth_deg: 90, illuminance: 5000 }), parent: 2, creation_id: 1 };
  const w = { ...world({ entities: [{ id: 2, name: "kit", instance_of: { creation: 1 } }, copy] }), creations: [lampKit] };
  const at = environmentAt(w, 0);
  assert.equal(at.sun.id, 3);
  assertDirection(at.sun.direction, fixedBeam(45, 90));
  assertLux(at.sun.illuminance, 5000);
});
