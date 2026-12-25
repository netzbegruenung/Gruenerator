//! The signed-in session (`auth.json`) and the login in progress, both in the app's
//! data folder. The page passes contents only, never a path.
//!
//! A login runs in the system browser and comes back through `gruenerator://auth/callback`.
//! The callback counts only while a login started here is open, and its code can only be
//! redeemed together with the verifier kept here (PKCE). The open login is a file because
//! the app may be reloaded or restarted before the browser returns.

use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use tauri::{Emitter, Manager};
use url::Url;

/// File name and keys as `tauri-plugin-store` wrote them up to version 1.3.0-beta.5.
const SESSION_FILE: &str = "auth.json";
const PENDING_FILE: &str = "pending-login.json";
/// Longer than the server keeps its half of a login (5 minutes).
const PENDING_SECONDS: u64 = 10 * 60;

#[derive(Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Session {
    access_token: Value,
    user: Value,
    /// Milliseconds since the epoch.
    token_expiry: Value,
}

#[derive(Serialize, Deserialize)]
struct PendingLogin {
    verifier: String,
    started_at: u64,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct LoginCallback {
    code: Option<String>,
    error: Option<String>,
    verifier: String,
}

/// The callback the page has not picked up yet: it can arrive before the page listens.
#[derive(Default)]
pub struct ReceivedCallback(Mutex<Option<LoginCallback>>);

/// Missing and unreadable files both mean "nothing stored".
fn read<T: DeserializeOwned>(path: &Path) -> Option<T> {
    serde_json::from_slice(&fs::read(path).ok()?).ok()
}

/// The account signed in on this device.
pub(crate) fn user_id(dir: &Path) -> Option<String> {
    let session: Session = read(&dir.join(SESSION_FILE))?;
    session.user.get("id")?.as_str().map(str::to_owned)
}

/// Replaces the file in one step, readable by the person only.
fn write(path: &Path, value: &impl Serialize) -> io::Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let temporary = path.with_extension("tmp");
    let _ = fs::remove_file(&temporary);
    let mut options = fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    options.open(&temporary)?.write_all(&serde_json::to_vec(value)?)?;
    fs::rename(&temporary, path)
}

/// The store plugin left the file readable for every account on the device.
fn restrict(path: &Path) {
    #[cfg(unix)]
    let _ = fs::set_permissions(path, std::os::unix::fs::PermissionsExt::from_mode(0o600));
    #[cfg(not(unix))]
    let _ = path;
}

fn remove(path: &Path) -> io::Result<()> {
    match fs::remove_file(path) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}

fn pending(dir: &Path, now: u64) -> Option<PendingLogin> {
    read::<PendingLogin>(&dir.join(PENDING_FILE))
        .filter(|login| now.saturating_sub(login.started_at) < PENDING_SECONDS)
}

/// Opens a login and returns its challenge. A second click continues the open login,
/// so either browser tab can finish it.
fn start_login(dir: &Path, now: u64) -> io::Result<String> {
    let verifier = pending(dir, now).map_or_else(
        || format!("{}{}", uuid::Uuid::new_v4().simple(), uuid::Uuid::new_v4().simple()),
        |login| login.verifier,
    );
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(&verifier));
    write(&dir.join(PENDING_FILE), &PendingLogin { verifier, started_at: now })?;
    Ok(challenge)
}

/// What a `gruenerator://` address means for the open login, if there is one.
fn match_callback(dir: &Path, now: u64, url: &Url) -> Option<LoginCallback> {
    if url.scheme() != "gruenerator" || url.host_str() != Some("auth") || url.path() != "/callback" {
        return None;
    }
    let verifier = pending(dir, now)?.verifier;
    let parameter = |name: &str| url.query_pairs().find(|(key, _)| key == name).map(|(_, value)| value.into_owned());
    Some(LoginCallback { code: parameter("code"), error: parameter("error"), verifier })
}

/// The login stays open until its session is stored: a callback that leads nowhere
/// must not spoil the real one.
fn save(dir: &Path, session: &Session) -> io::Result<()> {
    write(&dir.join(SESSION_FILE), session)?;
    remove(&dir.join(PENDING_FILE))
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |elapsed| elapsed.as_secs())
}

fn data_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path().app_data_dir().map_err(|e| e.to_string())
}

/// Hands a login callback to the page, or ignores it when no login is open.
pub fn receive_callback(app: &tauri::AppHandle, url: &Url) {
    let Ok(dir) = data_dir(app) else { return };
    let Some(callback) = match_callback(&dir, now(), url) else { return };
    *app.state::<ReceivedCallback>().0.lock().unwrap() = Some(callback);
    let _ = app.emit("login-callback", ());
}

// Not `async`: these run one after the other, so a logout cannot overtake a save.

#[tauri::command]
pub fn session_load(app: tauri::AppHandle) -> Result<Option<Session>, String> {
    let path = data_dir(&app)?.join(SESSION_FILE);
    restrict(&path);
    Ok(read(&path))
}

#[tauri::command]
pub fn session_save(app: tauri::AppHandle, session: Session) -> Result<(), String> {
    save(&data_dir(&app)?, &session).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn session_clear(app: tauri::AppHandle) -> Result<(), String> {
    remove(&data_dir(&app)?.join(SESSION_FILE)).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn login_start(app: tauri::AppHandle) -> Result<String, String> {
    start_login(&data_dir(&app)?, now()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn login_take_callback(received: tauri::State<'_, ReceivedCallback>) -> Option<LoginCallback> {
    received.0.lock().unwrap().take()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    struct Dir(PathBuf);

    impl Dir {
        fn new() -> Self {
            Self(std::env::temp_dir().join(format!("gruenerator-session-{}", uuid::Uuid::new_v4())))
        }
    }

    impl Drop for Dir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn url(text: &str) -> Url {
        Url::parse(text).unwrap()
    }

    fn session(token: &str) -> Session {
        Session { access_token: json!(token), user: json!({ "id": "u1" }), token_expiry: json!(1_900_000_000_000_u64) }
    }

    #[test]
    fn reads_what_the_store_plugin_wrote() {
        let dir = Dir::new();
        fs::create_dir_all(&dir.0).unwrap();
        let path = dir.0.join(SESSION_FILE);
        fs::write(
            &path,
            "{\n  \"access_token\": \"t\",\n  \"refresh_token\": \"old\",\n  \"token_expiry\": 1900000000000,\n  \"user\": {\n    \"id\": \"u1\"\n  }\n}",
        )
        .unwrap();
        restrict(&path);
        assert_eq!(read(&path), Some(session("t")));

        fs::write(&path, "broken").unwrap();
        assert_eq!(read::<Session>(&path), None);
    }

    #[test]
    fn saves_and_clears_the_session() {
        let dir = Dir::new();
        let path = dir.0.join(SESSION_FILE);
        save(&dir.0, &session("a")).unwrap();
        save(&dir.0, &session("b")).unwrap();
        assert_eq!(read(&path), Some(session("b")));
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(fs::metadata(&path).unwrap().permissions().mode() & 0o777, 0o600);
        }
        remove(&path).unwrap();
        remove(&path).unwrap();
        assert_eq!(read::<Session>(&path), None);
    }

    #[test]
    fn knows_who_is_signed_in() {
        let dir = Dir::new();
        assert_eq!(user_id(&dir.0), None);
        save(&dir.0, &session("t")).unwrap();
        assert_eq!(user_id(&dir.0).as_deref(), Some("u1"));
    }

    #[test]
    fn the_challenge_belongs_to_the_verifier() {
        let dir = Dir::new();
        let challenge = start_login(&dir.0, 100).unwrap();
        let callback = match_callback(&dir.0, 110, &url("gruenerator://auth/callback?code=a.b%2Bc")).unwrap();
        assert_eq!(callback.code.as_deref(), Some("a.b+c"));
        assert_eq!(callback.verifier.len(), 64);
        assert_eq!(URL_SAFE_NO_PAD.encode(Sha256::digest(&callback.verifier)), challenge);
        // The example of RFC 7636, appendix B.
        assert_eq!(
            URL_SAFE_NO_PAD.encode(Sha256::digest("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")),
            "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
        );
    }

    #[test]
    fn a_callback_needs_an_open_login() {
        let dir = Dir::new();
        let callback = url("gruenerator://auth/callback?code=x");
        assert_eq!(match_callback(&dir.0, 100, &callback), None);

        start_login(&dir.0, 100).unwrap();
        assert_eq!(match_callback(&dir.0, 100, &url("gruenerator://auth/callbackx?code=x")), None);
        assert_eq!(match_callback(&dir.0, 100, &url("gruenerator://other/callback?code=x")), None);
        assert_eq!(match_callback(&dir.0, 100 + PENDING_SECONDS, &callback), None);

        // A failed attempt leaves the login open, a stored session closes it.
        let failed = match_callback(&dir.0, 101, &url("gruenerator://auth/callback?error=no_session")).unwrap();
        assert_eq!((failed.code, failed.error.as_deref()), (None, Some("no_session")));
        assert!(match_callback(&dir.0, 102, &callback).is_some());
        save(&dir.0, &session("t")).unwrap();
        assert_eq!(match_callback(&dir.0, 103, &callback), None);
    }

    #[test]
    fn a_second_click_continues_the_open_login() {
        let dir = Dir::new();
        let first = start_login(&dir.0, 100).unwrap();
        assert_eq!(start_login(&dir.0, 200).unwrap(), first);
        assert_ne!(start_login(&dir.0, 200 + PENDING_SECONDS).unwrap(), first);
    }
}
