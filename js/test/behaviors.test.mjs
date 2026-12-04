// Pivots, phases and the swing (spec/world.md "Behavior and triggers"):
// a behavior is a function of folded time from the authored transform, a
// pivot is a local point that stays put while the entity turns or scales
// about it, and a kind the renderer does not know is skipped, never fatal.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { makeBehavior, holdPivot, pivotOf } from '../src/render.js';

/** A record as the viewer builds one, at an authored transform. */
function record(position, scale = [1, 1, 1], rotationDegrees = [0, 0, 0]) {
  const obj = new THREE.Object3D();
  obj.position.set(...position);
  obj.scale.set(...scale);
  obj.rotation.set(...rotationDegrees.map(THREE.MathUtils.degToRad), 'XYZ');
  return {
    def: {}, object: obj, material: null, light: null,
    base: { position: obj.position.clone(), quaternion: obj.quaternion.clone(), scale: obj.scale.clone(),
      emissive: null, emissiveIntensity: 0, lightIntensity: 0, opacity: 1 },
    behaviors: [], mods: [], resetPosition: false, resetRotation: false, resetScale: false, triggers: [], anim: null,
  };
}

/** One frame at time `t`, as the viewer's tick runs it: the resets, then the behaviors. */
function frame(rec, t) {
  if (rec.resetPosition) rec.object.position.copy(rec.base.position);
  if (rec.resetRotation) rec.object.quaternion.copy(rec.base.quaternion);
  if (rec.resetScale) rec.object.scale.copy(rec.base.scale);
  for (const b of rec.behaviors) b(1 / 60, t);
  return rec.object;
}

/** A local point of the entity, in the parent's frame. */
function at(obj, local) {
  return new THREE.Vector3(...local).multiply(obj.scale).applyQuaternion(obj.quaternion).add(obj.position);
}

function near(actual, expected, tolerance = 1e-5) {
  for (const axis of ['x', 'y', 'z']) {
    assert.ok(Math.abs(actual[axis] - expected[axis]) <= tolerance,
      `${axis}: ${actual[axis]} is not ${expected[axis]} (${actual.toArray()} vs ${expected.toArray()})`);
  }
}

function attach(rec, def) {
  const fn = makeBehavior(def, rec, new Map(), new Map());
  assert.ok(fn, `${Object.keys(def)[0]} makes a behavior`);
  rec.behaviors.push(fn);
  return rec;
}

test('pivotOf: the origin and anything that is not a point are no pivot', () => {
  assert.equal(pivotOf(undefined), null);
  assert.equal(pivotOf([0, 0, 0]), null);
  assert.equal(pivotOf([1, 2]), null);
  assert.deepEqual(pivotOf([0, -1, 0]).toArray(), [0, -1, 0]);
});

test('a spin about its base keeps the base on the hub and sweeps the tip', () => {
  // A blade 2 m tall standing on a hub at y = 0.5 (conformance/behaviors.json).
  const rec = attach(record([9, 1.5, 0]), { Spin: { axis: [0, 0, 1], speed: 90, pivot: [0, -1, 0] } });
  assert.ok(rec.resetRotation && rec.resetPosition);
  for (const t of [0, 0.5, 1, 2.3, 7.25]) {
    near(at(frame(rec, t), [0, -1, 0]), new THREE.Vector3(9, 0.5, 0));
  }
  // A quarter turn about +Z takes the tip from above the hub to its left.
  near(at(frame(rec, 1), [0, 1, 0]), new THREE.Vector3(7, 0.5, 0));
  near(at(frame(rec, 2), [0, 1, 0]), new THREE.Vector3(9, -1.5, 0));
});

test('a spin without a pivot turns in place, and phase is time already spent', () => {
  const plain = attach(record([1, 2, 3]), { Spin: { axis: [0, 1, 0], speed: 90 } });
  assert.equal(plain.resetPosition, false);
  frame(plain, 3.3);
  near(plain.object.position, new THREE.Vector3(1, 2, 3));
  const ahead = attach(record([1, 2, 3]), { Spin: { axis: [0, 1, 0], speed: 90, phase: 90 } });
  const q = frame(ahead, 0).quaternion.clone();
  const same = frame(plain, 1).quaternion;
  assert.ok(Math.abs(q.angleTo(same)) < 1e-6, 'phase 90° at t=0 is 90°/s at t=1');
});

test('two spins on one entity compose from the authored rotation each frame', () => {
  const rec = record([0, 0, 0]);
  attach(rec, { Spin: { axis: [0, 1, 0], speed: 90 } });
  attach(rec, { Spin: { axis: [1, 0, 0], speed: 30 } });
  const expected = new THREE.Quaternion()
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2))
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 6));
  // The same frame twice: absolute in time, not accumulated.
  frame(rec, 1);
  assert.ok(Math.abs(frame(rec, 1).quaternion.angleTo(expected)) < 1e-6);
});

test('a swing hangs from its top and rocks to its amplitude', () => {
  // A sign 1.2 m tall under a hook at y = 3 (conformance/behaviors.json).
  const rec = attach(record([9, 2.4, -4]), { Swing: { axis: [0, 0, 1], amplitude: 30, frequency: 0.25, pivot: [0, 0.6, 0] } });
  for (const t of [0, 0.3, 1, 2, 3.7]) near(at(frame(rec, t), [0, 0.6, 0]), new THREE.Vector3(9, 3, -4));
  // sin(2π · 0.25 · 1) = 1: the full 30° about +Z, the bottom swings to +X.
  const bottom = at(frame(rec, 1), [0, -0.6, 0]);
  near(bottom, new THREE.Vector3(9 + 1.2 * Math.sin(Math.PI / 6), 3 - 1.2 * Math.cos(Math.PI / 6), -4));
  // sin(2π · 0.25 · 3) = −1: the other way.
  near(at(frame(rec, 3), [0, -0.6, 0]), new THREE.Vector3(9 - 1.2 * Math.sin(Math.PI / 6), 3 - 1.2 * Math.cos(Math.PI / 6), -4));
  // At rest it hangs straight: the authored transform.
  near(at(frame(rec, 2), [0, -0.6, 0]), new THREE.Vector3(9, 1.8, -4));
});

test('a swing takes its defaults: a 30° hinge across X at half a hertz', () => {
  const rec = attach(record([0, 0, 0]), { Swing: {} });
  const q = frame(rec, 0.5).quaternion; // sin(π/2) = 1
  const expected = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(30));
  assert.ok(Math.abs(q.angleTo(expected)) < 1e-6);
});

test('a pulse about its base breathes on the ground', () => {
  // A unit cube on the ground, pivot at its base.
  const rec = attach(record([-9, 0.5, 0]), { Pulse: { min_scale: 0.5, max_scale: 1.5, frequency: 0.25, pivot: [0, -0.5, 0] } });
  assert.ok(rec.resetScale && rec.resetPosition);
  for (const t of [0, 1, 2, 3, 0.37]) near(at(frame(rec, t), [0, -0.5, 0]), new THREE.Vector3(-9, 0, 0));
  // sin(2π · 0.25 · 1) = 1: scale 1.5, the top at 1.5 m.
  near(at(frame(rec, 1), [0, 0.5, 0]), new THREE.Vector3(-9, 1.5, 0));
  near(frame(rec, 1).scale, new THREE.Vector3(1.5, 1.5, 1.5));
  // sin(…· 3) = −1: scale 0.5.
  near(at(frame(rec, 3), [0, 0.5, 0]), new THREE.Vector3(-9, 0.5, 0));
});

test('a pulse without a pivot scales about its centre, with the schema defaults', () => {
  const rec = attach(record([2, 2, 2]), { Pulse: { frequency: 0.25 } });
  assert.equal(rec.resetPosition, false);
  near(frame(rec, 1).scale, new THREE.Vector3(1.1, 1.1, 1.1));
  near(frame(rec, 3).scale, new THREE.Vector3(0.9, 0.9, 0.9));
  near(rec.object.position, new THREE.Vector3(2, 2, 2));
});

test('the pivot is measured before the scale and turns with the authored rotation', () => {
  // A blade scaled ×2 and authored turned 90° about Y: the base is still
  // [0, −1, 0] in its own frame, 2 m below its centre in the parent's.
  const rec = attach(record([0, 2, 0], [2, 2, 2], [0, 90, 0]), { Spin: { axis: [0, 0, 1], speed: 90, pivot: [0, -1, 0] } });
  for (const t of [0, 0.5, 1.5]) near(at(frame(rec, t), [0, -1, 0]), new THREE.Vector3(0, 0, 0));
});

test('holdPivot moves an object by what a change did to the point', () => {
  const obj = new THREE.Object3D();
  obj.position.set(0, 1, 0);
  const q0 = obj.quaternion.clone();
  const s0 = obj.scale.clone();
  obj.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
  holdPivot(obj, new THREE.Vector3(0, -1, 0), q0, s0);
  // The base, once at the origin, is still there.
  near(at(obj, [0, -1, 0]), new THREE.Vector3(0, 0, 0));
});

test('a kind the renderer does not know is skipped, never fatal', () => {
  const rec = record([0, 0, 0]);
  assert.equal(makeBehavior({ Wobble: { rate: 2 } }, rec, new Map(), new Map()), null);
  assert.equal(makeBehavior('Spin', rec, new Map(), new Map()), null);
});

test('a bob adds to what the behaviors before it left, so a wheel can bob on its axle', () => {
  // A quarter turn about the base moves the centre a metre left; a bob at its
  // crest lifts it half a metre from there — not from the authored position.
  const rec = attach(record([9, 1.5, 0]), { Spin: { axis: [0, 0, 1], speed: 90, pivot: [0, -1, 0] } });
  attach(rec, { Bob: { axis: [0, 1, 0], amplitude: 0.5, frequency: 0.25 } });
  near(frame(rec, 1).position, new THREE.Vector3(8, 1, 0));
  // Alone, from the authored position, and back to it at the trough.
  const alone = attach(record([2, 3, 4]), { Bob: { amplitude: 0.5, frequency: 0.25 } });
  near(frame(alone, 1).position, new THREE.Vector3(2, 3.5, 4));
  near(frame(alone, 3).position, new THREE.Vector3(2, 2.5, 4));
});

test('a behavior with a non-finite field does not run', () => {
  // JSON.parse reads an out-of-range literal as Infinity (spec/world.md
  // "The motion behaviors": the pose stays as the behaviors before it left it).
  const rec = record([1, 2, 3]);
  assert.equal(makeBehavior(JSON.parse('{"Bob": {"amplitude": 1e400}}'), rec, new Map(), new Map()), null);
  assert.equal(makeBehavior(JSON.parse('{"Orbit": {"center_point": [0, -1e999, 0]}}'), rec, new Map(), new Map()), null);
  assert.ok(makeBehavior({ Bob: { amplitude: 1 } }, rec, new Map(), new Map()));
});

test('a bounce that barely loses height is posed at once, however far into the loop', async () => {
  const { bounceHeight } = await import('../src/render.js');
  // Within about 1e-15 of 1 the rebound count passes 2^53, where a step
  // of one rounds away: the estimate's nudges are bounded, so it returns.
  for (const damping of [0.9999, 0.99999999, 0.9999999999999999, 1 - 2 ** -51]) {
    const started = performance.now();
    for (const t of [0.5, 10, 1e3, 1e6]) {
      const y = bounceHeight(2, 9.81, damping, 0, t);
      assert.ok(Number.isFinite(y) && y >= 0 && y <= 2, `damping ${damping} at ${t}: ${y}`);
    }
    assert.ok(performance.now() - started < 50, `damping ${damping} took ${performance.now() - started} ms`);
  }
  // Exactly 1 never loses height: the drop repeats from the top.
  const unit = 2 * Math.sqrt(2 * 9.81 * 2) / 9.81;
  assert.ok(Math.abs(bounceHeight(2, 9.81, 1, 0, Math.sqrt(4 / 9.81) + unit * 7 + unit / 2) - 2) < 1e-9);
});

/** An orbiter about entity 1, with the viewer's lookup maps it reads each tick. */
function orbiting(centre) {
  const byName = new Map();
  const byId = new Map();
  if (centre) { byName.set('hub', centre); byId.set('1', centre); }
  const moon = record([0, 0, 0]);
  const fn = makeBehavior({ Orbit: { center: 1, radius: 2, speed: 0 } }, moon, byName, byId);
  moon.behaviors.push(fn);
  return { moon, byName, byId };
}

test('an orbit reads its centre each tick: moved, deleted, or spawned after the orbiter', () => {
  const hub = record([0, 0, 0]);
  const { moon, byName, byId } = orbiting(hub);
  // It starts at +Z of its centre (spec/world.md, Orbit).
  const firstSpot = frame(moon, 0).position.clone();
  near(firstSpot, new THREE.Vector3(0, 0, 2));
  // A ModifyEntity moves the hub's authored position: the moon follows.
  hub.base.position.set(10, 0, 0);
  near(frame(moon, 0).position, firstSpot.clone().add(new THREE.Vector3(10, 0, 0)));
  // A DeleteEntity of the hub: the centre no longer resolves, so the origin.
  byName.delete('hub'); byId.delete('1');
  near(frame(moon, 0).position, firstSpot);
  // A hub spawned after the moon is picked up.
  const late = record([0, 5, 0]);
  byId.set('1', late);
  near(frame(moon, 0).position, firstSpot.clone().add(new THREE.Vector3(0, 5, 0)));
});

test('an orbit whose centre is never there circles the origin; a wrong-typed centre reads as absent', () => {
  const { moon } = orbiting(null);
  const spot = frame(moon, 0).position.clone();
  near(spot, new THREE.Vector3(spot.x, 0, spot.z));
  assert.ok(Math.abs(spot.length() - 2) < 1e-9);
  const rec = record([0, 0, 0]);
  rec.behaviors.push(makeBehavior({ Orbit: { center: [1], center_point: [3, 0, 0], radius: 2, speed: 0 } }, rec, new Map(), new Map()));
  near(frame(rec, 0).position, spot.clone().add(new THREE.Vector3(3, 0, 0)));
});

test('a look-at through a loop of parents is cut, not followed', async () => {
  const { poseContext } = await import('../src/render.js');
  const byName = new Map();
  const byId = new Map();
  const [a, b, eye] = [record([0, 0, -3]), record([0, 0, -1]), record([0, 0, 0])];
  a.def = { id: 1, parent: 2 };
  b.def = { id: 2, parent: 1 };
  eye.def = { id: 3, parent: 1 };
  for (const rec of [a, b, eye]) byId.set(String(rec.def.id), rec);
  for (const rec of [a, b]) rec.behaviors.push(makeBehavior({ LookAt: { target: 3 } }, rec, byName, byId));
  eye.behaviors.push(makeBehavior({ LookAt: { target: 1 } }, eye, byName, byId));
  const ctx = poseContext();
  for (const rec of [a, b, eye]) for (const fn of rec.behaviors) fn(1 / 60, 0, ctx);
  for (const rec of [a, b, eye]) {
    assert.ok(rec.object.quaternion.toArray().every(Number.isFinite), 'a finite rotation');
  }
});

test('a path_follow whose mode is not one it knows walks the loop, closing leg and all', () => {
  const path = { waypoints: [[0, 0, 0], [4, 0, 0], [4, 0, 3]], speed: 2 };
  const typo = attach(record([0, 0, 0]), { PathFollow: { ...path, mode: 'pingpong' } });
  const loop = attach(record([0, 0, 0]), { PathFollow: { ...path, mode: 'loop' } });
  for (const t of [1, 3, 5.1]) near(frame(typo, t).position, frame(loop, t).position.clone());
});

test('only an object counts as a camera: an array does not turn the entity\'s -Z', () => {
  const byName = new Map();
  const byId = new Map();
  const floor = record([0, 0, 0]);
  floor.def = { id: 1 };
  byId.set('1', floor);
  const turned = (camera) => {
    const rec = record([0, 0, 5]);
    rec.def = { id: 2, 'ext-cinematography': { camera } };
    rec.behaviors.push(makeBehavior({ LookAt: { target: 1 } }, rec, byName, byId));
    return new THREE.Vector3(0, 0, 1).applyQuaternion(frame(rec, 0).quaternion);
  };
  near(turned([]), new THREE.Vector3(0, 0, -1));
  near(turned({}), new THREE.Vector3(0, 0, 1));
});

/** The bounce rebound by rebound, its times summed with Neumaier
 *  compensation: the text's definition, to hold the closed form to. */
function bounceBySum(h, g, damping, t) {
  const v0 = Math.sqrt(2 * g * h), fall = v0 / g, r = Math.sqrt(damping);
  if (t < fall) return h - (g * t * t) / 2;
  const tau = t - fall;
  let sum = 0, c = 0;
  for (let k = 1; ; k++) {
    const v = v0 * r ** k, span = (2 * v) / g;
    const total = sum + c;
    if (total + span > tau) { const local = tau - total; return Math.max(0, v * local - (g * local * local) / 2); }
    const y = sum + span;
    c += Math.abs(sum) >= Math.abs(span) ? (sum - y) + span : (span - y) + sum;
    sum = y;
  }
}

test('a bounce a hair under damping 1 keeps to the rebound-by-rebound sum', async () => {
  const { bounceHeight } = await import('../src/render.js');
  const damping = 1 - 1e-11;
  let worst = 0;
  for (let t = 1; t < 6000; t += 37.3) worst = Math.max(worst, Math.abs(bounceHeight(3, 9.8, damping, 0, t) - bounceBySum(3, 9.8, damping, t)));
  assert.ok(worst < 1e-6, `worst ${worst} m from the summed rebounds`);
});

test('a numeric field that is not a number reads as absent and takes its default', () => {
  for (const damping of ['abc', {}, null, [0.5]]) {
    const odd = attach(record([0, 0, 0]), { Bounce: { damping } });
    const plain = attach(record([0, 0, 0]), { Bounce: {} });
    for (const t of [0.5, 2, 5]) near(frame(odd, t).position, frame(plain, t).position.clone());
  }
  const odd = attach(record([0, 0, 0]), { Orbit: { radius: '3', speed: true } });
  const plain = attach(record([0, 0, 0]), { Orbit: {} });
  near(frame(odd, 1.5).position, frame(plain, 1.5).position.clone());
});

test('a 2000-deep chain of oriented paths, deepest listed first, poses without exhausting the stack', async () => {
  const { poseContext } = await import('../src/render.js');
  const byName = new Map();
  const byId = new Map();
  const links = [];
  for (let i = 2000; i >= 1; i--) {
    const rec = record([0.3, 0.1, 0.2]);
    rec.def = { id: i, parent: i > 1 ? i - 1 : undefined };
    byId.set(String(i), rec);
    links.push(rec);
  }
  for (const rec of links) {
    rec.behaviors.push(makeBehavior({ PathFollow: { waypoints: [[0, 0, 0], [1, 0, 0]], orient_to_path: true } }, rec, byName, byId));
  }
  const ctx = poseContext();
  for (const rec of links) for (const fn of rec.behaviors) fn(1 / 60, 1.25, ctx);
  for (const rec of links) assert.ok(rec.object.quaternion.toArray().every(Number.isFinite));
});
