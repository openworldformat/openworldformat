//! The string forms (spec/grammar.md) through this crate's own
//! functions: every case of conformance/grammar/cases.json for a form the
//! crate decides gets the verdict the grammar gives it. The forms are the
//! asset ones (spec/package.md, "Assets"): a safe path
//! (`check_asset_path`), a prefixed reference (`check_reference`), a
//! digest (`is_digest`), a hash-named reference (`content_address`) and a
//! claimed digest an authority may normalise (`normalize_digest`).

use openworldformat::{
    AssetError, check_asset_path, check_reference, content_address, is_digest, normalize_digest,
};
use serde_json::Value;

fn cases() -> Value {
    let path = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../conformance/grammar/cases.json");
    let text = std::fs::read_to_string(path).expect("the grammar cases file");
    serde_json::from_str(&text).expect("the grammar cases file is JSON")
}

/// Every case of one rule, with the verdict it must get.
fn verdicts(rule: &str) -> Vec<(String, bool)> {
    let cases = cases();
    let rule_cases = &cases["rules"][rule];
    let mut out = Vec::new();
    for (key, verdict) in [("match", true), ("no_match", false)] {
        for case in rule_cases[key]
            .as_array()
            .unwrap_or_else(|| panic!("{rule} has {key} cases"))
        {
            let string = case["string"]
                .as_str()
                .expect("a case's string")
                .to_string();
            out.push((string, verdict));
        }
    }
    assert!(!out.is_empty(), "{rule} has cases");
    out
}

fn agree(rule: &str, decide: impl Fn(&str) -> bool) {
    for (string, verdict) in verdicts(rule) {
        assert_eq!(decide(&string), verdict, "{rule}: {string:?}");
    }
}

#[test]
fn asset_path_is_check_asset_path() {
    agree("asset-path", |s| check_asset_path(s).is_ok());
}

#[test]
fn prefixed_asset_path_is_check_reference_reporting_the_prefix() {
    agree("prefixed-asset-path", |s| {
        matches!(check_reference(s, None), Err(AssetError::Prefixed { .. }))
    });
}

#[test]
fn digest_is_is_digest() {
    agree("digest", is_digest);
}

#[test]
fn hash_named_reference_is_content_address() {
    agree("hash-named-reference", |s| content_address(s).is_some());
}

#[test]
fn claimed_digest_is_normalize_digest() {
    agree("claimed-digest", |s| normalize_digest(s).is_some());
}
