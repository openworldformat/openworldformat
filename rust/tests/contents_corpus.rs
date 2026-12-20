//! `contents::group_entities` over the worlds the repository ships, as
//! given and after `expand_instances`.
//!
//! The files read:
//!
//! - `conformance/`: every `.json` file at the top level only, the files
//!   `tests/conformance.rs` reads, each a world by that test's contract.
//!   Sub-folders hold case files, not worlds, and are not read.
//! - `examples/`: every `.json` file, recursively, that has a top-level
//!   `entities` list. Such a file must be a world: one that does not read
//!   as a manifest fails the test with its name.
//!
//! A `.json` file in either place that is not JSON fails the test with its
//! name.
//!
//! For each world: every entity is in exactly one group, the group its
//! own key names; groups are sorted by count (descending), then label, then
//! key, and members by id; `declared` is false exactly for a creation with
//! no definition; a group that has no size has none, a shape group's size
//! is the tightest bound over its members' own sizes, and every size prints.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

use openworldformat::contents::{Group, GroupKey, group_entities, group_key};
use openworldformat::{WorldEntity, WorldManifest};

/// Fewer than this many worlds read means the walk went wrong, not that
/// the corpus shrank. A floor, never the exact total.
const AT_LEAST: usize = 20;

fn repository() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..")
}

fn json_in(dir: &Path, recursive: bool, out: &mut Vec<PathBuf>) {
    let mut entries: Vec<PathBuf> = std::fs::read_dir(dir)
        .unwrap_or_else(|e| panic!("{}: {e}", dir.display()))
        .map(|entry| entry.expect("a directory entry").path())
        .collect();
    entries.sort();
    for path in entries {
        if path.is_dir() {
            if recursive {
                json_in(&path, recursive, out);
            }
        } else if path.extension().is_some_and(|ext| ext == "json") {
            out.push(path);
        }
    }
}

fn read_json(path: &Path) -> serde_json::Value {
    let text = std::fs::read_to_string(path).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
    serde_json::from_str(&text).unwrap_or_else(|e| panic!("{}: not JSON: {e}", path.display()))
}

fn manifest(path: &Path, value: serde_json::Value) -> WorldManifest {
    serde_json::from_value(value)
        .unwrap_or_else(|e| panic!("{}: not a world manifest: {e}", path.display()))
}

fn worlds() -> Vec<(PathBuf, WorldManifest)> {
    let mut out = Vec::new();

    let mut conformance = Vec::new();
    json_in(&repository().join("conformance"), false, &mut conformance);
    for path in conformance {
        let value = read_json(&path);
        out.push((path.clone(), manifest(&path, value)));
    }

    let mut examples = Vec::new();
    json_in(&repository().join("examples"), true, &mut examples);
    for path in examples {
        let value = read_json(&path);
        if value.get("entities").is_some_and(|e| e.is_array()) {
            out.push((path.clone(), manifest(&path, value)));
        }
    }
    out
}

fn check(path: &Path, when: &str, world: &WorldManifest) {
    let at = format!("{} ({when})", path.display());
    let groups = group_entities(&world.entities, &world.creations);
    let by_id: HashMap<_, &WorldEntity> = world.entities.iter().map(|e| (e.id, e)).collect();

    // Every entity once, in the group its own key names.
    let total: usize = groups.iter().map(Group::count).sum();
    assert_eq!(total, world.entities.len(), "{at}: counts add up");
    let mut seen = HashSet::new();
    for group in &groups {
        assert!(group.count() > 0, "{at}: an empty group");
        for member in &group.members {
            assert!(
                seen.insert(member.id),
                "{at}: two entities with id {}",
                member.id.0
            );
            let entity = by_id[&member.id];
            assert_eq!(
                group_key(entity),
                group.key,
                "{at}: entity {} in the wrong group",
                member.id.0
            );
        }
        // Members by id.
        assert!(
            group.members.windows(2).all(|w| w[0].id.0 < w[1].id.0),
            "{at}: members of {} out of id order",
            group.label
        );
    }
    for entity in &world.entities {
        assert!(
            seen.contains(&entity.id),
            "{at}: entity {} in no group",
            entity.id.0
        );
    }

    // Groups by count, descending, then label, then key.
    for pair in groups.windows(2) {
        let (a, b) = (&pair[0], &pair[1]);
        let in_order = a.count() > b.count()
            || (a.count() == b.count()
                && (a.label < b.label || (a.label == b.label && a.key < b.key)));
        assert!(in_order, "{at}: {} before {}", a.label, b.label);
    }

    for group in &groups {
        // Declared exactly when the key is not a creation without a definition.
        let undeclared = match &group.key {
            GroupKey::Creation(id) => !world.creations.iter().any(|c| c.id == *id),
            _ => false,
        };
        assert_eq!(
            group.declared, !undeclared,
            "{at}: declared of {}",
            group.label
        );

        match &group.key {
            GroupKey::Shape(_) => {
                let own: Vec<[f32; 3]> = group.members.iter().filter_map(|m| m.size).collect();
                match group.size {
                    None => assert!(own.is_empty(), "{at}: {} lost its size", group.label),
                    Some(size) => {
                        for axis in 0..3 {
                            for s in &own {
                                assert!(
                                    size.min[axis] <= s[axis] && s[axis] <= size.max[axis],
                                    "{at}: {} does not bound a member on axis {axis}",
                                    group.label
                                );
                            }
                            assert!(
                                own.iter().any(|s| s[axis] == size.min[axis]),
                                "{at}: {} min on axis {axis} reached by no member",
                                group.label
                            );
                            assert!(
                                own.iter().any(|s| s[axis] == size.max[axis]),
                                "{at}: {} max on axis {axis} reached by no member",
                                group.label
                            );
                        }
                    }
                }
            }
            GroupKey::Creation(_) => {}
            _ => assert_eq!(group.size, None, "{at}: {} has a size", group.label),
        }

        if let Some(size) = group.size {
            let text = size.to_string();
            assert!(
                text.ends_with(" m"),
                "{at}: {} prints {text:?}",
                group.label
            );
        }
    }
}

#[test]
fn every_shipped_world_groups_as_the_rule_says() {
    let worlds = worlds();
    assert!(
        worlds.len() >= AT_LEAST,
        "read {} worlds, expected at least {AT_LEAST}",
        worlds.len()
    );
    let mut grew = 0;
    for (path, mut world) in worlds {
        check(&path, "as given", &world);
        if world.expand_instances() > 0 {
            grew += 1;
        }
        check(&path, "expanded", &world);
    }
    // At least one world places copies, so the second pass checks parts.
    assert!(grew >= 1, "no world has instances to expand");
}
