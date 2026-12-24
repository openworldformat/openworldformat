//! The authoring outcome suite (conformance/authoring/cases.json) through
//! this crate's `authoring::ingest`: each batch over the base world, and
//! what must come back. `manifest` predicates read the world as its
//! manifest, on the ingested document and on the base folded with the
//! committed ops; `undo_last` reads the world after the inverse of the
//! batch's last op; `warnings` is the receipt's warnings, exactly.

use std::path::PathBuf;

use openworldformat::authoring::{Refused, ingest};
use openworldformat::history::EditOp;
use openworldformat::oplog::OpLogEntry;
use openworldformat::session::fold_log;
use openworldformat::{WorldDoc, WorldManifest};
use serde_json::Value;

fn suite() -> Value {
    let path =
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../conformance/authoring/cases.json");
    serde_json::from_str(&std::fs::read_to_string(&path).expect("the authoring suite"))
        .expect("suite json")
}

/// A JSON pointer into a value (`/a/0/b`), or `None` where it leads nowhere.
/// An array segment is a non-negative integer with no sign and no leading
/// zero (serde_json's reading); a JSON null at the path is `Some(Null)`.
fn at<'a>(value: &'a Value, pointer: &str) -> Option<&'a Value> {
    value.pointer(pointer)
}

/// Numbers compare by value — the suite writes `2`, an f32 field reads back `2.0`.
fn same(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => match (x.as_f64(), y.as_f64()) {
            (Some(x), Some(y)) => (x - y).abs() <= 1e-6 * x.abs().max(y.abs()).max(1.0),
            _ => false,
        },
        (Value::Array(x), Value::Array(y)) => {
            x.len() == y.len() && x.iter().zip(y).all(|(a, b)| same(a, b))
        }
        (Value::Object(x), Value::Object(y)) => {
            x.len() == y.len() && x.iter().all(|(k, v)| y.get(k).is_some_and(|w| same(v, w)))
        }
        _ => a == b,
    }
}

fn check_world(name: &str, doc: &WorldDoc, predicates: &[Value]) {
    for p in predicates {
        let entity = p["entity"].as_str().expect("entity name");
        let found = doc.get_by_name(entity);
        if p["absent"].as_bool() == Some(true) {
            assert!(
                found.is_none(),
                "{name}: entity '{entity}' should be absent"
            );
            continue;
        }
        let found = found.unwrap_or_else(|| panic!("{name}: no entity '{entity}'"));
        let json = serde_json::to_value(found).unwrap();
        let path = p["path"].as_str().expect("path");
        let got = at(&json, path)
            .unwrap_or_else(|| panic!("{name}: '{entity}' has nothing at {path}: {json}"));
        assert!(
            same(got, &p["equals"]),
            "{name}: '{entity}' at {path} is {got}, expected {}",
            p["equals"]
        );
    }
}

/// The `expect` members this runner implements, and their shapes: a case
/// with any other member, a member of the wrong shape, or a member its
/// result never reads fails rather than passing unread.
fn implemented(name: &str, expect: &Value) {
    const KNOWN: &[&str] = &[
        "result",
        "errors_contain",
        "warnings",
        "warnings_contain",
        "spawned",
        "ops",
        "world",
        "manifest",
        "undo_last",
    ];
    let shape = |ok: bool, what: &str| assert!(ok, "{name}: {what}");
    let Some(members) = expect.as_object() else {
        panic!("{name}: expect is not an object")
    };
    for key in members.keys() {
        shape(
            KNOWN.contains(&key.as_str()),
            &format!("expect.{key} is not a member this runner implements"),
        );
    }
    let result = expect["result"].as_str().unwrap_or("");
    shape(
        result == "committed" || result == "refused",
        "expect.result is neither committed nor refused",
    );
    let unread: &[&str] = if result == "committed" {
        &["errors_contain"]
    } else {
        &[
            "ops",
            "spawned",
            "warnings",
            "warnings_contain",
            "undo_last",
        ]
    };
    for key in unread {
        shape(
            !members.contains_key(*key),
            &format!("expect.{key} is never read on a {result} case"),
        );
    }
    let pointer = |p: &Value| {
        p.as_str()
            .is_some_and(|p| p.is_empty() || p.starts_with('/'))
    };
    let world = |p: &Value| {
        let Some(o) = p.as_object() else { return false };
        if !o.get("entity").is_some_and(Value::is_string) {
            return false;
        }
        if o.get("absent") == Some(&Value::Bool(true)) {
            !o.contains_key("path") && !o.contains_key("equals")
        } else {
            !o.contains_key("absent") && pointer(&p["path"]) && o.contains_key("equals")
        }
    };
    let manifest = |p: &Value| p.is_object() && pointer(&p["path"]) && p.get("equals").is_some();
    let op = |p: &Value| p["op"].is_u64() && manifest(p);
    let string = |p: &Value| p.is_string();
    let array_of = |owner: &Value, key: &str, where_: &str, predicate: &dyn Fn(&Value) -> bool| {
        let Some(list) = owner.get(key) else { return };
        let Some(list) = list.as_array() else {
            panic!("{name}: {where_} is not an array")
        };
        for (i, p) in list.iter().enumerate() {
            assert!(predicate(p), "{name}: {where_}[{i}] is not of its shape");
        }
    };
    array_of(expect, "errors_contain", "expect.errors_contain", &string);
    array_of(expect, "warnings", "expect.warnings", &string);
    array_of(
        expect,
        "warnings_contain",
        "expect.warnings_contain",
        &string,
    );
    array_of(expect, "world", "expect.world", &world);
    array_of(expect, "manifest", "expect.manifest", &manifest);
    array_of(expect, "ops", "expect.ops", &op);
    if let Some(spawned) = expect.get("spawned") {
        shape(
            spawned
                .as_object()
                .is_some_and(|o| o.values().all(Value::is_u64)),
            "expect.spawned is not an object of ids",
        );
    }
    if let Some(undo) = expect.get("undo_last") {
        let Some(undo_members) = undo.as_object() else {
            panic!("{name}: expect.undo_last is not an object")
        };
        for key in undo_members.keys() {
            shape(
                key == "world" || key == "manifest",
                &format!("expect.undo_last.{key} is not a member this runner implements"),
            );
        }
        array_of(undo, "world", "expect.undo_last.world", &world);
        array_of(undo, "manifest", "expect.undo_last.manifest", &manifest);
    }
}

fn check_manifest(name: &str, doc: &WorldDoc, predicates: &Value, place: &str) {
    let json = serde_json::to_value(doc.to_manifest()).unwrap();
    for p in predicates.as_array().into_iter().flatten() {
        let path = p["path"].as_str().expect("path");
        let got = at(&json, path)
            .unwrap_or_else(|| panic!("{name} ({place}): the manifest has nothing at {path}"));
        assert!(
            same(got, &p["equals"]),
            "{name} ({place}): the manifest at {path} is {got}, expected {}",
            p["equals"]
        );
    }
}

/// A log entry holding `ops`, read the way a log line is.
fn entry(revision: u64, ops: &[EditOp]) -> OpLogEntry {
    serde_json::from_value(serde_json::json!({"revision": revision, "ops": ops}))
        .expect("a log entry")
}

#[test]
fn authoring_outcomes_hold() {
    let suite = suite();
    let base: WorldManifest = serde_json::from_value(suite["base"].clone()).expect("base manifest");
    let base = WorldDoc::from_manifest(&base).expect("base loads");
    let cases = suite["cases"].as_array().expect("cases");
    assert!(!cases.is_empty());
    for case in cases {
        let name = case["name"].as_str().unwrap_or("?");
        let expect = &case["expect"];
        implemented(name, expect);
        let world_predicates: Vec<Value> = expect["world"].as_array().cloned().unwrap_or_default();
        match (ingest(&base, &case["batch"]), expect["result"].as_str()) {
            (Ok(done), Some("committed")) => {
                if let Some(want) = expect["errors_contain"].as_array().and_then(|a| a.first()) {
                    panic!("{name}: committed, but the suite expects an error containing {want}");
                }
                if let Some(want) = expect["warnings"].as_array() {
                    let want: Vec<&str> = want
                        .iter()
                        .map(|w| w.as_str().expect("a warning is a string"))
                        .collect();
                    assert_eq!(done.warnings, want, "{name}: warnings");
                }
                for want in expect["warnings_contain"].as_array().into_iter().flatten() {
                    let want = want.as_str().unwrap();
                    assert!(
                        done.warnings.iter().any(|w| w.contains(want)),
                        "{name}: no warning contains {want:?}: {:?}",
                        done.warnings
                    );
                }
                if let Some(spawned) = expect["spawned"].as_object() {
                    for (n, id) in spawned {
                        assert_eq!(
                            done.spawned.get(n).copied(),
                            id.as_u64(),
                            "{name}: spawned {n} -> {:?}",
                            done.spawned
                        );
                    }
                }
                for p in expect["ops"].as_array().into_iter().flatten() {
                    let i = p["op"].as_u64().expect("op index") as usize;
                    let op = serde_json::to_value(&done.ops[i]).unwrap();
                    let path = p["path"].as_str().expect("path");
                    let got = at(&op, path)
                        .unwrap_or_else(|| panic!("{name}: op {i} has nothing at {path}: {op}"));
                    assert!(
                        same(got, &p["equals"]),
                        "{name}: op {i} at {path} is {got}, expected {}",
                        p["equals"]
                    );
                }
                check_world(name, &done.doc, &world_predicates);
                check_manifest(name, &done.doc, &expect["manifest"], "ingested");
                let folded = fold_log(&base, &[entry(1, &done.ops)]).expect("the fold");
                check_manifest(name, &folded, &expect["manifest"], "folded");
                if let Some(undo) = expect.get("undo_last") {
                    let (last, earlier) = done.ops.split_last().expect("a committed op");
                    let before = fold_log(&base, &[entry(1, earlier)]).expect("the fold");
                    let inverse = last.compute_inverse(&before).expect("an inverse");
                    let undone =
                        fold_log(&done.doc, &[entry(2, &[inverse])]).expect("the inverse applies");
                    let undo_world: Vec<Value> =
                        undo["world"].as_array().cloned().unwrap_or_default();
                    check_world(&format!("{name} (undo_last)"), &undone, &undo_world);
                    check_manifest(name, &undone, &undo["manifest"], "undo_last");
                }
            }
            (Err(Refused { errors }), Some("refused")) => {
                for want in expect["errors_contain"].as_array().into_iter().flatten() {
                    let want = want.as_str().unwrap();
                    assert!(
                        errors.iter().any(|e| e.contains(want)),
                        "{name}: no error contains {want:?}: {errors:?}"
                    );
                }
                check_world(name, &base, &world_predicates);
                check_manifest(name, &base, &expect["manifest"], "base");
                assert!(
                    expect.get("undo_last").is_none(),
                    "{name}: a refused batch has nothing to undo"
                );
            }
            (Ok(_), other) => panic!("{name}: committed, expected {other:?}"),
            (Err(refused), other) => panic!("{name}: refused ({refused}), expected {other:?}"),
        }
    }
}
