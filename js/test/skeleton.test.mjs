// The world document at a glance (spec/skeleton.md) is generated from
// the schemas by schema/generate-skeleton.mjs. These tests fail when the
// committed page drifts from the schemas, and check the page against
// the schemas with a walk of their own, so a generator that drops a
// definition, a member or an allowed value fails here too.

import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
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
      if (k === "default" || k === "$defs" || k === "const" || k === "enum") continue;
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
      if (k === "default" || k === "$defs" || k === "const" || k === "enum") continue;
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
