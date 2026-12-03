// The motion behaviors' numeric outcomes (spec/rfcs/motion-behaviors.md,
// proposed): conformance/outcomes/behaviors.json and
// conformance/outcomes/motion.json, run against this renderer's behavior
// code ticked as its frame loop ticks it, 60 frames a second from load.
//
// Marked `todo`: the renderer still steps path_follow and bounce by frame
// time, among other gaps, and fails nearly half the assertions (the RFC
// lists which and why). The test
// records the gap without failing CI, and the RFC does not merge until
// the fix lands and the `todo` comes off.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { makeBehavior } from '../src/render.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FRAME = 1 / 60;

/** The world as the viewer builds it: records, parents, behaviors. */
function build(world) {
  const scene = new THREE.Scene();
  const byName = new Map(), byId = new Map(), records = [];
  for (const def of world.entities) {
    const t = def.transform || {};
    const obj = new THREE.Object3D();
    obj.position.set(...(t.position || [0, 0, 0]));
    obj.rotation.set(...(t.rotation_degrees || [0, 0, 0]).map(THREE.MathUtils.degToRad), 'XYZ');
    obj.scale.set(...(t.scale || [1, 1, 1]));
    const rec = {
      def, object: obj, material: null, light: null,
      base: { position: obj.position.clone(), quaternion: obj.quaternion.clone(), scale: obj.scale.clone(),
        emissive: null, emissiveIntensity: 0, lightIntensity: 0, opacity: 1 },
      behaviors: [], mods: [], resetPosition: false, resetRotation: false, resetScale: false, triggers: [], anim: null,
    };
    records.push(rec);
    byName.set(def.name, rec);
    byId.set(String(def.id), rec);
  }
  for (const rec of records) (rec.def.parent != null ? byId.get(String(rec.def.parent)).object : scene).add(rec.object);
  for (const rec of records) {
    for (const b of rec.def.behaviors || []) {
      const fn = makeBehavior(b, rec, byName, byId);
      if (fn) rec.behaviors.push(fn);
    }
  }
  return { scene, byName, records };
}

/** Run the frame loop from load to `t`, in whole frames that end on `t`. */
function runTo(built, t) {
  const frames = Math.max(1, Math.ceil(t / FRAME));
  const dt = t / frames;
  let elapsed = 0;
  for (let i = 0; i < frames; i++) {
    elapsed += dt;
    for (const rec of built.records) {
      if (rec.resetPosition) rec.object.position.copy(rec.base.position);
      if (rec.resetRotation) rec.object.quaternion.copy(rec.base.quaternion);
      if (rec.resetScale) rec.object.scale.copy(rec.base.scale);
    }
    for (const rec of built.records) for (const b of rec.behaviors) b(t === 0 ? 0 : dt, elapsed);
  }
  built.scene.updateMatrixWorld(true);
}

/** The largest component-wise difference. */
const largest = (a, b) => Math.max(...[0, 1, 2].map((i) => Math.abs(a[i] - b[i])));

/** The angle between two rotations, in degrees: 2·atan2(|v|, |w|) of b⁻¹·a. */
function degreesBetween(a, b) {
  const q = b.clone().invert().multiply(a);
  return THREE.MathUtils.radToDeg(2 * Math.atan2(Math.hypot(q.x, q.y, q.z), Math.abs(q.w)));
}

for (const file of ['conformance/outcomes/behaviors.json', 'conformance/outcomes/motion.json']) {
  test(`${file}: the renderer's behaviors pose every assertion`, { todo: 'closed-form path_follow and bounce (spec/rfcs/motion-behaviors.md)' }, () => {
    const outcomes = JSON.parse(readFileSync(path.join(root, file), 'utf8'));
    const world = JSON.parse(readFileSync(path.join(root, outcomes.world), 'utf8'));
    const failures = [];
    const failing = new Set();
    for (const assertion of outcomes.expect) {
      const [[kind, body]] = Object.entries(assertion);
      const length = body.tolerance?.length ?? outcomes.tolerance?.length ?? 1e-4;
      const angle = body.tolerance?.angle_degrees ?? outcomes.tolerance?.angle_degrees ?? 1e-3;
      const built = build(world);
      runTo(built, body.time_s);
      const obj = built.byName.get(body.entity).object;
      const at = `${kind} ${body.entity} at ${body.time_s}`;
      if (kind === 'posed') {
        const off = largest(obj.position.toArray(), body.position);
        if (off > length) failures.push(`${at}: position off ${off.toFixed(4)} m`);
        const expected = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(...body.rotation_degrees.map(THREE.MathUtils.degToRad), 'XYZ'));
        const turn = degreesBetween(obj.quaternion, expected);
        if (turn > angle) failures.push(`${at}: rotation off ${turn.toFixed(3)}°`);
        if (largest(obj.scale.toArray(), body.scale) > length) failures.push(`${at}: scale off`);
      } else if (kind === 'posed_origin') {
        const off = largest(obj.getWorldPosition(new THREE.Vector3()).toArray(), body.position);
        if (off > length) failures.push(`${at}: origin off ${off.toFixed(4)} m`);
      } else {
        failures.push(`${at}: unknown kind`);
      }
      if (failures.some((f) => f.startsWith(`${at}:`))) failing.add(at);
    }
    assert.deepEqual(failures, [],
      `${failing.size} of ${outcomes.expect.length} assertions fail:\n${failures.join('\n')}`);
  });
}
