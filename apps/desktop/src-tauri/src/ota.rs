//! Frontend updates without a new app version ("OTA").
//!
//! Every web deploy carries a signed copy of the desktop frontend
//! (`apps/web/scripts/pack-desktop-ota.mjs`). `tauri-plugin-hotswap` downloads it, checks the
//! signature and serves it in place of the embedded files. What is not in the
//! package (Python) still comes from the app itself.
//!
//! The plugin leaves four things open, which are settled here:
//! - A download is only put in place on "Neu laden" or at the next start, never
//!   under a running page: its lazy chunks have other names in the new package.
//! - The plugin does not know how old the embedded frontend is. A package that is
//!   older than it is refused, or a fresh install would step back.
//! - A package that did not start is dropped for the embedded frontend and not
//!   downloaded again.
//! - A second instance (on Windows and Linux every login callback starts one) must
//!   not touch the files: it would count as the failed first start of an update.

use std::fs::{self, File};
use std::path::Path;
use std::time::Duration;

use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Deserialize;
use tauri::{Builder, Context, Wry};
use tauri_plugin_hotswap::{
    CheckContext, HotswapBuilder, HotswapManifest, HotswapMeta, HotswapResolver, HttpResolver,
    RollbackPolicyKind,
};

const ENDPOINT: &str = "https://gruenerator.eu/desktop-ota/{{channel}}/latest.json";

/// Commit time of the frontend inside this app, set by the release workflow.
/// Local builds have none and never replace their own frontend.
const EMBEDDED_SEQUENCE: Option<&str> = option_env!("GRUENERATOR_OTA_SEQUENCE");

const FAILED_FILE: &str = "failed-sequence";

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Compat {
    native_api: u32,
}

/// Held for as long as the app runs.
struct InstanceLock(#[allow(dead_code)] File);

pub fn install(builder: Builder<Wry>, context: Context<Wry>) -> (Builder<Wry>, Context<Wry>) {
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
    prepare(&base_dir);

    let compat: Compat = serde_json::from_str(include_str!("../../../web/desktop-ota/compat.json"))
        .expect("apps/web/desktop-ota/compat.json is not valid");
    let resolver = NewerOnly {
        http: HttpResolver::new(ENDPOINT),
        embedded,
        failed: read_failed(&base_dir),
    };
    let (plugin, context) = HotswapBuilder::new(updater_public_key(&context))
        .resolver(resolver)
        .rollback_policy(RollbackPolicyKind::EmbeddedOnly)
        .channel(format!("api-{}", compat.native_api))
        .build(context)
        .expect("invalid OTA configuration");

    (builder.plugin(plugin).manage(InstanceLock(lock)), context)
}

/// The key of the app updater, which signs both kinds of update. The updater
/// takes the whole key file in base64, the plugin only its last line.
fn updater_public_key(context: &Context<Wry>) -> String {
    context.config().plugins.0["updater"]["pubkey"]
        .as_str()
        .and_then(|encoded| STANDARD.decode(encoded).ok())
        .and_then(|bytes| String::from_utf8(bytes).ok())
        .and_then(|file| file.lines().last().map(str::to_owned))
        .expect("plugins.updater.pubkey is not a minisign key")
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

fn read_meta(base_dir: &Path, sequence: u64) -> Option<HotswapMeta> {
    let file = base_dir
        .join(format!("seq-{sequence}"))
        .join("hotswap-meta.json");
    serde_json::from_str(&fs::read_to_string(file).ok()?).ok()
}

/// Runs before the plugin looks at its directory: remembers a package that never
/// reported a first render, puts the newest finished download in place, and
/// removes the others.
fn prepare(base_dir: &Path) {
    let pointer = base_dir.join("current");
    let current = fs::read_to_string(&pointer)
        .ok()
        .and_then(|name| name.trim().strip_prefix("seq-")?.parse::<u64>().ok())
        .and_then(|sequence| read_meta(base_dir, sequence));

    if let Some(meta) = &current {
        if meta.trial_started && !meta.confirmed {
            let _ = fs::write(base_dir.join(FAILED_FILE), meta.sequence.to_string());
        }
    }

    let packages: Vec<HotswapMeta> = fs::read_dir(base_dir)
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

        prepare(dir.path());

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

        prepare(dir.path());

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

        prepare(dir.path());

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
}
