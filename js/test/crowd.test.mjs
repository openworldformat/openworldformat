// The ext-crowd evaluator (spec/extensions/crowd.md, version 0.1): the
// page's worked numbers, every row of "Values a reader cannot read", and
// the rules of "Where the members stand" as properties that a wrong
// evaluator breaks. Expected values are the page's own, or computed here
// from the page's formulas — never by calling `crowdAt`. Tolerances are
// the page's: 1e-4 m, 1e-3°, yaws compared on the circle; the page prints
// six places, so its numbers are compared within 1e-6.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { crowdAt, MAX_COUNT } from "../src/crowd.js";
import { posedFrame } from "./posed-frame.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PRINTED = 1e-6;
const LENGTH = 1e-4;
const ANGLE = 1e-3;

// ---------------------------------------------------------------------------
// Helpers written from the pages, independent of the module under test.
// ---------------------------------------------------------------------------

/** PCG32 exactly as spec/extensions/npc.md writes it. */
function refDraws(seed, n) {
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
const U = (d) => d / 2 ** 32;

/** Yaws on the circle. */
function yawOff(a, b) {
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d);
}
function near(got, want, tol, what) {
  const off = Math.max(...want.map((w, i) => Math.abs(got[i] - w)));
  assert.ok(off <= tol, `${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)} (off ${off})`);
}
function yawNear(got, want, tol, what) {
  assert.ok(yawOff(got, want) <= tol, `${what}: yaw ${got}, not ${want}`);
}
const deg = (r) => (r * 180) / Math.PI;
const yawOf = (dx, dz) => deg(Math.atan2(dx, dz));

/** A one-entity world holding `block`, and its crowd at `t`. */
const entity = (block, extra = {}) => ({ id: 1, name: "c", ...extra, "ext-crowd": block });
const at = (block, t = 0, extra = {}) => crowdAt({ entities: [entity(block, extra)] }, 1, t);

const CAMPFIRE = { count: 12, activity: "around the campfire", area: { radii: [4, 2] }, facing: "random", seed: 7 };
const QUEUE = { count: 10, activity: "queuing", route: { points: [[0, 0, 0], [8, 0, 0], [8, 0, 6]], width: 0.6, speed: 0.5 }, seed: 3 };

// ---------------------------------------------------------------------------
// The draws.
// ---------------------------------------------------------------------------

test("the reference generator reproduces ext-npc's seed-12 draws", () => {
  assert.deepEqual(refDraws(12, 6), [0x51af0a5e, 0x3a589a59, 0x327eaf42, 0x07ccea1d, 0x431cb247, 0x26af32c8]);
});

test("the draws are the page's: seed 7 and seed 3", () => {
  const c = at(CAMPFIRE);
  assert.deepEqual(c.draws.slice(0, 3), [0xf2393151, 0x7fbbcd3a, 0xa3537acf]);
  assert.equal(c.draws[12], 0xf7556eb3);
  const q = at(QUEUE);
  assert.deepEqual(q.draws.slice(0, 3), [0xc9828f91, 0x741a3050, 0xc3099bdc]);
  assert.equal(q.draws[10], 0xb3af32dc);
});

test("count + 1 draws, the same sequence for every kind and facing", () => {
  const blocks = [
    { count: 5, area: { radii: [1, 1] }, seed: 99 },
    { count: 5, area: { radii: [1, 1] }, facing: "inward", seed: 99 },
    { count: 5, area: { radii: [1, 1] }, facing: "outward", seed: 99 },
    { count: 5, route: { points: [[0, 0, 0], [1, 0, 0]] }, seed: 99 },
    { count: 5, route: { points: [[0, 0, 0]] }, seed: 99 },
  ];
  for (const b of blocks) assert.deepEqual(at(b).draws, refDraws(99, 6), JSON.stringify(b));
});

test("member i takes u_{i+1}: its random yaw and its offset across a route", () => {
  const c = at({ count: 9, area: { radii: [3, 3] }, seed: 41 });
  const d = refDraws(41, 10);
  c.members.forEach((m, i) => yawNear(m.yaw, 360 * U(d[i + 1]), 1e-9, `area member ${i}`));
  // A straight route along +X (yaw 90°): the offset lies along [0, 0, −1].
  const r = at({ count: 9, route: { points: [[0, 0, 0], [50, 0, 0]], width: 2 }, seed: 41 });
  r.members.forEach((m, i) => assert.ok(Math.abs(m.position[2] + (U(d[i + 1]) - 0.5) * 2) < 1e-12, `route member ${i}`));
});

// ---------------------------------------------------------------------------
// The worked examples, every number the page prints.
// ---------------------------------------------------------------------------

test("the campfire crowd: u₀, ρ, θ, positions and facings", () => {
  const c = at(CAMPFIRE);
  assert.ok(Math.abs(U(c.draws[0]) - 0.946185) < PRINTED);
  assert.ok(Math.abs(U(c.draws[1]) - 0.498959) < PRINTED);
  assert.ok(Math.abs(U(c.draws[2]) - 0.637993) < PRINTED);
  // ρ and θ from the page's formulas, against its printed values; the
  // position must then be [rx ρ sin θ, 0, rz ρ cos θ].
  const gamma = Math.PI * (3 - Math.sqrt(5));
  for (const [i, rho, thetaDeg] of [[0, 0.204124, 340.626669], [1, 0.353553, 478.134433]]) {
    assert.ok(Math.abs(Math.sqrt((i + 0.5) / 12) - rho) < PRINTED);
    assert.ok(Math.abs(deg(i * gamma + 2 * Math.PI * U(c.draws[0])) - thetaDeg) < 1e-5);
  }
  near(c.members[0].position, [-0.270850, 0, 0.385132], PRINTED, "member 0");
  yawNear(c.members[0].yaw, 179.625375, PRINTED, "member 0");
  near(c.members[1].position, [1.247115, 0, -0.333430], PRINTED, "member 1");
  yawNear(c.members[1].yaw, 229.677318, PRINTED, "member 1");
  near(c.members[11].position, [3.135982, 0, 1.172492], PRINTED, "member 11");
  yawNear(c.members[11].yaw, 347.813044, PRINTED, "member 11");
  assert.equal(c.count, 12);
  assert.equal(c.kind, "area");
  assert.equal(c.activity, "around the campfire");
  assert.equal(c.members.length, 12);
});

test("the campfire crowd facing inward and outward", () => {
  const c = at({ ...CAMPFIRE, facing: "inward" });
  yawNear(c.members[0].yaw, 144.882622, PRINTED, "inward member 0");
  yawNear(c.members[1].yaw, -75.031426, PRINTED, "inward member 1");
  const o = at({ ...CAMPFIRE, facing: "outward" });
  // Outward is the yaw of p, the inward yaw turned half round.
  for (let i = 0; i < 12; i++) {
    const p = o.members[i].position;
    yawNear(o.members[i].yaw, yawOf(p[0], p[2]), 1e-9, `outward member ${i}`);
    yawNear(o.members[i].yaw, c.members[i].yaw + 180, 1e-9, `outward against inward ${i}`);
  }
});

test("a change of count moves every member and keeps each member's own draw", () => {
  const twelve = at(CAMPFIRE), thirteen = at({ ...CAMPFIRE, count: 13 });
  near(thirteen.members[0].position, [-0.260224, 0, 0.370023], PRINTED, "count 13 member 0");
  near(thirteen.members[1].position, [1.198190, 0, -0.320350], PRINTED, "count 13 member 1");
  yawNear(thirteen.members[0].yaw, 179.625375, PRINTED, "count 13 member 0 facing");
  yawNear(thirteen.members[1].yaw, 229.677318, PRINTED, "count 13 member 1 facing");
  for (let i = 0; i < 12; i++) {
    assert.equal(thirteen.draws[i + 1], twelve.draws[i + 1], `member ${i}'s draw`);
    assert.ok(Math.hypot(thirteen.members[i].position[0] - twelve.members[i].position[0],
      thirteen.members[i].position[2] - twelve.members[i].position[2]) > 1e-3, `member ${i} moves`);
  }
  // On a route too: s depends on count, the offset on the member's own draw.
  const q10 = at(QUEUE), q11 = at({ ...QUEUE, count: 11 });
  assert.ok(Math.abs(q10.members[0].position[0] - q11.members[0].position[0]) > 1e-3);
  assert.ok(Math.abs(q10.members[0].position[2] - q11.members[0].position[2]) < 1e-12);
});

test("the two minimum spacings decision 20 quotes", () => {
  const minimum = (c) => {
    let best = Infinity;
    for (let i = 0; i < c.members.length; i++) {
      for (let j = i + 1; j < c.members.length; j++) {
        const a = c.members[i].position, b = c.members[j].position;
        best = Math.min(best, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
      }
    }
    return best;
  };
  assert.ok(Math.abs(minimum(at({ ...CAMPFIRE, area: { radii: [4, 4] } })) - 1.785207) < PRINTED);
  assert.ok(Math.abs(minimum(at(CAMPFIRE)) - 1.007366) < PRINTED);
});

test("the stall queue at t 0 and t 20", () => {
  const q = at(QUEUE);
  assert.ok(Math.abs(U(q.draws[0]) - 0.787148) < PRINTED);
  assert.ok(Math.abs(U(q.draws[1]) - 0.453525) < PRINTED);
  assert.ok(Math.abs((U(q.draws[1]) - 0.5) * 0.6 - -0.027885) < PRINTED);
  assert.ok(Math.abs(U(q.draws[10]) - 0.701892) < PRINTED);
  near(q.members[0].position, [1.102008, 0, 0.027885], PRINTED, "t 0 member 0");
  yawNear(q.members[0].yaw, 90, PRINTED, "t 0 member 0");
  near(q.members[1].position, [2.502008, 0, -0.157119], PRINTED, "t 0 member 1");
  near(q.members[9].position, [8.121135, 0, 5.702008], PRINTED, "t 0 member 9");
  yawNear(q.members[9].yaw, 0, PRINTED, "t 0 member 9");
  const q20 = at(QUEUE, 20);
  near(q20.members[0].position, [7.972115, 0, 3.102008], PRINTED, "t 20 member 0");
  yawNear(q20.members[0].yaw, 0, PRINTED, "t 20 member 0");
  near(q20.members[9].position, [8.121135, 0, 1.702008], PRINTED, "t 20 member 9");
  assert.equal(q.kind, "route");
});

// ---------------------------------------------------------------------------
// The route's rules.
// ---------------------------------------------------------------------------

test("s folds into [0, L) on an open and a closed route, forwards and backwards", () => {
  // One member on a 10 m line: s = 10 u₀ + speed t, folded.
  const seed = 5, u0 = U(refDraws(seed, 2)[0]);
  const fold = (s, L) => s - L * Math.floor(s / L);
  for (const [speed, t] of [[1, 0], [1, 7], [1, 23], [-1, 4], [-1, 31]]) {
    const r = at({ count: 1, route: { points: [[0, 0, 0], [10, 0, 0]], speed }, seed }, t);
    near(r.members[0].position, [fold(10 * u0 + speed * t, 10), 0, 0], 1e-9, `open speed ${speed} t ${t}`);
  }
  // A closed square of side 4 (L 16), walked by its perimeter coordinate.
  const square = [[0, 0, 0], [4, 0, 0], [4, 0, 4], [0, 0, 4]];
  const onSquare = (s) => {
    const k = Math.floor(s / 4), f = s - 4 * k;
    const a = square[k], b = square[(k + 1) % 4];
    return [a[0] + (f / 4) * (b[0] - a[0]), 0, a[2] + (f / 4) * (b[2] - a[2])];
  };
  for (const [speed, t] of [[2, 0], [2, 13], [-2, 5], [-3, 40]]) {
    const r = at({ count: 1, route: { points: square, closed: true, speed }, seed }, t);
    near(r.members[0].position, onSquare(fold(16 * u0 + speed * t, 16)), 1e-9, `closed speed ${speed} t ${t}`);
  }
});

test("a negative speed turns the member round, its offset taken before the 180°", () => {
  const seed = 8, u1 = U(refDraws(seed, 2)[1]);
  for (const speed of [0.5, -0.5]) {
    const r = at({ count: 1, route: { points: [[0, 0, 0], [20, 0, 0]], width: 1.5, speed }, seed }, 3);
    yawNear(r.members[0].yaw, speed < 0 ? 270 : 90, 1e-9, `speed ${speed}`);
    // ψ_seg + 180 in (0, 360]: 270, not −90.
    if (speed < 0) assert.ok(r.members[0].yaw > 180 && r.members[0].yaw <= 360, `yaw ${r.members[0].yaw}`);
    // ψ_seg is 90°: the offset is along [cos 90°, 0, −sin 90°] = [0, 0, −1] either way.
    assert.ok(Math.abs(r.members[0].position[2] + (u1 - 0.5) * 1.5) < 1e-12, `offset at speed ${speed}`);
  }
});

test("a segment with no horizontal direction borrows a yaw", () => {
  // Member at s inside the vertical segment: u₀ places one member; pick
  // routes so that every member stands on the vertical segment.
  const yawsOn = (points, closed, t) => at({ count: 1, route: { points, closed, speed: 1 }, seed: 0 }, t);
  const u0 = U(refDraws(0, 1)[0]);
  // Open: east 4 m, then 4 m straight up; a member at s in [4, 8) borrows 90°.
  const open = [[0, 0, 0], [4, 0, 0], [4, 4, 0]];
  const tUp = 6 - 8 * u0; // s = 8 u₀ + t = 6, on the vertical segment
  const m = yawsOn(open, false, tUp).members[0];
  near(m.position, [4, 2, 0], 1e-9, "on the vertical segment");
  yawNear(m.yaw, 90, 1e-9, "open, borrowed from the segment before");
  // Open, the vertical segment first: none before it — 0, never the last's.
  const first = [[0, 0, 0], [0, 4, 0], [3, 4, 0]];
  const m0 = yawsOn(first, false, 2 - 7 * u0).members[0];
  near(m0.position, [0, 2, 0], 1e-9, "on the first, vertical segment");
  yawNear(m0.yaw, 0, 1e-9, "open, first segment vertical: 0");
  // Closed, the vertical segment first: counting back round, the closing segment's.
  const closed = [[0, 0, 0], [0, 4, 0], [3, 4, 0], [3, 0, 0]];
  const L = 4 + 3 + 4 + 3;
  const mc = yawsOn(closed, true, 2 - L * u0).members[0];
  near(mc.position, [0, 2, 0], 1e-9, "closed, on the first segment");
  yawNear(mc.yaw, yawOf(0 - 3, 0 - 0), 1e-9, "closed, borrowed from the closing segment");
  // Nothing horizontal anywhere: 0.
  const allUp = at({ count: 3, route: { points: [[0, 0, 0], [0, 5, 0]], width: 1 }, seed: 2 });
  for (const mm of allUp.members) yawNear(mm.yaw, 0, 1e-9, "a vertical route");
  // and its offset runs along [cos 0, 0, −sin 0] = +X.
  const d = refDraws(2, 4);
  allUp.members.forEach((mm, i) => assert.ok(Math.abs(mm.position[0] - (U(d[i + 1]) - 0.5)) < 1e-12));
});

test("a closed route of two points runs there and back: L is twice the segment", () => {
  const seed = 23, n = 6, d = refDraws(seed, n + 1), u0 = U(d[0]);
  const c = at({ count: n, route: { points: [[0, 0, 0], [5, 0, 0]], closed: true, width: 0.8 }, seed });
  c.members.forEach((m, i) => {
    const s = (10 * (i + u0)) / n, off = (U(d[i + 1]) - 0.5) * 0.8;
    // Out along +X (yaw 90°, offset along −Z), back along −X (yaw −90°, offset along +Z).
    const want = s < 5 ? [[s, 0, -off], 90] : [[10 - s, 0, off], -90];
    near(m.position, want[0], 1e-9, `member ${i}`);
    yawNear(m.yaw, want[1], 1e-9, `member ${i}`);
  });
});

test("a long run of vertical segments borrows its yaw in one pass", () => {
  // 40 000 points straight up, then one step east: on a closed route every
  // vertical segment borrows the closing segment's yaw, counting back round;
  // on an open one the vertical segments before the step have none (0).
  const up = Array.from({ length: 40000 }, (_, k) => [0, k, 0]);
  const route = (closed) => ({ count: 8, route: { points: [...up, [3, 39999, 0]], closed, speed: 1 }, seed: 2 });
  const t0 = Date.now();
  const closed = at(route(true), 7), open = at(route(false), 7);
  assert.ok(Date.now() - t0 < 1000, "one pass, not a search back per segment");
  for (const m of closed.members) {
    if (m.position[0] === 0 && m.position[1] > 0) yawNear(m.yaw, yawOf(-3, 0), 1e-9, "closed, vertical: the closing segment's");
  }
  for (const m of open.members) {
    if (m.position[0] === 0 && m.position[1] < 39999) yawNear(m.yaw, 0, 1e-9, "open, vertical before the step: 0");
  }
});

test("the horizontal-length thresholds use the core's length, √(x² + z²), not Math.hypot", () => {
  // Within a rounding step of 1e-12 the two formulas fall on different
  // sides. For this segment Math.hypot(dx, dz) is exactly 1e-12 (not above
  // the threshold) and √(dx² + dz²) is 1.0000000000000002e-12 (above it):
  // the open route's only segment has a horizontal direction, so its yaw is
  // atan2(dx, dz), not the 0 of a segment with none.
  const dx = 6.781467321175158e-13, dz = -7.349265335517112e-13;
  assert.equal(Math.hypot(dx, dz), 1e-12);
  assert.ok(Math.sqrt(dx * dx + dz * dz) > 1e-12);
  const seg = at({ count: 1, seed: 1, route: { points: [[0, 0, 0], [dx, 1, dz]], speed: 0 } });
  yawNear(seg.members[0].yaw, yawOf(dx, dz), 1e-9, "a segment just above the threshold");
  // The area's "no horizontal offset": member 0 of one, seed 0, radii r has
  // √(x² + z²) exactly 1e-12 (no offset, so it faces as random) where
  // Math.hypot gives 1.0000000000000002e-12 (it would face inward).
  const r = 1.414213562373095e-12;
  assert.equal(at({ count: 1, seed: 0, area: { radii: [r, r] }, facing: "inward" }).members[0].yaw, 360 * U(refDraws(0, 2)[1]));
});

test("fewer than two points, or L of 1e-9 or less: every member at the first point, yaw 0, no offset", () => {
  for (const [points, want] of [[[[3, 1, -2]], [3, 1, -2]], [[], [0, 0, 0]],
    [[[1, 1, 1], [1, 1, 1]], [1, 1, 1]], [[[1, 0, 0], [1 + 5e-10, 0, 0]], [1, 0, 0]]]) {
    const r = at({ count: 4, route: { points, width: 3, speed: 2 }, seed: 9 }, 7);
    for (const m of r.members) {
      near(m.position, want, 0, JSON.stringify(points));
      assert.equal(m.yaw, 0);
    }
  }
  // Just above the threshold the route is a route again.
  const live = at({ count: 1, route: { points: [[0, 0, 0], [2e-9, 0, 0]], width: 3 }, seed: 9 });
  yawNear(live.members[0].yaw, 90, 1e-9, "L of 2e-9");
});

// ---------------------------------------------------------------------------
// The area's rules.
// ---------------------------------------------------------------------------

test("a member with no horizontal offset faces as random", () => {
  const d = refDraws(4, 4);
  for (const facing of ["inward", "outward"]) {
    const c = at({ count: 3, area: { radii: [0, 0] }, facing, seed: 4 });
    c.members.forEach((m, i) => yawNear(m.yaw, 360 * U(d[i + 1]), 1e-9, `${facing} member ${i}`));
  }
});

test("a count of 1, of 4096, and above 4096", () => {
  const one = at({ count: 1, area: { radii: [2, 2] }, seed: 0 });
  const u0 = U(refDraws(0, 1)[0]);
  const rho = Math.sqrt(0.5), th = 2 * Math.PI * u0;
  near(one.members[0].position, [2 * rho * Math.sin(th), 0, 2 * rho * Math.cos(th)], 1e-12, "a crowd of one");
  const full = at({ count: 4096, area: { radii: [4, 4] }, seed: 1 });
  assert.equal(full.members.length, 4096);
  assert.equal(full.draws.length, 4097);
  const over = at({ count: 5000, area: { radii: [4, 4] }, seed: 1 });
  assert.equal(over.count, MAX_COUNT);
  assert.deepEqual(over.members, full.members);
  assert.deepEqual(over.draws, full.draws);
  // The last member stands on the rim's ρ, √(4095.5 / 4096).
  const last = full.members[4095].position;
  assert.ok(Math.abs(Math.hypot(last[0], last[2]) - 4 * Math.sqrt(4095.5 / 4096)) < 1e-12);
});

// ---------------------------------------------------------------------------
// "Values a reader cannot read", row by row, in table order, each test
// named by what its row says.
// ---------------------------------------------------------------------------

test("ext-crowd that is not an object: no crowd", () => {
  for (const block of [null, 12, "crowd", [], true]) assert.equal(at(block), null, JSON.stringify(block));
});

test("an unknown key is ignored", () => {
  assert.deepEqual(at({ ...CAMPFIRE, colour: "red", nested: { x: 1 } }), at(CAMPFIRE));
});

test("a field of the block, of area or of route that is null reads as absent; an element that is null does not", () => {
  const { count: _c, ...noCount } = CAMPFIRE;
  const { seed: _s, ...noSeed } = CAMPFIRE;
  // count null is no readable count.
  assert.equal(at({ ...CAMPFIRE, count: null }), null);
  assert.equal(at(noCount), null);
  // seed null is 0.
  assert.deepEqual(at({ ...CAMPFIRE, seed: null }), at(noSeed));
  assert.deepEqual(at({ ...CAMPFIRE, seed: null }).draws, refDraws(0, 13));
  // area null beside a route is a route crowd, and the reverse; both null is neither.
  assert.deepEqual(at({ ...QUEUE, area: null }, 5), at(QUEUE, 5));
  assert.deepEqual(at({ ...CAMPFIRE, route: null }), at(CAMPFIRE));
  assert.equal(at({ count: 3, area: null, route: null, seed: 1 }), null);
  // radii null is an area without radii.
  assert.equal(at({ ...CAMPFIRE, area: { radii: null } }), null);
  // points null is []; closed, width and speed null are their defaults.
  const R = QUEUE.route;
  assert.deepEqual(at({ ...QUEUE, route: { ...R, points: null } }, 5), at({ ...QUEUE, route: { ...R, points: [] } }, 5));
  assert.deepEqual(at({ ...QUEUE, route: { ...R, closed: null } }, 5), at({ ...QUEUE, route: { ...R, closed: false } }, 5));
  assert.deepEqual(at({ ...QUEUE, route: { ...R, width: null } }, 5), at({ ...QUEUE, route: { ...R, width: 0 } }, 5));
  assert.deepEqual(at({ ...QUEUE, route: { ...R, speed: null } }, 5), at({ ...QUEUE, route: { ...R, speed: 0 } }, 5));
  // activity, facing, follows_ground and ground_offset null are absent.
  const { activity: _a, facing: _f, ...bare } = CAMPFIRE;
  assert.deepEqual(at({ ...CAMPFIRE, activity: null, facing: null, follows_ground: null, ground_offset: null }), at(bare));
  // An element is not a field: a point that is null, or holds null, is a point of the wrong type.
  for (const points of [[[0, 0, 0], null], [[0, 0, 0], [8, null, 0]], [[null, 0, 0]]]) {
    assert.equal(at({ ...QUEUE, route: { ...R, points } }, 5), null, JSON.stringify(points));
  }
});

test("no readable count, both or neither form, an area without radii, a non-finite number: no crowd", () => {
  const { count: _c, ...noCount } = CAMPFIRE;
  for (const block of [
    noCount, { ...CAMPFIRE, count: 0 }, { ...CAMPFIRE, count: -3 }, { ...CAMPFIRE, count: 2.5 }, { ...CAMPFIRE, count: "12" },
    { ...CAMPFIRE, route: QUEUE.route }, { count: 3, seed: 1 },
    { ...CAMPFIRE, area: {} }, { ...CAMPFIRE, area: { radii: [4] } }, { ...CAMPFIRE, area: { radii: [4, 2, 1] } },
    { ...CAMPFIRE, area: { radii: [4, "2"] } }, { ...CAMPFIRE, area: "wide" },
    { ...CAMPFIRE, area: { radii: [Infinity, 2] } }, { ...QUEUE, route: { ...QUEUE.route, speed: Infinity } },
    { ...QUEUE, route: { ...QUEUE.route, points: [[0, 0, 0], [NaN, 0, 0]] } }, { ...CAMPFIRE, ground_offset: -Infinity },
  ]) assert.equal(at(block), null, JSON.stringify(block));
});

test("a non-finite number as a named field's value or an element of radii or of a point: no crowd; deeper, or in an unknown key, it is not read", () => {
  for (const bad of [Infinity, -Infinity, NaN]) {
    for (const block of [
      { ...CAMPFIRE, count: bad }, { ...CAMPFIRE, seed: bad }, { ...CAMPFIRE, facing: bad },
      { ...CAMPFIRE, activity: bad }, { ...CAMPFIRE, follows_ground: bad }, { ...CAMPFIRE, ground_offset: bad },
      { ...CAMPFIRE, area: bad }, { ...CAMPFIRE, area: { radii: bad } }, { ...CAMPFIRE, area: { radii: [4, bad] } },
      { ...CAMPFIRE, area: { radii: [bad, 2] } },
      { ...QUEUE, route: bad }, { ...QUEUE, route: { ...QUEUE.route, points: bad } },
      { ...QUEUE, route: { ...QUEUE.route, closed: bad } }, { ...QUEUE, route: { ...QUEUE.route, width: bad } },
      { ...QUEUE, route: { ...QUEUE.route, speed: bad } }, { ...QUEUE, route: { ...QUEUE.route, points: [[0, 0, 0], bad] } },
      { ...QUEUE, route: { ...QUEUE.route, points: [[0, 0, 0], [8, bad, 0]] } },
      // A coordinate of a route of one point, which no length reads.
      { ...QUEUE, route: { ...QUEUE.route, points: [[bad, 0, 0]] } },
      { ...QUEUE, facing: bad }, { ...QUEUE, activity: bad },
    ]) assert.equal(at(block, 5), null, `${bad}: ${JSON.stringify(block, (k, v) => (typeof v === "number" && !Number.isFinite(v) ? String(v) : v))}`);
    assert.deepEqual(at({ ...CAMPFIRE, formation: bad, area: { ...CAMPFIRE.area, rim: bad } }), at(CAMPFIRE), `unknown key ${bad}`);
    // Deeper than a field's value: the field is of the wrong type, read as the rows below read it.
    const { activity: _a, ...noActivity } = CAMPFIRE;
    assert.deepEqual(at({ ...CAMPFIRE, activity: [bad] }), at(noActivity), `activity [${bad}]`);
    assert.deepEqual(at({ ...CAMPFIRE, ground_offset: { a: bad } }), at(CAMPFIRE), `ground_offset {a: ${bad}}`);
    assert.deepEqual(at({ ...CAMPFIRE, facing: [bad] }), at({ ...CAMPFIRE, facing: "random" }), `facing [${bad}]`);
  }
});

test("a route that is not an object or a route field of the wrong type: no crowd", () => {
  const R = QUEUE.route;
  for (const route of [
    3, "loop", [[0, 0, 0], [1, 0, 0]], true,
    { ...R, points: "here" }, { ...R, points: { 0: [0, 0, 0] } },
    { ...R, points: [[0, 0, 0], [1, 0]] }, { ...R, points: [[0, 0, 0], [1, 0, 0, 0]] },
    { ...R, points: [[0, 0, 0], [1, "0", 0]] }, { ...R, points: [[0, 0, 0], { x: 1 }] },
    { ...R, points: [[1, "0", 0]] },
    { ...R, closed: "yes" }, { ...R, closed: 1 },
    { ...R, width: "0.6" }, { ...R, width: true },
    { ...R, speed: "fast" }, { ...R, speed: [0.5] },
  ]) assert.equal(at({ ...QUEUE, route }, 5), null, JSON.stringify(route));
  // An absent field is its default.
  const { closed: _c, width: _w, speed: _s, ...pointsOnly } = R;
  assert.deepEqual(at({ ...QUEUE, route: pointsOnly }, 5), at({ ...QUEUE, route: { ...R, closed: false, width: 0, speed: 0 } }, 5));
  // points absent or [] is a route of fewer than two points: every member at the origin.
  const { points: _p, ...noPoints } = R;
  for (const route of [noPoints, { ...R, points: [] }]) {
    const c = at({ ...QUEUE, route }, 5);
    assert.equal(c.members.length, 10);
    for (const m of c.members) { assert.deepEqual(m.position, [0, 0, 0]); assert.equal(m.yaw, 0); }
  }
});

test("a route whose length overflows, as the core measures a length, is a route of no length: every member at the first point, yaw 0, at every t", () => {
  // √(x² + y² + z²) in double precision: [1e200, 0, 0] has an infinite
  // length, where Math.hypot gives 1e200.
  for (const points of [
    [[0, 0, 0], [1e200, 0, 0]], [[-1e308, 0, 0], [1e308, 0, 0]],
    [[2, 1, 3], [2, 1, 3 + 1e200], [5, 1, 3]], [[0, 0, 0], [1e308, 0, 0], [1e308, 0, 1e308]],
  ]) {
    for (const t of [0, 5, NaN]) {
      const c = at({ count: 6, route: { points, width: 2, speed: 1 }, seed: 3 }, t);
      assert.ok(c, `${JSON.stringify(points)} at ${t}: a crowd`);
      for (const m of c.members) {
        assert.deepEqual(m.position, points[0], `${JSON.stringify(points)} at ${t}`);
        assert.equal(m.yaw, 0);
      }
    }
  }
  // Just under the overflow the route reads t.
  const c = at({ count: 2, route: { points: [[0, 0, 0], [1e150, 0, 0]], speed: 1 }, seed: 3 }, 0);
  const u0 = U(refDraws(3, 3)[0]);
  near(c.members[0].position, [1e150 * u0 / 2, 0, 0], 1e140, "a long finite route");
  yawNear(c.members[0].yaw, 90, 1e-9, "its yaw");
});

test("on a route that reads t, an arc length (before or after the fold) or a position that does not come out finite: no crowd at that t", () => {
  const R = QUEUE.route;
  // A t that is not finite; a speed × t that overflows; 0 × ∞.
  for (const t of [Infinity, -Infinity, NaN]) assert.equal(at(QUEUE, t), null, String(t));
  assert.equal(at({ ...QUEUE, route: { ...R, speed: 1e308 } }, 1e10), null);
  assert.equal(at({ ...QUEUE, route: { ...R, speed: 0 } }, Infinity), null);
  // s / L overflowing in the fold.
  assert.equal(at({ count: 1, route: { points: [[0, 0, 0], [1e-8, 0, 0]], speed: 1e301 }, seed: 3 }, 1), null);
  // A position overflowing through a width, on a finite route at a finite t.
  const wide = { count: 6, route: { points: [[1.5e308, 0, 0], [1.5e308, 0, 1]], width: 1e308 }, seed: 3 };
  const u = refDraws(3, 7).map(U);
  assert.ok(u.slice(1).some((x) => (x - 0.5) * 1e308 > 0.3e308), "a member offset far enough");
  assert.equal(at(wide, 0), null);
  assert.ok(at({ ...wide, route: { ...wide.route, width: 1e307 } }, 0).members.every((m) => m.position.every(Number.isFinite)));
  // A route of fewer than two points, or of no length, and an area, do not read t.
  for (const block of [CAMPFIRE, { ...QUEUE, route: { ...R, points: [[1, 0, 1]] } }, { ...QUEUE, route: { ...R, points: [[1, 0, 1], [1, 0, 1]] } }, { ...QUEUE, route: { ...R, points: [] } }]) {
    for (const t of [NaN, Infinity, 1e300]) assert.deepEqual(at(block, t), at(block, 0), `${JSON.stringify(block)} at ${t}`);
  }
});

test("the fold: a finite result that rounding leaves outside [0, L) is taken as 0", () => {
  // The stall queue at t where s − L × floor(s / L) loses its precision.
  const points = QUEUE.route.points, half = QUEUE.route.width / 2;
  const toRoute = (p) => {
    let best = Infinity;
    for (let k = 0; k + 1 < points.length; k++) {
      const a = points[k], b = points[k + 1];
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const f = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2)));
      best = Math.min(best, Math.hypot(p[0] - a[0] - f * d[0], p[1] - a[1] - f * d[1], p[2] - a[2] - f * d[2]));
    }
    return best;
  };
  for (const t of [6.3387e16, 6.47143e16, 6.69885e16, 1.318e17]) {
    const c = at(QUEUE, t);
    c.members.forEach((m, i) => assert.ok(toRoute(m.position) <= half + 1e-6, `t ${t} member ${i}: ${JSON.stringify(m.position)}`));
  }
  // A tiny negative s folds to L in double, and is taken as 0: the first point.
  const seed = 5, u0 = U(refDraws(seed, 2)[0]);
  const t = -(10 * u0) * (1 + 2 ** -52);
  assert.ok(10 * u0 + t < 0 && (10 * u0 + t) - 10 * Math.floor((10 * u0 + t) / 10) === 10, "the fold gives L");
  near(at({ count: 1, route: { points: [[0, 0, 0], [10, 0, 0]], speed: 1 }, seed }, t).members[0].position, [0, 0, 0], 0, "taken as 0");
});

test("a long list in a block never throws: too many radii or coordinates read as no crowd, a long route reads", () => {
  const many = new Array(300000).fill(1);
  assert.equal(at({ ...CAMPFIRE, area: { radii: many } }), null);
  assert.equal(at({ ...QUEUE, route: { ...QUEUE.route, points: [[0, 0, 0], many] } }), null);
  const long = Array.from({ length: 500000 }, (_, k) => [k, 0, 0]);
  const c = at({ count: 4, route: { points: long, speed: 1 }, seed: 1 }, 2);
  assert.equal(c.members.length, 4);
  const u = refDraws(1, 5).map(U), L = long.length - 1;
  c.members.forEach((m, i) => near(m.position, [(L * (i + u[0])) / 4 + 2, 0, 0], 1e-6, `member ${i}`));
  long.push([Infinity, 0, 0]);
  assert.equal(at({ count: 4, route: { points: long }, seed: 1 }), null);
});

test("a count above 4096 is clamped to 4096", () => {
  const c = at({ ...CAMPFIRE, count: 4097 });
  assert.equal(c.count, 4096);
  assert.equal(c.members.length, 4096);
  assert.deepEqual(c.draws, refDraws(7, 4097));
});

test("a seed that is not an integer in 0..2^53-1: no crowd; absent reads as 0", () => {
  for (const seed of [-1, 12.5, 2 ** 60, 9007199254740992, "7", true]) {
    assert.equal(at({ ...CAMPFIRE, seed }), null, String(seed));
  }
  const { seed: _s, ...noSeed } = CAMPFIRE;
  assert.deepEqual(at(noSeed).draws, refDraws(0, 13));
  assert.deepEqual(at({ ...CAMPFIRE, seed: 9007199254740991 }).draws, refDraws(9007199254740991, 13));
});

test("a facing on a route is ignored", () => {
  for (const facing of ["inward", "outward", "random", "sideways"]) {
    assert.deepEqual(at({ ...QUEUE, facing }, 5), at(QUEUE, 5), facing);
  }
});

test("a facing on an area that it does not list reads as random", () => {
  for (const facing of ["sideways", 3, null, "Inward"]) {
    assert.deepEqual(at({ ...CAMPFIRE, facing }), at({ ...CAMPFIRE, facing: "random" }), String(facing));
  }
  const { facing: _f, ...absent } = CAMPFIRE;
  assert.deepEqual(at(absent), at(CAMPFIRE));
});

test("ext-crowd beside ext-npc: the members as ever, and no origin this package can give", () => {
  const frame = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 0, 0, 1];
  const plain = crowdAt({ entities: [entity(CAMPFIRE)] }, 1, 0, frame);
  const npc = crowdAt({ entities: [entity(CAMPFIRE, { "ext-npc": { walk: { kind: "idle" } } })] }, 1, 0, frame);
  assert.deepEqual(npc.members.map((m) => [m.position, m.yaw]), plain.members.map((m) => [m.position, m.yaw]));
  assert.ok(npc.members.every((m) => m.origin === null));
  assert.ok(plain.members.every((m) => m.origin !== null));
  // A non-object ext-npc is no character (ext-npc's own row): the origin stands.
  const notNpc = crowdAt({ entities: [entity(CAMPFIRE, { "ext-npc": 3 })] }, 1, 0, frame);
  assert.deepEqual(notNpc, plain);
  // On a route too, at a t where the members flow: position and yaw as without ext-npc, origin null.
  const r = crowdAt({ entities: [entity(QUEUE)] }, 1, 7, frame);
  const rn = crowdAt({ entities: [entity(QUEUE, { "ext-npc": { walk: { kind: "idle" } } })] }, 1, 7, frame);
  assert.deepEqual(rn.members.map((m) => [m.position, m.yaw]), r.members.map((m) => [m.position, m.yaw]));
  assert.ok(rn.members.every((m) => m.origin === null));
  assert.ok(r.members.every((m) => m.origin !== null));
});

test("an activity, a follows_ground or a ground_offset of the wrong type reads as absent", () => {
  const plain = at(CAMPFIRE);
  for (const activity of [3, null, ["queuing"], { text: "x" }, true]) {
    const c = at({ ...CAMPFIRE, activity });
    assert.equal(c.activity, null, JSON.stringify(activity));
    assert.deepEqual(c.members, plain.members);
  }
  for (const follows_ground of ["true", 1, null, [true]]) {
    assert.equal(at({ ...CAMPFIRE, follows_ground }).follows_ground, false, JSON.stringify(follows_ground));
  }
  for (const ground_offset of ["0.85", null, true, [0.85]]) {
    assert.equal(at({ ...CAMPFIRE, ground_offset }).ground_offset, 0, JSON.stringify(ground_offset));
  }
});

test("a radius or a width below 0 reads as 0", () => {
  assert.deepEqual(at({ ...CAMPFIRE, area: { radii: [-4, 2] } }), at({ ...CAMPFIRE, area: { radii: [0, 2] } }));
  assert.deepEqual(at({ ...QUEUE, route: { ...QUEUE.route, width: -1 } }, 4), at({ ...QUEUE, route: { ...QUEUE.route, width: 0 } }, 4));
});

// ---------------------------------------------------------------------------
// The world origin, composed with the renderer's posed transform.
// ---------------------------------------------------------------------------

test("the posed frame helper meets every posed_origin of the motion outcomes", () => {
  for (const file of ["conformance/outcomes/behaviors.json", "conformance/outcomes/motion.json"]) {
    const outcomes = JSON.parse(readFileSync(path.join(root, file), "utf8"));
    const world = JSON.parse(readFileSync(path.join(root, outcomes.world), "utf8"));
    let n = 0;
    for (const a of outcomes.expect) {
      if (!a.posed_origin) continue;
      const { entity: name, time_s, position } = a.posed_origin;
      const m = posedFrame(world, name, time_s);
      near([m[12], m[13], m[14]], position, LENGTH, `${file} ${name} at ${time_s}`);
      n++;
    }
    assert.ok(n > 0, file);
  }
});

test("a member's origin is the crowd entity's posed transform applied to its position", () => {
  // A crowd under a spinning, scaled parent, itself turned and offset.
  const world = {
    entities: [
      { id: 1, name: "turntable", transform: { position: [10, 2, -3], scale: [2, 1, 0.5] },
        behaviors: [{ Spin: { axis: [0, 1, 0], speed: 30 } }] },
      { id: 2, name: "crowd", parent: 1, transform: { position: [1, 0, 0], rotation_degrees: [0, 90, 0] },
        "ext-crowd": { count: 5, area: { radii: [2, 1] }, seed: 11 } },
    ],
  };
  const t = 2;
  const c = crowdAt(world, 2, t, posedFrame(world, 2, t));
  // By hand: child local → rotate 90° about Y, add [1, 0, 0]; parent →
  // scale, spin 60° about Y, add [10, 2, −3].
  const rotY = (p, a) => [p[0] * Math.cos(a) + p[2] * Math.sin(a), p[1], -p[0] * Math.sin(a) + p[2] * Math.cos(a)];
  for (const m of c.members) {
    let p = rotY(m.position, Math.PI / 2);
    p = [p[0] + 1, p[1], p[2]];
    p = [p[0] * 2, p[1] * 1, p[2] * 0.5];
    p = rotY(p, (60 * Math.PI) / 180);
    near(m.origin, [p[0] + 10, p[1] + 2, p[2] - 3], 1e-9, "origin");
  }
  // Without a frame there is no origin.
  assert.ok(crowdAt(world, 2, t).members.every((m) => m.origin === null));
});

test("an origin only for a frame of sixteen finite numbers, in an array or a typed array", () => {
  const frame = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 0, 0, 1];
  const w = { entities: [entity(CAMPFIRE)] };
  const want = crowdAt(w, 1, 0, frame).members.map((m) => m.origin);
  assert.ok(want.every((o) => o !== null));
  for (const f of [new Float64Array(frame), new Float32Array(frame)]) {
    assert.deepEqual(crowdAt(w, 1, 0, f).members.map((m) => m.origin), want, f.constructor.name);
  }
  for (const f of [
    frame.map((x, k) => (k === 12 ? Infinity : x)), frame.map((x, k) => (k === 0 ? NaN : x)),
    frame.slice(0, 15), [...frame, 0], "abcdefghijklmnop", frame.map(String), { length: 16, ...frame },
    new DataView(new ArrayBuffer(128)), null,
  ]) {
    const c = crowdAt(w, 1, 0, /** @type {any} */ (f));
    assert.ok(c.members.every((m) => m.origin === null), String(f));
  }
});

test("the ground fields are returned for a reader with a surface; positions keep their own height", () => {
  const c = at({ ...QUEUE, route: { ...QUEUE.route, points: [[0, 1, 0], [8, 1, 0]] }, follows_ground: true, ground_offset: 0.85 });
  assert.equal(c.follows_ground, true);
  assert.equal(c.ground_offset, 0.85);
  for (const m of c.members) assert.equal(m.position[1], 1);
  const d = at(CAMPFIRE);
  assert.equal(d.follows_ground, false);
  assert.equal(d.ground_offset, 0);
});

test("an entity is found by id in the world, and an absent one is no crowd", () => {
  assert.equal(crowdAt({ entities: [] }, 1, 0), null);
  assert.equal(crowdAt({}, 1, 0), null);
  assert.equal(crowdAt({ entities: [{ id: 1, name: "plain" }] }, 1, 0), null);
});
