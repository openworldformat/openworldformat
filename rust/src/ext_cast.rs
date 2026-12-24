//! Text records on an entity — the `ext-cast` extension
//! ([spec/extensions/cast.md](https://openworldformat.org)).
//!
//! A role, a prominence, a list of traits and a list of relationships to
//! other entities. Metadata only: nothing a renderer draws changes, and
//! every reader carries the block in the `extra` map of the entity it sits
//! on; a relationship's `to` binds and rewrites through the generated list
//! of reference fields like any marked field. What this module adds is the
//! implementing authority (the page's "Intake"):
//!
//! - the block an op carries is read as the extension schema pins it — a
//!   key the page does not name, a missing or `null` `to` or `kind`, a
//!   value of the wrong type and an unlisted `prominence` are refused at a
//!   JSON pointer relative to the entity or patch the op carries — on an
//!   entity or entity patch and its instance's override patches, and on
//!   each creation part and its override patches;
//! - any `to` inside a creation's part or an override patch is refused
//!   (decision 18: ids there are local to the creation);
//! - a relationship to the entity itself is refused once its `to` has
//!   bound;
//! - a `to` left dangling is warned of once on that batch's receipt: one
//!   the batch's `DeleteEntity` left — an entity the batch made and
//!   deleted again included — or one an edit wrote to an entity number
//!   that no entity holds, as a `look_at` target written that way is
//!   warned of. Read from the world before the batch, the world it leaves
//!   and what the batch's edits wrote into the block, so a later batch
//!   does not repeat it.
//!
//! No length limit is set: long text is an authority's policy.

use std::collections::BTreeMap;

use serde_json::Value;

use crate::doc::WorldDoc;
use crate::history::EditOp;

/// The extension's namespace key.
pub(crate) const EXT_CAST_KEY: &str = "ext-cast";

/// The fields of the block.
const FIELDS: &[&str] = &["role", "prominence", "traits", "relationships"];

/// The fields of one relationship.
const RELATIONSHIP_FIELDS: &[&str] = &["to", "kind", "note"];

/// The prominences the page lists.
const PROMINENCES: &[&str] = &["lead", "supporting", "background"];

/// An entity id as the schema has it: an integer of 0 or more (a JSON
/// number with no fraction, `2.0` included).
fn is_id(value: &Value) -> bool {
    match value {
        Value::Number(n) => {
            n.as_u64().is_some()
                || n.as_f64()
                    .is_some_and(|f| f.is_finite() && f.fract() == 0.0 && f >= 0.0)
        }
        _ => false,
    }
}

/// The id a `to` names, when it is an id an entity could hold.
fn id_of(value: &Value) -> Option<u64> {
    let Value::Number(n) = value else {
        return None;
    };
    n.as_u64().or_else(|| {
        n.as_f64()
            .filter(|f| f.is_finite() && f.fract() == 0.0 && *f >= 0.0 && *f < u64::MAX as f64)
            .map(|f| f as u64)
    })
}

/// One block at `root`, read in a fixed order: the block's keys, `role`,
/// `prominence`, `traits`, then each relationship's keys, `to`, `kind` and
/// `note`. The first fault refuses, at its pointer. `null` is a clear: no
/// block to check. Inside a part or an override patch (`local`) any `to`
/// is refused.
fn check_block(block: &Value, root: &str, local: bool) -> Result<(), String> {
    let fail = |path: String, message: &str| Err(format!("{path}: {message}"));
    if block.is_null() {
        return Ok(());
    }
    let Some(block) = block.as_object() else {
        return fail(root.to_string(), "expected an object");
    };
    if let Some(key) = block.keys().find(|key| !FIELDS.contains(&key.as_str())) {
        return fail(format!("{root}/{key}"), "unknown ext-cast field");
    }
    if block.get("role").is_some_and(|role| !role.is_string()) {
        return fail(format!("{root}/role"), "expected a string");
    }
    let listed = |p: &Value| p.as_str().is_some_and(|p| PROMINENCES.contains(&p));
    if block.get("prominence").is_some_and(|p| !listed(p)) {
        return fail(
            format!("{root}/prominence"),
            "expected lead, supporting or background",
        );
    }
    if let Some(traits) = block.get("traits") {
        let Some(traits) = traits.as_array() else {
            return fail(format!("{root}/traits"), "expected a list of strings");
        };
        if let Some(n) = traits.iter().position(|trait_| !trait_.is_string()) {
            return fail(format!("{root}/traits/{n}"), "expected a string");
        }
    }
    let Some(relationships) = block.get("relationships") else {
        return Ok(());
    };
    let Some(relationships) = relationships.as_array() else {
        return fail(
            format!("{root}/relationships"),
            "expected a list of relationships",
        );
    };
    for (n, relationship) in relationships.iter().enumerate() {
        let path = format!("{root}/relationships/{n}");
        let Some(relationship) = relationship.as_object() else {
            return fail(path, "expected an object");
        };
        if let Some(key) = relationship
            .keys()
            .find(|key| !RELATIONSHIP_FIELDS.contains(&key.as_str()))
        {
            return fail(format!("{path}/{key}"), "unknown ext-cast field");
        }
        let to = relationship.get("to").filter(|to| !to.is_null());
        let Some(to) = to else {
            return fail(format!("{path}/to"), "to is required");
        };
        if local {
            return fail(
                format!("{path}/to"),
                "no to inside a creation's part or an override patch",
            );
        }
        if !is_id(to) && !to.as_str().is_some_and(|name| !name.is_empty()) {
            return fail(
                format!("{path}/to"),
                "expected an entity id (an integer of 0 or more) or a name",
            );
        }
        let Some(kind) = relationship.get("kind").filter(|kind| !kind.is_null()) else {
            return fail(format!("{path}/kind"), "kind is required");
        };
        if !kind.is_string() {
            return fail(format!("{path}/kind"), "expected a string");
        }
        if relationship
            .get("note")
            .is_some_and(|note| !note.is_string())
        {
            return fail(format!("{path}/note"), "expected a string");
        }
    }
    Ok(())
}

/// The block on an entity, an entity patch or a creation's part at `at`,
/// and on each override patch its `instance_of` carries
/// (`<at>/instance_of/overrides/<k>/patch`), where any `to` is refused.
fn check_entity(entity: Option<&Value>, at: &str, local: bool) -> Result<(), String> {
    if let Some(block) = entity.and_then(|entity| entity.get(EXT_CAST_KEY)) {
        check_block(block, &format!("{at}/{EXT_CAST_KEY}"), local)?;
    }
    for (k, part_override) in entity
        .and_then(|entity| entity.pointer("/instance_of/overrides"))
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .enumerate()
    {
        check_entity(
            part_override.get("patch"),
            &format!("{at}/instance_of/overrides/{k}/patch"),
            true,
        )?;
    }
    Ok(())
}

/// The block on an entity, or on an entity patch, and on its instance's
/// override patches.
pub(crate) fn validate_entity(entity: Option<&Value>) -> Result<(), String> {
    check_entity(entity, "", false)
}

/// The block on a creation's part at `at` (`/creations/<i>/parts/<j>`),
/// and on its override patches: a part's block holds no `to`. A
/// `ModifyWorld` reaches each part through `ext_about::validate_world_patch`,
/// right after the part's `ext-about` block, as every reference walks a
/// world patch. A creation definition, `meta` and the environment are not
/// where the page puts the block: what they carry under the key is
/// carried unread.
pub(crate) fn validate_part(part: &Value, at: &str) -> Result<(), String> {
    check_entity(Some(part), at, true)
}

/// A relationship to the entity itself, refused once the op's names have
/// bound: the `to` of the spawn's entity or of the patch against the id
/// it spawns or modifies — by id, by the spawn's own name, by a name an
/// earlier op of the batch gave it, by the name the same patch gives it.
pub(crate) fn validate_self(op: &EditOp) -> Result<(), String> {
    let (block, id) = match op {
        EditOp::SpawnEntity { entity } => (entity.extra.get(EXT_CAST_KEY), entity.id.0),
        EditOp::ModifyEntity { id, patch } => {
            (patch.extra.get(EXT_CAST_KEY).and_then(Option::as_ref), id.0)
        }
        _ => return Ok(()),
    };
    let relationships = block
        .and_then(|block| block.get("relationships"))
        .and_then(Value::as_array);
    for (n, relationship) in relationships.into_iter().flatten().enumerate() {
        if relationship.get("to").and_then(id_of) == Some(id) {
            return Err(format!(
                "/{EXT_CAST_KEY}/relationships/{n}/to: a relationship to the entity itself"
            ));
        }
    }
    Ok(())
}

/// What the batch's edits wrote into the block's relationships, for the
/// warnings: the holder's id, then each relationship's index in the block
/// the last edit left there, then the entity id it names and whether the
/// world that edit made held an entity of that id.
pub(crate) type Written = BTreeMap<u64, BTreeMap<usize, (u64, bool)>>;

/// What an edit wrote into the block's relationships, read once the op's
/// names have bound and it has applied: the spawn's entity, and a
/// `ModifyEntity`'s patch when it carries the key (a `null` clears the
/// block, an object replaces it whole). What stood for the holder is
/// replaced; an edit that leaves the block alone leaves an earlier
/// edit's record standing. Read for the warnings alone: nothing here
/// refuses.
pub(crate) fn note_edit(op: &EditOp, world: &WorldDoc, written: &mut Written) {
    let (block, id) = match op {
        EditOp::SpawnEntity { entity } => (entity.extra.get(EXT_CAST_KEY), entity.id.0),
        EditOp::ModifyEntity { id, patch } => match patch.extra.get(EXT_CAST_KEY) {
            Some(block) => (block.as_ref(), id.0),
            None => return,
        },
        _ => return,
    };
    let record = block
        .and_then(|block| block.get("relationships"))
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .enumerate()
        .filter_map(|(n, relationship)| {
            let to = relationship.get("to").and_then(id_of)?;
            Some((n, (to, world.contains(to))))
        })
        .collect();
    written.insert(id, record);
}

/// What a batch left dangling (the page's "Intake": warned of on that
/// batch): a relationship, on an entity the world `after` still holds,
/// whose `to` names an entity `after` does not hold, which the batch
/// wrote (`written`, from [`note_edit`]) or which named an entity the
/// world `before` the batch held. One the batch wrote while an entity
/// held the id, and one that stood before the batch, say the batch
/// deleted it — an entity the batch made and deleted again is one it
/// deleted; one the batch wrote to an id no entity held says the id is
/// not in the world, as a `look_at` target written that way says. A
/// relationship the batch neither wrote nor left dangling is an earlier
/// batch's to warn of, so a later batch does not repeat it, and a
/// relationship whose holder went too warns of nothing. Each warns once,
/// whatever else the batch did to what it names. Warnings never refuse.
pub(crate) fn warnings(before: &WorldDoc, after: &WorldDoc, written: &Written) -> Vec<String> {
    let mut out = Vec::new();
    for entity in after.entities() {
        let record = written.get(&entity.id.0);
        let relationships = entity
            .extra
            .get(EXT_CAST_KEY)
            .and_then(|block| block.get("relationships"))
            .and_then(Value::as_array);
        for (n, relationship) in relationships.into_iter().flatten().enumerate() {
            let Some(to) = relationship.get("to").and_then(id_of) else {
                continue;
            };
            if after.contains(to) {
                continue;
            }
            let deleted = match record.and_then(|record| record.get(&n)) {
                Some(&(names, held)) if names == to => held,
                _ if before.contains(to) => true,
                _ => continue,
            };
            out.push(format!(
                "Entity '{}' has an ext-cast relationship to entity {to}, {} (it names nothing \
                 until repointed or dropped)",
                entity.name.0,
                if deleted {
                    "which this batch deleted"
                } else {
                    "which is not in the world"
                }
            ));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const TO: &str = "expected an entity id (an integer of 0 or more) or a name";

    #[test]
    fn the_block_is_read_as_the_schema_pins_it() {
        let admitted = [
            json!({}),
            json!({"role": "", "prominence": "lead", "traits": ["a", "a", ""]}),
            json!({"relationships": [{"to": 0, "kind": ""}, {"to": 0, "kind": "x", "note": ""}]}),
            json!({"relationships": [{"to": "crate", "kind": "x"}]}),
            json!({"relationships": [{"to": 2.0, "kind": "x"}]}),
            json!({"relationships": [{"to": 1e300, "kind": "x"}]}),
            Value::Null,
        ];
        for block in admitted {
            assert_eq!(check_block(&block, "/ext-cast", false), Ok(()), "{block}");
        }
        let refused = [
            (json!(5), "/ext-cast: expected an object"),
            (json!([]), "/ext-cast: expected an object"),
            (
                json!({"schedule": []}),
                "/ext-cast/schedule: unknown ext-cast field",
            ),
            (json!({"role": null}), "/ext-cast/role: expected a string"),
            (
                json!({"prominence": "star"}),
                "/ext-cast/prominence: expected lead, supporting or background",
            ),
            (
                json!({"traits": [1]}),
                "/ext-cast/traits/0: expected a string",
            ),
            (
                json!({"traits": "a"}),
                "/ext-cast/traits: expected a list of strings",
            ),
            (
                json!({"relationships": {}}),
                "/ext-cast/relationships: expected a list of relationships",
            ),
            (
                json!({"relationships": [null]}),
                "/ext-cast/relationships/0: expected an object",
            ),
            (
                json!({"relationships": [{"to": 1, "kind": "x", "notes": ""}]}),
                "/ext-cast/relationships/0/notes: unknown ext-cast field",
            ),
            (
                json!({"relationships": [{"kind": "x"}]}),
                "/ext-cast/relationships/0/to: to is required",
            ),
            (
                json!({"relationships": [{"to": null, "kind": "x"}]}),
                "/ext-cast/relationships/0/to: to is required",
            ),
            (
                json!({"relationships": [{"to": 1.5, "kind": "x"}]}),
                &format!("/ext-cast/relationships/0/to: {TO}"),
            ),
            (
                json!({"relationships": [{"to": -1, "kind": "x"}]}),
                &format!("/ext-cast/relationships/0/to: {TO}"),
            ),
            (
                json!({"relationships": [{"to": "", "kind": "x"}]}),
                &format!("/ext-cast/relationships/0/to: {TO}"),
            ),
            (
                json!({"relationships": [{"to": true, "kind": "x"}]}),
                &format!("/ext-cast/relationships/0/to: {TO}"),
            ),
            (
                json!({"relationships": [{"to": 1}]}),
                "/ext-cast/relationships/0/kind: kind is required",
            ),
            (
                json!({"relationships": [{"to": 1, "kind": 3}]}),
                "/ext-cast/relationships/0/kind: expected a string",
            ),
            (
                json!({"relationships": [{"to": 1, "kind": "x", "note": null}]}),
                "/ext-cast/relationships/0/note: expected a string",
            ),
        ];
        for (block, error) in refused {
            assert_eq!(
                check_block(&block, "/ext-cast", false),
                Err(error.to_string()),
                "{block}"
            );
        }
    }

    #[test]
    fn any_to_in_a_part_or_an_override_patch_is_refused_and_the_rest_admitted() {
        let local = "no to inside a creation's part or an override patch";
        let patch = json!({"creations": [{"id": 1, "name": "post", "parts": [
            {"id": 1, "name": "pole", "ext-cast": {"role": "pole", "relationships": []}},
            {"id": 2, "name": "cap", "ext-cast": {"relationships": [{"to": 1, "kind": "on"}]}}
        ]}]});
        assert_eq!(
            crate::ext_about::validate_world_patch(Some(&patch), validate_part),
            Err(format!(
                "/creations/0/parts/1/ext-cast/relationships/0/to: {local}"
            ))
        );
        let entity = json!({"instance_of": {"creation": 1, "overrides": [
            {"part": "pole", "patch": {"ext-cast": {"role": "gate pole"}}},
            {"part": "pole", "patch": {"ext-cast": null}},
            {"part": "pole", "patch": {"ext-cast": {"relationships": [{"to": "crate", "kind": "x"}]}}}
        ]}});
        assert_eq!(
            validate_entity(Some(&entity)),
            Err(format!(
                "/instance_of/overrides/2/patch/ext-cast/relationships/0/to: {local}"
            ))
        );
        // Meta, a creation definition and the environment are carried unread.
        let elsewhere =
            json!({"meta": {"ext-cast": 5}, "creations": [{"id": 1, "ext-cast": {"x": 1}}]});
        assert_eq!(
            crate::ext_about::validate_world_patch(Some(&elsewhere), validate_part),
            Ok(())
        );
    }
}
