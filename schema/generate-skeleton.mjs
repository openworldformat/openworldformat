#!/usr/bin/env node
/**
 * Generate `spec/skeleton.md` — the world document at a glance: one
 * commented skeleton of the whole document, a section per schema
 * definition, read from the normative schemas and from nothing else.
 *
 * The schemas (`world.schema.json`, `state.schema.json`,
 * `extensions/*.schema.json`) are read and never written: this script
 * only reads them. Some are generated from the reference Rust crate
 * (`world.schema.json`, `extensions/ext-cinematography.schema.json`),
 * the others are written by hand. A note that reads badly is fixed where
 * its schema comes from — the Rust doc comment for a generated schema,
 * the schema file for a hand-written one — never here: nothing in this
 * file names a field, a definition or a variant. The walk stops, naming
 * the keyword and its path, on a schema keyword it does not know and on
 * a description, default or entity-reference marker where the page has
 * no line for it (an array's items, a tuple member, one alternative of a
 * member's union); and, naming the definition and its file, on a name
 * whose anchor GitHub and the site would cut differently.
 *
 * A conditional rule on an object (`dependentRequired`, `allOf`, `if`,
 * `then`, `else`, `not`, `contains`) is not a shape: it is not walked
 * for members, and the section lists it under the block, in the
 * schema's own words. Inside a rule only presence logic is read (those
 * keywords, `anyOf`, `oneOf`, `required`, `properties`, `items` and
 * `description`); any other keyword there stops the walk. And every
 * name a rule mentions must be a member the page shows, where the rule
 * speaks of it: the rule is read against the object it sits on, a
 * `properties` entry moves to that member's schema and `items` or
 * `contains` to an array's items (each through a lone `$ref` and
 * nullability, as a value is typed), and a name in `required`,
 * `dependentRequired` or `properties` that is not a member there stops
 * the walk. It stops too where a name is checked against anything but
 * one object with members (a union of several forms, a map, a scalar),
 * and where `items` or `contains` meets anything but an array with
 * items, so `contains` directly on the object a rule sits on stops. So a
 * rule can never bring in a member or a value shape the page does not
 * show.
 *
 *   node schema/generate-skeleton.mjs           # write spec/skeleton.md
 *   node schema/generate-skeleton.mjs --check   # exit 1 if it differs
 */
import { readFileSync, readdirSync, writeFileSync, existsSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const PAGE = path.join(here, "..", "spec", "skeleton.md");

/** Keywords any schema node may carry, each read below. */
const VALUE_KEYWORDS = new Set([
  "type", "format", "enum", "const", "$ref",
  "items", "prefixItems", "minItems", "maxItems",
  "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum",
  "minLength", "maxLength", "pattern",
  "properties", "required", "additionalProperties", "minProperties", "maxProperties",
  "anyOf", "oneOf",
  "description", "default", "x-entity-ref",
]);
/** Keywords a schema file's root may carry besides those. */
const ROOT_KEYWORDS = new Set(["$schema", "$defs", "title"]);
/** Conditional rules an object may carry: listed under its block, never walked for members. */
const RULE_KEYWORDS = new Set(["dependentRequired", "allOf", "if", "then", "else", "not", "contains"]);
/** All a rule may hold inside: presence logic only. */
const RULE_INNER_KEYWORDS = new Set([...RULE_KEYWORDS, "anyOf", "oneOf", "required", "properties", "items", "description"]);

// ---------------------------------------------------------------------------
// Text

const ABBREVIATIONS = /(?:^|[\s(])(?:e\.g|i\.e|cf|vs|viz|approx|incl|resp)\.$/i;
const ETC = /(?:^|[\s(])etc\.$/i;

/**
 * The first sentence of a schema description, on one line: the first
 * paragraph, Markdown links reduced to their text, cut after the first
 * `.`, `!` or `?` that ends a sentence (closing brackets, quotes and
 * backticks kept with it). "e.g." and its kind never end one, "etc."
 * only before a capital, and a decimal never does. No full stop: the
 * whole first paragraph. Missing or empty: "".
 * @param {unknown} text
 * @returns {string}
 */
export function firstSentence(text) {
  if (typeof text !== "string") return "";
  const paragraph = text.trim().split(/\n[ \t]*\n/)[0];
  const t = plainLinks(paragraph.replace(/\s+/g, " ").trim());
  for (const m of t.matchAll(/[.!?]+[)\]"'`]*(?= |$)/g)) {
    const end = m.index + m[0].length;
    const upTo = t.slice(0, m.index + 1);
    if (m[0][0] === "." && ABBREVIATIONS.test(upTo)) continue;
    if (m[0][0] === "." && ETC.test(upTo) && !/^ [A-Z]/.test(t.slice(end))) continue;
    return t.slice(0, end);
  }
  return t;
}

/** `[text](target)` → `text`; a bare intra-doc `[`X`]` → `` `X` ``. */
function plainLinks(t) {
  return t.replace(/\[([^\]]+)\]\([^)\s]*\)/g, "$1").replace(/\[(`[^`\]]+`)\](?!\()/g, "$1");
}

/** A heading's anchor, the same on GitHub and in Zola: only [a-z0-9-]. */
function anchorOf(heading) {
  return heading.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

const json = (v) => JSON.stringify(v);

/**
 * A default value as the schema's own type reads it: JSON with a space
 * after each comma, and a number the schema calls a 32-bit `float` in
 * the fewest digits that name the same float (`1.8`, not the
 * `1.7999999523162842` a widened f32 prints as).
 */
function literal(value, node) {
  const float = (n) => {
    const f = Math.fround(n);
    if (f !== n) return String(n);
    for (let digits = 1; digits <= 9; digits++) {
      const s = String(Number(n.toPrecision(digits)));
      if (Math.fround(Number(s)) === f) return s;
    }
    return String(n);
  };
  const isFloat = (n) => n && typeof n === "object" && n.format === "float";
  const walk = (v, n) => {
    if (typeof v === "number") return isFloat(n) ? float(v) : String(v);
    if (Array.isArray(v)) {
      const item = (i) => (n && Array.isArray(n.prefixItems) ? n.prefixItems[i] : n && n.items);
      return `[${v.map((x, i) => walk(x, item(i))).join(", ")}]`;
    }
    if (v && typeof v === "object") {
      return `{${Object.entries(v).map(([k, x]) => `${json(k)}: ${walk(x, n && n.properties && n.properties[k])}`).join(", ")}}`;
    }
    return json(v);
  };
  return walk(value, node);
}
const prose = (t) => t.replace(/</g, "&lt;");

// ---------------------------------------------------------------------------
// The walk

class SchemaError extends Error {}

/**
 * One schema file being rendered.
 * @typedef {{ file: string, schema: any, key?: string }} Source
 */

function checkKeywords(node, ptr, isRoot) {
  if (typeof node !== "object" || node === null || Array.isArray(node)) {
    throw new SchemaError(`a schema must be an object, at ${ptr}`);
  }
  for (const key of Object.keys(node)) {
    if (VALUE_KEYWORDS.has(key) || RULE_KEYWORDS.has(key) || (isRoot && ROOT_KEYWORDS.has(key))) continue;
    throw new SchemaError(`unknown schema keyword "${key}" at ${ptr}`);
  }
}

const ruleKeys = (node) => Object.keys(node).filter((k) => RULE_KEYWORDS.has(k));

function checkDependentRequired(v, at) {
  if (typeof v !== "object" || v === null || Array.isArray(v) ||
    !Object.values(v).every((d) => Array.isArray(d) && d.every((x) => typeof x === "string"))) {
    throw new SchemaError(`"dependentRequired" that is not a map of names to lists of names at ${at}`);
  }
}

/** `a`, `a` and `b`, `a`, `b` and `c`. */
function nameList(names) {
  const q = names.map((n) => `\`${n}\``);
  return q.length <= 1 ? q.join("") : `${q.slice(0, -1).join(", ")} and ${q[q.length - 1]}`;
}

/** Every description in a rule's subtree, in document order. */
function ruleDescriptions(node, out = []) {
  if (Array.isArray(node)) node.forEach((n) => ruleDescriptions(n, out));
  else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      if (k === "description") out.push(v);
      else if (k === "properties") Object.values(v).forEach((n) => ruleDescriptions(n, out));
      else if (k !== "required" && k !== "dependentRequired") ruleDescriptions(v, out);
    }
  }
  return out;
}

/** The keywords a member's line shows: on a node the page gives no line of its own, the walk stops. */
const MEMBER_KEYWORDS = ["description", "default", "x-entity-ref"];

function noRoomFor(node, ptr, where) {
  for (const k of MEMBER_KEYWORDS) {
    if (node && typeof node === "object" && node[k] !== undefined) {
      throw new SchemaError(`schema keyword "${k}" on ${where} at ${ptr}: the page has no line for it`);
    }
  }
}

const isNull = (n) => n && typeof n === "object" && n.type === "null" &&
  Object.keys(n).every((k) => k === "type" || k === "description");

/** The definition a local `$ref` names. */
function refName(ref, ptr) {
  const m = typeof ref === "string" && ref.match(/^#\/\$defs\/([^/]+)$/);
  if (!m) throw new SchemaError(`unsupported $ref ${json(ref)} at ${ptr}`);
  return m[1];
}

/**
 * Bounds and pattern of one node, as note phrases.
 * @returns {string[]}
 */
function boundNotes(n) {
  const out = [];
  const lo = n.minimum !== undefined ? n.minimum : undefined;
  const hi = n.maximum !== undefined ? n.maximum : undefined;
  if (lo !== undefined && hi !== undefined) out.push(`${lo} to ${hi}`);
  else if (lo !== undefined) out.push(`≥ ${lo}`);
  else if (hi !== undefined) out.push(`≤ ${hi}`);
  if (n.exclusiveMinimum !== undefined) out.push(`> ${n.exclusiveMinimum}`);
  if (n.exclusiveMaximum !== undefined) out.push(`< ${n.exclusiveMaximum}`);
  if (n.minLength !== undefined && n.minLength === n.maxLength) out.push(`exactly ${n.minLength} characters`);
  else {
    if (n.minLength !== undefined) out.push(`at least ${n.minLength} character${n.minLength === 1 ? "" : "s"}`);
    if (n.maxLength !== undefined) out.push(`at most ${n.maxLength} characters`);
  }
  if (n.pattern !== undefined) out.push(`pattern ${n.pattern}`);
  if (n.minProperties !== undefined && n.minProperties === n.maxProperties) {
    out.push(`exactly ${n.minProperties} member${n.minProperties === 1 ? "" : "s"}`);
  } else {
    if (n.minProperties !== undefined) out.push(`at least ${n.minProperties} member${n.minProperties === 1 ? "" : "s"}`);
    if (n.maxProperties !== undefined) out.push(`at most ${n.maxProperties} members`);
  }
  return out;
}

function lengthNote(n) {
  const lo = n.minItems, hi = n.maxItems;
  if (lo !== undefined && lo === hi) return lo > 4 ? `exactly ${lo} items` : null;
  if (lo !== undefined && hi !== undefined) return `${lo} to ${hi} items`;
  if (lo !== undefined) return `at least ${lo} item${lo === 1 ? "" : "s"}`;
  if (hi !== undefined) return `at most ${hi} items`;
  return null;
}

/**
 * A rendered value: `lines[0]` follows `"name": ` (or stands alone);
 * later lines are whole lines, already indented. `notes` belong on the
 * first line's comment.
 * @typedef {{ lines: string[], notes: string[], nullable: boolean }} Value
 */

class Renderer {
  /** @param {Source} source */
  constructor(source) {
    this.source = source;
    this.defs = source.schema.$defs ?? {};
    /** Definitions this section refers to, in order of mention. */
    this.mentions = [];
    /** The rule lines this section lists under its block. */
    this.rules = [];
    /** The pointer of the definition being drawn. */
    this.base = "";
  }

  ptr(p) { return `${this.source.file}#${p}`; }

  /**
   * A rule's subtree, read against `ctx`, the schema of the value the
   * rule speaks of: presence logic only, and every name a member of
   * `ctx`, or the walk stops naming the keyword or the name and its path.
   * @param {any} node @param {string} p pointer of `node` @param {any} ctx
   */
  checkRule(node, p, ctx) {
    if (typeof node !== "object" || node === null || Array.isArray(node)) {
      throw new SchemaError(`a rule must be an object, at ${this.ptr(p)}`);
    }
    const at = (k) => `${p}/${escapePtr(k)}`;
    for (const k of Object.keys(node)) {
      if (!RULE_INNER_KEYWORDS.has(k)) {
        throw new SchemaError(`schema keyword "${k}" inside a conditional rule at ${this.ptr(at(k))}: a rule states only which members are present`);
      }
    }
    // The members a name may be, at the place the rule speaks of.
    const members = (name, where) => {
      const t = this.typed(ctx);
      const props = t && typeof t === "object" && !t.anyOf && !t.oneOf && t.properties;
      if (!props || typeof props !== "object" || Array.isArray(props) || !Object.keys(props).length) {
        throw new SchemaError(`"${name}" in a conditional rule at ${this.ptr(where)} names no member there: the rule speaks of no object with members`);
      }
      return props;
    };
    const member = (name, where) => {
      const props = members(name, where);
      if (!Object.hasOwn(props, name)) {
        throw new SchemaError(`"${name}" in a conditional rule at ${this.ptr(where)} names no member there`);
      }
      return props[name];
    };
    const itemsOf = (k, where) => {
      const t = this.typed(ctx);
      const items = t && typeof t === "object" && t.items;
      if (!items || typeof items !== "object" || Array.isArray(items)) {
        throw new SchemaError(`"${k}" in a conditional rule at ${this.ptr(where)} names no member there: the rule speaks of no array with items`);
      }
      return items;
    };
    for (const [k, v] of Object.entries(node)) {
      if (k === "description") {
        if (typeof v !== "string") throw new SchemaError(`a description that is not a string at ${this.ptr(at(k))}`);
      } else if (k === "required") {
        if (!Array.isArray(v) || !v.every((x) => typeof x === "string")) throw new SchemaError(`"required" that is not a list of names at ${this.ptr(at(k))}`);
        v.forEach((n, i) => member(n, `${at(k)}/${i}`));
      } else if (k === "dependentRequired") {
        checkDependentRequired(v, this.ptr(at(k)));
        for (const [n, deps] of Object.entries(v)) {
          member(n, `${at(k)}/${escapePtr(n)}`);
          deps.forEach((d, i) => member(d, `${at(k)}/${escapePtr(n)}/${i}`));
        }
      } else if (k === "properties") {
        if (typeof v !== "object" || v === null || Array.isArray(v)) throw new SchemaError(`"properties" that is not an object at ${this.ptr(at(k))}`);
        for (const [n, sub] of Object.entries(v)) {
          const where = `${at(k)}/${escapePtr(n)}`;
          this.checkRule(sub, where, member(n, where));
        }
      } else if (k === "items" || k === "contains") {
        this.checkRule(v, at(k), itemsOf(k, at(k)));
      } else if (k === "allOf" || k === "anyOf" || k === "oneOf") {
        if (!Array.isArray(v)) throw new SchemaError(`"${k}" that is not a list at ${this.ptr(at(k))}`);
        v.forEach((sub, i) => this.checkRule(sub, `${at(k)}/${i}`, ctx));
      } else {
        this.checkRule(v, at(k), ctx);
      }
    }
  }

  /**
   * The rule lines of one object: a sentence per `dependentRequired`
   * entry, built from the names, and for every other rule the first
   * sentence of each description in it, or a line that says it is not
   * shown. A rule below the definition's own object names the member it
   * sits on.
   */
  collectRules(node, p) {
    const keys = ruleKeys(node);
    if (!keys.length) return;
    const where = this.memberPath(p);
    const on = where ? `On \`${where}\`: ` : "";
    const schemaLink = `[\`${path.basename(this.source.file)}\`](../schema/${this.source.file})`;
    // Every rule is read against the object it sits on, from the object's own pointer.
    this.checkRule(Object.fromEntries(keys.map((k) => [k, node[k]])), p, node);
    const fromDescriptions = (rule) => {
      const sentences = ruleDescriptions(rule).map(firstSentence).filter(Boolean);
      if (!sentences.length) return [`${on}a conditional rule this page does not show; see ${schemaLink}.`];
      return sentences.map((t) => `${on}${prose(t)}`);
    };
    let ifDone = false;
    for (const k of keys) {
      if (k === "dependentRequired") {
        for (const [name, deps] of Object.entries(node[k])) {
          if (deps.length) this.rules.push(`${on}\`${name}\` needs ${nameList(deps)}.`);
        }
      } else if (k === "allOf") {
        node[k].forEach((rule) => this.rules.push(...fromDescriptions(rule)));
      } else if (k === "if" || k === "then" || k === "else") {
        // One rule: the condition and its branches together.
        if (ifDone) continue;
        ifDone = true;
        const rule = {};
        for (const b of ["if", "then", "else"]) {
          if (node[b] !== undefined) rule[b] = node[b];
        }
        const sentences = ruleDescriptions(rule).map(firstSentence).filter(Boolean);
        if (!sentences.length) this.rules.push(`${on}a conditional rule this page does not show; see ${schemaLink}.`);
        else this.rules.push(...sentences.map((t) => `${on}${prose(t)}`));
      } else {
        this.rules.push(...fromDescriptions(node[k]));
      }
    }
  }

  /** `keys[].hour`: the member a pointer below the definition names; "" at the definition. */
  memberPath(p) {
    const rest = p.slice(this.base.length).split("/").filter(Boolean);
    const out = [];
    for (let i = 0; i < rest.length; i++) {
      const seg = rest[i];
      if (seg === "properties" && i + 1 < rest.length) out.push(rest[++i].replace(/~1/g, "/").replace(/~0/g, "~"));
      else if (seg === "items") out.push("[]");
      else if (seg === "additionalProperties") out.push("<key>");
      else if ((seg === "anyOf" || seg === "oneOf") && i + 1 < rest.length) out.push(`(form ${Number(rest[++i]) + 1})`);
    }
    return out.join(".").replace(/\.\[\]/g, "[]").replace(/\.\(/g, " (");
  }

  /** The node that types a value: through a lone `$ref` and nullability. */
  typed(node) {
    for (let depth = 0; depth < 16 && node && typeof node === "object"; depth++) {
      const union = node.anyOf ?? node.oneOf;
      if (union) {
        const real = union.filter((a) => !isNull(a));
        if (real.length !== 1) return node;
        node = real[0];
      } else if (typeof node.$ref === "string") {
        const m = node.$ref.match(/^#\/\$defs\/([^/]+)$/);
        if (!m || !Object.hasOwn(this.defs, m[1])) return node;
        node = this.defs[m[1]];
      } else return node;
    }
    return node;
  }

  mention(name, p) {
    if (!Object.hasOwn(this.defs, name)) throw new SchemaError(`$ref to missing definition "${name}" at ${this.ptr(p)}`);
    if (!this.mentions.includes(name)) this.mentions.push(name);
  }

  /**
   * @param {any} node
   * @param {string} p JSON pointer within the file
   * @param {string} indent the indent of the line `lines[0]` sits on
   * @returns {Value}
   */
  value(node, p, indent, isRoot = false, isAlternative = false) {
    checkKeywords(node, this.ptr(p), isRoot);
    const rules = ruleKeys(node);
    if (rules.length && (node.anyOf !== undefined || node.oneOf !== undefined || node.$ref !== undefined ||
      node.properties === undefined || (node.type !== undefined && node.type !== "object"))) {
      throw new SchemaError(`schema keyword "${rules[0]}" at ${this.ptr(p)}: a conditional rule sits only on an object with members`);
    }
    const union = node.anyOf ?? node.oneOf;
    if (union !== undefined) {
      const kw = node.anyOf !== undefined ? "anyOf" : "oneOf";
      if (node.anyOf !== undefined && node.oneOf !== undefined) throw new SchemaError(`both anyOf and oneOf at ${this.ptr(p)}`);
      for (const k of ["type", "properties", "items", "$ref", "enum", "const", "additionalProperties", "prefixItems"]) {
        if (node[k] !== undefined) throw new SchemaError(`"${kw}" beside "${k}" at ${this.ptr(p)}`);
      }
      const alts = union.map((a, i) => ({ a, p: `${p}/${kw}/${i}` }));
      const real = alts.filter(({ a }) => !isNull(a));
      const nullable = real.length < alts.length;
      for (const { a, p: ap } of alts) {
        if (isNull(a)) checkKeywords(a, this.ptr(ap), false);
        noRoomFor(a, this.ptr(ap), `one alternative of a ${kw}`);
      }
      if (real.length === 1) {
        const v = this.value(real[0].a, real[0].p, indent);
        return { ...v, notes: [...v.notes, ...boundNotes(node)], nullable: nullable || v.nullable };
      }
      const parts = real.map(({ a, p: ap }) => {
        const v = this.value(a, ap, indent);
        if (v.lines.length !== 1) throw new SchemaError(`a member's ${kw} with a multi-line alternative at ${this.ptr(ap)}`);
        const extra = [...(v.nullable ? ["may be absent"] : []), ...v.notes];
        return extra.length ? `${v.lines[0]} (${extra.join(", ")})` : v.lines[0];
      });
      return { lines: [parts.join(" | ")], notes: boundNotes(node), nullable };
    }

    let types = node.type;
    let nullable = false;
    if (Array.isArray(types)) {
      nullable = types.includes("null");
      types = types.filter((t) => t !== "null");
      if (types.length === 0) types = ["null"];
      types = types.length === 1 ? types[0] : types;
    }
    if (Array.isArray(types)) {
      for (const k of ["properties", "items", "prefixItems", "additionalProperties"]) {
        if (node[k] !== undefined) throw new SchemaError(`several types beside "${k}" at ${this.ptr(p)}`);
      }
      return { lines: [types.join(" | ")], notes: boundNotes(node), nullable };
    }

    if (node.$ref !== undefined) {
      if (types !== undefined) throw new SchemaError(`"$ref" beside "type" at ${this.ptr(p)}`);
      const name = refName(node.$ref, this.ptr(p));
      this.mention(name, p);
      return { lines: [name], notes: boundNotes(node), nullable };
    }
    if (node.const !== undefined) {
      return { lines: [json(node.const)], notes: boundNotes(node), nullable };
    }
    if (node.enum !== undefined) {
      const kinds = [...new Set(node.enum.map((v) => (v === null ? "null" : typeof v)))];
      const word = types ?? (kinds.length === 1 ? kinds[0] : "any");
      return { lines: [word], notes: [`one of ${node.enum.map(json).join(", ")}`, ...boundNotes(node)], nullable };
    }

    const isObject = types === "object" || (types === undefined &&
      (node.properties !== undefined || node.additionalProperties !== undefined));
    const isArray = types === "array" || (types === undefined &&
      (node.items !== undefined || node.prefixItems !== undefined));
    if (isArray) return this.array(node, p, indent, nullable);
    if (isObject) return this.object(node, p, indent, nullable, isAlternative);
    if (types === undefined) return { lines: ["any"], notes: boundNotes(node), nullable };
    if (["properties", "items", "prefixItems", "additionalProperties"].some((k) => node[k] !== undefined)) {
      throw new SchemaError(`type "${types}" beside object or array keywords at ${this.ptr(p)}`);
    }
    const word = node.format !== undefined && (types === "number" || types === "integer") ? node.format : types;
    const notes = boundNotes(node);
    if (node.format !== undefined && word !== node.format) notes.unshift(`format ${node.format}`);
    return { lines: [word], notes, nullable };
  }

  array(node, p, indent, nullable) {
    const notes = [];
    if (node.prefixItems !== undefined) {
      if (node.items !== undefined) throw new SchemaError(`"prefixItems" beside "items" at ${this.ptr(p)}`);
      const words = node.prefixItems.map((it, i) => {
        noRoomFor(it, this.ptr(`${p}/prefixItems/${i}`), "a tuple member");
        const v = this.value(it, `${p}/prefixItems/${i}`, indent);
        if (v.lines.length !== 1 || v.notes.length || v.nullable) {
          throw new SchemaError(`a tuple member that is not a plain type at ${this.ptr(`${p}/prefixItems/${i}`)}`);
        }
        return v.lines[0];
      });
      if (node.minItems !== node.prefixItems.length || node.maxItems !== node.prefixItems.length) {
        const ln = lengthNote(node);
        if (ln) notes.push(ln);
      }
      return { lines: [`[${words.join(", ")}]`], notes: [...notes, ...boundNotes(node)], nullable };
    }
    const items = node.items ?? {};
    noRoomFor(node.items, this.ptr(`${p}/items`), "an array's items");
    const v = node.items !== undefined ? this.value(items, `${p}/items`, indent + "  ") : { lines: ["any"], notes: [], nullable: false };
    const ln = lengthNote(node);
    if (ln) notes.push(ln);
    const itemNotes = [...(v.nullable ? ["may be null"] : []), ...v.notes];
    if (itemNotes.length) notes.push(`each ${itemNotes.join(", ")}`);
    notes.push(...boundNotes(node));
    if (v.lines.length === 1) {
      const n = node.minItems;
      const fixed = n !== undefined && n === node.maxItems && n >= 1 && n <= 4;
      const text = fixed ? `[${Array(n).fill(v.lines[0]).join(", ")}]` : `[${v.lines[0]}]`;
      return { lines: [text], notes, nullable };
    }
    // An array of inline objects: the object opens on the bracket's line.
    const [first, ...rest] = v.lines;
    const last = rest.pop();
    return { lines: [`[${first}`, ...rest, `${last}]`], notes, nullable };
  }

  object(node, p, indent, nullable, isAlternative) {
    this.collectRules(node, p);
    const notes = boundNotes(node);
    const props = Object.entries(node.properties ?? {});
    // A closed object refuses members it does not name. A one-member
    // alternative under a union's header says so by its form.
    if (node.additionalProperties === false && !(isAlternative && props.length === 1)) notes.push("no other members");
    const required = node.required ?? [];
    for (const r of required) {
      if (!props.some(([k]) => k === r)) throw new SchemaError(`required "${r}" names no property at ${this.ptr(p)}`);
    }
    const extra = node.additionalProperties;
    if (extra !== undefined && typeof extra !== "boolean") checkKeywords(extra, this.ptr(`${p}/additionalProperties`), false);
    if (props.length === 0 && (extra === undefined || extra === true)) {
      return { lines: ["{ … }"], notes: [...notes, "any members"], nullable };
    }
    if (props.length === 0 && extra === false) return { lines: ["{}"], notes, nullable };

    // A const member is the object's tag: it goes first, the rest in schema order.
    const ordered = [...props.filter(([, s]) => s && s.const !== undefined), ...props.filter(([, s]) => !(s && s.const !== undefined))];
    const sole = ordered.length === 1 && (extra === undefined || extra === false);
    const inner = indent + "  ";
    /** @type {{ name: string, sub: any, p: string }[]} */
    const members = ordered.map(([name, sub]) => ({ name, sub, p: `${p}/properties/${escapePtr(name)}` }));
    if (extra !== undefined && typeof extra === "object") {
      members.push({ name: "<key>", sub: extra, p: `${p}/additionalProperties` });
    }

    if (sole) {
      // A one-member object (an externally tagged variant) opens on one
      // line: `{ "Tag": {`. Its member is the object: "required" goes
      // without saying, and a member that is not says "optional".
      const m = members[0];
      const isRequired = required.includes(m.name);
      const rendered = this.member(m.name, m.sub, m.p, indent, isRequired, true);
      const { code, comment } = splitComment(rendered[0].trimStart());
      if (rendered.length > 1) {
        const rest = rendered.slice(1);
        const last = rest.pop();
        return { lines: [`{ ${code}`, ...rest, `${last} }`], notes: [...notes, ...(comment ? [comment] : [])], nullable };
      }
      if (!comment) return { lines: [`{ ${code} }`], notes, nullable };
    }

    const lines = ["{"];
    members.forEach((m, i) => {
      const isRequired = m.name !== "<key>" && required.includes(m.name);
      const rendered = this.member(m.name, m.sub, m.p, inner, isRequired, false);
      if (i < members.length - 1) rendered[rendered.length - 1] = addComma(rendered[rendered.length - 1]);
      lines.push(...rendered);
    });
    lines.push(`${indent}}`);
    return { lines, notes, nullable };
  }

  /**
   * One member: `"name": value,  // notes` and, for a multi-line value,
   * its further lines.
   * @returns {string[]}
   */
  member(name, sub, p, indent, isRequired, isSole) {
    const v = this.value(sub, p, indent);
    const notes = [];
    if (isRequired && !isSole) notes.push("required");
    if (!isRequired && isSole) notes.push("optional");
    if (sub.default !== undefined) notes.push(`default ${literal(sub.default, this.typed(sub))}`);
    if (v.nullable) notes.push("may be absent");
    notes.push(...v.notes);
    const mark = sub["x-entity-ref"];
    if (mark !== undefined) notes.push(entityRefNote(mark, this.ptr(p)));
    const sentence = firstSentence(sub.description);
    if (sentence) notes.push(sentence);
    const key = name === "<key>" ? `"<key>"` : json(name);
    const head = `${indent}${key}: ${v.lines[0]}`;
    return [withComment(head, notes), ...v.lines.slice(1)];
  }
}

function entityRefNote(mark, at) {
  if (mark === "bindable") return "entity reference: a name is accepted at intake, an id once saved";
  if (mark === "id") return "entity reference: an id only, never a name";
  throw new SchemaError(`unknown x-entity-ref value ${json(mark)} at ${at}`);
}

const escapePtr = (s) => s.replace(/~/g, "~0").replace(/\//g, "~1");

/** Put a comma after the code of a line, before its comment. */
function addComma(line) {
  const i = line.indexOf("  // ");
  return i < 0 ? `${line},` : `${line.slice(0, i)},${line.slice(i)}`;
}

function withComment(code, notes) {
  return notes.length ? `${code}  // ${notes.join("; ")}` : code;
}

function splitComment(line) {
  const i = line.indexOf("  // ");
  return i < 0 ? { code: line, comment: "" } : { code: line.slice(0, i), comment: line.slice(i + 5) };
}

// ---------------------------------------------------------------------------
// Sections

/**
 * The order the definitions of one file are read in: the file's root,
 * then each definition at its first mention, depth first, members in
 * the schema's order. Definitions nothing reached then start walks of
 * their own, those no other definition names first, in `$defs` order.
 * @param {Source} source
 * @returns {{ root: boolean, order: string[] }}
 */
function readingOrder(source) {
  const defs = source.schema.$defs ?? {};
  const visited = new Set();
  const order = [];
  let rules = false;
  const mentionsOf = (node, p, isRoot) => {
    const r = new Renderer(source);
    definitionBlock(r, node, p, isRoot);
    if (r.rules.length) rules = true;
    return r.mentions;
  };
  const visit = (name) => {
    if (visited.has(name)) return;
    visited.add(name);
    order.push(name);
    for (const m of mentionsOf(defs[name], `/$defs/${escapePtr(name)}`, false)) visit(m);
  };
  checkKeywords(source.schema, `${source.file}#`, true);
  const root = hasRootSection(source.schema);
  if (root) for (const m of mentionsOf(source.schema, "", true)) visit(m);
  const referenced = new Set();
  for (const name of Object.keys(defs)) {
    for (const m of mentionsOf(defs[name], `/$defs/${escapePtr(name)}`, false)) if (m !== name) referenced.add(m);
  }
  for (const name of Object.keys(defs)) if (!referenced.has(name)) visit(name);
  for (const name of Object.keys(defs)) visit(name);
  return { root, order, rules };
}

/** A file's root is a section of its own when it describes a value. */
function hasRootSection(schema) {
  return Object.keys(schema).some((k) => !ROOT_KEYWORDS.has(k) && k !== "description" && k !== "type") ||
    (schema.type !== undefined && schema.type !== "object");
}

function rootBody(schema) {
  const body = {};
  for (const [k, v] of Object.entries(schema)) if (!ROOT_KEYWORDS.has(k)) body[k] = v;
  return body;
}

/** One definition's section: heading, first sentence, the block, its links. */
function section(source, name, node, p, level, isRoot, anchors) {
  const r = new Renderer(source);
  const heading = headingOf(source, name);
  const out = [`${"#".repeat(level)} ${heading}`, ""];
  const sentence = firstSentence(node.description);
  if (sentence) out.push(prose(sentence), "");
  const block = definitionBlock(r, node, p, isRoot);
  out.push("```jsonc", ...block, "```", "");
  if (r.rules.length) out.push("Rules among its members:", "", ...r.rules.map((l) => `- ${l}`), "");
  if (r.mentions.length) {
    const links = r.mentions.map((m) => `[${m}](#${anchors.get(`${source.file}\0${m}`)})`);
    out.push(`Refers to ${links.join(", ")}.`, "");
  }
  return out;
}

function headingOf(source, name) {
  return source.key ? `${name} (${source.key})` : name;
}

function definitionBlock(r, node, p, isRoot) {
  checkKeywords(node, r.ptr(p), isRoot);
  r.base = p;
  const union = node.anyOf ?? node.oneOf;
  const real = union ? union.filter((a) => !isNull(a)) : [];
  if (union && real.length > 1) {
    const kw = node.anyOf !== undefined ? "anyOf" : "oneOf";
    const rules = ruleKeys(node);
    if (rules.length) throw new SchemaError(`schema keyword "${rules[0]}" at ${r.ptr(p)}: a conditional rule sits only on an object with members`);
    for (const k of ["type", "properties", "items", "$ref", "enum", "const", "additionalProperties", "prefixItems"]) {
      if (node[k] !== undefined) throw new SchemaError(`"${kw}" beside "${k}" at ${r.ptr(p)}`);
    }
    const nullable = real.length < union.length;
    const head = [kw === "oneOf" ? `exactly one of these ${real.length} forms (oneOf)` : `any of these ${real.length} forms (anyOf)`];
    if (nullable) head.push("or null");
    if (node.default !== undefined) head.push(`default ${literal(node.default, node)}`);
    head.push(...boundNotes(node));
    const lines = [`// ${head.join("; ")}:`];
    union.forEach((a, i) => {
      const ap = `${p}/${kw}/${i}`;
      if (isNull(a)) { checkKeywords(a, r.ptr(ap), false); return; }
      const v = r.value(a, ap, "", false, true);
      const notes = [...(v.nullable ? ["or null"] : []), ...v.notes];
      const mark = a["x-entity-ref"];
      if (mark !== undefined) notes.push(entityRefNote(mark, r.ptr(ap)));
      const sentence = firstSentence(a.description);
      if (v.lines.length === 1) {
        if (sentence) notes.push(sentence);
        lines.push(withComment(v.lines[0], notes));
      } else {
        if (sentence) lines.push(`// ${sentence}`);
        lines.push(withComment(v.lines[0], notes), ...v.lines.slice(1));
      }
    });
    return lines;
  }
  const v = r.value(isRoot ? rootBody(node) : node, p, "", isRoot);
  const notes = [];
  if (node.default !== undefined) notes.push(`default ${literal(node.default, r.typed(node))}`);
  if (v.nullable) notes.push("or null");
  notes.push(...v.notes);
  const mark = node["x-entity-ref"];
  if (mark !== undefined) notes.push(entityRefNote(mark, r.ptr(p)));
  return [withComment(v.lines[0], notes), ...v.lines.slice(1)];
}

/** The outline: a document root's members and, one level down, theirs. */
function outline(source) {
  const schema = source.schema;
  const defs = schema.$defs ?? {};
  const target = (node) => {
    // Through nullability, arrays and a single reference, to the object a member holds.
    for (let depth = 0; depth < 8 && node; depth++) {
      const union = node.anyOf ?? node.oneOf;
      if (union) {
        const real = union.filter((a) => !isNull(a));
        if (real.length !== 1) return null;
        node = real[0];
      } else if (node.$ref) node = defs[refName(node.$ref, source.file)];
      else if (node.items && !Array.isArray(node.items)) return { ...(target(node.items) ?? { names: null }), array: true };
      else if (node.properties) return { array: false, names: Object.keys(node.properties) };
      else if (node.additionalProperties && typeof node.additionalProperties === "object") {
        const inner = target(node.additionalProperties);
        return inner ? { array: false, map: true, names: inner.names } : null;
      } else return null;
    }
    return null;
  };
  const lines = ["{"];
  const entries = Object.entries(schema.properties ?? {});
  entries.forEach(([name, sub], i) => {
    const comma = i < entries.length - 1 ? "," : "";
    const t = target(sub);
    if (!t || !t.names) { lines.push(`  ${json(name)}${comma}`); return; }
    const open = `  ${json(name)}: ${t.array ? "[" : ""}${t.map ? '{ "<key>": ' : ""}{ `;
    const close = ` }${t.map ? " }" : ""}${t.array ? "]" : ""}${comma}`;
    const words = t.names.map((n, j) => `${json(n)}${j < t.names.length - 1 ? "," : close}`);
    lines.push(...wrap(open, words));
  });
  lines.push("}");
  return lines;
}

/** Words after `open`, wrapped at 78 columns under the first word. */
function wrap(open, words) {
  const width = 78;
  const pad = " ".repeat(open.length);
  const lines = [];
  let line = open + words[0];
  for (const w of words.slice(1)) {
    if (line.length + 1 + w.length > width) { lines.push(line); line = pad + w; }
    else line += ` ${w}`;
  }
  lines.push(line);
  return lines;
}

// ---------------------------------------------------------------------------
// The page

/**
 * Render the page from the given schema files. The first two are the
 * world and state documents; the rest are extensions, each keyed by its
 * file name.
 * @param {{ world: Source, state: Source, extensions: Source[] }} sources
 * @returns {string}
 */
export function renderPage({ world, state, extensions }) {
  const all = [world, state, ...extensions];
  const plans = all.map((s) => ({ source: s, ...readingOrder(s) }));

  // Anchors: one per section, unique across the page, the same on GitHub and Zola.
  const anchors = new Map();
  const used = new Set(["the-world-document-at-a-glance", "outline", "reading-a-note", "the-world-document", "the-state-document", "extensions",
    ...extensions.map((e) => anchorOf(e.key ?? ""))]);
  for (const { source, root, order } of plans) {
    const names = [...(root ? [source.schema.title ?? rootTitleMissing(source)] : []), ...order];
    if (source.key !== undefined && !/^ext-[a-z0-9-]+$/.test(source.key)) {
      throw new SchemaError(`extension key "${source.key}" (${source.file}) is not ext- and lowercase letters, digits and hyphens: GitHub and the site would cut its anchors differently`);
    }
    for (const name of names) {
      if (!/^[A-Za-z0-9]+$/.test(name)) {
        throw new SchemaError(`definition name "${name}" in ${source.file} is not ASCII letters and digits only: GitHub and the site would cut its anchor differently`);
      }
      const a = anchorOf(headingOf(source, name));
      if (used.has(a)) throw new SchemaError(`two sections would share the anchor #${a} (${source.file}, ${name})`);
      used.add(a);
      anchors.set(`${source.file}\0${name}`, a);
    }
  }
  const draft = all.map((s) => s.schema.$schema).filter(Boolean);
  const drafts = [...new Set(draft)];

  const out = [
    "# The world document at a glance",
    "",
    "> Generated from the schemas by `schema/generate-skeleton.mjs`: never edit",
    "> this page by hand. Regenerate it after a schema change with",
    "> `node schema/generate-skeleton.mjs`; `--check` fails when it differs.",
    "",
    "This page is a reading aid: the whole world document on one page, a",
    "section per schema definition, each in the shape the JSON takes in",
    "`manifest.json`. It is generated from the schema and adds nothing to it.",
    "Where the two differ, the schema is right and the generator has a bug.",
    "It is not a valid world: the `//` notes and the type words are not JSON.",
    "",
    "The rules the schema cannot state are in [the world document](world.md)",
    "and [the state document](state.md). The schemas are",
    "[`world.schema.json`](../schema/world.schema.json),",
    "[`state.schema.json`](../schema/state.schema.json) and the extension",
    "schemas in [`schema/extensions/`](../schema/extensions/)" +
      (drafts.length === 1 ? `, written in ${draftName(drafts[0])}.` : "."),
    "",
    "## Reading a note",
    "",
    "A member reads `\"name\": type,  // notes`. The type is a JSON type",
    "(`string`, `boolean`, `integer`, `number`), a numeric format the",
    "schema names (`float`, `uint32`, …), a literal, an array",
    "(`[float, float, float]` when its length is fixed), an object written",
    "out in place, or the name of a definition, linked below the block.",
    "`\"<key>\"` stands for any key of a map. The notes come in this order:",
    "`required`, the default, `may be absent` (the member may be null or",
    "left out), the allowed values, the bounds, the entity-reference",
    "marker, and the first sentence of the member's description.",
    "`no other members` marks a closed object: a validator refuses a",
    "member it does not name, where elsewhere an unknown member rides",
    "along. A definition that takes one of several forms lists each, in",
    "the form its JSON takes. An object written with its one member on",
    "the opening line (`{ \"Sphere\": {`) holds that member; `optional`",
    "marks one that need not be there.",
    ...(plans.some((pl) => pl.rules) ? [
      "",
      "\"Rules among its members\", under a block, lists what the schema",
      "asks of the members together: \"`a` needs `b`\" for a member that",
      "needs another, and for any other rule the first sentence of each",
      "description in it, or a line that names the rule as not shown and",
      "links its schema.",
    ] : []),
    "",
    "## Outline",
    "",
    "The manifest's members and, one level down, theirs; the state",
    "document's after it. Each has its section below.",
    "",
    "```jsonc",
    `// manifest.json (${world.schema.title ?? "root"})`,
    ...outline(world),
    "",
    `// state.json (${state.schema.title ?? "root"})`,
    ...outline(state),
    "```",
    "",
  ];

  const group = (title, intro, plan, level) => {
    const { source, root, order } = plan;
    if (title) out.push(`## ${title}`, "", ...intro, "");
    if (root) out.push(...section(source, source.schema.title, source.schema, "", level, true, anchors));
    for (const name of order) {
      out.push(...section(source, name, source.schema.$defs[name], `/$defs/${escapePtr(name)}`, level, false, anchors));
    }
  };
  group("The world document", [
    `\`manifest.json\` and every snapshot, from [\`${path.basename(world.file)}\`](../schema/${world.file}).`,
  ], plans[0], 3);
  group("The state document", [
    `\`state.json\`, from [\`${path.basename(state.file)}\`](../schema/${state.file}).`,
  ], plans[1], 3);
  if (extensions.length) {
    out.push("## Extensions", "",
      "An extension rides under its namespaced key, `ext-<name>`, the name",
      "of its schema file. Its sections start at the definitions nothing",
      "else in that file refers to.", "");
    plans.slice(2).forEach((plan) => {
      const s = plan.source;
      out.push(`### ${s.key}`, "");
      const sentence = firstSentence(s.schema.description);
      if (sentence) out.push(prose(sentence), "");
      out.push(`From [\`${path.basename(s.file)}\`](../schema/${s.file}).`, "");
      group(null, [], plan, 4);
    });
  }
  while (out[out.length - 1] === "") out.pop();
  return `${out.join("\n")}\n`;
}

/** "JSON Schema draft 2020-12", read from a `$schema` URI. */
function draftName(uri) {
  const m = uri.match(/\/draft\/([0-9-]+)\/schema$/) ?? uri.match(/\/draft-(\d+)\/schema#?$/);
  return m ? `JSON Schema draft ${m[1]}` : `the JSON Schema dialect \`${uri}\``;
}

function rootTitleMissing(source) {
  throw new SchemaError(`the root of ${source.file} describes a value but has no title`);
}

/** The repository's schemas, read from `schema/`. */
export function loadSources(dir = here) {
  const read = (rel) => JSON.parse(readFileSync(path.join(dir, rel), "utf8"));
  const extDir = path.join(dir, "extensions");
  const files = existsSync(extDir)
    ? readdirSync(extDir).filter((f) => f.endsWith(".schema.json")).sort()
    : [];
  return {
    world: { file: "world.schema.json", schema: read("world.schema.json") },
    state: { file: "state.schema.json", schema: read("state.schema.json") },
    extensions: files.map((f) => ({
      file: `extensions/${f}`,
      key: f.replace(/\.schema\.json$/, ""),
      schema: read(`extensions/${f}`),
    })),
  };
}

/** The page as the schemas in `dir` generate it. */
export function generate(dir = here) {
  return renderPage(loadSources(dir));
}

/** A short line diff: the first lines that differ, with their numbers. */
export function shortDiff(want, have, max = 12) {
  const a = want.split("\n"), b = have.split("\n");
  const out = [];
  for (let i = 0; i < Math.max(a.length, b.length) && out.length < max; i++) {
    if (a[i] === b[i]) continue;
    if (b[i] !== undefined) out.push(`${i + 1}- ${b[i]}`);
    if (a[i] !== undefined) out.push(`${i + 1}+ ${a[i]}`);
  }
  return out.join("\n");
}

function main(argv) {
  const args = argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== "--check")) {
    console.error("usage: node schema/generate-skeleton.mjs [--check]");
    return 2;
  }
  let page;
  try {
    page = generate();
  } catch (e) {
    if (e instanceof SchemaError) { console.error(`generate-skeleton: ${e.message}`); return 1; }
    throw e;
  }
  if (args[0] === "--check") {
    const have = existsSync(PAGE) ? readFileSync(PAGE, "utf8") : "";
    if (have === page) return 0;
    console.error("spec/skeleton.md differs from what the schemas generate (- committed, + generated):");
    console.error(shortDiff(page, have));
    console.error("run: node schema/generate-skeleton.mjs");
    return 1;
  }
  writeFileSync(PAGE, page);
  console.log(`wrote spec/skeleton.md (${page.split("\n").length - 1} lines)`);
  return 0;
}

/** Run as a script, by any path to this file: a symlinked checkout included. */
function isMain() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMain()) {
  process.exitCode = main(process.argv);
}
