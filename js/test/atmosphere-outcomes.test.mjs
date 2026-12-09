// The ext-atmosphere outcomes (spec/extensions/atmosphere.md, version 0.1,
// experimental; the RFC's cases 1 to 10): conformance/outcomes/atmosphere.json,
// atmosphere-day.json and atmosphere-keys.json, run against
// `environmentAt`. Each assertion's `ops` are folded with this package's
// own fold, as the ops of one entry over the paired world, and the result
// is evaluated at `time_s`. Every assertion must hold, within the files'
// tolerances (conformance/README.md, "environment_at").
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseManifest, foldLog } from "../src/index.js";
import { environmentAt } from "../src/atmosphere.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (/** @type {string} */ p) => readFileSync(path.join(root, p), "utf8");

const DEFAULTS = {
  hour: 5e-5, angle_degrees: 1e-3, intensity_relative: 1e-6, intensity_absolute: 1e-3, density: 1e-6, color: 1e-4,
};
const COLORS = ["background_color", "zenith_color", "horizon_color", "ambient_color", "fog_color"];

/** Distance on the 24-hour circle. */
const circle = (/** @type {number} */ a, /** @type {number} */ b) => {
  const d = Math.abs(a - b) % 24;
  return Math.min(d, 24 - d);
};

/** The angle between two directions, in degrees. */
function degreesBetween(/** @type {number[]} */ a, /** @type {number[]} */ b) {
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]);
  return (Math.atan2(cross, dot) * 180) / Math.PI;
}

const largest = (/** @type {number[]} */ a, /** @type {number[]} */ b) =>
  Math.max(...b.map((x, i) => Math.abs(a[i] - x)));

for (const file of ["conformance/outcomes/atmosphere.json", "conformance/outcomes/atmosphere-day.json",
  "conformance/outcomes/atmosphere-keys.json"]) {
  test(`${file}: environmentAt meets every assertion`, () => {
    const outcomes = JSON.parse(read(file));
    const world = parseManifest(read(outcomes.world));
    const failures = [];
    for (const [n, assertion] of outcomes.expect.entries()) {
      const [[kind, body]] = Object.entries(assertion);
      const at = `#${n} (case ${body.case}) at ${body.time_s}`;
      if (kind !== "environment_at") { failures.push(`${at}: unknown kind ${kind}`); continue; }
      const tol = { ...DEFAULTS, ...outcomes.tolerance, ...body.tolerance };
      const state = foldLog(world, body.ops ? [{ revision: 1, ops: body.ops }] : []);
      const got = environmentAt(state, body.time_s);
      /** @param {number} g @param {number} w */
      const intensityOk = (g, w) => Math.abs(g - w) <= Math.max(tol.intensity_relative * Math.abs(w), tol.intensity_absolute);
      if (body.hour !== undefined && !(circle(got.hour, body.hour) <= tol.hour)) failures.push(`${at}: hour ${got.hour}, not ${body.hour}`);
      if (body.sun) {
        if (!got.sun) failures.push(`${at}: no sun`);
        else {
          if (body.sun.direction) {
            const off = degreesBetween(got.sun.direction, body.sun.direction);
            if (!(off <= tol.angle_degrees)) failures.push(`${at}: direction off ${off}°`);
          }
          if (body.sun.illuminance !== undefined && !intensityOk(got.sun.illuminance, body.sun.illuminance)) {
            failures.push(`${at}: illuminance ${got.sun.illuminance}, not ${body.sun.illuminance}`);
          }
          if (body.sun.color && !(largest(got.sun.color, body.sun.color) <= tol.color)) failures.push(`${at}: sun colour ${got.sun.color}`);
        }
      }
      if (body.ambient_intensity !== undefined && !intensityOk(/** @type {number} */ (got.ambient_intensity), body.ambient_intensity)) {
        failures.push(`${at}: ambient_intensity ${got.ambient_intensity}`);
      }
      if (body.fog_density !== undefined && !(Math.abs(/** @type {number} */ (got.fog_density) - body.fog_density) <= tol.density)) {
        failures.push(`${at}: fog_density ${got.fog_density}`);
      }
      for (const f of COLORS) {
        const g = /** @type {number[]|null} */ (/** @type {any} */ (got)[f]);
        if (body[f] && !(g && largest(g, body[f]) <= tol.color)) failures.push(`${at}: ${f} ${g}`);
      }
    }
    assert.deepEqual(failures, [], `${failures.length} failures in ${outcomes.expect.length} assertions:\n${failures.join("\n")}`);
  });
}
