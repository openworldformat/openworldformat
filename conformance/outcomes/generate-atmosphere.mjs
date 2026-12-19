// The ext-atmosphere outcomes' generator: an evaluator written from the
// formulas of spec/extensions/atmosphere.md (version 0.1, experimental),
// sharing no code with any reference. It writes the three conformance
// worlds conformance/atmosphere.json, conformance/atmosphere-day.json and
// conformance/atmosphere-keys.json, with their at-rest copies computed
// here, and the outcome files that pair with them under
// conformance/outcomes/ — the same bytes on every run.
//
//   node conformance/outcomes/generate-atmosphere.mjs          write every file
//   node conformance/outcomes/generate-atmosphere.mjs --check  fail if any differs
//   node conformance/outcomes/generate-atmosphere.mjs --f32    the worst error a
//       float32 pipeline makes on every assertion (fields, time and every
//       operation rounded to float32), field by field against the files'
//       tolerances, and the hour's error over a grid of days
//
// Plain Node, no dependencies. The cases are the RFC's 1 to 10
// (spec/rfcs/environment-state.md, "Conformance"); the kind
// environment_at and its tolerances are defined in conformance/README.md.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = new Set(process.argv.slice(2));
const EXT = 'ext-atmosphere';

/** The rounding every operation goes through: none, or float32's. */
let r = (/** @type {number} */ x) => x;

// ---- The evaluator --------------------------------------------------------

/** `x − 24 × floor(x / 24)`, and a result of 24 reads as 0. */
function wrap(x) {
  const w = r(x - r(24 * Math.floor(r(x / 24))));
  return w >= 24 ? 0 : w;
}

const radians = (d) => r(r(d) * r(Math.PI / 180));
const sin = (x) => r(Math.sin(x));
const cos = (x) => r(Math.cos(x));

/** A field's value at hour H from the keys that carry it, or undefined. */
function keyed(keys, field, H) {
  const carried = keys.filter((k) => k[field] !== undefined).map((k) => ({ h: r(k.hour), v: k[field] }));
  if (carried.length === 0) return undefined;
  if (carried.length === 1) return carried[0].v;
  let i = carried.length - 1;
  for (let k = 0; k < carried.length; k++) if (carried[k].h <= H) i = k;
  const a = carried[i], b = carried[(i + 1) % carried.length];
  const s = r(wrap(r(H - a.h)) / wrap(r(b.h - a.h)));
  const lerp = (x, y) => r(r(x) + r(s * r(r(y) - r(x))));
  return Array.isArray(a.v) ? a.v.map((x, n) => lerp(x, b.v[n])) : lerp(a.v, b.v);
}

/** The world at t: the hour, the sun (with U, for the step) and the keyed values. */
function evaluate(world, t) {
  const env = world.environment ?? {};
  const block = env[EXT] ?? {};
  const sky = block.sky ?? {};
  const tod = block.time_of_day ?? {};
  const hour = wrap(r(r(tod.start_hour ?? 12) + r(r(r(tod.rate ?? 0) * r(t)) / 3600)));
  const keys = block.keys ?? [];
  const field = (f, fallback) => keyed(keys, f, hour) ?? fallback;
  const horizon = field('horizon_color', sky.horizon_color);
  const out = {
    hour,
    background_color: horizon ?? field('background_color', env.background_color),
    zenith_color: field('zenith_color', sky.zenith_color),
    horizon_color: horizon,
    ambient_color: field('ambient_color', env.ambient_color),
    ambient_intensity: field('ambient_intensity', env.ambient_intensity),
    fog_color: field('fog_color', env.fog_color),
    fog_density: field('fog_density', env.fog_density),
    sun: null,
  };
  // The sun: the lowest id among directional lights with a readable sun block.
  const suns = world.entities
    .filter((e) => e.light && (e.light.light_type ?? 'directional') === 'directional' &&
      typeof e[EXT]?.sun?.illuminance === 'number')
    .sort((a, b) => a.id - b.id);
  if (suns.length) {
    const b = suns[0][EXT].sun;
    let E, N, U;
    if (b.altitude_deg !== undefined || b.azimuth_deg !== undefined) {
      const alt = radians(b.altitude_deg), az = radians(b.azimuth_deg);
      E = r(cos(alt) * sin(az));
      N = r(cos(alt) * cos(az));
      U = sin(alt);
    } else {
      const phi = radians(b.latitude_deg ?? 0), delta = radians(b.declination_deg ?? 0);
      const h = radians(r(15 * r(hour - 12)));
      E = r(-r(cos(delta) * sin(h)));
      N = r(r(cos(phi) * sin(delta)) - r(r(sin(phi) * cos(delta)) * cos(h)));
      U = r(r(sin(phi) * sin(delta)) + r(r(cos(phi) * cos(delta)) * cos(h)));
    }
    const lux = field('sun_illuminance', b.illuminance);
    out.sun = {
      direction: [-E, -U, N],
      illuminance: U > 0 ? lux : 0,
      color: field('sun_color', b.color ?? suns[0].light.color ?? [1, 1, 1, 1]),
      U,
    };
  }
  return out;
}

/** The ops of one entry, in committed form, folded over a world: a
 *  SetEnvironment replaces the environment; a ModifyEntity replaces each
 *  top-level key its patch carries (null removes it). */
function fold(world, ops = []) {
  const w = structuredClone(world);
  for (const op of ops) {
    const [[kind, body]] = Object.entries(op);
    if (kind === 'SetEnvironment') w.environment = structuredClone(body.env);
    else if (kind === 'ModifyEntity') {
      const e = w.entities.find((x) => x.id === body.id);
      for (const [k, v] of Object.entries(body.patch)) {
        if (v === null) delete e[k]; else e[k] = structuredClone(v);
      }
    } else throw new Error(`${kind} is not folded here`);
  }
  return w;
}

// ---- The worlds -----------------------------------------------------------

const tidy = (a) => a.map((x) => (Math.abs(x) < 1e-12 ? 0 : x + 0));
const ground = { id: 1, name: 'ground', transform: { position: [0, 0, 0] }, shape: { Plane: { x: 20, z: 20 } },
  material: { color: [0.45, 0.5, 0.4, 1], roughness: 0.9 } };

/** Write the covered at-rest copies from the evaluation at t = 0. */
function withCopies(world) {
  const at = evaluate(world, 0);
  const env = world.environment;
  const block = env[EXT];
  if (block.time_of_day) world.meta.time_of_day = at.hour;
  const keys = block.keys ?? [];
  for (const f of ['ambient_color', 'ambient_intensity', 'fog_color', 'fog_density']) {
    if (keys.some((k) => k[f] !== undefined)) env[f] = at[f];
  }
  if (at.horizon_color || keys.some((k) => k.background_color !== undefined)) env.background_color = at.background_color;
  const sun = world.entities.find((e) => e[EXT]?.sun);
  if (sun && at.sun) {
    sun.light.direction = tidy(at.sun.direction);
    sun.light.intensity = at.sun.illuminance;
    if (sun[EXT].sun.color || keys.some((k) => k.sun_color)) sun.light.color = at.sun.color;
  }
  return world;
}

const WORLDS = {
  sketch: withCopies({
    version: 3,
    meta: {
      name: 'conformance-atmosphere',
      description: 'The ext-atmosphere sketch\'s world (spec/extensions/atmosphere.md, "What it adds"): a sunset sky with both stops, a day starting at 17:00 and running at 60 (a 24-minute day), four keys carrying the ambient intensity, the fog density and the sun\'s illuminance, and a sun in the hour form at latitude 30 on the root directional light. The core environment values the keys and the sky cover, meta.time_of_day, and the light\'s direction and intensity are the at-rest copies, the block evaluated at t = 0, written unrounded. A reader without the extension draws it at 17:00, at rest. Its outcomes pin the RFC\'s cases 6 (the keys, then the step) and 10 (the copies).',
      tags: ['conformance'],
      time_of_day: 17,
    },
    environment: {
      background_color: [0.85, 0.55, 0.35, 1],
      ambient_color: [1, 0.6, 0.3, 1],
      ambient_intensity: 400,
      fog_color: [0.8, 0.75, 0.7, 1],
      fog_density: 0.012,
      [EXT]: {
        sky: { preset: 'sunset', zenith_color: [0.25, 0.3, 0.6, 1], horizon_color: [0.85, 0.55, 0.35, 1] },
        time_of_day: { start_hour: 17, rate: 60 },
        keys: [
          { hour: 0, ambient_intensity: 50, fog_density: 0, sun_illuminance: 0 },
          { hour: 6, ambient_intensity: 200, fog_density: 0.02, sun_illuminance: 2000 },
          { hour: 12, ambient_intensity: 300, fog_density: 0, sun_illuminance: 10000 },
          { hour: 17, ambient_intensity: 400, fog_density: 0.012, sun_illuminance: 8000 },
        ],
      },
    },
    entities: [
      ground,
      { id: 12, name: 'sun', light: { light_type: 'directional', intensity: 8000, direction: [0.9659, -0.2241, -0.1294] },
        [EXT]: { sun: { latitude_deg: 30, declination_deg: 0, illuminance: 10000 } } },
    ],
    next_entity_id: 13,
  }),
  day: withCopies({
    version: 3,
    meta: {
      name: 'conformance-atmosphere-day',
      description: 'An equatorial day for ext-atmosphere (spec/extensions/atmosphere.md): a sun in the hour form at latitude 0 and declination 0 with illuminance 10000 and no keys, the day starting at midnight and running at 60, so the sun rises due east at 6 (t = 360), stands overhead at 12 (t = 720) and sets due west at 18. The at-rest copies are the world at midnight: the light\'s intensity 0, its direction straight up. Its outcomes pin the RFC\'s cases 1 (the equatorial day, held still), 2 (the two forms agree), 3 (a moving day and a seek), 4 (wrapping), 7 (a day that starts at night) and 8 (an edit to the rate); the variants arrive as committed ops in the outcomes, folded over this world.',
      tags: ['conformance'],
      time_of_day: 0,
    },
    environment: {
      background_color: [0.55, 0.7, 0.9, 1],
      ambient_color: [1, 1, 1, 1],
      ambient_intensity: 200,
      [EXT]: { time_of_day: { start_hour: 0, rate: 60 } },
    },
    entities: [
      ground,
      { id: 2, name: 'sun', light: { light_type: 'directional', intensity: 0, direction: [0, 1, 0] },
        [EXT]: { sun: { latitude_deg: 0, declination_deg: 0, illuminance: 10000 } } },
    ],
    next_entity_id: 3,
  }),
  keys: withCopies({
    version: 3,
    meta: {
      name: 'conformance-atmosphere-keys',
      description: 'Values by hour for ext-atmosphere (spec/extensions/atmosphere.md, "The keys", "The sky"): a sky with both stops and three keys on a day starting at midnight and running at 60 — fog_density carried by the keys at 6 and 18 only, horizon_color by the keys at 12 and 18, ambient_color by the key at 12 alone; ambient_intensity and fog_color carried by no key. The background, ambient colour and fog density are the at-rest copies at midnight. No sun. Its outcomes pin the RFC\'s cases 5 (keys) and 9 (the sky and the background); the variant with a background_color key beside the horizon stops arrives as a committed op in the outcomes, since an implementing authority would refuse it in a world.',
      tags: ['conformance'],
      time_of_day: 0,
    },
    environment: {
      background_color: [0.9, 0.8, 0.6, 1],
      ambient_color: [1, 1, 1, 1],
      ambient_intensity: 300,
      fog_color: [0.7, 0.72, 0.75, 1],
      fog_density: 0,
      [EXT]: {
        sky: { zenith_color: [0.2, 0.3, 0.7, 1], horizon_color: [0.9, 0.8, 0.6, 1] },
        time_of_day: { start_hour: 0, rate: 60 },
        keys: [
          { hour: 6, fog_density: 0 },
          { hour: 12, horizon_color: [0.8, 0.85, 0.95, 1], ambient_color: [0.9, 0.9, 1, 1] },
          { hour: 18, horizon_color: [0.95, 0.5, 0.3, 1], fog_density: 0.02 },
        ],
      },
    },
    entities: [
      ground,
      { id: 2, name: 'light', transform: { position: [0, 10, 0] },
        light: { light_type: 'directional', color: [1, 1, 1, 1], intensity: 10000, direction: [-0.4, -1, -0.35] } },
    ],
    next_entity_id: 3,
  }),
};

// ---- The plans ------------------------------------------------------------

const day = WORLDS.day, keysWorld = WORLDS.keys;
/** A SetEnvironment carrying the day world's whole environment with another day. */
const setDay = (start_hour, rate) => ({ SetEnvironment: { env: { ...structuredClone(day.environment), [EXT]: { time_of_day: { start_hour, rate } } } } });
/** A ModifyEntity carrying the day world's whole sun block. */
const setSun = (sun) => ({ ModifyEntity: { id: 2, patch: { [EXT]: { sun } } } });
const keysWithBackground = (() => {
  const env = structuredClone(keysWorld.environment);
  env[EXT].keys[0].background_color = [1, 0, 0, 1];
  return { SetEnvironment: { env } };
})();

const S = Math.SQRT1_2, C30 = Math.sqrt(3) / 2;
const KEYED = ['background_color', 'zenith_color', 'horizon_color', 'ambient_color', 'ambient_intensity', 'fog_color', 'fog_density'];

// Each assertion: the case, time_s, ops (optional), the fields asserted,
// and `expect`, the RFC's printed figures the generator checks its own
// numbers against before writing anything (four places, as printed).
const PLANS = [
  {
    file: 'conformance/outcomes/atmosphere.json',
    world: 'conformance/atmosphere.json',
    doc: WORLDS.sketch,
    comment: 'Outcome assertions for conformance/atmosphere.json, the ext-atmosphere sketch\'s world (spec/extensions/atmosphere.md, experimental; spec/rfcs/environment-state.md, "Conformance"). Case 6, the keys then the step: at hour 4 (time_s 660, start 17, rate 60) the keyed sun_illuminance is 1333.3 but the sun is 25.7 degrees below the horizon, so the brightness is 0; at hour 17 it is 8000 along the beam (0.9659, -0.2241, -0.1294). Case 10, the copies: at time_s 0 the world\'s own at-rest copies (meta.time_of_day as the hour, the light\'s direction and intensity as the sun, the core environment values) are the expected values, so a claiming reader\'s evaluation must equal them. The kind environment_at and the tolerance are defined in conformance/README.md. Generated by conformance/outcomes/generate-atmosphere.mjs.',
    assertions: [
      { case: 6, time_s: 660, fields: ['hour', 'sun.direction', 'sun.illuminance'], expect: { hour: 4, illuminance: 0, keyedLux: 1333.3333, altitude: -25.6589 } },
      { case: 6, time_s: 0, fields: ['hour', 'sun.direction', 'sun.illuminance'], expect: { hour: 17, illuminance: 8000, direction: [0.9659, -0.2241, -0.1294] } },
      { case: 10, time_s: 0, copies: true },
    ],
  },
  {
    file: 'conformance/outcomes/atmosphere-day.json',
    world: 'conformance/atmosphere-day.json',
    doc: day,
    comment: 'Outcome assertions for conformance/atmosphere-day.json, an equatorial day for ext-atmosphere (spec/extensions/atmosphere.md, experimental; spec/rfcs/environment-state.md, "Conformance"). Case 1, the day held still (ops: start H, rate 0): hour 6 the direction (-1, 0, 0) alone, on the horizon step; hours 3 and 5 the brightness 0; hour 7 the brightness 10000; hour 9 the beam (-0.7071, -0.7071, 0) at 10000; hour 12 (0, -1, 0). Case 2, the two forms agree: latitude 30 at hour 12 and a fixed sun at altitude 60, azimuth 180 both give (0, -0.8660, -0.5). Case 3, the day as authored (start 0, rate 60): time_s 1800 is hour 6, the direction alone; time_s 1980 is hour 9, the same sun as case 1\'s hour 9. Case 4, wrapping, the hour alone: 22/60 at 600 is 8, 1/-60 at 120 is 23, 3.3/-1.1 at 10800 is 0 on the circle. Case 7: the brightness 0 at time_s 0 and 10000 at 720 (hour 12). Case 8, an edit to the rate, the log of ops folded in order: start 6, rate 60 is hour 16 at 600; setting the rate to 0 gives 6, to 30 gives 11; start 16, rate 0 holds 16. The ops leave meta.time_of_day and the light\'s direction and intensity as authored, stale copies a claiming reader never reads. The kind environment_at, ops and the tolerance are defined in conformance/README.md. Generated by conformance/outcomes/generate-atmosphere.mjs.',
    assertions: [
      { case: 1, time_s: 0, ops: [setDay(6, 0)], fields: ['hour', 'sun.direction'], expect: { hour: 6, direction: [-1, 0, 0] } },
      { case: 1, time_s: 0, ops: [setDay(3, 0)], fields: ['sun.illuminance'], expect: { illuminance: 0 } },
      { case: 1, time_s: 0, ops: [setDay(5, 0)], fields: ['sun.illuminance'], expect: { illuminance: 0 } },
      { case: 1, time_s: 0, ops: [setDay(7, 0)], fields: ['sun.illuminance'], expect: { illuminance: 10000 } },
      { case: 1, time_s: 0, ops: [setDay(9, 0)], fields: ['hour', 'sun.direction', 'sun.illuminance'], expect: { hour: 9, direction: [-S, -S, 0], illuminance: 10000 } },
      { case: 1, time_s: 0, ops: [setDay(12, 0)], fields: ['hour', 'sun.direction', 'sun.illuminance'], expect: { hour: 12, direction: [0, -1, 0], illuminance: 10000 } },
      { case: 2, time_s: 0, ops: [setDay(12, 0), setSun({ latitude_deg: 30, declination_deg: 0, illuminance: 10000 })], fields: ['hour', 'sun.direction'], expect: { hour: 12, direction: [0, -C30, -0.5] } },
      { case: 2, time_s: 0, ops: [setDay(12, 0), setSun({ altitude_deg: 60, azimuth_deg: 180, illuminance: 10000 })], fields: ['sun.direction'], expect: { direction: [0, -C30, -0.5] } },
      { case: 3, time_s: 1800, fields: ['hour', 'sun.direction'], expect: { hour: 6, direction: [-1, 0, 0] } },
      { case: 3, time_s: 1980, fields: ['hour', 'sun.direction', 'sun.illuminance'], expect: { hour: 9, direction: [-S, -S, 0], illuminance: 10000 } },
      { case: 4, time_s: 600, ops: [setDay(22, 60)], fields: ['hour'], expect: { hour: 8 } },
      { case: 4, time_s: 120, ops: [setDay(1, -60)], fields: ['hour'], expect: { hour: 23 } },
      { case: 4, time_s: 10800, ops: [setDay(3.3, -1.1)], fields: ['hour'], expect: { hour: 0 } },
      { case: 7, time_s: 0, fields: ['hour', 'sun.illuminance'], expect: { hour: 0, illuminance: 0 } },
      { case: 7, time_s: 720, fields: ['hour', 'sun.illuminance'], expect: { hour: 12, illuminance: 10000 } },
      { case: 8, time_s: 600, ops: [setDay(6, 60)], fields: ['hour'], expect: { hour: 16 } },
      { case: 8, time_s: 600, ops: [setDay(6, 60), setDay(6, 0)], fields: ['hour'], expect: { hour: 6 } },
      { case: 8, time_s: 600, ops: [setDay(6, 60), setDay(6, 30)], fields: ['hour'], expect: { hour: 11 } },
      { case: 8, time_s: 600, ops: [setDay(6, 60), setDay(16, 0)], fields: ['hour'], expect: { hour: 16 } },
    ],
  },
  {
    file: 'conformance/outcomes/atmosphere-keys.json',
    world: 'conformance/atmosphere-keys.json',
    doc: keysWorld,
    comment: 'Outcome assertions for conformance/atmosphere-keys.json, values by hour for ext-atmosphere (spec/extensions/atmosphere.md, experimental; spec/rfcs/environment-state.md, "Conformance"); the day starts at midnight and runs at 60, so hour H is at time_s 60 H. Case 5, keys: fog_density, carried by the keys at 6 (0) and 18 (0.02) only, is 0.01 at hour 12, 0.01 at hour 0 across the wrap and 0.015 at 21; ambient_color, carried by one key, is that key\'s value at every hour; ambient_intensity and fog_color, carried by none, read their core values. Case 9, the sky and the background: with keys at 12 and 18 carrying horizon_color, the evaluated background is the keyed horizon_color at hours 12, 15 and 6 (across the wrap), and the zenith is the sky\'s; the last assertion\'s ops add a background_color to the key at 6, beside the horizon stops, and the background is unchanged: that key field is skipped. The variant arrives through ops because an implementing authority refuses it in a world; ops fold without intake, as a merge does. The kind environment_at, ops and the tolerance are defined in conformance/README.md. Generated by conformance/outcomes/generate-atmosphere.mjs.',
    assertions: [
      { case: 5, time_s: 720, fields: ['hour', 'fog_density', 'ambient_color', 'ambient_intensity', 'fog_color'], expect: { hour: 12, fog_density: 0.01, ambient_color: [0.9, 0.9, 1, 1], ambient_intensity: 300 } },
      { case: 5, time_s: 0, fields: ['hour', 'fog_density', 'ambient_color', 'ambient_intensity', 'fog_color'], expect: { hour: 0, fog_density: 0.01, ambient_color: [0.9, 0.9, 1, 1], ambient_intensity: 300 } },
      { case: 5, time_s: 1260, fields: ['hour', 'fog_density', 'ambient_color', 'ambient_intensity', 'fog_color'], expect: { hour: 21, fog_density: 0.015, ambient_color: [0.9, 0.9, 1, 1], ambient_intensity: 300 } },
      { case: 9, time_s: 720, fields: ['hour', 'background_color', 'horizon_color', 'zenith_color'], expect: { hour: 12, background_color: [0.8, 0.85, 0.95, 1] } },
      { case: 9, time_s: 900, fields: ['hour', 'background_color', 'horizon_color', 'zenith_color'], expect: { hour: 15, background_color: [0.875, 0.675, 0.625, 1] } },
      { case: 9, time_s: 360, fields: ['hour', 'background_color', 'horizon_color', 'zenith_color'], expect: { hour: 6, background_color: [0.85, 0.7333333333, 0.7333333333, 1] } },
      { case: 9, time_s: 360, ops: [keysWithBackground], fields: ['hour', 'background_color', 'horizon_color', 'zenith_color'], expect: { hour: 6, background_color: [0.85, 0.7333333333, 0.7333333333, 1] } },
    ],
  },
];

/** Hour, direction, illuminance and ambient_intensity, density, colour. */
const TOLERANCE = { hour: 5e-5, angle_degrees: 1e-3, intensity_relative: 1e-6, intensity_absolute: 1e-3, density: 1e-6, color: 1e-4 };

// ---- Comparison, as a runner compares ---------------------------------------

const circle = (a, b) => { const d = Math.abs(a - b) % 24; return Math.min(d, 24 - d); };
function angle(a, b) {
  const n = (v) => Math.hypot(...v);
  const c = a.reduce((s, x, i) => s + x * b[i], 0) / (n(a) * n(b));
  const cr = Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]) / (n(a) * n(b));
  return (Math.atan2(cr, c) * 180) / Math.PI;
}
const intensityOff = (got, want) => Math.abs(got - want) / Math.max(TOLERANCE.intensity_relative * Math.abs(want), TOLERANCE.intensity_absolute);
const colorOff = (a, b) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));

/** Each field's error as a fraction of its tolerance (≤ 1 passes). */
function errors(got, want) {
  const out = {};
  if (want.hour !== undefined) out.hour = circle(got.hour, want.hour) / TOLERANCE.hour;
  if (want.sun?.direction) out['sun.direction'] = angle(got.sun.direction, want.sun.direction) / TOLERANCE.angle_degrees;
  if (want.sun?.illuminance !== undefined) out['sun.illuminance'] = intensityOff(got.sun.illuminance, want.sun.illuminance);
  if (want.sun?.color) out['sun.color'] = colorOff(got.sun.color, want.sun.color) / TOLERANCE.color;
  if (want.ambient_intensity !== undefined) out.ambient_intensity = intensityOff(got.ambient_intensity, want.ambient_intensity);
  if (want.fog_density !== undefined) out.fog_density = Math.abs(got.fog_density - want.fog_density) / TOLERANCE.density;
  for (const f of ['background_color', 'zenith_color', 'horizon_color', 'ambient_color', 'fog_color']) {
    if (want[f]) out[f] = colorOff(got[f], want[f]) / TOLERANCE.color;
  }
  return out;
}

// ---- Writing --------------------------------------------------------------

/** One-line JSON with a space after every comma and colon outside strings. */
function spaced(x) {
  if (Array.isArray(x)) return `[${x.map(spaced).join(', ')}]`;
  if (x !== null && typeof x === 'object') return `{${Object.entries(x).map(([k, v]) => `${JSON.stringify(k)}: ${spaced(v)}`).join(', ')}}`;
  return JSON.stringify(x);
}

/** The body of one assertion, from the evaluator (or, for the copies, the world). */
function body(plan, a) {
  const world = fold(plan.doc, a.ops);
  const got = evaluate(world, a.time_s);
  const b = { time_s: a.time_s };
  if (a.ops) b.ops = a.ops;
  if (a.copies) {
    // Case 10: the world's own copies are the expected values; they must
    // equal the evaluation at t = 0 within the tolerance.
    const env = plan.doc.environment;
    const sun = plan.doc.entities.find((e) => e[EXT]?.sun);
    Object.assign(b, {
      hour: plan.doc.meta.time_of_day,
      sun: { direction: sun.light.direction, illuminance: sun.light.intensity },
      background_color: env.background_color,
      ambient_color: env.ambient_color,
      ambient_intensity: env.ambient_intensity,
      fog_color: env.fog_color,
      fog_density: env.fog_density,
    });
    for (const [f, e] of Object.entries(errors(got, b))) {
      if (!(e <= 1)) throw new Error(`${plan.world}: the copy ${f} is untrue at t = 0`);
    }
    return b;
  }
  for (const f of a.fields) {
    if (f === 'hour') b.hour = got.hour;
    else if (f.startsWith('sun.')) {
      const k = f.slice(4);
      b.sun ??= {};
      b.sun[k] = k === 'direction' ? tidy(got.sun.direction) : got.sun[k];
    } else if (KEYED.includes(f)) b[f] = got[f];
    else throw new Error(`unknown field ${f}`);
  }
  check(plan, a, got);
  return b;
}

/** The RFC's printed figures, and the step rule: no brightness near U = 0. */
function check(plan, a, got) {
  const at = `${plan.world} case ${a.case} at ${a.time_s}`;
  const near = (x, y, eps = 5e-5) => Math.abs(x - y) <= eps;
  const e = a.expect;
  if (e.hour !== undefined && !(circle(got.hour, e.hour) <= 1e-9)) throw new Error(`${at}: hour ${got.hour}, not ${e.hour}`);
  if (e.direction && !e.direction.every((x, i) => near(x, got.sun.direction[i]))) throw new Error(`${at}: beam ${got.sun.direction}`);
  if (e.illuminance !== undefined && got.sun.illuminance !== e.illuminance) throw new Error(`${at}: illuminance ${got.sun.illuminance}`);
  if (e.altitude !== undefined && !near((Math.asin(got.sun.U) * 180) / Math.PI, e.altitude, 1e-4)) throw new Error(`${at}: altitude`);
  if (e.keyedLux !== undefined) {
    const lux = keyed(plan.doc.environment[EXT].keys, 'sun_illuminance', got.hour);
    if (!near(lux, e.keyedLux, 1e-4)) throw new Error(`${at}: keyed sun_illuminance ${lux}`);
  }
  for (const f of KEYED) {
    if (e[f] === undefined) continue;
    const ok = Array.isArray(e[f]) ? e[f].every((x, i) => near(x, got[f][i], 1e-9)) : near(e[f], got[f], 1e-12);
    if (!ok) throw new Error(`${at}: ${f} ${got[f]}`);
  }
  if (a.fields.includes('sun.illuminance')) {
    // Off the step in double and in float32: the same side, by a margin.
    const world = fold(plan.doc, a.ops);
    const U64 = got.sun.U;
    r = Math.fround;
    const U32 = evaluate(world, a.time_s).sun.U;
    r = (x) => x;
    if (!(Math.abs(U64) >= 1e-3 && Math.abs(U32) >= 1e-3 && Math.sign(U64) === Math.sign(U32))) {
      throw new Error(`${at}: a brightness on the horizon step (U ${U64}, float32 ${U32})`);
    }
  }
}

function outcomeText(plan) {
  const lines = plan.assertions.map((a) => `    ${spaced({ environment_at: { case: a.case, ...body(plan, a) } })}`);
  return `{\n  "comment": ${JSON.stringify(plan.comment)},\n  "world": "${plan.world}",\n` +
    `  "tolerance": ${spaced(TOLERANCE)},\n` +
    `  "expect": [\n${lines.join(',\n')}\n  ]\n}\n`;
}

const worldText = (doc) => `${JSON.stringify(doc, null, 2)}\n`;

if (args.has('--f32')) {
  // Every assertion in float32 against the file's expected values: the
  // worst error a float32 pipeline makes, field by field, as a fraction
  // of the tolerance and in the field's own units.
  const worst = {};
  for (const plan of PLANS) {
    const doc = JSON.parse(worldText(plan.doc));
    const expected = JSON.parse(outcomeText(plan)).expect;
    for (const [i, a] of plan.assertions.entries()) {
      const want = expected[i].environment_at;
      r = Math.fround;
      const single = evaluate(fold(doc, want.ops), want.time_s);
      r = (x) => x;
      for (const [f, e] of Object.entries(errors(single, want))) {
        if (!worst[f] || e > worst[f].e) worst[f] = { e, where: `${plan.world} case ${a.case} at ${a.time_s}` };
      }
    }
  }
  let ok = true;
  for (const [f, { e, where }] of Object.entries(worst)) {
    console.log(`float32: ${f} worst ${e.toExponential(2)} of its tolerance (${where})`);
    if (e > 1) ok = false;
  }
  // The hour over a grid of days with |rate × t| ≤ 432 000 (120 day-hours).
  let hourWorst = 0, hourWhere = '';
  for (const s of [0, 0.1, 1, 3.3, 6, 11.7, 12, 17, 22, 23.9, 24]) {
    for (const rate of [-3600, -60, -1.1, -1, 0.5, 1, 1.1, 7, 30, 60, 61.3, 3600]) {
      for (let k = 0; k <= 4000; k++) {
        const t = ((k / 4000) * 432000) / Math.abs(rate) * (k % 7 === 3 ? 0.999913 : 1);
        const w = { environment: { [EXT]: { time_of_day: { start_hour: s, rate } } }, entities: [] };
        const a = evaluate(w, t).hour;
        r = Math.fround;
        const b = evaluate(w, t).hour;
        r = (x) => x;
        const e = circle(a, b);
        if (e > hourWorst) { hourWorst = e; hourWhere = `start ${s}, rate ${rate}, t ${t}`; }
      }
    }
  }
  console.log(`float32: the hour over |rate × t| ≤ 432 000, worst ${hourWorst.toExponential(2)} h (${hourWhere}), tolerance ${TOLERANCE.hour} h`);
  if (hourWorst > TOLERANCE.hour) ok = false;
  const eq = { environment: { [EXT]: { time_of_day: { start_hour: 6 } } },
    entities: [{ id: 1, light: {}, [EXT]: { sun: { latitude_deg: 0, illuminance: 1 } } }] };
  const u64 = evaluate(eq, 0).sun.U;
  r = Math.fround;
  const u32 = evaluate(eq, 0).sun.U;
  r = (x) => x;
  console.log(`U at hour 6 on the equator: ${u64.toExponential(2)} in double, ${u32.toExponential(2)} in float32`);
  process.exit(ok ? 0 : 1);
}

const files = [
  ['conformance/atmosphere.json', worldText(WORLDS.sketch)],
  ['conformance/atmosphere-day.json', worldText(WORLDS.day)],
  ['conformance/atmosphere-keys.json', worldText(WORLDS.keys)],
  ...PLANS.map((plan) => [plan.file, outcomeText(plan)]),
];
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
