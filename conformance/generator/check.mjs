/**
 * ext-generator 0.1 (proposed): the page's rules, run. The cases, in
 * JavaScript and through the WebAssembly module the example package carries;
 * the package itself; and the harder corners of running a part again, on a
 * small second generator that nests, points and sets the scene.
 *
 *   node --test conformance/generator/check.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  canonicalJson, computeEntryId, computeInverse, foldLog, foldPath, ingest, manifestText, mergeBranch, parseLogLine, parseManifest, toManifest,
} from "../../js/src/index.js";
import { GENERATORS, pcg32, riverside } from "./riverside.mjs";
import { KEY, check, compare, digestOf, firstRun, inputsOf, run, runAgain, runModule, validate } from "./reference.mjs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const sha = (t) => createHash("sha256").update(t).digest("hex");
const cases = JSON.parse(read("cases.json"));
const EXAMPLE = "../../examples/riverside-hamlet/";

/** Commit a batch as an authority does, or fail the test with its reasons. */
function commit(state, ops) {
  const done = ingest(state, { ops });
  assert.ok(done.ok, done.errors?.join("\n"));
  return done;
}
/** Undo a commit: the inverse of each op, last first. */
function undo(before, ops) {
  const inverses = [];
  let at = before;
  for (const op of ops) { inverses.unshift(computeInverse(op, at)); at = foldLog(toManifest(at), [{ ops: [op], revision: 1 }]); }
  return foldLog(toManifest(at), [{ ops: inverses, revision: 2 }]);
}
const named = (state, name) => state.entities.find((e) => e.name === name);
const withoutFloor = (state) => { const m = toManifest(state); delete m.next_entity_id; return manifestText(m); };

const base = parseManifest(read(`${EXAMPLE}snapshots/base.json`), { strict: true });
const entries = read(`${EXAMPLE}ops.jsonl`).trim().split("\n").map((l) => parseLogLine(l, { strict: true }));
const at = (n) => foldLog(base, entries.slice(0, n));
const pinned = named(at(1), "hamlet")[KEY].module_sha256;
const wasm = readFileSync(new URL(`${EXAMPLE}assets/${pinned}.wasm`, import.meta.url));

test("PCG32 is ext-npc's when its stream is 0", () => {
  const next = pcg32(12, 0);
  assert.deepEqual([next(), next(), next(), next()], [0x51af0a5e, 0x3a589a59, 0x327eaf42, 0x07ccea1d]);
});

test("the cases: JavaScript and the WebAssembly module agree on every byte", () => {
  for (const c of cases.runs) {
    assert.equal(digestOf(riverside(c)), c.made_sha256, c.name);
    assert.equal(manifestText(runModule(wasm, c)), manifestText(riverside(c)), c.name);
  }
  for (const c of cases.refused) {
    assert.throws(() => riverside(c), undefined, c.name);
    assert.throws(() => runModule(wasm, c), undefined, c.name);
  }
});

test("the package folds to its head, its hashes hold, and its entries are a chain of hashes", () => {
  const manifest = read(`${EXAMPLE}manifest.json`), pkg = JSON.parse(read(`${EXAMPLE}package.json`));
  assert.equal(manifestText(toManifest(at(3))), manifest);
  assert.equal(manifestText(toManifest(foldPath(base, entries, pkg.refs.main))), manifest);
  assert.equal(pkg.world_sha256, sha(manifest));
  assert.equal(pkg.log_sha256, sha(read(`${EXAMPLE}ops.jsonl`)));
  assert.equal(sha(wasm), pinned);
  entries.forEach((e, i) => {
    assert.equal(e.id, computeEntryId(e));
    assert.equal(e.parent, entries[i - 1]?.id);
  });
});

test("a host with nothing but a WebAssembly engine makes the hamlet from the package alone", () => {
  const record = named(at(3), "hamlet")[KEY];
  const host = { generators: {}, modules: new Map([[pinned, wasm]]) };
  assert.equal(check(record, host).result, "match");
  assert.equal(check(record, { generators: {} }).result, "not run");
  const other = Uint8Array.from(wasm); other[other.length - 1] ^= 1;
  assert.equal(check(record, { generators: {}, modules: new Map([[pinned, other]]) }).result, "not run");
});

test("a check tells the wrong number, the wrong version and too large a program", () => {
  for (const n of [1, 2, 3]) {
    const record = named(at(n), "hamlet")[KEY];
    validate(record);
    assert.equal(check(record).result, "match");
    assert.equal(check({ ...record, seed: record.seed + 1 }).result, "differs");
    assert.equal(check({ ...record, version: 2 }).result, "not run");
    assert.equal(check({ ...record, program: "\n".repeat(65537) }).result, "not run");
  }
});

test("the hand's edits are found by comparing with a fresh run", () => {
  const state = at(2), root = named(state, "hamlet");
  const found = compare(state, root.id, root[KEY], run(root[KEY])).filter((x) => x.state !== "untouched");
  assert.deepEqual(found.map((x) => [x.name, x.state, ...x.changed]), [
    ["air", "edited", "audio/volume"], ["house-3", "removed"], ["house-3/door", "removed"],
    ["inn", "edited", "material/color"], ["house-7", "edited", "material/color"],
  ]);
});

test("the example's third entry, worked out again to the op, and undone whole", () => {
  const before = at(2), after = at(3), hamlet = named(before, "hamlet");
  const again = runAgain(before, hamlet.id, inputsOf(named(after, "hamlet")[KEY]));
  const done = commit(before, again.ops);
  assert.deepEqual(done.ops, entries[2].ops);
  assert.deepEqual(done.warnings, []);
  assert.equal(withoutFloor(undo(before, done.ops)), withoutFloor(before));
  const was = (n) => named(before, `hamlet/${n}`), now = (n) => named(after, `hamlet/${n}`);
  // The role found a new house: the inn moved, and is still red.
  assert.notDeepEqual(now("inn").transform, was("inn").transform);
  assert.deepEqual(now("inn").material.color, [0.7, 0.12, 0.1, 1]);
  assert.equal(now("inn").id, was("inn").id);
  // The wind is the run's, its loudness the hand's.
  assert.deepEqual(now("air").audio, { kind: "ambient", source: { Wind: { speed: 0.6, gustiness: 0.5 } }, volume: 0.15 });
  // House 7 is an orphan: it stays as it was, door and all, and is listed.
  assert.deepEqual([now("house-7"), now("house-7/door")], [was("house-7"), was("house-7/door")]);
  assert.deepEqual(named(after, "hamlet")[KEY].kept, [was("house-7").id, was("house-7/door").id]);
  assert.equal(now("house-6"), undefined);                 // nobody touched it, and it is gone
  assert.equal(now("house-3"), undefined);                 // the hand removed it, and it stays away
  assert.equal(named(after, "bird-house").parent, now("house-1").id);
  assert.equal(again.notes.length, 3);
});

test("an orphan that is made again is taken back as it stands", () => {
  const before = at(3), hamlet = named(before, "hamlet");
  const again = runAgain(before, hamlet.id, inputsOf(named(at(1), "hamlet")[KEY]));
  const after = commit(before, again.ops).state;
  assert.deepEqual(named(after, "hamlet/house-7"), named(before, "hamlet/house-7"));
  assert.equal(after.entities.filter((e) => e.name.startsWith("hamlet/house-7")).length, 2);
  assert.equal(named(after, "hamlet")[KEY].kept, undefined);
  assert.equal(compare(after, hamlet.id, named(after, "hamlet")[KEY], run(named(after, "hamlet")[KEY])).filter((x) => x.name === "house-7")[0].state, "edited");
});

test("the same inputs again change nothing but the slots of what was removed", () => {
  const before = at(2), hamlet = named(before, "hamlet");
  const again = runAgain(before, hamlet.id, inputsOf(hamlet[KEY]));
  assert.equal(again.ops.length, 1);
  assert.deepEqual(again.ops[0].ModifyEntity.patch[KEY].made.filter((id) => id === null).length, 2);
});

test("dropping the record loses the record and nothing else", () => {
  const { state } = commit(at(3), [{ ModifyEntity: { id: "hamlet", patch: { [KEY]: null } } }]);
  assert.equal(state.entities.length, at(3).entities.length);
  assert.equal(named(state, "hamlet")[KEY], undefined);
});

test("a strict authority binds `made` by name, and refuses a name no entity holds", () => {
  const start = foldLog(base, []);
  const made = riverside(cases.runs[3]);
  const block = { generator: "riverside", version: 1, seed: 0, program: "", made: ["air"], made_sha256: digestOf(made) };
  const spawn = [{ SpawnEntity: { entity: { name: "one" } } }, { SpawnEntity: { entity: { ...made.entities[0], id: undefined, parent: "one" } } }];
  const done = commit(start, [...spawn, { ModifyEntity: { id: "one", patch: { [KEY]: block } } }]);
  assert.deepEqual(named(done.state, "one")[KEY].made, [done.spawned.air]);
  const bad = ingest(start, [...spawn, { ModifyEntity: { id: "one", patch: { [KEY]: { ...block, kept: ["nobody"] } } } }]);
  assert.equal(bad.ok, false);
});

test("a malformed block is refused at its pointer", () => {
  const good = named(at(1), "hamlet")[KEY];
  for (const [change, pointer] of [
    [{ sead: 1 }, "/sead"], [{ generator: "" }, "/generator"], [{ version: 0 }, "/version"], [{ seed: -1 }, "/seed"],
    [{ seed: 2 ** 53 }, "/seed"], [{ params: [] }, "/params"], [{ program: 3 }, "/program"], [{ prefix: 3 }, "/prefix"],
    [{ program: "é".repeat(32769) }, "/program"], [{ made: undefined }, "/made"], [{ made: [4, 4] }, "/made/1"],
    [{ kept: [null] }, "/kept/0"], [{ kept: [4] }, "/kept/0"], [{ made_sha256: "ABC" }, "/made_sha256"], [{ module_sha256: "x" }, "/module_sha256"],
  ]) assert.throws(() => validate({ ...good, ...change }), new RegExp(`^Error: /${KEY}${pointer}:`));
});

test("a merge that renumbers a branch's part keeps `made` pointing at it", () => {
  const start = foldLog(base, []);
  const branch = commit(start, firstRun(start, { name: "part" }, { generator: "riverside", version: 1, seed: 7, program: "houses 2 0 700" }));
  const main = commit(start, [{ SpawnEntity: { entity: { name: "a" } } }, { SpawnEntity: { entity: { name: "b" } } }]).state;
  const merged = mergeBranch(main, [{ revision: 1, ops: branch.ops }]);
  const state = foldLog(toManifest(main), merged.entries), part = named(state, "part");
  assert.ok(part.id > 4);
  assert.ok(compare(state, part.id, part[KEY], run(part[KEY])).every((x) => x.state === "untouched"));
});

// A second generator, for the corners. Program: "called <name>" for what it
// makes, and one house a line, "<name> [door] [sign] [tall] [watch] [in] [night]
// [dawn] [bells] [drums]"; `watch` looks at the first house, `in` stands in it.
const houses = ({ program }) => {
  const entities = [], world = { version: 3, meta: { name: "houses" }, entities };
  for (const line of program.split("\n").filter(Boolean)) {
    const [name, ...has] = line.split(" ");
    if (name === "called") { world.meta.name = has.join(" "); continue; }
    const id = entities.push({ id: entities.length + 1, name, shape: { Cuboid: { x: 4, y: has.includes("tall") ? 6 : 3, z: 4 } } });
    if (has.includes("watch")) entities[id - 1].behaviors = [{ LookAt: { target: 1 } }];
    if (has.includes("in")) entities[id - 1].parent = 1;
    if (has.includes("door")) entities.push({ id: entities.length + 1, name: `${name}/door`, parent: id, shape: { Cuboid: { x: 1, y: 2, z: 0.1 } } });
    if (has.includes("sign")) entities.push({ id: entities.length + 1, name: `${name}/sign`, parent: id, behaviors: [{ LookAt: { target: id } }] });
    if (has.includes("night")) world.environment = { background_color: [0.1, 0.1, 0.2, 1] };
    if (has.includes("dawn")) world.environment = { background_color: [0.9, 0.6, 0.4, 1], ambient_intensity: 60 };
    for (const [word, volume] of [["bells", 0.5], ["drums", 0.7]]) {
      if (has.includes(word)) (world.ambience ??= []).push({ name: word, source: { Hum: { frequency: has.includes("tall") ? 440 : 220, warmth: 0.5 } }, volume });
    }
  }
  return world;
};
const host = { generators: { ...GENERATORS, houses: { 1: houses } } };
const town = (program) => ({ generator: "houses", version: 1, seed: 0, program });
function built(program, start = foldLog(base, []), prefix = "") {
  return commit(start, firstRun(start, { name: "town" }, town(program), { host, prefix })).state;
}
const again = (state, program) => {
  const r = runAgain(state, named(state, "town").id, town(program), { host });
  return { ...r, state: commit(state, r.ops).state };
};

test("references inside a made world are placed, and compared, through `made`", () => {
  const state = built("inn door sign");
  assert.equal(named(state, "inn/sign").behaviors[0].LookAt.target, named(state, "inn").id);
  const next = again(state, "mill\ninn door sign");
  assert.deepEqual([next.notes.length, next.ops.length], [0, 2]);        // the mill, and the record
});

test("a thing no longer made goes, unless a hand edited it or built on it", () => {
  let state = built("inn door\nmill door\nbarn door");
  state = commit(state, [
    { ModifyEntity: { id: "mill/door", patch: { material: { color: [1, 0, 0, 1] } } } },
    { SpawnEntity: { entity: { name: "nest", parent: "barn" } } },
  ]).state;
  const next = again(state, "well");
  assert.deepEqual(["inn", "inn/door", "mill", "mill/door", "barn", "barn/door", "nest", "well"].filter((n) => named(next.state, n)),
    ["mill", "mill/door", "barn", "barn/door", "nest", "well"]);
  const { made, kept } = named(next.state, "town")[KEY];
  assert.deepEqual([made.length, kept.length], [1, 4]);
  // Deleted by hand later, an orphan leaves the list at the next run.
  const less = commit(next.state, [{ DeleteEntity: { id: "mill" } }]).state;
  assert.equal(named(again(less, "well tall").state, "town")[KEY].kept.length, 2);
});

test("both changed one thing: another field follows the run, the same field stays the hand's", () => {
  let state = built("inn");
  state = commit(state, [{ ModifyEntity: { id: "inn", patch: { transform: { rotation_degrees: [0, 45, 0] } } } }]).state;
  const next = again(state, "inn tall");
  assert.equal(next.notes.length, 0);
  assert.equal(named(next.state, "inn").shape.Cuboid.y, 6);
  assert.deepEqual(named(next.state, "inn").transform.rotation_degrees, [0, 45, 0]);
  state = commit(state, [{ ModifyEntity: { id: "inn", patch: { shape: { Sphere: { radius: 2 } } } } }]).state;
  const clash = again(state, "inn tall");
  assert.deepEqual(named(clash.state, "inn").shape, { Sphere: { radius: 2 } });
  assert.match(clash.notes[0], /^inn: shape was changed by hand and by the run/);
});

test("what a person removed stays away, with what sat under it", () => {
  let state = built("inn door");
  state = commit(state, [{ DeleteEntity: { id: "inn" } }]).state;
  const next = again(state, "inn door sign\nmill");
  assert.equal(named(next.state, "inn/sign"), undefined);
  assert.deepEqual(named(next.state, "town")[KEY].made.slice(0, 3), [null, null, null]);
  assert.equal(named(again(next.state, "inn door sign tall\nmill").state, "inn"), undefined);
});

test("a reference to what a person removed goes to the root, never to nothing", () => {
  let state = built("inn\nmill watch");
  state = commit(state, [{ DeleteEntity: { id: "inn" } }]).state;
  const next = again(state, "inn\nmill watch\nwell watch"), root = named(next.state, "town").id;
  for (const name of ["mill", "well"]) assert.equal(named(next.state, name).behaviors[0].LookAt.target, root);
  assert.equal(again(next.state, "inn\nmill watch\nwell watch").ops.length, 1);
  assert.ok(compare(next.state, root, named(next.state, "town")[KEY], run(named(next.state, "town")[KEY], host)).slice(1).every((x) => x.state === "untouched"));
});

// A third, for places. Program: "<name> <under, or -> <x> [looks at]" a line.
const blocks = ({ program }) => {
  const entities = [], ids = {};
  for (const line of program.split("\n").filter(Boolean)) {
    const [name, under, x, target] = line.split(" ");
    ids[name] = entities.push({
      id: entities.length + 1, name, transform: { position: [Number(x), 0, 0] }, shape: { Cuboid: { x: 1, y: 1, z: 1 } },
      ...(under === "-" ? {} : { parent: ids[under] }), ...(target ? { behaviors: [{ LookAt: { target: ids[target] } }] } : {}),
    });
  }
  return { version: 3, meta: { name: "blocks" }, entities };
};
const yard = (program) => ({ generator: "blocks", version: 1, seed: 0, program });
const yardHost = { generators: { blocks: { 1: blocks } } };

test("a thing with no new place stays where it is, and so does what it stands under", () => {
  let { state } = commit(foldLog(base, []), firstRun(foldLog(base, []), { name: "yard" }, yard("inn - 1\nbarn - 2\ncart barn 3"), { host: yardHost }));
  const was = (n) => named(state, n), root = was("yard").id;
  state = commit(state, [{ DeleteEntity: { id: "inn" } }]).state;
  // The plan moves the cart into the inn, which is gone, and drops the barn.
  const next = runAgain(state, root, yard("inn - 1\ncart inn 9"), { host: yardHost });
  const after = commit(state, next.ops).state;
  assert.deepEqual([named(after, "cart"), named(after, "barn")], [was("cart"), was("barn")]);
  assert.deepEqual(named(after, "yard")[KEY].made, [null, was("cart").id]);
  assert.deepEqual(named(after, "yard")[KEY].kept, [was("barn").id]);
  assert.equal(next.notes.length, 3);
});

test("a thing is never put under itself", () => {
  const start = foldLog(base, []);
  let { state } = commit(start, firstRun(start, { name: "yard" }, yard("inn - 1\nbarn - 2"), { host: yardHost }));
  const root = named(state, "yard").id;
  state = commit(state, [{ ModifyEntity: { id: "inn", patch: { parent: "barn" } } }]).state;
  const after = commit(state, runAgain(state, root, yard("inn - 1\nbarn inn 5"), { host: yardHost }).ops).state;
  assert.equal(named(after, "inn").parent, named(after, "barn").id);
  assert.deepEqual(named(after, "barn"), named(state, "barn"));
});

test("random edits and new plans: nothing a hand did is gone, and nothing that stands is unlisted", () => {
  for (let seed = 0; seed < 1500; seed++) {
    const next = pcg32(seed, 1), d = (n) => next() % n;
    const plan = () => {
      const lines = [], names = [], one = () => names[d(names.length)];
      for (const n of "abcdefgh") {
        if (d(3) === 0) continue;
        lines.push(`${n} ${names.length > 0 && d(2) ? one() : "-"} ${1 + d(9)}${names.length > 0 && d(4) === 0 ? ` ${one()}` : ""}`);
        names.push(n);
      }
      return lines.join("\n");
    };
    const start = foldLog(base, []);
    let { state } = commit(start, firstRun(start, { name: "yard" }, yard(plan()), { host: yardHost }));
    const root = named(state, "yard").id;
    for (let step = 0; step < 4; step++) {
      for (let k = d(4); k > 0; k--) {
        const things = state.entities.filter((e) => e.id > root);
        if (things.length === 0) break;
        const { id } = things[d(things.length)];
        const done = ingest(state, { ops: [[
          { DeleteEntity: { id } }, { SpawnEntity: { entity: { name: `sign-${step}${k}`, parent: id } } },
          ...[{ name: `x${step}${k}` }, { transform: { scale: [2, 1, 1] } }, { transform: { position: [50 + d(9), 0, 0] } }, { parent: things[d(things.length)].id }]
            .map((patch) => ({ ModifyEntity: { id, patch } })),
        ][d(6)]] });
        if (done.ok) state = done.state;                                    // not when a hand would put a thing under itself
      }
      const record = state.byId.get(root)[KEY], found = compare(state, root, record, run(record, yardHost));
      const again = runAgain(state, root, yard(plan()), { host: yardHost });
      const after = commit(state, again.ops).state, now = after.byId.get(root)[KEY], where = `seed ${seed}, step ${step}`;
      const listed = new Set([...now.made, ...(now.kept ?? [])]), known = new Set([...record.made, ...(record.kept ?? [])]);
      for (const id of listed) assert.ok(id === null || after.byId.has(id), `${where}: ${id} is listed and gone`);
      for (const e of state.entities) {
        if (e.id <= root) continue;
        if (!known.has(e.id)) assert.ok(after.byId.has(e.id), `${where}: ${e.name} was a hand's`);
        else assert.equal(listed.has(e.id), after.byId.has(e.id), `${where}: ${e.name} stands unlisted`);
      }
      for (const { id, name, changed } of found.filter((x) => x.state === "edited")) {
        const [had, has] = [state.byId.get(id), after.byId.get(id)];
        assert.equal(has?.name, had.name, `${where}: ${name}`);
        for (const [k, m] of changed.map((c) => c.split("/"))) assert.deepEqual(m ? has[k]?.[m] : has[k], m ? had[k]?.[m] : had[k], `${where}: ${name}/${k}`);
      }
      const twice = runAgain(after, root, inputsOf(now), { host: yardHost });
      assert.deepEqual(twice.ops, [{ ModifyEntity: { id: root, patch: { [KEY]: now } } }], `${where}: run twice`);
      state = after;
    }
  }
});

test("a run that changes nothing but its record is still one edit, the record", () => {
  let state = built("inn\nmill");
  state = commit(state, [{ ModifyEntity: { id: "mill", patch: { transform: { scale: [2, 2, 2] } } } }]).state;
  const next = again(state, "inn");
  assert.deepEqual(next.ops.map((op) => [Object.keys(op)[0], ...Object.keys(op.ModifyEntity.patch)]), [["ModifyEntity", KEY]]);
  assert.deepEqual(named(next.state, "town")[KEY].kept, [named(state, "mill").id]);
});

test("a world takes the name of the run that made it, until somebody names it", () => {
  const name = (s) => toManifest(s).meta.name;
  let state = built("called Mill village\ninn night");
  assert.equal(name(state), "riverside-hamlet");                      // the author's to give, not the run's to take
  assert.equal(name(again(state, "called Low village\ninn night").state), "riverside-hamlet");
  state = commit(state, [{ ModifyWorld: { patch: { meta: { name: "Mill village" } } } }]).state;
  const next = again(state, "called Low village\ninn night").state;
  assert.equal(name(next), "Low village");
  assert.equal(toManifest(next).meta.description, base.meta.description);
  assert.equal(name(again(state, "called Low village\ninn").state), "Mill village");   // no longer a run that sets the scene
});

test("a moved root, two parts of one kind, a taken name and a renamed thing", () => {
  const start = commit(foldLog(base, []), [{ SpawnEntity: { entity: { name: "town/inn" } } }]).state;
  let state = built("inn", start, "town/");
  assert.ok(named(state, "town/inn-2"));                                  // the merge rule's suffix, and still untouched
  state = commit(state, [{ ModifyEntity: { id: "town", patch: { transform: { position: [9, 0, 9] } } } }]).state;
  const next = again(state, "inn tall");
  assert.equal(next.notes.length, 0);
  assert.equal(named(next.state, "town/inn-2").shape.Cuboid.y, 6);
  assert.deepEqual(named(next.state, "town").transform.position, [9, 0, 9]);
  const renamed = commit(state, [{ ModifyEntity: { id: "town/inn-2", patch: { name: "tavern" } } }]).state;
  assert.equal(named(again(renamed, "inn tall").state, "tavern").shape.Cuboid.y, 6);  // follows, under its new name
  assert.ok(named(again(renamed, "mill").state, "tavern"));                           // and is not dropped
});

test("the scene follows the same rule, its background layers by name", () => {
  const state = built("inn night bells drums");
  assert.deepEqual(state.environment, { background_color: [0.1, 0.1, 0.2, 1] });
  assert.equal(again(state, "inn dawn").state.environment.ambient_intensity, 60);
  const mine = commit(state, [
    { SetEnvironment: { env: { fog_density: 0.02 } } },
    { SetAmbience: { ambience: [{ ...state.ambience[0], volume: 0.1 }, state.ambience[1], { name: "crickets", source: { Hum: { frequency: 90, warmth: 1 } }, volume: 0.2 }] } },
  ]).state;
  const next = again(mine, "inn dawn bells tall");
  assert.deepEqual(next.state.environment, { ambient_intensity: 60, background_color: [0.9, 0.6, 0.4, 1], fog_density: 0.02 });
  assert.deepEqual(next.state.ambience.map((l) => [l.name, l.volume, l.source.Hum.frequency]), [["bells", 0.1, 440], ["crickets", 0.2, 90]]);
});

test("a program that changes what is there is history: a tool op the format already has", () => {
  const state = at(3);
  const program = "paint red every house taller than 3";
  const ops = commit(state, state.entities.filter((e) => /^hamlet\/house-[0-9]+$/.test(e.name) && e.shape.Cuboid.y > 3)
    .map((e) => ({ ModifyEntity: { id: e.id, patch: { material: { color: [0.7, 0.12, 0.1, 1] } } } }))).ops;
  const tool = { tool: "painter", args: { version: 1, seed: 0, program }, result_hash: `sha256:${sha(canonicalJson(ops))}` };
  const line = JSON.stringify({ revision: 4, timestamp_ms: 0, author: { name: "field-agent", source: "ai" }, ops: [tool, ...ops] });
  const entry = parseLogLine(line, { strict: true });
  assert.ok(ops.length > 0);
  assert.equal(foldLog(toManifest(state), [entry]).appliedEdits, ops.length);
});
