// The ext-crowd evaluator (extension version 0.1, experimental).
//
// Spec: spec/extensions/crowd.md. An entity's `ext-crowd` block stands
// for many people who are not characters: a head count, an activity,
// and an area or a route the members fill. What this file provides is
// where a claiming reader draws each member at a time `t`, the seconds
// of folded time since load:
//
//   - the draws: PCG32 as ext-npc pins it, started from the block's
//     `seed`, `count + 1` outputs — `u₀` first, then one per member;
//   - each member's pose, a local transform under the crowd entity:
//     its position and its yaw in the crowd entity's frame, on Vogel's
//     sunflower spiral in an ellipse or along a polyline;
//   - and, when the caller hands it the crowd entity's posed world
//     transform at `t`, each member's world origin.
//
// It is a reader, not an authority: what it cannot read it reads as the
// page's "Values a reader cannot read" says, and it never throws on a
// block. Nothing here reads the block strictly.

/** @typedef {import('./index.js').Vec3} Vec3 */
/** @typedef {import('./index.js').WorldEntity} WorldEntity */
/**
 * A manifest or a fold state: anything with `entities`.
 * @typedef {{entities?: WorldEntity[]}} World
 */

/** The extension this module implements. */
export const EXTENSION_NAME = "ext-crowd";

/** The extension version this module implements. */
export const EXTENSION_VERSION = "0.1.0";

/** The head count's bound (decision 22): a reader clamps a larger count to it. */
export const MAX_COUNT = 4096;

/** The largest seed, 2⁵³ − 1. */
const MAX_SEED = 9007199254740991;

/** The golden angle, `π(3 − √5)` radians. */
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

const DEG = 180 / Math.PI;
const TWO32 = 4294967296;
const MASK64 = (1n << 64n) - 1n;
const MUL = 6364136223846793005n;

/**
 * One member's pose at `t`.
 * @typedef {object} MemberAt
 * @property {Vec3} position in the crowd entity's frame (a local
 *   transform under it, scale 1)
 * @property {number} yaw degrees, a turn about the crowd entity's +Y that
 *   points the member's local +Z along `[sin yaw, 0, cos yaw]`: `360 ×
 *   u_{i+1}` where the rule is random, otherwise as `atan2` gives it (0
 *   where a route has no direction), plus 180 at a negative speed. No
 *   interval is promised (a route at a negative speed gives 270 where
 *   another reader may give −90); yaws are compared on the circle.
 * @property {Vec3|null} origin the member's origin in world space: the
 *   caller's `frame` applied to `position` as given, so a frame of
 *   finite numbers can still give an origin that overflows; `null` when no
 *   frame of sixteen finite numbers was handed, and on an entity that also carries an `ext-npc`
 *   block, whose walk poses the entity and which this package does not
 *   evaluate
 */

/**
 * A crowd at `t`, as a reader claiming `ext-crowd` 0.1 draws it.
 * @typedef {object} CrowdAt
 * @property {number} count the head count after the clamp to 4096
 * @property {"area"|"route"} kind
 * @property {string|null} activity
 * @property {number[]} draws the generator's `count + 1` outputs, as
 *   unsigned 32-bit integers: `draws[0]` gives `u₀`, `draws[i + 1]`
 *   member `i`'s own number
 * @property {MemberAt[]} members `count` members, member `i` at index `i`
 * @property {boolean} follows_ground as `ext-npc`'s, per member: a
 *   reader with a walkable surface sets each member's origin
 *   `ground_offset` above it; one without, as this package, keeps the
 *   height `position` gives
 * @property {number} ground_offset metres
 */

/** @param {unknown} v @returns {v is number} */
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/** @param {unknown} v @returns {v is Record<string, any>} */
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** A number present but not finite (a reader may parse `1e400` as infinity).
 *  @param {unknown} v */
const nonFinite = (v) => typeof v === "number" && !Number.isFinite(v);

/** `[x, y, z]` of three numbers, or `null`. @param {unknown} v @returns {Vec3|null} */
function point(v) {
  if (!Array.isArray(v) || v.length !== 3) return null;
  if (typeof v[0] !== "number" || typeof v[1] !== "number" || typeof v[2] !== "number") return null;
  return /** @type {Vec3} */ ([v[0], v[1], v[2]]);
}

/**
 * PCG32 as ext-npc pins it (XSH RR 64/32, `initseq` 0): `n` outputs from
 * `seed`, each an unsigned 32-bit integer.
 * @param {number} seed an integer in 0..2⁵³−1
 * @param {number} n
 * @returns {number[]}
 */
export function pcg32(seed, n) {
  let state = 0n;
  state = (state * MUL + 1n) & MASK64;
  state = (state + BigInt(seed)) & MASK64;
  state = (state * MUL + 1n) & MASK64;
  const out = new Array(n);
  for (let k = 0; k < n; k++) {
    const old = state;
    state = (old * MUL + 1n) & MASK64;
    const x = Number((((old >> 18n) ^ old) >> 27n) & 0xffffffffn);
    const rot = Number(old >> 59n);
    out[k] = ((x >>> rot) | (x << ((32 - rot) & 31))) >>> 0;
  }
  return out;
}

/**
 * Sixteen finite numbers, in an array or a typed array.
 * @param {unknown} f @returns {f is ArrayLike<number>}
 */
function isFrame(f) {
  if (!Array.isArray(f) && !(ArrayBuffer.isView(f) && !(f instanceof DataView))) return false;
  const a = /** @type {ArrayLike<unknown>} */ (f);
  if (a.length !== 16) return false;
  for (let k = 0; k < 16; k++) if (typeof a[k] !== "number" || !Number.isFinite(a[k])) return false;
  return true;
}

/**
 * The core's length (spec/world.md): `√(x² + y² + z²)` computed in
 * double precision, so a vector whose squares overflow, such as
 * `[1e200, 0, 0]`, has an infinite length. Not `Math.hypot`, which does
 * not overflow there.
 * @param {number} x @param {number} y @param {number} z
 */
const lengthOf = (x, y, z) => Math.sqrt(x * x + y * y + z * z);

/** The yaw of a horizontal direction, degrees. @param {number} dx @param {number} dz */
const yawOf = (dx, dz) => Math.atan2(dx, dz) * DEG;

/** The block's fields, its area's and its route's, that the page names. */
const BLOCK_FIELDS = ["count", "activity", "area", "route", "facing", "seed", "follows_ground", "ground_offset"];
const AREA_FIELDS = ["radii"];
const ROUTE_FIELDS = ["points", "closed", "width", "speed"];

/**
 * An object's named fields, each `null` read as absent, as `ext-npc` and
 * the core read it; other keys are not copied.
 * @param {Record<string, any>} obj @param {string[]} names
 * @returns {Record<string, any>}
 */
function fields(obj, names) {
  /** @type {Record<string, any>} */
  const out = {};
  for (const k of names) out[k] = obj[k] === null ? undefined : obj[k];
  return out;
}

/**
 * Whether a non-finite number stands where the page's row on a
 * non-finite number ("Values a reader cannot read") looks:
 * as the value of a field the page names (the block's, its area's, its
 * route's), or as an element of `radii` or of a point. Nothing deeper:
 * `activity: [Infinity]` is an activity of the wrong type. Loops, never
 * a spread: a block's list can be longer than a call's arguments may be.
 * @param {Record<string, any>} block @param {Record<string, any>|null} area @param {Record<string, any>|null} route
 */
function namedNonFinite(block, area, route) {
  for (const k of BLOCK_FIELDS) if (nonFinite(block[k])) return true;
  if (area) {
    if (nonFinite(area.radii)) return true;
    const radii = area.radii;
    if (Array.isArray(radii)) for (let k = 0; k < radii.length; k++) if (nonFinite(radii[k])) return true;
  }
  if (route) {
    for (const k of ROUTE_FIELDS) if (nonFinite(route[k])) return true;
    const points = route.points;
    if (Array.isArray(points)) {
      for (let k = 0; k < points.length; k++) {
        const p = points[k];
        if (Array.isArray(p)) for (let c = 0; c < p.length; c++) if (nonFinite(p[c])) return true;
      }
    }
  }
  return false;
}

/**
 * The block as this reader reads it, or `null` for no crowd: the rows of
 * "Values a reader cannot read", in table order.
 * @param {unknown} block
 */
function readBlock(block) {
  // Not an object: the entity is drawn as without the extension.
  if (!isObj(block)) return null;
  // Unknown keys are carried and ignored: only the named fields are read,
  // and a named field whose value is null reads as absent.
  const b = fields(block, BLOCK_FIELDS);
  const { count, area, route, seed } = b;
  const areaFields = isObj(area) ? fields(area, AREA_FIELDS) : null;
  const routeFields = isObj(route) ? fields(route, ROUTE_FIELDS) : null;
  // A non-finite number as a named field's value, or as an element of
  // radii or of a point: no crowd.
  if (namedNonFinite(b, areaFields, routeFields)) return null;
  // No readable count: absent, 0, negative or not an integer.
  if (!Number.isInteger(count) || /** @type {number} */ (count) < 1) return null;
  // Both or neither of area and route.
  if ((area !== undefined) === (route !== undefined)) return null;
  // An area without radii of two finite numbers.
  /** @type {[number, number]|null} */
  let radii = null;
  if (area !== undefined) {
    const r = areaFields?.radii;
    if (!Array.isArray(r) || r.length !== 2 || typeof r[0] !== "number" || typeof r[1] !== "number") return null;
    // A radius below 0 reads as 0.
    radii = [Math.max(0, r[0]), Math.max(0, r[1])];
  }
  // A route that is not an object, or a route field of the wrong type: no crowd.
  const readRouteOrNull = route === undefined ? null : routeFields ? readRoute(routeFields) : null;
  if (route !== undefined && !readRouteOrNull) return null;
  // A count above 4096 is clamped to it.
  const n = Math.min(/** @type {number} */ (count), MAX_COUNT);
  // A seed that is not an integer in 0..2⁵³−1: no crowd. Absent, 0.
  if (seed !== undefined && !(Number.isInteger(seed) && seed >= 0 && seed <= MAX_SEED)) return null;
  // A facing on a route is ignored; on an area, one it does not list reads as random.
  const facing = ["random", "inward", "outward"].includes(b.facing) ? b.facing : "random";
  return {
    count: n,
    seed: /** @type {number} */ (seed ?? 0),
    radii,
    route: readRouteOrNull,
    facing,
    // An activity, follows_ground or ground_offset of the wrong type reads as absent.
    activity: typeof b.activity === "string" ? b.activity : null,
    follows_ground: b.follows_ground === true,
    ground_offset: isNum(b.ground_offset) ? b.ground_offset : 0,
  };
}

/**
 * The route's fields, or `null` for no crowd: a field of the wrong type
 * (a `points` that is not a list of `[x, y, z]`, a `closed` that is not
 * a boolean, a `width` or a `speed` that is not a number). An absent
 * field, or one that is `null`, is its default; a width below 0 reads as 0.
 * @param {Record<string, any>} route the route's named fields, `null` already read as absent
 * @returns {{points: Vec3[], closed: boolean, width: number, speed: number}|null}
 */
function readRoute(route) {
  const { points = [], closed = false, width = 0, speed = 0 } = route;
  if (!Array.isArray(points) || typeof closed !== "boolean") return null;
  if (typeof width !== "number" || typeof speed !== "number") return null;
  /** @type {Vec3[]} */
  const pts = new Array(points.length);
  for (let k = 0; k < points.length; k++) {
    const p = point(points[k]);
    if (!p) return null;
    pts[k] = p;
  }
  return { points: pts, closed, width: Math.max(0, width), speed };
}

/**
 * Members on an area: Vogel's sunflower spiral in the ellipse.
 * @param {number} n @param {[number, number]} radii @param {string} facing @param {number[]} u
 * @returns {{position: Vec3, yaw: number}[]}
 */
function areaMembers(n, [rx, rz], facing, u) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const rho = Math.sqrt((i + 0.5) / n);
    const theta = i * GOLDEN + 2 * Math.PI * u[0];
    /** @type {Vec3} */
    const p = [rx * rho * Math.sin(theta), 0, rz * rho * Math.cos(theta)];
    let yaw = 360 * u[i + 1];
    if (lengthOf(p[0], 0, p[2]) > 1e-12) {
      if (facing === "inward") yaw = yawOf(-p[0], -p[2]);
      else if (facing === "outward") yaw = yawOf(p[0], p[2]);
    }
    out.push({ position: p, yaw });
  }
  return out;
}

/**
 * Members on a route at `t`.
 * @param {number} n @param {{points: Vec3[], closed: boolean, width: number, speed: number}} route
 * @param {number[]} u @param {number} t
 * @returns {{position: Vec3, yaw: number}[]|null} `null` where a
 *   member's arc length, after the fold, or its position does not come
 *   out as a finite number on a route that reads `t`; a route whose
 *   length overflows is a route of no length
 */
function routeMembers(n, { points, closed, width, speed }, u, t) {
  /** @type {[Vec3, Vec3][]} */
  const segs = [];
  for (let k = 0; k + 1 < points.length; k++) segs.push([points[k], points[k + 1]]);
  if (closed && points.length >= 2) segs.push([points[points.length - 1], points[0]]);
  const lengths = segs.map(([a, b]) => lengthOf(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  let L = 0;
  for (const l of lengths) L += l;
  // A route of fewer than two points, or of no length (L of 1e-9 or less,
  // or overflowing, as path_follow and the patrol read a path), does not
  // read t: every member at the first point, yaw 0, no offset.
  if (points.length < 2 || !(L > 1e-9) || !Number.isFinite(L)) {
    /** @type {Vec3} */
    const at = points.length ? points[0] : [0, 0, 0];
    return Array.from({ length: n }, () => ({ position: /** @type {Vec3} */ ([...at]), yaw: 0 }));
  }
  // Each segment's yaw: its own, or the nearest earlier one's that has a
  // horizontal direction — round the route when closed, back to the first
  // segment when open — and with none, 0.
  // One pass carrying the last yaw: an open route starts with none (0); a
  // closed one with the last segment's that has one, counting back round.
  const own = segs.map(([a, b]) => (lengthOf(b[0] - a[0], 0, b[2] - a[2]) > 1e-12 ? yawOf(b[0] - a[0], b[2] - a[2]) : null));
  let last = 0;
  if (closed) {
    for (let k = own.length - 1; k >= 0; k--) {
      const y = own[k];
      if (y !== null) { last = y; break; }
    }
  }
  const segYaw = own.map((y) => (y !== null ? (last = y) : last));
  const out = [];
  for (let i = 0; i < n; i++) {
    let s = (L * (i + u[0])) / n + speed * t;
    s -= L * Math.floor(s / L);
    // An arc length that does not come out finite, before the fold or in
    // it (a speed × t that overflows, a t that is not finite, an s / L
    // that overflows): no crowd at t.
    if (!Number.isFinite(s)) return null;
    // A finite result that rounding leaves outside [0, L) is taken as 0
    // (written so that it would take a NaN too, which the check above
    // has already refused).
    if (!(s >= 0 && s < L)) s = 0;
    // The first segment whose cumulative end exceeds s, the last if none does.
    let k = segs.length - 1, start = L - lengths[k];
    for (let j = 0, cum = 0; j < segs.length; j++) {
      if (cum + lengths[j] > s) { k = j; start = cum; break; }
      cum += lengths[j];
    }
    const [a, b] = segs[k];
    const f = lengths[k] > 0 ? (s - start) / lengths[k] : 0;
    const psi = segYaw[k];
    const off = (u[i + 1] - 0.5) * width;
    const r = psi / DEG;
    /** @type {Vec3} */
    const position = [
      a[0] + f * (b[0] - a[0]) + off * Math.cos(r),
      a[1] + f * (b[1] - a[1]),
      a[2] + f * (b[2] - a[2]) - off * Math.sin(r),
    ];
    // A position that does not come out finite (coordinates and a width
    // too large): no crowd at t.
    if (!Number.isFinite(position[0]) || !Number.isFinite(position[1]) || !Number.isFinite(position[2])) return null;
    out.push({ position, yaw: speed < 0 ? psi + 180 : psi });
  }
  return out;
}

/**
 * Where a reader claiming `ext-crowd` 0.1 draws a crowd's members at
 * `t`. Pure: no clock, no state, no stepping; the same block and `t`
 * give the same result. It returns `null` — no crowd, the entity drawn
 * as a plain entity — for a block it cannot read, and never throws on
 * one.
 *
 * The members' positions and yaws are in the crowd entity's frame. For
 * their world origins, hand it the crowd entity's posed world transform
 * at the same `t` as `frame`, sixteen numbers in column-major order (a
 * three.js `Matrix4`'s `elements`), from the renderer's posed transform
 * (`posedLocal` in `render.js` composed through the entity's posed
 * parents, as the `posed_origin` cases read it). An entity that also
 * carries an `ext-npc` block is posed by its walk, which this package
 * does not evaluate: its members' `origin` is `null` there.
 *
 * On a route that reads `t`, where a member's arc length (before or
 * after the fold) or position does not come out as a finite number, the
 * formulas evaluated as written in double precision, it returns `null`,
 * no crowd at that `t`: for example a `t` that is not finite, a `speed ×
 * t` that overflows, an `s / L` that overflows in the fold, or
 * coordinates and a width so large that a position overflows. No member is returned with a position or a yaw that is not
 * finite. `t` is read only on a route of two points or more whose length
 * is above 1e-9 m and finite: an area, and a route of fewer than two
 * points or of no length (1e-9 m or less, or a length that overflows, as
 * the core measures it), give the same members at every `t`.
 *
 * @param {World} world a manifest or a fold state
 * @param {WorldEntity|number} entity the crowd entity, or its id in `world`
 * @param {number} t seconds of folded time since load, a number
 * @param {ArrayLike<number>} [frame] the crowd entity's posed world
 *   transform at `t`, column-major: sixteen finite numbers in an array
 *   or a typed array; anything else gives no `origin`
 * @returns {CrowdAt|null}
 */
export function crowdAt(world, entity, t, frame) {
  const def = typeof entity === "number"
    ? (Array.isArray(world?.entities) ? world.entities : []).find((e) => e?.id === entity)
    : entity;
  if (!isObj(def)) return null;
  const read = readBlock(/** @type {any} */ (def)[EXTENSION_NAME]);
  if (!read) return null;
  const draws = pcg32(read.seed, read.count + 1);
  const u = draws.map((d) => d / TWO32);
  const poses = read.radii
    ? areaMembers(read.count, read.radii, read.facing, u)
    : routeMembers(read.count, /** @type {any} */ (read.route), u, t);
  if (!poses) return null;
  // A reader that knows ext-npc reads a non-object block as no character.
  const walked = isObj(/** @type {any} */ (def)["ext-npc"]);
  const m = !walked && isFrame(frame) ? frame : null;
  return {
    count: read.count,
    kind: read.radii ? "area" : "route",
    activity: read.activity,
    draws,
    members: poses.map(({ position: p, yaw }) => ({
      position: p,
      yaw,
      origin: m
        ? /** @type {Vec3} */ ([
          m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
          m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
          m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
        ])
        : null,
    })),
    follows_ground: read.follows_ground,
    ground_offset: read.ground_offset,
  };
}
