/**
 * ext-generator 0.1 (proposed), as its page states it: a run and its
 * digest, the module contract, placing a made world, finding what a hand
 * changed, and running again. Everything reaches the world through the JS
 * reference's own `ingest`, so a refusal here is the format's authority's.
 */
import { createHash } from "node:crypto";
import { canonicalJson, manifestText, toManifest } from "../../js/src/index.js";
import { ENTITY_REFS } from "../../js/src/entity-refs.mjs";
import { GENERATORS } from "./riverside.mjs";

export const KEY = "ext-generator";
const INPUTS = ["generator", "version", "module_sha256", "seed", "params", "program"];
const FIELDS = [...INPUTS, "prefix", "made", "made_sha256", "kept"];
const MAX_PROGRAM = 65536;
/** The scene-wide fields a made world may hold; the lists go by name. */
const SCENE = ["environment", "camera", "avatar", "soundtrack", "ambience", "tours"];
const BY_NAME = ["ambience", "tours"];
/** The entity fields a change is counted in member by member. */
const BY_MEMBER = ["transform", "material", "light", "audio"];
/** The ones an authority merges at intake; it replaces every other field. */
const MERGED = ["transform", "material", "light"];

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
/** Absent and null are one value, at any depth (spec/package.md, "Head-first"). */
function clean(v) {
  if (Array.isArray(v)) return v.map((x) => (x === undefined ? null : clean(x)));
  if (!plain(v)) return v ?? null;
  return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null && x !== undefined).map(([k, x]) => [k, clean(x)]));
}
const same = (a, b) => canonicalJson(clean(a)) === canonicalJson(clean(b));

// ---- a run ---------------------------------------------------------------

/** The digest of a made world: SHA-256 of its canonical text. */
export const digestOf = (made) => sha256(manifestText(made));
export const inputsOf = (record) => Object.fromEntries(INPUTS.filter((k) => record[k] !== undefined).map((k) => [k, record[k]]));

/** Run a module by the page's contract, in an instance of its own. */
export function runModule(bytes, { seed, params, program }) {
  const module = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(module).length > 0) throw new Error("the module imports something");
  const { memory, alloc, run } = new WebAssembly.Instance(module, {}).exports;
  const input = new TextEncoder().encode(canonicalJson({ seed, params, program }));
  const at = alloc(input.length) >>> 0;
  new Uint8Array(memory.buffer, at, input.length).set(input);
  const out = run(at, input.length) >>> 0;
  const [ok, length] = [0, 4].map((o) => new DataView(memory.buffer).getUint32(out + o, true));
  const text = new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(memory.buffer, out + 8, length));
  if (ok !== 1) throw new Error(text);
  const made = JSON.parse(text);
  if (manifestText(made) !== text) throw new Error("the module's text is not canonical");
  return made;
}

/**
 * Run a record's inputs: with the module it pins when the host holds the
 * bytes, else with a generator the host has.
 * @param host {{generators?: object, modules?: Map<string, Uint8Array>}}
 */
export function run(record, host = {}) {
  const { generators = GENERATORS, modules } = host;
  if (typeof record.program === "string" && Buffer.byteLength(record.program, "utf8") > MAX_PROGRAM) throw new Error("the program is over 65536 bytes");
  const bytes = record.module_sha256 && modules?.get(record.module_sha256);
  let made;
  if (bytes) {
    if (sha256(bytes) !== record.module_sha256) throw new Error("the module's bytes are not the ones the record pins");
    made = runModule(bytes, record);
  } else {
    const generator = generators[record.generator]?.[record.version];
    if (!generator) throw new Error(`no generator here is ${record.generator} ${record.version}`);
    made = generator(inputsOf(record));
  }
  const extra = Object.keys(made).filter((k) => !["version", "meta", "entities", ...SCENE].includes(k));
  if (extra.length > 0) throw new Error(`a made world holds no ${extra.join(", ")}`);
  if (typeof made.meta?.name !== "string" || made.meta.name === "" || Object.keys(made.meta).length !== 1) throw new Error("a made world's meta is a name and nothing else");
  const names = new Set();
  made.entities.forEach((e, i) => {
    if (e.id !== i + 1) throw new Error(`made entity ${i + 1} has the id ${e.id}`);
    if (names.has(e.name)) throw new Error(`two made entities are named ${e.name}`);
    names.add(e.name);
    if (e.parent !== undefined && !(e.parent < e.id)) throw new Error(`${e.name} comes before its parent`);
    if (e[KEY] !== undefined) throw new Error("a made world holds no record");
  });
  return made;
}

/** The check: does this host's run give the digest the record holds? */
export function check(record, host) {
  let made;
  try { made = run(record, host); } catch (e) { return { result: "not run", reason: e.message }; }
  return digestOf(made) === record.made_sha256 ? { result: "match", made } : { result: "differs", made };
}

/** The block read strictly, as an implementing authority reads it. */
export function validate(block) {
  const fail = (path, why) => { throw new Error(`/${KEY}${path}: ${why}`); };
  if (!plain(block)) fail("", "expected an object");
  for (const k of Object.keys(block)) if (!FIELDS.includes(k)) fail(`/${k}`, "unknown ext-generator field");
  if (typeof block.generator !== "string" || block.generator === "") fail("/generator", "a non-empty string is required");
  if (!Number.isSafeInteger(block.version) || block.version < 1) fail("/version", "an integer of at least 1 is required");
  if (!Number.isSafeInteger(block.seed) || block.seed < 0) fail("/seed", "an integer in 0..2^53-1 is required");
  if (block.params !== undefined && !plain(block.params)) fail("/params", "expected an object");
  for (const k of ["program", "prefix"]) if (block[k] !== undefined && typeof block[k] !== "string") fail(`/${k}`, "expected a string");
  if (Buffer.byteLength(block.program ?? "", "utf8") > MAX_PROGRAM) fail("/program", "over 65536 bytes");
  if (!Array.isArray(block.made)) fail("/made", "an array of entity ids is required");
  const seen = new Set();
  for (const k of ["made", "kept"]) {
    if (block[k] !== undefined && !Array.isArray(block[k])) fail(`/${k}`, "expected an array");
    (block[k] ?? []).forEach((id, i) => {
      if (id === null && k === "made") return;
      if (!Number.isSafeInteger(id) || id < 0) fail(`/${k}/${i}`, "expected an entity id");
      if (seen.has(id)) fail(`/${k}/${i}`, `entity ${id} is listed twice`);
      seen.add(id);
    });
  }
  for (const k of ["made_sha256", "module_sha256"]) {
    if ((k === "made_sha256" || block[k] !== undefined) && !/^[0-9a-f]{64}$/.test(block[k] ?? "")) fail(`/${k}`, "expected a digest");
  }
}

// ---- placing -------------------------------------------------------------

/** Every marked reference of `value`, in place, made id n → ids[n − 1], or
 *  → `root` where a hand removed the thing it names. */
function mapRefs(scope, value, ids, root) {
  const walk = (node, path) => {
    if (node === null || typeof node !== "object") return;
    const [key, ...rest] = path;
    for (const k of key === "*" ? node.keys?.() ?? [] : key in node ? [key] : []) {
      if (rest.length > 0) walk(node[k], rest);
      else if (typeof node[k] === "number") node[k] = ids[node[k] - 1] ?? root;
    }
  };
  for (const ref of ENTITY_REFS) if (ref.scope === scope) walk(value, ref.path);
  return value;
}

/** One made entity as it stands once placed, before any collision suffix. */
function placed(entity, ids, root, prefix) {
  const out = mapRefs("entity", structuredClone(entity), ids, root);
  out.id = ids[entity.id - 1];
  out.name = `${prefix}${entity.name}`;
  if (entity.parent === undefined) out.parent = root;
  return out;
}
const placedScene = (made, ids, root) => Object.fromEntries(SCENE.filter((f) => made[f] !== undefined)
  .map((f) => [f, f === "avatar" ? mapRefs("avatar", structuredClone(made[f]), ids, root) : made[f]]));

/** The merge rule's suffix, where a name is taken (spec/session.md). */
function withFreeName(entity, taken) {
  if (taken.has(entity.name)) {
    let n = 2;
    while (taken.has(`${entity.name}-${n}`)) n++;
    entity.name = `${entity.name}-${n}`;
  }
  taken.add(entity.name);
  return entity;
}
const named = (held, made) => held === made || (held.startsWith(`${made}-`) && /^([2-9]|[1-9][0-9]+)$/.test(held.slice(made.length + 1)));

/** The merge patch that leaves `want` and nothing else: an authority merges
 *  an object into what stands, so a member that must go is a null. */
function whole(now, want) {
  if (!plain(now) || !plain(want)) return want;
  const out = Object.fromEntries(Object.keys(now).filter((k) => !(k in want)).map((k) => [k, null]));
  for (const [k, v] of Object.entries(want)) out[k] = whole(now[k], v);
  return out;
}
function sceneOps(want, state) {
  const now = toManifest(state);
  const patch = Object.fromEntries(Object.entries(want).filter(([f, v]) => !same(v, now[f])).map(([f, v]) => [f, whole(now[f], v)]));
  return Object.keys(patch).length === 0 ? [] : [{ ModifyWorld: { patch } }];
}

/** A first run, as one batch. The author gives the ids, from the world's next. */
export function firstRun(state, rootEntity, inputs, { prefix = "", host } = {}) {
  const made = run(inputs, host);
  let next = toManifest(state).next_entity_id;
  const root = next++;
  const ids = made.entities.map(() => next++);
  const record = { ...inputs, ...(prefix ? { prefix } : {}), made: ids, made_sha256: digestOf(made) };
  validate(record);
  const taken = new Set([...state.names, rootEntity.name]);
  return [
    { SpawnEntity: { entity: { ...rootEntity, id: root, [KEY]: record } } },
    ...made.entities.map((e) => ({ SpawnEntity: { entity: withFreeName(placed(e, ids, root, prefix), taken) } })),
    ...sceneOps(placedScene(made, ids, root), state),
  ];
}

// ---- what a hand changed, and running again ------------------------------

/** The hand's change to a thing: the units in which what stands differs from
 *  what was made. A unit is a field, or a member of a BY_MEMBER field. */
function changes(was, now, members = BY_MEMBER) {
  const out = [];
  for (const k of new Set([...Object.keys(was), ...Object.keys(now)])) {
    if (k === "id" || k === "name" || same(was[k], now[k])) continue;
    if (members.includes(k) && plain(was[k]) && plain(now[k])) {
      for (const m of new Set([...Object.keys(was[k]), ...Object.keys(now[k])])) if (!same(was[k][m], now[k][m])) out.push([k, m]);
    } else out.push([k]);
  }
  return out;
}
const unit = (v, [k, m]) => (m === undefined ? v[k] : plain(v[k]) ? v[k][m] : undefined);

/** The new made thing with the hand's change on top, and where both changed. */
function rebase(was, want, now, members) {
  const out = structuredClone(want), both = [];
  for (const path of changes(was, now, members)) {
    const mine = unit(now, path), theirs = unit(want, path);
    if (!same(theirs, unit(was, path)) && !same(theirs, mine)) both.push(path.join("/"));
    const [k, m] = path;
    const holder = m === undefined ? out : (out[k] = plain(out[k]) ? out[k] : {});
    if (mine === undefined || mine === null) delete holder[m ?? k]; else holder[m ?? k] = structuredClone(mine);
  }
  return { value: out, both };
}

/** The state of every made thing against a fresh run. */
export function compare(state, rootId, record, made) {
  return made.entities.map((e, i) => {
    const now = record.made[i] === null ? undefined : state.byId.get(record.made[i]);
    if (!now) return { name: e.name, id: record.made[i], state: "removed", changed: [] };
    const was = placed(e, record.made, rootId, record.prefix ?? "");
    const changed = changes(was, now).map((p) => p.join("/"));
    if (!named(now.name, was.name)) changed.push("name");
    return { name: e.name, id: now.id, state: changed.length > 0 ? "edited" : "untouched", changed };
  });
}

/**
 * Run again: the one batch that takes a part from its record's run to
 * `inputs`'s, with every edit kept, and the notes its receipt carries
 * (spec/extensions/generator.md, "Running it again").
 */
export function runAgain(state, rootId, inputs, { host } = {}) {
  const record = state.byId.get(rootId)[KEY], prefix = record.prefix ?? "";
  const before = check(record, host);
  if (before.result !== "match") throw new Error(`the recorded run does not come back: ${before.reason ?? before.result}`);
  const old = before.made, made = run(inputs, host), notes = [];
  const at = new Map(compare(state, rootId, record, old).map((x, i) => [x.name, { ...x, i }]));

  // The id of each thing in the new run: its own; an orphan's, taken back;
  // null where a hand removed it, or what it sat under; else a fresh one. A
  // thing that stands and has lost its new place that way stays where it is.
  const orphans = (record.kept ?? []).filter((id) => state.byId.has(id));
  let next = toManifest(state).next_entity_id;
  const ids = [], back = new Set(), stays = new Set();
  for (const e of made.entities) {
    const was = at.get(e.name);
    if (was && was.state !== "removed" && e.parent !== undefined && ids[e.parent - 1] === null) stays.add(was.id);
    const orphan = was ? undefined : orphans.find((id) => !back.has(id) && named(state.byId.get(id).name, prefix + e.name));
    if (was) ids.push(was.state === "removed" ? null : was.id);
    else if (orphan !== undefined) { back.add(orphan); ids.push(orphan); }
    else ids.push(e.parent !== undefined && ids[e.parent - 1] === null ? null : next++);
  }

  // Held: edited, or with something below it that is edited, that this run did
  // not make, or that stays where it is. A held thing is never deleted.
  const untouched = new Set([...at.values()].filter((x) => x.state === "untouched").map((x) => x.id));
  const held = new Set([...at.values()].filter((x) => x.state === "edited").map((x) => x.id));
  for (const e of state.entities) {
    if (untouched.has(e.id) && !stays.has(e.id)) continue;
    for (let p = e.parent; p !== undefined && p !== null && p !== rootId && !held.has(p); p = state.byId.get(p)?.parent) held.add(p);
  }

  // What each thing is under as the batch goes on, in the made world's order.
  const above = new Map(state.entities.map((e) => [e.id, e.parent]));
  const isUnder = (id, top) => { for (let p = id; p !== undefined && p !== null; p = above.get(p)) if (p === top) return true; return false; };
  const spawn = [], modify = [], remove = [], taken = new Set(state.names);
  made.entities.forEach((e, j) => { if (ids[j] !== null && !state.byId.has(ids[j])) above.set(ids[j], placed(e, ids, rootId, prefix).parent); });
  made.entities.forEach((e, j) => {
    const id = ids[j], was = at.get(e.name);
    if (id === null) { if (was) notes.push(`${prefix}${e.name}: removed by hand, not made again`); return; }
    if (back.has(id)) { notes.push(`${state.byId.get(id).name}: made again, and left as it stands`); return; }
    const want = placed(e, ids, rootId, prefix);
    if (!was) { spawn.push({ SpawnEntity: { entity: withFreeName(want, taken) } }); return; }
    const now = state.byId.get(id), base = placed(old.entities[was.i], record.made, rootId, prefix);
    if (stays.has(id) || (same(now.parent, base.parent) && isUnder(want.parent, id))) {
      if (!same([want.parent, want.transform], [now.parent, now.transform])) notes.push(`${now.name}: left where it is; its new place ${stays.has(id) ? "was removed by hand" : "is under itself"}`);
      for (const k of ["parent", "transform"]) if (now[k] === undefined) delete want[k]; else want[k] = now[k];
    }
    const { value, both } = rebase(base, want, now);
    above.set(id, value.parent);
    for (const path of both) notes.push(`${now.name}: ${path} was changed by hand and by the run; the hand's stays`);
    const patch = {};
    for (const k of new Set([...Object.keys(value), ...Object.keys(now)])) {
      if (k !== "id" && k !== "name" && !same(value[k], now[k])) patch[k] = value[k] === undefined ? null : MERGED.includes(k) ? whole(now[k], value[k]) : value[k];
    }
    if (Object.keys(patch).length > 0) modify.push({ ModifyEntity: { id, patch } });
  });

  // An orphan is held and no longer made. It stays whole: what the old run
  // put under it, and the new one doesn't make, stays with it. Everything else
  // no longer made goes.
  const kept = orphans.filter((id) => !back.has(id)), orphaned = new Set();
  const makes = new Set(made.entities.map((e) => e.name));
  for (const x of at.values()) {                                            // parents come first
    if (makes.has(x.name) || x.state === "removed") continue;
    if (!held.has(x.id) && !orphaned.has(state.byId.get(x.id).parent)) { remove.unshift({ DeleteEntity: { id: x.id } }); continue; }
    orphaned.add(x.id);
    kept.push(x.id);
    if (held.has(x.id)) notes.push(`${state.byId.get(x.id).name}: no longer made; ${x.state === "edited" ? "changed by hand" : "something under it stays"}, so it stays`);
  }

  const record2 = {
    ...inputsOf(inputs), ...(prefix ? { prefix } : {}), made: ids, made_sha256: digestOf(made), ...(kept.length > 0 ? { kept } : {}),
  };
  validate(record2);
  return {
    notes,
    ops: [...spawn, ...modify, ...remove, ...sceneAgain(old, record.made, made, ids, rootId, state, notes),
      { ModifyEntity: { id: rootId, patch: { [KEY]: record2 } } }],
  };
}

/** The scene-wide fields, by the same rule; the lists' elements by name. */
function sceneAgain(old, oldIds, made, ids, root, state, notes) {
  const was = placedScene(old, oldIds, root), want = placedScene(made, ids, root), now = toManifest(state), out = {};
  if (Object.keys(want).length > 0 && Object.keys(was).length > 0 && now.meta.name === old.meta.name) out.meta = { ...now.meta, name: made.meta.name };
  for (const f of SCENE) {
    if (was[f] === undefined && want[f] === undefined) continue;
    if (!BY_NAME.includes(f)) {
      if (same(now[f], was[f])) { out[f] = want[f] ?? null; continue; }
      if (want[f] === undefined) { notes.push(`${f}: no longer made; changed by hand, so it stays`); continue; }
      const { value, both } = rebase({ v: was[f] ?? {} }, { v: want[f] }, { v: now[f] ?? {} }, ["v"]);
      for (const p of both) notes.push(`${f}/${p.slice(2)} was changed by hand and by the run; the hand's stays`);
      out[f] = value.v;
      continue;
    }
    const find = (list, name) => (list ?? []).find((x) => x.name === name);
    const list = [];
    for (const x of now[f] ?? []) {
      const o = find(was[f], x.name), n = find(want[f], x.name);
      if (!o) { list.push(x); continue; }                                  // a hand's own
      if (!n) { if (!same(o, x)) { list.push(x); notes.push(`${f}/${x.name}: no longer made; changed by hand, so it stays`); } continue; }
      const { value, both } = rebase({ v: o }, { v: n }, { v: x }, ["v"]);
      for (const p of both) notes.push(`${f}/${x.name}/${p.slice(2)} was changed by hand and by the run; the hand's stays`);
      list.push(value.v);
    }
    for (const n of want[f] ?? []) if (!find(now[f], n.name) && !find(was[f], n.name)) list.push(n);
    out[f] = list;
  }
  return sceneOps(out, state);
}
