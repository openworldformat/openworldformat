// The ext-crowd outcomes' generator: an evaluator written from the
// formulas of spec/extensions/crowd.md (version 0.1), with the spin and
// the orbit of spec/world.md for a moving parent, sharing no code with any
// reference. It writes the conformance world conformance/crowd.json and
// the outcome file that pairs with it, conformance/outcomes/crowd.json —
// the same bytes on every run.
//
//   node conformance/outcomes/generate-crowd.mjs          write both files
//   node conformance/outcomes/generate-crowd.mjs --check  fail if either differs
//   node conformance/outcomes/generate-crowd.mjs --f32    the worst error a
//       float32 pipeline makes on every assertion (fields, time and every
//       operation rounded to float32), against the file's tolerances, and
//       the large area crowd below
//
// Plain Node, no dependencies. The kind crowd_member and its tolerance
// are defined in conformance/README.md. Every run, --check included,
// evaluates every assertion again in float32 and refuses to write, or
// fails, when one leaves the tolerance, or when its block holds a number
// the page's row on a non-finite number names that float32 cannot hold
// (a float32 reader has no crowd there); a case whose coordinates float32
// rounds across a rule is refused there. Before that, four guards on the
// double-precision values refuse a case that sits near a rule's
// threshold, where float32 and double can fall on different sides: a
// route member within 1e-3 m of a segment's end, the route's start or its
// end; a route whose length is within 1e-10 m of the 1e-9 m of a route of
// no length, on either side; a route segment whose horizontal length is
// above 0 and below 1e-6 m, near the 1e-12 m below which it borrows a
// yaw, on a route long enough to read its yaws; and an area member facing
// inward or outward whose horizontal offset is above 0 and below 1e-6 m,
// near the 1e-12 m below which it faces as random.
//
// --f32 also prints, for an area crowd of 4096 in a circle of radius 2 m
// over the seeds SPIRAL_SEEDS names, the range of the first member whose
// float32 position leaves the length tolerance, and the worst float32
// position error over members 0 to 11, the members the cases assert.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = new Set(process.argv.slice(2));
const EXT = 'ext-crowd';
const TOLERANCE = { length: 1e-4, angle_degrees: 1e-3 };
const MARGIN = 1e-3;
/** The seeds --f32 measures a large area crowd over. */
const SPIRAL_SEEDS = [0, 1, 2, 3, 5, 7, 13, 19, 21, 42, 1000, 123456789, 9007199254740991];

/** The rounding every operation goes through: none, or float32's. */
let r = (/** @type {number} */ x) => x;

// ---- The generator: PCG32 as spec/extensions/npc.md pins it ----------------

const drawn = new Map();
function draws(seed, n) {
  const key = `${seed}|${n}`;
  if (!drawn.has(key)) drawn.set(key, pcg(seed, n));
  return drawn.get(key);
}

function pcg(seed, n) {
  const M = (1n << 64n) - 1n, mul = 6364136223846793005n;
  let state = 0n;
  state = (state * mul + 1n) & M;
  state = (state + BigInt(seed)) & M;
  state = (state * mul + 1n) & M;
  const out = [];
  for (let k = 0; k < n; k++) {
    const old = state;
    state = (old * mul + 1n) & M;
    const x = (((old >> 18n) ^ old) >> 27n) & 0xffffffffn;
    const rot = old >> 59n;
    out.push(Number(((x >> rot) | (x << ((32n - rot) & 31n))) & 0xffffffffn));
  }
  return out;
}

// ---- The members, from the page ------------------------------------------

const DEG = 180 / Math.PI;
const sin = (x) => r(Math.sin(x));
const cos = (x) => r(Math.cos(x));
const yawOf = (dx, dz) => r(Math.atan2(dx, dz) * DEG);
/** The core's length (spec/world.md): √(x² + y² + z²), squares that overflow giving an infinite length. */
const hyp = (...v) => r(Math.sqrt(v.reduce((sum, x) => r(sum + r(x * x)), 0)));

/** The block as a reader reads it (the cases use readable blocks, and the
 *  rows the ops exercise: a count above 4096, an absent seed, a facing on
 *  a route or not listed, a width below 0). */
function readBlock(b) {
  const count = Math.min(b.count, 4096);
  const facing = ['random', 'inward', 'outward'].includes(b.facing) ? b.facing : 'random';
  return { ...b, count, facing, seed: b.seed ?? 0 };
}

/** Member i of the crowd at t: {position, yaw, s?, boundaries?}. */
function member(block, i, t) {
  const b = readBlock(block);
  const n = b.count;
  const d = draws(b.seed, n + 1);
  const u = d.map((x) => r(x / 4294967296));
  if (b.area) {
    const [rx, rz] = b.area.radii.map((x) => Math.max(0, r(x)));
    const rho = r(Math.sqrt(r(r(i + 0.5) / n)));
    const theta = r(r(i * r(Math.PI * r(3 - Math.sqrt(5)))) + r(r(2 * Math.PI) * u[0]));
    const p = [r(r(rx * rho) * sin(theta)), 0, r(r(rz * rho) * cos(theta))];
    const flat = hyp(p[0], p[2]);
    let yaw = r(360 * u[i + 1]);
    if (flat > 1e-12 && b.facing === 'inward') yaw = yawOf(-p[0], -p[2]);
    if (flat > 1e-12 && b.facing === 'outward') yaw = yawOf(p[0], p[2]);
    return { position: p, yaw, flat, facing: b.facing, d, n };
  }
  const route = b.route;
  const pts = (route.points ?? []).map((p) => p.map(r));
  const closed = route.closed === true;
  const width = Math.max(0, r(route.width ?? 0)), speed = r(route.speed ?? 0);
  const segs = [];
  for (let k = 0; k + 1 < pts.length; k++) segs.push([pts[k], pts[k + 1]]);
  if (closed && pts.length >= 2) segs.push([pts[pts.length - 1], pts[0]]);
  const lens = segs.map(([a, c]) => hyp(c[0] - a[0], c[1] - a[1], c[2] - a[2]));
  let L = 0;
  for (const l of lens) L = r(L + l);
  // Each segment's horizontal length, against the 1e-12 m below which it borrows a yaw.
  const flats = segs.map(([a, c]) => hyp(c[0] - a[0], c[2] - a[2]));
  if (pts.length < 2 || !(L > 1e-9) || !Number.isFinite(L)) {
    return { position: pts.length ? [...pts[0]] : [0, 0, 0], yaw: 0, d, n, L, flats };
  }
  const own = segs.map(([a, c], k) => (flats[k] > 1e-12 ? yawOf(c[0] - a[0], c[2] - a[2]) : null));
  const segYaw = (k) => {
    for (let c = 0; c < (closed ? segs.length : k + 1); c++) {
      const y = own[(k - c + segs.length) % segs.length];
      if (y !== null) return y;
    }
    return 0;
  };
  let s = r(r(r(L * r(i + u[0])) / n) + r(speed * r(t)));
  s = r(s - r(L * Math.floor(r(s / L))));
  // A finite result that rounding leaves outside [0, L) is taken as 0.
  if (s < 0 || s >= L) s = 0;
  // Every segment's cumulative start and end, 0 and L among them: the
  // boundaries no case may sit on.
  const ends = [0];
  for (let j = 0, cum = 0; j < segs.length; j++) { cum = r(cum + lens[j]); ends.push(cum); }
  // The first segment whose cumulative end exceeds s, the last if none does.
  let k = segs.length - 1, start = r(L - lens[k]);
  for (let j = 0, cum = 0; j < segs.length; j++) {
    if (r(cum + lens[j]) > s) { k = j; start = cum; break; }
    cum = r(cum + lens[j]);
  }
  const [a, c] = segs[k];
  const f = r(r(s - start) / lens[k]);
  const psi = segYaw(k);
  const off = r(r(u[i + 1] - 0.5) * width);
  const rad = r(psi / DEG);
  return {
    position: [
      r(r(a[0] + r(f * r(c[0] - a[0]))) + r(off * cos(rad))),
      r(a[1] + r(f * r(c[1] - a[1]))),
      r(r(a[2] + r(f * r(c[2] - a[2]))) - r(off * sin(rad))),
    ],
    yaw: speed < 0 ? r(psi + 180) : psi,
    s, boundaries: ends, d, n, segment: k, L, flats,
  };
}

// ---- The crowd entity's posed world transform (spec/world.md) -------------

/** 3×3 matrices, row-major. */
const mul3 = (A, B) => A.map((row) => [0, 1, 2].map((j) => r(r(r(row[0] * B[0][j]) + r(row[1] * B[1][j])) + r(row[2] * B[2][j]))));
const apply3 = (A, v) => A.map((row) => r(r(r(row[0] * v[0]) + r(row[1] * v[1])) + r(row[2] * v[2])));
const rx = (a) => [[1, 0, 0], [0, cos(a), -sin(a)], [0, sin(a), cos(a)]];
const ry = (a) => [[cos(a), 0, sin(a)], [0, 1, 0], [-sin(a), 0, cos(a)]];
const rz = (a) => [[cos(a), -sin(a), 0], [sin(a), cos(a), 0], [0, 0, 1]];
/** Intrinsic XYZ Euler degrees: R = Rx · Ry · Rz. */
const euler = ([x, y, z]) => mul3(mul3(rx(r(x / DEG)), ry(r(y / DEG))), rz(r(z / DEG)));
/** A turn about a unit axis (Rodrigues). */
function axisAngle([x, y, z], a) {
  const c = cos(a), s = sin(a), C = r(1 - c);
  return [
    [r(c + r(x * x * C)), r(r(x * y * C) - r(z * s)), r(r(x * z * C) + r(y * s))],
    [r(r(y * x * C) + r(z * s)), r(c + r(y * y * C)), r(r(y * z * C) - r(x * s))],
    [r(r(z * x * C) - r(y * s)), r(r(z * y * C) + r(x * s)), r(c + r(z * z * C))],
  ];
}

/** An entity's posed local transform at t: the authored one, then its
 *  behaviors in array order — the spin and the orbit (about +Y, a
 *  center_point, no tilt), the two the world uses. */
function posedLocal(e, t) {
  const tr = e.transform ?? {};
  let position = (tr.position ?? [0, 0, 0]).map(r);
  let R = euler(tr.rotation_degrees ?? [0, 0, 0]);
  const scale = (tr.scale ?? [1, 1, 1]).map(r);
  for (const b of e.behaviors ?? []) {
    const [[kind, p]] = Object.entries(b);
    if (kind === 'Spin') {
      const ax = p.axis ?? [0, 1, 0];
      const l = hyp(...ax);
      R = mul3(R, axisAngle(ax.map((v) => r(v / l)), r(r(r(p.speed * r(t)) + (p.phase ?? 0)) / DEG)));
    } else if (kind === 'Orbit') {
      // About +Y: right = [0, 0, 1], forward = [1, 0, 0] (up is [1, 0, 0] since |a.y| ≥ 0.99).
      const th = r(r(r(p.speed * r(t)) + (p.phase ?? 0)) / DEG);
      const c = p.center_point.map(r);
      position = [r(c[0] + r(p.radius * sin(th))), c[1], r(c[2] + r(p.radius * cos(th)))];
    } else throw new Error(`${kind} is not evaluated here`);
  }
  return { position, R, scale };
}

/** A point in the entity's frame carried into world space through its posed parents. */
function toWorld(world, e, p, t) {
  let q = p;
  for (let cur = e; cur; cur = cur.parent != null ? world.entities.find((x) => x.id === cur.parent) : null) {
    const { position, R, scale } = posedLocal(cur, t);
    q = apply3(R, q.map((v, i) => r(v * scale[i])));
    q = q.map((v, i) => r(v + position[i]));
  }
  return q;
}

// ---- The world --------------------------------------------------------------

const body = { Capsule: { radius: 0.25, half_length: 0.6 } };
const coat = (c) => ({ color: c, roughness: 0.8 });
const WORLD = {
  version: 3,
  meta: {
    name: 'conformance-crowd',
    description: 'Crowds for ext-crowd (spec/extensions/crowd.md): the page\'s campfire crowd and stall queue; an inward ring on an entity turned, offset and scaled unevenly; an outward ring under a carousel that orbits and spins; a crowd of one; a closed procession whose first segment is vertical; a backward line whose first and third segments are vertical; and a post, a route of one point. A reader without the extension draws each body once, at its entity\'s origin. Its outcomes pin the members at stated times, with variants as committed ops folded over this world.',
    tags: ['conformance'],
  },
  entities: [
    { id: 1, name: 'ground', transform: { position: [0, 0, 0] }, shape: { Plane: { x: 60, z: 60 } }, material: coat([0.45, 0.5, 0.4, 1]) },
    { id: 30, name: 'campfire crowd', transform: { position: [20, 0, 5] }, shape: body, material: coat([0.7, 0.4, 0.3, 1]),
      [EXT]: { count: 12, activity: 'around the campfire', area: { radii: [4, 2] }, facing: 'random', seed: 7 } },
    { id: 31, name: 'stall queue', transform: { position: [-6, 0, 2] }, shape: body, material: coat([0.3, 0.4, 0.7, 1]),
      [EXT]: { count: 10, activity: 'queuing', route: { points: [[0, 0, 0], [8, 0, 0], [8, 0, 6]], width: 0.6, speed: 0.5 }, seed: 3 } },
    { id: 32, name: 'inward ring', transform: { position: [5, 0, -10], rotation_degrees: [0, 30, 0], scale: [2, 1, 0.5] }, shape: body,
      material: coat([0.5, 0.6, 0.3, 1]), [EXT]: { count: 8, activity: 'listening', area: { radii: [3, 3] }, facing: 'inward', seed: 21 } },
    { id: 33, name: 'carousel', transform: { position: [0, 0, -24] }, shape: { Cylinder: { radius: 1, height: 0.2 } },
      material: coat([0.8, 0.7, 0.2, 1]),
      behaviors: [{ Spin: { axis: [0, 1, 0], speed: 45 } }, { Orbit: { center_point: [0, 0, -20], radius: 4, speed: 36 } }] },
    { id: 34, name: 'outward ring', parent: 33, transform: { position: [1, 0, 0] }, shape: body, material: coat([0.6, 0.3, 0.6, 1]),
      [EXT]: { count: 6, activity: 'looking out', area: { radii: [2, 1] }, facing: 'outward', seed: 5 } },
    { id: 35, name: 'lone figure', transform: { position: [-15, 0, 10] }, shape: body, material: coat([0.4, 0.4, 0.4, 1]),
      [EXT]: { count: 1, activity: 'waiting', area: { radii: [2, 2] }, seed: 0 } },
    { id: 36, name: 'procession', transform: { position: [-20, 0, -10] }, shape: body, material: coat([0.8, 0.8, 0.7, 1]),
      [EXT]: { count: 7, activity: 'walking in procession',
        route: { points: [[0, 0, 0], [0, 2, 0], [6, 2, 0], [6, 2, 4], [0, 0, 4]], closed: true, width: 1, speed: 0.8 }, seed: 13 } },
    { id: 37, name: 'backward line', transform: { position: [15, 0, -15] }, shape: body, material: coat([0.3, 0.6, 0.6, 1]),
      [EXT]: { count: 5, activity: 'backing away',
        route: { points: [[0, 0, 0], [0, 1.5, 0], [-10, 1.5, 0], [-10, 3, 0], [-5, 3, 0]], width: 0.4, speed: -0.5 }, seed: 17 } },
    { id: 38, name: 'post', transform: { position: [-10, 0, -25] }, shape: body, material: coat([0.6, 0.5, 0.4, 1]),
      [EXT]: { count: 3, activity: 'gathered at the post', route: { points: [[1, 0, 1]], width: 2, speed: 1 }, seed: 19 } },
  ],
  next_entity_id: 39,
};

const byName = (w, name) => w.entities.find((e) => e.name === name);
/** A ModifyEntity carrying a crowd's whole block, as a log holds it. */
const setBlock = (name, change) => {
  const e = byName(WORLD, name);
  const block = { ...e[EXT], ...change };
  for (const [k, v] of Object.entries(change)) if (v === undefined) delete block[k];
  return { ModifyEntity: { id: e.id, patch: { [EXT]: block } } };
};

function fold(world, ops = []) {
  const w = structuredClone(world);
  for (const op of ops) {
    const [[kind, b]] = Object.entries(op);
    if (kind !== 'ModifyEntity') throw new Error(`${kind} is not folded here`);
    const e = w.entities.find((x) => x.id === b.id);
    for (const [k, v] of Object.entries(b.patch)) { if (v === null) delete e[k]; else e[k] = structuredClone(v); }
  }
  return w;
}

// ---- The cases ---------------------------------------------------------------

const ALL = ['position', 'yaw_degrees', 'origin'];
const DRAWS = ['first_draw', 'member_draw'];
/** Each: case, crowd, times, members, fields, ops. */
const CASES = [
  { case: 'worked example: the campfire crowd', crowd: 'campfire crowd', times: [0], members: [0, 1, 11], fields: [...ALL, ...DRAWS] },
  { case: 'the campfire crowd facing inward', crowd: 'campfire crowd', times: [0], members: [0, 1], fields: ['yaw_degrees'],
    ops: [setBlock('campfire crowd', { facing: 'inward' })] },
  { case: 'a change of count: the campfire crowd at 13', crowd: 'campfire crowd', times: [0], members: [0, 1],
    fields: ['position', 'yaw_degrees', 'member_draw'], ops: [setBlock('campfire crowd', { count: 13 })] },
  { case: 'worked example: the stall queue', crowd: 'stall queue', times: [0], members: [0, 1, 9], fields: [...ALL, ...DRAWS] },
  { case: 'worked example: the stall queue', crowd: 'stall queue', times: [20], members: [0, 9], fields: [...ALL, ...DRAWS] },
  { case: 'a crowd of one', crowd: 'lone figure', times: [0], members: [0], fields: [...ALL, ...DRAWS] },
  { case: 'an inward crowd on a turned, offset, unevenly scaled entity', crowd: 'inward ring', times: [0], members: [0, 3, 7], fields: ALL },
  { case: 'an outward crowd under an orbiting, spinning parent', crowd: 'outward ring', times: [0, 2.5], members: [0, 5], fields: ALL },
  { case: 'a closed route, its first segment vertical', crowd: 'procession', times: [0, 9], members: [2, 3, 4, 6], fields: [...ALL, 'member_draw'] },
  { case: 'a negative speed, an open route with vertical segments', crowd: 'backward line', times: [0, 4, 30], members: [0, 1, 2, 3, 4], fields: [...ALL, 'member_draw'] },
  { case: 'a route of one point', crowd: 'post', times: [0, 5], members: [0, 1, 2], fields: ALL },
  // Rows of "Values a reader cannot read" an assertion on these crowds can pin.
  { case: 'a count above 4096 is clamped: the lone figure at 5000', crowd: 'lone figure', times: [0], members: [0], fields: ['position', 'yaw_degrees', 'member_draw'],
    ops: [setBlock('lone figure', { count: 5000 })] },
  { case: 'an absent seed reads as 0', crowd: 'campfire crowd', times: [0], members: [0], fields: ['position', 'yaw_degrees', ...DRAWS],
    ops: [setBlock('campfire crowd', { seed: undefined })] },
  { case: 'a facing on an area that is not listed reads as random', crowd: 'campfire crowd', times: [0], members: [0, 1], fields: ['yaw_degrees'],
    ops: [setBlock('campfire crowd', { facing: 'sideways' })] },
  { case: 'a facing on a route is ignored', crowd: 'stall queue', times: [0], members: [0, 9], fields: ['position', 'yaw_degrees'],
    ops: [setBlock('stall queue', { facing: 'inward' })] },
  { case: 'a width below 0 reads as 0', crowd: 'stall queue', times: [0], members: [0, 1], fields: ['position'],
    ops: [setBlock('stall queue', { route: { ...byName(WORLD, 'stall queue')[EXT].route, width: -0.6 } })] },
  { case: 'a route of no length: two points at one place', crowd: 'post', times: [5], members: [0, 2], fields: ['position', 'yaw_degrees'],
    ops: [setBlock('post', { route: { points: [[1, 0, 1], [1, 0, 1]], width: 2, speed: 1 } })] },
  { case: 'a route of no length: 0.5 nm along a horizontal direction, with a width', crowd: 'post', times: [5], members: [0, 2], fields: ['position', 'yaw_degrees'],
    ops: [setBlock('post', { route: { points: [[0, 1, 0], [-3e-10, 1, -4e-10]], width: 2, speed: 1 } })] },
  { case: 'a route of no points: every member at the origin', crowd: 'post', times: [5], members: [1], fields: ['position', 'yaw_degrees'],
    ops: [setBlock('post', { route: { points: [], width: 2, speed: 1 } })] },
  { case: 'a radius below 0 reads as 0', crowd: 'campfire crowd', times: [0], members: [0, 1], fields: ['position', 'yaw_degrees'],
    ops: [setBlock('campfire crowd', { area: { radii: [-4, 2] } })] },
  { case: 'a member with no horizontal offset faces as random', crowd: 'lone figure', times: [0], members: [0], fields: ['position', 'yaw_degrees', 'member_draw'],
    ops: [setBlock('lone figure', { area: { radii: [0, 0] }, facing: 'inward' })] },
  { case: 'a route at speed 0 stands: the stall queue at 20 s', crowd: 'stall queue', times: [20], members: [0, 9], fields: ['position', 'yaw_degrees'],
    ops: [setBlock('stall queue', { route: { ...byName(WORLD, 'stall queue')[EXT].route, speed: 0 } })] },
  { case: 'a crowd entity with a behavior of its own: the campfire crowd spinning', crowd: 'campfire crowd', times: [0, 2.5], members: [0, 11],
    fields: ['position', 'origin'], ops: [{ ModifyEntity: { id: 30, patch: { behaviors: [{ Spin: { axis: [0, 1, 0], speed: 40 } }] } } }] },
  { case: 'a crowd beside ext-npc: the members as without it', crowd: 'stall queue', times: [20], members: [0, 9], fields: ['position', 'yaw_degrees'],
    ops: [{ ModifyEntity: { id: 31, patch: { 'ext-npc': { walk: { kind: 'idle' } } } } }] },
  { case: 'an unknown key is ignored', crowd: 'stall queue', times: [20], members: [0, 9], fields: ['position', 'yaw_degrees'],
    ops: [setBlock('stall queue', { formation: 'single file' })] },
];

const tidy = (v) => (Math.abs(v) < 1e-12 ? 0 : v + 0);

/** One assertion's expected values, from the evaluator, with the boundary rule. */
function assertion(c, t, i) {
  const world = fold(WORLD, c.ops);
  const e = byName(world, c.crowd);
  const m = member(e[EXT], i, t);
  const at = `${c.case}: member ${i} at ${t}`;
  // A route whose length is within a tenth of the 1e-9 m threshold, on
  // either side, could fall on its other side in another precision.
  if (m.L !== undefined && Math.abs(m.L - 1e-9) < 1e-10) throw new Error(`${at}: a route length ${m.L} on the 1e-9 m threshold`);
  if (m.s !== undefined) {
    const near = Math.min(...m.boundaries.map((b) => Math.abs(m.s - b)));
    if (!(near >= MARGIN)) throw new Error(`${at}: s ${m.s} is ${near} m from a segment's end`);
  }
  // A segment whose horizontal length is near the 1e-12 m below which it
  // borrows a yaw, on a route that reads its segments' yaws (one of no
  // length reads none); exactly 0 is no direction in any precision.
  if (m.s !== undefined && m.flats.some((h) => h > 0 && h < 1e-6)) throw new Error(`${at}: a segment on the no-direction threshold`);
  // An offset of exactly 0 is no offset in any precision; one near 1e-12 is a case on the threshold.
  if (m.flat !== undefined && m.facing !== 'random' && m.flat > 0 && m.flat < 1e-6) throw new Error(`${at}: on the no-offset threshold`);
  const out = { case: c.case, entity: c.crowd, member: i, time_s: t };
  if (c.ops) out.ops = c.ops;
  if (c.fields.includes('position')) out.position = m.position.map(tidy);
  if (c.fields.includes('yaw_degrees')) out.yaw_degrees = tidy(m.yaw);
  if (c.fields.includes('origin')) out.origin = toWorld(world, e, m.position, t).map(tidy);
  if (c.fields.includes('first_draw')) out.first_draw = m.d[0];
  if (c.fields.includes('member_draw')) out.member_draw = m.d[i + 1];
  return out;
}

/** The page's printed numbers, checked before anything is written. */
function checkPage(expect) {
  const find = (casePrefix, i, t) => expect.find((a) => a.case.startsWith(casePrefix) && a.member === i && a.time_s === t && !a.ops);
  const close = (x, y) => Math.abs(x - y) <= 5e-7;
  const vec = (a, b) => a.every((x, k) => close(x, b[k]));
  const page = [
    ['worked example: the campfire crowd', 0, 0, [-0.270850, 0, 0.385132], 179.625375],
    ['worked example: the campfire crowd', 1, 0, [1.247115, 0, -0.333430], 229.677318],
    ['worked example: the campfire crowd', 11, 0, [3.135982, 0, 1.172492], 347.813044],
    ['worked example: the stall queue', 0, 0, [1.102008, 0, 0.027885], 90],
    ['worked example: the stall queue', 1, 0, [2.502008, 0, -0.157119], null],
    ['worked example: the stall queue', 9, 0, [8.121135, 0, 5.702008], null],
    ['worked example: the stall queue', 0, 20, [7.972115, 0, 3.102008], 0],
    ['worked example: the stall queue', 9, 20, [8.121135, 0, 1.702008], null],
  ];
  for (const [c, i, t, p, yaw] of page) {
    const a = find(c, i, t);
    if (!a || !vec(a.position, p) || (yaw !== null && !close(a.yaw_degrees, yaw))) throw new Error(`the page's ${c} member ${i} at ${t}: ${JSON.stringify(a)}`);
  }
  const hex = [[find('worked example: the campfire crowd', 0, 0).first_draw, 0xf2393151], [find('worked example: the campfire crowd', 0, 0).member_draw, 0x7fbbcd3a],
    [find('worked example: the campfire crowd', 1, 0).member_draw, 0xa3537acf], [find('worked example: the campfire crowd', 11, 0).member_draw, 0xf7556eb3],
    [find('worked example: the stall queue', 0, 0).first_draw, 0xc9828f91], [find('worked example: the stall queue', 9, 0).member_draw, 0xb3af32dc]];
  for (const [got, want] of hex) if (got !== want) throw new Error(`a draw ${got}, not ${want}`);
  const inward = expect.filter((a) => a.case === 'the campfire crowd facing inward');
  if (!close(inward[0].yaw_degrees, 144.882622) || !close(inward[1].yaw_degrees, -75.031426)) throw new Error('the page\'s inward facings');
  const thirteen = expect.filter((a) => a.case.startsWith('a change of count'));
  if (!vec(thirteen[0].position, [-0.260224, 0, 0.370023]) || !vec(thirteen[1].position, [1.198190, 0, -0.320350])) throw new Error('the page\'s count 13');
}

const EXPECT = CASES.flatMap((c) => c.times.flatMap((t) => c.members.map((i) => assertion(c, t, i))));
checkPage(EXPECT);

const COMMENT = 'Outcome assertions for conformance/crowd.json, ext-crowd 0.1 (spec/extensions/crowd.md): '
  + 'member i of a crowd at time_s, its position and yaw in the crowd entity\'s frame, its world origin, and the generator\'s '
  + 'draws as unsigned decimal integers (seed 7 draws 0xf2393151, 0x7fbbcd3a, 0xa3537acf and, for member 11, 0xf7556eb3; '
  + 'seed 3 draws 0xc9828f91 and, for member 9, 0xb3af32dc). The cases: the page\'s two worked examples; the campfire '
  + 'crowd facing inward and at a count of 13, by ops; a crowd of one; an inward crowd on an entity turned, offset and '
  + 'scaled unevenly; an outward crowd under an orbiting, spinning parent; a closed route whose first, vertical segment '
  + 'borrows the closing segment\'s yaw; a negative speed on an open route whose first segment is vertical (no yaw to '
  + 'borrow, 0) and whose third borrows the second\'s; a route of one point; by ops, the rows of "Values a reader '
  + 'cannot read" an assertion can pin: a count above 4096, a facing not listed, a facing on a route, a crowd beside '
  + 'ext-npc (position and yaw, no origin asserted), a width below 0, a radius below 0 and an unknown key; by ops, the field '
  + 'table\'s default of an absent seed (0); by ops, the "Route" section\'s rules: a route of no length (two points at '
  + 'one place, and two points 0.5 nm apart along a horizontal direction other than +Z, with a width), a route of no '
  + 'points, and a route at speed 0, which stands; by ops, a crowd entity with a behavior of its own, its members\' '
  + 'origins; and a member with no horizontal offset, which faces as random. No route member stands within 1e-3 m of a '
  + 'segment\'s end, no route\'s length is within 1e-10 m of 1e-9 m, no route segment has a horizontal length above 0 '
  + 'and below 1e-6 m, no member facing inward or outward has a horizontal offset above 0 and below 1e-6 m, and every '
  + 'assertion holds within the tolerance in the generator\'s own float32 evaluation. The kind '
  + 'crowd_member, ops and the tolerance are defined in conformance/README.md. Generated by '
  + 'conformance/outcomes/generate-crowd.mjs.';

function spaced(x) {
  if (Array.isArray(x)) return `[${x.map(spaced).join(', ')}]`;
  if (x !== null && typeof x === 'object') return `{${Object.entries(x).map(([k, v]) => `${JSON.stringify(k)}: ${spaced(v)}`).join(', ')}}`;
  return JSON.stringify(x);
}

const outcomeText = () => `{\n  "comment": ${JSON.stringify(COMMENT)},\n  "world": "conformance/crowd.json",\n`
  + `  "tolerance": ${spaced(TOLERANCE)},\n`
  + `  "expect": [\n${EXPECT.map((a) => `    ${spaced({ crowd_member: a })}`).join(',\n')}\n  ]\n}\n`;
const worldText = () => `${JSON.stringify(WORLD, null, 2)}\n`;

// Every assertion evaluated again in float32 (fields, time and every
// operation rounded) against its expected values: the worst error per
// field, and every assertion that leaves the tolerance. One whose block
// holds a number the page's row on a non-finite number names that is not
// finite in float32 is outside too: a float32 reader has no crowd there.
const yawOff = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
const worst = { position: [0, ''], yaw_degrees: [0, ''], origin: [0, ''] };
const outside = [];
/** The numbers the page's row on a non-finite number names that float32
 *  does not hold: a named field's value (the block's, its area's, its
 *  route's) or an element of radii or of a point. A float32 reader reads
 *  such a block as no crowd. */
function notFloat32(block) {
  const bad = [];
  const look = (v, at) => { if (typeof v === 'number' && !Number.isFinite(Math.fround(v))) bad.push(`${at} ${v}`); };
  for (const k of ['count', 'activity', 'area', 'route', 'facing', 'seed', 'follows_ground', 'ground_offset']) look(block[k], k);
  const area = block.area, route = block.route;
  if (area && typeof area === 'object') {
    look(area.radii, 'radii');
    if (Array.isArray(area.radii)) area.radii.forEach((x, k) => look(x, `radii[${k}]`));
  }
  if (route && typeof route === 'object') {
    for (const k of ['points', 'closed', 'width', 'speed']) look(route[k], k);
    if (Array.isArray(route.points)) route.points.forEach((p, k) => { if (Array.isArray(p)) p.forEach((x, j) => look(x, `points[${k}][${j}]`)); });
  }
  return bad;
}
for (const c of CASES) {
  for (const t of c.times) {
    for (const i of c.members) {
      const want = assertion(c, t, i);
      const where = `${c.case}, member ${i} at ${t}`;
      const unheld = notFloat32(byName(fold(WORLD, c.ops), c.crowd)[EXT]);
      if (unheld.length) { outside.push(`${where}: float32 has no such number, so no crowd: ${unheld.join(', ')}`); continue; }
      r = Math.fround;
      let got;
      try {
        const world = fold(JSON.parse(worldText()), c.ops);
        const e = byName(world, c.crowd);
        const m = member(e[EXT], i, t);
        got = { position: m.position, yaw_degrees: m.yaw, origin: toWorld(world, e, m.position, t) };
      } finally { r = (x) => x; }
      for (const f of ['position', 'origin', 'yaw_degrees']) {
        if (want[f] === undefined) continue;
        const off = f === 'yaw_degrees' ? yawOff(want[f], got[f]) : Math.max(...want[f].map((x, k) => Math.abs(x - got[f][k])));
        const tol = f === 'yaw_degrees' ? TOLERANCE.angle_degrees : TOLERANCE.length;
        if (!(off <= worst[f][0]) || worst[f][1] === '') worst[f] = [off, where];
        if (!(off <= tol)) outside.push(`${where}: float32 ${f} off by ${off}`);
      }
    }
  }
}

if (args.has('--f32')) {
  // A large area crowd in float32: count 4096, radius 2 m, these seeds.
  const spiral = { count: 4096, area: { radii: [2, 2] }, facing: 'random' };
  const firsts = [];
  let early = 0;
  for (const seed of SPIRAL_SEEDS) {
    let first = null;
    for (let i = 0; i < spiral.count; i++) {
      r = (x) => x;
      const want = member({ ...spiral, seed }, i, 0).position;
      r = Math.fround;
      const got = member({ ...spiral, seed }, i, 0).position;
      r = (x) => x;
      const off = Math.max(...want.map((x, k) => Math.abs(x - got[k])));
      if (i < 12) early = Math.max(early, off);
      if (first === null && off > TOLERANCE.length) first = i;
    }
    firsts.push(first);
  }
  const out = firsts.filter((x) => x !== null);
  console.log(`float32, an area crowd of 4096 at radius 2 m, seeds ${SPIRAL_SEEDS.join(', ')}: the first member past ${TOLERANCE.length} m `
    + `is ${out.length ? `${Math.min(...out)} to ${Math.max(...out)}` : 'none'}${out.length < firsts.length ? ` (${firsts.length - out.length} seeds none)` : ''}; `
    + `members 0 to 11 worst ${early.toExponential(2)} m`);
  for (const [f, [e, where]] of Object.entries(worst)) {
    const tol = f === 'yaw_degrees' ? TOLERANCE.angle_degrees : TOLERANCE.length;
    console.log(`float32: ${f} worst ${e.toExponential(2)} (${where}), tolerance ${tol}`);
  }
  for (const o of outside) console.log(`outside the tolerance: ${o}`);
  process.exit(outside.length ? 1 : 0);
}

// The plain run and --check refuse a case that the generator's own
// float32 evaluation puts outside the tolerance.
if (outside.length) throw new Error(`float32 leaves the tolerance:\n${outside.join('\n')}`);

const files = [['conformance/crowd.json', worldText()], ['conformance/outcomes/crowd.json', outcomeText()]];
let stale = 0;
for (const [file, text] of files) {
  const target = path.join(repo, file);
  if (args.has('--check')) {
    let now = null;
    try { now = readFileSync(target, 'utf8'); } catch { /* missing is stale */ }
    if (now !== text) { console.log(`stale: ${file}`); stale++; }
  } else {
    writeFileSync(target, text);
    console.log(`wrote ${file}`);
  }
}
process.exit(stale ? 1 : 0);
