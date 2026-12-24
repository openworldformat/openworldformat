//! The ext-cast implementing authority (spec/extensions/cast.md,
//! "Intake") through `authoring::ingest`: the block's pointers on every op
//! that carries it, a relationship to the entity itself however its `to`
//! names it, any `to` inside a creation's part or an override patch, and
//! the two warnings — on a `to` the batch's delete left dangling (an entity
//! the batch made and deleted again included), and on a relationship an
//! edit writes to an entity number that no entity holds — each given once,
//! on that batch alone. The suite's cases are in
//! conformance/authoring/cases.json, run by authoring_outcomes.rs; these
//! are the edges around them.

use openworldformat::authoring::{Ingested, ingest};
use openworldformat::{WorldDoc, WorldManifest};
use serde_json::{Value, json};

/// A ground, a crate with an apple on it, a lamp, and a keeper whose block
/// names the crate and the apple; `extra` adds entities.
fn yard(extra: &[Value]) -> WorldDoc {
    let mut entities = vec![
        json!({"id": 1, "name": "ground", "shape": {"Plane": {"x": 20, "z": 20}}}),
        json!({"id": 2, "name": "crate", "shape": {"Cuboid": {"x": 1, "y": 1, "z": 1}}}),
        json!({"id": 3, "name": "apple", "parent": 2, "shape": {"Sphere": {"radius": 0.1}}}),
        json!({"id": 4, "name": "lamp", "shape": {"Cylinder": {"radius": 0.1, "height": 1}}}),
        json!({"id": 5, "name": "keeper", "ext-cast": {"role": "yard keeper", "relationships": [
            {"to": 2, "kind": "looks after"}, {"to": 3, "kind": "guards"}]}}),
    ];
    entities.extend(extra.iter().cloned());
    let manifest: WorldManifest = serde_json::from_value(json!({
        "version": 3, "meta": {"name": "cast-edges"}, "entities": entities, "next_entity_id": 10
    }))
    .expect("manifest");
    WorldDoc::from_manifest(&manifest).expect("loads")
}

fn modify_lamp(block: Value) -> Value {
    json!([{"ModifyEntity": {"id": "lamp", "patch": {"ext-cast": block}}}])
}

fn refused(doc: &WorldDoc, batch: Value) -> Vec<String> {
    match ingest(doc, &batch) {
        Ok(_) => panic!("committed: {batch}"),
        Err(e) => e.errors,
    }
}

fn committed(doc: &WorldDoc, batch: Value) -> Ingested {
    ingest(doc, &batch).unwrap_or_else(|e| panic!("refused {batch}: {e}"))
}

fn cast_warnings(done: &Ingested) -> Vec<String> {
    done.warnings
        .iter()
        .filter(|w| w.contains("ext-cast relationship"))
        .cloned()
        .collect()
}

/// The receipt's two ext-cast warnings, in the words every reference gives
/// them: a `to` the batch deleted, and one an edit wrote to an entity
/// number that no entity holds (as a `look_at` target written that way is
/// warned of).
fn gone(holder: &str, to: u64) -> String {
    format!(
        "Entity '{holder}' has an ext-cast relationship to entity {to}, which this batch \
         deleted (it names nothing until repointed or dropped)"
    )
}

fn missing(holder: &str, to: u64) -> String {
    format!(
        "Entity '{holder}' has an ext-cast relationship to entity {to}, which is not in the \
         world (it names nothing until repointed or dropped)"
    )
}

/// An entity the batch makes (it takes the next id, 10), an edit that
/// relates the lamp to it by name, and the delete that takes it again.
fn make() -> Value {
    json!({"SpawnEntity": {"entity": {"name": "k"}}})
}

fn relate() -> Value {
    json!({"ModifyEntity": {"id": "lamp", "patch": {"ext-cast": {
        "relationships": [{"to": "k", "kind": "leans on"}]}}}})
}

fn unmake() -> Value {
    json!({"DeleteEntity": {"id": "k"}})
}

fn nudge() -> Value {
    json!({"ModifyEntity": {"id": "lamp", "patch": {"transform": {"position": [1, 0, 0]}}}})
}

fn post(parts: Value) -> Value {
    json!({"ModifyWorld": {"patch": {"creations": [
        {"id": 1, "name": "post", "bbox_half": [0.1, 0.5, 0.1], "entities": [], "parts": parts}]}}})
}

#[test]
fn the_block_is_refused_at_its_pointer_on_every_op_that_carries_it() {
    let doc = yard(&[]);
    let bad = json!({"rol": "x"});
    let override_ =
        json!({"creation": 1, "overrides": [{"part": "pole", "patch": {"ext-cast": bad}}]});
    let runs = [
        (
            json!([{"SpawnEntity": {"entity": {"name": "k", "ext-cast": bad}}}]),
            "/ext-cast/rol",
        ),
        (modify_lamp(bad.clone()), "/ext-cast/rol"),
        (
            json!([post(json!([{"id": 1, "name": "pole", "ext-cast": bad}]))]),
            "/creations/0/parts/0/ext-cast/rol",
        ),
        (
            json!([{"SpawnEntity": {"entity": {"name": "k", "instance_of": override_}}}]),
            "/instance_of/overrides/0/patch/ext-cast/rol",
        ),
        (
            json!([{"ModifyEntity": {"id": "lamp", "patch": {"instance_of": override_}}}]),
            "/instance_of/overrides/0/patch/ext-cast/rol",
        ),
        (
            json!([post(
                json!([{"id": 1, "name": "first", "instance_of": override_}])
            )]),
            "/creations/0/parts/0/instance_of/overrides/0/patch/ext-cast/rol",
        ),
    ];
    for (batch, pointer) in runs {
        assert_eq!(
            refused(&doc, batch),
            vec![format!("op 0: {pointer}: unknown ext-cast field")]
        );
    }
    // Values, as the schema pins them, with a `to` of 2.0 an integer.
    assert_eq!(
        refused(&doc, modify_lamp(json!({"prominence": "star"}))),
        vec!["op 0: /ext-cast/prominence: expected lead, supporting or background"]
    );
    assert_eq!(
        refused(&doc, modify_lamp(json!({"role": null}))),
        vec!["op 0: /ext-cast/role: expected a string"]
    );
    assert_eq!(
        refused(&doc, modify_lamp(json!(5))),
        vec!["op 0: /ext-cast: expected an object"]
    );
    committed(
        &doc,
        modify_lamp(json!({"relationships": [{"to": 2.0, "kind": "x"}]})),
    );
}

#[test]
fn any_to_inside_a_part_or_an_override_patch_is_refused() {
    let doc = yard(&[]);
    let local = "no to inside a creation's part or an override patch";
    let part = |relationships: Value| {
        json!([post(json!([{"id": 1, "name": "pole", "ext-cast": {
            "role": "pole", "prominence": "background", "traits": ["old"], "relationships": relationships}}]))])
    };
    committed(&doc, part(json!([])));
    for to in [json!(2), json!("crate"), json!(0), json!(-1)] {
        assert_eq!(
            refused(&doc, part(json!([{"to": to, "kind": "x"}]))),
            vec![format!(
                "op 0: /creations/0/parts/0/ext-cast/relationships/0/to: {local}"
            )]
        );
    }
    let spawn = |patch: Value| {
        json!({"SpawnEntity": {"entity": {"name": "k", "instance_of": {
            "creation": 1, "overrides": [{"part": "pole", "patch": patch}]}}}})
    };
    let with_part = |op: Value| {
        let mut ops = part(json!([]));
        ops.as_array_mut().unwrap().push(op);
        ops
    };
    committed(
        &doc,
        with_part(spawn(json!({"ext-cast": {"role": "gate pole"}}))),
    );
    committed(&doc, with_part(spawn(json!({"ext-cast": null}))));
    assert_eq!(
        refused(
            &doc,
            with_part(spawn(
                json!({"ext-cast": {"relationships": [{"to": 2, "kind": "x"}]}})
            ))
        ),
        vec![format!(
            "op 1: /instance_of/overrides/0/patch/ext-cast/relationships/0/to: {local}"
        )]
    );
}

#[test]
fn a_relationship_to_the_entity_itself_is_refused_however_the_to_names_it() {
    let doc = yard(&[]);
    let error = "/ext-cast/relationships/0/to: a relationship to the entity itself";
    let rel = |to: Value| json!({"relationships": [{"to": to, "kind": "x"}]});
    let runs = [
        (modify_lamp(rel(json!(4))), 0),
        (modify_lamp(rel(json!(4.0))), 0),
        (modify_lamp(rel(json!("lamp"))), 0),
        (
            json!([{"ModifyEntity": {"id": "lamp", "patch": {"name": "lantern", "ext-cast": rel(json!("lantern"))}}}]),
            0,
        ),
        (
            json!([{"ModifyEntity": {"id": "lamp", "patch": {"name": "lantern"}}},
                   {"ModifyEntity": {"id": 4, "patch": {"ext-cast": rel(json!("lantern"))}}}]),
            1,
        ),
        (
            json!([{"SpawnEntity": {"entity": {"name": "k", "ext-cast": rel(json!("k"))}}}]),
            0,
        ),
        (
            json!([{"SpawnEntity": {"entity": {"id": 12, "name": "k", "ext-cast": rel(json!(12))}}}]),
            0,
        ),
        (
            json!([{"Batch": {"ops": [{"SpawnEntity": {"entity": {"name": "k"}}},
                {"ModifyEntity": {"id": "k", "patch": {"ext-cast": rel(json!("k"))}}}]}}]),
            0,
        ),
    ];
    for (batch, op) in runs {
        assert_eq!(refused(&doc, batch), vec![format!("op {op}: {error}")]);
    }
    committed(
        &doc,
        json!([{"SpawnEntity": {"entity": {"name": "k", "ext-cast": rel(json!(4))}}}]),
    );
}

#[test]
fn a_to_a_delete_left_dangling_is_warned_of_on_that_batch_and_only_there() {
    let doc = yard(&[]);
    let deleted = committed(&doc, json!([{"DeleteEntity": {"id": "crate"}}]));
    assert_eq!(
        cast_warnings(&deleted),
        vec![gone("keeper", 2), gone("keeper", 3)]
    );
    let keeper = serde_json::to_value(deleted.doc.get(5).unwrap()).unwrap();
    assert_eq!(keeper["ext-cast"]["relationships"][0]["to"], json!(2));
    let later = committed(
        &deleted.doc,
        json!([{"ModifyEntity": {"id": "lamp", "patch": {"transform": {"position": [1, 0, 0]}}}}]),
    );
    assert!(cast_warnings(&later).is_empty());
    let holder = committed(&doc, json!([{"DeleteEntity": {"id": "keeper"}}]));
    assert!(cast_warnings(&holder).is_empty());
    let both = committed(
        &doc,
        json!([{"DeleteEntity": {"id": "keeper"}}, {"DeleteEntity": {"id": "crate"}}]),
    );
    assert!(cast_warnings(&both).is_empty());
    // A to by an id no entity held before the batch is the edit's own to
    // warn of, in the edit's words — not the batch's delete's.
    let unheld = committed(
        &doc,
        modify_lamp(json!({"relationships": [{"to": 99, "kind": "x"}]})),
    );
    assert_eq!(cast_warnings(&unheld), vec![missing("lamp", 99)]);
    let inner = committed(
        &doc,
        json!([{"Batch": {"ops": [{"DeleteEntity": {"id": "apple"}}]}}]),
    );
    assert_eq!(cast_warnings(&inner), vec![gone("keeper", 3)]);
}

#[test]
fn a_relationship_written_to_an_entity_number_no_entity_holds_commits_with_one_warning() {
    let doc = yard(&[]);
    let written = json!({"relationships": [{"to": 99, "kind": "waits for"}]});
    // Before, this committed as written and nothing was said. Now the
    // receipt carries exactly one warning, the only one, naming the holder
    // and the number — the words the core gives a `look_at` target written
    // that way — and the relationship commits as written.
    let first = committed(&doc, modify_lamp(written.clone()));
    assert_eq!(first.warnings, vec![missing("lamp", 99)]);
    let lamp = serde_json::to_value(first.doc.get(4).unwrap()).unwrap();
    assert_eq!(lamp["ext-cast"], written);
    // The control: written to an entity the world holds, by id or by name,
    // nothing is said.
    for to in [json!(2), json!("crate")] {
        let done = committed(
            &doc,
            modify_lamp(json!({"relationships": [{"to": to, "kind": "waits for"}]})),
        );
        assert!(done.warnings.is_empty(), "{to}");
    }
    // Once: the edit that wrote it belongs to an earlier batch, so a later
    // batch does not repeat it, though the relationship still dangles.
    assert!(committed(&first.doc, json!([nudge()])).warnings.is_empty());
    // One warning for the edit: a relationship beside it that resolves adds
    // none, here on a spawn, which the warning names by its own name.
    let spawn = committed(
        &doc,
        json!([{"SpawnEntity": {"entity": {"name": "k", "ext-cast": {"relationships": [
            {"to": 99, "kind": "x"}, {"to": "lamp", "kind": "x"}]}}}}]),
    );
    assert_eq!(spawn.warnings, vec![missing("k", 99)]);
    // Each relationship written to a number no entity holds is warned of
    // once, as each one a delete leaves dangling is.
    let both = committed(
        &doc,
        modify_lamp(json!({"relationships": [{"to": 98, "kind": "x"}, {"to": 99, "kind": "x"}]})),
    );
    assert_eq!(
        both.warnings,
        vec![missing("lamp", 98), missing("lamp", 99)]
    );
    // Inside a Batch, at every depth, the same, once.
    let nested = committed(
        &doc,
        json!([{"Batch": {"ops": [{"Batch": {"ops": modify_lamp(written.clone())}}]}}]),
    );
    assert_eq!(nested.warnings, vec![missing("lamp", 99)]);
    // What the batch leaves is what is warned of: a later op of the batch
    // that gives the number an entity resolves the relationship, and
    // nothing is said — as with a look_at.
    let resolved = committed(
        &doc,
        json!([{"ModifyEntity": {"id": "lamp", "patch": {"ext-cast": {
            "relationships": [{"to": 10, "kind": "x"}]}}}},
            {"SpawnEntity": {"entity": {"id": 10, "name": "post"}}}]),
    );
    assert!(resolved.warnings.is_empty(), "{:?}", resolved.warnings);
    // A later edit of the batch that rewrites or clears the block decides:
    // nothing is left to warn of, and the same relationship sent twice is
    // warned of once.
    for (second, expected) in [
        (modify_lamp(json!({"role": "lamp"})), Vec::new()),
        (modify_lamp(json!(null)), Vec::new()),
        (modify_lamp(written.clone()), vec![missing("lamp", 99)]),
    ] {
        let mut ops = modify_lamp(written.clone());
        ops.as_array_mut()
            .unwrap()
            .extend(second.as_array().unwrap().iter().cloned());
        assert_eq!(committed(&doc, ops).warnings, expected);
    }
}

#[test]
fn a_batch_that_makes_relates_and_deletes_warns_once_of_the_relationship_left_over() {
    let doc = yard(&[]);
    // Before, the world before the batch never held the entity, so nothing
    // was said. Now the batch's delete left the relationship dangling, and
    // the receipt's one warning says so, in the delete's words.
    let done = committed(&doc, json!([make(), relate(), unmake()]));
    assert_eq!(done.warnings, vec![gone("lamp", 10)]);
    let lamp = serde_json::to_value(done.doc.get(4).unwrap()).unwrap();
    assert_eq!(
        lamp["ext-cast"]["relationships"],
        json!([{"to": 10, "kind": "leans on"}])
    );
    assert!(!done.doc.contains(10));
    // The controls: nothing is left over while the entity stands, and an
    // entity made and deleted with no relationship naming it warns of
    // nothing.
    assert!(
        committed(&doc, json!([make(), relate()]))
            .warnings
            .is_empty()
    );
    assert!(
        committed(&doc, json!([make(), unmake()]))
            .warnings
            .is_empty()
    );
    // On that batch only: a later batch does not repeat it.
    assert!(committed(&done.doc, json!([nudge()])).warnings.is_empty());
    // A holder that went too warns of nothing.
    assert!(
        committed(
            &doc,
            json!([make(), relate(), unmake(), {"DeleteEntity": {"id": "lamp"}}])
        )
        .warnings
        .is_empty()
    );
    // Inside a Batch, at every depth, the same, once.
    for ops in [
        json!([make(), relate(), unmake()]),
        json!([{"Batch": {"ops": [make(), relate(), unmake()]}}]),
    ] {
        let inner = committed(&doc, json!([{"Batch": {"ops": ops}}]));
        assert_eq!(inner.warnings, vec![gone("lamp", 10)]);
    }
    // By an explicit id, as by the name.
    let explicit = committed(
        &doc,
        json!([{"SpawnEntity": {"entity": {"id": 12, "name": "k"}}},
            {"ModifyEntity": {"id": "lamp", "patch": {"ext-cast": {"relationships": [{"to": 12, "kind": "x"}]}}}},
            {"DeleteEntity": {"id": 12}}]),
    );
    assert_eq!(explicit.warnings, vec![gone("lamp", 12)]);
    // One warning where both could apply. A relationship written to the
    // number after the batch deleted it is the edit's, in the edit's words.
    let after = committed(
        &doc,
        json!([make(), unmake(),
            {"ModifyEntity": {"id": "lamp", "patch": {"ext-cast": {"relationships": [{"to": 10, "kind": "x"}]}}}}]),
    );
    assert_eq!(after.warnings, vec![missing("lamp", 10)]);
    // One written to a number no entity held, which the batch then gives
    // an entity and deletes, is still said once, in the edit's words.
    let before = committed(
        &doc,
        json!([{"ModifyEntity": {"id": "lamp", "patch": {"ext-cast": {"relationships": [{"to": 10, "kind": "x"}]}}}},
            {"SpawnEntity": {"entity": {"id": 10, "name": "k"}}},
            {"DeleteEntity": {"id": 10}}]),
    );
    assert_eq!(before.warnings, vec![missing("lamp", 10)]);
}

#[test]
fn a_fault_among_the_edits_that_would_warn_refuses_the_batch_at_the_fault() {
    let doc = yard(&[]);
    let fault = modify_lamp(json!({"prominence": "star"}))
        .as_array()
        .unwrap()
        .first()
        .unwrap()
        .clone();
    let at = "op 4: /ext-cast/prominence: expected lead, supporting or background";
    let mut ops = modify_lamp(json!({"relationships": [{"to": 99, "kind": "x"}]}));
    ops.as_array_mut()
        .unwrap()
        .extend([make(), relate(), unmake(), fault.clone()]);
    assert_eq!(refused(&doc, ops), vec![at]);
    // Before them, the fault is still the one named, at its op.
    assert_eq!(
        refused(&doc, json!([fault.clone(), make(), relate(), unmake()])),
        vec!["op 0: /ext-cast/prominence: expected lead, supporting or background"]
    );
    // Inside the Batch, after the inner ops that would warn.
    assert_eq!(
        refused(
            &doc,
            json!([nudge(), {"Batch": {"ops": [make(), relate(), unmake(), fault]}}])
        ),
        vec!["op 1: /ext-cast/prominence: expected lead, supporting or background"]
    );
    // Nothing changed, and there is no receipt to warn on.
    assert!(doc.get(4).unwrap().extra.is_empty());
    assert!(!doc.contains(10));
}

#[test]
fn a_held_block_the_authority_would_refuse_loads_and_an_edit_without_it_leaves_it() {
    let held = json!({"rol": "keeper", "relationships": [{"to": 6, "kind": "is"}, "x"]});
    let doc = yard(&[json!({"id": 6, "name": "odd", "ext-cast": held})]);
    let done = committed(
        &doc,
        json!([{"ModifyEntity": {"id": "odd", "patch": {"transform": {"position": [1, 0, 0]}}}}]),
    );
    let odd = serde_json::to_value(done.doc.get(6).unwrap()).unwrap();
    assert_eq!(odd["ext-cast"], held);
    committed(
        &doc,
        json!([{"ModifyEntity": {"id": "odd", "patch": {"ext-cast": null}}}]),
    );
    committed(&doc, json!([{"DeleteEntity": {"id": "crate"}}]));
}

#[test]
fn a_refusal_inside_a_batch_refuses_the_whole_batch() {
    let doc = yard(&[]);
    let mut inner = vec![json!({"SpawnEntity": {"entity": {"name": "k"}}})];
    inner.extend(
        modify_lamp(json!({"prominence": "star"}))
            .as_array()
            .unwrap()
            .clone(),
    );
    assert_eq!(
        refused(
            &doc,
            json!([{"ModifyEntity": {"id": "crate", "patch": {"name": "hamper"}}},
                   {"Batch": {"ops": inner}}])
        ),
        vec!["op 1: /ext-cast/prominence: expected lead, supporting or background"]
    );
    assert_eq!(doc.get(2).unwrap().name.0, "crate");
}
