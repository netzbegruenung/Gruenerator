//! Frontend updates without a new app version ("OTA").
//!
//! Every web deploy carries a signed copy of the desktop frontend
//! (`apps/web/scripts/pack-desktop-ota.mjs`). `tauri-plugin-hotswap` downloads it, checks the
//! signature and serves it in place of the embedded files. What is not in the
//! package (Python) still comes from the app itself.
//!
//! The plugin leaves five things open, which are settled here:
//! - A download is only put in place on "Neu laden" or at the next start, never
//!   under a running page: its lazy chunks have other names in the new package.
//! - The plugin does not know how old the embedded frontend is. A package that is
//!   older than it is refused, or a fresh install would step back.
//! - A package that did not start is dropped for the embedded frontend and not
//!   downloaded again.
//! - A second instance (on Windows and Linux every login callback starts one) must
//!   not touch the files: it would count as the failed first start of an update.
//! - The plugin checks a package once, after the download, and takes its sequence from
//!   the unsigned manifest. So every package carries a signed list with its channel,
//!   its sequence and the hash of each file. Only what matches it is served.

use std::borrow::Cow;
use std::collections::HashMap;
use std::fs::{self, File};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use base64::{engine::general_purpose::STANDARD, Engine};
use minisign_verify::{PublicKey, Signature};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use tauri::utils::assets::{AssetKey, AssetsIter, CspHash};
use tauri::{Assets, Builder, Context, Wry};
use tauri_plugin_hotswap::{
    CheckContext, HotswapBuilder, HotswapManifest, HotswapMeta, HotswapResolver, HttpResolver,
    RollbackPolicyKind,
};

const ENDPOINT: &str = "https://gruenerator.eu/desktop-ota/{{channel}}/latest.json";

/// Signs frontend packages and nothing else (secret `DESKTOP_OTA_SIGNING_KEY`). The key
/// of the app updater signs whole apps and stays out of the web deploy.
const PUBLIC_KEY: &str = "RWQjJR6fSsKiEoNANDaXW+o5CqhFyOGMLlk+8eDRcRtgJSQbpqbCSErG";

/// Commit time of the frontend inside this app, set by the release workflow.
/// Local builds have none and never replace their own frontend.
const EMBEDDED_SEQUENCE: Option<&str> = option_env!("GRUENERATOR_OTA_SEQUENCE");

const FAILED_FILE: &str = "failed-sequence";
const FILE_LIST: &str = "ota-files.json";

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Compat {
    native_api: u32,
}

/// Held for as long as the app runs.
struct InstanceLock(#[allow(dead_code)] File);

pub fn install(builder: Builder<Wry>, mut context: Context<Wry>) -> (Builder<Wry>, Context<Wry>) {
    let Some(embedded) = EMBEDDED_SEQUENCE.and_then(|value| value.parse::<u64>().ok()) else {
        return (builder, context);
    };
    let Some(base_dir) =
        dirs::data_dir().map(|dir| dir.join(&context.config().identifier).join("hotswap"))
    else {
        return (builder, context);
    };
    let Some(lock) = lock_instance(&base_dir) else {
        return (builder, context);
    };

    let compat: Compat = serde_json::from_str(include_str!("../../../web/desktop-ota/compat.json"))
        .expect("apps/web/desktop-ota/compat.json is not valid");
    let packages = Packages {
        base_dir: base_dir.clone(),
        public_key: PUBLIC_KEY.to_owned(),
        channel: format!("api-{}", compat.native_api),
        embedded,
    };
    prepare(&base_dir, |sequence| packages.file_list(sequence).is_some());

    let resolver = NewerOnly {
        http: HttpResolver::new(ENDPOINT),
        embedded,
        failed: read_failed(&base_dir),
    };
    let embedded_assets: Arc<dyn Assets<Wry>> = Arc::from(context.set_assets(Box::new(NoAssets)));
    context.set_assets(Box::new(SharedAssets(embedded_assets.clone())));
    let (plugin, mut context) = HotswapBuilder::new(PUBLIC_KEY)
        .resolver(resolver)
        .rollback_policy(RollbackPolicyKind::EmbeddedOnly)
        .channel(packages.channel.clone())
        .build(context)
        .expect("invalid OTA configuration");

    let hotswap = context.set_assets(Box::new(NoAssets));
    context.set_assets(Box::new(SignedAssets {
        hotswap,
        embedded: embedded_assets,
        packages,
        active: Mutex::new(None),
    }));

    (builder.plugin(plugin).manage(InstanceLock(lock)), context)
}

/// Signed content of a package, written by pack-desktop-ota.mjs.
#[derive(Deserialize)]
struct FileList {
    channel: String,
    sequence: u64,
    /// Path without leading slash, SHA-256 in base64.
    files: HashMap<String, String>,
}

fn verify_file_list(list: &[u8], signature: &str, public_key: &str) -> Option<FileList> {
    let signature = String::from_utf8(STANDARD.decode(signature.trim()).ok()?).ok()?;
    PublicKey::from_base64(public_key)
        .ok()?
        .verify(list, &Signature::decode(&signature).ok()?, false)
        .ok()?;
    serde_json::from_slice(list).ok()
}

struct Packages {
    base_dir: PathBuf,
    public_key: String,
    channel: String,
    embedded: u64,
}

impl Packages {
    /// None unless the package is signed, meant for this app, newer than the embedded
    /// frontend and really the one its directory (named after the manifest) claims.
    fn file_list(&self, sequence: u64) -> Option<FileList> {
        let file = self
            .base_dir
            .join(format!("seq-{sequence}"))
            .join(FILE_LIST);
        let signature = fs::read_to_string(file.with_extension("json.sig")).ok()?;
        verify_file_list(&fs::read(file).ok()?, &signature, &self.public_key).filter(|list| {
            list.sequence == sequence
                && list.sequence > self.embedded
                && list.channel == self.channel
        })
    }
}

/// Serves a file of the active package only if it is the signed one, and the embedded
/// frontend otherwise. The files lie in a directory every program of the user can write.
struct SignedAssets {
    hotswap: Box<dyn Assets<Wry>>,
    embedded: Arc<dyn Assets<Wry>>,
    packages: Packages,
    /// The package last asked for. Its list is read once and then kept in memory.
    active: Mutex<Option<(u64, Option<Arc<FileList>>)>>,
}

impl SignedAssets {
    fn active_files(&self) -> Option<Arc<FileList>> {
        // Read every time: "Neu laden" switches packages while the app runs.
        let sequence = read_pointer(&self.packages.base_dir)?;
        let mut active = self.active.lock().unwrap_or_else(|e| e.into_inner());
        match &*active {
            Some((known, list)) if *known == sequence => list.clone(),
            _ => {
                let list = self.packages.file_list(sequence).map(Arc::new);
                *active = Some((sequence, list.clone()));
                list
            }
        }
    }
}

impl Assets<Wry> for SignedAssets {
    fn setup(&self, app: &tauri::App<Wry>) {
        self.hotswap.setup(app);
    }

    fn get(&self, key: &AssetKey) -> Option<Cow<'_, [u8]>> {
        let path = key.as_ref().trim_start_matches('/');
        let signed = self.active_files().and_then(|list| {
            let hash = list.files.get(path)?;
            self.hotswap
                .get(key)
                .filter(|data| STANDARD.encode(Sha256::digest(data)) == *hash)
        });
        signed.or_else(|| self.embedded.get(key))
    }

    fn iter(&self) -> Box<AssetsIter<'_>> {
        self.embedded.iter()
    }

    fn csp_hashes(&self, html_path: &AssetKey) -> Box<dyn Iterator<Item = CspHash<'_>> + '_> {
        self.embedded.csp_hashes(html_path)
    }
}

/// Lets the plugin and `SignedAssets` use the same embedded files.
struct SharedAssets(Arc<dyn Assets<Wry>>);

impl Assets<Wry> for SharedAssets {
    fn setup(&self, app: &tauri::App<Wry>) {
        self.0.setup(app);
    }

    fn get(&self, key: &AssetKey) -> Option<Cow<'_, [u8]>> {
        self.0.get(key)
    }

    fn iter(&self) -> Box<AssetsIter<'_>> {
        self.0.iter()
    }

    fn csp_hashes(&self, html_path: &AssetKey) -> Box<dyn Iterator<Item = CspHash<'_>> + '_> {
        self.0.csp_hashes(html_path)
    }
}

/// Stands in while the assets of the context are taken apart. Never asked.
struct NoAssets;

impl Assets<Wry> for NoAssets {
    fn get(&self, _key: &AssetKey) -> Option<Cow<'_, [u8]>> {
        None
    }

    fn iter(&self) -> Box<AssetsIter<'_>> {
        Box::new(std::iter::empty())
    }

    fn csp_hashes(&self, _html_path: &AssetKey) -> Box<dyn Iterator<Item = CspHash<'_>> + '_> {
        Box::new(std::iter::empty())
    }
}

/// Waits briefly, because a restart overlaps with the instance that is quitting.
fn lock_instance(base_dir: &Path) -> Option<File> {
    fs::create_dir_all(base_dir).ok()?;
    let file = File::create(base_dir.join("lock")).ok()?;
    for _ in 0..10 {
        if file.try_lock().is_ok() {
            return Some(file);
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    None
}

struct NewerOnly {
    http: HttpResolver,
    embedded: u64,
    failed: Option<u64>,
}

fn is_acceptable(sequence: u64, embedded: u64, failed: Option<u64>) -> bool {
    sequence > embedded && Some(sequence) != failed
}

type CheckResult = Result<Option<HotswapManifest>, tauri_plugin_hotswap::Error>;

impl HotswapResolver for NewerOnly {
    fn check(
        &self,
        ctx: &CheckContext,
    ) -> std::pin::Pin<Box<dyn std::future::Future<Output = CheckResult> + Send>> {
        let check = self.http.check(ctx);
        let (embedded, failed) = (self.embedded, self.failed);
        Box::pin(async move {
            let manifest = check.await?;
            Ok(manifest.filter(|manifest| is_acceptable(manifest.sequence, embedded, failed)))
        })
    }
}

fn read_failed(base_dir: &Path) -> Option<u64> {
    fs::read_to_string(base_dir.join(FAILED_FILE))
        .ok()?
        .trim()
        .parse()
        .ok()
}

/// Sequence of the package in place.
fn read_pointer(base_dir: &Path) -> Option<u64> {
    fs::read_to_string(base_dir.join("current"))
        .ok()?
        .trim()
        .strip_prefix("seq-")?
        .parse()
        .ok()
}

fn read_meta(base_dir: &Path, sequence: u64) -> Option<HotswapMeta> {
    let file = base_dir
        .join(format!("seq-{sequence}"))
        .join("hotswap-meta.json");
    serde_json::from_str(&fs::read_to_string(file).ok()?).ok()
}

/// Runs before the plugin looks at its directory: remembers a package that never
/// reported a first render, puts the newest finished download in place, and
/// removes the others, along with everything that is not `genuine`.
fn prepare(base_dir: &Path, genuine: impl Fn(u64) -> bool) {
    let pointer = base_dir.join("current");
    let current = read_pointer(base_dir)
        .filter(|sequence| genuine(*sequence))
        .and_then(|sequence| read_meta(base_dir, sequence));

    if let Some(meta) = &current {
        if meta.trial_started && !meta.confirmed {
            let _ = fs::write(base_dir.join(FAILED_FILE), meta.sequence.to_string());
        }
    }

    let (packages, foreign): (Vec<u64>, Vec<u64>) = fs::read_dir(base_dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|entry| {
            entry
                .file_name()
                .to_str()?
                .strip_prefix("seq-")?
                .parse()
                .ok()
        })
        .partition(|sequence| genuine(*sequence));
    for sequence in foreign {
        let _ = fs::remove_dir_all(base_dir.join(format!("seq-{sequence}")));
    }
    let packages: Vec<HotswapMeta> = packages
        .into_iter()
        .filter_map(|sequence| read_meta(base_dir, sequence))
        .collect();

    let current_sequence = current.map(|meta| meta.sequence);
    let next = packages
        .iter()
        .filter(|meta| !meta.trial_started && !meta.confirmed)
        .map(|meta| meta.sequence)
        .filter(|sequence| Some(*sequence) > current_sequence)
        .max();
    if let Some(sequence) = next {
        let temporary = base_dir.join("current.tmp");
        let written = fs::write(&temporary, format!("seq-{sequence}"))
            .and_then(|()| fs::rename(&temporary, &pointer));
        if written.is_err() {
            return;
        }
    }

    for meta in &packages {
        if Some(meta.sequence) != next.or(current_sequence) {
            let _ = fs::remove_dir_all(base_dir.join(format!("seq-{}", meta.sequence)));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn package(base_dir: &Path, sequence: u64, trial_started: bool, confirmed: bool) {
        let dir = base_dir.join(format!("seq-{sequence}"));
        fs::create_dir_all(&dir).unwrap();
        let meta = serde_json::json!({
            "version": sequence.to_string(),
            "sequence": sequence,
            "min_binary_version": "0.0.0",
            "confirmed": confirmed,
            "trial_started": trial_started,
        });
        fs::write(dir.join("hotswap-meta.json"), meta.to_string()).unwrap();
    }

    fn point_to(base_dir: &Path, sequence: u64) {
        fs::write(base_dir.join("current"), format!("seq-{sequence}")).unwrap();
    }

    fn current(base_dir: &Path) -> String {
        fs::read_to_string(base_dir.join("current")).unwrap()
    }

    #[test]
    fn puts_the_newest_download_in_place_and_removes_the_others() {
        let dir = tempfile::tempdir().unwrap();
        for (sequence, tried) in [(1, true), (2, true), (3, false), (4, false)] {
            package(dir.path(), sequence, tried, tried);
        }
        point_to(dir.path(), 2);

        prepare(dir.path(), |_| true);

        assert_eq!(current(dir.path()), "seq-4");
        for old in ["seq-1", "seq-2", "seq-3"] {
            assert!(!dir.path().join(old).exists());
        }
        assert_eq!(read_failed(dir.path()), None);
    }

    #[test]
    fn remembers_a_package_that_never_rendered() {
        let dir = tempfile::tempdir().unwrap();
        package(dir.path(), 2, true, false);
        point_to(dir.path(), 2);

        prepare(dir.path(), |_| true);

        assert_eq!(read_failed(dir.path()), Some(2));
        // Dropping it is the plugin's part.
        assert_eq!(current(dir.path()), "seq-2");
    }

    #[test]
    fn replaces_a_failed_package_with_a_newer_download() {
        let dir = tempfile::tempdir().unwrap();
        package(dir.path(), 2, true, false);
        package(dir.path(), 3, false, false);
        point_to(dir.path(), 2);

        prepare(dir.path(), |_| true);

        assert_eq!(current(dir.path()), "seq-3");
        assert_eq!(read_failed(dir.path()), Some(2));
    }

    #[test]
    fn a_second_instance_gets_no_lock() {
        let dir = tempfile::tempdir().unwrap();
        let first = lock_instance(dir.path());
        assert!(first.is_some());
        assert!(lock_instance(dir.path()).is_none());
        drop(first);
        assert!(lock_instance(dir.path()).is_some());
    }

    #[test]
    fn refuses_older_and_failed_packages() {
        assert!(!is_acceptable(9, 10, Some(12)));
        assert!(!is_acceptable(10, 10, Some(12)));
        assert!(is_acceptable(11, 10, Some(12)));
        assert!(!is_acceptable(12, 10, Some(12)));
    }

    #[test]
    fn removes_packages_that_are_not_genuine() {
        let dir = tempfile::tempdir().unwrap();
        package(dir.path(), 2, true, true);
        package(dir.path(), 9, false, false);
        point_to(dir.path(), 2);

        prepare(dir.path(), |sequence| sequence != 9);

        assert_eq!(current(dir.path()), "seq-2");
        assert!(!dir.path().join("seq-9").exists());
    }

    #[test]
    fn has_a_key_of_its_own() {
        assert!(PublicKey::from_base64(PUBLIC_KEY).is_ok());
        let config: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let updater = config["plugins"]["updater"]["pubkey"].as_str().unwrap();
        let updater = String::from_utf8(STANDARD.decode(updater).unwrap()).unwrap();
        assert_ne!(updater.lines().last(), Some(PUBLIC_KEY));
    }

    const KEY: &str = "RWT33QDpwreNnW+8d37RUrj1zkGjyolOC4KHcZaTMLa2wHQvop/my6bM";
    const LIST: &str = r#"{"channel":"api-1","sequence":5,"files":{"index.html":"2RXvwS31xJtHhwqhzKhcubSQskWq8U7erB5af+hCQlM="}}"#;
    const LIST_SIGNATURE: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUlVUMzNRRHB3cmVOblU1Nkp4L1BldmRMbXQrUk9kV3d2WTlmcXllQ21rK3Z2TzdKc2I4RkFpRHl0aEtnbnVtWFZCUHAyeTVqR2RFQlFoeGxSL0JNendkYnh4MmJzNkdLcVFJPQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNzk4MDQyNjA2CWZpbGU6bGlzdC5qc29uCkc3WURWWEhCNjIvVkpKZlNoTjh3K2t6SGRiWE42bW15SnVMajFrdjNZOWZJZUxKWG03RU9zUFFCRWErQkQwQnBrZCsyUUI1UXRraVRCV1FFR294c0FnPT0K";

    fn write_signed(base_dir: &Path, sequence: u64, list: &str) {
        package(base_dir, sequence, false, false);
        let dir = base_dir.join(format!("seq-{sequence}"));
        fs::write(dir.join("ota-files.json"), list).unwrap();
        fs::write(dir.join("ota-files.json.sig"), LIST_SIGNATURE).unwrap();
        fs::write(dir.join("index.html"), "<p>signed</p>").unwrap();
    }

    fn packages(base_dir: &Path, channel: &str, embedded: u64) -> Packages {
        Packages {
            base_dir: base_dir.to_owned(),
            public_key: KEY.to_owned(),
            channel: channel.to_owned(),
            embedded,
        }
    }

    #[test]
    fn takes_only_the_signed_channel_and_sequence() {
        let dir = tempfile::tempdir().unwrap();
        write_signed(dir.path(), 5, LIST);
        assert!(packages(dir.path(), "api-1", 4).file_list(5).is_some());
        assert!(packages(dir.path(), "api-2", 4).file_list(5).is_none());
        assert!(packages(dir.path(), "api-1", 5).file_list(5).is_none());

        // An old package under a higher number, and a changed list.
        write_signed(dir.path(), 99, LIST);
        assert!(packages(dir.path(), "api-1", 4).file_list(99).is_none());
        write_signed(dir.path(), 6, &LIST.replace(":5,", ":6,"));
        assert!(packages(dir.path(), "api-1", 4).file_list(6).is_none());
    }

    struct Fixed(HashMap<&'static str, &'static str>, Option<PathBuf>);

    impl Assets<Wry> for Fixed {
        fn get(&self, key: &AssetKey) -> Option<Cow<'_, [u8]>> {
            let path = key.as_ref().trim_start_matches('/');
            let on_disk = self
                .1
                .as_ref()
                .and_then(|dir| fs::read(dir.join(path)).ok());
            on_disk
                .map(Cow::Owned)
                .or_else(|| self.0.get(path).map(|text| Cow::Borrowed(text.as_bytes())))
        }

        fn iter(&self) -> Box<AssetsIter<'_>> {
            Box::new(std::iter::empty())
        }

        fn csp_hashes(&self, _: &AssetKey) -> Box<dyn Iterator<Item = CspHash<'_>> + '_> {
            Box::new(std::iter::empty())
        }
    }

    #[test]
    fn serves_the_embedded_file_when_the_one_on_disk_was_changed_or_added() {
        let dir = tempfile::tempdir().unwrap();
        write_signed(dir.path(), 5, LIST);
        point_to(dir.path(), 5);
        let package_dir = dir.path().join("seq-5");
        let embedded = || HashMap::from([("index.html", "embedded"), ("a.js", "embedded")]);
        let assets = SignedAssets {
            hotswap: Box::new(Fixed(embedded(), Some(package_dir.clone()))),
            embedded: Arc::new(Fixed(embedded(), None)),
            packages: packages(dir.path(), "api-1", 4),
            active: Mutex::new(None),
        };
        let served = |path: &str| {
            String::from_utf8(assets.get(&AssetKey::from(path)).unwrap().into_owned()).unwrap()
        };

        assert_eq!(served("index.html"), "<p>signed</p>");
        fs::write(package_dir.join("a.js"), "added").unwrap();
        assert_eq!(served("a.js"), "embedded");
        fs::write(package_dir.join("index.html"), "changed").unwrap();
        assert_eq!(served("index.html"), "embedded");
    }
}
