// The Open World Format reference fold.
//
// Pure JavaScript, no dependencies, no engine. It parses a world document
// (manifest.json) and folds a session log (ops.jsonl) over it, applying
// the same rules the specification states: only edits change the
// document, history kinds fold to nothing, ops are recognized by shape
// (edits first), and a batch applies all-or-nothing.
//
// The types below speak the schema's language (schema/world.schema.json
// `$defs`): JSDoc, checked and emitted as .d.ts by `npm run build:types`.
//
// Spec: https://openworldformat.org  ·  schema version 3

// This file is the Node-side fold: the package requires Node ≥ 20, and
// entry identity needs exactly one Node API — node:crypto's sha256.
// render.js is the browser-facing entry and pulls nothing from here at
// runtime (its imports of these types are JSDoc-only, erased at build).
import { createHash } from "node:crypto";
import { ENTITY_REFS } from "./entity-refs.mjs";
// The ext-atmosphere evaluator, for the implementing authority's copy
// warnings; atmosphere.js imports nothing from here at runtime (its
// imports of these types are JSDoc-only), so there is no cycle.
import { environmentAt } from "./atmosphere.js";

/** The manifest schema version this fold reads. */
export const SUPPORTED_SCHEMA_VERSION = 3;

/** The package format version this fold reads: 2, head-first —
 *  `manifest.json` is the world at the tip of `main`, the base lives in
 *  `snapshots/base.json` (spec/package.md). */
export const SUPPORTED_FORMAT_VERSION = 2;

/** Where a head-first package keeps the state its log folds from. */
export const BASE_SNAPSHOT = "snapshots/base.json";

/**
 * The entity id ceiling: 2^53 − 1, the largest integer every IEEE-754
 * double holds exactly — ids MUST stay at or below it so an id never
 * differs between languages (or between writer and reader).
 */
export const MAX_ENTITY_ID = 9007199254740991;

/**
 * The extensions the registry (spec/extensions/registry.json) names, at
 * either level: `proposed` (a spec page) or `experimental` (the page, a
 * reference implementation, conformance cases). Strict mode admits
 * `ext-*` keys on these names and no others; the runtime folds any
 * `ext-*` it knows or not — must-ignore (spec/profiles.md).
 */
export const REGISTERED_EXTENSIONS = [
  "ext-physics",
  "ext-strict-determinism",
  "ext-visibility",
  "ext-cinematography",
  "ext-provenance",
  "ext-h3",
  "ext-game",
  "ext-npc",
  "ext-about",
  "ext-atmosphere",
  "ext-crowd",
  "ext-cast",
];

// ---------------------------------------------------------------------------
// Entity-reference fields (schema/entity-refs.json, spec/world.md
// "Identity") — name binding, merge rewriting and validation read this
// one list instead of hand-written ones.
// ---------------------------------------------------------------------------

/** The marked refs of one scope (and optionally one kind).
 *  @param {string} scope @param {string} [kind]
 *  @returns {{scope: string, path: string[], kind: string}[]} */
function refsOf(scope, kind) {
  return ENTITY_REFS.filter((r) => r.scope === scope && (kind === undefined || r.kind === kind));
}

/** Walk a marked path, calling `fn(current, set)` at the leaf; `*`
 *  walks every array element. Missing keys walk to nothing.
 *  @param {any} node @param {string[]} path @param {number} i
 *  @param {(current: any, set: (v: any) => void) => void} fn */
function walkRefPath(node, path, i, fn) {
  if (node === null || typeof node !== "object") return;
  const key = path[i];
  const last = i === path.length - 1;
  if (key === "*") {
    if (!Array.isArray(node)) return;
    node.forEach((element, j) => {
      if (last) fn(element, (v) => { node[j] = v; });
      else walkRefPath(element, path, i + 1, fn);
    });
    return;
  }
  if (!(key in node)) return;
  if (last) fn(node[key], (v) => { node[key] = v; });
  else walkRefPath(node[key], path, i + 1, fn);
}

/** Every marked entity-reference field of `value` — an entity or patch
 *  ("entity"), the manifest's avatar ("avatar"), one creation
 *  ("creation") — calling `fn(current, set)` on each, in place.
 *  @param {string} scope @param {any} value
 *  @param {(current: any, set: (v: any) => void) => void} fn */
function eachRef(scope, value, fn) {
  if (value === null || typeof value !== "object") return;
  for (const ref of refsOf(scope)) walkRefPath(value, ref.path, 0, fn);
}

// ---------------------------------------------------------------------------
// Document types (the schema's $defs, as far as the fold reads them)
// ---------------------------------------------------------------------------

/** A 3-component vector, as the format serializes it: [x, y, z]. */
/** @typedef {[number, number, number]} Vec3 */

/** Transform in world space (or parent-relative if parented). */
/**
 * @typedef {Record<string, unknown> & {
 *   position?: Vec3, rotation_degrees?: Vec3, scale?: Vec3, visible?: boolean
 * }} WorldTransform
 */

/** A parametric primitive, externally tagged: {Sphere: {radius}}, {Cuboid: {x, y, z}}, ... */
/** @typedef {Record<string, Record<string, number>>} Shape */

/**
 * One entity: component slots are all optional — an entity is what it
 * declares. Any `ext-*` key rides along untouched (the extension fields
 * the fold carries, per must-ignore).
 * @typedef {Record<string, unknown> & {
 *   id: number, name: string, parent?: number|null,
 *   transform?: WorldTransform, chunk?: [number, number],
 *   shape?: Shape, material?: any, light?: any, audio?: any, mesh_asset?: any,
 *   behaviors?: any[], modulations?: any[], triggers?: any[],
 *   instance_of?: any, creation_id?: number
 * }} WorldEntity
 */

/** World metadata. Lineage (prompt, model, biome…) is not core: it rides
 *  in `meta["ext-provenance"]` — spec/extensions/provenance.md. */
/** @typedef {Record<string, unknown> & {name?: string}} WorldMeta */

/** Environment settings (background, ambient light, fog). */
/**
 * @typedef {Record<string, unknown> & {
 *   background_color?: Vec3, fog_color?: Vec3, fog_density?: number,
 *   ambient_color?: Vec3, ambient_intensity?: number
 * }} EnvironmentDef
 */

/** Camera definition. */
/**
 * @typedef {Record<string, unknown> & {
 *   position?: Vec3, look_at?: Vec3, fov_degrees?: number
 * }} CameraDef
 */

/** Top-level world manifest — everything needed to save/load a world. */
/**
 * @typedef {Record<string, unknown> & {
 *   version: number, meta?: WorldMeta, entities: WorldEntity[],
 *   environment?: EnvironmentDef|null, camera?: CameraDef|null, ambience?: any[],
 *   creations?: any[], next_entity_id?: number,
 *   avatar?: any, soundtrack?: any, tours?: any[]
 * }} WorldManifest
 */

/** One parsed ops.jsonl line: an entry, its ops classified on parse. */
/**
 * @typedef {object} LogEntry
 * @property {number} revision
 * @property {unknown} [author]
 * @property {number} [timestamp_ms]
 * @property {any[]} ops
 * @property {string} [id]
 * @property {string|null} [parent]
 * @property {string} [message] what the author says the batch is for —
 *   part of the entry's identity, folds to nothing
 * @property {ClassifiedOp[]} [classified]
 */

/** One op, recognized by shape — the compatibility rule, executable. */
/**
 * @typedef {{kind: "edit", edit: string, value: any}} ClassifiedEdit
 * @typedef {{kind: "tool"|"input"|"state"|"clock"|"merge", value: any}} ClassifiedHistory
 * @typedef {{kind: "extension", name: string, value: any}} ClassifiedExtension
 * @typedef {{kind: "unknown"}} ClassifiedUnknown
 * @typedef {ClassifiedEdit|ClassifiedHistory|ClassifiedExtension|ClassifiedUnknown} ClassifiedOp
 */

/** An entry with identity resolved: an id and a parent, always. */
/** @typedef {LogEntry & {id: string, parent: string|null}} IdentifiedEntry */

/**
 * The document at a point in the log — what foldLog and foldPath return.
 * `byId` and `names` are the fold's internal indexes (rebuilt as it goes);
 * `path` is set by foldPath only: the entry ids that were folded.
 *
 * @typedef {object} FoldState
 * @property {string} name the world's name (manifest meta)
 * @property {WorldEntity[]} entities base plus every applied edit
 * @property {EnvironmentDef|null} environment
 * @property {CameraDef|null} camera
 * @property {any[]} ambience
 * @property {WorldScene} scene the rest of the manifest — so the fold's
 *   state is always a whole manifest (see toManifest)
 * @property {Map<string, any>} audioEmitters
 * @property {number} appliedEdits
 * @property {Map<number, WorldEntity>} byId
 * @property {Set<string>} names
 * @property {Map<string, number>} nameToId names → ids: the ingestion-time binding index
 * @property {string[]} [path]
 */

/**
 * The manifest fields a fold carries besides entities, environment,
 * camera and ambience. `next_entity_id` only grows: ids are never reused.
 * @typedef {object} WorldScene
 * @property {number} version
 * @property {WorldMeta|undefined} meta
 * @property {any} [avatar]
 * @property {any[]} tours
 * @property {any} [soundtrack]
 * @property {any[]} creations
 * @property {number} next_entity_id
 */

/** A declared state field (schema/state.schema.json). */
/**
 * @typedef {object} StateField
 * @property {"int"|"float"|"bool"|"string"|"map"|"list"|"json"} type
 * @property {any} [initial]
 */

/** The typed state document (state.json). */
/**
 * @typedef {object} StateDocument
 * @property {number} format_version
 * @property {Record<string, StateField>} fields
 */

/** Any JSON value — what canonicalJson walks. */
/**
 * @typedef {null|boolean|number|string|any[]|Record<string, any>} JsonValue
 */

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

/**
 * Parse and sanity-check a world document.
 *
 * Non-strict (the default, and the runtime rule — spec/profiles.md
 * "the must-ignore rule"): unknown keys ride along; the fold carries
 * what it doesn't know.
 *
 * Strict (`{strict: true}`, or a plain `true` — for authoring tools
 * and validators, spec/profiles.md "Strict Mode for Authoring"): keys
 * outside the core schema and outside registered `ext-*` extensions
 * throw instead. The manifest admits `version, meta, entities,
 * environment, camera, avatar, tours, soundtrack, creations,
 * next_entity_id` (the v2 multi-file keys `layout_file/region_files/
 * behavior_files/audio_files/avatar_file` are gone — v3 is one file);
 * `meta` admits its nine core keys (the legacy lineage keys moved to
 * `meta["ext-provenance"]`); entities admit their sixteen.
 *
 * @param {string} json the manifest's JSON text
 * @param {{strict?: boolean}|boolean} [opts] strict mode, off by default
 * @returns {WorldManifest} the manifest
 * @throws when the text isn't JSON, the schema version isn't supported,
 *   or (strict) a key is neither core nor a registered extension
 */
export function parseManifest(json, opts) {
  const manifest = JSON.parse(json);
  if (typeof manifest.version !== "number") {
    throw new Error("manifest has no schema version — refusing to guess");
  }
  if (manifest.version > SUPPORTED_SCHEMA_VERSION) {
    throw new Error(
      `manifest schema version ${manifest.version} is newer than this reader (${SUPPORTED_SCHEMA_VERSION}); ` +
        "a newer reader must read it — see the versioning policy",
    );
  }
  if (!Array.isArray(manifest.entities)) {
    throw new Error("manifest has no entities array");
  }
  if (strictMode(opts)) {
    checkStrictKeys("manifest", manifest, MANIFEST_KEYS);
    if (manifest.meta && typeof manifest.meta === "object") {
      checkStrictKeys("meta", manifest.meta, META_KEYS);
    }
    for (const entity of manifest.entities) {
      if (entity && typeof entity === "object") {
        checkStrictKeys("entity", entity, ENTITY_KEYS);
      }
    }
  }
  return manifest;
}

const EDIT_KEYS = new Set([
  "SpawnEntity",
  "DeleteEntity",
  "ModifyEntity",
  "SetEnvironment",
  "SetCamera",
  "SetAmbience",
  "SpawnAudioEmitter",
  "RemoveAudioEmitter",
  "ModifyWorld",
  "Batch",
]);

/** The history kinds, by shape: each serialized as its own lowercase field. */
const HISTORY_KINDS = new Set(["tool", "input", "state", "clock", "merge"]);

/**
 * The shape collision rule as a predicate (spec/session.md
 * "Compatibility"): edits MUST be PascalCase, history kinds MUST be
 * lowercase — the two namespaces can never collide, and a kind yet to
 * be named is recognizable as one or the other by its case alone. The
 * serializer's guard; classification itself is unchanged (edits first,
 * unknown stays unknown).
 * @param {string} kind
 * @returns {boolean}
 */
export function opKindShapeOk(kind) {
  return (EDIT_KEYS.has(kind) && /^[A-Z]/.test(kind)) ||
    (HISTORY_KINDS.has(kind) && /^[a-z]/.test(kind));
}

// Strict mode's key sets (spec/profiles.md): the core schema's own
// keys per scope, with registered `ext-*` admitted alongside.
const MANIFEST_KEYS = new Set([
  "version", "meta", "entities", "environment", "camera", "avatar",
  "ambience", "tours", "soundtrack", "creations", "next_entity_id",
]);
const META_KEYS = new Set([
  "name", "description", "time_of_day", "tags", "source",
  "variation_group", "variation", "style_ref", "compliance",
]);
const ENTITY_KEYS = new Set([
  "id", "name", "parent", "transform", "chunk", "shape", "material",
  "light", "audio", "behaviors", "modulations", "triggers", "mesh_asset",
  "instance_of", "creation_id",
]);
/** The v2 multi-file layout: gone in v3, one manifest since. */
const V2_FILE_KEYS = new Set([
  "layout_file", "region_files", "behavior_files", "audio_files", "avatar_file",
]);
/** Lineage keys that moved out of core meta into the provenance extension. */
const LEGACY_META_KEYS = new Set([
  "prompt", "model", "generation_duration_ms", "biome", "semantic_category",
]);

/** Strict mode from an options object or a plain boolean — the old
 *  signature still works.
 *  @param {{strict?: boolean}|boolean} [opts]
 *  @returns {boolean} */
function strictMode(opts) {
  return typeof opts === "boolean" ? opts : opts?.strict === true;
}

/** One strict key check: allowed, or a registered `ext-*`, or a refusal
 *  that names the key and says where it went (if anywhere).
 *  @param {string} scope "manifest" | "meta" | "entity"
 *  @param {Record<string, any>} object
 *  @param {Set<string>} allowed */
function checkStrictKeys(scope, object, allowed) {
  for (const key of Object.keys(object)) {
    if (allowed.has(key)) continue;
    if (key.startsWith("ext-")) {
      if (!REGISTERED_EXTENSIONS.includes(key)) {
        throw new Error(
          `${scope} key '${key}' is an unregistered extension — ` +
            "the registry is spec/extensions/registry.json",
        );
      }
      continue;
    }
    if (V2_FILE_KEYS.has(key)) {
      throw new Error(
        `${scope} key '${key}' is the v2 multi-file layout, gone in schema v3 — fold it into the manifest`,
      );
    }
    if (scope === "meta" && LEGACY_META_KEYS.has(key)) {
      throw new Error(
        `meta.${key} is lineage, not core metadata — it lives in meta["ext-provenance"] (spec/extensions/provenance.md)`,
      );
    }
    throw new Error(
      `${scope} key '${key}' is not in the schema — strict mode refuses it (must-ignore is the runtime rule)`,
    );
  }
}

/**
 * Classify one op by its shape, edits first — the compatibility rule: a
 * log written before the history kinds existed parses as edits, and an
 * edit serializes today exactly as it always did. Extension ops
 * (`ext-*`, single key, object value) are recognized as a kind of their
 * own and, like every history kind, fold to nothing for the document.
 * @param {Record<string, any>} op
 * @returns {ClassifiedOp}
 */
export function classifyOp(op) {
  if (op === null || typeof op !== "object" || Array.isArray(op)) {
    return { kind: "unknown" };
  }
  const keys = Object.keys(op);
  if (keys.length === 1 && EDIT_KEYS.has(keys[0])) {
    return { kind: "edit", edit: keys[0], value: op[keys[0]] };
  }
  if (typeof op.tool === "string" && "args" in op) return { kind: "tool", value: op };
  if (op.input && typeof op.input.actor === "string") return { kind: "input", value: op.input };
  if (op.state && typeof op.state === "object") return { kind: "state", value: op.state };
  if (op.clock && typeof op.clock === "object") return { kind: "clock", value: op.clock };
  if (op.merge && typeof op.merge === "object") return { kind: "merge", value: op.merge };
  if (keys.length === 1 && /^ext-[a-z0-9-]+$/.test(keys[0]) &&
      op[keys[0]] !== null && typeof op[keys[0]] === "object") {
    return { kind: "extension", name: keys[0], value: op[keys[0]] };
  }
  return { kind: "unknown" };
}

/**
 * Parse one log line into an entry with classified ops. Unreadable lines
 * are the writer's crash, not the reader's — the caller decides whether
 * to skip (the spec says skip the last one, count the rest). Strict mode
 * (spec/profiles.md) refuses ops no shape recognizes and extension ops
 * the registry has no entry for; non-strict classifies them as `unknown`
 * and `extension` exactly as ever.
 * @param {string} line one line of ops.jsonl
 * @param {{strict?: boolean}|boolean} [opts] strict mode, off by default
 * @returns {LogEntry}
 */
export function parseLogLine(line, opts) {
  const entry = JSON.parse(line);
  if (typeof entry.revision !== "number" || !Array.isArray(entry.ops)) {
    throw new Error("log entry needs a revision and an ops array");
  }
  const classified = entry.ops.map(classifyOp);
  if (strictMode(opts)) {
    for (const c of classified) {
      if (c.kind === "unknown") {
        throw new Error(
          "strict mode refuses an op no shape recognizes — must-ignore is the runtime rule",
        );
      }
      if (c.kind === "extension" && !REGISTERED_EXTENSIONS.includes(c.name)) {
        throw new Error(
          `op '${c.name}' is an unregistered extension — ` +
            "the registry is spec/extensions/registry.json",
        );
      }
    }
  }
  return { ...entry, classified };
}

/**
 * @param {ClassifiedOp} c
 * @returns {c is ClassifiedEdit}
 */
const isEdit = (c) => c.kind === "edit";

/** An entry's edits, in order — the ops that change the document.
 * @param {LogEntry} entry
 * @returns {ClassifiedEdit[]} */
export function editOps(entry) {
  return entry.classified === undefined
    ? entry.ops.map(classifyOp).filter(isEdit)
    : entry.classified.filter(isEdit);
}

// ---------------------------------------------------------------------------
// The provenance extension (spec/extensions/provenance.md)
// ---------------------------------------------------------------------------

/** The lineage fields `ext-provenance` carries — none of them core meta. */
export const EXT_PROVENANCE_FIELDS = [
  "prompt",
  "model",
  "generation_duration_ms",
  "biome",
  "semantic_category",
];

/** Lineage metadata as the extension carries it: all five fields optional.
 *  @typedef {object} ExtProvenance
 *  @property {string} [prompt] the text that generated the content
 *  @property {string} [model] the generative model's identifier
 *  @property {number} [generation_duration_ms]
 *  @property {string} [biome] a procedural generation hint
 *  @property {string} [semantic_category] a tag for reasoning and search
 */

/**
 * Read `manifest.meta["ext-provenance"]` into a plain object — the five
 * lineage fields it holds, nothing else — or null when the manifest
 * carries no provenance. The prompt is private by nature: tools
 * circulating worlds MUST warn or scrub it before publishing.
 * @param {WorldManifest} manifest
 * @returns {ExtProvenance|null}
 */
export function extProvenance(manifest) {
  const raw = /** @type {Record<string, any>|null|undefined} */ (manifest?.meta?.["ext-provenance"]);
  if (raw === null || raw === undefined || typeof raw !== "object") return null;
  /** @type {Record<string, any>} */
  const out = {};
  for (const field of EXT_PROVENANCE_FIELDS) {
    if (raw[field] !== undefined) out[field] = raw[field];
  }
  return out;
}

// ---------------------------------------------------------------------------
// State folding
// ---------------------------------------------------------------------------

/**
 * Fold a session log's `state` ops over a state document: the values at
 * the last entry. Separate from the document fold — state ops never
 * touch entities — and equally tolerant: keys nothing declares are
 * carried, not refused (spec/state.md).
 *
 * @param {StateDocument} stateDoc parsed `state.json` ({format_version, fields})
 * @param {LogEntry[]} entries parsed log entries, in order
 * @returns {{values: Record<string, any>, undeclared: string[]}}
 */
export function foldState(stateDoc, entries) {
  const fields = stateDoc?.fields ?? {};
  const values = /** @type {Record<string, any>} */ ({});
  for (const [key, field] of Object.entries(fields)) {
    values[key] = structuredClone(field.initial ?? null);
  }
  const undeclared = new Set();

  for (const entry of entries) {
    const classified = entry.classified ?? entry.ops.map(classifyOp);
    for (const c of classified) {
      if (c.kind !== "state") continue;
      for (const [key, value] of Object.entries(c.value)) {
        if (key in fields) {
          // A declared field: set it, or reset it to its initial value.
          values[key] = value === null
            ? structuredClone(fields[key].initial ?? null)
            : structuredClone(value);
          continue;
        }
        // Maybe a subkey of a declared map field: "inventory.rope" under
        // the declared map "inventory".
        const dot = key.indexOf(".");
        if (dot > 0) {
          const base = key.slice(0, dot);
          const inner = key.slice(dot + 1);
          if (base in fields && fields[base].type === "map") {
            const map = values[base] ?? {};
            if (value === null) delete map[inner];
            else map[inner] = structuredClone(value);
            values[base] = map;
            continue;
          }
        }
        // Declared by no one: carry it, and say so.
        if (value === null) delete values[key];
        else values[key] = structuredClone(value);
        undeclared.add(key);
      }
    }
  }
  return { values, undeclared: [...undeclared] };
}

// ---------------------------------------------------------------------------
// Entry identity (spec/session.md "Entry identity, forks and branches")
// ---------------------------------------------------------------------------

/** Less-than by code point, not by UTF-16 unit: astral characters would
 *  otherwise sort before U+E000..U+FFFF, and canonical key order is a
 *  cross-language contract (Rust's BTreeMap sorts UTF-8 bytes, Python's
 *  sorted() sorts code points — both agree with this).
 *  @param {string} a @param {string} b @returns {number} */
function compareByCodePoint(a, b) {
  const as = [...a], bs = [...b]; // spread splits by code point
  const n = Math.min(as.length, bs.length);
  for (let k = 0; k < n; k++) {
    const ca = as[k].codePointAt(0) ?? 0, cb = bs[k].codePointAt(0) ?? 0;
    if (ca !== cb) return ca < cb ? -1 : 1;
  }
  return as.length - bs.length;
}

/**
 * Canonical JSON — deterministic serialization: no whitespace, object
 * keys sorted recursively by code point, arrays in order, strings
 * escaped the way JSON escapes them, integers printed as integers.
 * This is the buffer entry hashes run over, so identical entries hash
 * identically across forks — and, for integer-valued JSON, across
 * languages too: float formatting is each language's own (JS prints
 * 1.0 as "1"), so cross-language hash equality holds exactly when the
 * values are integers. Hashing runs through node:crypto (above); the
 * browser-facing render.js never calls this.
 * @param {JsonValue} value
 * @returns {string}
 */
export function canonicalJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalJson(v === undefined ? null : v)).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const keys = Object.keys(value)
      .filter((k) => value[k] !== undefined) // absent, as JSON.stringify drops it
      .sort(compareByCodePoint);
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",")}}`;
  }
  return value === undefined ? "null" : JSON.stringify(value);
}

/**
 * An entry's content id: SHA-256 over the canonical JSON of the entry
 * with its own `id` removed — identity is what the entry says, never
 * what it is called — returned as `sha256:<hex>`. Two forks writing the
 * same entry compute the same id, which is what makes refs and merges
 * survive divergence.
 * @param {LogEntry} entry
 * @returns {string}
 */
export function computeEntryId(entry) {
  const copy = structuredClone(entry);
  delete copy.id;
  // `classified` is this reader's annotation of the ops, not content —
  // parseLogLine adds it, and the hash must not see it, or the same
  // line hashed before and after parsing would name two entries.
  delete copy.classified;
  return `sha256:${createHash("sha256").update(canonicalJson(copy), "utf8").digest("hex")}`;
}

// ---------------------------------------------------------------------------
// Branching histories
// ---------------------------------------------------------------------------

/**
 * Give every entry an id and a parent, per spec/session.md: an entry's
 * own `id` if present, else a synthesized `line-<n>`; its `parent` if
 * present, else the previous entry (null for the first). A log with no
 * ids is therefore a chain in file order.
 * @param {LogEntry[]} entries
 * @returns {{ordered: IdentifiedEntry[], byId: Map<string, IdentifiedEntry>}}
 */
function withIdentity(entries) {
  const byId = new Map();
  const ordered = [];
  let previous = null;
  for (let n = 0; n < entries.length; n++) {
    const raw = entries[n];
    const id = typeof raw.id === "string" ? raw.id : `line-${n}`;
    if (byId.has(id)) {
      throw new Error(`duplicate entry id '${id}'`);
    }
    const parent = typeof raw.parent === "string" ? raw.parent : previous;
    if (parent !== null && !byId.has(parent) && parent !== undefined) {
      throw new Error(`entry '${id}' names parent '${parent}', which isn't in the log`);
    }
    const entry = { ...raw, id, parent: parent ?? null };
    byId.set(id, entry);
    ordered.push(entry);
    previous = id;
  }
  return { ordered, byId };
}

/**
 * The history of a log: entries with identity, and its shape.
 *
 * @param {LogEntry[]} entries parsed log entries, in file order
 * @returns {{ordered: IdentifiedEntry[], byId: Map<string, IdentifiedEntry>,
 *            children: Map<string, string[]>, tips: string[]}}
 */
export function buildHistory(entries) {
  const { ordered, byId } = withIdentity(entries);
  const children = new Map(ordered.map((e) => [e.id, []]));
  for (const entry of ordered) {
    if (entry.parent !== null && children.has(entry.parent)) {
      /** @type {string[]} */ (children.get(entry.parent)).push(entry.id);
    }
  }
  const tips = ordered.filter((e) => /** @type {string[]} */ (children.get(e.id)).length === 0).map((e) => e.id);
  return { ordered, byId, children, tips };
}

/**
 * Fold one path of the history: the document at `tip` (default: the last
 * entry in file order), reached by walking parent links to the base and
 * folding that chain. A branch is just a different tip.
 *
 * @param {WorldManifest} manifest the base world document
 * @param {LogEntry[]} entries parsed log entries, in file order
 * @param {string} [tip] an entry id from buildHistory
 * @returns {FoldState} the fold state (as foldLog returns), plus `path` ids
 * @throws on an unknown tip, or the first entry that no longer applies
 */
export function foldPath(manifest, entries, tip) {
  const { ordered, byId } = withIdentity(entries);
  const last = ordered.length ? ordered[ordered.length - 1].id : null;
  const target = tip ?? last;
  if (target === null || !byId.has(target)) {
    throw new Error(`no entry '${target}' in this log`);
  }
  const chain = [];
  for (let id = /** @type {string|null} */ (target); id !== null; id = /** @type {IdentifiedEntry} */ (byId.get(id)).parent) {
    chain.push(/** @type {IdentifiedEntry} */ (byId.get(id)));
  }
  chain.reverse();
  const state = foldLog(manifest, chain);
  state.path = chain.map((e) => e.id);
  return state;
}

// ---------------------------------------------------------------------------
// Folding
// ---------------------------------------------------------------------------

/** @param {string} message @returns {Error} why the fold refused */
function invalid(message) {
  return new Error(`invalid: ${message}`);
}

/** The subtree an id drags with it: the entity and every descendant —
 *  deleting an entity deletes its descendants (spec/session.md).
 *  @param {FoldState} state
 *  @param {number} id
 *  @returns {Set<number>} */
function subtreeOf(state, id) {
  /** @type {Map<number, number[]>} */
  const children = new Map();
  for (const e of state.entities) {
    if (e.parent !== undefined && e.parent !== null) {
      const list = children.get(e.parent);
      if (list) list.push(e.id);
      else children.set(e.parent, [e.id]);
    }
  }
  const doomed = new Set([id]);
  const queue = [id];
  for (let i = 0; i < queue.length; i++) {
    for (const child of children.get(queue[i]) ?? []) {
      if (!doomed.has(child)) {
        doomed.add(child);
        queue.push(child);
      }
    }
  }
  return doomed;
}

/** Apply one edit op to a fold state, all-or-nothing. Throws on refusal.
 * @param {FoldState} state
 * @param {string} edit
 * @param {any} value */
function applyEdit(state, edit, value) {
  switch (edit) {
    case "SpawnEntity": {
      const entity = value.entity;
      if (!entity || typeof entity.id !== "number" || typeof entity.name !== "string") {
        throw invalid("SpawnEntity needs an entity with id and name");
      }
      if (entity.id > MAX_ENTITY_ID) {
        throw invalid(`entity ${entity.id} exceeds the id ceiling ${MAX_ENTITY_ID} (2^53-1)`);
      }
      if (state.byId.has(entity.id)) throw invalid(`entity ${entity.id} already exists`);
      if (state.names.has(entity.name)) {
        throw invalid(`an entity named '${entity.name}' already exists`);
      }
      if (entity.parent !== undefined && entity.parent !== null && !state.byId.has(entity.parent)) {
        throw invalid(`entity ${entity.id}'s parent ${entity.parent} isn't in the document`);
      }
      // The fold owns its copy: the op's object stays as the caller sent
      // it, whatever later patches do to the entity — a log is input,
      // never scratch space (and binding a committed op's references is
      // the authority's explicit step, not a side effect of this alias).
      const owned = structuredClone(entity);
      state.entities.push(owned);
      state.byId.set(owned.id, owned);
      state.names.add(owned.name);
      state.nameToId.set(owned.name, owned.id);
      state.scene.next_entity_id = Math.max(state.scene.next_entity_id, owned.id + 1);
      return;
    }
    case "DeleteEntity": {
      const id = value.id;
      const entity = state.byId.get(id);
      if (!entity) throw invalid(`no entity ${id}`);
      // Descendants go with it: collect the subtree, then remove.
      const doomed = subtreeOf(state, id);
      state.entities = state.entities.filter((e) => !doomed.has(e.id));
      for (const d of doomed) {
        const e = state.byId.get(d);
        state.byId.delete(d);
        if (e) {
          state.names.delete(e.name);
          state.nameToId.delete(e.name);
        }
      }
      return;
    }
    case "ModifyEntity": {
      const entity = state.byId.get(value.id);
      if (!entity) throw invalid(`no entity ${value.id}`);
      const patch = value.patch ?? {};
      // Absent = unchanged; null = clear; value = set (Option<Option<T>>).
      if ("name" in patch) {
        if (patch.name === null) throw invalid("an entity can't have no name");
        if (patch.name !== entity.name) {
          if (state.names.has(patch.name)) {
            throw invalid(`an entity named '${patch.name}' already exists`);
          }
          state.names.delete(entity.name);
          state.nameToId.delete(entity.name);
          entity.name = patch.name;
          state.names.add(patch.name);
          state.nameToId.set(patch.name, entity.id);
        }
      }
      if ("parent" in patch) {
        if (patch.parent !== null && !state.byId.has(patch.parent)) {
          throw invalid(`parent ${patch.parent} isn't in the document`);
        }
        // A parent cycle would make the entity its own ancestor.
        let ancestor = patch.parent;
        const seen = new Set([entity.id]);
        while (ancestor !== undefined && ancestor !== null) {
          if (seen.has(ancestor)) throw invalid(`entity ${entity.id} can't be its own ancestor`);
          seen.add(ancestor);
          ancestor = state.byId.get(ancestor)?.parent ?? null;
        }
        entity.parent = patch.parent;
      }
      for (const field of [
        "transform",
        "shape",
        "material",
        "light",
        "audio",
        "behaviors",
        "mesh_asset",
        "modulations",
        "instance_of",
        "triggers",
      ]) {
        if (field in patch) {
          if (patch[field] === null) delete entity[field];
          else entity[field] = patch[field];
        }
      }
      // Extension fields ride along: any `ext-*` key patches like the
      // known ones — set, or clear on null — so a physics component (or
      // any future extension's) survives a modify round-trip. The core
      // schema leaves room for them; must-ignore is the reader's side.
      for (const field of Object.keys(patch)) {
        if (field.startsWith("ext-")) {
          if (patch[field] === null) delete entity[field];
          else entity[field] = patch[field];
        }
      }
      return;
    }
    case "SetEnvironment":
      state.environment = value.env ?? null;
      return;
    case "SetCamera":
      state.camera = value.camera ?? null;
      return;
    case "SetAmbience":
      state.ambience = value.ambience ?? [];
      return;
    case "SpawnAudioEmitter":
      if (typeof value.name !== "string") throw invalid("SpawnAudioEmitter needs a name");
      state.audioEmitters.set(value.name, value.audio ?? null);
      return;
    case "RemoveAudioEmitter":
      if (!state.audioEmitters.has(value.name)) {
        throw invalid(`no audio emitter named '${value.name}'`);
      }
      state.audioEmitters.delete(value.name);
      return;
    case "ModifyWorld": {
      // The scene-wide fields, patched like an entity: absent unchanged,
      // null clears, a value sets (spec/session.md).
      const patch = value.patch ?? {};
      if ("meta" in patch) {
        const meta = patch.meta;
        if (meta === null || typeof meta !== "object" || typeof meta.name !== "string" ||
          meta.name.trim() === "") {
          throw invalid("ModifyWorld.meta must be a meta object with a name; it can't be cleared");
        }
        state.scene.meta = meta;
        state.name = meta.name;
      }
      if ("environment" in patch) state.environment = patch.environment ?? null;
      if ("camera" in patch) state.camera = patch.camera ?? null;
      if ("ambience" in patch) state.ambience = patch.ambience ?? [];
      if ("avatar" in patch) {
        if (patch.avatar === null) delete state.scene.avatar;
        else state.scene.avatar = patch.avatar;
      }
      if ("soundtrack" in patch) {
        if (patch.soundtrack === null) delete state.scene.soundtrack;
        else state.scene.soundtrack = patch.soundtrack;
      }
      if ("tours" in patch) state.scene.tours = patch.tours ?? [];
      if ("creations" in patch) state.scene.creations = patch.creations ?? [];
      return;
    }
    case "Batch": {
      const ops = value.ops ?? [];
      // All-or-nothing: apply to a deep copy, commit on success.
      const trial = freshTrial(state);
      for (const op of ops) {
        const c = classifyOp(op);
        if (c.kind !== "edit") continue; // history inside a batch folds to nothing too
        applyEdit(trial.state, c.edit, c.value);
      }
      commitTrial(state, trial);
      return;
    }
    default:
      throw invalid(`unknown edit ${edit}`);
  }
}

/** A deep-copied trial state, with its id/name maps rebuilt.
 * @param {FoldState} state
 * @returns {{state: FoldState}} */
function freshTrial(state) {
  const entities = structuredClone(state.entities);
  return {
    state: {
      // name and appliedEdits ride along for the shape; commit ignores them.
      name: state.name,
      appliedEdits: state.appliedEdits,
      entities,
      environment: structuredClone(state.environment),
      camera: structuredClone(state.camera),
      ambience: structuredClone(state.ambience),
      scene: structuredClone(state.scene),
      audioEmitters: new Map(structuredClone([...state.audioEmitters.entries()])),
      byId: new Map(entities.map((e) => [e.id, e])),
      names: new Set(entities.map((e) => e.name)),
      nameToId: new Map(entities.map((e) => [e.name, e.id])),
    },
  };
}

/** Commit a trial's document fields and rebuilt maps onto the fold state.
 * @param {FoldState} state
 * @param {{state: FoldState}} trial */
function commitTrial(state, trial) {
  state.name = trial.state.name;
  state.scene = trial.state.scene;
  state.entities = trial.state.entities;
  state.environment = trial.state.environment;
  state.camera = trial.state.camera;
  state.ambience = trial.state.ambience;
  state.audioEmitters = trial.state.audioEmitters;
  state.byId = trial.state.byId;
  state.names = trial.state.names;
  state.nameToId = trial.state.nameToId;
}

/** @param {FoldState} state @param {string} name @returns {number} */
function requireNamed(state, name) {
  const id = state.nameToId.get(name);
  if (id === undefined) throw invalid(`no entity named '${name}'`);
  return id;
}

/**
 * Resolve an entity's by-name references to ids, in place —
 * spec/world.md "Identity": cross-entity references may be written by
 * name (what authors and models produce) and MUST be resolved to id at
 * ingestion against the fold-so-far; saved worlds always contain ids.
 * Delayed resolution is strictly forbidden: a rename would otherwise
 * re-bind a logged ref and break log determinism. The fields are the
 * schema's marked entity refs (`entity` scope, `bindable`) except the
 * top-level ones (`parent`), which op intake binds *before* apply —
 * the fold's apply step validates them, so a raw string there is
 * already a refusal. `modulations[]` `.target` is a property name
 * (emissive, scale…), never an entity ref — untouched.
 * @param {FoldState} state the fold the names resolve against
 * @param {WorldEntity} entity mutated: string refs become ids
 */
function resolveNames(state, entity) {
  for (const ref of refsOf("entity", "bindable")) {
    if (ref.path.length === 1) continue; // bound at op intake (bindOp)
    walkRefPath(entity, ref.path, 0, (current, set) => {
      if (typeof current === "string") set(requireNamed(state, current));
    });
  }
}

/** Bind the deeper marked refs in a committed op's own JSON — the
 *  spawn's entity, the patch — against the state the op just applied
 *  to, so the log carries ids in every marked field
 *  (spec/session.md: committed ops always carry ids), not only the
 *  document — and not by accident of the fold aliasing the op's objects.
 *  The top-level ones bound at intake.
 *  @param {FoldState} state @param {ClassifiedEdit} c */
function bindCommittedRefs(state, c) {
  if (c.edit === "SpawnEntity") {
    const entity = c.value?.entity;
    if (entity && typeof entity === "object") resolveNames(state, entity);
  } else if (c.edit === "ModifyEntity") {
    const patch = c.value?.patch;
    if (patch && typeof patch === "object") resolveNames(state, patch);
  }
}

/** The entity ids an entry's edit ops touch — spawn and modify targets,
 *  recursing into batches — the entities whose by-name refs bind at
 *  this entry.
 *  @param {ClassifiedEdit[]} edits
 *  @returns {number[]} */
function touchedIds(edits) {
  /** @type {number[]} */ const ids = [];
  /** @param {ClassifiedEdit[]} list */
  const walk = (list) => {
    for (const c of list) {
      if (c.edit === "Batch") {
        walk((c.value.ops ?? []).map(classifyOp).filter(isEdit));
      } else if (c.edit === "SpawnEntity") {
        if (typeof c.value?.entity?.id === "number") ids.push(c.value.entity.id);
      } else if (c.edit === "ModifyEntity") {
        ids.push(c.value.id);
      }
    }
  };
  walk(edits);
  return ids;
}

/** The manifest's scene-wide fields, as a fold carries them.
 * @param {WorldManifest} manifest
 * @returns {WorldScene} */
function sceneOf(manifest) {
  const past = manifest.entities.reduce((n, e) => Math.max(n, (e.id ?? 0) + 1), 1);
  /** @type {WorldScene} */
  const scene = {
    version: manifest.version,
    meta: structuredClone(manifest.meta),
    tours: structuredClone(manifest.tours ?? []),
    creations: structuredClone(manifest.creations ?? []),
    next_entity_id: Math.max(manifest.next_entity_id ?? 1, past),
  };
  if (manifest.avatar !== undefined && manifest.avatar !== null) {
    scene.avatar = structuredClone(manifest.avatar);
  }
  if (manifest.soundtrack !== undefined && manifest.soundtrack !== null) {
    scene.soundtrack = structuredClone(manifest.soundtrack);
  }
  return scene;
}

/**
 * The fold's state as a manifest — the whole document. The fold is
 * total (spec/session.md): `toManifest(foldLog(m, []))` is `m` again, up
 * to name binding, entity order and absent-versus-default fields, and a
 * head-first package's `manifest.json` is `toManifest` of its fold to
 * `main`.
 * @param {FoldState} state
 * @returns {WorldManifest}
 */
export function toManifest(state) {
  const scene = state.scene;
  /** @type {WorldManifest} */
  const manifest = {
    version: scene.version,
    meta: { ...structuredClone(scene.meta ?? {}), name: state.name },
    entities: structuredClone(state.entities),
  };
  if (state.environment !== null && state.environment !== undefined) {
    manifest.environment = structuredClone(state.environment);
  }
  if (state.camera !== null && state.camera !== undefined) {
    manifest.camera = structuredClone(state.camera);
  }
  if (scene.avatar !== undefined) manifest.avatar = structuredClone(scene.avatar);
  if (scene.tours.length > 0) manifest.tours = structuredClone(scene.tours);
  if (scene.soundtrack !== undefined) manifest.soundtrack = structuredClone(scene.soundtrack);
  if (state.ambience.length > 0) manifest.ambience = structuredClone(state.ambience);
  if (scene.creations.length > 0) manifest.creations = structuredClone(scene.creations);
  const past = state.entities.reduce((n, e) => Math.max(n, e.id + 1), 1);
  manifest.next_entity_id = Math.max(scene.next_entity_id, past);
  return manifest;
}

/**
 * Fold log entries over a manifest: the document at the last entry.
 *
 * @param {WorldManifest} manifest a parsed manifest (the base, at base_revision —
 *   in a head-first package, `snapshots/base.json`)
 * @param {LogEntry[]} entries parsed log entries, in order
 * @returns {FoldState}
 * @throws at the first entry that no longer applies — the fold stops there,
 *   exactly as the specification's readers do.
 */
export function foldLog(manifest, entries) {
  const state = /** @type {FoldState} */ ({
    name: manifest.meta?.name ?? "",
    entities: structuredClone(manifest.entities),
    environment: manifest.environment ?? null,
    camera: manifest.camera ?? null,
    ambience: structuredClone(manifest.ambience ?? []),
    scene: sceneOf(manifest),
    audioEmitters: new Map(),
    appliedEdits: 0,
    byId: new Map(),
    names: new Set(),
    nameToId: new Map(),
  });
  state.byId = new Map(state.entities.map((e) => [e.id, e]));
  state.names = new Set(state.entities.map((e) => e.name));
  state.nameToId = new Map(state.entities.map((e) => [e.name, e.id]));
  // Name binding at ingestion starts at the base: a manifest's refs
  // resolve against the complete base, every name it holds.
  for (const entity of state.entities) resolveNames(state, entity);

  for (const entry of entries) {
    const edits = editOps(entry);
    if (edits.length === 0) continue; // history folds to nothing
    // No trial copy here. `foldLog` owns `state` — its entities were
    // structuredClone'd off the manifest above — and it throws without it
    // when an entry no longer applies, so a per-entry copy protected a
    // document nobody could observe. It cost O(entities) per entry, which
    // made folding quadratic in the log's length: 4,000 entries took 8.8 s.
    // `applyEdit` maintains `entities`, `byId`, `names` and `nameToId`
    // itself, so the rebuild the trial did was never load-bearing either.
    for (const c of edits) {
      applyEdit(state, c.edit, c.value);
    }
    // …and continues per entry, after all its edits apply: an entry is
    // atomic in its *ingestion*, so refs it writes resolve against the
    // fold-so-far including the entry's own spawns. A name nothing owns
    // fails the entry — the fold stops there, the same refusal class as
    // "no longer applies".
    for (const id of touchedIds(edits)) {
      const entity = state.byId.get(id);
      if (entity) resolveNames(state, entity);
    }
    state.appliedEdits += edits.length;
  }
  return state;
}

// ---------------------------------------------------------------------------
// Inverses (undo is appending the inverse — spec/session.md)
// ---------------------------------------------------------------------------

/**
 * The inverse of one edit op against a fold state: every edit has a
 * computable inverse, and undo is appending it — the log never rewinds.
 * Computed at the time of the edit, against the state the edit is about
 * to apply to:
 *
 * - `SpawnEntity` inverses to the `DeleteEntity` of what it spawns.
 * - `DeleteEntity` inverses to a `Batch` of `SpawnEntity` ops holding
 *   deep copies of the deleted tree, parents first, so re-spawning
 *   applies.
 * - `ModifyEntity` inverses to a `ModifyEntity` restoring the old
 *   values: every patched key maps to the entity's current value, or
 *   `null` when it doesn't have the field (name and parent included —
 *   the inverse name is the current name, the inverse parent the
 *   current parent or null).
 * - The scene-wide sets inverse to the state they replace — or the
 *   format's defaults when the document never set one.
 * - Audio emitters spawn and remove into each other.
 * - A `Batch` inverses to its ops' inverses in reverse order, each
 *   computed against a running trial copy of the state (value
 *   semantics: clone, inverse op i against the running clone, then
 *   apply op i to the clone) so a later op inverses against what the
 *   earlier ones left behind.
 *
 * @param {Record<string, any>} op the raw op, `{"Kind": {...}}` as serialized
 * @param {FoldState} state the fold the op is about to apply to
 * @returns {Record<string, any>} the inverse op, the same `{"Kind": {...}}` shape
 * @throws on a non-edit op, an unknown kind, or a missing entity
 */
export function computeInverse(op, state) {
  const c = classifyOp(op);
  if (c.kind !== "edit") {
    throw invalid(`no inverse for an op that isn't an edit (${c.kind})`);
  }
  switch (c.edit) {
    case "SpawnEntity": {
      const entity = c.value.entity;
      if (!entity || typeof entity.id !== "number") {
        throw invalid("SpawnEntity needs an entity with id and name");
      }
      return { DeleteEntity: { id: entity.id } };
    }
    case "DeleteEntity": {
      if (!state.byId.has(c.value.id)) throw invalid(`no entity ${c.value.id}`);
      const doomed = subtreeOf(state, c.value.id);
      /** How deep an entity sits: parents sort before children. */
      const depth = (/** @type {WorldEntity} */ e) => {
        let d = 0;
        let p = e.parent;
        while (p !== undefined && p !== null) {
          d += 1;
          p = state.byId.get(p)?.parent ?? null;
        }
        return d;
      };
      const ops = state.entities
        .filter((e) => doomed.has(e.id))
        .sort((a, b) => depth(a) - depth(b)) // stable: document order within a depth
        .map((e) => ({ SpawnEntity: { entity: structuredClone(e) } }));
      return { Batch: { ops } };
    }
    case "ModifyEntity": {
      const entity = state.byId.get(c.value.id);
      if (!entity) throw invalid(`no entity ${c.value.id}`);
      const patch = c.value.patch ?? {};
      /** @type {Record<string, any>} */
      const inverse = {};
      for (const field of Object.keys(patch)) {
        if (field === "name") {
          inverse.name = entity.name; // an entity always has one
        } else if (field === "parent") {
          inverse.parent = entity.parent ?? null;
        } else if (field in entity) {
          inverse[field] = structuredClone(entity[field]);
        } else {
          inverse[field] = null; // it didn't have the field: the inverse clears
        }
      }
      return { ModifyEntity: { id: c.value.id, patch: inverse } };
    }
    // A scene setting that didn't exist comes back as absent, not as a
    // default one: ModifyWorld clears it.
    case "SetEnvironment":
      return state.environment === null || state.environment === undefined
        ? { ModifyWorld: { patch: { environment: null } } }
        : { SetEnvironment: { env: structuredClone(state.environment) } };
    case "SetCamera":
      return state.camera === null || state.camera === undefined
        ? { ModifyWorld: { patch: { camera: null } } }
        : { SetCamera: { camera: structuredClone(state.camera) } };
    case "ModifyWorld": {
      const patch = c.value.patch ?? {};
      const now = toManifest(state);
      /** @type {Record<string, any>} */
      const inverse = {};
      for (const field of Object.keys(patch)) {
        if (!WORLD_PATCH_KEYS.includes(field)) continue; // must-ignore
        if (field === "tours" || field === "creations" || field === "ambience") {
          inverse[field] = structuredClone(now[field] ?? []);
        } else {
          inverse[field] = now[field] === undefined ? null : structuredClone(now[field]);
        }
      }
      return { ModifyWorld: { patch: inverse } };
    }
    case "SetAmbience":
      return { SetAmbience: { ambience: structuredClone(state.ambience ?? []) } };
    case "SpawnAudioEmitter":
      return {
        RemoveAudioEmitter: { name: c.value.name, audio: structuredClone(c.value.audio ?? null) },
      };
    case "RemoveAudioEmitter": {
      if (!state.audioEmitters.has(c.value.name)) {
        throw invalid(`no audio emitter named '${c.value.name}'`);
      }
      return {
        SpawnAudioEmitter: {
          name: c.value.name,
          audio: structuredClone(state.audioEmitters.get(c.value.name) ?? null),
        },
      };
    }
    case "Batch": {
      const ops = c.value.ops ?? [];
      /** @type {Record<string, any>[]} */
      const inverses = [];
      const running = freshTrial(state); // value semantics: run on a copy
      for (const op of ops) {
        const ci = classifyOp(op);
        if (ci.kind !== "edit") continue; // history inside a batch folds to nothing too
        // Walk forward — inverse of op i against what the earlier ops
        // left, then op i applies — and emit the inverses reversed: the
        // last op's inverse undoes first.
        inverses.push(computeInverse(op, running.state));
        applyEdit(running.state, ci.edit, ci.value);
      }
      inverses.reverse();
      return { Batch: { ops: inverses } };
    }
    default:
      throw invalid(`unknown edit ${c.edit}`);
  }
}

// ---------------------------------------------------------------------------
// Merging branches (spec/session.md "Entry identity, forks and branches")
// ---------------------------------------------------------------------------

/** Collect the ids a list of ops' SpawnEntity ops spawn, recursing batches.
 *  @param {any[]} ops @param {Set<number>} into */
function collectSpawned(ops, into) {
  for (const op of ops) {
    const c = classifyOp(op);
    if (c.kind !== "edit") continue;
    if (c.edit === "SpawnEntity") {
      if (typeof c.value?.entity?.id === "number") into.add(c.value.entity.id);
    } else if (c.edit === "Batch") {
      collectSpawned(c.value.ops ?? [], into);
    }
  }
}

/** One op rewritten through an id remap: new objects throughout, the
 *  inputs never mutated. History and extension ops deep-copy unchanged.
 *  The reference fields are the schema's marked entity refs: `entity`
 *  scope on spawn entities and modify patches, `avatar` and `creation`
 *  scopes on ModifyWorld's patch. Identity fields (`entity.id`,
 *  `ModifyEntity.id`, `DeleteEntity.id`) are op addresses, not schema
 *  refs — they stay explicit.
 *  @param {Record<string, any>} op
 *  @param {Map<number, number>} remapped
 *  @returns {Record<string, any>} */
function remapOp(op, remapped) {
  if (remapped.size === 0) return structuredClone(op);
  const c = classifyOp(op);
  if (c.kind !== "edit") return structuredClone(op);
  /** @param {number} id */
  const remap = (id) => (remapped.has(id) ? remapped.get(id) : id);
  /** @param {string} scope @param {any} value */
  const remapRefs = (scope, value) => eachRef(scope, value, (current, set) => {
    if (typeof current === "number") set(remap(current));
  });
  switch (c.edit) {
    case "SpawnEntity": {
      const entity = structuredClone(c.value.entity);
      entity.id = remap(entity.id);
      remapRefs("entity", entity);
      return { SpawnEntity: { entity } };
    }
    case "ModifyEntity": {
      const value = structuredClone(c.value);
      value.id = remap(value.id);
      if (value.patch && typeof value.patch === "object") remapRefs("entity", value.patch);
      return { ModifyEntity: value };
    }
    case "DeleteEntity": {
      const value = structuredClone(c.value);
      value.id = remap(value.id);
      return { DeleteEntity: value };
    }
    case "Batch":
      return { Batch: { ops: (c.value.ops ?? []).map((/** @type {any} */ o) => remapOp(o, remapped)) } };
    case "ModifyWorld": {
      const value = structuredClone(c.value);
      const patch = value.patch;
      if (patch && typeof patch === "object") {
        remapRefs("avatar", patch.avatar);
        if (Array.isArray(patch.creations)) {
          for (const creation of patch.creations) remapRefs("creation", creation);
        }
      }
      return { ModifyWorld: value };
    }
    default:
      return structuredClone(op); // the remaining scene-wide edits carry no entity ids
  }
}

/**
 * Merge a branch onto a head — the pass the merge authority runs
 * (spec/session.md "The merge rules, exactly"): ids the branch spawned
 * that the main branch currently holds MUST be reallocated and every
 * reference to them inside the merged batch rewritten. This scans the
 * branch for spawned ids, remaps the colliding ones — in ascending
 * order — onto fresh ids from the main fold's effective
 * `next_entity_id` (the floor that keeps spent ids spent), skipping
 * every id the branch spawns, and rewrites the entries through that
 * map — new deep copies, the inputs untouched: `SpawnEntity.entity.id`
 * and `.parent`, `ModifyEntity.id` and `patch.parent`, `DeleteEntity.id`,
 * `ModifyWorld`'s `patch.avatar.model_entity` and
 * `patch.creations[].entities[]`, and the numeric behavior refs
 * (`Orbit.center`, `LookAt.target`). History ops ride untouched.
 *
 * Name collisions get the spec's suffix: a branch spawn whose name is
 * taken — by main, or by an earlier spawn in the same merge — is
 * renamed `<name>-<n>`, `n` from 2 up, first unused. Only the
 * `SpawnEntity` changes; references are ids by then.
 *
 * The returned entries are plain content — the parser's `classified`
 * annotation is this reader's, not the log's, and never rides out.
 *
 * @param {FoldState} state the main branch's fold at its head
 * @param {LogEntry[]} entries the branch's parsed log entries, to append
 * @returns {{entries: LogEntry[], remapped: Map<number, number>}} the
 *   rewritten entries, and the oldId→newId map they were rewritten through
 * @throws when the id space is exhausted up to the ceiling
 */
export function mergeBranch(state, entries) {
  /** @type {Set<number>} */
  const spawned = new Set();
  for (const entry of entries) collectSpawned(entry.ops ?? [], spawned);

  // Fresh ids for the collisions, reallocated in ascending order: from
  // the main fold's floor (an id main deleted stays spent), skipping
  // what the branch spawns — and never past the ceiling.
  /** @type {Map<number, number>} */
  const remapped = new Map();
  let next = state.scene.next_entity_id;
  for (const id of [...spawned].sort((a, b) => a - b)) {
    if (!state.byId.has(id)) continue; // no collision, no remap
    while (spawned.has(next)) next += 1;
    if (next > MAX_ENTITY_ID) {
      throw invalid(`merge ran out of entity ids below the ceiling ${MAX_ENTITY_ID} (2^53-1)`);
    }
    remapped.set(id, next);
    next += 1;
  }

  const rewritten = entries.map((entry) => {
    const ops = (entry.ops ?? []).map((/** @type {any} */ op) => remapOp(op, remapped));
    const out = structuredClone({ ...entry });
    delete out.classified; // this reader's annotation, not content
    out.ops = ops;
    return out;
  });
  renameCollidingSpawns(state, rewritten);
  return { entries: rewritten, remapped };
}

/** The spec's name rule: a spawned name that is taken — by main, or by
 *  an earlier spawn in the same merge — becomes `<name>-<n>`, `n` from 2
 *  up, first unused. In place on the rewritten entries.
 *  @param {FoldState} state @param {LogEntry[]} entries */
function renameCollidingSpawns(state, entries) {
  /** @type {Set<string>} */
  const taken = new Set(state.names);
  const renameOps = (/** @type {any[]} */ ops) => {
    for (const op of ops) {
      const c = classifyOp(op);
      if (c.kind !== "edit") continue;
      if (c.edit === "Batch") {
        renameOps(c.value.ops ?? []);
      } else if (c.edit === "SpawnEntity") {
        const entity = c.value.entity;
        if (entity === null || typeof entity !== "object" || typeof entity.name !== "string") continue;
        if (!taken.has(entity.name)) {
          taken.add(entity.name);
          continue;
        }
        let n = 2;
        while (taken.has(`${entity.name}-${n}`)) n += 1;
        entity.name = `${entity.name}-${n}`;
        taken.add(entity.name);
      }
    }
  };
  for (const entry of entries) renameOps(entry.ops ?? []);
}

// ---------------------------------------------------------------------------
// Packages (spec/package.md)
// ---------------------------------------------------------------------------

/**
 * Where a snapshot lives (spec/session.md "Snapshots"): derived, never
 * authoritative, deletable without loss. Entry ids are opaque strings —
 * a `sha256:…` has a colon no filesystem wants — so every character
 * outside `[A-Za-z0-9._-]` becomes `_` and the name stays inside
 * `snapshots/`. Linear logs with no entry ids keyframe by revision.
 * @param {string|null} entryId the entry the snapshot folds to, when ids exist
 * @param {number} revision the revision, for linear logs
 * @returns {string}
 */
export function snapshotFilename(entryId, revision) {
  if (typeof entryId === "string" && entryId !== "") {
    const sanitized = entryId.replace(/[^A-Za-z0-9._-]/g, "_");
    return `snapshots/entry-${sanitized}.json`;
  }
  return `snapshots/rev-${revision}.json`;
}

/**
 * The `package.json` half of compaction (spec/session.md "Snapshots"):
 * a producer writing a new base manifest discards history — changing
 * nothing observable about the current state, only truncating
 * structural replay. This returns a NEW package.json object with
 * `base_revision` moved to the head revision; `head_revision` and every
 * other field are left as they are. The file routine it drives is the
 * host app's — this package stays string-based: copy `manifest.json`
 * (already the head) to `snapshots/base.json`, rename `ops.jsonl` →
 * `ops.archive.jsonl` (or delete it), start a fresh empty `ops.jsonl`.
 * @param {Record<string, any>} packageJson the parsed package.json
 * @param {number} headRevision the revision the compacted base holds
 * @returns {Record<string, any>}
 */
export function compactPackage(packageJson, headRevision) {
  return { ...structuredClone(packageJson), base_revision: headRevision };
}

// ---------------------------------------------------------------------------
// Authoring (spec/session.md "Authoring"): a batch an author sends, made
// into ops worth committing — or refused whole, with a reason per op.
// ---------------------------------------------------------------------------

/** The fields ModifyWorld's patch reaches (spec/session.md). */
export const WORLD_PATCH_KEYS = [
  "meta", "environment", "camera", "avatar", "tours", "soundtrack", "ambience", "creations",
];

// Strict ingestion's key sets for the struct fields a patch may carry,
// from the schema's $defs. Registered `ext-*` keys pass, as everywhere.
const TRANSFORM_KEYS = new Set(["position", "rotation_degrees", "scale", "visible"]);
const MATERIAL_KEYS = new Set([
  "alpha_mode", "base_color_texture", "color", "double_sided", "emissive", "emissive_texture",
  "metallic", "metallic_roughness_texture", "normal_map_texture", "reflectance", "roughness",
  "unlit",
]);
const LIGHT_KEYS = new Set([
  "color", "direction", "inner_angle", "intensity", "light_type", "outer_angle", "range", "shadows",
]);
const ENVIRONMENT_KEYS = new Set([
  "ambient_color", "ambient_intensity", "background_color", "fog_color", "fog_density",
]);
const CAMERA_KEYS = new Set(["fov_degrees", "look_at", "position"]);

/**
 * JSON merge patch (RFC 7396): objects merge key by key, `null` removes,
 * anything else replaces. An object merged into a value that is not one
 * (absent, `null`, a number, an array) merges into an empty object, so a
 * `null` is stripped at every depth, also where the current value has no
 * such member; arrays are replaced whole.
 * @param {any} current
 * @param {any} change
 * @returns {any}
 */
export function mergePatch(current, change) {
  const isObject = (/** @type {any} */ v) => v !== null && typeof v === "object" && !Array.isArray(v);
  if (!isObject(change)) return structuredClone(change);
  /** @type {Record<string, any>} */
  const out = isObject(current) ? structuredClone(current) : {};
  for (const [key, value] of Object.entries(change)) {
    if (value === null) delete out[key];
    else out[key] = mergePatch(Object.hasOwn(out, key) ? out[key] : undefined, value);
  }
  return out;
}

/**
 * Ingest a batch — `[op, …]` or `{ops: [op, …]}` — against a fold state.
 * Each op, in order, against a trial holding the batch's earlier ops:
 * names bind to ids (a string where an entity id goes is a name), a
 * spawn without an id gets the next one, the struct fields of a patch
 * (`transform`, `material`, `light`; `SetEnvironment`'s env;
 * ModifyWorld's object fields) merge into the current value, no key the
 * format would drop is allowed, and the op must apply. Any failure
 * refuses the whole batch.
 *
 * @param {FoldState} state the world as it stands (unchanged by this call)
 * @param {any} batch
 * @returns {{ok: true, ops: any[], spawned: Record<string, number>, state: FoldState, warnings: string[]}
 *   | {ok: false, errors: string[]}} — `warnings` is what validation warns
 *   about in the new world (a behavior whose target the batch deleted);
 *   warnings never refuse.
 */
export function ingest(state, batch) {
  const ops = Array.isArray(batch) ? batch : batch?.ops;
  if (!Array.isArray(ops)) {
    return { ok: false, errors: ['a batch is [op, …] or {"ops": [op, …]}'] };
  }
  if (ops.length === 0) return { ok: false, errors: ["the batch holds no ops"] };
  // One copy of the world per call: each op applies to it in place, and a
  // refused op (or refused Batch) undoes its own edits from the journal.
  const trial = freshTrial(state).state;
  trial.appliedEdits = state.appliedEdits;
  // Unique ids and names stay unique through applyEdit, so the indexes
  // cannot drift from entities (deleted entities stay in the list until
  // the call's final compaction, so the two intentionally differ until
  // then). A base that already holds a duplicate id or name can drift (a
  // delete drops a shared name); there, as before this change, the indexes
  // are rebuilt from entities where the per-copy intake rebuilt them.
  const rebuildIndexes = trial.byId.size !== trial.entities.length
    || trial.names.size !== trial.entities.length;
  /** @type {Record<string, number>} */
  const spawned = {};
  /** @type {string[]} */
  const errors = [];
  /** @type {any[]} */
  const committed = [];
  // ext-atmosphere's cross-field checks look at what the batch changed:
  // each participant's value before the batch, and the last edit that
  // changed it, with the frame its pointers take in that edit.
  const atmosphereBefore = atmosphereParticipants(state);
  /** @type {((trial: FoldState) => void)[]} */
  const undoStack = [];
  /** @type {Intake} */
  const intake = {
    spawned,
    spawnedHeap: [],
    spawnedNaN: new Set(),
    changedBy: new Map(),
    op: 0,
    edits: 0,
    hierarchy: null,
    rebuildIndexes,
  };
  ops.forEach((raw, i) => {
    try {
      const op = ownCopy(raw);
      intake.op = i;
      takeOp(trial, op, intake, undoStack);
      undoStack.length = 0;
      committed.push(op);
    } catch (e) {
      // The journal holds this top-level op's records alone; unwind it
      // before the error is noted, so the ops after this one meet the
      // world as it stood before it.
      unwind(trial, undoStack);
      errors.push(`op ${i}: ${/** @type {Error} */ (e).message}`);
    }
  });
  if (errors.length > 0) return { ok: false, errors };
  if (intake.hierarchy && intake.hierarchy.removed.size > 0) {
    const removed = intake.hierarchy.removed;
    trial.entities = trial.entities.filter((e) => !removed.has(e));
    removed.clear();
  }
  errors.push(...atmosphereCrossFieldErrors(trial, atmosphereBefore, atmosphereParticipants(trial), intake.changedBy));
  if (errors.length > 0) return { ok: false, errors };
  trial.appliedEdits += committed.length;
  // The trial aliases the last write of each patched field; hand back ops
  // of their own so the returned state and ops share no object. Each op is
  // copied separately: a failure for op N refuses the call with op N's
  // reason instead of throwing (a very deep nest exhausts the stack here).
  /** @type {any[]} */
  const opsOut = [];
  for (let i = 0; i < committed.length; i++) {
    try {
      opsOut.push(ownCopy(committed[i]));
    } catch (e) {
      // A group copied whole can pass the intake copy at the bottom of the
      // stack and still fail here on the way out; refuse with op N's
      // reason instead of throwing.
      return { ok: false, errors: [`op ${i}: ${/** @type {Error} */ (e).message}`] };
    }
  }
  return {
    ok: true,
    ops: opsOut,
    spawned,
    state: trial,
    warnings: [...receiptWarnings(trial), ...atmosphereWarnings(trial)],
  };
}

/** What a batch's intake carries from op to op: the names it spawned (and
 * a max-heap of the names' current ids, for the next idless spawn), the
 * lazily built child index for deletes, and, for ext-atmosphere's
 * cross-field checks, the last edit that changed each participant — the
 * sent op that holds it (`op`), its place among the batch's edits at every
 * depth (`edit`), and the frame its pointers take in that edit.
 * @typedef {{op: number, edit: number, frame: string, kind: string}} AtmosphereChange
 * @typedef {{children: Map<number, Set<number>>, removed: Set<any>, unique: boolean}} Hierarchy
 * @typedef {{spawned: Record<string, number>, spawnedHeap: {name: string, id: number}[],
 *   spawnedNaN: Set<string>, changedBy: Map<string, AtmosphereChange>, op: number, edits: number,
 *   hierarchy: Hierarchy|null, rebuildIndexes: boolean}} Intake
 */

/** Groups may nest this deep: how many `Batch` groups may enclose one
 *  edit. The limit is this package's own, not the format's; the owner has
 *  not decided it. */
const MAX_GROUP_DEPTH = 1024;

/** Refuse a group that `depth` groups already enclose: the edit inside
 *  1,024 groups is taken, the 1,025th group refuses.
 *  @param {number} depth */
function groupDepthCheck(depth) {
  if (depth >= MAX_GROUP_DEPTH) throw new Error(`Batches nest more than ${MAX_GROUP_DEPTH} deep`);
}

/** A copy of one op in which no object is used twice. Only a plain
 *  JSON-shaped Batch is taken apart — a non-array object with an own
 *  enumerable `Batch` whose own enumerable `ops` is an array becomes a
 *  new shell around copies of its inner ops, made the same way — so every
 *  op's content is copied a fixed number of times, however deep the
 *  groups nest. Anything else (an array body, an inherited or hidden
 *  `Batch` or `ops`, a getter) is its own deep copy, as the JSON text of
 *  the op reads. Groups nested past MAX_GROUP_DEPTH refuse here, before
 *  the copy runs.
 *  @param {any} op @param {number} [depth] @returns {any} */
function ownCopy(op, depth = 0) {
  /** @param {any} o @param {string} k @returns {boolean} */
  const own = (o, k) => o !== null && typeof o === "object"
    && !Array.isArray(o) && Object.prototype.propertyIsEnumerable.call(o, k);
  if (!own(op, "Batch") || !own(op.Batch, "ops") || !Array.isArray(op.Batch.ops)) return structuredClone(op);
  groupDepthCheck(depth);
  const b = op.Batch;
  const shell = structuredClone({ ...op, Batch: { ...b, ops: [] } });
  shell.Batch.ops = b.ops.map((/** @type {any} */ each) => ownCopy(each, depth + 1));
  return shell;
}

/** Take one op into the trial, in place: bind and merge, read strictly,
 *  apply, then bind the names it wrote — an op is an entry of one. A
 *  `Batch` op is taken the same way inner op by inner op, against the same
 *  trial, at every depth, and groups are walked with an explicit list so
 *  an edit nested any permissible depth applies at the same call depth as
 *  one sent alone. Each edit notes the ext-atmosphere participants it
 *  changed, so an edit inside a `Batch` is seen as one sent alone is. A
 *  refusal throws to `ingest`, which unwinds the one journal kept for the
 *  whole top-level op; there are no marks and no catches below this
 *  function.
 * @param {FoldState} trial @param {any} op @param {Intake} intake
 * @param {((trial: FoldState) => void)[]} undoStack */
function takeOp(trial, op, intake, undoStack) {
  /** @type {any[]} */
  const todo = [op];
  /** @type {number[]} */
  const depths = [0];
  while (todo.length > 0) {
    const each = /** @type {any} */ (todo.pop());
    const depth = /** @type {number} */ (depths.pop());
    if (!isBatchOp(each)) {
      takeEdit(trial, each, intake, undoStack);
      continue;
    }
    const inner = each.Batch?.ops;
    if (!Array.isArray(inner)) throw new Error('Batch needs an "ops" array');
    groupDepthCheck(depth);
    if (intake.rebuildIndexes) rebuildTrialIndexes(trial, intake, undoStack);
    // Inner ops arrive as their own copies from ownCopy at intake, so one
    // object sent in two inner ops is read as the plain JSON text of the
    // batch, and each op's content is copied a fixed number of times no
    // matter how deep the groups nest. Push in reverse so the walk meets
    // them in their sent order; a hole in a holey ops array is met as
    // undefined, as a for..of met it.
    for (let i = inner.length - 1; i >= 0; i--) {
      todo.push(inner[i]);
      depths.push(depth + 1);
    }
  }
}

/** Take one edit op into the trial, in place — the whole handling of one
 *  op that is not a `Batch`. Binds and merges, reads strictly, applies,
 *  then binds the names it wrote; a refusal throws to `ingest`, which
 *  unwinds the op's journal.
 * @param {FoldState} trial @param {any} op @param {Intake} intake
 * @param {((trial: FoldState) => void)[]} undoStack */
function takeEdit(trial, op, intake, undoStack) {
  bindOp(trial, op, intake);
  strictOp(op);
  const c = classifyOp(op);
  if (c.kind !== "edit") throw new Error("only edit ops can be sent");
  /** @type {Map<string, string>} */
  const was = new Map();
  /** @type {Map<string, string>} */
  const now = new Map();
  /** @type {Set<number>|null} */
  let doomed = null;
  if (intake.rebuildIndexes) rebuildTrialIndexes(trial, intake, undoStack);
  const deleting = c.edit === "DeleteEntity" && trial.byId.has(c.value.id);
  const h = deleting ? hierarchyOf(trial, intake, undoStack) : intake.hierarchy;
  doomed = !deleting ? null
    : h && h.unique ? hierarchySubtree(h, c.value.id)
    : subtreeOf(trial, c.value.id);
  readEditAtmosphere(trial, c, was, doomed);
  recordUndo(trial, c, undoStack, doomed, intake);
  if (c.edit === "DeleteEntity" && h && h.unique && doomed) {
    const rootParent = trial.byId.get(c.value.id)?.parent ?? null;
    if (rootParent !== null) h.children.get(rootParent)?.delete(c.value.id);
    for (const d of doomed) {
      const e = trial.byId.get(d);
      h.children.delete(d);
      trial.byId.delete(d);
      if (e) {
        trial.names.delete(e.name);
        trial.nameToId.delete(e.name);
        h.removed.add(e);
      }
    }
  } else {
    const beforeParent = c.edit === "ModifyEntity" ? trial.byId.get(c.value.id)?.parent ?? null : null;
    applyEdit(trial, c.edit, c.value);
    if (h && h.unique && c.edit === "SpawnEntity") {
      const owned = trial.byId.get(c.value.entity.id);
      if (owned && owned.parent !== undefined && owned.parent !== null) addChild(h, owned.parent, owned.id);
    } else if (h && h.unique && c.edit === "ModifyEntity") {
      moveChild(h, c.value.id, beforeParent, trial.byId.get(c.value.id)?.parent ?? null);
    }
  }
  for (const id of touchedIds([c])) {
    const entity = trial.byId.get(id);
    if (entity) resolveNames(trial, entity);
  }
  bindCommittedRefs(trial, c);
  readEditAtmosphere(trial, c, now, doomed);
  const edit = intake.edits++;
  for (const key of new Set([...was.keys(), ...now.keys()])) {
    if (was.get(key) !== now.get(key)) intake.changedBy.set(key, { op: intake.op, edit, ...atmosphereFrame(op, key) });
  }
}

/** Rebuild `byId`, `names` and `nameToId` from `entities`, where the
 *  per-copy intake before this change rebuilt them, journaling the prior
 *  maps so a refusal keeps the maps the caller had. The record is pushed
 *  before the maps are replaced: record first, then write.
 *  @param {FoldState} trial @param {Intake} intake
 *  @param {((trial: FoldState) => void)[]} undoStack */
function rebuildTrialIndexes(trial, intake, undoStack) {
  const prevById = trial.byId;
  const prevNames = trial.names;
  const prevNameToId = trial.nameToId;
  // Record first, then write: an undo that threw would otherwise leave
  // the prior maps with no record pointing at them.
  undoStack.push((t) => {
    t.byId = prevById;
    t.names = prevNames;
    t.nameToId = prevNameToId;
  });
  trial.byId = new Map(trial.entities.map((e) => [e.id, e]));
  trial.names = new Set(trial.entities.map((e) => e.name));
  trial.nameToId = new Map(trial.entities.map((e) => [e.name, e.id]));
}

/** The child index for a call's deletes, built on its first delete. A
 *  world with duplicate ids or names (a hand-built or unvalidated base)
 *  keeps applyEdit's whole-list filter so every entity of a doomed id
 *  leaves at once. Building the index inside a recorded op journals
 *  dropping it on unwind: earlier spawns and moves in a refused Batch
 *  predate the index and are restored on the entities alone. Those spawn
 *  and move undos read the index when they run, so dropping it is the
 *  simpler state, not the only correct one.
 *  @param {FoldState} trial @param {Intake} intake
 *  @param {((trial: FoldState) => void)[]} undoStack @returns {Hierarchy} */
function hierarchyOf(trial, intake, undoStack) {
  if (intake.hierarchy) return intake.hierarchy;
  const created = (/** @type {Hierarchy} */ h) => {
    // Record first, then write (see rebuildTrialIndexes).
    undoStack.push(() => { intake.hierarchy = null; });
    intake.hierarchy = h;
    return h;
  };
  /** @type {Map<number, Set<number>>} */
  const children = new Map();
  if (intake.rebuildIndexes) return created({ children, removed: new Set(), unique: false });
  const seen = new Set();
  for (const e of trial.entities) {
    if (seen.has(e.id)) return created({ children, removed: new Set(), unique: false });
    seen.add(e.id);
  }
  for (const e of trial.entities) {
    if (e.parent !== undefined && e.parent !== null) addChild({ children }, e.parent, e.id);
  }
  return created({ children, removed: new Set(), unique: true });
}

/** @param {{children: Map<number, Set<number>>}} h @param {number} parent @param {number} id */
function addChild(h, parent, id) {
  let set = h.children.get(parent);
  if (!set) h.children.set(parent, set = new Set());
  set.add(id);
}

/** @param {Hierarchy} h @param {number} id @param {number|null} from @param {number|null} to */
function moveChild(h, id, from, to) {
  if (from === to) return;
  if (from !== null) h.children.get(from)?.delete(id);
  if (to !== null) addChild(h, to, id);
}

/** The subtree of `id` in the child index: the entity and its descendants.
 *  A delete removes the root from its parent's child set and drops every
 *  deleted id's own child set, so no entries of deleted ids remain in it.
 *  @param {Hierarchy} h @param {number} id @returns {Set<number>} */
function hierarchySubtree(h, id) {
  const doomed = new Set([id]);
  const queue = [id];
  for (let i = 0; i < queue.length; i++) {
    for (const child of h.children.get(queue[i]) ?? []) {
      if (!doomed.has(child)) {
        doomed.add(child);
        queue.push(child);
      }
    }
  }
  return doomed;
}

/** Run the journal's records in reverse order, each BEFORE its record is
 *  dropped: an undo that threw after being popped would leave its writes
 *  in the trial with nothing left to restore them. Only the engine's
 *  stack ever made an undo throw, and `ingest` unwinds shallowly now, so
 *  this ordering is the record-first rule applied to the unwind itself.
 *  @param {FoldState} trial @param {((trial: FoldState) => void)[]} undoStack */
function unwind(trial, undoStack) {
  while (undoStack.length > 0) {
    undoStack[undoStack.length - 1](trial);
    undoStack.pop();
  }
}

/** Journal what one edit writes before it runs. A refusal unwinds the
 *  whole top-level op's journal, this record included: a rename before a
 *  bad parent, a spawn or patch whose behavior names nobody. References
 *  are enough wherever applyEdit replaces a value rather than writing
 *  through it.
 * @param {FoldState} trial @param {ClassifiedEdit} c
 * @param {((trial: FoldState) => void)[]} undoStack @param {Set<number>|null} doomed
 * @param {Intake} intake */
function recordUndo(trial, c, undoStack, doomed, intake) {
  switch (c.edit) {
    case "SpawnEntity": {
      const id = c.value?.entity?.id;
      if (trial.byId.has(id)) return;
      const nextEntityId = trial.scene.next_entity_id;
      const parent = c.value.entity.parent ?? null;
      undoStack.push((t) => {
        const owned = t.byId.get(id);
        if (!owned) return;
        const h = intake.hierarchy;
        if (h && h.unique && parent !== null) h.children.get(parent)?.delete(id);
        if (t.entities[t.entities.length - 1] === owned) t.entities.pop();
        else t.entities = t.entities.filter((e) => e !== owned);
        t.byId.delete(id);
        t.names.delete(owned.name);
        t.nameToId.delete(owned.name);
        t.scene.next_entity_id = nextEntityId;
      });
      return;
    }
    case "DeleteEntity": {
      if (doomed === null) return;
      const entities = trial.entities;
      const rootParent = trial.byId.get(c.value.id)?.parent ?? null;
      const h = intake.hierarchy;
      /** @type {{id: number, set: Set<number>}[]} */
      const childSets = [];
      if (h && h.unique) {
        for (const d of doomed) {
          const set = h.children.get(d);
          if (set) childSets.push({ id: d, set });
        }
      }
      /** @type {{id: number, entity: WorldEntity|undefined, hadName: boolean, namedId: number|undefined}[]} */
      const removed = [];
      for (const d of doomed) {
        const e = trial.byId.get(d);
        removed.push({
          id: d,
          entity: e,
          hadName: e ? trial.names.has(e.name) : false,
          namedId: e ? trial.nameToId.get(e.name) : undefined,
        });
      }
      undoStack.push((t) => {
        if (h && h.unique) {
          for (const { id: d, set } of childSets) h.children.set(d, set);
          if (rootParent !== null) addChild(h, rootParent, c.value.id);
          // Not observable in ingest's result today: compaction reads h.removed
          // only after the errors early return, and nothing else reads it.
          // Kept so undo restores the index's removed set exactly.
          for (const r of removed) if (r.entity) h.removed.delete(r.entity);
        } else {
          t.entities = entities;
        }
        for (const r of removed) {
          if (!r.entity) continue;
          t.byId.set(r.id, r.entity);
          if (r.hadName) t.names.add(r.entity.name);
          if (r.namedId !== undefined) t.nameToId.set(r.entity.name, r.namedId);
        }
      });
      return;
    }
    case "ModifyEntity": {
      const target = trial.byId.get(c.value.id);
      if (target === undefined) return;
      const backup = structuredClone(target);
      const origParent = target.parent ?? null;
      const hadName = trial.names.has(target.name);
      const namedId = trial.nameToId.get(target.name);
      undoStack.push((t) => {
        const rec = /** @type {Record<string, any>} */ (target);
        const h = intake.hierarchy;
        if (h && h.unique) moveChild(h, target.id, target.parent ?? null, origParent);
        if (target.name !== backup.name) {
          t.names.delete(target.name);
          t.nameToId.delete(target.name);
          if (hadName) t.names.add(backup.name);
          if (namedId !== undefined) t.nameToId.set(backup.name, namedId);
        }
        for (const key of Object.keys(rec)) delete rec[key];
        Object.assign(rec, backup);
      });
      return;
    }
    case "SetEnvironment": {
      const prev = trial.environment;
      undoStack.push((t) => { t.environment = prev; });
      return;
    }
    case "SetCamera": {
      const prev = trial.camera;
      undoStack.push((t) => { t.camera = prev; });
      return;
    }
    case "SetAmbience": {
      const prev = trial.ambience;
      // Not observable in ingest's result today: undo runs only on a refusal,
      // which returns errors alone, and no check or warning reads ambience.
      // Kept so the trial is restored whole if a reader ever inspects it.
      undoStack.push((t) => { t.ambience = prev; });
      return;
    }
    case "SpawnAudioEmitter":
    case "RemoveAudioEmitter": {
      const name = c.value.name;
      if (typeof name !== "string") return;
      const had = trial.audioEmitters.has(name);
      const prev = trial.audioEmitters.get(name);
      undoStack.push((t) => {
        if (had) t.audioEmitters.set(name, prev);
        else t.audioEmitters.delete(name);
      });
      return;
    }
    case "ModifyWorld": {
      const scene = trial.scene;
      const prev = {
        name: trial.name,
        meta: scene.meta,
        environment: trial.environment,
        camera: trial.camera,
        ambience: trial.ambience,
        hadAvatar: Object.hasOwn(scene, "avatar"),
        avatar: scene.avatar,
        hadSoundtrack: Object.hasOwn(scene, "soundtrack"),
        soundtrack: scene.soundtrack,
        tours: scene.tours,
        creations: scene.creations,
      };
      undoStack.push((t) => {
        t.name = prev.name;
        t.scene.meta = prev.meta;
        t.environment = prev.environment;
        t.camera = prev.camera;
        t.ambience = prev.ambience;
        // Not observable in ingest's result today: undo runs only on a
        // refusal, which returns errors alone, and nothing a later op can
        // send re-reads scene.avatar after a merge to produce an error.
        // Kept so undo restores the scene exactly.
        if (prev.hadAvatar) t.scene.avatar = prev.avatar;
        else delete t.scene.avatar;
        if (prev.hadSoundtrack) t.scene.soundtrack = prev.soundtrack;
        else delete t.scene.soundtrack;
        t.scene.tours = prev.tours;
        t.scene.creations = prev.creations;
      });
      return;
    }
  }
}

/** Note the ext-atmosphere participants an edit can change, before or
 *  after it applies: the environment for SetEnvironment and a ModifyWorld
 *  carrying `environment`, and the entity (or deleted subtree) for an
 *  entity edit. A spawn's id is unheld before it and its own after it; a
 *  delete leaves its doomed ids unheld after it.
 * @param {FoldState} trial @param {ClassifiedEdit} c
 * @param {Map<string, string>} out @param {Set<number>|null} doomed */
function readEditAtmosphere(trial, c, out, doomed) {
  switch (c.edit) {
    case "SetEnvironment":
      environmentAtmosphereParticipants(trial.environment, out);
      return;
    case "ModifyWorld": {
      const patch = c.value?.patch;
      if (patch !== null && typeof patch === "object" && "environment" in patch) {
        environmentAtmosphereParticipants(trial.environment, out);
      }
      return;
    }
    case "SpawnEntity":
      entityAtmosphereParticipants(trial.byId.get(c.value?.entity?.id), out);
      return;
    case "ModifyEntity":
      entityAtmosphereParticipants(trial.byId.get(c.value.id), out);
      return;
    case "DeleteEntity":
      // Not observable in ingest's result today: cross-field rules query only
      // live entities, and a respawn or later edit notes its own participants.
      // Kept so changedBy records deletions per the Intake contract.
      if (doomed !== null) {
        for (const d of doomed) entityAtmosphereParticipants(trial.byId.get(d), out);
      }
      return;
  }
}

/** Record a spawn's name → id write in the intake's max-heap, so an idless
 *  spawn reads the largest id any name in `spawned` currently holds in
 *  amortized O(log n) instead of scanning every spawned name.
 * @param {Intake} intake @param {string} name @param {number} id */
function noteSpawnedId(intake, name, id) {
  if (Number.isNaN(id)) {
    intake.spawnedNaN.add(name);
    return;
  }
  intake.spawnedNaN.delete(name);
  const heap = intake.spawnedHeap;
  const entry = { name, id };
  heap.push(entry);
  let i = heap.length - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (heap[p].id >= id) break;
    heap[i] = heap[p];
    i = p;
  }
  heap[i] = entry;
}

/** The largest id currently held by a name in `spawned` (or -Infinity).
 * @param {Intake} intake @returns {number} */
function maxSpawnedId(intake) {
  if (intake.spawnedNaN.size > 0) return NaN;
  const heap = intake.spawnedHeap;
  const spawned = intake.spawned;
  while (heap.length > 0 && !Object.is(spawned[heap[0].name], heap[0].id)) {
    const last = heap.pop();
    if (last === undefined || heap.length === 0) break;
    let i = 0;
    while (true) {
      const l = 2 * i + 1;
      if (l >= heap.length) break;
      const r = l + 1;
      const c = r < heap.length && heap[r].id > heap[l].id ? r : l;
      if (heap[c].id <= last.id) break;
      heap[i] = heap[c];
      i = c;
    }
    heap[i] = last;
  }
  return heap.length > 0 ? heap[0].id : -Infinity;
}

/** An op of the one kind `Batch`, as `bindOp` would read it.
 * @param {any} op @returns {boolean} */
function isBatchOp(op) {
  return op !== null && typeof op === "object" && !Array.isArray(op)
    && Object.keys(op).length === 1 && "Batch" in op;
}

/** What the batch left that validation warns about and never refuses
 *  (spec/session.md "Authoring": warnings come back on the receipt): a
 *  behavior whose target the world no longer holds — a `LookAt` target or
 *  an `Orbit` center whose entity a delete took — in the words the Rust
 *  crate's validation uses, so a receipt reads the same from every
 *  reference.
 *  @param {FoldState} state @returns {string[]} */
function receiptWarnings(state) {
  /** @type {string[]} */
  const warnings = [];
  for (const entity of state.entities) {
    const behaviors = /** @type {any} */ (entity).behaviors;
    for (const behavior of Array.isArray(behaviors) ? behaviors : []) {
      if (behavior === null || typeof behavior !== "object") continue;
      let kind, target;
      if (behavior.LookAt && typeof behavior.LookAt === "object") {
        kind = "look_at";
        target = behavior.LookAt.target;
      } else if (behavior.Orbit && typeof behavior.Orbit === "object") {
        kind = "orbit";
        target = behavior.Orbit.center;
      } else {
        continue;
      }
      let gone;
      if (typeof target === "number" && !state.byId.has(target)) gone = `entity ${target}`;
      else if (typeof target === "string" && !state.nameToId.has(target)) gone = `'${target}'`;
      else continue;
      warnings.push(
        `Entity '${entity.name}' has a ${kind} behavior targeting ${gone}, which is not in the world (it looks at nothing until retargeted or dropped)`,
      );
    }
  }
  return warnings;
}

/** Names to ids, ids for spawns, merged struct patches — in place.
 * @param {FoldState} trial @param {any} op @param {Intake} intake */
function bindOp(trial, op, intake) {
  const spawned = intake.spawned;
  if (op === null || typeof op !== "object" || Array.isArray(op)) {
    throw new Error('an op is an object like {"SpawnEntity": {…}}');
  }
  const kinds = Object.keys(op);
  if (kinds.length !== 1) throw new Error(`an op holds exactly one kind, one of: ${[...EDIT_KEYS].join(", ")}`);
  const kind = kinds[0];
  const body = op[kind];
  /** @param {any} ref @returns {any} */
  const resolve = (ref) => {
    if (typeof ref !== "string") return ref;
    // The name it names now: the trial already holds the batch's earlier
    // ops, its spawns, renames and deletes too.
    const id = trial.nameToId.get(ref);
    if (id === undefined) throw new Error(`no entity is named "${ref}"`);
    return id;
  };
  // Top-level bindable entity refs (today: `parent`) bind at op intake,
  // before the op applies; behavior refs bind after, against the spawned
  // world (resolveNames) — the same list, walked per pass.
  /** @param {any} value */
  const bindTopLevelRefs = (value) => {
    for (const ref of refsOf("entity", "bindable")) {
      if (ref.path.length === 1) walkRefPath(value, ref.path, 0, (current, set) => set(resolve(current)));
    }
  };
  switch (kind) {
    case "SpawnEntity": {
      const entity = body?.entity;
      if (entity === null || typeof entity !== "object") throw new Error('SpawnEntity needs an "entity" object');
      if (entity.id === undefined || entity.id === null) {
        entity.id = Math.max(trial.scene.next_entity_id, maxSpawnedId(intake) + 1);
      } else if (typeof entity.id !== "number") {
        throw new Error("a new entity's id is a number, or left out to get one");
      }
      bindTopLevelRefs(entity);
      if (typeof entity.name === "string") {
        spawned[entity.name] = entity.id;
        noteSpawnedId(intake, entity.name, entity.id);
      }
      return;
    }
    case "ModifyEntity": {
      body.id = resolve(body.id);
      const current = trial.byId.get(body.id);
      const patch = body.patch;
      if (patch && typeof patch === "object") {
        bindTopLevelRefs(patch);
        // Merged even where the entity holds no such field: a patch
        // merged into nothing loses its nulls at every depth (RFC 7396).
        for (const field of ["transform", "material", "light"]) {
          if (patch[field] && typeof patch[field] === "object" && !Array.isArray(patch[field])) {
            patch[field] = mergePatch(current?.[field], patch[field]);
          }
        }
      }
      return;
    }
    case "DeleteEntity":
      body.id = resolve(body.id);
      return;
    case "SetEnvironment":
      if (body?.env && typeof body.env === "object" && !Array.isArray(body.env)) {
        body.env = mergePatch(trial.environment, body.env);
      }
      return;
    case "ModifyWorld": {
      const patch = body?.patch;
      if (patch && typeof patch === "object") {
        // The avatar's marked refs (today: `model_entity`) bind like any
        // other — a name where an entity id goes resolves at intake.
        if (patch.avatar && typeof patch.avatar === "object") {
          eachRef("avatar", patch.avatar, (current, set) => set(resolve(current)));
        }
        // The five merged fields read straight off the trial: toManifest
        // would clone every entity only for mergePatch to clone these five.
        for (const field of /** @type {const} */ (["meta", "environment", "camera", "avatar", "soundtrack"])) {
          if (patch[field] && typeof patch[field] === "object" && !Array.isArray(patch[field])) {
            const current = field === "meta"
              ? { ...(trial.scene.meta ?? {}), name: trial.name }
              : field === "environment" || field === "camera"
                ? trial[field] ?? undefined
                : trial.scene[field];
            patch[field] = mergePatch(current, patch[field]);
          }
        }
      }
      return;
    }
    case "Batch":
      return; // taken inner op by inner op (takeOp), never bound whole
    default:
      if (!EDIT_KEYS.has(kind)) {
        throw new Error(`"${kind}" isn't an op kind; the format has: ${[...EDIT_KEYS].join(", ")}`);
      }
  }
}

/** Strict authoring validation for a known ext-cinematography 0.4 track.
 * This deliberately does not evaluate tracks; runtime readers still preserve
 * and ignore them when they do not implement the extension.
 * @param {any} block */
function validateCinematographyTrack(block) {
  if (block === null || typeof block !== "object" || Array.isArray(block) || !("track" in block)) return;
  const root = "/ext-cinematography/track";
  /** @type {(path: string, message: string) => never} */
  const fail = (path, message) => { throw new Error(`${path}: ${message}`); };
  /** @type {(value: any, path: string) => any} */
  const object = (value, path) => {
    if (value === null || typeof value !== "object" || Array.isArray(value)) fail(path, "expected an object");
    return value;
  };
  /** @type {(value: any, allowed: string[], path: string) => void} */
  const known = (value, allowed, path) => {
    for (const key of Object.keys(value)) if (!allowed.includes(key)) fail(`${path}/${key}`, "unknown track field");
  };
  /** @type {(value: any, field: string, path: string) => number} */
  const number = (value, field, path) => {
    const pointer = `${path}/${field}`;
    if (!(field in value)) fail(pointer, `${field} is required`);
    if (typeof value[field] !== "number" || !Number.isFinite(value[field])) fail(pointer, "expected a finite number");
    return value[field];
  };
  /** @type {(value: any, field: string, path: string, allowed: string[], fallback: string) => string} */
  const enumValue = (value, field, path, allowed, fallback) => {
    if (value[field] === undefined) return fallback;
    const pointer = `${path}/${field}`;
    if (typeof value[field] !== "string") fail(pointer, "expected a string enum");
    if (!allowed.includes(value[field])) fail(pointer, `expected ${allowed.join(", ")}`);
    return value[field];
  };
  const track = object(block.track, root);
  known(track, ["clip", "pre", "post", "channels"], root);
  /** @type {number|undefined} */
  let start;
  /** @type {number|undefined} */
  let end;
  const explicitClip = track.clip !== undefined;
  if (explicitClip) {
    const path = `${root}/clip`;
    const clip = object(track.clip, path);
    known(clip, ["start_s", "end_s"], path);
    start = number(clip, "start_s", path);
    end = number(clip, "end_s", path);
    if (start > end) fail(`${path}/end_s`, "clip end_s must not precede start_s");
  }
  const pre = enumValue(track, "pre", root, ["hold", "base", "loop"], "hold");
  const post = enumValue(track, "post", root, ["hold", "base", "loop"], "hold");
  const channelsPath = `${root}/channels`;
  if (!("channels" in track)) fail(channelsPath, "channels is required");
  const channels = object(track.channels, channelsPath);
  known(channels, ["translation", "rotation", "scale"], channelsPath);
  if (Object.keys(channels).length === 0) fail(channelsPath, "at least one channel is required");
  for (const name of ["translation", "rotation", "scale"]) {
    if (channels[name] === undefined) continue;
    const channelPath = `${channelsPath}/${name}`;
    if (!Array.isArray(channels[name])) fail(channelPath, "a channel must be an array of keys");
    if (channels[name].length === 0) fail(channelPath, "a channel must contain at least one key");
    /** @type {number|undefined} */
    let previous;
    channels[name].forEach((/** @type {any} */ keyValue, /** @type {number} */ index) => {
      const keyPath = `${channelPath}/${index}`;
      const key = object(keyValue, keyPath);
      known(key, ["time_s", "value", "interpolation", "easing"], keyPath);
      const time = number(key, "time_s", keyPath);
      if (!explicitClip) {
        start = start === undefined ? time : Math.min(start, time);
        end = end === undefined ? time : Math.max(end, time);
      }
      if (previous !== undefined && time <= previous) fail(`${keyPath}/time_s`, "key times must be strictly increasing");
      previous = time;
      const valuePath = `${keyPath}/value`;
      if (!("value" in key)) fail(valuePath, "value is required");
      if (!Array.isArray(key.value)) fail(valuePath, "value must be an array of three numbers");
      if (key.value.length !== 3) fail(valuePath, "value must contain exactly three numbers");
      key.value.forEach((/** @type {any} */ component, /** @type {number} */ axis) => {
        if (typeof component !== "number" || !Number.isFinite(component)) fail(`${valuePath}/${axis}`, "value components must be finite numbers");
      });
      enumValue(key, "interpolation", keyPath, ["linear", "step"], "linear");
      enumValue(key, "easing", keyPath, ["linear", "ease_in", "ease_out", "ease_in_out"], "linear");
    });
  }
  if (start === end && start !== undefined) {
    if (pre === "loop") fail(`${root}/pre`, "loop requires a nonzero clip duration");
    if (post === "loop") fail(`${root}/post`, "loop requires a nonzero clip duration");
  }
}

/** The fields an `ext-about` block holds on an entity and on a creation
 * definition (spec/extensions/about.md). */
const EXT_ABOUT_DESCRIPTION_FIELDS = ["description"];
/** The fields an `ext-about` block holds on `meta`: the world's setting. */
const EXT_ABOUT_SETTING_FIELDS = ["era", "region", "genre", "tone", "naming", "notes"];

/** Strict authoring for an `ext-about` block: a key the page does not
 * name for where the block sits is refused at its pointer, relative to
 * the entity or patch the op carries; values are carried unchecked, and
 * a block that is not an object holds no key.
 * @param {any} host @param {string[]} allowed @param {string} at */
function validateAbout(host, allowed, at) {
  const block = host?.["ext-about"];
  if (block === null || typeof block !== "object" || Array.isArray(block)) return;
  for (const key of Object.keys(block)) {
    if (!allowed.includes(key)) throw new Error(`${at}/ext-about/${key}: unknown ext-about field`);
  }
}

/** The `ext-about` check on an entity or entity patch at `at`, and on each
 * override patch its `instance_of` carries, which takes the entity's rule.
 * @param {any} entity @param {string} at */
function validateAboutEntity(entity, at) {
  validateAbout(entity, EXT_ABOUT_DESCRIPTION_FIELDS, at);
  const overrides = entity?.instance_of?.overrides;
  if (!Array.isArray(overrides)) return;
  overrides.forEach((/** @type {any} */ o, /** @type {number} */ k) => {
    validateAboutEntity(o?.patch, `${at}/instance_of/overrides/${k}/patch`);
  });
}

// ---------------------------------------------------------------------------
// ext-atmosphere: the implementing authority (spec/extensions/atmosphere.md,
// "Intake"). Value checks on the block each op commits, cross-field checks
// on the batch, and warnings about the at-rest copies on the receipt.
// ---------------------------------------------------------------------------

/** @param {unknown} v @returns {v is Record<string, any>} */
const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** @type {(path: string, message: string) => never} */
const atmosphereFail = (path, message) => { throw new Error(`${path}: ${message}`); };

/** @param {any} value @param {string[]} allowed @param {string} path */
function atmosphereKnown(value, allowed, path) {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) atmosphereFail(`${path}/${key}`, "unknown ext-atmosphere field");
  }
}

/** @param {any} value @param {string} path @returns {Record<string, any>} */
function atmosphereObject(value, path) {
  if (!isPlainObject(value)) atmosphereFail(path, "expected an object");
  return /** @type {Record<string, any>} */ (value);
}

/** A finite number within `[lo, hi]` (or `[lo, hi)` when `open`), at `path`.
 * @param {any} value @param {string} path @param {number} lo @param {number} hi @param {boolean} [open] */
function atmosphereNumber(value, path, lo = -Infinity, hi = Infinity, open = false) {
  if (typeof value !== "number" || !Number.isFinite(value)) atmosphereFail(path, "expected a finite number");
  if (value < lo || value > hi || (open && value === hi)) {
    if (hi === Infinity) atmosphereFail(path, `expected a number of at least ${lo}`);
    atmosphereFail(path, `expected a number in [${lo}, ${hi}${open ? ")" : "]"}`);
  }
}

/** @param {any} value @param {string} path */
function atmosphereColor(value, path) {
  if (!Array.isArray(value)) atmosphereFail(path, "a colour must be an array of four numbers");
  if (value.length !== 4) atmosphereFail(path, "a colour must contain exactly four numbers");
  value.forEach((/** @type {any} */ c, /** @type {number} */ n) => {
    if (typeof c !== "number" || !Number.isFinite(c) || c < 0 || c > 1) {
      atmosphereFail(`${path}/${n}`, "colour components must be numbers in [0, 1]");
    }
  });
}

const ATMOSPHERE_KEY_COLORS = ["background_color", "zenith_color", "horizon_color", "ambient_color", "fog_color", "sun_color"];
const ATMOSPHERE_KEY_FIELDS = ["hour", ...ATMOSPHERE_KEY_COLORS, "ambient_intensity", "fog_density", "sun_illuminance"];

/** The environment's `ext-atmosphere` block, read strictly: every value
 * check of the page's Intake. `at` is the frame of the op that carries the
 * environment (`""` for a SetEnvironment's env, `/environment` for a
 * ModifyWorld's patch); absent or `null`, there is no block to check.
 * @param {any} block @param {string} at */
function validateAtmosphereEnvironment(block, at) {
  if (block === undefined || block === null) return;
  const root = `${at}/ext-atmosphere`;
  atmosphereObject(block, root);
  atmosphereKnown(block, ["sky", "time_of_day", "keys"], root);
  if (block.sky !== undefined) {
    const path = `${root}/sky`;
    const sky = atmosphereObject(block.sky, path);
    atmosphereKnown(sky, ["preset", "zenith_color", "horizon_color"], path);
    if (sky.preset !== undefined && typeof sky.preset !== "string") atmosphereFail(`${path}/preset`, "expected a string");
    for (const f of ["zenith_color", "horizon_color"]) {
      if (sky[f] !== undefined) atmosphereColor(sky[f], `${path}/${f}`);
    }
  }
  if (block.time_of_day !== undefined) {
    const path = `${root}/time_of_day`;
    const tod = atmosphereObject(block.time_of_day, path);
    atmosphereKnown(tod, ["start_hour", "rate"], path);
    if (!("start_hour" in tod)) atmosphereFail(`${path}/start_hour`, "start_hour is required");
    atmosphereNumber(tod.start_hour, `${path}/start_hour`, 0, 24);
    if (tod.rate !== undefined) atmosphereNumber(tod.rate, `${path}/rate`);
  }
  if (block.keys !== undefined) {
    const path = `${root}/keys`;
    if (!Array.isArray(block.keys)) atmosphereFail(path, "expected an array of keys");
    /** @type {number|undefined} */
    let previous;
    block.keys.forEach((/** @type {any} */ value, /** @type {number} */ i) => {
      const keyPath = `${path}/${i}`;
      const key = atmosphereObject(value, keyPath);
      atmosphereKnown(key, ATMOSPHERE_KEY_FIELDS, keyPath);
      if (!("hour" in key)) atmosphereFail(`${keyPath}/hour`, "hour is required");
      atmosphereNumber(key.hour, `${keyPath}/hour`, 0, 24, true);
      if (previous !== undefined && key.hour <= previous) {
        atmosphereFail(`${keyPath}/hour`, "key hours must be strictly increasing");
      }
      previous = key.hour;
      for (const f of ATMOSPHERE_KEY_COLORS) if (key[f] !== undefined) atmosphereColor(key[f], `${keyPath}/${f}`);
      for (const f of ["ambient_intensity", "fog_density"]) {
        if (key[f] !== undefined) atmosphereNumber(key[f], `${keyPath}/${f}`);
      }
      if (key.sun_illuminance !== undefined) atmosphereNumber(key.sun_illuminance, `${keyPath}/sun_illuminance`, 0);
    });
    const horizon = (isPlainObject(block.sky) && block.sky.horizon_color !== undefined)
      || block.keys.some((/** @type {any} */ k) => k.horizon_color !== undefined);
    if (horizon) {
      block.keys.forEach((/** @type {any} */ k, /** @type {number} */ i) => {
        if (k.background_color !== undefined) {
          atmosphereFail(`${path}/${i}/background_color`,
            "a key carries no background_color while the sky or a key carries horizon_color");
        }
      });
    }
  }
}

/** An entity's `ext-atmosphere` block, read strictly: the sun block's
 * value checks. Pointers are relative to the entity or patch the op
 * carries; absent or `null`, there is no block to check.
 * @param {any} block */
function validateAtmosphereEntity(block) {
  if (block === undefined || block === null) return;
  const root = "/ext-atmosphere";
  atmosphereObject(block, root);
  atmosphereKnown(block, ["sun"], root);
  if (block.sun === undefined) return;
  const path = `${root}/sun`;
  const sun = atmosphereObject(block.sun, path);
  atmosphereKnown(sun, ["illuminance", "color", "altitude_deg", "azimuth_deg", "latitude_deg", "declination_deg"], path);
  if (!("illuminance" in sun)) atmosphereFail(`${path}/illuminance`, "illuminance is required");
  atmosphereNumber(sun.illuminance, `${path}/illuminance`, 0);
  if (sun.color !== undefined) atmosphereColor(sun.color, `${path}/color`);
  if (sun.altitude_deg !== undefined || sun.azimuth_deg !== undefined) {
    for (const [f, other] of [["altitude_deg", "azimuth_deg"], ["azimuth_deg", "altitude_deg"]]) {
      if (!(f in sun)) atmosphereFail(`${path}/${f}`, `${f} is required with ${other}`);
    }
    for (const f of ["latitude_deg", "declination_deg"]) {
      if (sun[f] !== undefined) atmosphereFail(`${path}/${f}`, `a fixed-form sun block takes no ${f}`);
    }
    atmosphereNumber(sun.altitude_deg, `${path}/altitude_deg`, -90, 90);
    atmosphereNumber(sun.azimuth_deg, `${path}/azimuth_deg`);
  } else {
    if (!("latitude_deg" in sun)) atmosphereFail(`${path}/latitude_deg`, "latitude_deg is required in the hour form");
    atmosphereNumber(sun.latitude_deg, `${path}/latitude_deg`, -90, 90);
    if (sun.declination_deg !== undefined) atmosphereNumber(sun.declination_deg, `${path}/declination_deg`, -90, 90);
  }
}

/** A value as text for comparing two worlds; absent is its own value.
 * @param {any} v */
const atmosphereText = (v) => (v === undefined ? "" : canonicalJson(v));

/** @param {any} light */
const isDirectional = (light) => isPlainObject(light) && (light.light_type ?? "directional") === "directional";

/** What ext-atmosphere's cross-field rules read, as text by participant:
 * the environment block's `keys` and `time_of_day`, and per entity its
 * sun block (`sun:<id>`) and its light (`light:<id>`: the light's type,
 * or none). A participant that is absent is left out.
 * @param {FoldState} state @returns {Map<string, string>} */
function atmosphereParticipants(state) {
  /** @type {Map<string, string>} */
  const out = new Map();
  environmentAtmosphereParticipants(state.environment, out);
  for (const entity of state.entities) entityAtmosphereParticipants(entity, out);
  return out;
}

/** The environment's ext-atmosphere participants (`keys`, `time_of_day`).
 * @param {any} environment @param {Map<string, string>} out */
function environmentAtmosphereParticipants(environment, out) {
  const block = environment?.["ext-atmosphere"];
  if (isPlainObject(block)) {
    if (block.keys !== undefined) out.set("keys", atmosphereText(block.keys));
    if (block.time_of_day !== undefined) out.set("time_of_day", atmosphereText(block.time_of_day));
  }
}

/** One entity's ext-atmosphere participants (`sun:<id>`, `light:<id>`).
 * @param {any} entity @param {Map<string, string>} out */
function entityAtmosphereParticipants(entity, out) {
  if (!isPlainObject(entity)) return;
  const sun = entity["ext-atmosphere"]?.sun;
  if (sun !== undefined) out.set(`sun:${entity.id}`, atmosphereText(sun));
  const light = entity.light;
  out.set(`light:${entity.id}`, isPlainObject(light) ? String(light.light_type ?? "directional") : "none");
}

/** The frame an edit gives a participant's pointer: what the edit
 * carries the environment or the entity in, as the value checks'
 * pointers. The edit is never a `Batch`: `takeOp` notes its inner ops.
 * @param {any} op @param {string} key @returns {{frame: string, kind: string}} */
function atmosphereFrame(op, key) {
  const [kind] = Object.keys(op);
  if (key === "keys" || key === "time_of_day") return { frame: kind === "ModifyWorld" ? "/environment" : "", kind };
  if (key.startsWith("light:")) {
    const light = kind === "ModifyEntity" ? op.ModifyEntity?.patch?.light : op[kind]?.entity?.light;
    return { frame: isPlainObject(light) ? "/light/light_type" : "/light", kind };
  }
  return { frame: "", kind };
}

/** The page's three cross-field refusals, each firing only when the batch
 * changed one of its participants — the value differs between the world
 * before the batch and the world it leaves — and reported on the last
 * edit that changed one, at whatever depth of `Batch` it sits.
 * @param {FoldState} trial @param {Map<string, string>} before @param {Map<string, string>} after
 * @param {Map<string, AtmosphereChange>} changedBy @returns {string[]} */
function atmosphereCrossFieldErrors(trial, before, after, changedBy) {
  /** @type {string[]} */
  const errors = [];
  /** @param {string} key */
  const changed = (key) => before.get(key) !== after.get(key);
  /** The last edit among `keys` that changed one of them. @param {string[]} keys */
  const lastOf = (keys) => keys.filter(changed).map((k) => ({ key: k, ...changedBy.get(k) }))
    .filter((c) => c.edit !== undefined)
    .reduce((/** @type {any} */ a, c) => (a === null || /** @type {number} */ (c.edit) >= a.edit ? c : a), null);
  const block = /** @type {any} */ (trial.environment)?.["ext-atmosphere"];
  const hasTod = isPlainObject(block) && block.time_of_day !== undefined;
  const suns = trial.entities.filter((e) => isPlainObject(e) && /** @type {any} */ (e)["ext-atmosphere"]?.sun !== undefined);

  // Keys, or an hour-form sun block, with no time_of_day block.
  if (!hasTod && isPlainObject(block) && block.keys !== undefined) {
    const by = lastOf(["keys", "time_of_day"]);
    if (by) errors.push(`op ${by.op}: ${by.frame}/ext-atmosphere/time_of_day: keys need a time_of_day block`);
  }
  if (!hasTod) {
    for (const e of suns) {
      const sun = /** @type {any} */ (e)["ext-atmosphere"].sun;
      if (isPlainObject(sun) && (sun.altitude_deg !== undefined || sun.azimuth_deg !== undefined)) continue;
      const by = lastOf([`sun:${e.id}`, "time_of_day"]);
      if (!by) continue;
      errors.push(by.key === "time_of_day"
        ? `op ${by.op}: ${by.frame}/ext-atmosphere/time_of_day: entity ${e.id}'s hour-form sun block needs a time_of_day block`
        : `op ${by.op}: /ext-atmosphere/sun: an hour-form sun block needs the environment's time_of_day block`);
    }
  }
  // More than one light with a sun block.
  if (suns.length > 1) {
    const by = lastOf(suns.map((e) => `sun:${e.id}`));
    if (by) {
      const other = suns.map((e) => e.id).filter((id) => `sun:${id}` !== by.key).sort((a, b) => a - b)[0];
      errors.push(`op ${by.op}: /ext-atmosphere/sun: a second sun block: entity ${other} already carries one`);
    }
  }
  // A sun block on an entity without a directional light.
  for (const e of suns) {
    if (isDirectional(/** @type {any} */ (e).light)) continue;
    const by = lastOf([`light:${e.id}`, `sun:${e.id}`]);
    if (!by) continue;
    // One edit that changed both (a spawn) is reported at the block.
    const sunBy = changed(`sun:${e.id}`) ? changedBy.get(`sun:${e.id}`) : undefined;
    const pointer = sunBy && sunBy.edit === by.edit ? "/ext-atmosphere/sun" : by.frame;
    errors.push(`op ${by.op}: ${pointer}: a sun block needs a directional light`);
  }
  return errors;
}

/** A number for a warning: four places, no trailing zeros. @param {number} n */
const atmosphereShow = (n) => String(Math.round(n * 1e4) / 1e4 + 0);
/** @param {any} v @returns {string} */
const atmosphereShowValue = (v) => (Array.isArray(v) ? `[${v.map(atmosphereShow).join(", ")}]` : atmosphereShow(v));

/** The at-rest copies the world the batch leaves holds untrue, or absent,
 * against what its block gives at t = 0 within the `environment_at`
 * tolerances (spec/extensions/atmosphere.md, "The at-rest copies" and
 * "Intake"), and sun keys in a world with no sun block. Only the driven
 * sun's copies are compared. Warnings never refuse.
 * @param {FoldState} state @returns {string[]} */
function atmosphereWarnings(state) {
  const env = /** @type {any} */ (state.environment);
  const block = isPlainObject(env) ? env["ext-atmosphere"] : undefined;
  /** @type {string[]} */
  const out = [];
  const at0 = environmentAt(state, 0);
  /** @param {string} copy @param {any} held @param {any} gives @param {(a: any, b: any) => boolean} close */
  const compare = (copy, held, gives, close) => {
    if (gives === null || gives === undefined) return;
    if (held === undefined || held === null) {
      out.push(`ext-atmosphere: ${copy} is absent, but the block gives ${atmosphereShowValue(gives)} at t = 0`);
    } else if (!close(held, gives)) {
      out.push(`ext-atmosphere: ${copy} is ${atmosphereShowValue(held)}, but the block gives ${atmosphereShowValue(gives)} at t = 0 (an untrue at-rest copy)`);
    }
  };
  /** @param {number} tol @returns {(a: any, b: any) => boolean} */
  const colorClose = (tol) => (a, b) => Array.isArray(a) && a.length === 4
    && a.every((/** @type {any} */ c, /** @type {number} */ n) => typeof c === "number" && Math.abs(c - b[n]) <= tol);
  /** @type {(a: any, b: number) => boolean} */
  const luxClose = (a, b) => typeof a === "number" && Math.abs(a - b) <= Math.max(1e-6 * Math.abs(b), 1e-3);
  /** @type {(a: any, b: number) => boolean} */
  const densityClose = (a, b) => typeof a === "number" && Math.abs(a - b) <= 1e-6;

  // The environment's copies, and the sun keys, are tied to its block.
  const keys = isPlainObject(block) && Array.isArray(block.keys) ? block.keys.filter(isPlainObject) : [];
  if (isPlainObject(block)) {
    if (isPlainObject(block.time_of_day)) {
      const meta = /** @type {any} */ (state.scene)?.meta;
      compare("meta.time_of_day", meta?.time_of_day, at0.hour, (a, b) => {
        if (typeof a !== "number") return false;
        const d = Math.abs(a - b) % 24;
        return Math.min(d, 24 - d) <= 5e-5;
      });
    }
    compare("environment.background_color", env.background_color, at0.background_color, colorClose(1e-4));
    compare("environment.ambient_color", env.ambient_color, at0.ambient_color, colorClose(1e-4));
    compare("environment.ambient_intensity", env.ambient_intensity, at0.ambient_intensity, luxClose);
    compare("environment.fog_color", env.fog_color, at0.fog_color, colorClose(1e-4));
    compare("environment.fog_density", env.fog_density, at0.fog_density, densityClose);
  }

  // The driven sun's copies are tied to its own block, whatever the
  // environment holds: the entity the evaluator drove is the first with
  // that id in the document, as environmentAt reads it.
  const driven = at0.sun
    ? /** @type {any} */ (state.entities.find((e) => isPlainObject(e) && e.id === at0.sun?.id))
    : undefined;
  if (at0.sun && isPlainObject(driven) && isPlainObject(driven.light)) {
    const entity = driven;
    const light = entity.light;
    const who = `entity '${entity.name}'`;
    const beam = at0.sun.direction;
    compare(`${who} light.direction`, light.direction, beam, (a, b) => {
      if (!Array.isArray(a) || a.length !== 3 || !a.every((/** @type {any} */ c) => typeof c === "number")) return false;
      const len = Math.hypot(a[0], a[1], a[2]);
      if (!(len > 0)) return false;
      const cos = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / len;
      return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI <= 1e-3;
    });
    compare(`${who} light.intensity`, light.intensity, at0.sun.illuminance, luxClose);
    const colorCovered = entity["ext-atmosphere"]?.sun?.color !== undefined || keys.some((k) => k.sun_color !== undefined);
    if (colorCovered) compare(`${who} light.color`, light.color, at0.sun.color, colorClose(1e-4));
  }
  if (!state.entities.some((e) => isPlainObject(e) && /** @type {any} */ (e)["ext-atmosphere"]?.sun !== undefined)) {
    for (const f of ["sun_illuminance", "sun_color"]) {
      if (keys.some((k) => k[f] !== undefined)) {
        out.push(`ext-atmosphere: a key carries ${f}, but no light carries a sun block; it lights nothing until one does`);
      }
    }
  }
  return out;
}

/** Refuse keys the format would drop, with a path to each. Takes one op
 *  that is not a `Batch`: `takeOp` reads a `Batch`'s inner ops one by one.
 * @param {any} op */
function strictOp(op) {
  /** @type {string[]} */
  const unknown = [];
  /** @param {any} object @param {Set<string>} allowed @param {string} path */
  const check = (object, allowed, path) => {
    if (object === null || typeof object !== "object") return;
    for (const key of Object.keys(object)) {
      if (allowed.has(key)) continue;
      if (key.startsWith("ext-") && REGISTERED_EXTENSIONS.includes(key)) continue;
      unknown.push(`${path}/${key}`);
    }
  };
  /** @param {any} entity @param {string} path @param {boolean} isPatch */
  const checkEntity = (entity, path, isPatch) => {
    const keys = new Set(ENTITY_KEYS);
    if (isPatch) keys.delete("id");
    check(entity, keys, path);
    check(entity?.transform, TRANSFORM_KEYS, `${path}/transform`);
    check(entity?.material, MATERIAL_KEYS, `${path}/material`);
    check(entity?.light, LIGHT_KEYS, `${path}/light`);
    validateCinematographyTrack(entity?.["ext-cinematography"]);
    validateAboutEntity(entity, "");
    validateAtmosphereEntity(entity?.["ext-atmosphere"]);
  };
  const [kind] = Object.keys(op);
  const body = op[kind];
  switch (kind) {
    case "SpawnEntity":
      check(body, new Set(["entity"]), `/${kind}`);
      checkEntity(body.entity, `/${kind}/entity`, false);
      break;
    case "ModifyEntity":
      check(body, new Set(["id", "patch"]), `/${kind}`);
      checkEntity(body.patch, `/${kind}/patch`, true);
      break;
    case "DeleteEntity":
      check(body, new Set(["id"]), `/${kind}`);
      break;
    case "SetEnvironment":
      check(body?.env, ENVIRONMENT_KEYS, `/${kind}/env`);
      validateAtmosphereEnvironment(body?.env?.["ext-atmosphere"], "");
      break;
    case "SetCamera":
      check(body?.camera, CAMERA_KEYS, `/${kind}/camera`);
      break;
    case "ModifyWorld":
      check(body?.patch, new Set(WORLD_PATCH_KEYS), `/${kind}/patch`);
      check(body?.patch?.meta, META_KEYS, `/${kind}/patch/meta`);
      check(body?.patch?.environment, ENVIRONMENT_KEYS, `/${kind}/patch/environment`);
      check(body?.patch?.camera, CAMERA_KEYS, `/${kind}/patch/camera`);
      validateAbout(body?.patch?.meta, EXT_ABOUT_SETTING_FIELDS, "/meta");
      validateAtmosphereEnvironment(body?.patch?.environment?.["ext-atmosphere"], "/environment");
      if (Array.isArray(body?.patch?.creations)) {
        body.patch.creations.forEach((/** @type {any} */ creation, /** @type {number} */ i) => {
          if (creation !== null && typeof creation === "object") {
            validateAbout(creation, EXT_ABOUT_DESCRIPTION_FIELDS, `/creations/${i}`);
            if (Array.isArray(creation.parts)) {
              creation.parts.forEach((/** @type {any} */ part, /** @type {number} */ j) => {
                validateAboutEntity(part, `/creations/${i}/parts/${j}`);
              });
            }
          }
        });
      }
      break;
  }
  if (unknown.length > 0) {
    throw new Error(unknown.map((p) => `${p} is not a field of the format`).join("; "));
  }
}

// ---------------------------------------------------------------------------
// The canonical text of a manifest (spec/package.md "Canonical text")
// ---------------------------------------------------------------------------

/**
 * A manifest as its canonical text: what an authority writes to
 * `manifest.json`, so that the same world is always the same bytes —
 * small diffs, ordinary git merges, a `world_sha256` that means
 * something. Members sorted by code point, null members left out,
 * entities in id order, two-space indentation, arrays of plain values
 * on one line, numbers in their shortest form (integral values without a
 * fraction), a trailing newline.
 * @param {WorldManifest} manifest
 * @returns {string}
 */
export function manifestText(manifest) {
  const world = structuredClone(manifest);
  if (Array.isArray(world.entities)) world.entities.sort((a, b) => a.id - b.id);
  return canonicalPretty(world, 0) + "\n";
}

/** @param {any} value @param {number} depth @returns {string} */
function canonicalPretty(value, depth) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  const pad = "  ".repeat(depth);
  const inner = "  ".repeat(depth + 1);
  if (Array.isArray(value)) {
    if (value.length === 0) return "[]";
    if (value.every((x) => x === null || typeof x !== "object")) {
      return `[${value.map((x) => JSON.stringify(x)).join(", ")}]`;
    }
    return `[\n${value.map((x) => inner + canonicalPretty(x, depth + 1)).join(",\n")}\n${pad}]`;
  }
  const keys = Object.keys(value)
    .filter((k) => value[k] !== null && value[k] !== undefined)
    .sort(compareByCodePoint);
  if (keys.length === 0) return "{}";
  return `{\n${keys.map((k) => `${inner}${JSON.stringify(k)}: ${canonicalPretty(value[k], depth + 1)}`).join(",\n")}\n${pad}}`;
}
