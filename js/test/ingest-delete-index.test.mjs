// Delete-index and undo-journal invariants of `ingest`. spec/session.md
// "Authoring" says ops are taken in order against trials holding the
// earlier ops — a Batch's inner ops included, at every depth — and a
// structural failure refuses the whole batch with a reason per failing
// op. What it does not say, and this package adds: after a refused Batch
// the ops that follow meet the world as it stood before the Batch, a
// deleted id that is spawned again starts with no children, and inputs
// are never written. Every entity has its own id, name and position.

import test from "node:test";
import assert from "node:assert/strict";

import {
  foldLog, ingest, manifestText, parseManifest, toManifest,
} from "../src/index.js";

/** @param {any} manifest */
const worldOf = (manifest) => foldLog(parseManifest(JSON.stringify(manifest)), []);

/** Assert a committed receipt's whole canonical manifest and all three
 *  indexes against an explicit expected manifest.
 *  @param {any} done @param {any} expected */
function assertWorld(done, expected) {
  assert.equal(done.ok, true, done.ok ? "" : JSON.stringify(done.errors));
  if (!done.ok) return;
  assert.equal(manifestText(toManifest(done.state)), manifestText(expected));
  const entities = expected.entities;
  assert.deepEqual(done.state.entities.map((e) => e.id), entities.map((e) => e.id));
  assert.equal(done.state.byId.size, new Set(entities.map((e) => e.id)).size);
  for (const e of done.state.entities) assert.equal(done.state.byId.get(e.id), e);
  const uniqueNames = new Set(entities.map((e) => e.name));
  assert.equal(done.state.names.size, uniqueNames.size);
  assert.deepEqual([...done.state.names].sort(), [...uniqueNames].sort());
  // Name maps compare without regard to iteration order: the intake
  // maintains them incrementally (set/delete per edit), so their insertion
  // order can differ from a from-scratch rebuild. Compare as sorted pairs.
  const byName = (/** @type {[string, number][]} */ entries) =>
    [...entries].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const lastByName = new Map();
  for (const e of entities) lastByName.set(e.name, e.id);
  assert.deepEqual(byName(/** @type {any} */ (done.state.nameToId.entries())), byName(lastByName.entries()));
}

test("a deleted id spawned again does not inherit the deleted entity's children", () => {
  const simple = {
    version: 3,
    meta: { name: "fault-a" },
    entities: [{ id: 1, name: "r" }, { id: 2, name: "c", parent: 1 }],
    next_entity_id: 3,
  };
  const fourOps = [
    { DeleteEntity: { id: 1 } },
    { SpawnEntity: { entity: { id: 1, name: "r2", transform: { position: [1, 0, 0] } } } },
    { SpawnEntity: { entity: { id: 2, name: "c2", transform: { position: [2, 0, 0] } } } },
    { DeleteEntity: { id: 1 } },
  ];
  const expectedSimple = {
    version: 3,
    meta: { name: "fault-a" },
    entities: [{ id: 2, name: "c2", transform: { position: [2, 0, 0] } }],
    next_entity_id: 3,
  };
  const flat = ingest(worldOf(simple), fourOps);
  assertWorld(flat, expectedSimple);
  if (flat.ok) assert.equal(flat.state.appliedEdits, 4);
  const grouped = ingest(worldOf(simple), [{ Batch: { ops: fourOps } }]);
  assertWorld(grouped, expectedSimple);
  if (grouped.ok) assert.equal(grouped.state.appliedEdits, 1);

  // Grandchild case: 1:r, 2:c<1, 3:g<2, 9:other; g2 takes id 3 under 9,
  // c2 takes id 2, and deleting 2 must not delete the respawned 3.
  const grand = {
    version: 3,
    meta: { name: "fault-a-grand" },
    entities: [
      { id: 1, name: "r", transform: { position: [0, 0, 0] } },
      { id: 2, name: "c", parent: 1, transform: { position: [1, 0, 0] } },
      { id: 3, name: "g", parent: 2, transform: { position: [2, 0, 0] } },
      { id: 9, name: "other", transform: { position: [9, 0, 0] } },
    ],
    next_entity_id: 10,
  };
  const grandOps = [
    { DeleteEntity: { id: 1 } },
    { SpawnEntity: { entity: { id: 3, name: "g2", parent: 9, transform: { position: [3, 1, 0] } } } },
    { SpawnEntity: { entity: { id: 2, name: "c2", transform: { position: [2, 1, 0] } } } },
    { DeleteEntity: { id: 2 } },
  ];
  const expectedGrand = {
    version: 3,
    meta: { name: "fault-a-grand" },
    entities: [
      { id: 9, name: "other", transform: { position: [9, 0, 0] } },
      { id: 3, name: "g2", parent: 9, transform: { position: [3, 1, 0] } },
    ],
    next_entity_id: 10,
  };
  assertWorld(ingest(worldOf(grand), grandOps), expectedGrand);
  assertWorld(ingest(worldOf(grand), [{ Batch: { ops: grandOps } }]), expectedGrand);
});

test("after a refused Batch whose first delete follows a move or spawn, later ops meet the world as it was before the Batch", () => {
  const moveWorld = {
    version: 3,
    meta: { name: "fault-b-move" },
    entities: [
      { id: 1, name: "p", transform: { position: [0, 0, 0] } },
      { id: 2, name: "q", transform: { position: [2, 0, 0] } },
      { id: 3, name: "x", parent: 1, transform: { position: [3, 0, 0] } },
      { id: 4, name: "z", transform: { position: [4, 0, 0] } },
    ],
    next_entity_id: 5,
  };
  for (const nested of [false, true]) {
    const inner = [
      { ModifyEntity: { id: 3, patch: { parent: 2 } } },
      { DeleteEntity: { id: 4 } },
      { ModifyEntity: { id: 999, patch: {} } },
    ];
    const batchOp = nested ? { Batch: { ops: [{ Batch: { ops: inner } }] } } : { Batch: { ops: inner } };
    const done = ingest(worldOf(moveWorld), [
      batchOp,
      { DeleteEntity: { id: 2 } },
      { ModifyEntity: { id: 3, patch: { transform: { position: [1, 2, 3] } } } },
    ]);
    assert.equal(done.ok, false, `nested=${nested}`);
    if (done.ok) continue;
    assert.deepEqual(done.errors, ["op 0: invalid: no entity 999"], `nested=${nested}`);
  }

  const spawnWorld = {
    version: 3,
    meta: { name: "fault-b-spawn" },
    entities: [
      { id: 1, name: "p", transform: { position: [0, 0, 0] } },
      { id: 2, name: "r", transform: { position: [2, 0, 0] } },
      { id: 4, name: "z", transform: { position: [4, 0, 0] } },
    ],
    next_entity_id: 5,
  };
  for (const nested of [false, true]) {
    const inner = [
      { SpawnEntity: { entity: { id: 10, name: "s", parent: 1, transform: { position: [10, 0, 0] } } } },
      { DeleteEntity: { id: 4 } },
      { ModifyEntity: { id: 999, patch: {} } },
    ];
    const batchOp = nested ? { Batch: { ops: [{ Batch: { ops: inner } }] } } : { Batch: { ops: inner } };
    const done = ingest(worldOf(spawnWorld), [
      batchOp,
      { SpawnEntity: { entity: { id: 10, name: "s", parent: 2, transform: { position: [10, 1, 0] } } } },
      { DeleteEntity: { id: 1 } },
      { ModifyEntity: { id: 10, patch: { transform: { position: [1, 2, 3] } } } },
    ]);
    assert.equal(done.ok, false, `spawn nested=${nested}`);
    if (done.ok) continue;
    assert.deepEqual(done.errors, ["op 0: invalid: no entity 999"], `spawn nested=${nested}`);
  }
});

test("a refused Batch restores SetEnvironment and ModifyWorld environment before a later environment merge", () => {
  const base = {
    version: 3,
    meta: { name: "env-undo" },
    environment: { ambient_intensity: 100 },
    entities: [{ id: 1, name: "ground", transform: { position: [0, 0, 0] } }],
    next_entity_id: 2,
  };
  const refusedBatch = {
    Batch: {
      ops: [
        { ModifyWorld: { patch: { environment: { fog_density: 0.05, "ext-atmosphere": { time_of_day: { start_hour: 7, rate: 30 } } } } } },
        { ModifyEntity: { id: 999, patch: {} } },
      ],
    },
  };
  const viaSet = ingest(worldOf(base), [
    refusedBatch,
    { SetEnvironment: { env: { "ext-atmosphere": { time_of_day: { rate: 60 } } } } },
  ]);
  assert.equal(viaSet.ok, false);
  if (!viaSet.ok) {
    assert.deepEqual(viaSet.errors, [
      "op 0: invalid: no entity 999",
      "op 1: /ext-atmosphere/time_of_day/start_hour: start_hour is required",
    ]);
  }
  const viaModify = ingest(worldOf(base), [
    refusedBatch,
    { ModifyWorld: { patch: { environment: { "ext-atmosphere": { time_of_day: { rate: 60 } } } } } },
  ]);
  assert.equal(viaModify.ok, false);
  if (!viaModify.ok) {
    assert.deepEqual(viaModify.errors, [
      "op 0: invalid: no entity 999",
      "op 1: /environment/ext-atmosphere/time_of_day/start_hour: start_hour is required",
    ]);
  }
});

test("a refused Batch restores ModifyWorld meta and world name before later meta merges", () => {
  // An unnamed world (meta without a name) reads name "" into a ModifyWorld
  // meta merge, which applyEdit refuses. If a refused Batch's world rename
  // leaked, the later merge would wrongly find the Batch's name instead.
  const unnamed = {
    version: 3,
    meta: {},
    entities: [{ id: 1, name: "ground", transform: { position: [0, 0, 0] } }],
    next_entity_id: 2,
  };
  const renamedThenRefused = ingest(worldOf(unnamed), [
    { Batch: { ops: [
      { ModifyWorld: { patch: { meta: { name: "batch-name" } } } },
      { DeleteEntity: { id: 999 } },
    ] } },
    { ModifyWorld: { patch: { meta: { description: "after" } } } },
  ]);
  assert.equal(renamedThenRefused.ok, false);
  if (!renamedThenRefused.ok) {
    assert.deepEqual(renamedThenRefused.errors, [
      "op 0: invalid: no entity 999",
      "op 1: invalid: ModifyWorld.meta must be a meta object with a name; it can't be cleared",
    ]);
  }

  // A non-strict base meta may carry an unknown ext-about setting; clearing
  // it inside a refused Batch must not make a later meta merge drop it.
  const withAbout = {
    version: 3,
    meta: { name: "meta-undo", "ext-about": { unknown_setting: true } },
    entities: [{ id: 1, name: "ground", transform: { position: [0, 0, 0] } }],
    next_entity_id: 2,
  };
  const leaked = ingest(worldOf(withAbout), [
    { Batch: { ops: [
      { ModifyWorld: { patch: { meta: { "ext-about": null } } } },
      { DeleteEntity: { id: 999 } },
    ] } },
    { ModifyWorld: { patch: { meta: { description: "after" } } } },
  ]);
  assert.equal(leaked.ok, false);
  if (!leaked.ok) {
    assert.deepEqual(leaked.errors, [
      "op 0: invalid: no entity 999",
      "op 1: /meta/ext-about/unknown_setting: unknown ext-about field",
    ]);
  }
});

test("a refused Batch restores SetCamera before a later ModifyWorld camera merge", () => {
  // `fov` is not a CAMERA_KEYS member: a non-strict base carries it, and a
  // later ModifyWorld camera merge must still see it after a refused Batch.
  const base = {
    version: 3,
    meta: { name: "camera-undo" },
    camera: { fov: 60, position: [0, 4, 8] },
    entities: [{ id: 1, name: "ground", transform: { position: [0, 0, 0] } }],
    next_entity_id: 2,
  };
  const done = ingest(worldOf(base), [
    { Batch: { ops: [
      { SetCamera: { camera: { fov_degrees: 50, position: [0, 5, 9] } } },
      { DeleteEntity: { id: 999 } },
    ] } },
    { ModifyWorld: { patch: { camera: { look_at: [1, 0, 0] } } } },
  ]);
  assert.equal(done.ok, false);
  if (!done.ok) {
    assert.deepEqual(done.errors, [
      "op 0: invalid: no entity 999",
      "op 1: /ModifyWorld/patch/camera/fov is not a field of the format",
    ]);
  }
});

test("ModifyWorld merges avatar and soundtrack into their current values", () => {
  const base = {
    version: 3,
    meta: { name: "merge-scene" },
    avatar: { model_entity: 1, height: 1.8 },
    soundtrack: { url: "base.ogg", volume: 0.4 },
    entities: [{ id: 1, name: "hero", transform: { position: [1, 2, 3] } }],
    next_entity_id: 2,
  };
  const done = ingest(worldOf(base), [
    { ModifyWorld: { patch: { avatar: { height: 1.9 }, soundtrack: { volume: 0.65 } } } },
  ]);
  assertWorld(done, {
    version: 3,
    meta: { name: "merge-scene" },
    avatar: { model_entity: 1, height: 1.9 },
    soundtrack: { url: "base.ogg", volume: 0.65 },
    entities: [{ id: 1, name: "hero", transform: { position: [1, 2, 3] } }],
    next_entity_id: 2,
  });
});

test("rebuildTrialIndexes undo restores prior name maps after a refused Batch on a duplicate-name base", () => {
  const base = {
    version: 3,
    meta: { name: "twin-names" },
    entities: [
      { id: 1, name: "shared", transform: { position: [1, 0, 0] } },
      { id: 2, name: "shared", transform: { position: [2, 0, 0] } },
      { id: 3, name: "solo", transform: { position: [3, 0, 0] } },
    ],
    next_entity_id: 4,
  };
  const refused = ingest(worldOf(base), [
    { DeleteEntity: { id: 1 } },
    { Batch: { ops: [
      { ModifyEntity: { id: 3, patch: { transform: { position: [30, 0, 0] } } } },
      { DeleteEntity: { id: 999 } },
    ] } },
    { ModifyEntity: { id: "shared", patch: { transform: { position: [20, 0, 0] } } } },
  ]);
  assert.equal(refused.ok, false);
  if (!refused.ok) {
    assert.deepEqual(refused.errors, [
      "op 1: invalid: no entity 999",
      'op 2: no entity is named "shared"',
    ]);
  }

  const committed = ingest(worldOf(base), [
    { DeleteEntity: { id: 1 } },
    { ModifyEntity: { id: 3, patch: { transform: { position: [30, 0, 0] } } } },
    { ModifyEntity: { id: "shared", patch: { transform: { position: [20, 0, 0] } } } },
  ]);
  assertWorld(committed, {
    version: 3,
    meta: { name: "twin-names" },
    entities: [
      { id: 2, name: "shared", transform: { position: [20, 0, 0] } },
      { id: 3, name: "solo", transform: { position: [30, 0, 0] } },
    ],
    next_entity_id: 4,
  });
});

test("ModifyEntity undo restores names and parent links in the delete index", () => {
  const renameBase = {
    version: 3,
    meta: { name: "rename-undo" },
    entities: [
      { id: 10, name: "alpha", transform: { position: [1, 0, 0] } },
      { id: 20, name: "beta", transform: { position: [2, 0, 0] } },
    ],
    next_entity_id: 21,
  };
  const renamed = ingest(worldOf(renameBase), [
    { ModifyEntity: { id: "alpha", patch: { name: "alpha-renamed", parent: "alpha" } } },
    { SpawnEntity: { entity: { name: "alpha", transform: { position: [3, 0, 0] } } } },
    { ModifyEntity: { id: "alpha", patch: { transform: { position: [11, 0, 0] } } } },
  ]);
  assert.equal(renamed.ok, false);
  if (!renamed.ok) {
    assert.deepEqual(renamed.errors, [
      "op 0: invalid: entity 10 can't be its own ancestor",
      "op 1: invalid: an entity named 'alpha' already exists",
    ]);
  }

  const moveBase = {
    version: 3,
    meta: { name: "move-undo" },
    entities: [
      { id: 1, name: "p", transform: { position: [0, 0, 0] } },
      { id: 2, name: "q", transform: { position: [2, 0, 0] } },
      { id: 3, name: "x", parent: 1, transform: { position: [3, 0, 0] } },
      { id: 4, name: "z", transform: { position: [4, 0, 0] } },
    ],
    next_entity_id: 5,
  };
  const moved = ingest(worldOf(moveBase), [
    { DeleteEntity: { id: 4 } },
    { Batch: { ops: [
      { ModifyEntity: { id: 3, patch: { parent: 2 } } },
      { ModifyEntity: { id: 999, patch: {} } },
    ] } },
    { DeleteEntity: { id: 2 } },
    { ModifyEntity: { id: 3, patch: { transform: { position: [33, 0, 0] } } } },
  ]);
  assert.equal(moved.ok, false);
  if (!moved.ok) assert.deepEqual(moved.errors, ["op 1: invalid: no entity 999"]);
});

test("SpawnEntity undo restores next_entity_id and the delete index parent link", () => {
  const idBase = {
    version: 3,
    meta: { name: "next-id-undo" },
    entities: [{ id: 1, name: "one", transform: { position: [1, 0, 0] } }],
    next_entity_id: 5,
  };
  // Op 0's refused spawn leaves spawned.ghosted = 5 behind; op 1 overwrites
  // spawned.ghosted with 2 so the next idless spawn's id comes from
  // next_entity_id alone: 5 if rolled back, 6 if the rollback was skipped.
  const idDone = ingest(worldOf(idBase), [
    { SpawnEntity: { entity: { name: "ghosted", transform: { position: [5, 0, 0] }, behaviors: [{ LookAt: { target: "nobody" } }] } } },
    { SpawnEntity: { entity: { id: 2, name: "ghosted", transform: { position: [2, 0, 0] } } } },
    { SpawnEntity: { entity: { name: "auto", transform: { position: [3, 0, 0] } } } },
    { ModifyEntity: { id: 5, patch: { transform: { position: [55, 0, 0] } } } },
  ]);
  assert.equal(idDone.ok, false);
  if (!idDone.ok) assert.deepEqual(idDone.errors, ["op 0: invalid: no entity named 'nobody'"]);

  const childBase = {
    version: 3,
    meta: { name: "spawn-child-undo" },
    entities: [
      { id: 1, name: "root", transform: { position: [0, 0, 0] } },
      { id: 2, name: "branch", transform: { position: [2, 0, 0] } },
      { id: 3, name: "doomed", transform: { position: [3, 0, 0] } },
    ],
    next_entity_id: 10,
  };
  const childDone = ingest(worldOf(childBase), [
    { DeleteEntity: { id: 3 } },
    { Batch: { ops: [
      { SpawnEntity: { entity: { id: 10, name: "temp", parent: 2, transform: { position: [10, 0, 0] } } } },
      { DeleteEntity: { id: 999 } },
    ] } },
    { SpawnEntity: { entity: { id: 10, name: "kept", parent: 1, transform: { position: [10, 1, 0] } } } },
    { DeleteEntity: { id: 2 } },
    { ModifyEntity: { id: 10, patch: { transform: { position: [10, 2, 0] } } } },
  ]);
  assert.equal(childDone.ok, false);
  if (!childDone.ok) assert.deepEqual(childDone.errors, ["op 1: invalid: no entity 999"]);

  // A refused Batch of two idless spawns must not advance next_entity_id:
  // the trial's counter is what it was before the Batch, so after the two
  // spawned names are overwritten by explicit ids, a later idless spawn
  // lands on the base counter exactly as it did before this change. A
  // refused call returns no
  // state, so the id is checked through a ModifyEntity naming it, and the
  // committed companion below confirms next_entity_id itself.
  const nb = {
    version: 3,
    meta: { name: "batch-ids" },
    entities: [{ id: 1, name: "one", transform: { position: [0, 0, 0] } }],
    next_entity_id: 10,
  };
  const refused = ingest(worldOf(nb), [
    { Batch: { ops: [
      { SpawnEntity: { entity: { name: "bx", transform: { position: [1, 0, 0] } } } },
      { SpawnEntity: { entity: { name: "by", transform: { position: [2, 0, 0] } } } },
      { ModifyEntity: { id: 999, patch: {} } },
    ] } },
    { SpawnEntity: { entity: { id: 2, name: "bx", transform: { position: [3, 0, 0] } } } },
    { SpawnEntity: { entity: { id: 3, name: "by", transform: { position: [4, 0, 0] } } } },
    { SpawnEntity: { entity: { name: "bz", transform: { position: [5, 0, 0] } } } },
    // bz is 10 only when the Batch's next_entity_id advance was undone.
    { ModifyEntity: { id: 10, patch: { transform: { position: [9, 9, 9] } } } },
  ]);
  assert.equal(refused.ok, false);
  if (!refused.ok) assert.deepEqual(refused.errors, ["op 0: invalid: no entity 999"]);

  const committed = ingest(worldOf(nb), [
    { Batch: { ops: [
      { SpawnEntity: { entity: { name: "bx", transform: { position: [1, 0, 0] } } } },
      { SpawnEntity: { entity: { name: "by", transform: { position: [2, 0, 0] } } } },
    ] } },
    { SpawnEntity: { entity: { name: "bz", transform: { position: [3, 0, 0] } } } },
  ]);
  assertWorld(committed, {
    version: 3,
    meta: { name: "batch-ids" },
    entities: [
      { id: 1, name: "one", transform: { position: [0, 0, 0] } },
      { id: 10, name: "bx", transform: { position: [1, 0, 0] } },
      { id: 11, name: "by", transform: { position: [2, 0, 0] } },
      { id: 12, name: "bz", transform: { position: [3, 0, 0] } },
    ],
    next_entity_id: 13,
  });
});

test("DeleteEntity undo restores the root's parent link and names", () => {
  const base = {
    version: 3,
    meta: { name: "delete-undo" },
    entities: [
      { id: 0, name: "root", transform: { position: [0, 0, 0] } },
      { id: 1, name: "branch", parent: 0, transform: { position: [1, 0, 0] } },
      { id: 2, name: "leaf", parent: 1, transform: { position: [2, 0, 0] } },
      { id: 3, name: "spare", transform: { position: [3, 0, 0] } },
    ],
    next_entity_id: 4,
  };
  const subtree = ingest(worldOf(base), [
    { DeleteEntity: { id: 3 } },
    { Batch: { ops: [
      { DeleteEntity: { id: 1 } },
      { ModifyEntity: { id: 999, patch: {} } },
    ] } },
    { DeleteEntity: { id: 0 } },
    { ModifyEntity: { id: 2, patch: { transform: { position: [22, 0, 0] } } } },
  ]);
  assert.equal(subtree.ok, false);
  if (!subtree.ok) assert.deepEqual(subtree.errors, ["op 1: invalid: no entity 999", "op 3: invalid: no entity 2"]);

  const named = ingest(worldOf(base), [
    { DeleteEntity: { id: 3 } },
    { Batch: { ops: [
      { DeleteEntity: { id: 1 } },
      { ModifyEntity: { id: 999, patch: {} } },
    ] } },
    { SpawnEntity: { entity: { name: "branch", transform: { position: [40, 0, 0] } } } },
  ]);
  assert.equal(named.ok, false);
  if (!named.ok) {
    assert.deepEqual(named.errors, [
      "op 1: invalid: no entity 999",
      "op 2: invalid: an entity named 'branch' already exists",
    ]);
  }
});

test("spawns and reparents after the first delete stay in sync with the delete index", () => {
  const spawnBase = {
    version: 3,
    meta: { name: "live-spawn-index" },
    entities: [
      { id: 1, name: "root", transform: { position: [0, 0, 0] } },
      { id: 2, name: "branch", transform: { position: [2, 0, 0] } },
      { id: 3, name: "spare", transform: { position: [3, 0, 0] } },
    ],
    next_entity_id: 10,
  };
  const spawned = ingest(worldOf(spawnBase), [
    { DeleteEntity: { id: 3 } },
    { SpawnEntity: { entity: { id: 10, name: "twig", parent: 2, transform: { position: [10, 0, 0] } } } },
    { DeleteEntity: { id: 2 } },
    { ModifyEntity: { id: 10, patch: { transform: { position: [10, 1, 0] } } } },
  ]);
  assert.equal(spawned.ok, false);
  if (!spawned.ok) assert.deepEqual(spawned.errors, ["op 3: invalid: no entity 10"]);

  const moveBase = {
    version: 3,
    meta: { name: "live-move-index" },
    entities: [
      { id: 1, name: "root", transform: { position: [0, 0, 0] } },
      { id: 2, name: "branch", transform: { position: [2, 0, 0] } },
      { id: 3, name: "twig", parent: 1, transform: { position: [3, 0, 0] } },
      { id: 4, name: "spare", transform: { position: [4, 0, 0] } },
    ],
    next_entity_id: 5,
  };
  const moved = ingest(worldOf(moveBase), [
    { DeleteEntity: { id: 4 } },
    { ModifyEntity: { id: 3, patch: { parent: 2 } } },
    { DeleteEntity: { id: 1 } },
    { ModifyEntity: { id: 3, patch: { transform: { position: [33, 0, 0] } } } },
  ]);
  assertWorld(moved, {
    version: 3,
    meta: { name: "live-move-index" },
    entities: [
      { id: 2, name: "branch", transform: { position: [2, 0, 0] } },
      { id: 3, name: "twig", parent: 2, transform: { position: [33, 0, 0] } },
    ],
    next_entity_id: 5,
  });
});

test("compacted entities drop deleted subtrees from state.entities and the manifest", () => {
  const base = {
    version: 3,
    meta: { name: "compact" },
    entities: [
      { id: 1, name: "root", transform: { position: [0, 0, 0] } },
      { id: 2, name: "child", parent: 1, transform: { position: [1, 0, 0] } },
      { id: 3, name: "kept", transform: { position: [3, 0, 0] } },
    ],
    next_entity_id: 4,
  };
  const done = ingest(worldOf(base), [{ DeleteEntity: { id: 1 } }]);
  assertWorld(done, {
    version: 3,
    meta: { name: "compact" },
    entities: [{ id: 3, name: "kept", transform: { position: [3, 0, 0] } }],
    next_entity_id: 4,
  });
});

test("idless spawn ignores overwritten ids from earlier refused spawns", () => {
  const base = {
    version: 3,
    meta: { name: "spawn-heap" },
    entities: [{ id: 1, name: "one", transform: { position: [1, 0, 0] } }],
    next_entity_id: 5,
  };
  // Op 0 fails strictOp after bindOp wrote spawned.reused = 500; op 1
  // overwrites spawned.reused with 2, so the stale 500 must leave the heap.
  const done = ingest(worldOf(base), [
    { SpawnEntity: { entity: { id: 500, name: "reused", bogus: 1 } } },
    { SpawnEntity: { entity: { id: 2, name: "reused", transform: { position: [2, 0, 0] } } } },
    { SpawnEntity: { entity: { name: "fresh", transform: { position: [3, 0, 0] } } } },
    { ModifyEntity: { id: 5, patch: { transform: { position: [50, 0, 0] } } } },
  ]);
  assert.equal(done.ok, false);
  if (!done.ok) assert.deepEqual(done.errors, ["op 0: /SpawnEntity/entity/bogus is not a field of the format"]);
});

test("ModifyWorld meta merge uses the fold state's name when scene.meta has none", () => {
  const folded = worldOf({
    version: 3,
    meta: { name: "ignored" },
    entities: [{ id: 1, name: "ground", transform: { position: [0, 0, 0] } }],
    next_entity_id: 2,
  });
  // A hand-built FoldState whose name and scene.meta diverge (as toManifest
  // reads them: meta.name is always state.name).
  const state = { ...folded, name: "fallback-name", scene: { ...folded.scene, meta: {} } };
  const done = ingest(state, [
    { ModifyWorld: { patch: { meta: { description: "kept" } } } },
  ]);
  assertWorld(done, {
    version: 3,
    meta: { name: "fallback-name", description: "kept" },
    entities: [{ id: 1, name: "ground", transform: { position: [0, 0, 0] } }],
    next_entity_id: 2,
  });
});

test("deleting a parent does not take a respawned child id that left the subtree", () => {
  const base = {
    version: 3,
    meta: { name: "probe" },
    entities: [
      { id: 1, name: "p", transform: { position: [1, 0, 0] } },
      { id: 2, name: "c", parent: 1, transform: { position: [2, 0, 0] } },
      { id: 3, name: "other", transform: { position: [3, 0, 0] } },
    ],
    next_entity_id: 4,
  };
  // D: a child deleted, its id spawned again with no parent, the old parent deleted.
  const d = [
    { DeleteEntity: { id: 2 } },
    { SpawnEntity: { entity: { id: 2, name: "c2", transform: { position: [2, 1, 0] } } } },
    { DeleteEntity: { id: 1 } },
  ];
  const expected = {
    version: 3,
    meta: { name: "probe" },
    entities: [
      { id: 3, name: "other", transform: { position: [3, 0, 0] } },
      { id: 2, name: "c2", transform: { position: [2, 1, 0] } },
    ],
    next_entity_id: 4,
  };
  assertWorld(ingest(worldOf(base), d), expected);
  // D2: the same three ops inside one Batch commit the same world.
  assertWorld(ingest(worldOf(base), [{ Batch: { ops: d } }]), expected);

  // D3: the respawned id is parented elsewhere; deleting the old parent
  // must not refuse the later modify of the respawned id.
  const d3 = [
    { DeleteEntity: { id: 2 } },
    { SpawnEntity: { entity: { id: 2, name: "c2", parent: 3, transform: { position: [2, 2, 0] } } } },
    { DeleteEntity: { id: 1 } },
    { ModifyEntity: { id: 2, patch: { transform: { position: [1, 2, 3] } } } },
  ];
  assertWorld(ingest(worldOf(base), d3), {
    version: 3,
    meta: { name: "probe" },
    entities: [
      { id: 3, name: "other", transform: { position: [3, 0, 0] } },
      { id: 2, name: "c2", parent: 3, transform: { position: [1, 2, 3] } },
    ],
    next_entity_id: 4,
  });
});

test("a delete inside a Batch rebuilds the name indexes for the group's edits", () => {
  // Two entities share the name "x" (ids 1 and 2). Deleting id 1 by itself
  // removes the id but not the duplicate name; the walk rebuilds the name
  // indexes when a group starts, so the modify by name inside the Batch sees
  // id 2. Without the group-level rebuild the modify finds no "x" at all.
  const base = {
    version: 3,
    meta: { name: "group-rebuild" },
    entities: [
      { id: 1, name: "x", transform: { position: [0, 0, 0] } },
      { id: 2, name: "x", transform: { position: [1, 0, 0] } },
    ],
    next_entity_id: 3,
  };
  const group = ingest(worldOf(base), [
    { DeleteEntity: { id: 1 } },
    { Batch: { ops: [{ ModifyEntity: { id: "x", patch: { transform: { position: [9, 9, 9] } } } }] } },
  ]);
  assertWorld(group, {
    version: 3,
    meta: { name: "group-rebuild" },
    entities: [{ id: 2, name: "x", transform: { position: [9, 9, 9] } }],
    next_entity_id: 3,
  });
  // The same two ops without the group see the stale indexes and refuse.
  const flat = ingest(worldOf(base), [
    { DeleteEntity: { id: 1 } },
    { ModifyEntity: { id: "x", patch: { transform: { position: [9, 9, 9] } } } },
  ]);
  assert.equal(flat.ok, false);
  if (!flat.ok) assert.deepEqual(flat.errors, ['op 1: no entity is named "x"']);
});
