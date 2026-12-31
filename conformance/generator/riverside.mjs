/**
 * `riverside`, version 1: the example generator of ext-generator
 * (spec/extensions/generator.md, "The example generator"). A pure
 * function from a seed, parameters and a small program to a made world,
 * written from the page's text with whole numbers only. `riverside.rs` is
 * the same generator as a WebAssembly module, `check.py` a third time in
 * Python; the three share no code and give the same bytes.
 */

const M64 = (1n << 64n) - 1n;
const MUL = 6364136223846793005n;

/** PCG32 as ext-npc pins it, with `initseq` a parameter (0 there). */
export function pcg32(seed, initseq) {
  const inc = ((BigInt(initseq) << 1n) | 1n) & M64;
  let state = (((inc + BigInt(seed)) & M64) * MUL + inc) & M64;
  return () => {
    const old = state;
    state = (old * MUL + inc) & M64;
    const x = Number((((old >> 18n) ^ old) >> 27n) & 0xffffffffn);
    const rot = Number(old >> 59n);
    return ((x >>> rot) | (x << ((32 - rot) & 31))) >>> 0;
  };
}

/** FNV-1a, 32 bits, over a name's ASCII bytes: each house's own stream. */
export function fnv1a(name) {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619) >>> 0;
  return h;
}

const within = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const LINES = {
  river: [["z", -5000, 5000], ["width", 100, 2000]],
  bridge: [["x", -3000, 3000]],
  houses: [["count", 1, 64], ["z", -5000, 5000], ["step", 500, 3000]],
};

function planOf(program) {
  if (typeof program !== "string") throw new Error("riverside needs a program");
  const plan = {};
  program.split("\n").forEach((line, i) => {
    if (line === "") return;
    const fail = (why) => { throw new Error(`line ${i + 1}: ${why}`); };
    const [word, ...numbers] = line.split(" ");
    const fields = Object.hasOwn(LINES, word) ? LINES[word] : fail("not a river, a bridge or houses");
    if (plan[word]) fail(`a second ${word}`);
    if (numbers.length !== fields.length || !numbers.every((n) => /^(0|-?[1-9][0-9]*)$/.test(n))) fail(`${word} takes ${fields.length} whole numbers`);
    plan[word] = Object.fromEntries(fields.map(([key, lo, hi], k) => {
      const v = Number(numbers[k]);
      return [key, within(v, lo, hi) ? v : fail(`${key} is ${lo} to ${hi}`)];
    }));
  });
  if (plan.bridge && !plan.river) throw new Error("a bridge needs a river");
  return plan;
}

/** One run: the made world. */
export function riverside({ seed, params = {}, program }) {
  if (!within(seed, 0, Number.MAX_SAFE_INTEGER)) throw new Error("seed is a whole number, 0 to 2^53-1");
  for (const key of Object.keys(params)) if (key !== "wind") throw new Error(`params/${key}: not a setting of riverside`);
  const wind = params.wind ?? 3;
  if (!within(wind, 0, 10)) throw new Error("params/wind is a whole number, 0 to 10");
  const { river, bridge, houses } = planOf(program);

  const entities = [];
  const add = (entity) => entities.push({ id: entities.length + 1, ...entity });
  add({ name: "air", audio: { kind: "ambient", source: { Wind: { speed: wind / 10, gustiness: 0.5 } }, volume: 0.4 } });
  if (river) {
    const id = add({
      name: "river", transform: { position: [0, 0.05, river.z / 100] },
      shape: { Cuboid: { x: 60, y: 0.1, z: river.width / 100 } }, material: { color: [0.2, 0.42, 0.5, 1], roughness: 0.2 },
    });
    add({ name: "river/water", parent: id, audio: { kind: "sfx", source: { Stream: { flow_rate: 0.6 } }, volume: 0.7, radius: (river.width + 1000) / 100 } });
  }
  if (bridge) {
    add({
      name: "bridge", transform: { position: [bridge.x / 100, 0.4, river.z / 100] },
      shape: { Cuboid: { x: 3, y: 0.3, z: (river.width + 200) / 100 } }, material: { color: [0.5, 0.42, 0.33, 1] },
    });
  }
  if (houses) {
    const first = -Math.floor(((houses.count - 1) * houses.step) / 2);
    const placed = [];
    for (let i = 1; i <= houses.count; i++) {
      const next = pcg32(seed, fnv1a(`house-${i}`));
      const draw = (lo, hi) => lo + Math.floor((next() * (hi - lo + 1)) / 4294967296);
      placed.push({ i, height: draw(250, 450), x: first + (i - 1) * houses.step + draw(-50, 50), z: houses.z + draw(-50, 50) });
    }
    let inn = null;
    if (bridge) for (const h of placed) if (inn === null || Math.abs(h.x - bridge.x) < Math.abs(inn.x - bridge.x)) inn = h;
    for (const h of placed) {
      const name = h === inn ? "inn" : `house-${h.i}`;
      const id = add({
        name, transform: { position: [h.x / 100, h.height / 200, h.z / 100] },
        shape: { Cuboid: { x: 4, y: h.height / 100, z: 4 } }, material: { color: [0.8, 0.76, 0.68, 1] },
      });
      add({
        name: `${name}/door`, parent: id, transform: { position: [0, (200 - h.height) / 200, 2.05] },
        shape: { Cuboid: { x: 0.9, y: 2, z: 0.1 } }, material: { color: [0.35, 0.22, 0.14, 1] },
      });
      if (h === inn) add({ name: "inn/hearth", parent: id, audio: { kind: "sfx", source: { Fire: { intensity: 0.5, crackle: 0.6 } }, volume: 0.5, radius: 8 } });
    }
  }
  return { version: 3, meta: { name: "riverside" }, entities };
}

/** What a host that has this generator can run, by name and version. */
export const GENERATORS = { riverside: { 1: riverside } };
