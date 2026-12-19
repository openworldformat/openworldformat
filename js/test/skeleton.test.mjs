// The world document at a glance (spec/skeleton.md) is generated from
// the schemas by schema/generate-skeleton.mjs. These tests fail when the
// committed page drifts from the schemas, and check the page against
// the schemas with a walk of their own, so a generator that drops a
// definition, a member or an allowed value fails here too.

import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, readdirSync, mkdtempSync, symlinkSync, rmSync } from "node:fs";
import os from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { generate, renderPage, firstSentence } from "../../schema/generate-skeleton.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const pagePath = path.join(root, "spec/skeleton.md");
const page = readFileSync(pagePath, "utf8");

test("the committed page is what the schemas generate", () => {
  assert.equal(page, generate(), "spec/skeleton.md drifted: run node schema/generate-skeleton.mjs");
});

test("--check passes on the committed page", () => {
  execFileSync(process.execPath, [path.join(root, "schema/generate-skeleton.mjs"), "--check"], {
    stdio: "pipe",
    timeout: 10_000,
  });
});

test("run through a symlinked path, the script still reads its arguments", (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "skeleton-link-"));
  try {
    const link = path.join(dir, "repo");
    try {
      symlinkSync(root, link, "dir");
    } catch (e) {
      t.skip(`no symlink here: ${e.code}`);
      return;
    }
    const run = spawnSync(process.execPath, [path.join(link, "schema/generate-skeleton.mjs"), "--bogus"], {
      encoding: "utf8",
      timeout: 10_000,
    });
    assert.equal(run.status, 2, `exit ${run.status}, stderr ${run.stderr}`);
    assert.match(run.stderr, /usage: node schema\/generate-skeleton\.mjs \[--check\]/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("two runs give the same bytes, LF only, one trailing newline, no machine path", () => {
  const a = generate();
  const b = generate();
  assert.equal(a, b);
  assert.ok(!a.includes("\r"), "no CR");
  assert.ok(a.endsWith("\n") && !a.endsWith("\n\n"), "exactly one trailing newline");
  assert.ok(!a.includes(root), "no checkout path");
  assert.ok(!/\b(19|20)\d\d-\d\d-\d\dT/.test(a), "no timestamp");
});

// ---------------------------------------------------------------------------
// Completeness, with a walk that shares nothing with the generator's.

const read = (rel) => JSON.parse(readFileSync(path.join(root, "schema", rel), "utf8"));
/** A conditional rule is not a shape: the walks below never go into one. */
const RULES = new Set(["dependentRequired", "allOf", "if", "then", "else", "not", "contains"]);
const files = [
  { file: "world.schema.json", group: "The world document" },
  { file: "state.schema.json", group: "The state document" },
  ...readdirSync(path.join(root, "schema/extensions"))
    .filter((f) => f.endsWith(".schema.json"))
    .sort()
    .map((f) => ({ file: `extensions/${f}`, key: f.replace(/\.schema\.json$/, "") })),
].map((f) => ({ ...f, schema: read(f.file) }));

/** Every `$ref` name under a node, not following it, defaults skipped. */
function refsUnder(node, out = new Set()) {
  if (Array.isArray(node)) node.forEach((n) => refsUnder(n, out));
  else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      if (k === "default" || k === "$defs" || k === "const" || k === "enum" || RULES.has(k)) continue;
      if (k === "$ref" && typeof v === "string") out.add(v.split("/").pop());
      else if (k === "properties" && v && typeof v === "object") Object.values(v).forEach((n) => refsUnder(n, out));
      else refsUnder(v, out);
    }
  }
  return out;
}

/** The definitions the page must hold for one file: those reachable from
 *  its root, and, for a file whose root holds no members, from the
 *  definitions nothing else names. */
function expectedSections(f) {
  const defs = f.schema.$defs ?? {};
  const starts = [];
  if (f.schema.properties) starts.push(...refsUnder({ ...f.schema, $defs: undefined, title: undefined }));
  const named = new Set();
  for (const [n, d] of Object.entries(defs)) for (const r of refsUnder(d)) if (r !== n) named.add(r);
  for (const n of Object.keys(defs)) if (!named.has(n)) starts.push(n);
  const seen = new Set();
  const stack = [...starts];
  while (stack.length) {
    const n = stack.pop();
    if (seen.has(n) || !defs[n]) continue;
    seen.add(n);
    stack.push(...refsUnder(defs[n]));
  }
  const names = [...seen];
  if (f.schema.properties) names.push(f.schema.title);
  return names;
}

/** Every member name under a node (variants and inline objects
 *  included), not following `$ref`. */
function membersUnder(node, out = []) {
  if (Array.isArray(node)) node.forEach((n) => membersUnder(n, out));
  else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      if (k === "default" || k === "$defs" || k === "const" || k === "enum" || RULES.has(k)) continue;
      if (k === "properties") for (const [name, sub] of Object.entries(v)) { out.push({ name, sub }); membersUnder(sub, out); }
      else membersUnder(v, out);
    }
  }
  return out;
}

/** The enum values a member allows, through a nullable wrapper. */
function enumOf(sub) {
  if (Array.isArray(sub.enum)) return sub.enum;
  const alts = sub.anyOf ?? sub.oneOf;
  if (Array.isArray(alts)) {
    const real = alts.filter((a) => a.type !== "null");
    if (real.length === 1 && Array.isArray(real[0].enum)) return real[0].enum;
  }
  return null;
}

/** The page's definition sections: heading → its text, per schema file. */
function pageSections(text) {
  const sections = new Map(); // `${file}\0${name}` -> body
  let group = null;
  let current = null;
  for (const line of text.split("\n")) {
    const h2 = line.match(/^## (.+)$/);
    const h = line.match(/^#{3,4} (.+)$/);
    if (h2) { group = h2[1]; current = null; continue; }
    if (h) {
      const ext = h[1].match(/^(\S+) \((ext-[a-z0-9-]+)\)$/);
      let file = null, name = null;
      if (ext) { file = `extensions/${ext[2]}.schema.json`; name = ext[1]; }
      else if (group !== "Extensions") { file = files.find((f) => f.group === group)?.file ?? `?${group}`; name = h[1]; }
      if (file) {
        const id = `${file}\0${name}`;
        assert.ok(!sections.has(id), `two sections for ${name} (${file})`);
        current = id;
        sections.set(id, "");
      } else current = null;
      continue;
    }
    if (current) sections.set(current, sections.get(current) + line + "\n");
  }
  return sections;
}

const sections = pageSections(page);

test("every reachable definition has a section, and every section is a definition", () => {
  const expected = new Set();
  for (const f of files) for (const n of expectedSections(f)) expected.add(`${f.file}\0${n}`);
  for (const id of expected) assert.ok(sections.has(id), `no section for ${id.replace("\0", " ")}`);
  for (const id of sections.keys()) assert.ok(expected.has(id), `a section the schema does not hold: ${id.replace("\0", " ")}`);
});

test("every member of every definition occurs in its section, with its enum values on its line", () => {
  let members = 0;
  for (const f of files) {
    for (const name of expectedSections(f)) {
      const node = name === f.schema.title && f.schema.properties ? { ...f.schema, $defs: undefined } : f.schema.$defs[name];
      const body = sections.get(`${f.file}\0${name}`);
      const code = (body.match(/```jsonc\n([\s\S]*?)```/) ?? [])[1];
      assert.ok(code, `${name}: no jsonc block`);
      const lines = code.split("\n");
      for (const { name: member, sub } of membersUnder(node)) {
        members++;
        const own = lines.filter((l) => l.includes(`${JSON.stringify(member)}:`));
        assert.ok(own.length, `${name}: member "${member}" missing`);
        const values = enumOf(sub);
        if (values) {
          assert.ok(own.some((l) => values.every((v) => l.includes(JSON.stringify(v)))),
            `${name}: "${member}" without its allowed values ${JSON.stringify(values)}`);
        }
      }
      // A definition that is itself a list of values names every one.
      const values = [
        ...(enumOf(node) ?? []),
        ...((node.oneOf ?? node.anyOf ?? []).flatMap((a) => [...(a.enum ?? []), ...(a.const !== undefined ? [a.const] : [])])),
      ];
      for (const v of values) assert.ok(code.includes(JSON.stringify(v)), `${name}: value ${JSON.stringify(v)} missing`);
    }
  }
  assert.ok(members > 300, `walked ${members} members`);
});

// The notes a reader relies on most, counted per section against the
// schema: required members (not the one member of their object),
// `default` keywords, entity-reference markers, and closed objects
// (not a one-member alternative of a union).

/** The schema node a section is drawn from. */
const nodeOf = (f, name) =>
  name === f.schema.title && f.schema.properties ? { ...f.schema, $defs: undefined } : f.schema.$defs[name];

/**
 * Counts under one node, not following `$ref`, skipping data (defaults,
 * consts, enums). A one-member object written with its member on the
 * opening line (`{ "Tag": ` in the block) says neither "required" nor,
 * for a member that need not be there, anything but "optional"; written
 * across lines, its member reads like any other.
 */
function schemaCounts(node, code) {
  const c = { required: 0, optional: 0, default: 0, marker: 0, closed: 0 };
  const walk = (n, isAlternative) => {
    if (Array.isArray(n)) { n.forEach((x) => walk(x, false)); return; }
    if (!n || typeof n !== "object") return;
    if (n.default !== undefined) c.default++;
    if (n["x-entity-ref"] !== undefined) c.marker++;
    if (n.properties) {
      const names = Object.keys(n.properties);
      const sole = names.length === 1 && !(n.additionalProperties && typeof n.additionalProperties === "object");
      const opening = sole && code.includes(`{ ${JSON.stringify(names[0])}: `);
      const req = n.required ?? [];
      if (opening) { if (!req.includes(names[0])) c.optional++; } else c.required += req.length;
      if (n.additionalProperties === false && !(isAlternative && names.length === 1)) c.closed++;
    }
    for (const [k, v] of Object.entries(n)) {
      if (k === "default" || k === "const" || k === "enum" || k === "$defs" || RULES.has(k)) continue;
      if (k === "properties") Object.values(v).forEach((x) => walk(x, false));
      else if (k === "anyOf" || k === "oneOf") v.forEach((x) => walk(x, true));
      else walk(v, false);
    }
  };
  walk(node, false);
  return c;
}

/** The same counts read from a section's block: its notes, split at "; ". */
function pageCounts(code) {
  const c = { required: 0, optional: 0, default: 0, marker: 0, closed: 0 };
  for (const line of code.split("\n")) {
    const i = line.indexOf("// ");
    if (i < 0) continue;
    for (const note of line.slice(i + 3).replace(/:$/, "").split("; ")) {
      if (note === "required") c.required++;
      else if (note === "optional") c.optional++;
      else if (note.startsWith("default ")) c.default++;
      else if (note.startsWith("entity reference: ")) c.marker++;
      else if (note === "no other members") c.closed++;
    }
  }
  return c;
}

test("required, default, entity-reference and closed-object notes match the schema, section by section", () => {
  const total = { required: 0, optional: 0, default: 0, marker: 0, closed: 0 };
  for (const f of files) {
    for (const name of expectedSections(f)) {
      const body = sections.get(`${f.file}\0${name}`);
      const code = body.match(/```jsonc\n([\s\S]*?)```/)[1];
      const want = schemaCounts(nodeOf(f, name), code);
      assert.deepEqual(pageCounts(code), want, `${name} (${f.file})`);
      for (const k of Object.keys(total)) total[k] += want[k];
    }
  }
  // Floors that only catch an empty walk; the equality above is the check.
  for (const k of ["default", "marker", "closed", "required"]) assert.ok(total[k] > 0, `walked ${total[k]} ${k} notes`);
});

test("links between sections resolve to a heading on the page", () => {
  const anchors = new Set(page.split("\n").filter((l) => /^#{1,4} /.test(l))
    .map((l) => l.replace(/^#+ /, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")));
  for (const m of page.matchAll(/\]\(#([^)]+)\)/g)) assert.ok(anchors.has(m[1]), `#${m[1]} names no heading`);
});

// ---------------------------------------------------------------------------
// The sentence cutter, on what the schemas' descriptions really hold.

test("firstSentence: abbreviations, decimals, brackets and backticks", () => {
  assert.equal(firstSentence('Layer name (e.g., "wind", "rain"). Second.'), 'Layer name (e.g., "wind", "rain").');
  assert.equal(firstSentence('Tool and version (e.g. "Gen v0.3.5"). More.'), 'Tool and version (e.g. "Gen v0.3.5").');
  assert.equal(firstSentence("That is, i.e. this one. Next."), "That is, i.e. this one.");
  assert.equal(firstSentence("Environmental background (wind, rain, etc.)"), "Environmental background (wind, rain, etc.)");
  assert.equal(firstSentence("Wind, rain, etc. Then a sentence."), "Wind, rain, etc.");
  assert.equal(firstSentence("Volume (0.0–1.0). Scaled later."), "Volume (0.0–1.0).");
  assert.equal(firstSentence("Default 0.5 here. Then more."), "Default 0.5 here.");
  assert.equal(firstSentence("Spin about `axis` (see the pivot.) Then more."), "Spin about `axis` (see the pivot.)");
  assert.equal(firstSentence("The angle is `speed × t + phase.` Then more."), "The angle is `speed × t + phase.`");
  assert.equal(firstSentence("No full stop at all"), "No full stop at all");
  assert.equal(firstSentence("First paragraph has none\n\nThe second does."), "First paragraph has none");
  assert.equal(firstSentence("Wrapped\nover lines. Next."), "Wrapped over lines.");
  assert.equal(firstSentence("Loudness ([`SoundtrackDef::energy`](crate::SoundtrackDef::energy)). More."),
    "Loudness (`SoundtrackDef::energy`).");
  assert.equal(firstSentence("Bounded by [`MAX_ENTITY_ID`] (2^53 − 1). More."), "Bounded by `MAX_ENTITY_ID` (2^53 − 1).");
  assert.equal(firstSentence(""), "");
  assert.equal(firstSentence("   "), "");
  assert.equal(firstSentence(undefined), "");
});

// ---------------------------------------------------------------------------
// A keyword the walk does not know stops it, naming the keyword and path.

const tiny = (properties) => ({
  world: { file: "world.schema.json", schema: { title: "W", type: "object", properties } },
  state: { file: "state.schema.json", schema: { title: "S", type: "object", properties: { v: { type: "integer" } } } },
  extensions: [],
});

test("an unknown keyword fails the generator with the keyword and its path", () => {
  assert.equal(typeof renderPage(tiny({ a: { type: "string" } })), "string");
  assert.throws(() => renderPage(tiny({ a: { type: "string", if: { const: "x" } } })),
    (e) => e.message.includes('"if"') && e.message.includes("world.schema.json#/properties/a"));
  assert.throws(() => renderPage(tiny({ a: { type: "object", properties: { b: { not: {} } } } })),
    (e) => e.message.includes('"not"') && e.message.includes("#/properties/a/properties/b"));
});

test("a description, default or marker the page has no line for stops the generator", () => {
  const cases = [
    [{ type: "array", items: { type: "string", description: "x" } }, '"description"', "#/properties/a/items"],
    [{ type: "array", items: { type: "integer", "x-entity-ref": "id" } }, '"x-entity-ref"', "#/properties/a/items"],
    [{ type: "array", prefixItems: [{ type: "string", default: "x" }], minItems: 1, maxItems: 1 }, '"default"', "#/properties/a/prefixItems/0"],
    [{ anyOf: [{ type: "integer", "x-entity-ref": "bindable" }, { type: "string" }] }, '"x-entity-ref"', "#/properties/a/anyOf/0"],
    [{ oneOf: [{ type: "string", description: "x" }, { type: "null" }] }, '"description"', "#/properties/a/oneOf/0"],
    [{ anyOf: [{ type: "integer" }, { type: "string", default: "x" }] }, '"default"', "#/properties/a/anyOf/1"],
  ];
  for (const [a, keyword, at] of cases) {
    assert.throws(() => renderPage(tiny({ a })),
      (e) => e.message.includes(keyword) && e.message.includes(`world.schema.json${at}`), `${keyword} at ${at}`);
  }
});

test("a definition name whose anchor GitHub would cut differently stops the generator", () => {
  const sources = tiny({ a: { $ref: "#/$defs/A_B" } });
  sources.world.schema.$defs = { A_B: { type: "string" } };
  assert.throws(() => renderPage(sources), (e) => e.message.includes('"A_B"') && e.message.includes("world.schema.json"));
  const ext = tiny({ a: { type: "string" } });
  ext.extensions = [{ file: "extensions/ext_x.schema.json", key: "ext_x", schema: { $defs: { B: { type: "string" } } } }];
  assert.throws(() => renderPage(ext), (e) => e.message.includes('"ext_x"'));
});

// ---------------------------------------------------------------------------
// Conditional rules: listed under the block in the schema's own words,
// never walked for members, holding presence logic only, and naming
// only members the page shows where the rule speaks of them.

/**
 * A world whose one definition `O` carries `rules`. O's members: `a`
 * and `b` (strings), `list` (an array of I), `sub` (an I through a
 * `$ref`), `opt` (an I or null) and `u` (an I or a string, two forms);
 * I's members are `x` and `y`.
 */
const withRules = (rules, { closed = true } = {}) => {
  const sources = tiny({ o: { $ref: "#/$defs/O" } });
  sources.world.schema.$defs = {
    O: {
      type: "object",
      properties: {
        a: { type: "string" },
        b: { type: "string" },
        list: { type: "array", items: { $ref: "#/$defs/I" } },
        sub: { $ref: "#/$defs/I" },
        opt: { anyOf: [{ $ref: "#/$defs/I" }, { type: "null" }] },
        u: { anyOf: [{ $ref: "#/$defs/I" }, { type: "string" }] },
      },
      ...(closed ? { additionalProperties: false } : {}),
      ...rules,
    },
    I: { type: "object", properties: { x: { type: "string" }, y: { type: "string" } } },
  };
  return sources;
};
/** Section O of a page. */
const sectionO = (pageText) => pageText.split("\n### O\n")[1].split(/\n#{2,4} /)[0];
/** The rule lines of section O. */
const ruleLines = (pageText) => {
  const after = sectionO(pageText).split("```\n").slice(1).join("```\n");
  return after.split("\n").filter((l) => l.startsWith("- "));
};

test("each conditional keyword is accepted on an object with members", () => {
  const presence = { required: ["a"] };
  for (const rules of [
    { dependentRequired: { a: ["b"] } },
    { allOf: [{ description: "Rule.", ...presence }] },
    { if: presence, then: { required: ["b"] } },
    { if: presence, else: { required: ["b"] } },
    { not: presence },
    { allOf: [{ properties: { list: { contains: { required: ["x"] } } } }] },
    { if: { properties: { sub: { anyOf: [{ required: ["x"] }, { oneOf: [{ required: ["y"] }] }] } } }, then: { properties: { list: { items: { not: { required: ["x"] } } } } } },
  ]) {
    assert.equal(typeof renderPage(withRules(rules)), "string", JSON.stringify(rules));
  }
});

test("the rules come out under the block: needs, descriptions, and a fallback", () => {
  const page = renderPage(withRules({
    dependentRequired: { a: ["b"], b: ["a", "list", "sub"] },
    allOf: [
      { description: "First rule. More words.", not: { required: ["a", "b"] } },
      { not: { description: "Inner rule.", required: ["a"] } },
      { required: ["a"] },
    ],
    if: { required: ["a"] },
    then: { description: "The then branch." },
    else: { description: "The else branch." },
    not: { description: "Never <both>.", required: ["a", "b"] },
  }));
  assert.ok(page.includes("Rules among its members:\n\n- `a` needs `b`."), page);
  assert.deepEqual(ruleLines(page), [
    "- `a` needs `b`.",
    "- `b` needs `a`, `list` and `sub`.",
    "- First rule.",
    "- Inner rule.",
    "- a conditional rule this page does not show; see [`world.schema.json`](../schema/world.schema.json).",
    "- The then branch.",
    "- The else branch.",
    "- Never &lt;both>.",
  ]);
  assert.ok(page.includes('"Rules among its members", under a block'), "the reading note explains the list");
  assert.ok(!renderPage(tiny({ a: { type: "string" } })).includes("Rules among its members"), "no rule, no list, no reading note");
  // A rule on an object inside the definition names the member it sits on.
  const nested = tiny({ o: { type: "object", properties: { k: { type: "array", items: { type: "object", properties: { a: { type: "string" } }, dependentRequired: { a: ["a"] } } } } } });
  assert.ok(renderPage(nested).includes("- On `o.k[]`: `a` needs `a`."));
});

test("a value keyword inside a rule stops the generator with the keyword and its path", () => {
  const cases = [
    [{ allOf: [{ properties: { a: { type: "string" } } }] }, '"type"', "#/$defs/O/allOf/0/properties/a"],
    [{ if: { required: ["a"] }, then: { properties: { a: { $ref: "#/$defs/O" } } } }, '"$ref"', "#/$defs/O/then/properties/a"],
    [{ not: { properties: { a: { enum: ["x"] } } } }, '"enum"', "#/$defs/O/not/properties/a"],
    [{ not: { properties: { a: { const: "x" } } } }, '"const"', "#/$defs/O/not/properties/a"],
    [{ allOf: [{ properties: { list: { contains: { minimum: 1 } } } }] }, '"minimum"', "#/$defs/O/allOf/0/properties/list/contains"],
    [{ allOf: [{ additionalProperties: false }] }, '"additionalProperties"', "#/$defs/O/allOf/0"],
    [{ allOf: [{ properties: { a: { default: "x" } } }] }, '"default"', "#/$defs/O/allOf/0/properties/a"],
    [{ allOf: [{ properties: { a: { "x-entity-ref": "id" } } }] }, '"x-entity-ref"', "#/$defs/O/allOf/0/properties/a"],
    [{ allOf: [{ patternProperties: {} }] }, '"patternProperties"', "#/$defs/O/allOf/0"],
  ];
  for (const [rules, keyword, at] of cases) {
    assert.throws(() => renderPage(withRules(rules)),
      (e) => e.message.includes(keyword) && e.message.includes(`world.schema.json${at}`), `${keyword} at ${at}`);
  }
  // And a rule sits only on an object with members.
  assert.throws(() => renderPage(tiny({ a: { type: "string", dependentRequired: { x: ["y"] } } })),
    (e) => e.message.includes('"dependentRequired"') && e.message.includes("world.schema.json#/properties/a"));
});

/** Asserts that `rules` on O stops the generator naming `name`, at `at`, as no member there. */
const stopsOn = (rules, name, at, options) => assert.throws(() => renderPage(withRules(rules, options)),
  (e) => e.message.includes(`"${name}"`) && e.message.includes(`world.schema.json${at}`) && e.message.includes("names no member there"),
  `${name} at ${at}`);

test("a rule that names a member the page does not show stops the generator", () => {
  const ghost = { allOf: [{ description: "Ghost is needed.", required: ["ghost"] }] };
  stopsOn(ghost, "ghost", "#/$defs/O/allOf/0/required/0", { closed: false });
  stopsOn(ghost, "ghost", "#/$defs/O/allOf/0/required/0");
  stopsOn({ dependentRequired: { a: ["ghost"] } }, "ghost", "#/$defs/O/dependentRequired/a/0");
  stopsOn({ dependentRequired: { ghost: ["a"] } }, "ghost", "#/$defs/O/dependentRequired/ghost");
  stopsOn({ if: { properties: { ghost: { required: ["x"] } }, required: ["a"] }, then: { required: ["b"] } }, "ghost", "#/$defs/O/if/properties/ghost");
  stopsOn({ if: { required: ["list"] }, then: { properties: { list: { items: { required: ["zzz"] } } } } }, "zzz", "#/$defs/O/then/properties/list/items/required/0");
});

test("a rule's names resolve through a $ref, a nullable member and an array's items", () => {
  for (const rules of [
    { allOf: [{ properties: { sub: { required: ["x"] } } }] },
    { allOf: [{ properties: { opt: { required: ["y"] } } }] },
    { if: { properties: { list: { items: { required: ["x"] } } } }, then: { properties: { list: { items: { dependentRequired: { x: ["y"] } } } } } },
  ]) {
    assert.equal(typeof renderPage(withRules(rules)), "string", JSON.stringify(rules));
  }
  // The member's own names, not the outer object's.
  stopsOn({ allOf: [{ properties: { sub: { required: ["a"] } } }] }, "a", "#/$defs/O/allOf/0/properties/sub/required/0");
  stopsOn({ allOf: [{ properties: { list: { items: { required: ["a"] } } } }] }, "a", "#/$defs/O/allOf/0/properties/list/items/required/0");
});

test("a rule that reaches into a union of several forms, or that is not about an array, stops", () => {
  stopsOn({ allOf: [{ properties: { u: { required: ["x"] } } }] }, "x", "#/$defs/O/allOf/0/properties/u/required/0");
  stopsOn({ allOf: [{ properties: { a: { required: ["x"] } } }] }, "x", "#/$defs/O/allOf/0/properties/a/required/0");
  stopsOn({ allOf: [{ properties: { sub: { items: { required: ["x"] } } } }] }, "items", "#/$defs/O/allOf/0/properties/sub/items");
  // `contains` on the object itself: an object is not an array.
  stopsOn({ contains: { required: ["a"] } }, "contains", "#/$defs/O/contains");
  stopsOn({ not: { contains: { required: ["a"] } } }, "contains", "#/$defs/O/not/contains");
  // Under an array member it reads that array's items.
  assert.equal(typeof renderPage(withRules({ allOf: [{ properties: { list: { contains: { required: ["x"] } } } }] })), "string");
});

test("a conditional keyword's subtree adds no member to the block", () => {
  const block = (pageText) => sectionO(pageText).match(/```jsonc\n([\s\S]*?)```/)[1];
  const bare = renderPage(withRules({}));
  const ruled = renderPage(withRules({
    allOf: [{ description: "A rule.", properties: { sub: { required: ["x"] }, list: { items: { required: ["y"] } } }, required: ["b"] }],
    if: { properties: { opt: { required: ["y"] } } },
    then: { description: "Then." },
    not: { properties: { list: { contains: { required: ["x"] } } } },
    dependentRequired: { a: ["b"] },
  }));
  assert.equal(block(ruled), block(bare));
  assert.equal(ruleLines(bare).length, 0);
  assert.ok(ruleLines(ruled).length > 0);
});
