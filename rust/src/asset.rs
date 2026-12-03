//! Asset references — for imported meshes, textures, and audio files —
//! and the rules that name and check the files they point at
//! (spec/package.md, "Assets").
//!
//! A reference is a path relative to the package's `assets/` folder:
//! the file at `assets/<sha256>.<ext>` is referenced as `<sha256>.<ext>`.
//! The functions here are pure: the caller reads the bytes (or already
//! holds their digest), and size limits, missing files and when to write
//! a stored copy stay the host's. The list of fields that name a file is
//! [`mod@crate::asset_refs`].

use serde::{Deserialize, Serialize};

use crate::hash::sha256_hex;

/// Reference to an imported mesh asset (alternative to parametric Shape).
///
/// Used for glTF/GLB imports where the geometry is too complex for
/// parametric shapes.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "schema", derive(schemars::JsonSchema))]
pub struct MeshAssetRef {
    /// Relative path to the asset file within the world's `assets/` directory.
    pub path: String,
    /// Optional node name within the asset (for multi-node glTF files).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub node: Option<String>,
    /// SHA-256 of the file's bytes, lowercase hex. Names the exact asset a
    /// world was made with, so a shared world can be checked for missing or
    /// changed files and identical files can be stored once.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sha256: Option<String>,
    /// Changes to named nodes inside the asset, for this entity only: hide a
    /// branch, recolour a part. Nodes are matched by their glTF name.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub node_overrides: Vec<NodeOverride>,
}

impl MeshAssetRef {
    /// A reference to the whole file at `path`.
    pub fn new(path: impl Into<String>) -> Self {
        Self {
            path: path.into(),
            ..Default::default()
        }
    }

    /// Whether a file whose SHA-256 is `digest` (hex) is the one this
    /// reference records — always true when it records none. Hex case is
    /// ignored, as it always was; compute `digest` with
    /// [`crate::sha256_hex`] or a [`crate::hash::Sha256`] fed the file.
    /// For the format's whole rule — the recorded hash in its lowercase
    /// form, and a hash-named path agreeing with it — use
    /// [`MeshAssetRef::check`].
    pub fn matches_digest(&self, digest: &str) -> bool {
        self.sha256
            .as_deref()
            .is_none_or(|h| h.eq_ignore_ascii_case(digest))
    }

    /// Check this reference against its file's `digest` ([`check_asset`]):
    /// the path rules, the `assets/` prefix, digest forms, then the name
    /// and the recorded `sha256` against `digest`.
    pub fn check(&self, digest: &str) -> Result<(), AssetError> {
        check_asset(&self.path, self.sha256.as_deref(), digest)
    }
}

/// Which path rule a reference breaks (spec/package.md, "Asset paths"),
/// in the order the rules are checked: a path that breaks several is
/// reported by the first.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[non_exhaustive]
pub enum PathRule {
    /// The path is empty.
    Empty,
    /// The path starts with `/`.
    Absolute,
    /// The path holds a control character (U+0000–U+001F, U+007F).
    ControlCharacter,
    /// The path holds a `\`.
    Backslash,
    /// The path holds a `:` — a drive (`C:brick.png`), a stream
    /// (`brick.png:s`) or a URL scheme.
    Colon,
    /// The path holds `%`, `?` or `#`, which a URL would read as an
    /// escape, a query or a fragment.
    UrlCharacter,
    /// A segment is empty: `//`, or a trailing `/`.
    EmptySegment,
    /// A segment is `.`.
    DotSegment,
    /// A segment is `..`.
    DotDotSegment,
}

impl PathRule {
    /// The rule's name in `conformance/asset-addressing/cases.json`.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Empty => "empty",
            Self::Absolute => "absolute",
            Self::ControlCharacter => "control-character",
            Self::Backslash => "backslash",
            Self::Colon => "colon",
            Self::UrlCharacter => "url-character",
            Self::EmptySegment => "empty-segment",
            Self::DotSegment => "dot-segment",
            Self::DotDotSegment => "dot-dot-segment",
        }
    }
}

/// Why an asset reference, or a file it names, does not hold.
///
/// A verifying reader reports every one of these, and none is a hard
/// error on open (spec/package.md, "Verifying"): an unsafe path is never
/// resolved, and for the rest whether the file still loads is the host's
/// choice. [`AssetError::outcome`] is each one's name in the cases file;
/// [`AssetError::is_corrupt`] says which mean the bytes are not the ones
/// promised. An authority ingesting a batch refuses an op on any of them.
#[derive(Debug, Clone, PartialEq, Eq)]
#[non_exhaustive]
pub enum AssetError {
    /// The path breaks a path rule; nothing is read for it.
    UnsafePath { path: String, rule: PathRule },
    /// The path's first segment is `assets`: it resolves as written, to
    /// `assets/assets/…`, and no writer may write it.
    Prefixed { path: String },
    /// A value given or recorded as a digest is not 64 lowercase hex
    /// characters (a recorded `sha256` that is not a string included).
    NotADigest(String),
    /// A hash-named path promises one digest and the recorded `sha256`
    /// says another — found without reading the file.
    NameDisagrees {
        path: String,
        recorded: String,
        promised: String,
    },
    /// A hash-named file's bytes are not the ones its name promises:
    /// `digest` is the bytes' digest.
    NameMismatch { name: String, digest: String },
    /// A mesh's recorded `sha256` is not its file's digest: `digest` is
    /// the bytes' digest.
    RecordedMismatch {
        path: String,
        recorded: String,
        digest: String,
    },
}

impl AssetError {
    /// Whether the bytes are not the ones the reference promises — the
    /// spec's "corrupt": [`NameMismatch`](Self::NameMismatch) and
    /// [`RecordedMismatch`](Self::RecordedMismatch).
    pub fn is_corrupt(&self) -> bool {
        matches!(
            self,
            Self::NameMismatch { .. } | Self::RecordedMismatch { .. }
        )
    }

    /// The outcome's name, as `conformance/asset-addressing/cases.json`
    /// and conformance/README.md define it: `unsafe-path`, `prefixed`,
    /// `not-a-digest`, `name-disagrees`, `name-mismatch` or
    /// `recorded-mismatch`.
    pub fn outcome(&self) -> &'static str {
        match self {
            Self::UnsafePath { .. } => "unsafe-path",
            Self::Prefixed { .. } => "prefixed",
            Self::NotADigest(_) => "not-a-digest",
            Self::NameDisagrees { .. } => "name-disagrees",
            Self::NameMismatch { .. } => "name-mismatch",
            Self::RecordedMismatch { .. } => "recorded-mismatch",
        }
    }
}

impl std::fmt::Display for AssetError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::UnsafePath { path, rule } => {
                let why = match rule {
                    PathRule::Empty => "is empty",
                    PathRule::Absolute => "is absolute",
                    PathRule::ControlCharacter => "holds a control character",
                    PathRule::Backslash => "holds a backslash",
                    PathRule::Colon => "holds a ':'",
                    PathRule::UrlCharacter => "holds '%', '?' or '#'",
                    PathRule::EmptySegment => "has an empty segment",
                    PathRule::DotSegment => "has a '.' segment",
                    PathRule::DotDotSegment => "has a '..' segment",
                };
                write!(
                    f,
                    "asset path {path:?} {why}: an asset path is a relative file path inside assets/"
                )
            }
            Self::Prefixed { path } => write!(
                f,
                "asset path {path:?} has assets as its first segment: references are relative to assets/, so it names assets/{path}"
            ),
            Self::NotADigest(value) => {
                write!(
                    f,
                    "{value:?} is not a SHA-256 in 64 lowercase hex characters"
                )
            }
            Self::NameDisagrees {
                path,
                recorded,
                promised,
            } => write!(
                f,
                "{path:?} promises {promised} by its name, but its recorded sha256 is {recorded}"
            ),
            Self::NameMismatch { name, digest } => write!(
                f,
                "{name:?} is corrupt: its bytes hash to {digest}, not to its name"
            ),
            Self::RecordedMismatch {
                path,
                recorded,
                digest,
            } => write!(
                f,
                "{path:?} is corrupt: its recorded sha256 is {recorded}, its bytes hash to {digest}"
            ),
        }
    }
}

impl std::error::Error for AssetError {}

/// Whether `value` is a digest as the format writes one: exactly 64
/// lowercase hex characters, no prefix.
pub fn is_digest(value: &str) -> bool {
    value.len() == 64
        && value
            .bytes()
            .all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

/// A claimed digest in the form the format writes, when it is one up to
/// a `sha256:` prefix and hex case — the normalisation an authority MAY
/// apply to a claimed mesh `sha256` before checking it, storing the
/// result (spec/package.md, "Verifying"). `None` for anything else.
///
/// ```
/// use openworldformat::asset::normalize_digest;
///
/// let digest = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
/// let claim = format!("sha256:{}", digest.to_uppercase());
/// assert_eq!(normalize_digest(&claim).as_deref(), Some(digest));
/// assert_eq!(normalize_digest("abc"), None);
/// ```
pub fn normalize_digest(claim: &str) -> Option<String> {
    let bare = claim.strip_prefix("sha256:").unwrap_or(claim);
    let lower = bare.to_ascii_lowercase();
    is_digest(&lower).then_some(lower)
}

/// The digest a reference promises, when it is hash-named: it holds no
/// `/`, and the part before its first `.` (all of it, with no `.`) is
/// exactly 64 lowercase hex characters. `None` is a readable name, which
/// promises no digest by its name — an upper-case hex name included,
/// since no writer names a file so.
///
/// ```
/// use openworldformat::asset::content_address;
///
/// let digest = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
/// assert_eq!(content_address(&format!("{digest}.png")), Some(digest));
/// assert_eq!(content_address(digest), Some(digest));
/// assert_eq!(content_address("textures/brick.png"), None);
/// assert_eq!(content_address(&format!("meshes/{digest}.glb")), None);
/// assert_eq!(content_address(&digest.to_uppercase()), None);
/// ```
pub fn content_address(name: &str) -> Option<&str> {
    if name.contains('/') {
        return None;
    }
    let stem = name.split('.').next().unwrap_or(name);
    is_digest(stem).then_some(stem)
}

/// The name a hash-named copy is stored under: `digest`, then `.` and the
/// last extension of the source's name lowercased in ASCII, or the bare
/// digest when the name has none. The source's name is the text after
/// the last `/` or `\` of `source_path`; its last extension follows its
/// last `.`, when that `.` is neither its first nor its last character,
/// and is kept only when it is one or more ASCII letters or digits
/// (`x.ÄB`, `clip.w:av` and `x.a%b` store as the bare digest) — so every
/// stored name passes [`check_asset_path`].
/// The file lives at `assets/` plus this name, and the reference says
/// this name.
///
/// ```
/// use openworldformat::asset::stored_name;
///
/// let digest = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
/// assert_eq!(stored_name(digest, "models/rock.GLB")?, format!("{digest}.glb"));
/// assert_eq!(stored_name(digest, "README")?, digest);
/// # Ok::<(), openworldformat::asset::AssetError>(())
/// ```
pub fn stored_name(digest: &str, source_path: &str) -> Result<String, AssetError> {
    if !is_digest(digest) {
        return Err(AssetError::NotADigest(digest.to_string()));
    }
    let file = source_path
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or(source_path);
    // An extension is kept only when it is ASCII letters and digits, so
    // every stored name is a safe path.
    let extension = match file.rfind('.') {
        Some(dot) if dot > 0 && dot + 1 < file.len() => Some(&file[dot + 1..]),
        _ => None,
    }
    .filter(|extension| extension.bytes().all(|b| b.is_ascii_alphanumeric()));
    Ok(match extension {
        Some(extension) => format!("{digest}.{}", extension.to_ascii_lowercase()),
        None => digest.to_string(),
    })
}

/// Check that `path` is a safe asset path, rule by rule in the spec's
/// order, reporting the first it breaks: not empty; no leading `/`; no
/// control character; no `\`; no `:`; no `%`, `?` or `#`; then no empty
/// segment, no `.` segment, no `..` segment. Lexically, such a path
/// stays inside `assets/`. A safe path that starts with `assets/` is
/// still safe here; [`check_reference`] reports it.
pub fn check_asset_path(path: &str) -> Result<(), AssetError> {
    let rule = if path.is_empty() {
        Some(PathRule::Empty)
    } else if path.starts_with('/') {
        Some(PathRule::Absolute)
    } else if path.chars().any(|c| c <= '\u{1f}' || c == '\u{7f}') {
        Some(PathRule::ControlCharacter)
    } else if path.contains('\\') {
        Some(PathRule::Backslash)
    } else if path.contains(':') {
        Some(PathRule::Colon)
    } else if path.contains(['%', '?', '#']) {
        Some(PathRule::UrlCharacter)
    } else if path.split('/').any(str::is_empty) {
        Some(PathRule::EmptySegment)
    } else if path.split('/').any(|segment| segment == ".") {
        Some(PathRule::DotSegment)
    } else if path.split('/').any(|segment| segment == "..") {
        Some(PathRule::DotDotSegment)
    } else {
        None
    };
    match rule {
        Some(rule) => Err(AssetError::UnsafePath {
            path: path.to_string(),
            rule,
        }),
        None => Ok(()),
    }
}

/// Check a reference without its file, in the spec's order: the path
/// rules ([`check_asset_path`]); the `assets/` prefix
/// ([`AssetError::Prefixed`]); a recorded `sha256` in digest form; and,
/// when the path is hash-named, the name and the recorded `sha256`
/// agreeing ([`AssetError::NameDisagrees`]).
pub fn check_reference(path: &str, recorded_sha256: Option<&str>) -> Result<(), AssetError> {
    check_path_and_forms(path, recorded_sha256)?;
    if let Some(recorded) = recorded_sha256
        && let Some(promised) = content_address(path)
        && promised != recorded
    {
        return Err(AssetError::NameDisagrees {
            path: path.to_string(),
            recorded: recorded.to_string(),
            promised: promised.to_string(),
        });
    }
    Ok(())
}

/// The path rules, the prefix, and a recorded `sha256`'s form.
fn check_path_and_forms(path: &str, recorded_sha256: Option<&str>) -> Result<(), AssetError> {
    check_asset_path(path)?;
    if path.split('/').next() == Some("assets") {
        return Err(AssetError::Prefixed {
            path: path.to_string(),
        });
    }
    if let Some(recorded) = recorded_sha256
        && !is_digest(recorded)
    {
        return Err(AssetError::NotADigest(recorded.to_string()));
    }
    Ok(())
}

/// Check a stored name against the `digest` of the bytes it holds, which
/// the caller already has: a hash-named file must hash to its name; a
/// readable name promises no digest and passes.
pub fn check_stored(name: &str, digest: &str) -> Result<(), AssetError> {
    if !is_digest(digest) {
        return Err(AssetError::NotADigest(digest.to_string()));
    }
    match content_address(name) {
        Some(promised) if promised != digest => Err(AssetError::NameMismatch {
            name: name.to_string(),
            digest: digest.to_string(),
        }),
        _ => Ok(()),
    }
}

/// [`check_stored`] over the file's bytes: hashes them, once.
pub fn check_stored_bytes(name: &str, bytes: &[u8]) -> Result<(), AssetError> {
    check_stored(name, &sha256_hex(bytes))
}

/// Check a reference against its file's `digest` — everything the format
/// says about one asset, in the spec's order: the path rules, the
/// `assets/` prefix and the digest forms; then the name against `digest`
/// ([`AssetError::NameMismatch`]); then the recorded `sha256` against
/// `digest` ([`AssetError::RecordedMismatch`]). With the bytes in hand a
/// name that disagrees with its recorded `sha256` is one of those two.
pub fn check_asset(
    path: &str,
    recorded_sha256: Option<&str>,
    digest: &str,
) -> Result<(), AssetError> {
    check_path_and_forms(path, recorded_sha256)?;
    check_stored(path, digest)?;
    if let Some(recorded) = recorded_sha256
        && recorded != digest
    {
        return Err(AssetError::RecordedMismatch {
            path: path.to_string(),
            recorded: recorded.to_string(),
            digest: digest.to_string(),
        });
    }
    Ok(())
}

/// A change to one named node inside an imported mesh.
///
/// Applies to the node and everything under it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "schema", derive(schemars::JsonSchema))]
pub struct NodeOverride {
    /// The node's name in the glTF file.
    pub node: String,
    /// Show or hide the node.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub visible: Option<bool>,
    /// Replace the base colour of the node's materials (sRGB RGBA in `0..=1`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<[f32; 4]>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mesh_asset_ref_roundtrip() {
        let r = MeshAssetRef {
            path: "models/tree.glb".to_string(),
            node: Some("trunk".to_string()),
            sha256: Some("ab".repeat(32)),
            node_overrides: vec![NodeOverride {
                node: "leaves".to_string(),
                visible: None,
                color: Some([0.8, 0.2, 0.1, 1.0]),
            }],
        };
        let json = serde_json::to_string(&r).unwrap();
        let back: MeshAssetRef = serde_json::from_str(&json).unwrap();
        assert_eq!(r, back);
    }

    #[test]
    fn mesh_asset_ref_no_node() {
        let r = MeshAssetRef::new("props/barrel.glb");
        let json = serde_json::to_string(&r).unwrap();
        assert_eq!(json, r#"{"path":"props/barrel.glb"}"#);
    }

    #[test]
    fn digest_check() {
        let mut r = MeshAssetRef::new("a.glb");
        assert!(r.matches_digest("anything"));
        r.sha256 = Some("ABCD".to_string());
        assert!(r.matches_digest("abcd"));
        assert!(!r.matches_digest("abce"));
    }

    const ABC: &str = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
    const EMPTY: &str = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

    #[test]
    fn recognition_takes_lowercase_flat_names_only() {
        assert_eq!(content_address(&format!("{ABC}.png")), Some(ABC));
        assert_eq!(content_address(&format!("{ABC}.tar.gz")), Some(ABC));
        assert_eq!(content_address(ABC), Some(ABC));
        assert_eq!(
            content_address(&format!("{}.png", ABC.to_uppercase())),
            None
        );
        assert_eq!(content_address(&format!("x/{ABC}.png")), None);
        assert_eq!(content_address(&format!("{}.png", &ABC[..63])), None);
        assert_eq!(content_address(&format!("{ABC}0.png")), None);
        assert_eq!(content_address("brick.png"), None);
    }

    #[test]
    fn naming_lowercases_the_last_extension_in_ascii() {
        assert_eq!(stored_name(ABC, "rock.GLB").unwrap(), format!("{ABC}.glb"));
        assert_eq!(
            stored_name(ABC, "a/b.c/scene.tar.GZ").unwrap(),
            format!("{ABC}.gz")
        );
        assert_eq!(stored_name(ABC, "README").unwrap(), ABC);
        assert_eq!(stored_name(ABC, "a.b/README").unwrap(), ABC);
        assert_eq!(stored_name(ABC, ".hidden").unwrap(), ABC);
        assert_eq!(stored_name(ABC, "trailing.").unwrap(), ABC);
        assert_eq!(
            stored_name(ABC, r"C:\x\Song.WAV").unwrap(),
            format!("{ABC}.wav")
        );
        // An extension that is not ASCII letters and digits is dropped.
        assert_eq!(stored_name(ABC, "x.ÄB").unwrap(), ABC);
        assert_eq!(stored_name(ABC, "clip.w:av").unwrap(), ABC);
        assert_eq!(stored_name(ABC, "MP3.Mp3").unwrap(), format!("{ABC}.mp3"));
        assert!(matches!(
            stored_name(&ABC.to_uppercase(), "x.png"),
            Err(AssetError::NotADigest(_))
        ));
    }

    #[test]
    fn path_rules() {
        for ok in [
            "brick.png",
            "textures/brick.png",
            "a/b/c.d",
            "..a",
            "a..",
            ".hidden",
        ] {
            assert_eq!(check_asset_path(ok), Ok(()), "{ok}");
        }
        for (bad, rule) in [
            ("", PathRule::Empty),
            ("/etc/passwd", PathRule::Absolute),
            ("a\u{0}b", PathRule::ControlCharacter),
            ("a\u{7f}b", PathRule::ControlCharacter),
            ("textures\\brick.png", PathRule::Backslash),
            ("C:brick.png", PathRule::Colon),
            ("brick.png:stream", PathRule::Colon),
            ("%2e%2e/x", PathRule::UrlCharacter),
            ("a#b", PathRule::UrlCharacter),
            ("a?b", PathRule::UrlCharacter),
            // Several rules broken: the first in the spec's order wins.
            ("/a//b", PathRule::Absolute),
            ("C:\\x", PathRule::Backslash),
            ("a//../b", PathRule::EmptySegment),
            ("a//b", PathRule::EmptySegment),
            ("a/", PathRule::EmptySegment),
            ("./a", PathRule::DotSegment),
            ("../a", PathRule::DotDotSegment),
            ("a/../../b", PathRule::DotDotSegment),
        ] {
            assert_eq!(
                check_asset_path(bad),
                Err(AssetError::UnsafePath {
                    path: bad.into(),
                    rule
                }),
                "{bad}"
            );
        }
    }

    #[test]
    fn a_name_against_its_digest() {
        let name = format!("{ABC}.bin");
        assert_eq!(check_stored_bytes(&name, b"abc"), Ok(()));
        let err = check_stored_bytes(&name, b"").unwrap_err();
        assert!(err.is_corrupt());
        assert_eq!(
            err,
            AssetError::NameMismatch {
                name,
                digest: EMPTY.into()
            }
        );
        assert_eq!(check_stored_bytes("brick.png", b"anything"), Ok(()));
    }

    #[test]
    fn a_mesh_against_its_digest() {
        let mut mesh = MeshAssetRef::new(format!("{ABC}.glb"));
        assert_eq!(mesh.check(ABC), Ok(()));
        mesh.sha256 = Some(ABC.into());
        assert_eq!(mesh.check(ABC), Ok(()));
        mesh.sha256 = Some(EMPTY.into());
        // Without the file: the name and the record disagree.
        assert_eq!(
            check_reference(&mesh.path, mesh.sha256.as_deref()),
            Err(AssetError::NameDisagrees {
                path: mesh.path.clone(),
                recorded: EMPTY.into(),
                promised: ABC.into(),
            })
        );
        // With it: the record is the one the bytes contradict.
        assert_eq!(mesh.check(ABC).unwrap_err().outcome(), "recorded-mismatch");
        // The record matches the bytes, the name does not: a name mismatch.
        assert_eq!(mesh.check(EMPTY).unwrap_err().outcome(), "name-mismatch");
        assert_eq!(
            check_reference(&format!("assets/{ABC}.wav"), None)
                .unwrap_err()
                .outcome(),
            "prefixed"
        );
        assert_eq!(check_reference("Assets/x.wav", None), Ok(()));
        let readable = MeshAssetRef {
            sha256: Some(EMPTY.into()),
            ..MeshAssetRef::new("rock.glb")
        };
        assert!(readable.check(ABC).unwrap_err().is_corrupt());
        assert_eq!(readable.check(EMPTY), Ok(()));
        let upper = MeshAssetRef {
            sha256: Some(EMPTY.to_uppercase()),
            ..MeshAssetRef::new("rock.glb")
        };
        assert!(
            upper.matches_digest(EMPTY),
            "matches_digest still ignores case"
        );
        assert!(matches!(upper.check(EMPTY), Err(AssetError::NotADigest(_))));
    }
}
