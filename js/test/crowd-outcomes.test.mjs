// The ext-crowd outcomes (spec/extensions/crowd.md, version 0.1):
// conformance/outcomes/crowd.json, run against `crowdAt`. Each assertion's
// `ops` are folded with this package's own fold, as the ops of one entry
// over the paired world; the crowd entity's posed world transform comes
// from the renderer's pose code (posed-frame.mjs). Every assertion must
// hold, within the file's tolerance (conformance/README.md, "crowd_member").
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseManifest, foldLog } from "../src/index.js";
import { crowdAt } from "../src/crowd.js";
import { posedFrame } from "./posed-frame.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (/** @type {string} */ p) => readFileSync(path.join(root, p), "utf8");

const DEFAULTS = { length: 1e-4, angle_degrees: 1e-3 };
const FIELDS = new Set(["case", "entity", "member", "time_s", "ops", "tolerance",
  "position", "yaw_degrees", "origin", "first_draw", "member_draw"]);

/** The difference of two yaws on the circle, in degrees. */
const yawOff = (/** @type {number} */ a, /** @type {number} */ b) => {
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d);
};
const largest = (/** @type {number[]} */ a, /** @type {number[]} */ b) =>
  Math.max(...b.map((x, i) => Math.abs(a[i] - x)));
/** An expected vector: exactly three finite numbers. */
const isVec3 = (/** @type {unknown} */ v) =>
  Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === "number" && Number.isFinite(x));
const isNum = (/** @type {unknown} */ v) => typeof v === "number" && Number.isFinite(v);
/** A tolerance: an object holding no key but `length` and `angle_degrees`, each a finite number of 0 or more
 *  where present; an absent one takes the default. */
const isTolerance = (/** @type {any} */ v) =>
  v !== null && typeof v === "object" && !Array.isArray(v)
  && Object.keys(v).every((k) => (k === "length" || k === "angle_degrees") && isNum(v[k]) && v[k] >= 0);

/**
 * Every failure of one outcome file, as lines naming the case.
 * @param {any} outcomes the parsed file
 * @returns {string[]}
 */
function crowdFailures(outcomes) {
  const world = parseManifest(read(outcomes.world));
  const failures = [];
  // A file that asserts nothing passes nothing.
  if (!Array.isArray(outcomes.expect) || outcomes.expect.length === 0) return ["the file has no assertions in expect"];
  if ("tolerance" in outcomes && !isTolerance(outcomes.tolerance)) return [`the file's tolerance is malformed: ${JSON.stringify(outcomes.tolerance)}`];
  const authored = foldLog(world, []);
  for (const [n, assertion] of outcomes.expect.entries()) {
    const entries = assertion !== null && typeof assertion === "object" ? Object.entries(assertion) : [];
    if (entries.length !== 1) { failures.push(`#${n}: not one kind`); continue; }
    const [[kind, body]] = entries;
    const at = `#${n} ${body?.case ?? ""}: ${body?.entity} member ${body?.member} at ${body?.time_s}`;
    if (kind !== "crowd_member") { failures.push(`${at}: unknown kind ${kind}`); continue; }
    if (body === null || typeof body !== "object") { failures.push(`${at}: not an object`); continue; }
    const unknown = Object.keys(body).filter((k) => !FIELDS.has(k));
    if (unknown.length) { failures.push(`${at}: fields the kind does not define: ${unknown.join(", ")}`); continue; }
    // The required fields, and every expected value of its type.
    const bad = [];
    if (typeof body.entity !== "string") bad.push("entity");
    if (!Number.isInteger(body.member) || body.member < 0) bad.push("member");
    if (!isNum(body.time_s)) bad.push("time_s");
    if ("position" in body && !isVec3(body.position)) bad.push("position");
    if ("origin" in body && !isVec3(body.origin)) bad.push("origin");
    if ("yaw_degrees" in body && !isNum(body.yaw_degrees)) bad.push("yaw_degrees");
    for (const k of ["first_draw", "member_draw"]) {
      if (k in body && !(Number.isInteger(body[k]) && body[k] >= 0 && body[k] < 2 ** 32)) bad.push(k);
    }
    if ("ops" in body && !Array.isArray(body.ops)) bad.push("ops");
    if ("tolerance" in body && !isTolerance(body.tolerance)) bad.push("tolerance");
    if (bad.length) { failures.push(`${at}: missing or malformed: ${bad.join(", ")}`); continue; }
    const tol = { ...DEFAULTS, ...outcomes.tolerance, ...body.tolerance };
    // Each op must change the folded world: one that does not never applied
    // (a misspelt kind, an entry that is not an op), and its variant would
    // go untested wherever the expected values equal the authored crowd's.
    let state = authored;
    const idle = [];
    for (const [k] of (body.ops ?? []).entries()) {
      const next = foldLog(world, [{ revision: 1, ops: body.ops.slice(0, k + 1) }]);
      // The fold's count of applied edits is not the world.
      if (isDeepStrictEqual({ ...next, appliedEdits: 0 }, { ...state, appliedEdits: 0 })) idle.push(k);
      state = next;
    }
    if (idle.length) { failures.push(`${at}: op ${idle.join(", ")} leaves the folded world unchanged`); continue; }
    const entity = state.entities.find((e) => e.name === body.entity);
    if (!entity) { failures.push(`${at}: no entity`); continue; }
    const frame = body.origin !== undefined ? posedFrame(state, entity.id, body.time_s) : undefined;
    const got = crowdAt(state, entity, body.time_s, frame);
    const m = got?.members[body.member];
    if (!got || !m) { failures.push(`${at}: no such member`); continue; }
    if (body.position !== undefined && !(largest(m.position, body.position) <= tol.length)) failures.push(`${at}: position ${JSON.stringify(m.position)}`);
    if (body.yaw_degrees !== undefined && !(yawOff(m.yaw, body.yaw_degrees) <= tol.angle_degrees)) failures.push(`${at}: yaw ${m.yaw}`);
    if (body.origin !== undefined && !(m.origin && largest(m.origin, body.origin) <= tol.length)) failures.push(`${at}: origin ${JSON.stringify(m.origin)}`);
    if (body.first_draw !== undefined && got.draws[0] !== body.first_draw) failures.push(`${at}: first draw ${got.draws[0]}`);
    if (body.member_draw !== undefined && got.draws[body.member + 1] !== body.member_draw) {
      failures.push(`${at}: member draw ${got.draws[body.member + 1]}`);
    }
  }
  return failures;
}

test("conformance/outcomes/crowd.json: crowdAt meets every assertion", () => {
  const outcomes = JSON.parse(read("conformance/outcomes/crowd.json"));
  const failures = crowdFailures(outcomes);
  assert.deepEqual(failures, [], `${failures.length} failures in ${outcomes.expect.length} assertions:\n${failures.join("\n")}`);
});
