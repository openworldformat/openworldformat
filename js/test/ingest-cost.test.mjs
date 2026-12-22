// This package's aim: ingest's cost is the number of edits plus the size
// of the world, not their product. This is a work budget, not a stopwatch:
// the slot counter below adds the top-level length of an array argument
// and 1 for anything else, so copying a whole scene counts 1, and it fails
// if a per-edit copy of the world comes back. The nested-shape test further
// down uses a different counter — every object/array reachable from each
// clone argument — and states its own bound.
//
// What was known about the old per-edit-copy implementation this guards
// against: it copies the entities once, rebuilds the three indexes, and
// walks the entities twice for the atmosphere checks per edit — measured
// only through 3,000 edits (12.6 s on the modify shape). Minutes at 10,000
// edits is quadratic extrapolation (about 140 s), not a measurement.

import test from "node:test";
import assert from "node:assert/strict";

import { foldLog, ingest, parseManifest } from "../src/index.js";

const N = 10_000;

/** A world of N distinct entities and N distinct position patches. */
function fixture() {
  const manifest = {
    version: 3,
    meta: { name: "intake-cost" },
    entities: Array.from({ length: N }, (_, i) => ({
      id: i + 1,
      name: `entity_${i + 1}`,
      transform: { position: [i, i % 7, -(i + 1)], scale: [1, 1, 1] },
      material: { roughness: (i % 10) / 10, metallic: 0.2 },
    })),
    next_entity_id: N + 1,
  };
  const ops = Array.from({ length: N }, (_, i) => ({
    ModifyEntity: {
      id: i + 1,
      patch: { transform: { position: [i, (i % 5) + 1, -(i + 1)], visible: i % 2 === 0 } },
    },
  }));
  return { manifest, ops };
}

/** Run `fn` counting every slot passed to structuredClone; throw once the
 *  count passes `budget` so quadratic copying fails fast instead of
 *  running to completion.
 *  @template T @param {number} budget @param {() => T} fn
 *  @returns {{result: T, slots: number}} */
function withCloneBudget(budget, fn) {
  const original = globalThis.structuredClone;
  let slots = 0;
  globalThis.structuredClone = (value, options) => {
    slots += Array.isArray(value) ? value.length : 1;
    if (slots > budget) {
      throw new Error(`ingest deep-cloned more than ${budget} value slots — a per-edit world copy is back`);
    }
    return original(value, options);
  };
  try {
    return { result: fn(), slots };
  } finally {
    globalThis.structuredClone = original;
  }
}

/** @param {any} res @param {number} edits */
function checkReceipt(res, edits) {
  assert.equal(res.ok, true, res.ok ? "" : JSON.stringify(res.errors.slice(0, 3)));
  if (!res.ok) return;
  assert.equal(res.state.entities.length, N);
  assert.equal(res.state.appliedEdits, edits);
  assert.deepEqual(res.state.byId.get(1)?.transform, { position: [0, 1, -1], visible: true, scale: [1, 1, 1] });
  assert.deepEqual(res.state.byId.get(5000)?.transform, { position: [4999, 5, -5000], visible: false, scale: [1, 1, 1] });
  assert.deepEqual(res.state.byId.get(N)?.transform, { position: [N - 1, ((N - 1) % 5) + 1, -N], visible: (N - 1) % 2 === 0, scale: [1, 1, 1] });
  assert.equal(res.state.byId.get(5000)?.material.roughness, (4999 % 10) / 10);
}

// Linear intake clones on the order of 10N slots (one world copy, one undo
// snapshot and one merge-patch clone per edit, and the returned ops).
// The budget is 50x that linear envelope: the old per-edit-copy intake
// needs N*N = 100,000,000 entity slots (20x over budget), while linear
// intake uses ~9N = 90,003 slots (over 50x under budget).
const LINEAR_SLOTS = 10 * N + 64;
const BUDGET = 50 * LINEAR_SLOTS;

test(`a plain list of ${N} edits on ${N} entities stays within a linear clone budget`, { timeout: 10_000 }, () => {
  const { manifest, ops } = fixture();
  const world = foldLog(parseManifest(JSON.stringify(manifest)), []);
  const { result, slots } = withCloneBudget(BUDGET, () => ingest(world, ops));
  checkReceipt(result, N);
  assert.ok(slots <= BUDGET / 50, `cloned ${slots} slots, expected at most ${BUDGET / 50}`);
});

test(`one Batch of ${N} edits on ${N} entities stays within a linear clone budget`, { timeout: 10_000 }, () => {
  const { manifest, ops } = fixture();
  const world = foldLog(parseManifest(JSON.stringify(manifest)), []);
  const { result, slots } = withCloneBudget(BUDGET, () => ingest(world, [{ Batch: { ops } }]));
  checkReceipt(result, 1);
  assert.ok(slots <= BUDGET / 50, `cloned ${slots} slots, expected at most ${BUDGET / 50}`);
});

test("nested Batch shapes copy each op's content a fixed number of times", () => {
  const world = foldLog(parseManifest(JSON.stringify({
    version: 3,
    meta: { name: "nest" },
    entities: Array.from({ length: 5 }, (_, i) => ({ id: i + 1, name: `e${i + 1}`, transform: { position: [i, 0, 0] } })),
    next_entity_id: 6,
  })), []);
  const edit = { ModifyEntity: { id: 1, patch: { transform: { position: [1, 2, 3] } } } };
  const chain = (d) => { let op = edit; for (let i = 0; i < d; i++) op = { Batch: { ops: [op] } }; return [op]; };
  const comb = (d) => { let op = edit; for (let i = 0; i < d; i++) op = { Batch: { ops: [{ ModifyEntity: { id: 2, patch: { transform: { position: [i, 0, 0] } } } }, op] } }; return [op]; };
  /** Objects and arrays reachable from a value.
   *  @param {any} v @returns {number} */
  const count = (v) => {
    let n = 0;
    const seen = new Set();
    const stack = [v];
    while (stack.length > 0) {
      const x = stack.pop();
      if (x === null || typeof x !== "object" || seen.has(x)) continue;
      seen.add(x);
      n += 1;
      if (Array.isArray(x)) stack.push(...x);
      else if (x instanceof Map) { for (const [k, val] of x) { stack.push(k); stack.push(val); } }
      else if (x instanceof Set) stack.push(...x);
      else stack.push(...Object.values(x));
    }
    return n;
  };
  /** Run ingest counting every object/array reachable from each
   *  structuredClone argument.
   *  @param {any} batch @returns {{used: number, ok: boolean}} */
  const measure = (batch) => {
    const original = globalThis.structuredClone;
    let used = 0;
    globalThis.structuredClone = (value, options) => {
      used += count(value);
      return original(value, options);
    };
    try {
      const r = ingest(world, batch);
      return { used, ok: r.ok };
    } finally {
      globalThis.structuredClone = original;
    }
  };
  for (const [label, make] of [
    ["one edit at the bottom of 300 groups", chain],
    ["one edit and one group at each of 300 levels", comb],
  ]) {
    const batch = make(300);
    const inBatch = count(batch[0]);
    const { used, ok } = measure(batch);
    assert.equal(ok, true, label);
    assert.ok(used <= 6 * inBatch + 500, `${label}: cloned ${used} objects/arrays for ${inBatch} in the batch`);
    assert.ok(used >= inBatch, `${label}: cloned ${used}, expected at least the batch's ${inBatch}`);
  }
});
