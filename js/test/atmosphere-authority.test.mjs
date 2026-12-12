// The ext-atmosphere implementing authority (spec/extensions/atmosphere.md,
// "Intake"): the value checks against the extension schema's answers, the
// key order the schema cannot hold, the three cross-field rules' scope
// ("whichever … the batch changed"), and the copy warnings. The suite's
// cases are conformance/authoring/ext-atmosphere.json, run by
// authoring-outcomes.test.mjs; these are the edges around them.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { foldLog, ingest, parseManifest } from "../src/index.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const suite = JSON.parse(readFileSync(path.join(root, "conformance/authoring/ext-atmosphere.json"), "utf8"));

/** @param {any} manifest */
const worldOf = (manifest) => foldLog(parseManifest(JSON.stringify(manifest)), []);
/** @param {string[]} warnings */
const atmosphereWarnings = (warnings) => warnings.filter((w) => w.startsWith("ext-atmosphere:"));
/** A batch that touches nothing the extension reads. */
const elsewhere = [{ ModifyEntity: { id: "ground", patch: { transform: { position: [0, -0.01, 0] } } } }];

/** A world with the given environment and entities beside a ground plane.
 * @param {any} environment @param {any[]} entities */
function world(environment, entities) {
  /** @type {any} */
  const manifest = {
    version: 3,
    meta: { name: "atmosphere-edges" },
    entities: [{ id: 1, name: "ground", transform: { position: [0, 0, 0] }, shape: { Plane: { x: 20, z: 20 } } }, ...entities],
    next_entity_id: 20,
  };
  if (environment !== undefined) manifest.environment = environment;
  return worldOf(manifest);
}

/** @param {number} id @param {string} name @param {any} [block] @param {string} [lightType] */
function light(id, name, block, lightType = "directional") {
  /** @type {any} */
  const e = { id, name, light: { light_type: lightType, intensity: 1000, direction: [0, -1, 0] } };
  if (block !== undefined) e["ext-atmosphere"] = block;
  return e;
}

// The schema's answers (schema/extensions/ext-atmosphere.schema.json, its
// EnvironmentBlock and EntityBlock), ported from a table of 45 instances
// taken from the RFC's sketch and its authority cases: an environment
// instance goes in as a SetEnvironment over a world with no environment
// and no sun, an entity instance as a ModifyEntity on a directional light
// in a world whose environment has a time_of_day block, so the
// cross-field rules hold wherever the instance itself does not break them.
const env = "environment";
const ent = "entity";
const sketchEnv = {
  sky: {
    preset: 'sunset',
    zenith_color: [0.25, 0.3, 0.6, 1.0],
    horizon_color: [0.85, 0.55, 0.35, 1.0],
  },
  time_of_day: { start_hour: 17, rate: 60 },
  keys: [
    { hour: 0, ambient_intensity: 50, fog_density: 0.0, sun_illuminance: 0 },
    { hour: 6, ambient_intensity: 200, fog_density: 0.02, sun_illuminance: 2000 },
    { hour: 12, ambient_intensity: 300, fog_density: 0.0, sun_illuminance: 10000 },
    { hour: 17, ambient_intensity: 400, fog_density: 0.012, sun_illuminance: 8000 },
  ],
};
const sketchSun = { sun: { latitude_deg: 30, declination_deg: 0, illuminance: 10000 } };

const cases = [
  // [name, validator, instance, expected valid]
  ['sketch environment block', env, sketchEnv, true],
  ['sketch sun block', ent, sketchSun, true],
  ['empty environment block', env, {}, true],
  ['start_hour 24', env, { time_of_day: { start_hour: 24 } }, true],
  ['rate negative', env, { time_of_day: { start_hour: 1, rate: -60 } }, true],
  ['fixed-form sun', ent, { sun: { illuminance: 1, altitude_deg: 60, azimuth_deg: 180 } }, true],
  ['fixed-form azimuth 540', ent, { sun: { illuminance: 1, altitude_deg: 60, azimuth_deg: 540 } }, true],
  ['hour-form, no declination', ent, { sun: { illuminance: 0, latitude_deg: -90 } }, true],
  ['sky label only', env, { sky: { preset: 'custom' } }, true],
  ['key background, no horizon anywhere', env,
    { time_of_day: { start_hour: 0 }, keys: [{ hour: 6, background_color: [0, 0, 0, 1] }] }, true],
  ['one key', env, { time_of_day: { start_hour: 0 }, keys: [{ hour: 6, fog_density: 0.1 }] }, true],

  ['misspelt inner key (rat)', env, { time_of_day: { start_hour: 1, rat: 60 } }, false],
  ['unknown key at block level', env, { clouds: {} }, false],
  ['unknown key in sky', env, { sky: { presett: 'x' } }, false],
  ['unknown key in a key', env, { time_of_day: { start_hour: 0 }, keys: [{ hour: 1, fog: 1 }] }, false],
  ['unknown key in sun', ent, { sun: { illuminance: 1, latitude_deg: 0, lat: 3 } }, false],
  ['unknown key beside sun', ent, { sun: { illuminance: 1, latitude_deg: 0 }, moon: {} }, false],
  ['start_hour 25', env, { time_of_day: { start_hour: 25 } }, false],
  ['start_hour -1', env, { time_of_day: { start_hour: -1 } }, false],
  ['start_hour missing', env, { time_of_day: { rate: 60 } }, false],
  ['start_hour a string', env, { time_of_day: { start_hour: '17' } }, false],
  ['start_hour null', env, { time_of_day: { start_hour: null } }, false],
  ['sun without illuminance', ent, { sun: { latitude_deg: 30 } }, false],
  ['sun illuminance below 0', ent, { sun: { illuminance: -1, latitude_deg: 30 } }, false],
  ['hour-form without latitude', ent, { sun: { illuminance: 1 } }, false],
  ['hour-form, declination only', ent, { sun: { illuminance: 1, declination_deg: 10 } }, false],
  ['latitude 91', ent, { sun: { illuminance: 1, latitude_deg: 91 } }, false],
  ['declination -91', ent, { sun: { illuminance: 1, latitude_deg: 0, declination_deg: -91 } }, false],
  ['altitude 91', ent, { sun: { illuminance: 1, altitude_deg: 91, azimuth_deg: 0 } }, false],
  ['fixed form missing azimuth', ent, { sun: { illuminance: 1, altitude_deg: 10 } }, false],
  ['fixed form missing altitude', ent, { sun: { illuminance: 1, azimuth_deg: 10 } }, false],
  ['fixed form with latitude', ent,
    { sun: { illuminance: 1, altitude_deg: 10, azimuth_deg: 0, latitude_deg: 30 } }, false],
  ['fixed form with declination', ent,
    { sun: { illuminance: 1, altitude_deg: 10, azimuth_deg: 0, declination_deg: 3 } }, false],
  ['keys with no time_of_day block', env, { keys: [{ hour: 6, fog_density: 0.1 }] }, false],
  ['key hour 24', env, { time_of_day: { start_hour: 0 }, keys: [{ hour: 24 }] }, false],
  ['key hour -1', env, { time_of_day: { start_hour: 0 }, keys: [{ hour: -1 }] }, false],
  ['key without hour', env, { time_of_day: { start_hour: 0 }, keys: [{ fog_density: 1 }] }, false],
  ['key sun_illuminance below 0', env,
    { time_of_day: { start_hour: 0 }, keys: [{ hour: 1, sun_illuminance: -1 }] }, false],
  ['colour of three', env, { sky: { zenith_color: [0, 0, 0] } }, false],
  ['colour component 1.5', env, { sky: { zenith_color: [0, 0, 1.5, 1] } }, false],
  ['key background beside sky horizon', env,
    { sky: { horizon_color: [0, 0, 0, 1] }, time_of_day: { start_hour: 0 },
      keys: [{ hour: 6, background_color: [0, 0, 0, 1] }] }, false],
  ['key background beside another key horizon', env,
    { time_of_day: { start_hour: 0 },
      keys: [{ hour: 6, background_color: [0, 0, 0, 1] }, { hour: 9, horizon_color: [0, 0, 0, 1] }] },
    false],
  ['key background and horizon on one key', env,
    { time_of_day: { start_hour: 0 },
      keys: [{ hour: 6, background_color: [0, 0, 0, 1], horizon_color: [0, 0, 0, 1] }] }, false],
  ['sky preset a number', env, { sky: { preset: 3 } }, false],
  ['keys an object', env, { time_of_day: { start_hour: 0 }, keys: {} }, false],
];

test("the authority answers every schema instance as the schema does", () => {
  assert.equal(cases.length, 45);
  for (const [name, where, instance, valid] of cases) {
    const done = where === env
      ? ingest(world(undefined, [light(2, "sun")]), [{ SetEnvironment: { env: { "ext-atmosphere": instance } } }])
      : ingest(world({ "ext-atmosphere": { time_of_day: { start_hour: 12 } } }, [light(2, "sun")]),
        [{ ModifyEntity: { id: "sun", patch: { "ext-atmosphere": instance } } }]);
    assert.equal(done.ok, valid, `${name}: ${valid ? "refused" : "committed"}: ${JSON.stringify(done.ok ? done.warnings : /** @type {any} */ (done).errors)}`);
  }
});

test("keys out of order refuse, the rule the schema cannot hold", () => {
  const done = ingest(world(undefined, []), [{
    SetEnvironment: { env: { "ext-atmosphere": { time_of_day: { start_hour: 0 }, keys: [{ hour: 9 }, { hour: 6 }] } } },
  }]);
  assert.equal(done.ok, false);
  assert.deepEqual(/** @type {any} */ (done).errors, ["op 0: /ext-atmosphere/keys/1/hour: key hours must be strictly increasing"]);
  const equal = ingest(world(undefined, []), [{
    SetEnvironment: { env: { "ext-atmosphere": { time_of_day: { start_hour: 0 }, keys: [{ hour: 6 }, { hour: 6 }] } } },
  }]);
  assert.equal(equal.ok, false, "two keys at one hour are not strictly increasing");
});

test("each refusal case in the suite trips the one rule it names", () => {
  const base = worldOf(suite.base);
  for (const c of suite.cases) {
    if (c.expect.result !== "refused") continue;
    const done = ingest(base, c.batch);
    assert.equal(done.ok, false, c.name);
    assert.equal(/** @type {any} */ (done).errors.length, 1, `${c.name}: ${JSON.stringify(/** @type {any} */ (done).errors)}`);
  }
});

test("the suite's base holds true copies: a batch elsewhere commits with no ext-atmosphere warning", () => {
  const done = ingest(worldOf(suite.base), elsewhere);
  assert.equal(done.ok, true);
  assert.deepEqual(atmosphereWarnings(done.warnings), []);
});

test("start_hour 24 commits, and meta.time_of_day 0 is its true copy", () => {
  const done = ingest(worldOf(suite.base), [{
    ModifyWorld: { patch: { meta: { time_of_day: 0 }, environment: { "ext-atmosphere": { time_of_day: { start_hour: 24 } } } } },
  }]);
  assert.equal(done.ok, true);
  assert.ok(!done.warnings.some((w) => w.includes("meta.time_of_day")), JSON.stringify(done.warnings));
});

test("an absent covered copy warns", () => {
  const done = ingest(worldOf(suite.base), [
    { ModifyWorld: { patch: { meta: { time_of_day: null }, environment: { ambient_intensity: null } } } },
    { ModifyEntity: { id: "sun", patch: { light: { direction: null } } } },
  ]);
  assert.equal(done.ok, true);
  const warnings = atmosphereWarnings(done.warnings);
  for (const copy of ["meta.time_of_day", "environment.ambient_intensity", "entity 'sun' light.direction"]) {
    assert.ok(warnings.some((w) => w.startsWith(`ext-atmosphere: ${copy} is absent, but the block gives`)), `${copy}: ${JSON.stringify(warnings)}`);
  }
  assert.equal(warnings.length, 3, JSON.stringify(warnings));
});

test("only the driven sun's copies are compared, and an uncovered colour is not", () => {
  const block = { sun: { altitude_deg: 90, azimuth_deg: 0, illuminance: 1000 } };
  const w = world({ "ext-atmosphere": { time_of_day: { start_hour: 12 } } }, [light(2, "sun", block), { ...light(3, "other", block), light: { light_type: "directional", intensity: 5, direction: [1, 0, 0], color: [1, 0, 0, 1] } }]);
  const done = ingest(w, elsewhere);
  assert.equal(done.ok, true);
  assert.deepEqual(atmosphereWarnings(done.warnings).filter((w) => !w.includes("meta.time_of_day")), []);
});

// "Whichever … the batch changed": a rule fires when the batch changed
// one of its participants, and a world that already breaks it (after a
// merge, or a writer that checks nothing) takes a batch elsewhere.

test("keys with no time_of_day block: an untouched world commits, a batch changing the keys refuses", () => {
  const w = world({ "ext-atmosphere": { keys: [{ hour: 6, fog_density: 0.1 }] } }, []);
  assert.equal(ingest(w, elsewhere).ok, true);
  const done = ingest(w, [{ ModifyWorld: { patch: { environment: { "ext-atmosphere": { keys: [{ hour: 7, fog_density: 0.1 }] } } } } }]);
  assert.deepEqual(/** @type {any} */ (done).errors, ["op 0: /environment/ext-atmosphere/time_of_day: keys need a time_of_day block"]);
});

test("an hour-form sun with no time_of_day block: an untouched world commits, a batch changing the sun refuses", () => {
  const w = world(undefined, [light(2, "sun", { sun: { latitude_deg: 10, illuminance: 1000 } })]);
  assert.equal(ingest(w, elsewhere).ok, true);
  const done = ingest(w, [{ ModifyEntity: { id: "sun", patch: { "ext-atmosphere": { sun: { latitude_deg: 20, illuminance: 1000 } } } } }]);
  assert.deepEqual(/** @type {any} */ (done).errors, ["op 0: /ext-atmosphere/sun: an hour-form sun block needs the environment's time_of_day block"]);
  const fixed = ingest(w, [{ ModifyEntity: { id: "sun", patch: { "ext-atmosphere": { sun: { altitude_deg: 20, azimuth_deg: 0, illuminance: 1000 } } } } }]);
  assert.equal(fixed.ok, true, "a fixed-form sun needs no time_of_day block");
});

test("two suns: an untouched world commits, a batch altering either block refuses", () => {
  const sun = { sun: { altitude_deg: 30, azimuth_deg: 90, illuminance: 1000 } };
  const w = world(undefined, [light(2, "sun", sun), light(3, "fill", sun)]);
  assert.equal(ingest(w, elsewhere).ok, true);
  const altered = ingest(w, [{ ModifyEntity: { id: "sun", patch: { "ext-atmosphere": { sun: { ...sun.sun, illuminance: 2000 } } } } }]);
  assert.deepEqual(/** @type {any} */ (altered).errors, ["op 0: /ext-atmosphere/sun: a second sun block: entity 3 already carries one"]);
  const removed = ingest(w, [{ ModifyEntity: { id: "fill", patch: { "ext-atmosphere": null } } }]);
  assert.equal(removed.ok, true, "a batch that leaves one sun commits");
});

test("a sun block on a point light: an untouched world commits, a batch changing the light or the block refuses", () => {
  const sun = { sun: { altitude_deg: 30, azimuth_deg: 90, illuminance: 1000 } };
  const w = world(undefined, [light(2, "lamp", sun, "point")]);
  assert.equal(ingest(w, elsewhere).ok, true);
  const brighter = ingest(w, [{ ModifyEntity: { id: "lamp", patch: { light: { intensity: 900 } } } }]);
  assert.equal(brighter.ok, true, "the light's type did not change");
  const spot = ingest(w, [{ ModifyEntity: { id: "lamp", patch: { light: { light_type: "spot" } } } }]);
  assert.deepEqual(/** @type {any} */ (spot).errors, ["op 0: /light/light_type: a sun block needs a directional light"]);
  const unlit = ingest(world(undefined, [light(2, "sun", sun)]), [{ ModifyEntity: { id: "sun", patch: { light: null } } }]);
  assert.deepEqual(/** @type {any} */ (unlit).errors, ["op 0: /light: a sun block needs a directional light"]);
  const spawned = ingest(world(undefined, []), [{ SpawnEntity: { entity: { name: "orb", "ext-atmosphere": sun } } }]);
  assert.deepEqual(/** @type {any} */ (spawned).errors, ["op 0: /ext-atmosphere/sun: a sun block needs a directional light"]);
  const fixedUp = ingest(w, [{ ModifyEntity: { id: "lamp", patch: { light: { light_type: "directional" } } } }]);
  assert.equal(fixedUp.ok, true, "a batch that repairs the world commits");
});

test("a block the batch changed and changed back is not a change", () => {
  const sun = { sun: { altitude_deg: 30, azimuth_deg: 90, illuminance: 1000 } };
  const w = world(undefined, [light(2, "sun", sun), light(3, "fill", sun)]);
  const done = ingest(w, [
    { ModifyEntity: { id: "sun", patch: { "ext-atmosphere": { sun: { ...sun.sun, illuminance: 2000 } } } } },
    { ModifyEntity: { id: "sun", patch: { "ext-atmosphere": sun } } },
  ]);
  assert.equal(done.ok, true);
});

test("the value checks reach a Batch op's inner ops and a SpawnEntity", () => {
  const w = world({ "ext-atmosphere": { time_of_day: { start_hour: 12 } } }, []);
  const inner = ingest(w, [{ Batch: { ops: [{ SetEnvironment: { env: { "ext-atmosphere": { time_of_day: { start_hour: 12, rat: 1 } } } } }] } }]);
  assert.deepEqual(/** @type {any} */ (inner).errors, ["op 0: /ext-atmosphere/time_of_day/rat: unknown ext-atmosphere field"]);
  const spawn = ingest(w, [{ SpawnEntity: { entity: { name: "sun", light: { light_type: "directional" }, "ext-atmosphere": { sun: { latitude_deg: 0, illuminance: -1 } } } } }]);
  assert.deepEqual(/** @type {any} */ (spawn).errors, ["op 0: /ext-atmosphere/sun/illuminance: expected a number of at least 0"]);
});

test("a ModifyWorld without environment, and a ModifyEntity without the key, do not check a block already there", () => {
  const w = world({ "ext-atmosphere": { time_of_day: { start_hour: 12, rat: 1 } } }, [light(2, "sun", { sun: { latitude_deg: 0, illuminance: 1, lat: 3 } })]);
  assert.equal(ingest(w, [{ ModifyWorld: { patch: { meta: { name: "renamed" } } } }]).ok, true);
  assert.equal(ingest(w, [{ ModifyEntity: { id: "sun", patch: { light: { intensity: 5 } } } }]).ok, true);
  const fog = ingest(w, [{ SetEnvironment: { env: { fog_density: 0.01 } } }]);
  assert.equal(fog.ok, false, "a SetEnvironment commits the merged whole, block and all");
});

test("a sun block in a creation's part or an instance override is carried unchecked", () => {
  const w = world(undefined, []);
  const done = ingest(w, [{ ModifyWorld: { patch: { creations: [{ id: 1, name: "post", bbox_half: [0.1, 0.5, 0.1], entities: [], parts: [
    { id: 1, name: "pole", "ext-atmosphere": { sun: { bogus: true } } },
  ] }] } } }]);
  assert.equal(done.ok, true);
});

test("the sun's copies are compared whatever the environment holds", () => {
  const fixed = [{ ModifyEntity: { id: "sun", patch: { "ext-atmosphere": { sun: { altitude_deg: 30, azimuth_deg: 90, illuminance: 500 } } } } }];
  for (const [what, environment] of [["no environment", undefined], ["an environment without the block", { ambient_intensity: 3 }], ["an empty block", { "ext-atmosphere": {} }]]) {
    const done = ingest(world(environment, [light(2, "sun")]), fixed);
    assert.equal(done.ok, true, what);
    const warnings = atmosphereWarnings(done.warnings);
    assert.ok(warnings.some((w) => w.startsWith("ext-atmosphere: entity 'sun' light.direction is [0, -1, 0]")), `${what}: ${JSON.stringify(warnings)}`);
    assert.ok(warnings.some((w) => w.startsWith("ext-atmosphere: entity 'sun' light.intensity is 1000")), `${what}: ${JSON.stringify(warnings)}`);
    assert.equal(warnings.length, 2, `${what}: ${JSON.stringify(warnings)}`);
  }
});

test("a world holding two entities of one id never makes ingest throw; the evaluator's sun is compared", () => {
  const w = worldOf({
    version: 3,
    meta: { name: "twins" },
    entities: [
      { id: 1, name: "ground" },
      { id: 2, name: "sun", light: { light_type: "directional", intensity: 1, direction: [0, -1, 0] },
        "ext-atmosphere": { sun: { illuminance: 1, altitude_deg: 90, azimuth_deg: 0 } } },
      { id: 2, name: "twin" },
    ],
  });
  const done = ingest(w, [{ ModifyEntity: { id: "ground", patch: { name: "floor" } } }]);
  assert.equal(done.ok, true);
  assert.deepEqual(atmosphereWarnings(done.warnings), [], "the first entity of id 2 is the driven sun, and its copies are true");
});

test("a cross-field refusal inside a Batch takes its frame from the inner op", () => {
  const base = worldOf(suite.base);
  const sunFixed = { ModifyEntity: { id: "sun", patch: { "ext-atmosphere": { sun: { altitude_deg: 30, azimuth_deg: 90, illuminance: 500 } } } } };
  const keys = ingest(base, [sunFixed, { Batch: { ops: [{ ModifyWorld: { patch: { environment: { "ext-atmosphere": { time_of_day: null } } } } }] } }]);
  assert.deepEqual(/** @type {any} */ (keys).errors, ["op 1: /environment/ext-atmosphere/time_of_day: keys need a time_of_day block"]);
  const point = ingest(base, [{ Batch: { ops: [{ ModifyEntity: { id: "sun", patch: { light: { light_type: "point" } } } }] } }]);
  assert.deepEqual(/** @type {any} */ (point).errors, ["op 0: /light/light_type: a sun block needs a directional light"]);
  const nested = ingest(base, [{ Batch: { ops: [
    { ModifyEntity: { id: "ground", patch: { name: "floor" } } },
    { Batch: { ops: [{ ModifyEntity: { id: "sun", patch: { light: null } } }] } },
  ] } }]);
  assert.deepEqual(/** @type {any} */ (nested).errors, ["op 0: /light: a sun block needs a directional light"]);
});

// "The sun's light": an implementing authority does not check a sun
// block inside a creation's part, count it under the cross-field rules,
// or warn about it.
/** @param {any} block */
const kit = (block) => ({ id: 1, name: "lampkit", bbox_half: [1, 1, 1], entities: [], parts: [{ ...light(1, "lamp"), "ext-atmosphere": block }] });

test("a creation part's malformed sun block is admitted with no atmosphere error or warning", () => {
  const done = ingest(world(undefined, []), [
    { ModifyWorld: { patch: { creations: [kit({ sun: { bogus: true, illuminance: -1, altitude_deg: 200 } })] } } },
    { SpawnEntity: { entity: { id: 12, name: "kit", instance_of: { creation: 1 } } } },
  ]);
  assert.equal(done.ok, true, JSON.stringify(done));
  assert.deepEqual(atmosphereWarnings(done.warnings), []);
});

test("one ordinary sun and a creation part's sun block are not two lights with a sun block", () => {
  // The ordinary sun's copies are true at t = 0: straight down, 800 lux.
  const sun = { ...light(2, "sun"), light: { light_type: "directional", intensity: 800, direction: [0, -1, 0] }, "ext-atmosphere": { sun: { altitude_deg: 90, azimuth_deg: 0, illuminance: 800 } } };
  const part = kit({ sun: { altitude_deg: 45, azimuth_deg: 90, illuminance: 5000 } });
  const instance = { SpawnEntity: { entity: { id: 12, name: "kit", instance_of: { creation: 1 } } } };
  // The creation comes in beside the sun, and the sun beside the creation.
  const first = ingest(world(undefined, [sun]), [{ ModifyWorld: { patch: { creations: [part] } } }, instance]);
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.deepEqual(atmosphereWarnings(first.warnings), []);
  const withKit = foldLog(parseManifest(JSON.stringify({ version: 3, meta: { name: "kit" }, entities: [{ id: 1, name: "ground" }, { id: 12, name: "kit", instance_of: { creation: 1 } }], creations: [part], next_entity_id: 20 })), []);
  const second = ingest(withKit, [{ SpawnEntity: { entity: sun } }]);
  assert.equal(second.ok, true, JSON.stringify(second));
  assert.deepEqual(atmosphereWarnings(second.warnings), []);
});

test("a malformed sun block in an instance's override is admitted with no atmosphere error or warning", () => {
  const plain = { id: 1, name: "lampkit", bbox_half: [1, 1, 1], entities: [], parts: [light(1, "lamp")] };
  const done = ingest(world(undefined, []), [
    { ModifyWorld: { patch: { creations: [plain] } } },
    { SpawnEntity: { entity: { id: 12, name: "kit", instance_of: { creation: 1, overrides: [
      { part: "lamp", patch: { "ext-atmosphere": { sun: { bogus: true, illuminance: -1 } } } },
    ] } } } },
  ]);
  assert.equal(done.ok, true, JSON.stringify(done));
  assert.deepEqual(atmosphereWarnings(done.warnings), []);
});
