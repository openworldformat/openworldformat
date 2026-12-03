//! Asset content addressing (spec/package.md, "Assets"): every section
//! of conformance/asset-addressing/cases.json — the field list, the path
//! rules, naming, recognition, references, digests, normalisation, the
//! walks and the authoring cases — and every conformance world and
//! example package walked through the one list of fields and the path
//! rules, with the number of references each must hold.

use std::collections::BTreeMap;
use std::convert::Infallible;
use std::path::{Path, PathBuf};

use openworldformat::authoring::ingest;
use openworldformat::{
    ASSET_REFS, AssetError, WorldDoc, WorldManifest, asset_refs, check_asset, check_asset_path,
    check_reference, content_address, normalize_digest, sha256_hex, stored_name,
    walk_manifest_assets, walk_op_assets,
};
use serde_json::{Value, json};

fn repo(relative: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../")
        .join(relative)
}

fn cases_dir() -> PathBuf {
    repo("conformance/asset-addressing")
}

fn cases() -> Value {
    let text = std::fs::read_to_string(cases_dir().join("cases.json")).expect("the cases file");
    serde_json::from_str(&text).expect("the cases file is JSON")
}

fn section(name: &str) -> Vec<Value> {
    let section = cases()[name].as_array().cloned().unwrap_or_default();
    assert!(!section.is_empty(), "the cases file has a '{name}' section");
    section
}

fn read_json(path: &Path) -> Value {
    serde_json::from_str(&std::fs::read_to_string(path).unwrap())
        .unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

/// The cases file's outcome for a check's result.
fn outcome(result: Result<(), AssetError>) -> &'static str {
    match result {
        Ok(()) => "ok",
        Err(error) => error.outcome(),
    }
}

#[test]
fn the_table_is_the_cases_file_s_list() {
    let embedded: Vec<Value> = ASSET_REFS
        .iter()
        .map(|field| {
            let mut entry = json!({
                "scope": field.scope.as_str(),
                "path": field.path,
                "kind": field.kind.as_str(),
            });
            if let Some(key) = field.sha256 {
                entry["sha256"] = json!(key);
            }
            entry
        })
        .collect();
    assert_eq!(json!(embedded), cases()["fields"]);
}

#[test]
fn path_cases() {
    for case in section("paths") {
        let path = case["path"].as_str().unwrap();
        match check_asset_path(path) {
            Ok(()) => assert_eq!(case["ok"], true, "{path:?} should break a rule"),
            Err(AssetError::UnsafePath { rule, .. }) => {
                assert_eq!(case["rule"], rule.as_str(), "{path:?}")
            }
            Err(other) => panic!("{path:?}: {other}"),
        }
    }
}

#[test]
fn naming_cases() {
    for case in section("naming") {
        let digest = case["digest"].as_str().unwrap();
        let source = case["source"].as_str().unwrap();
        match stored_name(digest, source) {
            Ok(stored) => {
                assert_eq!(case["stored"], stored.as_str(), "{source:?}");
                // A stored name is recognised as promising its digest.
                assert_eq!(content_address(&stored), Some(digest), "{stored:?}");
                assert_eq!(check_asset_path(&stored), Ok(()), "{stored:?}");
            }
            Err(error) => assert_eq!(case["error"], error.outcome(), "{source:?}"),
        }
    }
}

#[test]
fn recognition_cases() {
    for case in section("recognition") {
        let name = case["name"].as_str().unwrap();
        assert_eq!(content_address(name), case["promises"].as_str(), "{name:?}");
    }
}

#[test]
fn reference_cases() {
    for case in section("references") {
        let path = case["path"].as_str().unwrap();
        let recorded = case["sha256"].as_str();
        assert_eq!(
            outcome(check_reference(path, recorded)),
            case["result"],
            "{case}"
        );
    }
}

#[test]
fn digest_cases() {
    for case in section("digests") {
        let bytes = match (&case["bytes"]["file"], &case["bytes"]["utf8"]) {
            (Value::String(file), _) => std::fs::read(cases_dir().join(file)).unwrap(),
            (_, Value::String(text)) => text.as_bytes().to_vec(),
            _ => panic!("a case without bytes: {case}"),
        };
        let path = case["path"].as_str().unwrap();
        let result = check_asset(path, case["sha256"].as_str(), &sha256_hex(&bytes));
        let corrupt = matches!(&result, Err(error) if error.is_corrupt());
        let expected = case["result"].as_str().unwrap();
        assert_eq!(outcome(result), expected, "{}", case["description"]);
        assert_eq!(
            corrupt,
            matches!(expected, "name-mismatch" | "recorded-mismatch"),
            "is_corrupt is the spec's corrupt: {}",
            case["description"]
        );
    }
}

#[test]
fn normalize_cases() {
    for case in section("normalize") {
        let claim = case["claim"].as_str().unwrap();
        assert_eq!(
            normalize_digest(claim).as_deref(),
            case["digest"].as_str(),
            "{claim:?}"
        );
    }
}

/// (pointer, kind, path) for every reference a JSON walk visits.
type Visited = Vec<(String, String, String)>;

fn walk_json(value: &mut Value, op: bool) -> Visited {
    let mut seen = Vec::new();
    let mut visit = |r: openworldformat::AssetRefMut<'_>| {
        seen.push((
            r.pointer.clone(),
            r.kind().as_str().to_string(),
            r.path().to_string(),
        ));
        Ok::<(), Infallible>(())
    };
    let walked = if op {
        walk_op_assets(value, &mut visit)
    } else {
        walk_manifest_assets(value, &mut visit)
    };
    walked.unwrap_or_else(|never| match never {});
    seen
}

/// A walk's references as a multiset: the order a walk visits them in is
/// not normative.
fn sorted(mut visited: Visited) -> Visited {
    visited.sort();
    visited
}

#[test]
fn walk_cases() {
    for case in section("walks") {
        let expected: Visited = sorted(
            case["expect"]
                .as_array()
                .unwrap()
                .iter()
                .map(|triple| {
                    let s = |i: usize| triple[i].as_str().unwrap().to_string();
                    (s(0), s(1), s(2))
                })
                .collect(),
        );
        let description = &case["description"];
        if let Some(manifest) = case.get("manifest") {
            assert_eq!(
                sorted(walk_json(&mut manifest.clone(), false)),
                expected,
                "{description}"
            );
            let typed: WorldManifest = serde_json::from_value(manifest.clone()).unwrap();
            let typed: Visited = asset_refs(&typed)
                .into_iter()
                .map(|r| (r.kind().as_str().to_string(), r))
                .map(|(kind, r)| (r.pointer, kind, r.path.to_string()))
                .collect();
            assert_eq!(sorted(typed), expected, "{description}: the typed walk");
        } else {
            let mut op = case["op"].clone();
            assert_eq!(sorted(walk_json(&mut op, true)), expected, "{description}");
        }
    }
}

fn check_errors(name: &str, expect: &Value, errors: &[String]) {
    for want in expect["errors_contain"].as_array().into_iter().flatten() {
        let want = want.as_str().unwrap();
        assert!(
            errors.iter().any(|e| e.contains(want)),
            "{name}: no error contains {want:?}: {errors:?}"
        );
    }
}

fn check_committed(name: &str, expect: &Value, done: &openworldformat::Ingested) {
    for predicate in expect["ops"].as_array().into_iter().flatten() {
        let op =
            serde_json::to_value(&done.ops[predicate["op"].as_u64().unwrap() as usize]).unwrap();
        let path = predicate["path"].as_str().unwrap();
        assert_eq!(op.pointer(path), Some(&predicate["equals"]), "{name}: {op}");
    }
    for predicate in expect["world"].as_array().into_iter().flatten() {
        let entity = predicate["entity"].as_str().unwrap();
        let found = done
            .doc
            .get_by_name(entity)
            .unwrap_or_else(|| panic!("{name}: no entity '{entity}'"));
        let json = serde_json::to_value(found).unwrap();
        let path = predicate["path"].as_str().unwrap();
        assert_eq!(
            json.pointer(path),
            Some(&predicate["equals"]),
            "{name}: {json}"
        );
    }
}

#[test]
fn authoring_cases() {
    let suite = cases()["authoring"].clone();
    let base: WorldManifest = serde_json::from_value(suite["base"].clone()).unwrap();
    let base = WorldDoc::from_manifest(&base).unwrap();
    let cases = suite["cases"].as_array().unwrap();
    assert!(!cases.is_empty());
    for case in cases {
        let name = case["name"].as_str().unwrap();
        let expect = &case["expect"];
        match (ingest(&base, &case["batch"]), expect["result"].as_str()) {
            (Ok(done), Some("committed" | "committed-or-refused")) => {
                check_committed(name, expect, &done)
            }
            (Err(refused), Some("refused" | "committed-or-refused")) => {
                check_errors(name, expect, &refused.errors)
            }
            (Ok(_), _) => panic!("{name}: committed, expected refused"),
            (Err(refused), _) => panic!("{name}: refused: {:?}", refused.errors),
        }
    }
}

/// Every world the repository ships: the conformance worlds, and every
/// example package's head and base.
fn shipped_worlds() -> Vec<PathBuf> {
    let mut worlds = Vec::new();
    for entry in std::fs::read_dir(repo("conformance")).unwrap() {
        let path = entry.unwrap().path();
        if path.extension().is_some_and(|e| e == "json") {
            worlds.push(path);
        }
    }
    for entry in std::fs::read_dir(repo("examples")).unwrap() {
        let package = entry.unwrap().path();
        for file in ["manifest.json", "snapshots/base.json"] {
            if package.join(file).is_file() {
                worlds.push(package.join(file));
            }
        }
    }
    worlds.sort();
    assert!(worlds.len() > 10, "found the shipped worlds");
    worlds
}

#[test]
fn every_shipped_world_s_asset_references_hold() {
    // The references each shipped world holds; every other world holds
    // none. A walk that missed or invented one fails here.
    let expected: BTreeMap<&str, usize> = [("conformance/textures.json", 10)].into();
    for world in shipped_worlds() {
        let relative = world
            .strip_prefix(repo(""))
            .unwrap()
            .to_string_lossy()
            .replace('\\', "/");
        let mut value = read_json(&world);
        let raw = walk_json(&mut value, false);
        let manifest: WorldManifest =
            serde_json::from_value(value).unwrap_or_else(|e| panic!("{}: {e}", world.display()));
        let typed: Visited = asset_refs(&manifest)
            .into_iter()
            .map(|r| (r.kind().as_str().to_string(), r))
            .map(|(kind, r)| (r.pointer, kind, r.path.to_string()))
            .collect();
        assert_eq!(typed, raw, "{relative}: the two walks disagree");
        assert_eq!(
            raw.len(),
            expected.get(relative.as_str()).copied().unwrap_or(0),
            "{relative}: {raw:?}"
        );
        for (pointer, _, path) in &raw {
            check_reference(path, None).unwrap_or_else(|e| panic!("{relative} {pointer}: {e}"));
            // A world in conformance/ is a package in miniature: its
            // assets are conformance/assets/.
            if relative.starts_with("conformance/") {
                assert!(
                    repo("conformance/assets").join(path).is_file(),
                    "{relative} {pointer}: no file {path}"
                );
            }
        }
    }
}
