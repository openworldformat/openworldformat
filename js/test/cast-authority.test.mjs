// The ext-cast implementing authority (spec/extensions/cast.md, "Intake"):
// the block read as the extension schema pins it, a relationship to the
// entity itself, a `to` inside a creation's part or an override patch, and
// the two warnings — on a `to` the batch's delete left dangling (an entity
// the batch made and deleted again included), and on a relationship an
// edit writes to an entity number that no entity holds — each given once,
// on that batch alone. The suite's cases are in
// conformance/authoring/cases.json, run by authoring-outcomes.test.mjs;
// these are the edges around them.

import test from "node:test";
import assert from "node:assert/strict";

import { foldLog, ingest, parseManifest } from "../src/index.js";

/** @param {any} manifest */
const worldOf = (manifest) => foldLog(parseManifest(JSON.stringify(manifest)), []);

/** A small world: a ground, a crate with an apple on it, a lamp, a keeper
 * whose block names the crate and the apple. `extra` adds entities.
 * @param {any[]} [extra] */
function yard(extra = []) {
  return worldOf({
    version: 3,
    meta: { name: "cast-edges" },
    entities: [
      { id: 1, name: "ground", shape: { Plane: { x: 20, z: 20 } } },
      { id: 2, name: "crate", shape: { Cuboid: { x: 1, y: 1, z: 1 } } },
      { id: 3, name: "apple", parent: 2, shape: { Sphere: { radius: 0.1 } } },
      { id: 4, name: "lamp", shape: { Cylinder: { radius: 0.1, height: 1 } } },
      { id: 5, name: "keeper", "ext-cast": { role: "yard keeper", relationships: [{ to: 2, kind: "looks after" }, { to: 3, kind: "guards" }] } },
      ...extra,
    ],
    next_entity_id: 10,
  });
}

/** @param {string[]} warnings */
const castWarnings = (warnings) => warnings.filter((w) => w.includes("ext-cast relationship"));
/** @param {any} block */
const modifyLamp = (block) => [{ ModifyEntity: { id: "lamp", patch: { "ext-cast": block } } }];
/** The receipt's two ext-cast warnings, in the words every reference
 *  gives them: a `to` the batch deleted, and one written to an entity
 *  number that no entity holds (as a `look_at` target written that way is
 *  warned of). */
const gone = (holder, to) => `Entity '${holder}' has an ext-cast relationship to entity ${to}, which this batch deleted (it names nothing until repointed or dropped)`;
const missing = (holder, to) => `Entity '${holder}' has an ext-cast relationship to entity ${to}, which is not in the world (it names nothing until repointed or dropped)`;
/** An entity the batch makes (it takes the next id, 10), an edit that
 *  relates the lamp to it by name, and the delete that takes it again. */
const make = { SpawnEntity: { entity: { name: "k" } } };
const relate = { ModifyEntity: { id: "lamp", patch: { "ext-cast": { relationships: [{ to: "k", kind: "leans on" }] } } } };
const unmake = { DeleteEntity: { id: "k" } };
const nudge = { ModifyEntity: { id: "lamp", patch: { transform: { position: [1, 0, 0] } } } };

// What the schema's Cast and Relationship definitions admit and refuse,
// and the pointer of the refusal (relative to the patch).
const blocks = [
  ["the page's example", { role: "lone old fisherman", prominence: "supporting", traits: ["few words", "stubborn"], relationships: [{ to: 2, kind: "owes money to" }, { to: 1, kind: "brother", note: "they have not spoken in years" }] }, null],
  ["an empty block", {}, null],
  ["each prominence", { prominence: "lead" }, null],
  ["background", { prominence: "background" }, null],
  ["empty lists", { traits: [], relationships: [] }, null],
  ["a to by name", { relationships: [{ to: "crate", kind: "looks after" }] }, null],
  ["a to of id 0", { relationships: [{ to: 0, kind: "rival" }] }, null],
  ["an empty kind", { relationships: [{ to: 2, kind: "" }] }, null],
  ["an empty role", { role: "" }, null],
  ["a trait twice", { traits: ["stubborn", "stubborn"] }, null],
  ["an empty trait", { traits: [""] }, null],
  ["two relationships to one entity", { relationships: [{ to: 2, kind: "sister" }, { to: 2, kind: "rival" }] }, null],
  ["schedule", { role: "fisherman", schedule: [] }, "/ext-cast/schedule: unknown ext-cast field"],
  ["a misspelt key", { rol: "fisherman" }, "/ext-cast/rol: unknown ext-cast field"],
  ["two unknown keys: the first in code-point order", { zeta: 1, role: "x", alpha: 2 }, "/ext-cast/alpha: unknown ext-cast field"],
  ["a misspelt relationship key", { relationships: [{ to: 2, kind: "sister", notes: "x" }] }, "/ext-cast/relationships/0/notes: unknown ext-cast field"],
  ["no to", { relationships: [{ kind: "sister" }] }, "/ext-cast/relationships/0/to: to is required"],
  ["no kind", { relationships: [{ to: 2 }] }, "/ext-cast/relationships/0/kind: kind is required"],
  ["a null to", { relationships: [{ to: null, kind: "sister" }] }, "/ext-cast/relationships/0/to: to is required"],
  ["a null kind", { relationships: [{ to: 2, kind: null }] }, "/ext-cast/relationships/0/kind: kind is required"],
  ["a role of the wrong type", { role: 5 }, "/ext-cast/role: expected a string"],
  ["a null role", { role: null }, "/ext-cast/role: expected a string"],
  ["a null note", { relationships: [{ to: 2, kind: "sister", note: null }] }, "/ext-cast/relationships/0/note: expected a string"],
  ["a null prominence", { prominence: null }, "/ext-cast/prominence: expected lead, supporting or background"],
  ["a null traits", { traits: null }, "/ext-cast/traits: expected a list of strings"],
  ["a null relationships", { relationships: null }, "/ext-cast/relationships: expected a list of relationships"],
  ["an unlisted prominence", { prominence: "star" }, "/ext-cast/prominence: expected lead, supporting or background"],
  ["a prominence of the wrong type", { prominence: 1 }, "/ext-cast/prominence: expected lead, supporting or background"],
  ["traits not a list", { traits: "stubborn" }, "/ext-cast/traits: expected a list of strings"],
  ["a trait not a string", { traits: ["stubborn", 3] }, "/ext-cast/traits/1: expected a string"],
  ["a null trait", { traits: [null] }, "/ext-cast/traits/0: expected a string"],
  ["relationships not a list", { relationships: { to: 2, kind: "sister" } }, "/ext-cast/relationships: expected a list of relationships"],
  ["a relationship not an object", { relationships: ["sister"] }, "/ext-cast/relationships/0: expected an object"],
  ["a null relationship", { relationships: [null] }, "/ext-cast/relationships/0: expected an object"],
  ["a fraction", { relationships: [{ to: 1.5, kind: "sister" }] }, "/ext-cast/relationships/0/to: expected an entity id (an integer of 0 or more) or a name"],
  ["below 0", { relationships: [{ to: -1, kind: "sister" }] }, "/ext-cast/relationships/0/to: expected an entity id (an integer of 0 or more) or a name"],
  ["an empty name", { relationships: [{ to: "", kind: "sister" }] }, "/ext-cast/relationships/0/to: expected an entity id (an integer of 0 or more) or a name"],
  ["a boolean", { relationships: [{ to: true, kind: "sister" }] }, "/ext-cast/relationships/0/to: expected an entity id (an integer of 0 or more) or a name"],
  ["a kind of the wrong type", { relationships: [{ to: 2, kind: 3 }] }, "/ext-cast/relationships/0/kind: expected a string"],
  ["a note of the wrong type", { relationships: [{ to: 2, kind: "sister", note: 7 }] }, "/ext-cast/relationships/0/note: expected a string"],
  ["a string block", "fisherman", "/ext-cast: expected an object"],
  ["a list block", [], "/ext-cast: expected an object"],
  ["a number block", 5, "/ext-cast: expected an object"],
];

test("ext-cast: the block is admitted and refused as the schema pins it, at its pointer", () => {
  for (const [name, block, error] of blocks) {
    const r = /** @type {any} */ (ingest(yard(), modifyLamp(block)));
    if (error === null) {
      assert.equal(r.ok, true, `${name}: ${r.errors}`);
    } else {
      assert.equal(r.ok, false, `${name}: committed`);
      assert.deepEqual(r.errors, [`op 0: ${error}`], name);
    }
  }
});

test("ext-cast: the same checks reach a spawn's entity, a creation's part and every override patch", () => {
  const part = (block) => [{ ModifyWorld: { patch: { creations: [{ id: 1, name: "post", bbox_half: [0.1, 0.5, 0.1], entities: [], parts: [{ id: 1, name: "pole", "ext-cast": block }] }] } } }];
  const override = (block) => ({ creation: 1, overrides: [{ part: "pole", patch: { "ext-cast": block } }] });
  const bad = { rol: "x" };
  const cases = [
    [[{ SpawnEntity: { entity: { name: "k", "ext-cast": bad } } }], "/ext-cast/rol"],
    [part(bad), "/creations/0/parts/0/ext-cast/rol"],
    [[{ SpawnEntity: { entity: { name: "k", instance_of: override(bad) } } }], "/instance_of/overrides/0/patch/ext-cast/rol"],
    [[{ ModifyEntity: { id: "lamp", patch: { instance_of: override(bad) } } }], "/instance_of/overrides/0/patch/ext-cast/rol"],
    [[{ ModifyWorld: { patch: { creations: [{ id: 1, name: "post", bbox_half: [0.1, 0.5, 0.1], entities: [], parts: [{ id: 1, name: "first", instance_of: override(bad) }] }] } } }], "/creations/0/parts/0/instance_of/overrides/0/patch/ext-cast/rol"],
  ];
  for (const [batch, pointer] of cases) {
    const r = /** @type {any} */ (ingest(yard(), batch));
    assert.deepEqual(r.errors, [`op 0: ${pointer}: unknown ext-cast field`]);
  }
});

test("ext-cast: any to inside a creation's part or an override patch is refused; the rest of the block is admitted there", () => {
  const to = [{ to: 2, kind: "x" }];
  const part = (rel) => [{ ModifyWorld: { patch: { creations: [{ id: 1, name: "post", bbox_half: [0.1, 0.5, 0.1], entities: [], parts: [{ id: 1, name: "pole", "ext-cast": { role: "pole", prominence: "background", traits: ["old"], relationships: rel } }] }] } } }];
  assert.equal(ingest(yard(), part([])).ok, true);
  for (const rel of [to, [{ to: "crate", kind: "x" }], [{ to: 0, kind: "x" }], [{ to: -1, kind: "x" }]]) {
    const r = /** @type {any} */ (ingest(yard(), part(rel)));
    assert.deepEqual(r.errors, ["op 0: /creations/0/parts/0/ext-cast/relationships/0/to: no to inside a creation's part or an override patch"]);
  }
  const spawn = (patch) => [{ SpawnEntity: { entity: { name: "k", instance_of: { creation: 1, overrides: [{ part: "pole", patch }] } } } }];
  assert.equal(/** @type {any} */ (ingest(yard(), [...part([]), ...spawn({ "ext-cast": { role: "gate pole" } })])).ok, true);
  assert.equal(/** @type {any} */ (ingest(yard(), [...part([]), ...spawn({ "ext-cast": null })])).ok, true);
  const r = /** @type {any} */ (ingest(yard(), [...part([]), ...spawn({ "ext-cast": { relationships: to } })]));
  assert.deepEqual(r.errors, ["op 1: /instance_of/overrides/0/patch/ext-cast/relationships/0/to: no to inside a creation's part or an override patch"]);
});

test("ext-cast: a relationship to the entity itself is refused however the to names it", () => {
  const self = "/ext-cast/relationships/0/to: a relationship to the entity itself";
  const runs = [
    [modifyLamp({ relationships: [{ to: 4, kind: "x" }] }), `op 0: ${self}`],
    [modifyLamp({ relationships: [{ to: "lamp", kind: "x" }] }), `op 0: ${self}`],
    [[{ ModifyEntity: { id: "lamp", patch: { name: "lantern", "ext-cast": { relationships: [{ to: "lantern", kind: "x" }] } } } }], `op 0: ${self}`],
    [[{ ModifyEntity: { id: "lamp", patch: { name: "lantern" } } }, ...modifyLamp({ relationships: [{ to: "lantern", kind: "x" }] }).map((op) => ({ ModifyEntity: { ...op.ModifyEntity, id: 4 } }))], `op 1: ${self}`],
    [[{ SpawnEntity: { entity: { name: "k", "ext-cast": { relationships: [{ to: "k", kind: "x" }] } } } }], `op 0: ${self}`],
    [[{ SpawnEntity: { entity: { id: 12, name: "k", "ext-cast": { relationships: [{ to: 12, kind: "x" }] } } } }], `op 0: ${self}`],
    [[{ Batch: { ops: [{ SpawnEntity: { entity: { name: "k" } } }, { ModifyEntity: { id: "k", patch: { "ext-cast": { relationships: [{ to: "k", kind: "x" }] } } } }] } }], `op 0: ${self}`],
  ];
  for (const [batch, error] of runs) {
    const r = /** @type {any} */ (ingest(yard(), batch));
    assert.deepEqual(r.errors, [error], JSON.stringify(batch));
  }
  // A spawn without an explicit id gets the next one: a `to` by that id
  // written before it exists names an entity the world does not hold yet.
  assert.equal(ingest(yard(), [{ SpawnEntity: { entity: { name: "k", "ext-cast": { relationships: [{ to: 4, kind: "x" }] } } } }]).ok, true);
});

test("ext-cast: a to a batch's delete left dangling is warned of on that batch, and only there", () => {
  const world = yard();
  const del = /** @type {any} */ (ingest(world, [{ DeleteEntity: { id: "crate" } }]));
  assert.equal(del.ok, true);
  // The crate and the apple on it went: the keeper names both.
  assert.deepEqual(castWarnings(del.warnings), [
    "Entity 'keeper' has an ext-cast relationship to entity 2, which this batch deleted (it names nothing until repointed or dropped)",
    "Entity 'keeper' has an ext-cast relationship to entity 3, which this batch deleted (it names nothing until repointed or dropped)",
  ]);
  assert.deepEqual(del.state.byId.get(5)["ext-cast"].relationships.map((/** @type {any} */ r) => r.to), [2, 3]);
  // The next, unrelated batch does not repeat it.
  const next = /** @type {any} */ (ingest(del.state, [{ ModifyEntity: { id: "lamp", patch: { transform: { position: [1, 0, 0] } } } }]));
  assert.equal(next.ok, true);
  assert.deepEqual(castWarnings(next.warnings), []);
  // Deleting the holder warns of nothing; nor does deleting both ends.
  assert.deepEqual(castWarnings(/** @type {any} */ (ingest(world, [{ DeleteEntity: { id: "keeper" } }])).warnings), []);
  assert.deepEqual(castWarnings(/** @type {any} */ (ingest(world, [{ DeleteEntity: { id: "keeper" } }, { DeleteEntity: { id: "crate" } }])).warnings), []);
  // A to by an id no entity held before the batch is the edit's own to
  // warn of, in the edit's words — not the batch's delete's.
  assert.deepEqual(castWarnings(/** @type {any} */ (ingest(world, modifyLamp({ relationships: [{ to: 99, kind: "x" }] }))).warnings), [missing("lamp", 99)]);
  // Inside a Batch op, the same.
  const inner = /** @type {any} */ (ingest(world, [{ Batch: { ops: [{ DeleteEntity: { id: "apple" } }] } }]));
  assert.deepEqual(castWarnings(inner.warnings), [
    "Entity 'keeper' has an ext-cast relationship to entity 3, which this batch deleted (it names nothing until repointed or dropped)",
  ]);
});

test("ext-cast: a relationship an edit writes to an entity number that no entity holds commits, with one warning on that batch alone", () => {
  const world = yard();
  const written = { relationships: [{ to: 99, kind: "waits for" }] };
  // Before, this committed as written and nothing was said. Now the
  // receipt carries exactly one warning, the only one, naming the holder
  // and the number — the words the core gives a look_at target written
  // that way — and the relationship commits as written.
  const done = /** @type {any} */ (ingest(world, modifyLamp(written)));
  assert.equal(done.ok, true);
  assert.deepEqual(done.warnings, [missing("lamp", 99)]);
  assert.deepEqual(done.state.byId.get(4)["ext-cast"], written);
  // The control: written to an entity the world holds, by id or by name,
  // nothing is said.
  for (const to of [2, "crate"]) {
    assert.deepEqual(/** @type {any} */ (ingest(world, modifyLamp({ relationships: [{ to, kind: "waits for" }] }))).warnings, [], `${to}`);
  }
  // Once: the edit that wrote it belongs to an earlier batch, so a later
  // batch does not repeat it, though the relationship still dangles.
  assert.deepEqual(/** @type {any} */ (ingest(done.state, [nudge])).warnings, []);
  // One warning for the edit: a relationship beside it that resolves adds
  // none, here on a spawn, which the warning names by its own name.
  const spawn = /** @type {any} */ (ingest(world, [{ SpawnEntity: { entity: { name: "k", "ext-cast": { relationships: [{ to: 99, kind: "x" }, { to: "lamp", kind: "x" }] } } } }]));
  assert.deepEqual(spawn.warnings, [missing("k", 99)]);
  // Each relationship written to a number no entity holds is warned of
  // once, as each one a delete leaves dangling is.
  assert.deepEqual(/** @type {any} */ (ingest(world, modifyLamp({ relationships: [{ to: 98, kind: "x" }, { to: 99, kind: "x" }] }))).warnings, [missing("lamp", 98), missing("lamp", 99)]);
  // Inside a Batch, at every depth, the same, once.
  const nested = /** @type {any} */ (ingest(world, [{ Batch: { ops: [{ Batch: { ops: modifyLamp(written) } }] } }]));
  assert.deepEqual(nested.warnings, [missing("lamp", 99)]);
  // What the batch leaves is what is warned of: a later op of the batch
  // that gives the number an entity resolves the relationship, and
  // nothing is said — as with a look_at.
  const later = /** @type {any} */ (ingest(world, [...modifyLamp({ relationships: [{ to: 10, kind: "x" }] }), { SpawnEntity: { entity: { id: 10, name: "post" } } }]));
  assert.equal(later.ok, true);
  assert.deepEqual(later.warnings, []);
  // A later edit of the batch that rewrites or clears the block decides:
  // nothing is left to warn of, and the same relationship sent twice is
  // warned of once.
  assert.deepEqual(/** @type {any} */ (ingest(world, [...modifyLamp(written), ...modifyLamp({ role: "lamp" })])).warnings, []);
  assert.deepEqual(/** @type {any} */ (ingest(world, [...modifyLamp(written), ...modifyLamp(null)])).warnings, []);
  assert.deepEqual(/** @type {any} */ (ingest(world, [...modifyLamp(written), ...modifyLamp(written)])).warnings, [missing("lamp", 99)]);
});

test("ext-cast: a batch that makes an entity, relates another to it and deletes it again warns once of the relationship left over", () => {
  const world = yard();
  // Before, the world before the batch never held the entity, so nothing
  // was said. Now the batch's delete left the relationship dangling, and
  // the receipt's one warning says so, in the delete's words.
  const done = /** @type {any} */ (ingest(world, [make, relate, unmake]));
  assert.equal(done.ok, true);
  assert.deepEqual(done.warnings, [gone("lamp", 10)]);
  assert.deepEqual(done.state.byId.get(4)["ext-cast"].relationships, [{ to: 10, kind: "leans on" }]);
  assert.equal(done.state.byId.has(10), false);
  // The controls: nothing is left over while the entity stands, and an
  // entity made and deleted with no relationship naming it warns of nothing.
  assert.deepEqual(/** @type {any} */ (ingest(world, [make, relate])).warnings, []);
  assert.deepEqual(/** @type {any} */ (ingest(world, [make, unmake])).warnings, []);
  // On that batch only: a later batch does not repeat it.
  assert.deepEqual(/** @type {any} */ (ingest(done.state, [nudge])).warnings, []);
  // A holder that went too warns of nothing.
  assert.deepEqual(/** @type {any} */ (ingest(world, [make, relate, unmake, { DeleteEntity: { id: "lamp" } }])).warnings, []);
  // Inside a Batch, at every depth, the same, once.
  for (const ops of [[make, relate, unmake], [{ Batch: { ops: [make, relate, unmake] } }]]) {
    assert.deepEqual(/** @type {any} */ (ingest(world, [{ Batch: { ops } }])).warnings, [gone("lamp", 10)]);
  }
  // By an explicit id, as by the name.
  assert.deepEqual(/** @type {any} */ (ingest(world, [
    { SpawnEntity: { entity: { id: 12, name: "k" } } },
    modifyLamp({ relationships: [{ to: 12, kind: "x" }] })[0],
    { DeleteEntity: { id: 12 } },
  ])).warnings, [gone("lamp", 12)]);
  // One warning where both could apply. A relationship written to the
  // number after the batch deleted it is the edit's, in the edit's words.
  assert.deepEqual(/** @type {any} */ (ingest(world, [make, unmake, modifyLamp({ relationships: [{ to: 10, kind: "x" }] })[0]])).warnings, [missing("lamp", 10)]);
  // One written to a number no entity held, which the batch then gives
  // an entity and deletes, is still said once, in the edit's words.
  assert.deepEqual(/** @type {any} */ (ingest(world, [
    ...modifyLamp({ relationships: [{ to: 10, kind: "x" }] }),
    { SpawnEntity: { entity: { id: 10, name: "k" } } },
    { DeleteEntity: { id: 10 } },
  ])).warnings, [missing("lamp", 10)]);
});

test("ext-cast: a fault among the edits that would warn refuses the batch at the fault, exactly as before, and nothing is warned", () => {
  const world = yard();
  const fault = modifyLamp({ prominence: "star" })[0];
  const at = "op 4: /ext-cast/prominence: expected lead, supporting or background";
  const after = /** @type {any} */ (ingest(world, [...modifyLamp({ relationships: [{ to: 99, kind: "x" }] }), make, relate, unmake, fault]));
  assert.deepEqual(after.errors, [at]);
  // Before them, the fault is still the one named, at its op.
  assert.deepEqual(/** @type {any} */ (ingest(world, [fault, make, relate, unmake])).errors, ["op 0: /ext-cast/prominence: expected lead, supporting or background"]);
  // Inside the Batch, after the inner ops that would warn.
  const inner = /** @type {any} */ (ingest(world, [nudge, { Batch: { ops: [make, relate, unmake, fault] } }]));
  assert.deepEqual(inner.errors, ["op 1: /ext-cast/prominence: expected lead, supporting or background"]);
  // Nothing changed, and there is no receipt to warn on.
  assert.equal(world.byId.get(4)["ext-cast"], undefined);
  assert.equal(world.byId.get(4).transform, undefined);
  assert.equal(world.nameToId.has("k"), false);
});

test("ext-cast: a world holding a block the authority would refuse loads, and an edit that does not carry the block leaves it", () => {
  const held = { rol: "keeper", relationships: [{ to: 6, kind: "is" }, "x"] };
  const world = yard([{ id: 6, name: "odd", "ext-cast": held }]);
  const r = /** @type {any} */ (ingest(world, [{ ModifyEntity: { id: "odd", patch: { transform: { position: [1, 0, 0] } } } }]));
  assert.equal(r.ok, true, `${r.errors}`);
  assert.deepEqual(r.state.byId.get(6)["ext-cast"], held);
  // An edit that carries it is read: clearing it with null is admitted.
  assert.equal(ingest(world, [{ ModifyEntity: { id: "odd", patch: { "ext-cast": null } } }]).ok, true);
  // A delete in that world still warns, and the odd block does not trip it.
  const del = /** @type {any} */ (ingest(world, [{ DeleteEntity: { id: "crate" } }]));
  assert.equal(del.ok, true);
});

test("ext-cast: a refusal inside a Batch refuses the whole batch and leaves nothing", () => {
  const world = yard();
  const r = /** @type {any} */ (ingest(world, [
    { ModifyEntity: { id: "crate", patch: { name: "hamper" } } },
    { Batch: { ops: [{ SpawnEntity: { entity: { name: "k" } } }, ...modifyLamp({ prominence: "star" })] } },
  ]));
  assert.deepEqual(r.errors, ["op 1: /ext-cast/prominence: expected lead, supporting or background"]);
  assert.equal(world.byId.get(2).name, "crate");
  assert.equal(world.nameToId.has("k"), false);
});
