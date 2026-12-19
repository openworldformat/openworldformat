// The string forms (spec/grammar.md), executed: the page's ABNF blocks
// are parsed by the test-only interpreter beside this file and run over
// conformance/grammar/cases.json, over the asset suite's cases that are a
// question of syntax, and over every real string of each form in
// conformance/, examples/ and the extension registry, collected now.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { abnfBlocks, parseGrammar } from "./abnf.mjs";
import { buildHistory, computeEntryId } from "../src/index.js";
import { frameOf } from "../src/h3.js";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (/** @type {string} */ path) => readFileSync(join(repo, path), "utf8");
const page = read("spec/grammar.md");
const cases = JSON.parse(read("conformance/grammar/cases.json"));

/**
 * Everything that makes the suite unusable, as a list: the grammar not
 * self-contained, the page's entry rules and the cases' rules apart, a
 * rule with no cases. Empty when all is well.
 * @param {string} pageText @param {any} casesDoc
 */
export function suiteProblems(pageText, casesDoc) {
  const problems = [];
  const blocks = abnfBlocks(pageText);
  if (blocks.length === 0) return ["the page has no abnf block"];
  const g = parseGrammar(blocks.join("\n"));
  for (const name of g.undefined) problems.push(`rule "${name}" is used but not defined`);
  for (const name of g.duplicates) problems.push(`rule "${name}" is defined twice`);
  for (const name of g.incrementsWithoutRule) problems.push(`rule "${name}" has =/ with no rule before it`);
  const entries = new Set(Object.keys(casesDoc.rules ?? {}));
  for (const name of g.unused) {
    if (!entries.has(name)) problems.push(`rule "${name}" is neither used nor an entry rule`);
  }
  const defined = new Set(g.names.map((n) => n.toLowerCase()));
  for (const name of entries) {
    if (!defined.has(name.toLowerCase())) problems.push(`cases.json names rule "${name}", which the grammar lacks`);
    const rule = casesDoc.rules[name];
    if (!rule.match?.length) problems.push(`entry rule "${name}" has no strings that must match`);
    if (!rule.no_match?.length) problems.push(`entry rule "${name}" has no strings that must not match`);
  }
  const listed = new Set(entryRulesOnPage(pageText));
  for (const name of entries) if (!listed.has(name)) problems.push(`entry rule "${name}" is not in the page's list`);
  for (const name of listed) if (!entries.has(name)) problems.push(`the page lists "${name}", which cases.json lacks`);
  return problems;
}

/** The names the page lists under "## Entry rules": the backticked
 *  names of each list item, before its dash and label.
 *  @param {string} pageText */
function entryRulesOnPage(pageText) {
  const section = /^## Entry rules\n([\s\S]*?)^## /m.exec(pageText);
  if (!section) return [];
  return section[1]
    .split(/^- /m)
    .slice(1)
    .flatMap((item) => [...item.split(" \u2014 ")[0].matchAll(/`([^`]+)`/g)].map((m) => m[1]));
}

const grammar = parseGrammar(abnfBlocks(page).join("\n"));
const matches = (/** @type {string} */ rule, /** @type {string} */ s) => grammar.matches(rule, s);

test("the grammar on the page is one self-contained rulelist, and every entry rule has cases", () => {
  assert.deepEqual(suiteProblems(page, cases), []);
});

test("the suite check fails on an undefined, duplicate or unused rule, a rule the grammar lacks, and a rule with no cases", () => {
  const block = (/** @type {string} */ abnf) => page.replace(/\n## Shared parts\n/, `\n## Shared parts\n\n\`\`\`abnf\n${abnf}\n\`\`\`\n`);
  const has = (/** @type {string[]} */ problems, /** @type {RegExp} */ re) =>
    assert.ok(problems.some((p) => re.test(p)), `expected a problem like ${re}, got ${JSON.stringify(problems)}`);
  has(suiteProblems(block("digest = 64lower-hex"), cases), /"digest" is defined twice/);
  has(suiteProblems(block("stray = no-such-rule"), cases), /"no-such-rule" is used but not defined/);
  has(suiteProblems(block('stray = "x"'), cases), /"stray" is neither used nor an entry rule/);
  const extra = structuredClone(cases);
  extra.rules["no-such-rule"] = { match: [{ string: "x" }], no_match: [{ string: "y" }] };
  has(suiteProblems(page, extra), /names rule "no-such-rule", which the grammar lacks/);
  const empty = structuredClone(cases);
  empty.rules["h3-cell"].match = [];
  has(suiteProblems(page, empty), /"h3-cell" has no strings that must match/);
  const none = structuredClone(cases);
  none.rules["h3-cell"].no_match = [];
  has(suiteProblems(page, none), /"h3-cell" has no strings that must not match/);
});

test("every case: strings that must match do, strings that must not do not", () => {
  for (const [rule, { match, no_match: noMatch }] of Object.entries(cases.rules)) {
    for (const c of match) assert.equal(matches(rule, c.string), true, `${rule} must match ${JSON.stringify(c.string)} (${c.reason})`);
    for (const c of noMatch) assert.equal(matches(rule, c.string), false, `${rule} must not match ${JSON.stringify(c.string)} (${c.reason})`);
  }
});

// ---------------------------------------------------------------------------
// The asset suite's cases that are a question of syntax
// (conformance/asset-addressing/cases.json): the grammar must agree.
// Syntax: whether a path is safe, whether it is prefixed, whether a
// recorded or claimed sha256 is a digest or normalisable, whether a name
// is hash-named, and the form of a stored name. Not syntax: which rule an
// unsafe path breaks first, which name a source maps to, and every
// comparison of a name or record with a digest or with bytes.
// ---------------------------------------------------------------------------

const assets = JSON.parse(read("conformance/asset-addressing/cases.json"));

test("asset suite, paths: safe exactly when the grammar's asset-path matches", () => {
  for (const c of assets.paths) assert.equal(matches("asset-path", c.path), c.ok === true, JSON.stringify(c));
});

test("asset suite, recognition: hash-named exactly when hash-named-reference matches, promising its first 64 characters", () => {
  for (const c of assets.recognition) {
    assert.equal(matches("hash-named-reference", c.name), c.promises !== null, JSON.stringify(c));
    if (c.promises !== null) assert.equal([...c.name].slice(0, 64).join(""), c.promises);
  }
});

test("asset suite, naming: a digest given is a digest exactly when no error; every stored name has the form", () => {
  for (const c of assets.naming) {
    assert.equal(matches("digest", c.digest), c.error !== "not-a-digest", JSON.stringify(c));
    if (c.stored !== undefined) {
      for (const rule of ["stored-name", "asset-path", "hash-named-reference"]) {
        assert.equal(matches(rule, c.stored), true, `${rule}: ${JSON.stringify(c)}`);
      }
      assert.equal(matches("prefixed-asset-path", c.stored), false);
    }
  }
});

test("asset suite, normalize: normalisable exactly when claimed-digest matches", () => {
  for (const c of assets.normalize) {
    assert.equal(matches("claimed-digest", c.claim), c.digest !== null, JSON.stringify(c));
    if (c.digest !== null) assert.equal(matches("digest", c.digest), true);
  }
});

test("asset suite, references and digests: the outcomes the grammar can decide, in the spec's order", () => {
  for (const c of [...assets.references, ...assets.digests]) {
    const safe = matches("asset-path", c.path);
    const prefixed = matches("prefixed-asset-path", c.path);
    const recordOk = c.sha256 === undefined || matches("digest", c.sha256);
    const where = JSON.stringify(c);
    if (c.result === "unsafe-path") {
      assert.equal(safe, false, where);
      continue;
    }
    assert.equal(safe, true, where);
    if (c.result === "prefixed") {
      assert.equal(prefixed, true, where);
      continue;
    }
    assert.equal(prefixed, false, where);
    if (c.result === "not-a-digest") {
      assert.equal(recordOk, false, where);
      continue;
    }
    // ok, name-disagrees, missing, name-mismatch, recorded-mismatch: every
    // check of form passed; what follows compares digests, beyond syntax.
    assert.equal(recordOk, true, where);
  }
});

// ---------------------------------------------------------------------------
// Real strings, collected now from conformance/, examples/ and the registry.
// ---------------------------------------------------------------------------

/** Every JSON document under a folder: .json files whole, .jsonl line by line. @param {string} dir */
function documents(dir) {
  /** @type {{path: string, value: any}[]} */
  const out = [];
  const walk = (/** @type {string} */ abs) => {
    for (const name of readdirSync(abs)) {
      const full = join(abs, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (name.endsWith(".json")) out.push({ path: relative(repo, full), value: JSON.parse(readFileSync(full, "utf8")) });
      else if (name.endsWith(".jsonl")) {
        readFileSync(full, "utf8").split("\n").filter((l) => l.trim()).forEach((line, i) => {
          out.push({ path: `${relative(repo, full)}:${i + 1}`, value: JSON.parse(line) });
        });
      }
    }
  };
  walk(join(repo, dir));
  return out;
}

/** @param {any} value @param {(key: string, value: any, parent: any) => void} visit */
function eachMember(value, visit) {
  if (Array.isArray(value)) value.forEach((v) => eachMember(v, visit));
  else if (value !== null && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      visit(k, v, value);
      eachMember(v, visit);
    }
  }
}

// The asset and grammar suites hold deliberately malformed strings; they
// are checked against the grammar above, not here.
const own = ["conformance/asset-addressing/", "conformance/grammar/"];
const corpus = [...documents("conformance"), ...documents("examples")].filter((d) => !own.some((p) => d.path.startsWith(p)));
const registry = JSON.parse(read("spec/extensions/registry.json"));
const TEXTURES = new Set(["base_color_texture", "metallic_roughness_texture", "normal_map_texture", "emissive_texture"]);

/** @param {string} rule @param {{where: string, value: string}[]} found @param {number} least */
function allMatch(rule, found, least) {
  assert.ok(found.length >= least, `expected at least ${least} real strings for ${rule}, found ${found.length}`);
  for (const { where, value } of found) assert.equal(matches(rule, value), true, `${rule}: ${JSON.stringify(value)} in ${where}`);
}

test("real asset references are safe paths, and none is prefixed", () => {
  /** @type {{where: string, value: string}[]} */
  const found = [];
  for (const { path, value } of corpus) {
    eachMember(value, (key, v) => {
      if (TEXTURES.has(key) && typeof v === "string") found.push({ where: path, value: v });
      if ((key === "mesh_asset" || key === "File" || key === "soundtrack") && typeof v?.path === "string") {
        found.push({ where: path, value: v.path });
      }
    });
  }
  allMatch("asset-path", found, 1);
  for (const { where, value } of found) assert.equal(matches("prefixed-asset-path", value), false, `${value} in ${where}`);
});

test("real digests: a mesh's sha256, and package.json's world_sha256 and log_sha256 (proposed)", () => {
  /** @type {{where: string, value: string}[]} */
  const found = [];
  for (const { path, value } of corpus) {
    eachMember(value, (key, v) => {
      if (key === "mesh_asset" && typeof v?.sha256 === "string") found.push({ where: path, value: v.sha256 });
      if ((key === "world_sha256" || key === "log_sha256") && typeof v === "string") found.push({ where: path, value: v });
    });
  }
  allMatch("digest", found, 4);
});

test("real extension names (proposed): registry keys, package.json extensions, every ext- key", () => {
  /** @type {{where: string, value: string}[]} */
  const found = Object.keys(registry.extensions).map((name) => ({ where: "registry", value: name }));
  for (const { path, value } of corpus) {
    eachMember(value, (key, v, parent) => {
      if (/^ext-/i.test(key)) found.push({ where: path, value: key });
      if (key === "extensions" && Array.isArray(v) && "format_version" in parent) {
        for (const name of v) found.push({ where: path, value: name });
      }
    });
  }
  allMatch("extension-name", found, Object.keys(registry.extensions).length);
});

test("real extension versions (proposed): the registry's", () => {
  allMatch("extension-version", Object.entries(registry.extensions).map(([name, e]) => ({ where: name, value: e.version })), 1);
});

test("real H3 cells and bodies: the ext-h3 world and its outcomes", () => {
  /** @type {{where: string, value: string}[]} */
  const cells = [];
  /** @type {{where: string, value: string}[]} */
  const bodies = [];
  for (const { path, value } of corpus.filter((d) => /(^|\/)h3\.json$/.test(d.path))) {
    eachMember(value, (key, v) => {
      if (key === "cell" && typeof v === "string") cells.push({ where: path, value: v });
      if (key === "body" && typeof v === "string") bodies.push({ where: path, value: v });
      if (key === "cell_centres") for (const cell of Object.keys(v)) cells.push({ where: path, value: cell });
    });
  }
  allMatch("h3-cell", cells, 3);
  allMatch("h3-body", bodies, 1);
});

test("real entry ids and refs that take a form: line-<n> and sha256:<digest>", () => {
  /** @type {{where: string, value: string}[]} */
  const ids = [];
  for (const { path, value } of corpus) {
    if (path.includes(".jsonl:")) {
      for (const key of ["id", "parent"]) if (typeof value[key] === "string") ids.push({ where: path, value: value[key] });
    }
    if (path.endsWith("package.json") && value.refs) {
      for (const ref of Object.values(value.refs)) if (typeof ref === "string") ids.push({ where: path, value: ref });
    }
  }
  assert.ok(ids.length > 0);
  allMatch("synthesized-entry-id", ids.filter((i) => /^line-/i.test(i.value)), 1);
  allMatch("content-entry-id", ids.filter((i) => /^sha256:/i.test(i.value)), 0);
});

test("real snapshot names of the rev-<N> form", () => {
  /** @type {{where: string, value: string}[]} */
  const found = [];
  for (const pkg of readdirSync(join(repo, "examples"))) {
    let names = [];
    try {
      names = readdirSync(join(repo, "examples", pkg, "snapshots"));
    } catch {
      continue;
    }
    for (const name of names) if (/^rev-/i.test(name)) found.push({ where: pkg, value: `snapshots/${name}` });
  }
  allMatch("snapshot-rev-path", found, 0);
});

test("real state keys (proposed): every declared field and every key a state op writes", () => {
  /** @type {{where: string, value: string}[]} */
  const found = [];
  for (const { path, value } of corpus) {
    if (path.endsWith("state.json") && value?.fields) {
      for (const name of Object.keys(value.fields)) found.push({ where: path, value: name });
    }
    eachMember(value, (key, v) => {
      if (key !== "ops" || !Array.isArray(v)) return;
      for (const op of v) {
        if (op?.state !== null && typeof op?.state === "object" && !Array.isArray(op.state)) {
          for (const k of Object.keys(op.state)) found.push({ where: path, value: k });
        }
      }
    });
  }
  allMatch("state-key", found, 4);
});

test("real merged names: every spawn the merge corpus renamed", () => {
  /** @type {{where: string, value: string}[]} */
  const found = [];
  const dir = join(repo, "conformance/merge/cases");
  /** @param {any} before @param {any} after @param {string} where */
  const pair = (before, after, where) => {
    if (Array.isArray(before) && Array.isArray(after)) {
      before.forEach((b, i) => pair(b, after[i], where));
    } else if (before && after && typeof before === "object" && typeof after === "object") {
      const was = before.SpawnEntity?.entity?.name;
      const now = after.SpawnEntity?.entity?.name;
      if (typeof was === "string" && typeof now === "string" && was !== now) {
        assert.ok(now.startsWith(`${was}-`), `${now} renames ${was} in ${where}`);
        found.push({ where, value: now });
      }
      for (const k of Object.keys(before)) pair(before[k], after[k], where);
    }
  };
  for (const name of readdirSync(dir)) {
    const c = JSON.parse(readFileSync(join(dir, name), "utf8"));
    pair(c.branch, c.expected.entries, name);
  }
  allMatch("merged-name", found, 1);
});

// ---------------------------------------------------------------------------
// The JS reference, where it decides or writes one of these forms.
// ---------------------------------------------------------------------------

test("the JS reference's ext-h3 reader takes a cell exactly when h3-cell matches", () => {
  const { match, no_match: noMatch } = cases.rules["h3-cell"];
  for (const { string, verdict } of [...match.map((c) => ({ ...c, verdict: true })), ...noMatch.map((c) => ({ ...c, verdict: false }))]) {
    const world = { environment: { "ext-h3": { cell: string, resolution: 15 } } };
    assert.equal(frameOf(/** @type {any} */ (world)) !== null, verdict, JSON.stringify(string));
  }
});

test("the JS reference writes content-entry-id and synthesized-entry-id in their forms", () => {
  const entries = [
    { revision: 1, ops: [{ state: { "score.tour": 1 } }] },
    { revision: 1, ops: [{ clock: { playing: true, position_s: 0 } }] },
  ];
  for (const entry of entries) assert.equal(matches("content-entry-id", computeEntryId(entry)), true);
  const { ordered } = buildHistory(/** @type {any} */ (entries));
  for (const { id } of ordered) assert.equal(matches("synthesized-entry-id", id), true, id);
});
