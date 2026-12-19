// The ext-atmosphere evaluator (extension version 0.1, experimental).
//
// Spec: spec/extensions/atmosphere.md. The environment's `ext-atmosphere`
// block holds a sky, a `time_of_day` block and keys by hour; one
// directional light's `ext-atmosphere.sun` block holds a sun that can
// follow the hour. What this file provides is what a claiming reader
// draws from at a time `t`, the seconds of folded time since load:
//
//   - the hour, `wrap(start_hour + rate × t / 3600)`;
//   - the sun: the driven light, its beam in world space (+X east,
//     +Y up, −Z north), its brightness after the keys and the horizon
//     step, and its colour after the keys;
//   - the background, the sky's two stops, the ambient and the fog,
//     keyed round the 24-hour circle.
//
// The block wins: nothing here reads an at-rest copy the block covers —
// not the light's `direction` or `intensity`, not `meta.time_of_day`,
// not a core environment value a key carries. It is a reader, not an
// authority: what it cannot read it skips ("Values a reader cannot
// read"), and it never throws on a block.

/** @typedef {import('./index.js').Vec3} Vec3 */
/** @typedef {import('./index.js').WorldEntity} WorldEntity */
/** @typedef {import('./index.js').EnvironmentDef} EnvironmentDef */
/**
 * A manifest or a fold state: anything with `entities` and `environment`.
 * @typedef {{entities?: WorldEntity[], environment?: EnvironmentDef|null}} World
 */
/** An sRGB-encoded RGBA colour, four numbers. */
/** @typedef {[number, number, number, number]} Color */

/** The extension this module implements. */
export const EXTENSION_NAME = "ext-atmosphere";

/** The extension version this module implements. */
export const EXTENSION_VERSION = "0.1.0";

/**
 * The driven sun at `t`.
 * @typedef {object} SunAt
 * @property {number} id the light entity's id
 * @property {Vec3} direction the beam: the world-space way the light
 *   travels, a unit vector, the negation of the direction toward the sun
 *   (the light's own `direction` field has the same meaning)
 * @property {number} illuminance lux: the block's `illuminance`, then a
 *   keyed `sun_illuminance`, then 0 while the sun is not above the horizon
 * @property {Color} color the block's `color`, then a keyed `sun_color`;
 *   with neither, the light's own colour
 */

/**
 * What a claiming reader draws from at `t`. Every field but `hour` and
 * `sun` is named as the environment's (and the keys') field it
 * evaluates; it is `null` when neither the block nor the core gives a
 * readable value.
 * @typedef {object} EnvironmentAt
 * @property {number} hour in [0, 24)
 * @property {SunAt|null} sun `null` when no light carries a sun block
 *   this reader can read
 * @property {Color|null} background_color the horizon colour wherever
 *   the sky or a key carries `horizon_color`
 * @property {Color|null} zenith_color
 * @property {Color|null} horizon_color
 * @property {Color|null} ambient_color
 * @property {number|null} ambient_intensity
 * @property {Color|null} fog_color
 * @property {number|null} fog_density
 */

const COLOR_FIELDS = ["background_color", "zenith_color", "horizon_color", "ambient_color", "fog_color", "sun_color"];
const NUMBER_FIELDS = ["ambient_intensity", "fog_density", "sun_illuminance"];
const DEG = Math.PI / 180;

/** @param {unknown} v @returns {v is number} */
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/** @param {unknown} v @returns {v is Record<string, any>} */
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** A colour this reader can read: four finite numbers, or `null`.
 *  @param {unknown} v @returns {Color|null} */
function colorOf(v) {
  if (!Array.isArray(v) || v.length !== 4 || !v.every(isNum)) return null;
  return /** @type {Color} */ ([...v]);
}

/** `x − 24 × floor(x / 24)`, and a result of 24 reads as 0.
 *  @param {number} x */
function wrap(x) {
  const w = x - 24 * Math.floor(x / 24);
  return w >= 24 ? 0 : w;
}

/**
 * The key list as a reader reads it: `[]` when there is none, or when
 * the list is skipped whole — not strictly increasing, or holding a key
 * with no `hour`, a non-finite number or an hour outside [0, 24).
 * @param {unknown} keys
 * @returns {Record<string, any>[]}
 */
function readKeys(keys) {
  if (!Array.isArray(keys)) return [];
  let last = -Infinity;
  for (const key of keys) {
    if (!isObj(key) || !isNum(key.hour) || key.hour < 0 || key.hour >= 24 || key.hour <= last) return [];
    last = key.hour;
    for (const f of [...COLOR_FIELDS, ...NUMBER_FIELDS]) {
      const v = key[f];
      if (typeof v === "number" && !Number.isFinite(v)) return [];
      if (Array.isArray(v) && v.some((c) => typeof c === "number" && !Number.isFinite(c))) return [];
    }
  }
  return keys;
}

/**
 * A field's value at hour `H` from the keys that carry it readably, or
 * `undefined` when none does. One key gives a constant; otherwise
 * between consecutive keys `i` and `j` (the last's successor is the
 * first), `v = vᵢ + s × (vⱼ − vᵢ)` with `s = wrap(H − hᵢ) / wrap(hⱼ − hᵢ)`,
 * component by component.
 * @param {Record<string, any>[]} keys strictly increasing by hour
 * @param {string} field
 * @param {(v: unknown) => any} read the field's reader, `null` when unreadable
 * @param {number} H
 */
function keyed(keys, field, read, H) {
  /** @type {{h: number, v: any}[]} */
  const carried = [];
  for (const key of keys) {
    const v = read(key[field]);
    if (v !== null) carried.push({ h: key.hour, v });
  }
  if (carried.length === 0) return undefined;
  if (carried.length === 1) return carried[0].v;
  let i = carried.length - 1;
  for (let k = 0; k < carried.length; k++) if (carried[k].h <= H) i = k;
  const a = carried[i], b = carried[(i + 1) % carried.length];
  const s = wrap(H - a.h) / wrap(b.h - a.h);
  if (Array.isArray(a.v)) return a.v.map((c, n) => c + s * (b.v[n] - c));
  return a.v + s * (b.v - a.v);
}

/** @param {unknown} v @returns {number|null} */
const numberOf = (v) => (isNum(v) ? v : null);

/**
 * The sun blocks this reader can read: on a directional light, with an
 * `illuminance`, and in the fixed form with both angles.
 * @param {WorldEntity} entity
 */
function readSun(entity) {
  const light = /** @type {any} */ (entity).light;
  if (!isObj(light) || (light.light_type ?? "directional") !== "directional") return null;
  const ext = /** @type {any} */ (entity)[EXTENSION_NAME];
  const sun = isObj(ext) ? ext.sun : undefined;
  if (!isObj(sun) || !isNum(sun.illuminance) || !isNum(entity.id)) return null;
  const fixed = sun.altitude_deg !== undefined || sun.azimuth_deg !== undefined;
  if (fixed && !(isNum(sun.altitude_deg) && isNum(sun.azimuth_deg))) return null;
  return { id: entity.id, light, sun, fixed };
}

/**
 * The world at `t`, as a reader claiming `ext-atmosphere` 0.1 draws it:
 * the hour, the sun and the keyed sky, ambient and fog values. Pure: no
 * clock, no state, no stepping; the same world and `t` give the same
 * result. A block it cannot read is skipped, never thrown on.
 *
 * It reads a sun block on the world's own `entities` only. A sun block
 * inside a creation's part is not read in version 0.1, nor on the copy
 * of that part an instance expands to, so hand it the manifest's or the
 * fold state's own list, never one from `expandedEntities` (render.js),
 * where the part's copies would count as suns.
 * @param {World} world a manifest or a fold state
 * @param {number} t seconds of folded time since load
 * @returns {EnvironmentAt}
 */
export function environmentAt(world, t) {
  const env = isObj(world?.environment) ? /** @type {Record<string, any>} */ (world.environment) : {};
  const block = isObj(env[EXTENSION_NAME]) ? env[EXTENSION_NAME] : {};
  const sky = isObj(block.sky) ? block.sky : {};
  const tod = isObj(block.time_of_day) ? block.time_of_day : {};

  // The hour. An absent block reads as start 12, rate 0; a non-finite
  // start or rate reads as its default. meta.time_of_day is never read.
  const start = isNum(tod.start_hour) ? tod.start_hour : 12;
  const rate = isNum(tod.rate) ? tod.rate : 0;
  const hour = wrap(start + (rate * t) / 3600);

  const keys = readKeys(block.keys);
  /** @param {string} f @param {(v: unknown) => any} read @param {any} fallback */
  const field = (f, read, fallback) => {
    const v = keyed(keys, f, read, hour);
    return v === undefined ? fallback : v;
  };

  // The sky's stops: keyed, else the sky's own.
  const zenith_color = field("zenith_color", colorOf, colorOf(sky.zenith_color));
  const horizon_color = field("horizon_color", colorOf, colorOf(sky.horizon_color));
  // Where the sky or a key carries horizon_color, background_color is
  // only its copy: keys' background_color is skipped.
  const background_color = horizon_color !== null
    ? horizon_color
    : field("background_color", colorOf, colorOf(env.background_color));

  // The sun: the lowest id among the readable blocks drives.
  /** @type {SunAt|null} */
  let sun = null;
  let driven = null;
  for (const entity of Array.isArray(world?.entities) ? world.entities : []) {
    const s = isObj(entity) ? readSun(entity) : null;
    if (s && (driven === null || s.id < driven.id)) driven = s;
  }
  if (driven) {
    const b = driven.sun;
    let E, N, U;
    if (driven.fixed) {
      const alt = b.altitude_deg * DEG, az = b.azimuth_deg * DEG;
      E = Math.cos(alt) * Math.sin(az);
      N = Math.cos(alt) * Math.cos(az);
      U = Math.sin(alt);
    } else {
      const phi = (isNum(b.latitude_deg) ? b.latitude_deg : 0) * DEG;
      const delta = (isNum(b.declination_deg) ? b.declination_deg : 0) * DEG;
      const h = 15 * (hour - 12) * DEG;
      E = -Math.cos(delta) * Math.sin(h);
      N = Math.cos(phi) * Math.sin(delta) - Math.sin(phi) * Math.cos(delta) * Math.cos(h);
      U = Math.sin(phi) * Math.sin(delta) + Math.cos(phi) * Math.cos(delta) * Math.cos(h);
    }
    // The order: illuminance, then the keyed sun_illuminance, then the step.
    const lux = field("sun_illuminance", numberOf, b.illuminance);
    const color = field("sun_color", colorOf, colorOf(b.color) ?? colorOf(driven.light.color) ?? [1, 1, 1, 1]);
    sun = {
      id: driven.id,
      direction: [-E + 0, -U + 0, N + 0],
      illuminance: U > 0 ? lux : 0,
      color,
    };
  }

  return {
    hour,
    sun,
    background_color,
    zenith_color,
    horizon_color,
    ambient_color: field("ambient_color", colorOf, colorOf(env.ambient_color)),
    ambient_intensity: field("ambient_intensity", numberOf, numberOf(env.ambient_intensity)),
    fog_color: field("fog_color", colorOf, colorOf(env.fog_color)),
    fog_density: field("fog_density", numberOf, numberOf(env.fog_density)),
  };
}
