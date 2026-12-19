// The ext-atmosphere authority (spec/extensions/atmosphere.md, "Intake")
// sees an edit inside a `Batch` as it sees one sent alone (spec/session.md:
// a Batch's inner ops are taken in order, each against a trial holding the
// earlier ones). A batch's edits sent one by one, grouped in one `Batch`,
// or grouped in a `Batch` inside a `Batch` commit or refuse alike, with
// the same world and the same warnings when they commit; when they
// refuse, a refusal names the same rule at the same pointer, and its op
// index is the sent op that holds the edit — every grouped edit is that
// one op. One difference is the rule: a `Batch` stops at its first
// refused inner op, so where two edits each fail by themselves a flat
// send lists both refusals and a grouped send only the first. A refusal
// from an inner edit points into that edit, with no `/Batch/ops/<i>`
// prefix, as the value checks already do.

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
const base = worldOf(suite.base);

/** @param {any[]} ops */
const grouped = (ops) => [{ Batch: { ops } }];
/** @param {any[]} ops */
const nested = (ops) => [{ Batch: { ops: [{ Batch: { ops } }] } }];

/** What a receipt says, with every op index read as `at`: the grouped
 * edits are all one sent op.
 * @param {any} done @param {number} at */
function receipt(done, at) {
  if (!done.ok) return { ok: false, errors: done.errors.map((/** @type {string} */ e) => e.replace(/^op \d+:/, `op ${at}:`)) };
  return {
    ok: true,
    warnings: done.warnings,
    world: JSON.stringify({ environment: done.state.environment, entities: done.state.entities, meta: done.state.scene?.meta }),
  };
}

/** Send `ops` flat, grouped and nested; all three receipts must match.
 * @param {any} world @param {any[]} ops @param {string} name */
function sameEveryWay(world, ops, name) {
  const flat = receipt(ingest(world, ops), 0);
  for (const [how, regroup] of /** @type {const} */ ([["grouped", grouped], ["nested two deep", nested]])) {
    assert.deepEqual(receipt(ingest(world, regroup(ops)), 0), flat, `${name}: ${how}`);
  }
  return flat;
}

/** A batch that touches nothing the extension reads. */
const ground = { ModifyEntity: { id: "ground", patch: { transform: { position: [0, -0.01, 0] } } } };

test("each authority case gives the same receipt sent flat, grouped in a Batch and nested two deep", () => {
  for (const c of suite.cases) {
    const flat = sameEveryWay(base, c.batch, c.name);
    assert.equal(flat.ok, c.expect.result === "committed", c.name);
  }
});

test("each authority case gives the same receipt with an unrelated edit before it in the Batch", () => {
  for (const c of suite.cases) sameEveryWay(base, [ground, ...c.batch], c.name);
});

test("a copy made untrue inside a Batch, beside an unrelated edit, is warned about as when sent alone", () => {
  const dim = { ModifyEntity: { id: "sun", patch: { light: { intensity: 5000 } } } };
  const flat = sameEveryWay(base, [ground, dim], "dimmed sun");
  assert.ok(flat.ok);
  const stale = /** @type {string[]} */ (flat.warnings).filter((w) => w.startsWith("ext-atmosphere:"));
  assert.deepEqual(stale, ["ext-atmosphere: entity 'sun' light.intensity is 5000, but the block gives 8000 at t = 0 (an untrue at-rest copy)"]);
});

test("a cross-field refusal from an inner edit beside an unrelated one names the sent op and points into the edit", () => {
  const point = { ModifyEntity: { id: "sun", patch: { light: { light_type: "point" } } } };
  const second = ingest(base, [ground, { Batch: { ops: [point, { ModifyEntity: { id: "ground", patch: { name: "floor" } } }] } }]);
  assert.deepEqual(/** @type {any} */ (second).errors, ["op 1: /light/light_type: a sun block needs a directional light"]);
  const deep = ingest(base, [ground, { Batch: { ops: [ground, { Batch: { ops: [point, ground] } }] } }]);
  assert.deepEqual(/** @type {any} */ (deep).errors, ["op 1: /light/light_type: a sun block needs a directional light"]);
});

// Two participants changed by two edits of one Batch: the refusal names
// the later edit, as it does when the two are sent apart, not whichever
// participant the rule happens to list last.

test("a sun block and then its light, changed by two inner edits, point at the light as when sent apart", () => {
  const w = worldOf({
    version: 3,
    meta: { name: "lamp" },
    entities: [{ id: 1, name: "ground" }, { id: 2, name: "lamp", light: { light_type: "point", intensity: 10 } }],
    next_entity_id: 10,
  });
  const ops = [
    { ModifyEntity: { id: "lamp", patch: { "ext-atmosphere": { sun: { altitude_deg: 30, azimuth_deg: 90, illuminance: 1000 } } } } },
    { ModifyEntity: { id: "lamp", patch: { light: { light_type: "spot" } } } },
  ];
  assert.deepEqual(/** @type {any} */ (ingest(w, ops)).errors, ["op 1: /light/light_type: a sun block needs a directional light"]);
  sameEveryWay(w, ops, "sun then light");
  for (const sent of [grouped(ops), nested(ops)]) {
    assert.deepEqual(/** @type {any} */ (ingest(w, sent)).errors, ["op 0: /light/light_type: a sun block needs a directional light"]);
  }
});

test("time_of_day removed and then the keys changed, by two inner edits, point at the keys' edit as when sent apart", () => {
  // The base's sun is in the hour form; fixed, it needs no time_of_day.
  const sunFixed = { ModifyEntity: { id: "sun", patch: { "ext-atmosphere": { sun: { altitude_deg: 30, azimuth_deg: 90, illuminance: 500 } } } } };
  const ops = [
    sunFixed,
    { ModifyWorld: { patch: { environment: { "ext-atmosphere": { time_of_day: null } } } } },
    { SetEnvironment: { env: { "ext-atmosphere": { keys: [{ hour: 6, fog_density: 0.02 }] } } } },
  ];
  assert.deepEqual(/** @type {any} */ (ingest(base, ops)).errors, ["op 2: /ext-atmosphere/time_of_day: keys need a time_of_day block"]);
  sameEveryWay(base, ops, "time_of_day then keys");
  // After an unrelated sent op, the grouped edits are all op 1.
  for (const sent of [[ground, ...grouped(ops)], [ground, ...nested(ops)]]) {
    assert.deepEqual(/** @type {any} */ (ingest(base, sent)).errors, ["op 1: /ext-atmosphere/time_of_day: keys need a time_of_day block"]);
  }
});
