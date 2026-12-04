// The motion outcomes' generator: an evaluator written from the closed
// forms of spec/world.md ("The motion behaviors") and
// spec/rfcs/motion-behaviors.md, sharing no code with any reference.
// It writes conformance/outcomes/behaviors.json,
// conformance/outcomes/motion.json and
// conformance/outcomes/cinematography-motion.json — the same bytes on
// every run.
//
//   node conformance/outcomes/generate-motion.mjs          write every file
//   node conformance/outcomes/generate-motion.mjs --check  fail if any differs
//   node conformance/outcomes/generate-motion.mjs --f32    the worst error a
//       float32 pipeline makes on every assertion (fields, time and every
//       operation rounded to float32), against the files' tolerances
//
// Plain Node, no dependencies. Matrices are arrays of rows; a rotation's
// columns are where local X, Y and Z go.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = new Set(process.argv.slice(2));

/** The rounding every operation goes through: none, or float32's. */
let r = (/** @type {number} */ x) => x;

// ---- Vectors and matrices -------------------------------------------------

const v3 = (a) => a.map((x) => r(x));
const add = (a, b) => [0, 1, 2].map((i) => r(a[i] + b[i]));
const sub = (a, b) => [0, 1, 2].map((i) => r(a[i] - b[i]));
const scale = (a, s) => a.map((x) => r(x * s));
const dot = (a, b) => r(r(r(a[0] * b[0]) + r(a[1] * b[1])) + r(a[2] * b[2]));
const cross = (a, b) => [
  r(r(a[1] * b[2]) - r(a[2] * b[1])),
  r(r(a[2] * b[0]) - r(a[0] * b[2])),
  r(r(a[0] * b[1]) - r(a[1] * b[0])),
];
const length = (a) => r(Math.sqrt(dot(a, a)));
const sin = (x) => r(Math.sin(x));
const cos = (x) => r(Math.cos(x));
const radians = (d) => r(r(d) * r(Math.PI / 180));
const I3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const columns = (x, y, z) => [[x[0], y[0], z[0]], [x[1], y[1], z[1]], [x[2], y[2], z[2]]];
const column = (m, j) => [m[0][j], m[1][j], m[2][j]];
const mmul = (a, b) => [0, 1, 2].map((i) => [0, 1, 2].map((j) => dot(a[i], column(b, j))));
const mvec = (m, v) => [0, 1, 2].map((i) => dot(m[i], v));
const transpose = (m) => [0, 1, 2].map((i) => [0, 1, 2].map((j) => m[j][i]));

/** Unit `a`, or `fallback` when its length is 1e-12 or less, or not finite. */
function unit(a, fallback) {
  const l = length(a);
  return l > 1e-12 && Number.isFinite(l) ? a.map((x) => r(x / l)) : fallback;
}

/** A right-handed turn of `rad` about `axis`. */
function axisAngle(axis, rad) {
  const [x, y, z] = unit(v3(axis), [0, 1, 0]);
  const c = cos(rad), s = sin(rad), C = r(1 - c);
  return [
    [r(c + r(x * x * C)), r(r(x * y * C) - r(z * s)), r(r(x * z * C) + r(y * s))],
    [r(r(y * x * C) + r(z * s)), r(c + r(y * y * C)), r(r(y * z * C) - r(x * s))],
    [r(r(z * x * C) - r(y * s)), r(r(z * y * C) + r(x * s)), r(c + r(z * z * C))],
  ];
}

/** Intrinsic XYZ Euler degrees: R = Rx·Ry·Rz (spec/world.md "Conventions"). */
const euler = (d) => mmul(mmul(axisAngle([1, 0, 0], radians(d[0])), axisAngle([0, 1, 0], radians(d[1]))),
  axisAngle([0, 0, 1], radians(d[2])));

/** Euler degrees for a rotation: [0, yaw, 0] for a turn about Y alone,
 *  else the branch with Y in [−90°, 90°]. Output only, never rounded. */
function toEuler(m) {
  const deg = (x) => (x * 180) / Math.PI;
  const tidy = (x) => (Math.abs(x) < 1e-12 ? 0 : x);
  if (Math.abs(m[1][1] - 1) < 1e-15 && Math.abs(m[0][1]) < 1e-15 && Math.abs(m[1][0]) < 1e-15) {
    return [0, tidy(deg(Math.atan2(m[0][2], m[2][2]))), 0];
  }
  return [tidy(deg(Math.atan2(-m[1][2], m[2][2]))), tidy(deg(Math.asin(Math.max(-1, Math.min(1, m[0][2]))))),
    tidy(deg(Math.atan2(-m[0][1], m[0][0])))];
}

/** Local +Z along `d`, local +Y as near world +Y as it can be: a zero `d`
 *  faces +Z; a unit `z` parallel to ±Y gets 0.0001 added to its Z and is
 *  renormalized. */
function facing(d) {
  let z = dot(d, d) === 0 ? [0, 0, 1] : d;
  z = scale(z, r(1 / length(z)));
  let x = cross([0, 1, 0], z);
  if (dot(x, x) === 0) {
    z = [z[0], z[1], r(z[2] + 1e-4)];
    z = scale(z, r(1 / length(z)));
    x = cross([0, 1, 0], z);
  }
  x = scale(x, r(1 / length(x)));
  return columns(x, cross(z, x), z);
}

// ---- The closed forms -----------------------------------------------------

const V_MIN = 0.1;

/** bounce: the height at `t`, in closed form (O(1) for any damping). */
function bounceY(h, g, damping, surface, t) {
  if (!(h > 0)) return surface;
  if (t <= 0 || !(g > 0)) return r(surface + h);
  const v0 = r(Math.sqrt(r(2 * g * h)));
  const fall = r(v0 / g);
  if (t < fall) return r(r(surface + h) - r(r(g * t * t) / 2));
  const k = r(Math.sqrt(Math.min(Math.max(damping, 0), 1)));
  if (r(v0 * k) < V_MIN) return surface;
  const arc = (v, tau) => r(surface + Math.max(0, r(r(v * tau) - r(r(g * tau * tau) / 2))));
  const unit = r(r(2 * v0) / g);  // rebound m lasts unit·k^m
  if (k === 1) return arc(v0, r(r(t - fall) % unit));
  const pow = (m) => r(k ** m);
  // K, the last rebound that runs: v0·k^K ≥ V_MIN > v0·k^(K+1).
  // The log estimates are nudged a few steps at most: past 2^53 a step
  // rounds away, and an unbounded nudge would never end.
  const lk = r(Math.log(k));
  let K = Math.max(1, Math.floor(Math.log(V_MIN / v0) / lk));
  for (let i = 0; i < 4 && K > 1 && r(v0 * pow(K)) < V_MIN; i++) K--;
  for (let i = 0; i < 4 && r(v0 * pow(K + 1)) >= V_MIN; i++) K++;
  // The time rebounds 1…m take, unit·k·(1 − k^m)/(1 − k), through expm1
  // so a damping near 1 loses nothing to cancellation; the cycle is S(K).
  const S = (m) => r(r(r(unit * k) * r(-Math.expm1(r(m * lk)))) / r(1 - k));
  const tau = r(r(t - fall) % S(K));
  // The rebound holding tau: the smallest m with S(m) > tau.
  let m = Math.ceil(Math.log1p(-(tau * (1 - k)) / (unit * k)) / lk);
  m = Number.isFinite(m) ? Math.min(Math.max(m, 1), K) : K;
  for (let i = 0; i < 4 && m > 1 && S(m - 1) > tau; i++) m--;
  for (let i = 0; i < 4 && m < K && S(m) <= tau; i++) m++;
  return arc(r(v0 * pow(m)), r(tau - S(m - 1)));
}

/** path_follow: where it stands at `t`, and its facing direction (null on
 *  a segment of no length); null with fewer than two waypoints. */
function pathPoint(waypoints, speed, mode, t) {
  const n = waypoints.length;
  if (n < 2) return null;
  const segments = mode === 'loop' ? n : n - 1;
  const lengths = [];
  for (let i = 0; i < segments; i++) lengths.push(length(sub(waypoints[(i + 1) % n], waypoints[i])));
  const total = lengths.reduce((a, b) => r(a + b), 0);
  if (!(total > 1e-9) || !Number.isFinite(total)) return { position: waypoints[0], direction: null };
  const s = r(speed * t);
  const mod = (a, m) => { const x = r(a % m); return x < 0 ? r(x + m) : x; };
  const sigma = speed >= 0 ? 1 : -1;
  let u, travel = sigma;
  if (mode === 'loop') u = mod(s, total);
  else if (mode === 'ping_pong') {
    const v = mod(s, r(2 * total));
    if (v <= total) u = v; else { u = r(r(2 * total) - v); travel = -sigma; }
  } else u = Math.min(Math.max(s, 0), total);
  // The first segment whose cumulative end is at least u.
  let start = 0;
  for (let i = 0; i < segments; i++) {
    const end = r(start + lengths[i]);
    if (u <= end || i === segments - 1) {
      const a = waypoints[i], b = waypoints[(i + 1) % n];
      const f = lengths[i] > 0 ? Math.min(r(r(u - start) / lengths[i]), 1) : 0;
      return {
        position: add(a, scale(sub(b, a), f)),
        direction: lengths[i] > 0 ? scale(sub(b, a), r(travel / lengths[i])) : null,
      };
    }
    start = end;
  }
}

// ---- A world, posed -------------------------------------------------------

class World {
  constructor(doc) {
    this.entities = new Map(doc.entities.map((e) => [e.id, e]));
    this.byName = new Map(doc.entities.map((e) => [e.name, e.id]));
  }

  resolve(ref) {
    if (ref == null) return null;
    if (typeof ref === 'number') return this.entities.has(ref) ? ref : null;
    return this.byName.get(ref) ?? null;
  }

  /** An ext-cinematography camera turns its local −Z, the way it looks,
   *  where any other entity turns +Z (spec/extensions/cinematography.md). */
  camera(e) {
    const c = e['ext-cinematography']?.camera;
    return c !== null && typeof c === 'object' && !Array.isArray(c);  // an array is no camera
  }

  authored(id) {
    const t = this.entities.get(id).transform ?? {};
    return { p: v3(t.position ?? [0, 0, 0]), R: euler(v3(t.rotation_degrees ?? [0, 0, 0])), s: v3(t.scale ?? [1, 1, 1]) };
  }

  /** The posed ancestors, nearest first. */
  chain(id, t, skipLookAt) {
    const out = [];
    for (let p = this.entities.get(id).parent; p != null; p = this.entities.get(p).parent) out.push(this.pose(p, t, skipLookAt));
    return out;
  }

  toWorld(point, chain) {
    return chain.reduce((q, a) => add(a.p, mvec(a.R, [0, 1, 2].map((i) => r(a.s[i] * q[i])))), point);
  }

  parentRotation(chain) {
    return [...chain].reverse().reduce((m, a) => mmul(m, a.R), I3);
  }

  /** An origin in world space; a look-at target's is found with every
   *  look_at left out. */
  origin(id, t, skipLookAt = false) {
    return this.toWorld(this.pose(id, t, skipLookAt).p, this.chain(id, t, skipLookAt));
  }

  pose(id, t, skipLookAt = false) {
    const e = this.entities.get(id);
    const P = this.authored(id);
    for (const behavior of e.behaviors ?? []) {
      const [[kind, f]] = Object.entries(behavior);
      switch (kind) {
        case 'Orbit': {
          // The centre entity's authored position while `center` is set
          // (the origin when it does not resolve); `center_point` only
          // without `center`; else the origin.
          let c = [0, 0, 0];
          // `center` is set only as a name or an integer id; any other
          // type reads as absent.
          const set = typeof f.center === 'string' || Number.isInteger(f.center);
          if (set) { const cid = this.resolve(f.center); if (cid != null) c = this.authored(cid).p; }
          else if (f.center_point) c = v3(f.center_point);
          const radius = r(f.radius ?? 5), speed = r(f.speed ?? 36), phase = r(f.phase ?? 0);
          const a = unit(v3(f.axis ?? [0, 1, 0]), [0, 1, 0]);
          const up = Math.abs(a[1]) < 0.99 ? [0, 1, 0] : [1, 0, 0];
          const right = unit(cross(up, a), [1, 0, 0]);
          const forward = unit(cross(a, right), [0, 0, 1]);
          // The tilt inclines the plane: the start tips toward +a about
          // −forward, keeping the radius.
          const tilt = radians(r(f.tilt ?? 0));
          const start = add(scale(right, cos(tilt)), scale(a, sin(tilt)));
          const theta = radians(r(r(speed * t) + phase));
          P.p = add(c, scale(add(scale(start, cos(theta)), scale(forward, sin(theta))), radius));
          break;
        }
        case 'LookAt': {
          if (skipLookAt) break;
          const target = this.resolve(f.target);
          if (target == null) break;
          const chain = this.chain(id, t, false);
          const d = sub(this.origin(target, t, true), this.toWorld(P.p, chain));
          P.R = mmul(transpose(this.parentRotation(chain)), facing(this.camera(e) ? scale(d, -1) : d));
          break;
        }
        case 'PathFollow': {
          // A mode other than loop, ping_pong and once reads as loop.
          const mode = ['loop', 'ping_pong', 'once'].includes(f.mode) ? f.mode : 'loop';
          const at = pathPoint((f.waypoints ?? []).map(v3), r(f.speed ?? 2), mode, t);
          if (!at) break;
          P.p = at.position;
          if (f.orient_to_path && at.direction) {
            const Rp = this.parentRotation(this.chain(id, t, skipLookAt));
            const D = mvec(Rp, at.direction);
            P.R = mmul(transpose(Rp), facing(this.camera(e) ? scale(D, -1) : D));
          }
          break;
        }
        case 'Bounce':
          P.p = [P.p[0], bounceY(r(f.height ?? 3), r(f.gravity ?? 9.8), r(f.damping ?? 0.7), r(f.surface_y ?? 0), t), P.p[2]];
          break;
        case 'Spin':
          if (f.pivot) throw new Error(`${e.name}: pivots are not evaluated here`);
          P.R = mmul(P.R, axisAngle(f.axis ?? [0, 1, 0], radians(r(r(r(f.speed ?? 90) * t) + r(f.phase ?? 0)))));
          break;
        case 'Bob': {
          const axis = unit(v3(f.axis ?? [0, 1, 0]), [0, 1, 0]);
          const wave = sin(r(r(r(2 * Math.PI) * r(r(f.frequency ?? 0.5) * t)) + radians(f.phase ?? 0)));
          P.p = add(P.p, scale(axis, r(r(f.amplitude ?? 0.5) * wave)));
          break;
        }
        default:
          throw new Error(`${e.name}: ${kind} is not evaluated here`);
      }
    }
    return P;
  }
}

// ---- The plans: what each file asserts, and when ---------------------------

const S20 = Math.sqrt(20), S17 = Math.sqrt(17);
const PLANS = [
  {
    file: 'conformance/outcomes/behaviors.json',
    world: 'conformance/behaviors.json',
    comment: 'Outcome assertions for conformance/behaviors.json: the motion behaviors orbit, path_follow and bounce, posed in closed form at stated times (spec/rfcs/motion-behaviors.md, proposed; spec/world.md "The motion behaviors"), with orbiter_entity\'s tilt of 15 inclining its plane and watcher aiming at it. The kinds posed and posed_origin, and the tolerance, are defined in conformance/README.md. The plain spins, bobs, pulses and swings are pinned by the references\' own tests. Generated by conformance/outcomes/generate-motion.mjs; no pixel comparison is involved.',
    assertions: [
      ['posed', 'orbiter_entity', [0, 1, 4.5]],
      ['posed', 'watcher', [0, 1, 4.5]],
      ['posed', 'orbiter_point', [0, 0.75, 1.5, 4]],
      ['posed', 'path_loop', [0, 1]],
      ['posed_origin', 'path_loop', [S20 / 2]],
      ['posed', 'path_loop', [3, 7, 10]],
      ['posed', 'path_ping_pong', [0, 2, 8 / 3, 3.5, 4, 6, 7]],
      ['posed', 'path_once', [0, 1, S17 / 1.5, 4, 5.5, 100]],
      ['posed', 'bouncer', [0, 0.4, 1, Math.sqrt(4 / 9.8) + Math.sqrt(2 * 9.8 * 2 * 0.85) / 9.8, 1.5, 15, 16]],
    ],
  },
  {
    file: 'conformance/outcomes/motion.json',
    world: 'conformance/motion.json',
    comment: 'Outcome assertions for conformance/motion.json, the motion behaviors\' harder cases (spec/rfcs/motion-behaviors.md, proposed): a look-at under a turned parent aiming at a moving target listed after it, behaviors composed in array order, an orbit naming both centres, non-Y orbit axes, a negative speed, bounces with and without the defaults, paths too short to follow, vertical look-ats, an oriented ping-pong both ways, look-at targets located with every look_at left out (a target under an aiming turret, and a mutual pair), a bob along a non-unit axis on a turned entity, and an orbit about an axis of no length. The kinds posed and posed_origin, and the tolerance, are defined in conformance/README.md. Generated by conformance/outcomes/generate-motion.mjs.',
    assertions: [
      ['posed_origin', 'eye', [0]],
      ['posed', 'eye', [0, 1.5, 4]],
      ['posed_origin', 'runner', [0, 1.5, 4]],
      ['posed', 'roller', [0, 1, 2.5]],
      ['posed', 'overridden', [0, 1]],
      ['posed', 'both_centres', [0, 3, 6]],
      ['posed', 'backwards_orbit', [0, 2]],
      ['posed', 'oblique_orbit', [0, 4.5]],
      ['posed', 'downward_orbit', [0, 0.5, 1]],
      ['posed', 'reverse_loop', [0, 1, 3, 5]],
      ['posed', 'path_bounce', [0, 0.6, 2, 5]],
      ['posed', 'bounce_bob', [0, 0.3, 1, 5]],
      ['posed', 'default_bounce', [0, 0.5, Math.sqrt(6 / 9.8) + Math.sqrt(2 * 9.8 * 3 * 0.7) / 9.8, 9]],
      ['posed', 'lone_waypoint', [0, 3]],
      ['posed', 'no_length', [0, 3]],
      ['posed', 'skyward', [0]],
      ['posed', 'downcast', [0]],
      ['posed', 'pacer', [0, 1, 3, 5]],
      ['posed', 'back_pacer', [0, 1, 3]],
      ['posed', 'spotter', [1, 2.5]],
      ['posed', 'lead', [0.5, 1.5]],
      ['posed', 'follower', [0.5, 1.5]],
      ['posed', 'tilted_bob', [0, 1]],
      ['posed', 'axisless_orbit', [0, 1]],
    ],
  },
  {
    file: 'conformance/outcomes/cinematography-motion.json',
    world: 'conformance/cinematography-motion.json',
    comment: 'Outcome assertions for conformance/cinematography-motion.json, ext-cinematography cases (spec/extensions/cinematography.md, the -Z sentence proposed for 0.5 by spec/rfcs/motion-behaviors.md): an entity carrying camera takes the rotation built as for LookAt from the reversed direction, the coincident case and the vertical nudge included, so it turns its local -Z where any other entity turns +Z. slate_cam aims at a moving target, dolly_cam rides an oriented loop, crane_cam aims straight down and blind_cam at a target on its own origin. A renderer without the extension skips this file. The kinds posed and posed_origin, and the tolerance, are defined in conformance/README.md. Generated by conformance/outcomes/generate-motion.mjs.',
    assertions: [
      ['posed', 'slate_cam', [0, 1.5]],
      ['posed', 'dolly_cam', [0, 1, 3, 5]],
      ['posed', 'crane_cam', [0]],
      ['posed', 'blind_cam', [0]],
    ],
  },
];

/** Position, scale: metres (and scale factors), each component. Rotation:
 *  the angle between the two rotations, in degrees. */
const TOLERANCE = { length: 1e-4, angle_degrees: 1e-3 };

/** One-line JSON with a space after every comma and colon (no string here holds either). */
const spaced = (x) => JSON.stringify(x).replaceAll(',', ', ').replaceAll(':', ': ');

const tidy = (a) => a.map((x) => (Math.abs(x) < 1e-12 ? 0 : x));

function evaluate(world, kind, name, t) {
  const id = world.byName.get(name);
  if (id == null) throw new Error(`no entity ${name}`);
  if (kind === 'posed_origin') return { origin: world.origin(id, r(t)) };
  const P = world.pose(id, r(t));
  return { p: P.p, R: P.R, s: P.s };
}

function generate(plan) {
  const world = new World(JSON.parse(readFileSync(path.join(repo, plan.world), 'utf8')));
  const lines = [];
  for (const [kind, name, times] of plan.assertions) {
    for (const t of times) {
      const got = evaluate(world, kind, name, t);
      const body = kind === 'posed_origin'
        ? { entity: name, time_s: t, position: tidy(got.origin) }
        : { entity: name, time_s: t, position: tidy(got.p), rotation_degrees: toEuler(got.R), scale: tidy(got.s) };
      lines.push(`    ${spaced({ [kind]: body })}`);
    }
  }
  return `{\n  "comment": ${JSON.stringify(plan.comment)},\n  "world": "${plan.world}",\n` +
    `  "tolerance": ${spaced(TOLERANCE)},\n` +
    `  "expect": [\n${lines.join(',\n')}\n  ]\n}\n`;
}

if (args.has('--f32')) {
  // Every assertion in float32 against float64: the worst error a float32
  // pipeline makes, beside the tolerance.
  let worstLength = 0, worstAngle = 0, where = ['', ''];
  for (const plan of PLANS) {
    const doc = JSON.parse(readFileSync(path.join(repo, plan.world), 'utf8'));
    for (const [kind, name, times] of plan.assertions) {
      for (const t of times) {
        r = (x) => x;
        const exact = evaluate(new World(doc), kind, name, t);
        r = Math.fround;
        const single = evaluate(new World(doc), kind, name, t);
        r = (x) => x;
        const pairs = kind === 'posed_origin' ? [[exact.origin, single.origin]] : [[exact.p, single.p], [exact.s, single.s]];
        for (const [a, b] of pairs) {
          const e = Math.max(...a.map((x, i) => Math.abs(x - b[i])));
          if (e > worstLength) { worstLength = e; where[0] = `${name} at ${t}`; }
        }
        if (exact.R) {
          const chord = Math.max(...[0, 1, 2].map((j) => length(sub(column(exact.R, j), column(single.R, j)))));
          const angle = (2 * Math.asin(Math.min(1, chord / 2)) * 180) / Math.PI;
          if (angle > worstAngle) { worstAngle = angle; where[1] = `${name} at ${t}`; }
        }
      }
    }
  }
  console.log(`float32: worst length error ${worstLength.toExponential(2)} (${where[0]}), tolerance ${TOLERANCE.length}`);
  console.log(`float32: worst angle error ${worstAngle.toExponential(2)}° (${where[1]}), tolerance ${TOLERANCE.angle_degrees}°`);
  process.exit(worstLength <= TOLERANCE.length && worstAngle <= TOLERANCE.angle_degrees ? 0 : 1);
}

let stale = 0;
for (const plan of PLANS) {
  const text = generate(plan);
  const target = path.join(repo, plan.file);
  if (args.has('--check')) {
    if (readFileSync(target, 'utf8') !== text) { console.log(`stale: ${plan.file}`); stale++; }
  } else {
    writeFileSync(target, text);
    console.log(`wrote ${plan.file}`);
  }
}
process.exit(stale ? 1 : 0);
