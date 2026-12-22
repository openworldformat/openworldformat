// Atomicity, input ownership and ext-atmosphere attribution of `ingest`
// when edits apply in place on one trial per call. spec/session.md
// "Authoring" says ops are taken in order against trials holding the
// earlier ops — a Batch's inner ops included, at every depth — and a
// structural failure refuses the whole batch with a reason per failing
// op; the atmosphere cases are spec/extensions/atmosphere.md "Intake".
// What spec/session.md does not say, and this package adds: a refused op
// or Batch leaves no trace, so later ops meet the world as it stood
// before it, and inputs are never written. Every entity here has its own
// id, name and position so a mix-up between two entities, two edits or
// two worlds shows up in the assertions.

import test from "node:test";
import assert from "node:assert/strict";

import {
  foldLog, ingest, manifestText, parseManifest, toManifest,
} from "../src/index.js";

/** @param {any} manifest */
const worldOf = (manifest) => foldLog(parseManifest(JSON.stringify(manifest)), []);

/** Every object reachable from `root` (arrays, plain objects, Map keys and
 *  values, Set members).
 *  @param {any} root @returns {Set<object>} */
function reachableObjects(root) {
  const seen = new Set();
  const stack = [root];
  while (stack.length > 0) {
    const value = stack.pop();
    if (value === null || typeof value !== "object" || seen.has(value)) continue;
    seen.add(value);
    if (value instanceof Map) {
      for (const [k, v] of value) stack.push(k, v);
    } else if (value instanceof Set) {
      for (const v of value) stack.push(v);
    } else {
      for (const v of Object.values(value)) stack.push(v);
    }
  }
  return seen;
}

/** A full fold state as comparable text, indexes included.
 *  @param {any} state */
function stateText(state) {
  return JSON.stringify(state, (_, v) => {
    if (v instanceof Map) return { map: [...v.entries()] };
    if (v instanceof Set) return { set: [...v] };
    return v;
  });
}

const middleWorld = () => worldOf({
  version: 3,
  meta: { name: "intake-middle" },
  entities: [
    { id: 10, name: "alpha", transform: { position: [1, 2, 3], scale: [1, 1, 1] }, material: { color: [0.2, 0.3, 0.4, 1], roughness: 0.7 } },
    { id: 20, name: "beta", transform: { position: [4, 5, 6] } },
    { id: 30, name: "gamma", transform: { position: [7, 8, 9] }, light: { light_type: "point", intensity: 120, color: [1, 0.8, 0.6, 1] } },
  ],
  next_entity_id: 31,
});

test("a refused op in the middle leaves no trace, and later ops are tried against the world without it", () => {
  const ops = [
    { SpawnEntity: { entity: { name: "delta", parent: "beta", transform: { position: [10, 0, 0] } } } }, // op 0: commits, id 31
    // op 1: spawn is added, then resolveNames refuses its LookAt target.
    { SpawnEntity: { entity: { name: "zeta", transform: { position: [5, 5, 5] }, behaviors: [{ LookAt: { target: "nobody" } }] } } },
    // op 2: refused op 1 left spawned.zeta = 32 behind, so this idless spawn takes 33.
    { SpawnEntity: { entity: { name: "zeta", parent: "alpha", transform: { position: [6, 6, 6] } } } },
    { ModifyEntity: { id: 33, patch: { material: { roughness: 0.4 } } } }, // op 3: zeta really is 33
    { ModifyEntity: { id: 32, patch: { transform: { position: [0, 0, 0] } } } }, // op 4: refused: 32 was never committed
    // op 5: applyEdit renames alpha to alpha-two before refusing the self-parent.
    { ModifyEntity: { id: "alpha", patch: { name: "alpha-two", parent: "alpha" } } },
    { ModifyEntity: { id: "alpha", patch: { transform: { position: [11, 12, 13] } } } }, // op 6: alpha still binds to 10
    { SpawnEntity: { entity: { name: "alpha-two", transform: { position: [0, 1, 0] } } } }, // op 7: commits, id 34
    { SpawnEntity: { entity: { name: "delta", transform: { position: [1, 1, 1] } } } }, // op 8: refused: op 0's delta exists
    // op 9: light patch lands, then resolveNames refuses the Orbit center.
    { ModifyEntity: { id: "gamma", patch: { light: { intensity: 250 }, behaviors: [{ Orbit: { center: "missing-orbit" } }] } } },
    { ModifyEntity: { id: "gamma", patch: { transform: { position: [70, 80, 90] } } } }, // op 10: commits
    { DeleteEntity: { id: "delta" } }, // op 11: commits
    { ModifyEntity: { id: "delta", patch: { transform: { position: [2, 2, 2] } } } }, // op 12: refused: delta is gone
    { ModifyEntity: { id: "alpha-two", patch: { material: { roughness: 0.1 } } } }, // op 13: commits
  ];
  const state = middleWorld();
  const before = manifestText(toManifest(state));
  const done = ingest(state, ops);
  assert.equal(done.ok, false);
  if (done.ok) return;
  assert.deepEqual(done.errors, [
    "op 1: invalid: no entity named 'nobody'",
    "op 4: invalid: no entity 32",
    "op 5: invalid: entity 10 can't be its own ancestor",
    "op 8: invalid: an entity named 'delta' already exists",
    "op 9: invalid: no entity named 'missing-orbit'",
    'op 12: no entity is named "delta"',
  ]);
  assert.equal(manifestText(toManifest(state)), before, "input state untouched");

  // The ops that committed above, sent without the refused ones: ids shift
  // back to 32 and 33 because no refused spawn wrote spawned.zeta = 32.
  const committed = ingest(middleWorld(), [
    ops[0],
    ops[2],
    { ModifyEntity: { id: 32, patch: { material: { roughness: 0.4 } } } },
    ops[6],
    ops[7],
    ops[10],
    ops[11],
    ops[13],
  ]);
  assert.equal(committed.ok, true, committed.ok ? "" : JSON.stringify(committed.errors));
  if (!committed.ok) return;
  assert.deepEqual(committed.spawned, { delta: 31, zeta: 32, "alpha-two": 33 });
  assert.equal(committed.state.appliedEdits, 8);
  assert.deepEqual(committed.state.byId.get(10)?.transform, { position: [11, 12, 13], scale: [1, 1, 1] });
  assert.equal(committed.state.byId.get(10)?.name, "alpha");
  assert.equal(committed.state.byId.get(32)?.parent, 10);
  assert.equal(committed.state.byId.get(32)?.material.roughness, 0.4);
  assert.equal(committed.state.byId.get(33)?.name, "alpha-two");
  assert.deepEqual(committed.state.byId.get(30)?.light, { light_type: "point", intensity: 120, color: [1, 0.8, 0.6, 1] });
  assert.deepEqual(committed.state.byId.get(30)?.transform, { position: [70, 80, 90] });
  assert.equal(committed.state.byId.has(31), false, "delta was deleted");
});

const rollbackWorld = () => worldOf({
  version: 3,
  meta: { name: "batch-rollback" },
  environment: { ambient_intensity: 100, fog_density: 0.01 },
  entities: [
    { id: 1, name: "ground", transform: { position: [0, 0, 0] } },
    { id: 2, name: "oak", transform: { position: [3, 0, 0] } },
    { id: 3, name: "branch", parent: 2, transform: { position: [3, 2, 0] } },
    { id: 4, name: "leaf", parent: 3, transform: { position: [3, 3, 0] } },
    { id: 5, name: "rock", transform: { position: [-2, 0, 1] }, material: { color: [0.5, 0.5, 0.5, 1], roughness: 0.9 } },
    // Fern lives outside oak's subtree: the Batch can move it while
    // DeleteEntity oak still removes oak, branch and leaf together.
    { id: 6, name: "fern", parent: 1, transform: { position: [6, 0, 0] } },
  ],
  next_entity_id: 7,
});

/** The inner edits a refused Batch must roll back: spawn, rename,
 *  reparent, subtree delete, environment change, audio spawn and remove.
 *  @param {boolean} failAtEnd */
function rollbackInner(failAtEnd) {
  const inner = [
    { SpawnEntity: { entity: { name: "lantern", parent: "rock", transform: { position: [-2, 2, 1] } } } },
    // Move an entity the input world already holds, outside oak's subtree:
    // spawn undo cannot mask move undo.
    { ModifyEntity: { id: "fern", patch: { parent: 5 } } },
    { ModifyEntity: { id: "rock", patch: { name: "boulder" } } },
    // A real subtree: oak, branch and leaf all go.
    { DeleteEntity: { id: "oak" } },
    { SetEnvironment: { env: { "ext-atmosphere": { time_of_day: { start_hour: 6, rate: 60 } } } } },
    { SpawnAudioEmitter: { name: "thunder", audio: { url: "thunder.ogg", volume: 0.9 } } },
    { RemoveAudioEmitter: { name: "wind" } },
  ];
  if (failAtEnd) inner.push({ DeleteEntity: { id: "ghost" } });
  return inner;
}

test("a refused Batch undoes spawn, rename, reparent, subtree delete, environment and audio edits, at depth one and two", () => {
  for (const depth of [1, 2]) {
    let batchOp = { Batch: { ops: rollbackInner(true) } };
    if (depth === 2) batchOp = { Batch: { ops: [batchOp] } };
    const state = rollbackWorld();
    const before = manifestText(toManifest(state));
    const done = ingest(state, [
      { SpawnAudioEmitter: { name: "wind", audio: { url: "wind.ogg", volume: 0.3 } } }, // op 0: commits
      batchOp, // op 1: refused at its last inner edit
      { SpawnEntity: { entity: { name: "lantern", parent: "rock", transform: { position: [8, 1, 8] } } } }, // op 2: id 8
      { ModifyEntity: { id: "boulder", patch: { transform: { position: [0, 0, 0] } } } }, // op 3: refused: rename undone
      { ModifyEntity: { id: "leaf", patch: { parent: "rock", transform: { position: [-2, 3, 1] } } } }, // op 4: subtree delete undone
      // op 5: refused: start_hour is required because the Batch's time_of_day was undone.
      { SetEnvironment: { env: { "ext-atmosphere": { time_of_day: { rate: -1 } } } } },
      { RemoveAudioEmitter: { name: "thunder" } }, // op 6: refused: audio spawn undone
      { RemoveAudioEmitter: { name: "wind" } }, // op 7: commits: audio remove undone
      { SpawnEntity: { entity: { name: "boulder", transform: { position: [1, 1, 1] } } } }, // op 8: id 9
      { ModifyEntity: { id: 8, patch: { material: { roughness: 0.2 } } } }, // op 9: lantern is 8
      { ModifyEntity: { id: 9, patch: { material: { roughness: 0.3 } } } }, // op 10: boulder is 9
      { ModifyEntity: { id: "oak", patch: { transform: { position: [2, 1, 0] } } } }, // op 11: commits: the deleted root's name binds again
      { SpawnEntity: { entity: { name: "oak", transform: { position: [2, 2, 0] } } } }, // op 12: refused: the name lives again
      // op 13: commits only if fern's parent was restored to ground — rock
      // under fern cycles when the Batch's move is not undone.
      { ModifyEntity: { id: "rock", patch: { parent: "fern" } } },
      { DeleteEntity: { id: 1 } }, // op 14: commits
      // op 15: commits only if the subtree delete restored branch, the middle
      // node between oak and leaf — not just the subtree's root.
      { ModifyEntity: { id: "branch", patch: { transform: { position: [3, 5, 0] } } } },
      { ModifyEntity: { id: 4, patch: { transform: { position: [4, 4, 0] } } } }, // op 16: refused: leaf went with the restored subtree
    ]);
    assert.equal(done.ok, false, `depth ${depth}`);
    if (done.ok) continue;
    assert.deepEqual(done.errors, [
      'op 1: no entity is named "ghost"',
      'op 3: no entity is named "boulder"',
      "op 5: /ext-atmosphere/time_of_day/start_hour: start_hour is required",
      "op 6: invalid: no audio emitter named 'thunder'",
      "op 12: invalid: an entity named 'oak' already exists",
      "op 16: invalid: no entity 4",
    ], `depth ${depth}`);
    assert.equal(manifestText(toManifest(state)), before, `depth ${depth}: input untouched`);
  }
});

test("the same inner edits without the failing one commit as one Batch", () => {
  const done = ingest(rollbackWorld(), [
    { SpawnAudioEmitter: { name: "wind", audio: { url: "wind.ogg", volume: 0.3 } } },
    { Batch: { ops: [{ Batch: { ops: rollbackInner(false) } }] } },
  ]);
  assert.equal(done.ok, true, done.ok ? "" : JSON.stringify(done.errors));
  if (!done.ok) return;
  assert.equal(done.state.appliedEdits, 2, "a Batch counts as one sent op");
  assert.deepEqual(done.spawned, { lantern: 7 });
  assert.equal(done.state.byId.has(2), false, "oak deleted");
  assert.equal(done.state.byId.has(3), false, "branch deleted with oak");
  assert.equal(done.state.byId.has(4), false, "leaf deleted with oak");
  assert.equal(done.state.byId.get(5)?.name, "boulder");
  assert.equal(done.state.byId.get(6)?.parent, 5, "fern moved under boulder");
  assert.equal(done.state.byId.get(7)?.parent, 5, "lantern spawned under boulder");
  assert.deepEqual(done.state.byId.get(7)?.transform, { position: [-2, 2, 1] });
  assert.equal(done.state.environment?.ambient_intensity, 100, "SetEnvironment merged");
  assert.deepEqual(done.state.environment?.["ext-atmosphere"], { time_of_day: { start_hour: 6, rate: 60 } });
  assert.deepEqual([...done.state.audioEmitters.keys()], ["thunder"]);
});

/** A world carrying nested objects in every scene and entity slot intake
 *  can patch or replace. */
function richFixture() {
  const state = worldOf({
    version: 3,
    meta: { name: "rich-world", description: "before", time_of_day: 12 },
    environment: {
      ambient_intensity: 300,
      fog_density: 0.01,
      "ext-atmosphere": {
        time_of_day: { start_hour: 12, rate: 0 },
        keys: [{ hour: 0, fog_density: 0.01 }, { hour: 12, fog_density: 0.02 }],
      },
    },
    camera: { position: [0, 4, 10], look_at: [0, 0, 0], fov_degrees: 55 },
    ambience: [{ name: "wind", volume: 0.2 }],
    avatar: { model_entity: 1, height: 1.8 },
    tours: [{ name: "walk", waypoints: [[0, 0, 0], [2, 0, 2]] }],
    soundtrack: { url: "base.ogg", volume: 0.4 },
    creations: [{ id: 1, name: "crate-kit", bbox_half: [0.5, 0.5, 0.5], entities: [], parts: [{ id: 1, name: "box", shape: { Cuboid: { x: 1, y: 1, z: 1 } } }] }],
    entities: [
      { id: 1, name: "hero", transform: { position: [1, 0, 2], rotation_degrees: [0, 90, 0], scale: [1, 1, 1] }, material: { color: [0.1, 0.2, 0.3, 1], roughness: 0.5 }, "ext-cinematography": { camera: { focal_length_mm: 40 } } },
      { id: 2, name: "sun", light: { light_type: "directional", intensity: 500, direction: [0, -1, 0], color: [1, 1, 1, 1] }, "ext-atmosphere": { sun: { altitude_deg: 90, azimuth_deg: 0, illuminance: 500 } } },
      { id: 3, name: "sidekick", parent: 1, transform: { position: [1, 0, 3] }, behaviors: [{ LookAt: { target: 2 } }] },
    ],
    next_entity_id: 4,
  });
  state.audioEmitters.set("rain", { url: "rain.ogg", volume: 0.25, loop: true });
  state.appliedEdits = 3;
  return state;
}

function richBatch() {
  return [
    // op 0: refused mid-batch (rename happens before the bad parent).
    { ModifyEntity: { id: "hero", patch: { name: "hero-tmp", parent: "hero" } } },
    { ModifyEntity: { id: "hero", patch: { transform: { position: [5, 1, 8] }, material: { roughness: 0.15 }, "ext-cinematography": { camera: { focal_length_mm: 65 } } } } },
    { SpawnEntity: { entity: { name: "lantern", parent: "sidekick", transform: { position: [1, 2, 3] }, light: { light_type: "point", intensity: 90, color: [1, 0.7, 0.4, 1] } } } },
    {
      Batch: {
        ops: [
          { ModifyEntity: { id: "sidekick", patch: { behaviors: [{ LookAt: { target: "lantern" } }], transform: { position: [1, 0, 4] } } } },
          {
            Batch: {
              ops: [
                { SetEnvironment: { env: { fog_density: 0.03, "ext-atmosphere": { time_of_day: { rate: 30 } } } } },
                { SpawnAudioEmitter: { name: "drip", audio: { url: "drip.ogg", volume: 0.15, loop: false } } },
              ],
            },
          },
        ],
      },
    },
    { SetCamera: { camera: { position: [3, 6, 12], fov_degrees: 48 } } },
    { SetAmbience: { ambience: [{ name: "cave", volume: 0.5 }] } },
    {
      ModifyWorld: {
        patch: {
          meta: { description: "after", "ext-about": { era: "late autumn" } },
          avatar: { height: 1.9 },
          soundtrack: { volume: 0.6 },
          tours: [{ name: "climb", waypoints: [[1, 0, 1], [4, 2, 4]] }],
          creations: [{ id: 2, name: "lantern-kit", bbox_half: [0.2, 0.4, 0.2], entities: [], parts: [{ id: 1, name: "pole", shape: { Cuboid: { x: 0.1, y: 0.8, z: 0.1 } } }] }],
        },
      },
    },
  ];
}

test("the input state and batch are unchanged after a committed call and after a refused one", () => {
  const state = richFixture();
  const committedBatch = richBatch().slice(1);
  const refusedBatch = richBatch();
  const beforeStateText = stateText(state);
  const beforeManifest = manifestText(toManifest(state));
  const beforeCommittedBatch = JSON.stringify(committedBatch);
  const beforeRefusedBatch = JSON.stringify(refusedBatch);

  const committed = ingest(state, committedBatch);
  assert.equal(committed.ok, true, committed.ok ? "" : JSON.stringify(committed.errors));
  assert.equal(stateText(state), beforeStateText);
  assert.equal(manifestText(toManifest(state)), beforeManifest);
  assert.equal(JSON.stringify(committedBatch), beforeCommittedBatch);
  assert.equal(state.byId.get(1)?.name, "hero");
  assert.deepEqual(state.byId.get(1)?.transform.position, [1, 0, 2]);

  const refused = ingest(state, { ops: refusedBatch });
  assert.equal(refused.ok, false);
  if (!refused.ok) assert.deepEqual(refused.errors, ["op 0: invalid: entity 1 can't be its own ancestor"]);
  assert.equal(stateText(state), beforeStateText);
  assert.equal(manifestText(toManifest(state)), beforeManifest);
  assert.equal(JSON.stringify(refusedBatch), beforeRefusedBatch);
});

test("the returned state shares no object with the input state, the input batch or the returned ops", () => {
  const state = richFixture();
  const batch = richBatch().slice(1);
  const inputStateObjects = reachableObjects(state);
  const inputBatchObjects = reachableObjects(batch);

  const done = ingest(state, batch);
  assert.equal(done.ok, true, done.ok ? "" : JSON.stringify(done.errors));
  if (!done.ok) return;

  const resultStateObjects = reachableObjects(done.state);
  const resultOpsObjects = reachableObjects(done.ops);
  const spawnedObjects = reachableObjects(done.spawned);

  for (const [label, a, b] of [
    ["state vs input state", resultStateObjects, inputStateObjects],
    ["state vs input batch", resultStateObjects, inputBatchObjects],
    ["state vs returned ops", resultStateObjects, resultOpsObjects],
    ["ops vs input state", resultOpsObjects, inputStateObjects],
    ["ops vs input batch", resultOpsObjects, inputBatchObjects],
    ["spawned vs state", spawnedObjects, resultStateObjects],
    ["spawned vs ops", spawnedObjects, resultOpsObjects],
  ]) {
    for (const obj of a) assert.equal(b.has(obj), false, `${label}: shared object ${JSON.stringify(obj).slice(0, 120)}`);
  }

  // Mutating one side's nested patch/field cannot move the other side.
  const heroInState = done.state.byId.get(1);
  const heroPatch = done.ops[0].ModifyEntity.patch;
  assert.deepEqual(heroInState?.transform, heroPatch.transform);
  heroPatch.transform.position[0] = 999;
  assert.deepEqual(heroInState?.transform.position, [5, 1, 8]);
  heroInState.transform.scale[0] = 7;
  assert.deepEqual(heroPatch.transform.scale, [1, 1, 1]);

  // Indexes describe exactly the returned entities.
  assert.equal(done.state.byId.size, done.state.entities.length);
  assert.equal(done.state.names.size, done.state.entities.length);
  assert.equal(done.state.nameToId.size, done.state.entities.length);
  for (const e of done.state.entities) {
    assert.equal(done.state.byId.get(e.id), e);
    assert.equal(done.state.names.has(e.name), true);
    assert.equal(done.state.nameToId.get(e.name), e.id);
  }
});

/** Assert no object is reachable from two owners of the returned state —
 *  one object sent in two inner ops of a Batch must not leave two entities
 *  (or an entity and the scene) holding it. The intake's per-op copies
 *  justify exactly this about the returned state, not identical call
 *  results: a caller sharing one object across inner ops is read as the
 *  plain JSON text, which the test below pins.
 *  @param {any} state */
function assertNoCrossOwnership(state) {
  /** @type {[string, Set<object>][]} */
  const owners = state.entities.map((/** @type {any} */ e) => [`entity ${e.id}`, reachableObjects(e)]);
  owners.push(["scene", reachableObjects(state.scene)]);
  owners.push(["environment", reachableObjects(state.environment)]);
  owners.push(["camera", reachableObjects(state.camera)]);
  owners.push(["ambience", reachableObjects(state.ambience)]);
  owners.push(["audioEmitters", reachableObjects(state.audioEmitters)]);
  for (let i = 0; i < owners.length; i++) {
    for (let j = i + 1; j < owners.length; j++) {
      for (const obj of owners[i][1]) {
        assert.equal(owners[j][1].has(obj), false, `${owners[i][0]} and ${owners[j][0]} share an object`);
      }
    }
  }
}

test("one object sent in two inner ops of a Batch never leaves two owners of the returned state holding it", () => {
  const base = () => worldOf({
    version: 3,
    meta: { name: "batch-sharing" },
    entities: [
      { id: 1, name: "a", transform: { position: [0, 0, 0] } },
      { id: 2, name: "b", transform: { position: [1, 0, 0] } },
    ],
    next_entity_id: 3,
  });

  // One shape object in two ModifyEntity ops: flat is the control, the
  // Batch is the case the old per-edit copies kept separate.
  const shape = { Sphere: { radius: 1 } };
  const modifyOps = [
    { ModifyEntity: { id: 1, patch: { shape } } },
    { ModifyEntity: { id: 2, patch: { shape } } },
  ];
  const flatModify = ingest(base(), modifyOps);
  assert.equal(flatModify.ok, true);
  if (flatModify.ok) assertNoCrossOwnership(flatModify.state);
  const batchModify = ingest(base(), [{ Batch: { ops: modifyOps } }]);
  assert.equal(batchModify.ok, true);
  if (batchModify.ok) assertNoCrossOwnership(batchModify.state);

  // One transform object in two SpawnEntity inner ops.
  const transform = { position: [5, 5, 5] };
  const spawnOps = [
    { SpawnEntity: { entity: { id: 3, name: "x", transform } } },
    { SpawnEntity: { entity: { id: 4, name: "y", transform } } },
  ];
  const batchSpawn = ingest(base(), [{ Batch: { ops: spawnOps } }]);
  assert.equal(batchSpawn.ok, true);
  if (batchSpawn.ok) assertNoCrossOwnership(batchSpawn.state);

  // The same two cases one Batch deeper.
  const deepModify = ingest(base(), [{ Batch: { ops: [{ Batch: { ops: modifyOps } }] } }]);
  assert.equal(deepModify.ok, true);
  if (deepModify.ok) assertNoCrossOwnership(deepModify.state);
  const deepSpawn = ingest(base(), [{ Batch: { ops: [{ Batch: { ops: spawnOps } }] } }]);
  assert.equal(deepSpawn.ok, true);
  if (deepSpawn.ok) assertNoCrossOwnership(deepSpawn.state);

  // One object in a ModifyWorld patch and an entity patch.
  const audio = { url: "theme.ogg", volume: 0.5 };
  const worldAndEntity = ingest(base(), [{ Batch: { ops: [
    { ModifyEntity: { id: 2, patch: { audio } } },
    { ModifyWorld: { patch: { tours: [audio] } } },
  ] } }]);
  assert.equal(worldAndEntity.ok, true);
  if (worldAndEntity.ok) assertNoCrossOwnership(worldAndEntity.state);
});

const atmosphereWorld = () => {
  const props = Array.from({ length: 600 }, (_, i) => ({
    id: 100 + i,
    name: `prop_${i}`,
    transform: { position: [i, 0, i % 13] },
    material: { roughness: 0.5 },
  }));
  return worldOf({
    version: 3,
    meta: { name: "atmosphere-crowd" },
    environment: {
      ambient_intensity: 200,
      "ext-atmosphere": {
        time_of_day: { start_hour: 12, rate: 0 },
        keys: [{ hour: 0, fog_density: 0.01 }, { hour: 12, fog_density: 0.02 }],
      },
    },
    entities: [
      { id: 1, name: "ground", transform: { position: [0, 0, 0] } },
      { id: 2, name: "sun", light: { light_type: "directional", intensity: 800, direction: [0, -1, 0] }, "ext-atmosphere": { sun: { altitude_deg: 30, azimuth_deg: 90, illuminance: 800 } } },
      { id: 3, name: "lamp", light: { light_type: "point", intensity: 40, color: [1, 0.8, 0.5, 1] } },
      ...props,
    ],
    next_entity_id: 700,
  });
};

/** 600 unrelated edits, each moving one prop and changing its roughness. */
const unrelatedEdits = () => Array.from({ length: 600 }, (_, i) => ({
  ModifyEntity: { id: `prop_${i}`, patch: { transform: { position: [i, 1, i % 13] }, material: { roughness: 0.25 } } },
}));

test("ext-atmosphere cross-field refusals name the right edit and pointer among 600 unrelated edits, flat and in a Batch", () => {
  const sunBlock = { ModifyEntity: { id: "sun", patch: { "ext-atmosphere": { sun: { altitude_deg: 45, azimuth_deg: 135, illuminance: 2200 } } } } };
  const sunSpot = { ModifyEntity: { id: "sun", patch: { light: { light_type: "spot" } } } };
  const sunPoint = { ModifyEntity: { id: "sun", patch: { light: { light_type: "point" } } } };

  // The light changed last (at index 450): the pointer is the light's type.
  const lightLast = unrelatedEdits();
  lightLast[200] = sunBlock;
  lightLast[450] = sunSpot;
  assert.deepEqual(/** @type {any} */ (ingest(atmosphereWorld(), lightLast)).errors, [
    "op 450: /light/light_type: a sun block needs a directional light",
  ]);
  assert.deepEqual(/** @type {any} */ (ingest(atmosphereWorld(), [{ Batch: { ops: lightLast } }])).errors, [
    "op 0: /light/light_type: a sun block needs a directional light",
  ]);
  assert.deepEqual(/** @type {any} */ (ingest(atmosphereWorld(), [{ Batch: { ops: [{ Batch: { ops: lightLast } }] } }])).errors, [
    "op 0: /light/light_type: a sun block needs a directional light",
  ]);

  // The sun block changed last (at index 450): one edit changed both the
  // block and the light, so the pointer is the sun block itself.
  const blockLast = unrelatedEdits();
  blockLast[200] = sunPoint;
  blockLast[450] = sunBlock;
  assert.deepEqual(/** @type {any} */ (ingest(atmosphereWorld(), blockLast)).errors, [
    "op 450: /ext-atmosphere/sun: a sun block needs a directional light",
  ]);
  assert.deepEqual(/** @type {any} */ (ingest(atmosphereWorld(), [{ Batch: { ops: blockLast } }])).errors, [
    "op 0: /ext-atmosphere/sun: a sun block needs a directional light",
  ]);

  // Keys and time_of_day: whichever of the two changed last owns the
  // refusal, in that edit's frame (SetEnvironment "" vs ModifyWorld "/environment").
  const keysLast = unrelatedEdits();
  keysLast[150] = { ModifyWorld: { patch: { environment: { "ext-atmosphere": { time_of_day: null } } } } };
  keysLast[500] = { SetEnvironment: { env: { "ext-atmosphere": { keys: [{ hour: 0, fog_density: 0.02 }, { hour: 12, fog_density: 0.03 }] } } } };
  assert.deepEqual(/** @type {any} */ (ingest(atmosphereWorld(), keysLast)).errors, [
    "op 500: /ext-atmosphere/time_of_day: keys need a time_of_day block",
  ]);
  assert.deepEqual(/** @type {any} */ (ingest(atmosphereWorld(), [{ Batch: { ops: keysLast } }])).errors, [
    "op 0: /ext-atmosphere/time_of_day: keys need a time_of_day block",
  ]);

  const todLast = unrelatedEdits();
  todLast[150] = { SetEnvironment: { env: { "ext-atmosphere": { keys: [{ hour: 0, fog_density: 0.02 }, { hour: 12, fog_density: 0.03 }] } } } };
  todLast[500] = { ModifyWorld: { patch: { environment: { "ext-atmosphere": { time_of_day: null } } } } };
  assert.deepEqual(/** @type {any} */ (ingest(atmosphereWorld(), todLast)).errors, [
    "op 500: /environment/ext-atmosphere/time_of_day: keys need a time_of_day block",
  ]);
  assert.deepEqual(/** @type {any} */ (ingest(atmosphereWorld(), [{ Batch: { ops: todLast } }])).errors, [
    "op 0: /environment/ext-atmosphere/time_of_day: keys need a time_of_day block",
  ]);

  // A second sun block introduced on lamp (id 3) at index 525, while sun's
  // block was edited at index 75: the later edit names the earlier sun's id.
  const twoSuns = unrelatedEdits();
  twoSuns[75] = sunBlock;
  twoSuns[525] = { ModifyEntity: { id: "lamp", patch: { light: { light_type: "directional" }, "ext-atmosphere": { sun: { altitude_deg: 10, azimuth_deg: 180, illuminance: 300 } } } } };
  assert.deepEqual(/** @type {any} */ (ingest(atmosphereWorld(), twoSuns)).errors, [
    "op 525: /ext-atmosphere/sun: a second sun block: entity 2 already carries one",
  ]);
  assert.deepEqual(/** @type {any} */ (ingest(atmosphereWorld(), [{ Batch: { ops: twoSuns } }])).errors, [
    "op 0: /ext-atmosphere/sun: a second sun block: entity 2 already carries one",
  ]);
});

test("a batch that uses one object in several places gives what the same batch gives as plain JSON text", () => {
  // The code before the intake-cost change answers the cases below otherwise
  // — a second use of one object reads what the first wrote into it — and
  // this is the first of three caller-visible differences: a second use
  // reads as JSON text. The other two: an ops array's named key is dropped
  // (see the odd-shape table below), and groups nest at most 1,024 deep.
  const base = () => worldOf({
    version: 3,
    meta: { name: "json-text" },
    avatar: { model_entity: "pilot", height: 1.7 },
    entities: [
      { id: 1, name: "pilot", transform: { position: [1, 0, 0] } },
      { id: 2, name: "a", transform: { position: [2, 0, 0] } },
      { id: 3, name: "b", transform: { position: [3, 0, 0] } },
      { id: 4, name: "c", transform: { position: [4, 0, 0] } },
    ],
    next_entity_id: 5,
  });
  const rename = { ModifyEntity: { id: "a", patch: { name: "z" } } };
  const spawn = { SpawnEntity: { entity: { name: "n", transform: { position: [5, 0, 0] } } } };
  const taller = { ModifyWorld: { patch: { avatar: { height: 1.9 } } } };
  const under = { parent: "a" };
  /** Assert the receipt equals what the same batch gives as plain JSON
   *  text, and (where the rule names one) the literal outcome.
   *  @param {any} batch @param {any} [literal] */
  const pins = (batch, literal) => {
    const asSent = ingest(base(), batch);
    const asText = ingest(base(), JSON.parse(JSON.stringify(batch)));
    /** @param {any} r */
    const receipt = (r) => ({
      ok: r.ok,
      errors: r.ok ? undefined : r.errors,
      warnings: r.warnings,
      spawned: r.spawned,
      ops: r.ok ? r.ops : undefined,
      state: r.ok ? manifestText(toManifest(r.state)) : undefined,
    });
    assert.deepEqual(receipt(asSent), receipt(asText));
    if (literal) {
      assert.equal(asSent.ok, literal.ok);
      if (!asSent.ok) assert.deepEqual(asSent.errors, literal.errors);
    }
    return asSent;
  };
  // A. one rename op twice in a Batch: the second use reads the name as sent.
  pins([{ Batch: { ops: [rename, rename] } }], { ok: false, errors: ['op 0: no entity is named "a"'] });
  // B. one idless spawn op twice in a Batch.
  pins([{ Batch: { ops: [spawn, spawn] } }], { ok: false, errors: ["op 0: invalid: an entity named 'n' already exists"] });
  // C. the avatar entity deleted, then one avatar merge op twice: commits.
  pins([{ DeleteEntity: { id: 1 } }, { Batch: { ops: [taller, taller] } }], { ok: true });
  // D. one parent patch in two ops of a Batch, the parent renamed between.
  pins([{ Batch: { ops: [
    { ModifyEntity: { id: "b", patch: under } },
    { ModifyEntity: { id: "a", patch: { name: "q" } } },
    { ModifyEntity: { id: "c", patch: under } },
  ] } }], { ok: false, errors: ['op 0: no entity is named "a"'] });
  // E. case A one Batch deeper.
  pins([{ Batch: { ops: [{ Batch: { ops: [rename, rename] } }] } }], { ok: false, errors: ['op 0: no entity is named "a"'] });
  // F. one inner Batch object twice in a Batch.
  const inner = { Batch: { ops: [spawn] } };
  pins([{ Batch: { ops: [inner, inner] } }], { ok: false, errors: ["op 0: invalid: an entity named 'n' already exists"] });
});

/** @param {number} d */
const deepNest = (d) => {
  let op = { ModifyEntity: { id: 1, patch: { transform: { position: [1, 2, 3] } } } };
  for (let i = 0; i < d; i++) op = { Batch: { ops: [op] } };
  return op;
};

test("an edit inside groups is applied at the call depth of an edit sent alone", () => {
  /** @param {number} d */
  const depthOfTheEdit = (d) => {
    const real = globalThis.structuredClone;
    const limit = Error.stackTraceLimit;
    /** @type {number[]} */
    const seen = [];
    globalThis.structuredClone = (v, ...rest) => {
      if (v !== null && typeof v === "object" && v.name === "only-entity") {
        Error.stackTraceLimit = Infinity;
        seen.push(new Error().stack.split("\n").length);
        Error.stackTraceLimit = limit;
      }
      return real(v, ...rest);
    };
    try {
      const r = ingest(worldOf({
        version: 3,
        meta: { name: "w" },
        entities: [{ id: 1, name: "only-entity" }],
        next_entity_id: 2,
      }), [deepNest(d)]);
      assert.equal(r.ok, true);
    } finally {
      globalThis.structuredClone = real;
      Error.stackTraceLimit = limit;
    }
    assert.equal(seen.length, 1);
    return seen[0];
  };
  const depths = [];
  for (const d of [0, 1, 2, 10, 300]) depths.push(depthOfTheEdit(d));
  assert.deepEqual(depths.slice(1), [depths[0], depths[0], depths[0], depths[0]]);
});

test("groups nest up to 1,024 deep; the 1,025th refuses with one sentence", () => {
  const base = () => worldOf({
    version: 3,
    meta: { name: "limit" },
    entities: [{ id: 1, name: "a", transform: { position: [0, 0, 0] } }],
    next_entity_id: 2,
  });
  const limitError = "op 0: Batches nest more than 1024 deep";
  const taken = ingest(base(), [deepNest(1024)]);
  assert.equal(taken.ok, true, JSON.stringify(taken.ok ? "" : taken.errors));
  if (taken.ok) {
    assert.deepEqual(taken.state.byId.get(1)?.transform.position, [1, 2, 3], "the edit inside 1,024 groups applied");
    // JSON text comparison: assert.deepEqual is recursive and overflows on its
    // own stack near this depth, while V8's JSON.stringify is iterative.
    assert.equal(JSON.stringify(taken.ops), JSON.stringify([deepNest(1024)]), "returned ops are the sent nest");
  }
  for (const d of [1025, 20000]) {
    const r = ingest(base(), [deepNest(d)]);
    assert.equal(r.ok, false, `depth ${d}`);
    if (!r.ok) assert.deepEqual(r.errors, [limitError], `depth ${d}`);
  }
  // 1,000 plain groups around array-bodied groups: the plain groups are
  // taken apart by ownCopy, the array-bodied ones are copied whole and
  // counted only by the walk's own check.
  const edit = () => ({ ModifyEntity: { id: 1, patch: { transform: { position: [1, 2, 3] } } } });
  const oddGroup = (/** @type {any} */ op) => ({ Batch: Object.assign([], { ops: [op] }) });
  /** @param {number} oddCount */
  const mixed = (oddCount) => {
    let op = edit();
    for (let i = 0; i < oddCount; i++) op = oddGroup(op);
    for (let i = 0; i < 1000; i++) op = { Batch: { ops: [op] } };
    return [op];
  };
  const atLimit = ingest(base(), mixed(24));
  assert.equal(atLimit.ok, true, JSON.stringify(atLimit.ok ? "" : atLimit.errors));
  const over = ingest(base(), mixed(25));
  assert.equal(over.ok, false);
  if (!over.ok) assert.deepEqual(over.errors, [limitError]);
  // A refused deep nest is one error; the op after it is still tried.
  const spawnNest = (() => {
    let op = { SpawnEntity: { entity: { name: "deep1025", transform: { position: [9, 0, 0] } } } };
    for (let i = 1025; i >= 1; i--) op = { Batch: { ops: [{ SpawnEntity: { entity: { name: `s${i}`, transform: { position: [i, 0, 0] } } } }, op] } };
    return op;
  })();
  const r = ingest(base(), [
    { ModifyEntity: { id: 1, patch: { transform: { position: [4, 4, 4] } } } },
    spawnNest,
    { SpawnEntity: { entity: { name: "deep1025", transform: { position: [9, 1, 0] } } } },
  ]);
  assert.equal(r.ok, false);
  if (!r.ok) assert.deepEqual(r.errors, ["op 1: Batches nest more than 1024 deep"]);
});

test("a 1,000-deep journal unwinds without a trace", () => {
  const base = () => worldOf({
    version: 3,
    meta: { name: "long-journal" },
    entities: [{ id: 1, name: "a", transform: { position: [0, 0, 0] } }],
    next_entity_id: 2,
  });
  let op = { ModifyEntity: { id: "nobody", patch: {} } };
  for (let i = 999; i >= 0; i--) op = { Batch: { ops: [{ SpawnEntity: { entity: { name: `s${i}`, transform: { position: [i, 0, 0] } } } }, op] } };
  const r = ingest(base(), [
    op,
    { SpawnEntity: { entity: { name: "s0", transform: { position: [0, 1, 0] } } } },
    { SpawnEntity: { entity: { name: "s999", transform: { position: [999, 1, 0] } } } },
  ]);
  assert.equal(r.ok, false);
  if (!r.ok) assert.deepEqual(r.errors, ['op 0: no entity is named "nobody"']);
});

test("deeply nested Batches commit to 1,024 and refuse past it", () => {
  const base = () => worldOf({
    version: 3,
    meta: { name: "deep" },
    entities: [{ id: 1, name: "a", transform: { position: [0, 0, 0] } }],
    next_entity_id: 2,
  });
  const depths = [...Array.from({ length: 43 }, (_, i) => 600 + i * 7), 1000, 1024, 1025, 5000, 20000];
  for (const d of depths) {
    /** @type {any} */
    let r;
    assert.doesNotThrow(() => { r = ingest(base(), [deepNest(d)]); }, `depth ${d} threw`);
    if (d <= 1024) {
      assert.equal(r.ok, true, `depth ${d}`);
      if (r.ok) {
        assert.deepEqual(r.state.byId.get(1)?.transform.position, [1, 2, 3], `depth ${d}`);
        assert.equal(JSON.stringify(r.ops), JSON.stringify([deepNest(d)]), `depth ${d}: returned ops`);
      }
    } else {
      assert.equal(r.ok, false, `depth ${d}`);
      if (!r.ok) assert.deepEqual(r.errors, ["op 0: Batches nest more than 1024 deep"], `depth ${d}`);
    }
  }
});

test("an intake-copy refusal in a deep nest refuses before any edit of it runs", () => {
  const base = () => worldOf({
    version: 3,
    meta: { name: "deep-mid" },
    entities: [{ id: 1, name: "a", transform: { position: [0, 0, 0] } }, { id: 2, name: "b", transform: { position: [1, 0, 0] } }],
    next_entity_id: 3,
  });
  const state = base();
  const before = manifestText(toManifest(state));
  const r = ingest(state, [
    { ModifyEntity: { id: 1, patch: { transform: { position: [5, 5, 5] } } } },
    deepNest(20000),
    { ModifyEntity: { id: 2, patch: { name: "a" } } },
  ]);
  assert.equal(r.ok, false);
  if (!r.ok) {
    assert.deepEqual(r.errors, [
      "op 1: Batches nest more than 1024 deep",
      "op 2: invalid: an entity named 'a' already exists",
    ], JSON.stringify(r.errors));
  }
  assert.equal(manifestText(toManifest(state)), before, "input state untouched");
});

test("plain groups around odd-shaped groups never throw", () => {
  const base = () => worldOf({
    version: 3,
    meta: { name: "mixed" },
    entities: [{ id: 1, name: "a", transform: { position: [0, 0, 0] } }],
    next_entity_id: 2,
  });
  const edit = () => ({ ModifyEntity: { id: 1, patch: { transform: { position: [1, 2, 3] } } } });
  const oddGroup = (/** @type {any} */ op) => ({ Batch: Object.assign([], { ops: [op] }) });
  let refused = 0;
  for (let total = 700; total <= 1100; total += 100) {
    for (let oddCount = 0; oddCount <= total; oddCount += 25) {
      let op = edit();
      for (let i = 0; i < oddCount; i++) op = oddGroup(op);
      for (let i = 0; i < total - oddCount; i++) op = { Batch: { ops: [op] } };
      /** @type {any} */
      let r;
      assert.doesNotThrow(() => { r = ingest(base(), [edit(), op]); }, `${total} plain around ${oddCount} odd`);
      if (!r.ok) {
        refused++;
        assert.equal(r.errors.length, 1, `${total}/${oddCount}: ${JSON.stringify(r.errors)}`);
        assert.ok(r.errors[0].startsWith("op 1:"), `${total}/${oddCount}: ${r.errors[0]}`);
      }
    }
  }
  assert.ok(refused > 0, "some configurations refuse");
});

test("odd Batch shapes refuse or commit exactly as before this change", () => {
  const base = () => worldOf({
    version: 3,
    meta: { name: "odd" },
    entities: [{ id: 1, name: "a", transform: { position: [0, 0, 0] } }, { id: 2, name: "b", transform: { position: [1, 0, 0] } }],
    next_entity_id: 3,
  });
  const ok = { ModifyEntity: { id: 1, patch: { transform: { position: [1, 2, 3] } } } };
  const kinds = "an op holds exactly one kind, one of: SpawnEntity, DeleteEntity, ModifyEntity, SetEnvironment, SetCamera, SetAmbience, SpawnAudioEmitter, RemoveAudioEmitter, ModifyWorld, Batch";
  /** @type {any[]} */
  const holeyCase = (() => { const a = [ok, null, ok]; a[1] = undefined; delete a[1]; return a; })();
  /** @type {{name: string, batch: any, want: any}[]} */
  const table = [
    { name: "Batch null", batch: [{ Batch: null }], want: { ok: false, errors: ['op 0: Batch needs an "ops" array'] } },
    { name: "Batch empty object", batch: [{ Batch: {} }], want: { ok: false, errors: ['op 0: Batch needs an "ops" array'] } },
    { name: "ops not an array", batch: [{ Batch: { ops: 5 } }], want: { ok: false, errors: ['op 0: Batch needs an "ops" array'] } },
    { name: "ops object", batch: [{ Batch: { ops: { 0: ok } } }], want: { ok: false, errors: ['op 0: Batch needs an "ops" array'] } },
    { name: "ops array-like Batch", batch: [{ Batch: [ok] }], want: { ok: false, errors: ['op 0: Batch needs an "ops" array'] } },
    { name: "ops with null", batch: [{ Batch: { ops: [ok, null] } }], want: { ok: false, errors: ['op 0: an op is an object like {"SpawnEntity": {…}}'] } },
    { name: "ops with string", batch: [{ Batch: { ops: ["x", ok] } }], want: { ok: false, errors: ['op 0: an op is an object like {"SpawnEntity": {…}}'] } },
    { name: "ops with a hole", batch: [{ Batch: { ops: holeyCase } }], want: { ok: false, errors: ['op 0: an op is an object like {"SpawnEntity": {…}}'] } },
    { name: "empty ops", batch: [{ Batch: { ops: [] } }], want: { ok: true, ops: [{ Batch: { ops: [] } }] } },
    { name: "extra note key", batch: [{ Batch: { ops: [ok], note: { why: "x" } } }], want: { ok: true, note: { why: "x" } } },
    { name: "two kinds, Batch first", batch: [{ Batch: { ops: [ok] }, ModifyEntity: { id: 2, patch: {} } }], want: { ok: false, errors: [`op 0: ${kinds}`] } },
    { name: "two kinds, Batch second", batch: [{ note: 1, Batch: { ops: [ok] } }], want: { ok: false, errors: [`op 0: ${kinds}`] } },
    { name: "refused inner op three groups deep", batch: [{ Batch: { ops: [
      { Batch: { ops: [{ Batch: { ops: [{ ModifyEntity: { id: 99, patch: {} } }] } }] } },
      ok,
    ] } }], want: { ok: false, errors: ["op 0: invalid: no entity 99"] } },
    { name: "batch itself an object", batch: { Batch: { ops: [ok] } }, want: { ok: false, errors: ['a batch is [op, …] or {"ops": [op, …]}'] } },
  ];
  for (const c of table) {
    const r = ingest(base(), c.batch);
    assert.equal(r.ok, c.want.ok, `${c.name}: ${r.ok ? "committed" : JSON.stringify(r.errors)}`);
    if (!c.want.ok) {
      assert.deepEqual(r.errors, c.want.errors, c.name);
    } else if (c.want.ops) {
      assert.deepEqual(r.ops, c.want.ops, c.name);
    } else if (c.want.note) {
      assert.deepEqual(r.ops[0].Batch.note, c.want.note, `${c.name}: note kept`);
      assert.equal(r.ops[0].Batch.ops.length, 1, c.name);
    }
  }
});

test("odd non-JSON Batch shapes refuse or commit with a fixed answer", () => {
  // One row differs from the code before this change: an ops array carrying a
  // named key loses that key in the intake fast path, as JSON text would. The
  // differing row says so explicitly; every other row matches the old answer.
  const base = () => worldOf({
    version: 3,
    meta: { name: "shapes" },
    entities: [{ id: 1, name: "a", transform: { position: [0, 0, 0] } }],
    next_entity_id: 2,
  });
  const edit = () => ({ ModifyEntity: { id: 1, patch: { transform: { position: [1, 2, 3] } } } });
  const kinds = "an op holds exactly one kind, one of: SpawnEntity, DeleteEntity, ModifyEntity, SetEnvironment, SetCamera, SetAmbience, SpawnAudioEmitter, RemoveAudioEmitter, ModifyWorld, Batch";
  class Getter { constructor(ops) { this.items = ops; } get Batch() { return { ops: this.items }; } }
  class Private { #i; constructor(ops) { this.#i = ops; } get Batch() { return { ops: this.#i }; } }
  const hidden = (o, k, v) => Object.defineProperty(o, k, { value: v, enumerable: false });
  const kindsErr = [`op 0: ${kinds}`];
  const notOpErr = ['op 0: an op is an object like {"SpawnEntity": {…}}'];
  const noOpsErr = ['op 0: Batch needs an "ops" array'];
  /** @type {{name: string, make: () => any, want: {ok: boolean, errors?: string[], moved?: boolean, asJson?: string, batchIsArray?: boolean, namedKey?: any, differsFromBefore?: string}}} */
  const table = [
    { name: "an array that carries a Batch key", make: () => Object.assign([], { Batch: { ops: [edit()] } }), want: { ok: false, errors: notOpErr } },
    { name: "a Batch inherited from the prototype", make: () => Object.create({ Batch: { ops: [edit()] } }), want: { ok: false, errors: kindsErr } },
    { name: "a class whose Batch is a prototype getter (own field beside it)", make: () => new Getter([edit()]), want: { ok: false, errors: ['op 0: "items" isn\'t an op kind; the format has: SpawnEntity, DeleteEntity, ModifyEntity, SetEnvironment, SetCamera, SetAmbience, SpawnAudioEmitter, RemoveAudioEmitter, ModifyWorld, Batch'] } },
    { name: "a class whose Batch is a prototype getter (private field)", make: () => new Private([edit()]), want: { ok: false, errors: kindsErr } },
    { name: "a Batch key that is not enumerable", make: () => hidden({}, "Batch", { ops: [edit()] }), want: { ok: false, errors: kindsErr } },
    { name: "an own getter named Batch", make: () => ({ get Batch() { return { ops: [edit()] }; } }), want: { ok: true, moved: true, asJson: '{"Batch":{"ops":[{"ModifyEntity":{"id":1,"patch":{"transform":{"position":[1,2,3]}}}}]}}', batchIsArray: false, namedKey: undefined } },
    { name: "a Batch body that is an array carrying an ops key", make: () => ({ Batch: Object.assign([], { ops: [edit()] }) }), want: { ok: true, moved: true, asJson: '{"Batch":[]}', batchIsArray: true, namedKey: undefined } },
    { name: "a Batch body that is an array [7] carrying an ops key", make: () => ({ Batch: Object.assign([7], { ops: [edit()] }) }), want: { ok: true, moved: true, asJson: '{"Batch":[7]}', batchIsArray: true, namedKey: undefined } },
    { name: "a Batch body that is a function carrying an ops key", make: () => ({ Batch: Object.assign(function f() {}, { ops: [edit()] }) }), want: { ok: false, errors: ["op 0: function f() {} could not be cloned."] } },
    { name: "a Batch body whose ops is inherited", make: () => ({ Batch: Object.create({ ops: [edit()] }) }), want: { ok: false, errors: noOpsErr } },
    { name: "a Batch body whose ops key is not enumerable", make: () => ({ Batch: hidden({}, "ops", [edit()]) }), want: { ok: false, errors: noOpsErr } },
    { name: "a Batch body with a null prototype", make: () => ({ Batch: Object.assign(Object.create(null), { ops: [edit()] }) }), want: { ok: true, moved: true, asJson: '{"Batch":{"ops":[{"ModifyEntity":{"id":1,"patch":{"transform":{"position":[1,2,3]}}}}]}}', batchIsArray: false, namedKey: undefined } },
    { name: "an op with a null prototype", make: () => Object.assign(Object.create(null), { Batch: { ops: [edit()] } }), want: { ok: true, moved: true, asJson: '{"Batch":{"ops":[{"ModifyEntity":{"id":1,"patch":{"transform":{"position":[1,2,3]}}}}]}}', batchIsArray: false, namedKey: undefined } },
    { name: "an ops array that carries a named key", make: () => ({ Batch: { ops: Object.assign([edit()], { why: "x" }) } }), want: { ok: true, moved: true, asJson: '{"Batch":{"ops":[{"ModifyEntity":{"id":1,"patch":{"transform":{"position":[1,2,3]}}}}]}}', batchIsArray: false, namedKey: undefined, differsFromBefore: "the code before this change kept the named key (\"x\"); the fast path reads the op as JSON text would and drops it" } },
    { name: "an ops array with a hole", make: () => ({ Batch: { ops: [edit(), , edit()] } }), want: { ok: false, errors: notOpErr } },
    { name: "the same, one level down", make: () => ({ Batch: { ops: [{ Batch: Object.assign([], { ops: [edit()] }) }] } }), want: { ok: true, moved: true, asJson: '{"Batch":{"ops":[{"Batch":[]}]}}', batchIsArray: false, namedKey: undefined } },
    { name: "an inherited Batch, one level down", make: () => ({ Batch: { ops: [Object.create({ Batch: { ops: [edit()] } })] } }), want: { ok: false, errors: kindsErr } },
  ];
  for (const c of table) {
    const r = ingest(base(), [c.make()]);
    assert.equal(r.ok, c.want.ok, `${c.name}: ${r.ok ? "committed" : JSON.stringify(r.errors)}`);
    if (!c.want.ok) {
      assert.deepEqual(r.errors, c.want.errors, c.name);
      continue;
    }
    assert.deepEqual(r.state.byId.get(1)?.transform?.position, [1, 2, 3], `${c.name}: the entity moved`);
    assert.equal(JSON.stringify(r.ops[0]), c.want.asJson, `${c.name}: returned op as JSON`);
    assert.equal(Array.isArray(r.ops[0]?.Batch), c.want.batchIsArray, `${c.name}: its Batch is an array`);
    assert.equal(r.ops[0]?.Batch?.ops?.why, c.want.namedKey, c.want.differsFromBefore ?? `${c.name}: named key on ops`);
  }
});
