/**
 * Write `examples/riverside-hamlet/`, the package ext-generator's page walks
 * through: a hamlet made by a run, five edits by hand, and the hamlet made
 * again, smaller, with the edits kept. Every batch goes through the JS
 * reference's `ingest`, so an authority could have written the package.
 *
 *   node conformance/generator/generate-example.mjs riverside.wasm
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { canonicalJson, computeEntryId, foldLog, ingest, manifestText, parseManifest, toManifest } from "../../js/src/index.js";
import { firstRun, runAgain } from "./reference.mjs";

const dir = new URL("../../examples/riverside-hamlet/", import.meta.url);
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const wasm = readFileSync(process.argv[2]);

const base = {
  version: 3,
  meta: { name: "riverside-hamlet", description: "A hamlet a generator made, five edits by hand, and the hamlet made again with fewer houses and every edit kept." },
  environment: { background_color: [0.62, 0.74, 0.86, 1], ambient_intensity: 200 },
  next_entity_id: 3,
  entities: [
    { id: 1, name: "ground", shape: { Plane: { x: 60, z: 40 } }, material: { color: [0.42, 0.52, 0.3, 1], roughness: 1 } },
    { id: 2, name: "sun", light: { light_type: "directional", direction: [-0.4, -1, -0.5], intensity: 12000, color: [1, 0.96, 0.88, 1] } },
  ],
};
const first = {
  generator: "riverside", version: 1, module_sha256: sha(wasm), seed: 1307, params: { wind: 3 },
  program: "river -600 500\nbridge 600\nhouses 7 400 700\n",
};
const second = { ...first, params: { wind: 6 }, program: "river -600 500\nbridge 600\nhouses 5 400 900\n" };
const RED = [0.7, 0.12, 0.1, 1];

let state = foldLog(parseManifest(manifestText(base)), []);
let revision = 0, parent = null;
const lines = [];
function commit(author, message, ops) {
  const done = ingest(state, { ops });
  if (!done.ok) throw new Error(`${message}:\n${done.errors.join("\n")}`);
  state = done.state;
  const entry = { revision: ++revision, timestamp_ms: 1790000000000 + revision * 86400000, author, message, ops: done.ops };
  if (parent) entry.parent = parent;
  parent = entry.id = computeEntryId(entry);
  lines.push(canonicalJson(entry));
}

commit({ name: "field-agent", source: "ai" }, "a hamlet by the river, with a bridge", firstRun(state, { name: "hamlet" }, first, { prefix: "hamlet/" }));
commit({ name: "maya", source: "hand" }, "red for the inn and house 7, a quieter wind, a bird house, and house 3 goes", [
  { ModifyEntity: { id: "hamlet/house-7", patch: { material: { color: RED } } } },
  { ModifyEntity: { id: "hamlet/inn", patch: { material: { color: RED } } } },
  { ModifyEntity: { id: "hamlet/air", patch: { audio: { ...state.entities.find((e) => e.name === "hamlet/air").audio, volume: 0.15 } } } },
  { SpawnEntity: { entity: { name: "bird-house", parent: "hamlet/house-1", transform: { position: [0, 1, 2.1] }, shape: { Cuboid: { x: 0.2, y: 0.3, z: 0.2 } } } } },
  { DeleteEntity: { id: "hamlet/house-3" } },
]);
const again = runAgain(state, state.nameToId.get("hamlet"), second);
commit({ name: "field-agent", source: "ai" }, "five houses, further apart, on a windier day", again.ops);
console.log(again.notes.join("\n"));

mkdirSync(new URL("snapshots/", dir), { recursive: true });
mkdirSync(new URL("assets/", dir), { recursive: true });
const manifest = manifestText(toManifest(state)), log = lines.join("\n") + "\n";
writeFileSync(new URL("snapshots/base.json", dir), manifestText(base));
writeFileSync(new URL("manifest.json", dir), manifest);
writeFileSync(new URL("ops.jsonl", dir), log);
writeFileSync(new URL(`assets/${sha(wasm)}.wasm`, dir), wasm);
writeFileSync(new URL("package.json", dir), JSON.stringify({
  format_version: 2, name: "riverside-hamlet", profiles: ["viewer", "player", "session"], extensions: ["ext-generator"],
  base_revision: 0, head_revision: revision, refs: { main: parent }, seed: null,
  updated_ms: 1790000000000 + revision * 86400000, world_sha256: sha(manifest), log_sha256: sha(log),
}, null, 2) + "\n");
