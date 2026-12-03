//! The one list of fields that name an asset file (spec/package.md,
//! "The fields that name a file"), and the two walks that read it —
//! the asset twin of [`crate::entity_refs`].
//!
//! [`ASSET_REFS`] is the table: a scope, the path that walks it (`"*"`
//! walks every array element), the kind of file, and the sibling key
//! that records the file's `sha256`, where the format has one.
//! `conformance/asset-addressing/cases.json` carries the same list for
//! every reference, and `tests/asset_addressing.rs` fails when this
//! table drifts from it.
//!
//! - [`walk_manifest_assets`] and [`walk_op_assets`] walk raw JSON — a
//!   whole manifest, and one edit op (a `ModifyWorld` patch and a
//!   `Batch` included) — and hand each reference over in place, so a
//!   host that stores a hash-named copy rewrites the reference (and fills
//!   a mesh's `sha256`) without a typed read. Their callbacks return
//!   `Result`, and the first error stops the walk. A typed op goes through
//!   them by `serde_json::to_value` and back; this crate's own ingest
//!   walks the raw op it is handed.
//! - [`asset_refs`] walks the typed [`WorldManifest`].
//!
//! Both visit the placed entities, the parts of every reusable creation,
//! the per-part override patches of an instance, the ambience layers and
//! the soundtrack, and both give each reference the JSON pointer to its
//! path field in the manifest's own JSON — the same pointer either way.

use serde_json::{Map, Value};

use crate::asset::{AssetError, MeshAssetRef, check_reference};
use crate::audio::{AudioDef, AudioSource};
use crate::entity::{EntityPatch, WorldEntity};
use crate::instance::InstanceOf;
use crate::material::MaterialDef;
use crate::world::WorldManifest;

/// The object a listed path walks from.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AssetRefScope {
    /// An entity — placed, a creation's part, or a patch (an override's,
    /// a `ModifyEntity`'s): the same fields.
    Entity,
    /// The manifest's scene-wide fields (a `ModifyWorld` patch carries
    /// them too; walk it as an op, with [`walk_op_assets`]).
    World,
}

impl AssetRefScope {
    /// The scope's name in the cases file.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Entity => "entity",
            Self::World => "world",
        }
    }
}

/// What kind of file a listed field names.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[non_exhaustive]
pub enum AssetKind {
    /// A glTF mesh (`mesh_asset.path`).
    Mesh,
    /// A material's texture map.
    Texture,
    /// An entity's audio file.
    Audio,
    /// An ambience layer's audio file.
    Ambience,
    /// The soundtrack's audio file.
    Soundtrack,
}

impl AssetKind {
    /// The kind's name in the cases file.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Mesh => "mesh",
            Self::Texture => "texture",
            Self::Audio => "audio",
            Self::Ambience => "ambience",
            Self::Soundtrack => "soundtrack",
        }
    }
}

/// One field that names an asset file: a scope, the path that walks it
/// (`"*"` walks every array element; the last key is the path string),
/// the kind of file, and the key beside the path that records its
/// `sha256`, when the format has one.
#[derive(Debug, PartialEq, Eq)]
pub struct AssetRefField {
    pub scope: AssetRefScope,
    pub path: &'static [&'static str],
    pub kind: AssetKind,
    pub sha256: Option<&'static str>,
}

/// The one list of fields that name an asset file, in the cases file's
/// order.
pub const ASSET_REFS: &[AssetRefField] = &[
    AssetRefField {
        scope: AssetRefScope::Entity,
        path: &["mesh_asset", "path"],
        kind: AssetKind::Mesh,
        sha256: Some("sha256"),
    },
    AssetRefField {
        scope: AssetRefScope::Entity,
        path: &["material", "base_color_texture"],
        kind: AssetKind::Texture,
        sha256: None,
    },
    AssetRefField {
        scope: AssetRefScope::Entity,
        path: &["material", "metallic_roughness_texture"],
        kind: AssetKind::Texture,
        sha256: None,
    },
    AssetRefField {
        scope: AssetRefScope::Entity,
        path: &["material", "normal_map_texture"],
        kind: AssetKind::Texture,
        sha256: None,
    },
    AssetRefField {
        scope: AssetRefScope::Entity,
        path: &["material", "emissive_texture"],
        kind: AssetKind::Texture,
        sha256: None,
    },
    AssetRefField {
        scope: AssetRefScope::Entity,
        path: &["audio", "source", "File", "path"],
        kind: AssetKind::Audio,
        sha256: None,
    },
    AssetRefField {
        scope: AssetRefScope::World,
        path: &["ambience", "*", "source", "File", "path"],
        kind: AssetKind::Ambience,
        sha256: None,
    },
    AssetRefField {
        scope: AssetRefScope::World,
        path: &["soundtrack", "path"],
        kind: AssetKind::Soundtrack,
        sha256: None,
    },
];

/// The listed fields of one scope.
pub fn asset_refs_of(scope: AssetRefScope) -> impl Iterator<Item = &'static AssetRefField> {
    ASSET_REFS.iter().filter(move |field| field.scope == scope)
}

// ---- The raw JSON walk ----

/// One asset reference in raw JSON, in place: the object that holds the
/// path string (a `mesh_asset`, a `material`, a `File` source, the
/// `soundtrack`), lent for reading and rewriting.
pub struct AssetRefMut<'a> {
    /// The listed field this reference is.
    pub field: &'static AssetRefField,
    /// The JSON pointer to the path string, from the value walked.
    pub pointer: String,
    object: &'a mut Map<String, Value>,
}

impl AssetRefMut<'_> {
    /// The kind of file.
    pub fn kind(&self) -> AssetKind {
        self.field.kind
    }

    /// The path, as the reference says it (relative to `assets/`).
    pub fn path(&self) -> &str {
        self.object[self.leaf()].as_str().unwrap_or_default()
    }

    /// Point the reference at another path — a stored copy's name.
    pub fn set_path(&mut self, path: impl Into<String>) {
        let leaf = self.leaf();
        self.object
            .insert(leaf.to_string(), Value::String(path.into()));
    }

    /// The recorded `sha256`: `Ok(None)` when the field records none or
    /// it is absent or `null`, and [`AssetError::NotADigest`] when it holds
    /// something other than a string — a malformed record is reported, not
    /// read as no record. A string is returned as written; its form is
    /// [`check`](Self::check)'s to judge.
    pub fn sha256(&self) -> Result<Option<&str>, AssetError> {
        let Some(key) = self.field.sha256 else {
            return Ok(None);
        };
        match self.object.get(key) {
            None | Some(Value::Null) => Ok(None),
            Some(Value::String(recorded)) => Ok(Some(recorded)),
            Some(other) => Err(AssetError::NotADigest(other.to_string())),
        }
    }

    /// Record the file's `sha256` beside the path. Returns whether the
    /// field records one (a mesh does; a texture or a sound does not, and
    /// is left alone).
    pub fn set_sha256(&mut self, digest: impl Into<String>) -> bool {
        let Some(key) = self.field.sha256 else {
            return false;
        };
        self.object
            .insert(key.to_string(), Value::String(digest.into()));
        true
    }

    /// [`check_reference`] on this reference: the path rules, the
    /// `assets/` prefix, the recorded `sha256`'s form, and a hash-named
    /// path agreeing with it.
    pub fn check(&self) -> Result<(), AssetError> {
        check_reference(self.path(), self.sha256()?)
    }

    fn leaf(&self) -> &'static str {
        self.field.path.last().copied().unwrap_or_default()
    }
}

/// Every asset reference in a manifest's raw JSON, `f` on each in place
/// (a `ModifyWorld` patch is an op's, and [`walk_op_assets`] walks it),
/// in this order — the spec does not make it normative: the scene-wide fields (the ambience layers, then the
/// soundtrack), the placed entities, then the parts of every creation;
/// an entity's override patches follow its own fields. A field that is
/// absent, `null` or not a string walks to nothing. Pointers start at
/// `value`. The first error `f` returns stops the walk and is returned.
pub fn walk_manifest_assets<E>(
    value: &mut Value,
    mut f: impl FnMut(AssetRefMut<'_>) -> Result<(), E>,
) -> Result<(), E> {
    walk_world(value, true, &mut String::new(), &mut f)
}

/// Every asset reference in one edit op's raw JSON (an `EditOp` as the
/// log and a batch carry it), `f` on each in place, reading only the
/// fields each op carries: the entity of `SpawnEntity` and the patch of
/// `ModifyEntity` (with their override patches), the `audio` of
/// `SpawnAudioEmitter` and `RemoveAudioEmitter`, the `ambience` of
/// `SetAmbience`, the soundtrack, ambience and creations of
/// `ModifyWorld`'s patch, and every op of a `Batch`, recursively. Any
/// other op — and a log entry's tool, input, state or clock record —
/// walks to nothing. Pointers start at `op`. The first error `f` returns
/// stops the walk and is returned.
pub fn walk_op_assets<E>(
    op: &mut Value,
    mut f: impl FnMut(AssetRefMut<'_>) -> Result<(), E>,
) -> Result<(), E> {
    walk_op(op, &mut String::new(), &mut f)
}

type Visit<'f, E> = dyn FnMut(AssetRefMut<'_>) -> Result<(), E> + 'f;
type Step<'f, E> = dyn FnMut(&mut Value, &mut String) -> Result<(), E> + 'f;

fn walk_op<E>(op: &mut Value, pointer: &mut String, f: &mut Visit<'_, E>) -> Result<(), E> {
    let Value::Object(op) = op else {
        return Ok(());
    };
    for (variant, body) in op.iter_mut() {
        let at = pointer.len();
        push(pointer, variant);
        match variant.as_str() {
            "SpawnEntity" => descend(body, "entity", pointer, &mut |e, p| walk_entity(e, p, f))?,
            "ModifyEntity" => descend(body, "patch", pointer, &mut |e, p| walk_entity(e, p, f))?,
            "SpawnAudioEmitter" | "RemoveAudioEmitter" => {
                walk_fields(body, AssetRefScope::Entity, "audio", pointer, f)?
            }
            "SetAmbience" => walk_fields(body, AssetRefScope::World, "ambience", pointer, f)?,
            "ModifyWorld" => descend(body, "patch", pointer, &mut |w, p| {
                walk_world(w, false, p, f)
            })?,
            "Batch" => descend(body, "ops", pointer, &mut |ops, p| {
                each_element(ops, p, &mut |op, p| walk_op(op, p, f))
            })?,
            _ => {}
        }
        pointer.truncate(at);
    }
    Ok(())
}

/// The listed fields of `scope` whose path starts at `first`.
fn walk_fields<E>(
    value: &mut Value,
    scope: AssetRefScope,
    first: &str,
    pointer: &mut String,
    f: &mut Visit<'_, E>,
) -> Result<(), E> {
    for field in asset_refs_of(scope).filter(|field| field.path.first() == Some(&first)) {
        walk_field(value, field.path, field, pointer, f)?;
    }
    Ok(())
}

/// The scene-wide fields, then (in a manifest, not a `ModifyWorld`
/// patch, which has no entities) the placed entities, then every
/// creation's parts.
fn walk_world<E>(
    world: &mut Value,
    with_entities: bool,
    pointer: &mut String,
    f: &mut Visit<'_, E>,
) -> Result<(), E> {
    for field in asset_refs_of(AssetRefScope::World) {
        walk_field(world, field.path, field, pointer, f)?;
    }
    if with_entities {
        descend(world, "entities", pointer, &mut |entities, p| {
            each_element(entities, p, &mut |e, p| walk_entity(e, p, f))
        })?;
    }
    descend(world, "creations", pointer, &mut |creations, p| {
        each_element(creations, p, &mut |creation, p| {
            descend(creation, "parts", p, &mut |parts, p| {
                each_element(parts, p, &mut |e, p| walk_entity(e, p, f))
            })
        })
    })
}

/// An entity's (or a patch's) listed fields, then its instance's
/// override patches, which carry the same fields.
fn walk_entity<E>(entity: &mut Value, pointer: &mut String, f: &mut Visit<'_, E>) -> Result<(), E> {
    for field in asset_refs_of(AssetRefScope::Entity) {
        walk_field(entity, field.path, field, pointer, f)?;
    }
    descend(entity, "instance_of", pointer, &mut |instance, p| {
        descend(instance, "overrides", p, &mut |overrides, p| {
            each_element(overrides, p, &mut |o, p| {
                descend(o, "patch", p, &mut |patch, p| walk_entity(patch, p, f))
            })
        })
    })
}

fn walk_field<E>(
    value: &mut Value,
    path: &[&str],
    field: &'static AssetRefField,
    pointer: &mut String,
    f: &mut Visit<'_, E>,
) -> Result<(), E> {
    match path {
        [] => Ok(()),
        [leaf] => {
            if let Value::Object(object) = value
                && object.get(*leaf).is_some_and(Value::is_string)
            {
                f(AssetRefMut {
                    field,
                    pointer: format!("{pointer}/{leaf}"),
                    object,
                })
            } else {
                Ok(())
            }
        }
        ["*", rest @ ..] => each_element(value, pointer, &mut |element, p| {
            walk_field(element, rest, field, p, f)
        }),
        [key, rest @ ..] => descend(value, key, pointer, &mut |next, p| {
            walk_field(next, rest, field, p, f)
        }),
    }
}

fn descend<E>(
    value: &mut Value,
    key: &str,
    pointer: &mut String,
    f: &mut Step<'_, E>,
) -> Result<(), E> {
    let Some(next) = value.get_mut(key) else {
        return Ok(());
    };
    let at = pointer.len();
    push(pointer, key);
    let result = f(next, pointer);
    pointer.truncate(at);
    result
}

fn each_element<E>(value: &mut Value, pointer: &mut String, f: &mut Step<'_, E>) -> Result<(), E> {
    if let Value::Array(elements) = value {
        for (index, element) in elements.iter_mut().enumerate() {
            let at = pointer.len();
            push(pointer, &index.to_string());
            let result = f(element, pointer);
            pointer.truncate(at);
            result?;
        }
    }
    Ok(())
}

/// Append one JSON pointer token, escaped (RFC 6901).
fn push(pointer: &mut String, token: &str) {
    pointer.push('/');
    pointer.push_str(&token.replace('~', "~0").replace('/', "~1"));
}

// ---- The typed walk ----

/// One asset reference in a typed manifest.
#[derive(Debug, Clone, PartialEq)]
pub struct AssetRef<'a> {
    /// The listed field this reference is.
    pub field: &'static AssetRefField,
    /// The JSON pointer to the path string in the manifest's JSON — the
    /// pointer [`walk_manifest_assets`] gives the same reference.
    pub pointer: String,
    /// The path, as the reference says it (relative to `assets/`).
    pub path: &'a str,
    /// The recorded `sha256`, when the field has one and it is set.
    pub sha256: Option<&'a str>,
}

impl AssetRef<'_> {
    /// The kind of file.
    pub fn kind(&self) -> AssetKind {
        self.field.kind
    }
}

/// Every asset reference of a typed manifest, in the order
/// [`walk_manifest_assets`] visits its JSON: the ambience layers, the
/// soundtrack, the placed entities (each followed by its override
/// patches), then the parts of every creation.
pub fn asset_refs(manifest: &WorldManifest) -> Vec<AssetRef<'_>> {
    let mut out = Vec::new();
    for field in asset_refs_of(AssetRefScope::World) {
        match field.path {
            ["ambience", "*", "source", "File", "path"] => {
                for (index, layer) in manifest.ambience.iter().enumerate() {
                    if let AudioSource::File { path, .. } = &layer.source {
                        out.push(AssetRef {
                            field,
                            pointer: format!("/ambience/{index}/source/File/path"),
                            path,
                            sha256: None,
                        });
                    }
                }
            }
            ["soundtrack", "path"] => {
                if let Some(path) = manifest.soundtrack.as_ref().and_then(|s| s.path.as_deref()) {
                    out.push(AssetRef {
                        field,
                        pointer: "/soundtrack/path".into(),
                        path,
                        sha256: None,
                    });
                }
            }
            _ => unreachable!("a world field the typed walk does not know"),
        }
    }
    for (index, entity) in manifest.entities.iter().enumerate() {
        entity_refs(entity, format!("/entities/{index}"), &mut out);
    }
    for (c, creation) in manifest.creations.iter().enumerate() {
        for (p, part) in creation.parts.iter().enumerate() {
            entity_refs(part, format!("/creations/{c}/parts/{p}"), &mut out);
        }
    }
    out
}

/// The parts of an entity, or of a patch, that hold the listed fields.
trait EntityAssets {
    fn mesh_asset(&self) -> Option<&MeshAssetRef>;
    fn material(&self) -> Option<&MaterialDef>;
    fn audio(&self) -> Option<&AudioDef>;
    fn instance_of(&self) -> Option<&InstanceOf>;
}

impl EntityAssets for WorldEntity {
    fn mesh_asset(&self) -> Option<&MeshAssetRef> {
        self.mesh_asset.as_ref()
    }
    fn material(&self) -> Option<&MaterialDef> {
        self.material.as_ref()
    }
    fn audio(&self) -> Option<&AudioDef> {
        self.audio.as_ref()
    }
    fn instance_of(&self) -> Option<&InstanceOf> {
        self.instance_of.as_ref()
    }
}

impl EntityAssets for EntityPatch {
    fn mesh_asset(&self) -> Option<&MeshAssetRef> {
        self.mesh_asset.as_ref()?.as_ref()
    }
    fn material(&self) -> Option<&MaterialDef> {
        self.material.as_ref()?.as_ref()
    }
    fn audio(&self) -> Option<&AudioDef> {
        self.audio.as_ref()?.as_ref()
    }
    fn instance_of(&self) -> Option<&InstanceOf> {
        self.instance_of.as_ref()?.as_ref()
    }
}

fn entity_refs<'a>(entity: &'a impl EntityAssets, pointer: String, out: &mut Vec<AssetRef<'a>>) {
    for field in asset_refs_of(AssetRefScope::Entity) {
        if let Some((path, sha256)) = entity_leaf(entity, field.path) {
            out.push(AssetRef {
                field,
                pointer: format!("{pointer}/{}", field.path.join("/")),
                path,
                sha256,
            });
        }
    }
    if let Some(instance) = entity.instance_of() {
        for (index, o) in instance.overrides.iter().enumerate() {
            entity_refs(
                &o.patch,
                format!("{pointer}/instance_of/overrides/{index}/patch"),
                out,
            );
        }
    }
}

/// The path (and recorded `sha256`) one entity-scope path lands on.
fn entity_leaf<'a>(
    entity: &'a impl EntityAssets,
    path: &[&str],
) -> Option<(&'a str, Option<&'a str>)> {
    match path {
        ["mesh_asset", "path"] => entity
            .mesh_asset()
            .map(|mesh| (mesh.path.as_str(), mesh.sha256.as_deref())),
        ["material", slot] => {
            let material = entity.material()?;
            let texture = match *slot {
                "base_color_texture" => &material.base_color_texture,
                "metallic_roughness_texture" => &material.metallic_roughness_texture,
                "normal_map_texture" => &material.normal_map_texture,
                "emissive_texture" => &material.emissive_texture,
                _ => unreachable!("a material field the typed walk does not know"),
            };
            texture.as_deref().map(|path| (path, None))
        }
        ["audio", "source", "File", "path"] => match &entity.audio()?.source {
            AudioSource::File { path, .. } => Some((path.as_str(), None)),
            _ => None,
        },
        _ => unreachable!("an entity field the typed walk does not know"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// A manifest with every listed field set, in a placed entity, a
    /// creation's part, an override patch, an ambience layer and the
    /// soundtrack.
    fn full_manifest() -> Value {
        let entity = |tag: &str| {
            json!({
                "mesh_asset": {"path": format!("{tag}.glb"), "sha256": "ab".repeat(32)},
                "material": {
                    "base_color_texture": format!("{tag}-albedo.png"),
                    "metallic_roughness_texture": format!("{tag}-mr.png"),
                    "normal_map_texture": format!("{tag}-normal.png"),
                    "emissive_texture": format!("{tag}-emissive.png"),
                },
                "audio": {"source": {"File": {"path": format!("{tag}.ogg")}}},
            })
        };
        let mut placed = entity("placed");
        placed["id"] = json!(1);
        placed["name"] = json!("placed");
        placed["instance_of"] = json!({
            "creation": 1,
            "overrides": [{"part": "leaf", "patch": entity("override")}],
        });
        let mut part = entity("part");
        part["id"] = json!(2);
        part["name"] = json!("leaf");
        json!({
            "version": 3,
            "meta": {"name": "full"},
            "soundtrack": {"path": "song.wav"},
            "ambience": [
                {"name": "wind", "source": {"Wind": {}}, "volume": 1.0},
                {"name": "rain", "source": {"File": {"path": "rain.ogg"}}, "volume": 1.0},
            ],
            "entities": [placed],
            "creations": [{"id": 1, "name": "tree", "entities": [], "parts": [part]}],
        })
    }

    fn json_refs(value: &mut Value) -> Vec<(String, &'static str, String, Option<String>)> {
        let mut out = Vec::new();
        walk_manifest_assets(value, |r| {
            out.push((
                r.pointer.clone(),
                r.kind().as_str(),
                r.path().to_string(),
                r.sha256()?.map(str::to_string),
            ));
            Ok::<(), AssetError>(())
        })
        .unwrap();
        out
    }

    #[test]
    fn every_listed_field_is_visited_in_every_place() {
        let mut value = full_manifest();
        let refs = json_refs(&mut value);
        // Two world fields, and six entity fields in each of three places.
        assert_eq!(refs.len(), 2 + 6 * 3, "{refs:#?}");
        for field in ASSET_REFS {
            let n = refs
                .iter()
                .filter(|(pointer, ..)| {
                    let tail = field.path.last().unwrap();
                    pointer.ends_with(tail)
                        && field
                            .path
                            .iter()
                            .filter(|key| **key != "*")
                            .all(|key| pointer.contains(key))
                })
                .count();
            assert!(n > 0, "{:?} visited nothing", field.path);
        }
        let mesh = refs.iter().find(|r| r.0 == "/entities/0/mesh_asset/path");
        assert_eq!(mesh.unwrap().3.as_deref(), Some("ab".repeat(32).as_str()));
    }

    #[test]
    fn the_typed_walk_gives_the_json_walk_s_references() {
        let mut value = full_manifest();
        let manifest: WorldManifest = serde_json::from_value(value.clone()).unwrap();
        let typed: Vec<_> = asset_refs(&manifest)
            .into_iter()
            .map(|r| {
                (
                    r.pointer.clone(),
                    r.kind().as_str(),
                    r.path.to_string(),
                    r.sha256.map(str::to_string),
                )
            })
            .collect();
        assert_eq!(typed, json_refs(&mut value));
        for (pointer, _, path, _) in &typed {
            assert_eq!(
                value.pointer(pointer).and_then(Value::as_str),
                Some(path.as_str())
            );
        }
    }

    #[test]
    fn the_json_walk_rewrites_in_place() {
        let mut value = full_manifest();
        walk_manifest_assets(&mut value, |mut r| {
            let stored = format!("{}.x", r.path());
            r.set_path(stored);
            if r.kind() == AssetKind::Mesh {
                assert!(r.set_sha256("cd".repeat(32)));
            } else {
                assert!(!r.set_sha256("cd".repeat(32)));
            }
            Ok::<(), std::convert::Infallible>(())
        })
        .unwrap();
        assert_eq!(value["soundtrack"]["path"], "song.wav.x");
        assert_eq!(value["ambience"][1]["source"]["File"]["path"], "rain.ogg.x");
        assert_eq!(
            value["entities"][0]["mesh_asset"]["sha256"],
            "cd".repeat(32)
        );
        assert_eq!(
            value["creations"][0]["parts"][0]["material"]["base_color_texture"],
            "part-albedo.png.x"
        );
        assert!(value["entities"][0]["material"].get("sha256").is_none());
    }

    #[test]
    fn the_op_walk_reads_only_the_fields_each_op_carries() {
        let mesh = json!({"path": "rock.glb"});
        let mut op = json!({"Batch": {"ops": [
            {"SpawnEntity": {"entity": {"id": 1, "name": "a", "mesh_asset": mesh}}},
            {"ModifyEntity": {"id": 1, "patch": {"material": {"normal_map_texture": "n.png"}}}},
            {"SpawnAudioEmitter": {"name": "s", "audio": {"source": {"File": {"path": "s.ogg"}}},
                "mesh_asset": {"path": "not-carried.glb"}}},
            {"RemoveAudioEmitter": {"name": "s", "audio": {"source": {"File": {"path": "s.ogg"}}}}},
            {"SetAmbience": {"ambience": [{"name": "r", "source": {"File": {"path": "r.ogg"}}, "volume": 1}],
                "soundtrack": {"path": "not-carried.wav"}}},
            {"ModifyWorld": {"patch": {
                "soundtrack": {"path": "song.wav"},
                "entities": [{"id": 9, "name": "x", "mesh_asset": {"path": "not-carried.glb"}}],
                "creations": [{"id": 1, "name": "c", "parts": [{"id": 2, "name": "p", "mesh_asset": {"path": "p.glb"}}]}],
            }}},
            {"DeleteEntity": {"id": 1}},
            {"SetCamera": {"camera": {"position": [0, 0, 0]}}},
        ]}});
        let mut seen = Vec::new();
        walk_op_assets(&mut op, |r| {
            seen.push((r.pointer.clone(), r.path().to_string()));
            Ok::<(), std::convert::Infallible>(())
        })
        .unwrap();
        let seen: Vec<_> = seen.iter().map(|(p, v)| format!("{p}={v}")).collect();
        assert_eq!(
            seen,
            [
                "/Batch/ops/0/SpawnEntity/entity/mesh_asset/path=rock.glb",
                "/Batch/ops/1/ModifyEntity/patch/material/normal_map_texture=n.png",
                "/Batch/ops/2/SpawnAudioEmitter/audio/source/File/path=s.ogg",
                "/Batch/ops/3/RemoveAudioEmitter/audio/source/File/path=s.ogg",
                "/Batch/ops/4/SetAmbience/ambience/0/source/File/path=r.ogg",
                "/Batch/ops/5/ModifyWorld/patch/soundtrack/path=song.wav",
                "/Batch/ops/5/ModifyWorld/patch/creations/0/parts/0/mesh_asset/path=p.glb",
            ]
        );
    }

    #[test]
    fn absent_null_and_non_string_fields_walk_to_nothing() {
        let mut value = json!({
            "soundtrack": {"path": null},
            "entities": [{"material": {"base_color_texture": 3}}, {"audio": {"source": "Silence"}}],
        });
        assert!(json_refs(&mut value).is_empty());
    }

    #[test]
    fn a_non_string_record_is_not_a_digest_and_an_error_stops_the_walk() {
        let mut value = json!({"entities": [
            {"mesh_asset": {"path": "a.glb", "sha256": 5}},
            {"mesh_asset": {"path": "b.glb"}},
        ]});
        let mut visited = 0;
        let result = walk_manifest_assets(&mut value, |r| {
            visited += 1;
            r.check()
        });
        assert_eq!(result, Err(AssetError::NotADigest("5".into())));
        assert_eq!(visited, 1, "the first error stops the walk");
    }
}
