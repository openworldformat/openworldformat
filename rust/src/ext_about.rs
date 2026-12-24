//! Text about the world — the `ext-about` extension
//! ([spec/extensions/about.md](https://openworldformat.org)).
//!
//! A plain-text description on an entity and on a creation definition,
//! and the world's setting on `meta`. Metadata only: nothing a renderer
//! draws changes, and every reader carries the block in the `extra` map
//! of the thing it sits on. What this module adds is the strict check
//! (the page's "Intake"): a key inside the block that the page does not
//! name for where the block sits is refused, with a JSON pointer to it —
//! on an entity or entity patch and its instance's override patches, on
//! `meta`, and on each creation definition and its parts.
//! Values are carried as they are; their types and lengths are not
//! checked.

use serde_json::Value;

/// The extension's namespace key.
pub(crate) const EXT_ABOUT_KEY: &str = "ext-about";

/// The fields the block holds on an entity, and on a creation definition.
pub(crate) const EXT_ABOUT_DESCRIPTION_FIELDS: &[&str] = &["description"];

/// The fields the block holds on `meta`: the world's setting.
pub(crate) const EXT_ABOUT_SETTING_FIELDS: &[&str] =
    &["era", "region", "genre", "tone", "naming", "notes"];

/// The message a refused key carries, after its pointer.
const UNKNOWN: &str = "unknown ext-about field";

/// Check the `ext-about` block `host` carries, if any: every key in it
/// must be one of `allowed`. `at` is the host's pointer, relative to the
/// object the op carries (`""` for an entity or an entity patch,
/// `"/meta"` or `"/creations/<i>"` for a world patch). A block that is not
/// an object holds no key and is carried as it is.
fn check(host: Option<&Value>, allowed: &[&str], at: &str) -> Result<(), String> {
    let Some(block) = host
        .and_then(|host| host.get(EXT_ABOUT_KEY))
        .and_then(Value::as_object)
    else {
        return Ok(());
    };
    match block.keys().find(|key| !allowed.contains(&key.as_str())) {
        Some(key) => Err(format!("{at}/{EXT_ABOUT_KEY}/{key}: {UNKNOWN}")),
        None => Ok(()),
    }
}

/// The block on an entity, or on an entity patch, at `at`, and on each
/// override patch its `instance_of` carries
/// (`<at>/instance_of/overrides/<k>/patch`), which takes the entity's
/// rule.
fn check_entity(entity: Option<&Value>, at: &str) -> Result<(), String> {
    check(entity, EXT_ABOUT_DESCRIPTION_FIELDS, at)?;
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
        )?;
    }
    Ok(())
}

/// The block on an entity, or on an entity patch, and on its instance's
/// override patches.
pub(crate) fn validate_entity(entity: Option<&Value>) -> Result<(), String> {
    check_entity(entity, "")
}

/// The block on a `ModifyWorld` patch's `meta`, on each of its
/// `creations`, and on each creation's parts (entities, so the entity's
/// rule). A creation keeps no key list of its own: only the inside of its
/// block is checked. `then_part` runs on each part, at its pointer, right
/// after the part's own block is checked, so another extension's check of
/// a part comes before the next part's: the order in which every
/// reference walks a world patch, place by place.
pub(crate) fn validate_world_patch(
    patch: Option<&Value>,
    mut then_part: impl FnMut(&Value, &str) -> Result<(), String>,
) -> Result<(), String> {
    let Some(patch) = patch else {
        return Ok(());
    };
    check(patch.get("meta"), EXT_ABOUT_SETTING_FIELDS, "/meta")?;
    for (i, creation) in patch
        .get("creations")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .enumerate()
    {
        let at = format!("/creations/{i}");
        check(Some(creation), EXT_ABOUT_DESCRIPTION_FIELDS, &at)?;
        for (j, part) in creation
            .get("parts")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .enumerate()
        {
            let at = format!("{at}/parts/{j}");
            check_entity(Some(part), &at)?;
            then_part(part, &at)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_named_key_passes_and_an_unnamed_one_is_refused_at_its_pointer() {
        let entity = json!({"name": "lantern", "ext-about": {"description": "lit at dusk"}});
        assert_eq!(validate_entity(Some(&entity)), Ok(()));
        let entity = json!({"name": "lantern", "ext-about": {"descripton": "lit at dusk"}});
        assert_eq!(
            validate_entity(Some(&entity)),
            Err("/ext-about/descripton: unknown ext-about field".into())
        );
        // The setting's keys are meta's, not an entity's.
        let entity = json!({"ext-about": {"tone": "grim"}});
        assert!(validate_entity(Some(&entity)).is_err());
    }

    #[test]
    fn meta_takes_the_setting_and_a_creation_the_description() {
        let patch = json!({
            "meta": {"ext-about": {"era": "an age of sail", "notes": null}},
            "creations": [{"id": 1, "ext-about": {"description": "a stall"}}]
        });
        assert_eq!(validate_world_patch(Some(&patch), |_, _| Ok(())), Ok(()));
        let patch = json!({"meta": {"ext-about": {"description": "a summary"}}});
        assert_eq!(
            validate_world_patch(Some(&patch), |_, _| Ok(())),
            Err("/meta/ext-about/description: unknown ext-about field".into())
        );
        let patch = json!({"creations": [{"id": 1}, {"id": 2, "ext-about": {"tone": "grim"}}]});
        assert_eq!(
            validate_world_patch(Some(&patch), |_, _| Ok(())),
            Err("/creations/1/ext-about/tone: unknown ext-about field".into())
        );
    }

    #[test]
    fn a_part_and_an_override_patch_take_the_entity_rule() {
        let patch = json!({"creations": [{"id": 1, "parts": [
            {"id": 1, "name": "pole", "ext-about": {"description": "the pole"}},
            {"id": 2, "name": "cap", "ext-about": {"descripton": "the cap"}}]}]});
        assert_eq!(
            validate_world_patch(Some(&patch), |_, _| Ok(())),
            Err("/creations/0/parts/1/ext-about/descripton: unknown ext-about field".into())
        );
        let entity = json!({"name": "post-b", "instance_of": {"creation": 1, "overrides": [
            {"part": "pole", "patch": {"ext-about": {"description": "a taller pole"}}},
            {"part": "cap", "patch": {"ext-about": {"tone": "grim"}}}]}});
        assert_eq!(
            validate_entity(Some(&entity)),
            Err("/instance_of/overrides/1/patch/ext-about/tone: unknown ext-about field".into())
        );
    }

    #[test]
    fn values_are_carried_unchecked() {
        let entity = json!({"ext-about": {"description": 42}});
        assert_eq!(validate_entity(Some(&entity)), Ok(()));
        let entity = json!({"ext-about": "not an object"});
        assert_eq!(validate_entity(Some(&entity)), Ok(()));
        assert_eq!(validate_entity(Some(&json!({"ext-about": null}))), Ok(()));
    }
}
