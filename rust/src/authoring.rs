//! Authoring: what an authority does with a batch of ops an author sends
//! (spec/session.md, "Authoring"). The fold reads committed ops; this is
//! the step before — turning what an agent, a script or a person wrote
//! into ops worth committing, or refusing them with reasons.
//!
//! Each op, in order, against a trial document that already holds the
//! batch's earlier ops — and each inner op of a `Batch` the same way,
//! against a trial that already holds that `Batch`'s earlier inner ops:
//!
//! 1. **Bind** — a string where an entity id goes is a name, resolved to
//!    the id it names now; a spawn without an `id` gets the next one.
//! 2. **Merge** — the object-valued struct fields of a patch
//!    (`ModifyEntity`'s `transform`, `material`, `light`; `SetEnvironment`'s
//!    `env`; `ModifyWorld`'s `meta`, `environment`, `camera`, `avatar`,
//!    `soundtrack`) merge into the current value as a JSON merge patch
//!    (RFC 7396). The committed op carries the merged whole.
//! 3. **Read strictly** — no key the format would drop.
//! 4. **Apply** — to the trial.
//!
//! Before the bind, every asset reference the op itself sends
//! ([`walk_op_assets`], `RemoveAudioEmitter`'s undo record exempt) must
//! be a safe path relative to `assets/`, not prefixed with `assets/`,
//! with a recorded mesh `sha256` in digest form that a hash-named path
//! agrees with (spec/package.md, "Verifying"). A claimed `sha256` with a
//! `sha256:` prefix or in upper case is normalised to the bare lowercase
//! digest first, and committed so. References the document already
//! holds are not checked here: they are a verifying reader's to report.
//!
//! A structural failure at any step refuses the whole batch. The world
//! the batch makes is then validated: budget limits (an entity's extent,
//! a chunk's entity or triangle count, an entity's behavior or
//! modulation count) are this authority's policy, not the format's, so
//! they come back on the result as warnings and never refuse a batch.
//! Asset files are the host's: the crate does no I/O, so storing a
//! hash-named copy and checking bytes against a name stay with it.

use std::collections::BTreeMap;

use serde_json::{Value, json};

use crate::asset::{AssetError, is_digest, normalize_digest};
use crate::asset_refs::walk_op_assets;
use crate::doc::WorldDoc;
use crate::entity_refs::{EntityRefKind, EntityRefScope, refs_of, refs_of_kind, walk_ref_path};
use crate::history::EditOp;
use crate::validation::{WorldLimits, validate_manifest};

/// A batch the world can take.
#[derive(Debug, Clone)]
pub struct Ingested {
    /// The ops to commit: names bound to ids, struct patches merged.
    pub ops: Vec<EditOp>,
    /// Entities the batch spawns, name → id.
    pub spawned: BTreeMap<String, u64>,
    /// The document after the batch.
    pub doc: WorldDoc,
    /// Validation warnings that didn't stop the batch.
    pub warnings: Vec<String>,
}

/// A batch refused whole; one reason per failing op (`op 2: …`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Refused {
    pub errors: Vec<String>,
}

impl std::fmt::Display for Refused {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.errors.join("; "))
    }
}

impl std::error::Error for Refused {}

const OP_KINDS: &[&str] = crate::session::EDIT_KEYS;

/// Ingest a batch — `[op, …]` or `{"ops": [op, …], …}` — against `doc`.
pub fn ingest(doc: &WorldDoc, batch: &Value) -> Result<Ingested, Refused> {
    let ops = match batch {
        Value::Array(ops) => ops,
        Value::Object(body) => match body.get("ops") {
            Some(Value::Array(ops)) => ops,
            _ => return Err(refused("a batch is [op, …] or {\"ops\": [op, …]}")),
        },
        _ => return Err(refused("a batch is [op, …] or {\"ops\": [op, …]}")),
    };
    if ops.is_empty() {
        return Err(refused("the batch holds no ops"));
    }
    let mut state = State {
        trial: doc.clone(),
        next_id: doc.next_id(),
        spawned: BTreeMap::new(),
        cast_written: BTreeMap::new(),
    };
    let mut committed = Vec::with_capacity(ops.len());
    let mut errors = Vec::new();
    for (i, raw) in ops.iter().enumerate() {
        match state.op(raw.clone()) {
            Ok(op) => committed.push(op),
            Err(e) => errors.push(format!("op {i}: {e}")),
        }
    }
    if !errors.is_empty() {
        return Err(Refused { errors });
    }
    let mut warnings = Vec::new();
    for issue in validate_manifest(&state.trial.to_manifest(), &WorldLimits::default()) {
        // Budget limits are this authority's policy, not the format's:
        // they are reported to the author, and never refuse a batch
        // (spec/session.md, "Authoring"). Structural failures already
        // refused above — at bind, at the strict read, or at apply.
        warnings.push(issue.message);
    }
    warnings.extend(crate::ext_cast::warnings(
        doc,
        &state.trial,
        &state.cast_written,
    ));
    Ok(Ingested {
        ops: committed,
        spawned: state.spawned,
        doc: state.trial,
        warnings,
    })
}

fn refused(message: &str) -> Refused {
    Refused {
        errors: vec![message.to_string()],
    }
}

struct State {
    trial: WorldDoc,
    next_id: u64,
    spawned: BTreeMap<String, u64>,
    /// What the batch's edits wrote into `ext-cast` blocks
    /// (`ext_cast::note_edit`), for the receipt's warnings.
    cast_written: crate::ext_cast::Written,
}

impl State {
    fn op(&mut self, mut raw: Value) -> Result<EditOp, String> {
        // The asset references the op itself sends, before the merge
        // folds in references the document already holds — over the whole
        // op, so a reference inside a `Batch` is reported at its pointer.
        validate_assets(&mut raw)?;
        self.take(raw, String::new())
    }

    /// Take one op into the trial: bind and merge, read strictly, apply,
    /// then bind the names it wrote. A `Batch` is taken the same way inner
    /// op by inner op, each against a trial that already holds the
    /// `Batch`'s earlier ops, at every depth; it reaches the trial whole
    /// or not at all. `at` is the op's pointer inside the sent op, which
    /// prefixes the strict read's pointers.
    fn take(&mut self, mut raw: Value, at: String) -> Result<EditOp, String> {
        if let Some(body) = raw
            .as_object_mut()
            .filter(|object| object.len() == 1)
            .and_then(|object| object.get_mut("Batch"))
        {
            let Some(body) = body.as_object_mut() else {
                return Err("Batch needs an \"ops\" array".into());
            };
            let unknown: Vec<String> = body
                .iter()
                .filter(|(key, value)| key.as_str() != "ops" && !value.is_null())
                .map(|(key, _)| format!("{at}/Batch/{key} is not a field of the format"))
                .collect();
            if !unknown.is_empty() {
                return Err(unknown.join("; "));
            }
            let Some(Value::Array(inner)) = body.remove("ops") else {
                return Err("Batch needs an \"ops\" array".into());
            };
            let before = self.trial.clone();
            let mut ops = Vec::with_capacity(inner.len());
            for (i, raw) in inner.into_iter().enumerate() {
                match self.take(raw, format!("{at}/Batch/ops/{i}")) {
                    Ok(op) => ops.push(op),
                    Err(e) => {
                        self.trial = before;
                        return Err(e);
                    }
                }
            }
            return Ok(EditOp::Batch { ops });
        }
        self.bind(&mut raw)?;
        validate_blocks(&raw)?;
        let mut op: EditOp = serde_json::from_value(raw.clone()).map_err(|e| e.to_string())?;
        let mut unknown = Vec::new();
        dropped_keys(
            &raw,
            &serde_json::to_value(&op).unwrap_or(Value::Null),
            at.clone(),
            &mut unknown,
        );
        unregistered_meta_extensions(&raw, at.clone(), &mut unknown);
        unknown_entity_fields(&raw, at, &mut unknown);
        if !unknown.is_empty() {
            return Err(unknown
                .iter()
                .map(|p| format!("{p} is not a field of the format"))
                .collect::<Vec<_>>()
                .join("; "));
        }
        self.trial
            .apply_entry(std::slice::from_ref(&op))
            .map_err(|e| format!("doesn't apply: {e}"))?;
        // The committed op carries ids in every marked field, like the
        // document it just changed — the deeper refs bind here, against
        // the world the op applied to (the top-level ones bound at intake).
        self.trial
            .bind_committed_refs(&mut op)
            .map_err(|e| format!("doesn't bind: {e}"))?;
        crate::ext_cast::validate_self(&op)?;
        crate::ext_cast::note_edit(&op, &self.trial, &mut self.cast_written);
        Ok(op)
    }

    /// Names to ids, ids for spawns that left theirs out, merged struct
    /// patches — on the raw JSON, before it is read.
    fn bind(&mut self, raw: &mut Value) -> Result<(), String> {
        let Some(object) = raw.as_object_mut() else {
            return Err("an op is an object like {\"SpawnEntity\": {…}}".into());
        };
        if object.len() != 1 {
            return Err(format!(
                "an op holds exactly one kind, one of: {}",
                OP_KINDS.join(", ")
            ));
        }
        let (kind, body) = object.iter_mut().next().expect("one key");
        match kind.as_str() {
            "SpawnEntity" => {
                let entity = body
                    .get_mut("entity")
                    .filter(|entity| entity.is_object())
                    .ok_or("SpawnEntity needs an \"entity\" object")?;
                match entity.get("id") {
                    None | Some(Value::Null) => {
                        entity["id"] = json!(self.next_id);
                    }
                    Some(Value::Number(_)) => {}
                    Some(_) => {
                        return Err("a new entity's id is a number, or left out to get one".into());
                    }
                }
                let id = entity
                    .get("id")
                    .and_then(Value::as_u64)
                    .unwrap_or(self.next_id);
                self.next_id = self.next_id.max(id.saturating_add(1));
                self.bind_top_level_refs(entity)?;
                if let Some(name) = entity.get("name").and_then(Value::as_str) {
                    self.spawned.insert(name.to_string(), id);
                }
            }
            "ModifyEntity" => {
                let id = body
                    .get_mut("id")
                    .ok_or("ModifyEntity needs an \"id\" (or a name)")?;
                self.resolve(id)?;
                let id = id.as_u64().unwrap_or_default();
                let current = self
                    .trial
                    .get(id)
                    .and_then(|e| serde_json::to_value(e).ok());
                if let Some(patch) = body.get_mut("patch").filter(|patch| patch.is_object()) {
                    self.bind_top_level_refs(patch)?;
                    if let Some(slots) = patch.as_object_mut() {
                        merge_fields(
                            slots,
                            &current.unwrap_or(Value::Null),
                            &["transform", "material", "light"],
                        );
                    }
                }
            }
            "DeleteEntity" => {
                let id = body
                    .get_mut("id")
                    .ok_or("DeleteEntity needs an \"id\" (or a name)")?;
                self.resolve(id)?;
            }
            "SetEnvironment" => {
                // Merged even where the world holds no environment: a
                // patch merged into nothing loses its nulls at every
                // depth (RFC 7396).
                if let Some(change @ Value::Object(_)) = body.get_mut("env") {
                    let now = self
                        .trial
                        .environment
                        .as_ref()
                        .and_then(|now| serde_json::to_value(now).ok())
                        .unwrap_or(Value::Null);
                    *change = merge_patch(&now, change);
                }
            }
            "ModifyWorld" => {
                if let Some(patch) = body.get_mut("patch").filter(|patch| patch.is_object()) {
                    // The avatar's marked refs (today: `model_entity`)
                    // bind like any other — a name where an entity id
                    // goes resolves at intake (spec/world.md,
                    // "Identity": refs MUST resolve at ingestion).
                    if let Some(avatar) =
                        patch.get_mut("avatar").filter(|avatar| avatar.is_object())
                    {
                        for field in refs_of(EntityRefScope::Avatar) {
                            walk_ref_path(avatar, field.path, &mut |reference| {
                                self.resolve(reference)
                            })?;
                        }
                    }
                    let current =
                        serde_json::to_value(self.trial.to_manifest()).unwrap_or(Value::Null);
                    if let Some(slots) = patch.as_object_mut() {
                        merge_fields(
                            slots,
                            &current,
                            &["meta", "environment", "camera", "avatar", "soundtrack"],
                        );
                    }
                }
            }
            // A `Batch` never reaches here: `take` takes it inner op by
            // inner op.
            known if OP_KINDS.contains(&known) => {}
            other => {
                return Err(format!(
                    "\"{other}\" isn't an op kind; the format has: {}",
                    OP_KINDS.join(", ")
                ));
            }
        }
        Ok(())
    }

    /// The entity scope's top-level bindable refs (today: `parent`)
    /// bind here, at intake, before the op applies; the behavior refs
    /// bind after apply, against the spawned world — the same marked
    /// list, walked per pass (spec/world.md, "Identity").
    fn bind_top_level_refs(&self, value: &mut Value) -> Result<(), String> {
        for field in refs_of_kind(EntityRefScope::Entity, EntityRefKind::Bindable) {
            if field.path.len() != 1 {
                continue;
            }
            walk_ref_path(value, field.path, &mut |reference| self.resolve(reference))?;
        }
        Ok(())
    }

    /// A name becomes the id it names now; ids pass through. The trial
    /// already holds the batch's earlier ops, its spawns, renames and
    /// deletes too.
    fn resolve(&self, reference: &mut Value) -> Result<(), String> {
        if let Value::String(name) = reference {
            let id = self
                .trial
                .entity_id_by_name(name)
                .ok_or_else(|| format!("no entity is named \"{name}\""))?;
            *reference = json!(id);
        }
        Ok(())
    }
}

/// The extension blocks a strict authority checks inside one op that is
/// not a `Batch` (`take` reads a `Batch`'s inner ops one by one): an
/// `ext-cinematography` track, an `ext-about` block and an `ext-cast`
/// block. Pointers are relative to the entity or patch the op carries.
/// The first fault refuses, in the order every reference reads: on an
/// entity or a patch, `ext-about` (with its override patches) before
/// `ext-cast`; on a world patch, place by place — `meta`, then each
/// creation's definition and each of its parts, a part's `ext-about`
/// before its `ext-cast`.
fn validate_blocks(raw: &Value) -> Result<(), String> {
    let Some((kind, body)) = raw.as_object().and_then(|object| object.iter().next()) else {
        return Ok(());
    };
    match kind.as_str() {
        "SpawnEntity" => {
            validate_entity_track(body.get("entity"))?;
            crate::ext_about::validate_entity(body.get("entity"))?;
            crate::ext_cast::validate_entity(body.get("entity"))
        }
        "ModifyEntity" => {
            validate_entity_track(body.get("patch"))?;
            crate::ext_about::validate_entity(body.get("patch"))?;
            crate::ext_cast::validate_entity(body.get("patch"))
        }
        "ModifyWorld" => crate::ext_about::validate_world_patch(
            body.get("patch"),
            crate::ext_cast::validate_part,
        ),
        _ => Ok(()),
    }
}

/// Every asset reference the op itself sends, checked without its file
/// (spec/package.md, "Verifying"): run on the raw op before the merge, so
/// a reference the document already holds — left to a verifying reader —
/// never blocks an edit that does not send it. `RemoveAudioEmitter`'s
/// carried `audio` is an undo record the fold ignores, so it is exempt. A
/// claimed `sha256` is normalised first (an authority MAY, and stores the
/// normalised form); a malformed one is reported at its own pointer.
fn validate_assets(raw: &mut Value) -> Result<(), String> {
    walk_op_assets(raw, |mut reference| {
        if reference.pointer.contains("/RemoveAudioEmitter/") {
            return Ok(());
        }
        let normalized = match reference.sha256() {
            Ok(Some(claim)) if !is_digest(claim) => normalize_digest(claim),
            _ => None,
        };
        if let Some(digest) = normalized {
            reference.set_sha256(digest);
        }
        match (reference.check(), reference.field.sha256) {
            (Ok(()), _) => Ok(()),
            // A malformed record is the sha256 field's fault, not the path's.
            (Err(error @ AssetError::NotADigest(_)), Some(key)) => {
                let parent = reference
                    .pointer
                    .rsplit_once('/')
                    .map_or("", |(parent, _)| parent);
                Err(format!("{parent}/{key}: {error}"))
            }
            (Err(error), _) => Err(format!("{}: {error}", reference.pointer)),
        }
    })
}

fn validate_entity_track(entity: Option<&Value>) -> Result<(), String> {
    let Some(block) = entity.and_then(|entity| entity.get(crate::cinematography::EXTENSION_NAME))
    else {
        return Ok(());
    };
    crate::cinematography::validate_block(block).map_err(|error| error.to_string())
}

/// Merge each named object field of `patch` into `current`'s value,
/// also where `current` holds no such field (the patch merges into
/// nothing and loses its nulls).
fn merge_fields(patch: &mut serde_json::Map<String, Value>, current: &Value, fields: &[&str]) {
    for field in fields {
        if let Some(change @ Value::Object(_)) = patch.get_mut(*field) {
            *change = merge_patch(current.get(*field).unwrap_or(&Value::Null), change);
        }
    }
}

/// JSON merge patch (RFC 7396): objects merge key by key, `null`
/// removes, anything else replaces. An object merged into a value that
/// is not one (`null`, a number, an array) merges into an empty object,
/// so a `null` is stripped at every depth, also where the current value
/// has no such member; arrays are replaced whole.
pub fn merge_patch(current: &Value, change: &Value) -> Value {
    let Value::Object(delta) = change else {
        return change.clone();
    };
    let mut out = match current {
        Value::Object(now) => now.clone(),
        _ => serde_json::Map::new(),
    };
    for (key, value) in delta {
        if value.is_null() {
            out.remove(key);
        } else {
            let next = merge_patch(out.get(key).unwrap_or(&Value::Null), value);
            out.insert(key.clone(), next);
        }
    }
    Value::Object(out)
}

/// `ext-*` keys on a `ModifyWorld`'s `meta` that the registry does not
/// list. `WorldMeta` keeps every extension key, so the typed read can't
/// catch a misspelt one the way it catches any other unknown key; the
/// strict read refuses the same keys in a manifest's `meta`
/// ([`crate::strict`]). A creation has no such check, in any reference.
fn unregistered_meta_extensions(raw: &Value, path: String, out: &mut Vec<String>) {
    let Some(meta) = raw
        .pointer("/ModifyWorld/patch/meta")
        .and_then(Value::as_object)
    else {
        return;
    };
    for key in meta.keys() {
        if key.starts_with("ext-") && !crate::strict::REGISTERED_EXTENSIONS.contains(&key.as_str())
        {
            out.push(format!("{path}/ModifyWorld/patch/meta/{key}"));
        }
    }
}

/// Keys of the entity a `SpawnEntity` carries, or of the patch a
/// `ModifyEntity` carries, that are neither a field of the entity nor a
/// registered `ext-*` name. `WorldEntity` keeps every unknown key in its
/// `extra` map and `EntityPatch` every `ext-*` one, so the typed read
/// can't catch them the way it catches any other unknown key
/// ([`dropped_keys`]); the strict read refuses the same keys on a saved
/// world's entities ([`crate::strict`]), and the JS, Python, Swift and
/// Kotlin authorities refuse them here. On a patch the check admits the
/// entity's fields but `id`; `chunk` and `creation_id`, which
/// `EntityPatch` does not hold, are left to `dropped_keys`. A key the
/// typed read dropped, `dropped_keys` has already named. No reference
/// has this check on a creation's part or on an instance's override
/// patch: a part's keys are kept by all five, and so is an override
/// patch's `ext-*` key, while a key in an override patch that is no
/// extension name is kept by the other four and refused here, as it
/// always was, since `EntityPatch` holds only `ext-*` keys beside its
/// fields.
fn unknown_entity_fields(raw: &Value, path: String, out: &mut Vec<String>) {
    let Some((kind, body)) = raw.as_object().and_then(|object| object.iter().next()) else {
        return;
    };
    let (slot, with_id) = match kind.as_str() {
        "SpawnEntity" => ("entity", true),
        "ModifyEntity" => ("patch", false),
        _ => return,
    };
    let Some(object) = body.get(slot).and_then(Value::as_object) else {
        return;
    };
    for key in object.keys() {
        let field = crate::strict::ENTITY_KEYS.contains(&key.as_str()) && (with_id || key != "id");
        let registered =
            key.starts_with("ext-") && crate::strict::REGISTERED_EXTENSIONS.contains(&key.as_str());
        if field || registered {
            continue;
        }
        let pointer = format!("{path}/{kind}/{slot}/{key}");
        if !out.contains(&pointer) {
            out.push(pointer);
        }
    }
}

/// Keys in `raw` the typed value didn't keep — fields every reader would
/// drop. Explicit nulls are fine (they clear).
fn dropped_keys(raw: &Value, back: &Value, path: String, out: &mut Vec<String>) {
    match (raw, back) {
        (Value::Object(raw), Value::Object(back)) => {
            for (key, value) in raw {
                let here = format!("{path}/{key}");
                match back.get(key) {
                    Some(kept) => dropped_keys(value, kept, here, out),
                    None if !value.is_null() => out.push(here),
                    None => {}
                }
            }
        }
        (Value::Array(raw), Value::Array(back)) => {
            for (i, (value, kept)) in raw.iter().zip(back).enumerate() {
                dropped_keys(value, kept, format!("{path}/{i}"), out);
            }
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::world::WorldManifest;

    fn yard() -> WorldDoc {
        let manifest: WorldManifest = serde_json::from_value(json!({
            "version": 3,
            "meta": {"name": "yard"},
            "entities": [
                {"id": 1, "name": "ground", "shape": {"Plane": {"x": 20.0, "z": 20.0}}},
                {"id": 2, "name": "crate", "transform": {"position": [0.0, 0.5, 0.0], "scale": [2.0, 2.0, 2.0]},
                 "material": {"color": [0.6, 0.4, 0.2, 1.0], "roughness": 0.8}}
            ],
            "next_entity_id": 3
        }))
        .unwrap();
        manifest.as_base().unwrap()
    }

    #[test]
    fn names_bind_ids_allocate_and_partial_patches_merge() {
        let done = ingest(
            &yard(),
            &json!([
                {"SpawnEntity": {"entity": {"name": "lamp", "parent": "crate"}}},
                {"ModifyEntity": {"id": "crate", "patch": {"transform": {"position": [3.0, 0.5, 0.0]},
                                                          "material": {"base_color_texture": "brick.png"}}}},
                {"ModifyWorld": {"patch": {"meta": {"description": "a yard"}}}}
            ]),
        )
        .unwrap();
        assert_eq!(done.spawned["lamp"], 3);
        assert_eq!(done.doc.get(3).unwrap().parent.unwrap().0, 2);
        let crate_ = done.doc.get(2).unwrap();
        assert_eq!(crate_.transform.scale, [2.0, 2.0, 2.0], "scale kept");
        assert_eq!(
            crate_.material.as_ref().unwrap().roughness,
            0.8,
            "roughness kept"
        );
        assert_eq!(done.doc.meta().description.as_deref(), Some("a yard"));
        assert_eq!(done.doc.name, "yard", "meta merges, the name stays");
        // What commits is the whole value, so the fold needs no merging.
        let EditOp::ModifyEntity { patch, .. } = &done.ops[1] else {
            panic!()
        };
        assert_eq!(patch.transform.as_ref().unwrap().scale, [2.0, 2.0, 2.0]);
    }

    #[test]
    fn one_bad_op_refuses_the_batch_with_a_reason_per_op() {
        let refused = ingest(
            &yard(),
            &json!([
                {"ModifyEntity": {"id": "crate", "patch": {"material": {"colour": [1.0, 0.0, 0.0, 1.0]}}}},
                {"DeleteEntity": {"id": "nobody"}},
                {"MoveEntity": {"id": 2}},
                {"SpawnEntity": {"entity": {"id": 1, "name": "again"}}},
                {"ModifyEntity": {"id": "ground", "patch": {"transform": {"position": [0.0, 1.0, 0.0]}}}}
            ]),
        )
        .unwrap_err();
        assert_eq!(refused.errors.len(), 4, "{refused}");
        assert!(refused.errors[0].starts_with("op 0: /ModifyEntity/patch/material/colour"));
        assert!(refused.errors[1].contains("no entity is named \"nobody\""));
        assert!(refused.errors[2].contains("isn't an op kind"));
        assert!(refused.errors[3].contains("already exists"));
    }

    #[test]
    fn a_refused_batchs_edits_are_not_in_the_trial_the_ops_after_it_see() {
        // The refused Batch spawned "post": had that spawn stayed in the
        // trial, the later spawn of the same name would be refused too.
        // Only the trial is checked here. The name stays in the table of
        // spawned names, which binds nothing: the authoring case "a name a
        // refused Batch spawned does not bind in the batch's later ops"
        // pins that.
        let refused = ingest(
            &yard(),
            &json!([
                {"Batch": {"ops": [
                    {"SpawnEntity": {"entity": {"name": "post"}}},
                    {"DeleteEntity": {"id": "nobody"}}
                ]}},
                {"SpawnEntity": {"entity": {"name": "post"}}}
            ]),
        )
        .unwrap_err();
        assert_eq!(refused.errors.len(), 1, "{refused}");
        assert!(refused.errors[0].starts_with("op 0: "), "{refused}");
        assert!(
            refused.errors[0].contains("no entity is named \"nobody\""),
            "{refused}"
        );
    }

    #[test]
    fn a_name_a_batchs_earlier_op_deleted_no_longer_binds_in_it() {
        let refused = ingest(
            &yard(),
            &json!([{"Batch": {"ops": [
                {"DeleteEntity": {"id": "crate"}},
                {"ModifyEntity": {"id": "crate", "patch": {"transform": {"position": [0.0, 1.0, 0.0]}}}}
            ]}}]),
        )
        .unwrap_err();
        assert!(
            refused.errors[0].starts_with("op 0: no entity is named \"crate\""),
            "{refused}"
        );
    }

    #[test]
    fn the_strict_read_points_into_a_nested_batch() {
        let refused = ingest(
            &yard(),
            &json!([{"Batch": {"ops": [
                {"SpawnEntity": {"entity": {"name": "post"}}},
                {"Batch": {"ops": [
                    {"ModifyEntity": {"id": "post", "patch": {"material": {"colour": [1.0, 0.0, 0.0, 1.0]}}}}
                ]}}
            ]}}]),
        )
        .unwrap_err();
        assert!(
            refused.errors[0]
                .starts_with("op 0: /Batch/ops/1/Batch/ops/0/ModifyEntity/patch/material/colour"),
            "{refused}"
        );
    }

    #[test]
    fn a_world_over_budget_commits_with_warnings_never_a_refusal() {
        // The 500 m slab breaks the extent limit, but budget limits are
        // the authority's policy: the batch commits and the author hears
        // about it as a warning (spec/session.md, "Authoring").
        let done = ingest(
            &yard(),
            &json!([{"SpawnEntity": {"entity": {"name": "wall",
                "shape": {"Cuboid": {"x": 1e6, "y": 1.0, "z": 1.0}}}}}]),
        )
        .unwrap();
        assert!(done.doc.get_by_name("wall").is_some());
        assert!(
            done.warnings.iter().any(|w| w.contains("exceeds limit")),
            "{:?}",
            done.warnings
        );
    }

    #[test]
    fn modify_world_sets_and_clears_extension_keys_on_meta_and_creations() {
        let done = ingest(
            &yard(),
            &json!([
                {"ModifyWorld": {"patch": {
                    "meta": {"ext-game": {"rules": "go", "version": 1}},
                    "creations": [{"id": 1, "name": "post", "ext-provenance": {"model": "m"}}]
                }}}
            ]),
        )
        .unwrap();
        assert_eq!(done.doc.meta().extra["ext-game"]["rules"], "go");
        assert_eq!(done.doc.name, "yard", "meta merges, the name stays");
        let manifest = done.doc.to_manifest();
        assert_eq!(manifest.creations[0].extra["ext-provenance"]["model"], "m");
        // The committed op carries both, and folds to the same world.
        let mut folded = yard();
        folded.apply_entry(&done.ops).unwrap();
        assert_eq!(folded.to_manifest(), manifest);
        // Its inverse takes them away again.
        let undo = done.ops[0].compute_inverse(&yard()).unwrap();
        folded.apply_entry(&[undo]).unwrap();
        assert!(folded.meta().extra.is_empty());
        assert!(folded.to_manifest().creations.is_empty());

        // `null` clears the key from meta, by the merge.
        let cleared = ingest(
            &done.doc,
            &json!([{"ModifyWorld": {"patch": {"meta": {"ext-game": null}}}}]),
        )
        .unwrap();
        assert!(cleared.doc.meta().extra.is_empty());
        let EditOp::ModifyWorld { patch } = &cleared.ops[0] else {
            panic!()
        };
        assert!(patch.meta.as_ref().unwrap().extra.is_empty());
    }

    #[test]
    fn unregistered_and_unknown_meta_keys_still_refuse_with_their_pointers() {
        let refused = ingest(
            &yard(),
            &json!([
                {"ModifyWorld": {"patch": {"meta": {"ext-gmae": {}}}}},
                {"Batch": {"ops": [{"ModifyWorld": {"patch": {"meta": {"ext-gmae": {}}}}}]}},
                {"ModifyWorld": {"patch": {"meta": {"weather": "rain"}}}},
                {"ModifyWorld": {"patch": {"creations": [{"id": 1, "name": "c", "description": "d"}]}}}
            ]),
        )
        .unwrap_err();
        assert_eq!(
            refused.errors,
            vec![
                "op 0: /ModifyWorld/patch/meta/ext-gmae is not a field of the format",
                "op 1: /Batch/ops/0/ModifyWorld/patch/meta/ext-gmae is not a field of the format",
                "op 2: /ModifyWorld/patch/meta/weather is not a field of the format",
                "op 3: /ModifyWorld/patch/creations/0/description is not a field of the format",
            ]
        );
        // An unregistered extension key on a creation commits: no
        // reference has a key list for a creation.
        let done = ingest(
            &yard(),
            &json!([{"ModifyWorld": {"patch": {"creations": [{"id": 1, "name": "c", "ext-gmae": 1}]}}}]),
        )
        .unwrap();
        assert_eq!(done.doc.to_manifest().creations[0].extra["ext-gmae"], 1);
    }

    #[test]
    fn an_unregistered_meta_key_in_a_batch_refuses_at_its_whole_pointer() {
        let misspelt = json!({"ModifyWorld": {"patch": {"meta": {"ext-gmae": {}}}}});
        let refused = ingest(
            &yard(),
            &json!([
                {"Batch": {"ops": [{"Batch": {"ops": [misspelt]}}]}},
                {"Batch": {"ops": [
                    {"ModifyWorld": {"patch": {"meta": {"description": "a yard"}}}},
                    misspelt
                ]}}
            ]),
        )
        .unwrap_err();
        assert_eq!(
            refused.errors,
            vec![
                "op 0: /Batch/ops/0/Batch/ops/0/ModifyWorld/patch/meta/ext-gmae is not a field of the format",
                "op 1: /Batch/ops/1/ModifyWorld/patch/meta/ext-gmae is not a field of the format",
            ]
        );
    }

    #[test]
    fn unregistered_and_unknown_entity_keys_refuse_with_their_pointers() {
        let refused = ingest(
            &yard(),
            &json!([
                {"SpawnEntity": {"entity": {"name": "crowd", "ext-crowds": {"count": 3}}}},
                {"ModifyEntity": {"id": "crate", "patch": {"ext-crowds": {"count": 3}}}},
                {"SpawnEntity": {"entity": {"name": "flag", "colour": [1.0, 0.0, 0.0, 1.0]}}},
                {"ModifyEntity": {"id": "crate", "patch": {"colour": [1.0, 0.0, 0.0, 1.0]}}},
                {"Batch": {"ops": [{"ModifyEntity": {"id": "crate", "patch": {
                    "ext-crowds": {"count": 3}, "colour": [1.0, 0.0, 0.0, 1.0]
                }}}]}}
            ]),
        )
        .unwrap_err();
        assert_eq!(
            refused.errors,
            vec![
                "op 0: /SpawnEntity/entity/ext-crowds is not a field of the format",
                "op 1: /ModifyEntity/patch/ext-crowds is not a field of the format",
                "op 2: /SpawnEntity/entity/colour is not a field of the format",
                "op 3: /ModifyEntity/patch/colour is not a field of the format",
                "op 4: /Batch/ops/0/ModifyEntity/patch/colour is not a field of the format; \
                 /Batch/ops/0/ModifyEntity/patch/ext-crowds is not a field of the format",
            ]
        );
        // The registered name commits, and the entity keeps it.
        let done = ingest(
            &yard(),
            &json!([
                {"SpawnEntity": {"entity": {"name": "crowd", "ext-crowd": {"count": 3}}}},
                {"ModifyEntity": {"id": "crate", "patch": {"ext-crowd": {"count": 4}}}}
            ]),
        )
        .unwrap();
        assert_eq!(
            done.doc.get_by_name("crowd").unwrap().extra["ext-crowd"]["count"],
            3
        );
        assert_eq!(done.doc.get(2).unwrap().extra["ext-crowd"]["count"], 4);
        // A registered name is still cleared by a null.
        let cleared = ingest(
            &done.doc,
            &json!([{"ModifyEntity": {"id": "crate", "patch": {"ext-crowd": null}}}]),
        )
        .unwrap();
        assert!(!cleared.doc.get(2).unwrap().extra.contains_key("ext-crowd"));

        // A key set to null is a key too: the same pointers.
        let refused = ingest(
            &yard(),
            &json!([
                {"ModifyEntity": {"id": "crate", "patch": {"ext-crowds": null}}},
                {"ModifyEntity": {"id": "crate", "patch": {"colour": null}}},
                {"SpawnEntity": {"entity": {"name": "crowd", "ext-crowds": null}}},
                {"SpawnEntity": {"entity": {"name": "flag", "colour": null}}},
                {"ModifyEntity": {"id": "crate", "patch": {"id": null}}}
            ]),
        )
        .unwrap_err();
        assert_eq!(
            refused.errors,
            vec![
                "op 0: /ModifyEntity/patch/ext-crowds is not a field of the format",
                "op 1: /ModifyEntity/patch/colour is not a field of the format",
                "op 2: /SpawnEntity/entity/ext-crowds is not a field of the format",
                "op 3: /SpawnEntity/entity/colour is not a field of the format",
                "op 4: /ModifyEntity/patch/id is not a field of the format",
            ]
        );
        // A patch cannot clear such a key on an entity that holds one:
        // the batch is refused, and a refusal returns no world.
        let manifest: WorldManifest = serde_json::from_value(json!({
            "version": 3,
            "meta": {"name": "yard"},
            "entities": [{"id": 2, "name": "crate", "ext-crowds": {"count": 3}}],
            "next_entity_id": 3
        }))
        .unwrap();
        let loaded = manifest.as_base().unwrap();
        let refused = ingest(
            &loaded,
            &json!([{"ModifyEntity": {"id": "crate", "patch": {"ext-crowds": null}}}]),
        )
        .unwrap_err();
        assert_eq!(
            refused.errors,
            vec!["op 0: /ModifyEntity/patch/ext-crowds is not a field of the format"]
        );
    }

    #[test]
    fn a_saved_world_keeps_an_unknown_entity_key_and_writes_it_back() {
        // Only the intake refuses. A reader ignores what it does not
        // understand and never rejects a package for it: the same keys
        // load, stay in the entity's `extra`, and are written back —
        // through the tolerant read, the fold, an edit that does not
        // touch them, and the text an authority writes.
        let world = json!({
            "version": 3,
            "meta": {"name": "yard"},
            "entities": [{"id": 1, "name": "crowd", "shape": {"Sphere": {"radius": 0.2}},
                          "ext-crowds": {"count": 3}, "colour": [1.0, 0.0, 0.0, 1.0]}],
            "next_entity_id": 2
        });
        let keys = |manifest: &WorldManifest| {
            let entity = serde_json::to_value(&manifest.entities[0]).unwrap();
            (entity["ext-crowds"].clone(), entity["colour"].clone())
        };
        let manifest: WorldManifest = serde_json::from_value(world).unwrap();
        assert_eq!(
            keys(&manifest),
            (json!({"count": 3}), json!([1.0, 0.0, 0.0, 1.0]))
        );
        let base = manifest.as_base().unwrap();
        let folded = crate::fold_log(&base, &[]).unwrap();
        assert_eq!(
            keys(&folded.to_manifest()),
            (json!({"count": 3}), json!([1.0, 0.0, 0.0, 1.0]))
        );
        let done = ingest(
            &folded,
            &json!([{"ModifyEntity": {"id": "crowd", "patch": {"transform": {"position": [1.0, 0.0, 0.0]}}}}]),
        )
        .unwrap();
        let written = crate::package::manifest_text_of(&done.doc.to_manifest());
        assert!(written.contains("\"ext-crowds\": {"));
        assert!(written.contains("\"colour\": ["));
        assert_eq!(
            keys(&done.doc.to_manifest()),
            (json!({"count": 3}), json!([1.0, 0.0, 0.0, 1.0]))
        );
    }

    #[test]
    fn merge_patch_is_rfc_7396() {
        let merged = merge_patch(
            &json!({"a": 1, "b": {"c": 2, "d": 3}}),
            &json!({"b": {"c": null, "e": 4}, "f": 5}),
        );
        assert_eq!(merged, json!({"a": 1, "b": {"d": 3, "e": 4}, "f": 5}));
    }

    #[test]
    fn merge_patch_strips_nulls_where_the_current_value_has_no_such_member() {
        // A member the current value lacks, or a current value that is
        // not an object: the patch merges into an empty object.
        assert_eq!(
            merge_patch(
                &json!({"a": 1}),
                &json!({"b": {"c": 1, "d": null, "e": {"f": null, "g": [null, 2]}}})
            ),
            json!({"a": 1, "b": {"c": 1, "e": {"g": [null, 2]}}})
        );
        assert_eq!(
            merge_patch(&Value::Null, &json!({"a": {"b": null, "c": 1}, "d": null})),
            json!({"a": {"c": 1}})
        );
        assert_eq!(
            merge_patch(&json!(7), &json!({"a": {"b": null}})),
            json!({"a": {}})
        );
        assert_eq!(
            merge_patch(&json!([1, 2]), &json!({"a": 1, "b": null})),
            json!({"a": 1})
        );
        // Arrays are replaced whole, never searched; a non-object patch
        // replaces.
        assert_eq!(
            merge_patch(&json!({"a": [1]}), &json!({"a": [{"b": null}]})),
            json!({"a": [{"b": null}]})
        );
        assert_eq!(merge_patch(&json!({"a": 1}), &Value::Null), Value::Null);
        assert_eq!(
            merge_patch(&json!({"b": {"c": 0}}), &json!({"b": {"c": 1, "d": null}})),
            merge_patch(&json!({}), &json!({"b": {"c": 1, "d": null}}))
        );
    }

    #[test]
    fn a_patch_merges_where_the_world_holds_nothing_to_merge_into() {
        // The ground has no material and the yard no environment: each
        // patch merges into nothing. A `roughness: null` that survived
        // the merge would refuse here, the typed material's roughness
        // being a number.
        let done = ingest(
            &yard(),
            &json!([
                {"SetEnvironment": {"env": {"fog_density": 0.02, "ext-h3":
                    {"cell": "8f1fb46741a12d5", "resolution": 15, "body": null}}}},
                {"ModifyEntity": {"id": "ground", "patch": {"material":
                    {"color": [0.0, 1.0, 0.0, 1.0], "roughness": null}}}},
                {"ModifyWorld": {"patch": {"meta": {"ext-provenance":
                    {"model": "terrain-gen", "biome": null}}}}}
            ]),
        )
        .unwrap();
        let ops = serde_json::to_value(&done.ops).unwrap();
        assert_eq!(
            ops[0]["SetEnvironment"]["env"]["ext-h3"],
            json!({"cell": "8f1fb46741a12d5", "resolution": 15})
        );
        assert_eq!(
            ops[2]["ModifyWorld"]["patch"]["meta"]["ext-provenance"],
            json!({"model": "terrain-gen"})
        );
        let ground = done.doc.get(1).unwrap();
        assert_eq!(
            ground.material.as_ref().unwrap().color,
            [0.0, 1.0, 0.0, 1.0]
        );
        let env = serde_json::to_value(done.doc.environment.as_ref().unwrap()).unwrap();
        assert_eq!(
            env["ext-h3"],
            json!({"cell": "8f1fb46741a12d5", "resolution": 15})
        );
        // A null at the top of a merge-patch field still removes it.
        let cleared = ingest(
            &done.doc,
            &json!([{"ModifyEntity": {"id": "ground", "patch": {"material": null}}}]),
        )
        .unwrap();
        assert!(cleared.doc.get(1).unwrap().material.is_none());
    }
}
