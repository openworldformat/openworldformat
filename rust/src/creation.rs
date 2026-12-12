//! Creation definitions — compound objects made of multiple entities.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::entity::WorldEntity;
use crate::identity::{CreationId, EntityId};
use crate::world::{Fields, MapForm, StructForm, is_extension_key, opt, written_extra};

/// Semantic category for a creation (aids LLM reasoning and search).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "schema", derive(schemars::JsonSchema))]
#[serde(rename_all = "snake_case")]
pub enum SemanticCategory {
    Building,
    Vegetation,
    Furniture,
    Vehicle,
    Character,
    Terrain,
    Decoration,
    Light,
    Audio,
    Custom(String),
}

/// A compound creation — a named group of entities that form a logical object.
///
/// For example, a "house" creation might consist of walls, roof, door, and
/// chimney entities, with optional audio (fireplace) and lights (windows).
//
// Serde is hand-written, like `WorldMeta`'s, so extension keys ride in
// `extra`; the `serde` attributes below are read by the schema derive
// alone.
#[derive(Debug, Clone, PartialEq)]
#[cfg_attr(feature = "schema", derive(schemars::JsonSchema))]
pub struct CreationDef {
    /// Unique creation identifier.
    pub id: CreationId,
    /// Human-readable name (e.g., "oak_tree", "stone_bridge").
    pub name: String,
    /// Semantic category for search and classification.
    #[cfg_attr(
        feature = "schema",
        serde(default, skip_serializing_if = "Option::is_none")
    )]
    pub semantic_category: Option<SemanticCategory>,
    /// Bounding box half-extents [x, y, z] for the entire creation.
    #[cfg_attr(feature = "schema", serde(default))]
    pub bbox_half: [f32; 3],
    /// Entity IDs that make up this creation.
    #[cfg_attr(feature = "schema", serde(default))]
    #[cfg_attr(feature = "schema", schemars(extend("x-entity-ref" = "id")))]
    pub entities: Vec<EntityId>,
    /// The definition, when the creation is reusable: a tree of entities in
    /// the creation's own coordinates, with ids and parents local to it.
    /// Entities place copies of it through `instance_of`
    /// (see [`crate::instance`]).
    #[cfg_attr(
        feature = "schema",
        serde(default, skip_serializing_if = "Vec::is_empty")
    )]
    pub parts: Vec<WorldEntity>,
    /// Extension fields (`ext-*`), namespaced and must-ignored: what a
    /// reader doesn't understand rides along unchanged. An empty map
    /// serializes to nothing.
    // This reference holds `ext-*` keys only: any other key that is not a
    // field above is dropped on read, and is not written.
    #[cfg_attr(feature = "schema", schemars(default))]
    pub extra: BTreeMap<String, serde_json::Value>,
}

impl CreationDef {
    fn write<F: Fields>(&self, form: &mut F) -> Result<(), F::Error> {
        form.field("id", &self.id)?;
        form.field("name", &self.name)?;
        opt(form, "semantic_category", &self.semantic_category)?;
        form.field("bbox_half", &self.bbox_half)?;
        form.field("entities", &self.entities)?;
        if !self.parts.is_empty() {
            form.field("parts", &self.parts)?;
        }
        Ok(())
    }
}

impl Serialize for CreationDef {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        use serde::ser::{SerializeMap, SerializeStruct};
        let extra: Vec<_> = written_extra(&self.extra, is_extension_key).collect();
        if extra.is_empty() {
            let mut s = serializer.serialize_struct("CreationDef", 6)?;
            self.write(&mut StructForm(&mut s))?;
            s.end()
        } else {
            let mut m = serializer.serialize_map(Some(6 + extra.len()))?;
            self.write(&mut MapForm(&mut m))?;
            for (key, value) in extra {
                m.serialize_entry(crate::entity::interned(key), value)?;
            }
            m.end()
        }
    }
}

impl<'de> Deserialize<'de> for CreationDef {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        struct Visitor;
        impl<'de> serde::de::Visitor<'de> for Visitor {
            type Value = CreationDef;
            fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
                f.write_str("a creation definition")
            }
            fn visit_map<A: serde::de::MapAccess<'de>>(
                self,
                mut map: A,
            ) -> Result<CreationDef, A::Error> {
                use serde::de::Error;
                let (mut id, mut name) = (None, None);
                let mut creation = CreationDef {
                    id: CreationId(0),
                    name: String::new(),
                    semantic_category: None,
                    bbox_half: [0.0; 3],
                    entities: Vec::new(),
                    parts: Vec::new(),
                    extra: BTreeMap::new(),
                };
                while let Some(key) = map.next_key::<String>()? {
                    match key.as_str() {
                        "id" => id = Some(map.next_value()?),
                        "name" => name = Some(map.next_value()?),
                        "semantic_category" => creation.semantic_category = map.next_value()?,
                        "bbox_half" => creation.bbox_half = map.next_value()?,
                        "entities" => creation.entities = map.next_value()?,
                        "parts" => creation.parts = map.next_value()?,
                        // Extension keys ride along; any other key is
                        // must-ignored and dropped, as it always was.
                        _ if is_extension_key(&key) => {
                            let value: serde_json::Value = map.next_value()?;
                            creation.extra.insert(key, value);
                        }
                        _ => {
                            let _ = map.next_value::<serde::de::IgnoredAny>()?;
                        }
                    }
                }
                creation.id = id.ok_or_else(|| A::Error::missing_field("id"))?;
                creation.name = name.ok_or_else(|| A::Error::missing_field("name"))?;
                Ok(creation)
            }
        }
        // `deserialize_any`: the one entry that accepts RON named-struct
        // syntax AND map syntax AND JSON objects — see `EnvironmentDef`.
        deserializer.deserialize_any(Visitor)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn creation_roundtrip() {
        let c = CreationDef {
            id: CreationId(1),
            name: "campfire_setup".to_string(),
            semantic_category: Some(SemanticCategory::Decoration),
            bbox_half: [2.0, 1.5, 2.0],
            entities: vec![EntityId(10), EntityId(11), EntityId(12)],
            parts: Vec::new(),
            extra: BTreeMap::new(),
        };
        let json = serde_json::to_string(&c).unwrap();
        let back: CreationDef = serde_json::from_str(&json).unwrap();
        assert_eq!(c, back);
    }

    #[test]
    fn a_creation_carries_extension_keys_and_drops_other_unknown_keys() {
        let c: CreationDef = serde_json::from_str(
            r#"{"id": 1, "name": "post", "ext-provenance": {"model": "m"},
                "ext-unregistered": 1, "description": "dropped"}"#,
        )
        .unwrap();
        // No strict key list for a creation: any `ext-*` key rides along,
        // registered or not, as in every reference.
        assert_eq!(c.extra.len(), 2);
        let back = serde_json::to_value(&c).unwrap();
        assert_eq!(back["ext-provenance"]["model"], "m");
        assert_eq!(back["ext-unregistered"], 1);
        assert!(back.get("description").is_none(), "dropped, as before");
        let again: CreationDef = serde_json::from_value(back).unwrap();
        assert_eq!(again, c);
        assert!(serde_json::from_str::<CreationDef>(r#"{"id": 1}"#).is_err());
    }

    #[test]
    fn custom_category() {
        let c = SemanticCategory::Custom("portal".to_string());
        let json = serde_json::to_string(&c).unwrap();
        let back: SemanticCategory = serde_json::from_str(&json).unwrap();
        assert_eq!(c, back);
    }
}
