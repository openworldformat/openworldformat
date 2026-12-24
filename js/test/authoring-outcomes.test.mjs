// The authoring outcome suite (conformance/authoring/cases.json) through
// this reference's `ingest`: each batch over the base world, and what must
// come back — mirrors rust/tests/authoring_outcomes.rs, the normative
// runner. `ops[].path` is a JSON pointer into the committed op,
// `world[].path` one into the named entity, `manifest[].path` one into the
// world as its manifest; `undo_last` checks the world after the inverse of
// the batch's last op; `warnings` is the receipt's warnings, exactly;
// numbers compare by value.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { computeInverse, foldLog, ingest, parseManifest, toManifest } from "../src/index.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
/** The suites this reference runs: the shared one, and the cases for an
 *  authority that implements ext-atmosphere, which this one does. */
const suites = ["cases.json", "ext-atmosphere.json"].map((file) => ({
  file,
  suite: JSON.parse(readFileSync(path.join(root, "conformance/authoring", file), "utf8")),
}));

/** A JSON pointer into a value (`/a/0/b`), or undefined where it leads
 * nowhere. An array segment is a non-negative integer with no sign and no
 * leading zero; a JSON null at the path is a value, not "nowhere".
 * @param {any} value @param {string} pointer */
function at(value, pointer) {
  let node = value;
  for (const raw of pointer.split("/").slice(1)) {
    const key = raw.replaceAll("~1", "/").replaceAll("~0", "~");
    if (Array.isArray(node)) {
      if (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= node.length) return undefined;
      node = node[Number(key)];
    } else if (node !== null && typeof node === "object" && Object.hasOwn(node, key)) node = node[key];
    else return undefined;
  }
  return node;
}

/** Numbers compare by value — the suite writes 2, a float field reads back 2.0.
 * @param {any} a @param {any} b */
function same(a, b) {
  if (typeof a === "number" && typeof b === "number") {
    return Math.abs(a - b) <= 1e-6 * Math.max(Math.abs(a), Math.abs(b), 1);
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  }
  if (a && b && typeof a === "object" && typeof b === "object") {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((k) => k in b && same(a[k], b[k]));
  }
  return a === b;
}

/** @param {string} name @param {any} state @param {any[]} predicates */
function checkWorld(name, state, predicates) {
  for (const p of predicates) {
    const id = state.nameToId.get(p.entity);
    if (p.absent === true) {
      assert.equal(id, undefined, `${name}: entity '${p.entity}' should be absent`);
      continue;
    }
    assert.notEqual(id, undefined, `${name}: no entity '${p.entity}'`);
    const entity = state.byId.get(id);
    const got = at(entity, p.path);
    assert.notEqual(got, undefined, `${name}: '${p.entity}' has nothing at ${p.path}: ${JSON.stringify(entity)}`);
    assert.ok(same(got, p.equals), `${name}: '${p.entity}' at ${p.path} is ${JSON.stringify(got)}, expected ${JSON.stringify(p.equals)}`);
  }
}

/** The `expect` members this runner implements, and their shapes: a case
 * with any other member, a member of the wrong shape, or a member its
 * result never reads fails rather than passing unread.
 * @param {string} name @param {any} expect */
function implemented(name, expect) {
  /** @param {any} v */
  const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  /** @param {boolean} ok @param {string} what */
  const shape = (ok, what) => assert.ok(ok, `${name}: ${what}`);
  shape(isObject(expect), "expect is not an object");
  const known = ["result", "errors_contain", "warnings", "warnings_contain", "spawned", "ops", "world", "manifest", "undo_last"];
  for (const key of Object.keys(expect)) shape(known.includes(key), `expect.${key} is not a member this runner implements`);
  shape(expect.result === "committed" || expect.result === "refused", "expect.result is neither committed nor refused");
  const unread = expect.result === "committed" ? ["errors_contain"] : ["ops", "spawned", "warnings", "warnings_contain", "undo_last"];
  for (const key of unread) shape(!(key in expect), `expect.${key} is never read on a ${expect.result} case`);
  /** @param {any} p */
  const pointer = (p) => typeof p === "string" && (p === "" || p.startsWith("/"));
  /** @param {any} list @param {string} where @param {(p: any) => boolean} predicate */
  const arrayOf = (list, where, predicate) => {
    if (list === undefined) return;
    shape(Array.isArray(list), `${where} is not an array`);
    list.forEach((/** @type {any} */ p, /** @type {number} */ i) => shape(predicate(p), `${where}[${i}] is not of its shape`));
  };
  /** @param {any} p */
  const worldPredicate = (p) => isObject(p) && typeof p.entity === "string"
    && (p.absent === true ? !("path" in p) && !("equals" in p) : !("absent" in p) && pointer(p.path) && "equals" in p);
  /** @param {any} p */
  const manifestPredicate = (p) => isObject(p) && pointer(p.path) && "equals" in p;
  arrayOf(expect.errors_contain, "expect.errors_contain", (p) => typeof p === "string");
  arrayOf(expect.warnings, "expect.warnings", (p) => typeof p === "string");
  arrayOf(expect.warnings_contain, "expect.warnings_contain", (p) => typeof p === "string");
  arrayOf(expect.world, "expect.world", worldPredicate);
  arrayOf(expect.manifest, "expect.manifest", manifestPredicate);
  arrayOf(expect.ops, "expect.ops", (p) => isObject(p) && Number.isInteger(p.op) && p.op >= 0 && pointer(p.path) && "equals" in p);
  if ("spawned" in expect) {
    shape(isObject(expect.spawned) && Object.values(expect.spawned).every((id) => Number.isInteger(id)), "expect.spawned is not an object of ids");
  }
  if ("undo_last" in expect) {
    shape(isObject(expect.undo_last), "expect.undo_last is not an object");
    for (const key of Object.keys(expect.undo_last)) {
      shape(["world", "manifest"].includes(key), `expect.undo_last.${key} is not a member this runner implements`);
    }
    arrayOf(expect.undo_last.world, "expect.undo_last.world", worldPredicate);
    arrayOf(expect.undo_last.manifest, "expect.undo_last.manifest", manifestPredicate);
  }
}

/** @param {string} name @param {any} state @param {any[]} predicates @param {string} where */
function checkManifest(name, state, predicates, where) {
  const manifest = JSON.parse(JSON.stringify(toManifest(state)));
  for (const p of predicates) {
    const got = at(manifest, p.path);
    assert.notEqual(got, undefined, `${name} (${where}): the manifest has nothing at ${p.path}`);
    assert.ok(same(got, p.equals), `${name} (${where}): the manifest at ${p.path} is ${JSON.stringify(got)}, expected ${JSON.stringify(p.equals)}`);
  }
}

for (const { file, suite } of suites) test(`the authoring outcomes hold: ${file}`, () => {
  const base = foldLog(parseManifest(JSON.stringify(suite.base)), []);
  assert.ok(suite.cases.length > 0);
  for (const c of suite.cases) {
    const { name, expect } = c;
    implemented(name, expect);
    const done = ingest(base, c.batch);
    if (expect.result === "committed") {
      assert.equal(done.ok, true, `${name}: refused: ${JSON.stringify(/** @type {any} */ (done).errors)}`);
      if (!done.ok) continue;
      assert.equal(expect.errors_contain, undefined, `${name}: committed, but the suite expects an error`);
      if ("warnings" in expect) assert.deepEqual(done.warnings, expect.warnings, `${name}: warnings`);
      for (const want of expect.warnings_contain ?? []) {
        assert.ok(done.warnings.some((w) => w.includes(want)), `${name}: no warning contains ${JSON.stringify(want)}: ${JSON.stringify(done.warnings)}`);
      }
      for (const [n, id] of Object.entries(expect.spawned ?? {})) {
        assert.equal(done.spawned[n], id, `${name}: spawned ${n} -> ${JSON.stringify(done.spawned)}`);
      }
      for (const p of expect.ops ?? []) {
        const op = done.ops[p.op];
        const got = at(op, p.path);
        assert.notEqual(got, undefined, `${name}: op ${p.op} has nothing at ${p.path}: ${JSON.stringify(op)}`);
        assert.ok(same(got, p.equals), `${name}: op ${p.op} at ${p.path} is ${JSON.stringify(got)}, expected ${JSON.stringify(p.equals)}`);
      }
      checkWorld(name, done.state, expect.world ?? []);
      checkManifest(name, done.state, expect.manifest ?? [], "ingested");
      const folded = foldLog(suite.base, [{ revision: 1, ops: done.ops }]);
      checkManifest(name, folded, expect.manifest ?? [], "folded");
      if ("undo_last" in expect) {
        const last = done.ops[done.ops.length - 1];
        const before = foldLog(suite.base, [{ revision: 1, ops: done.ops.slice(0, -1) }]);
        const inverse = computeInverse(last, before);
        const undone = foldLog(toManifest(done.state), [{ revision: 2, ops: [inverse] }]);
        checkWorld(`${name} (undo_last)`, undone, expect.undo_last.world ?? []);
        checkManifest(name, undone, expect.undo_last.manifest ?? [], "undo_last");
      }
    } else {
      assert.equal(done.ok, false, `${name}: committed, expected refused`);
      if (done.ok) continue;
      for (const want of expect.errors_contain ?? []) {
        assert.ok(done.errors.some((e) => e.includes(want)), `${name}: no error contains ${JSON.stringify(want)}: ${JSON.stringify(done.errors)}`);
      }
      checkWorld(name, base, expect.world ?? []);
      checkManifest(name, base, expect.manifest ?? [], "base");
      assert.equal(expect.undo_last, undefined, `${name}: a refused batch has nothing to undo`);
    }
  }
});
