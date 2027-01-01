//! „Computer bedienen“: Der Chat liest und bedient einen eigenen Tab im Chrome
//! der Person. Hier liegt die Entscheidung, was davon ausgeführt wird; der Server
//! und das Modell gelten als nicht vertrauenswürdig, der Seiteninhalt erst recht.
//!
//! - Jede neue Website bestätigt die Person in einem nativen Dialog, bevor Chrome sie anfragt.
//! - Eine Adresse mit Parametern, die der Chat selbst nennt, bestätigt sie auch auf freigegebenen Websites.
//! - Einem Link folgt die App selbst, alles andere Anklickbare bestätigt die Person.
//! - Ein Schritt mit bekannter Kennung läuft kein zweites Mal.
//! - Stoppen beendet auch einen Schritt, der gerade läuft.

use std::collections::{HashMap, HashSet};
use std::future::Future;
use std::path::PathBuf;
use std::pin::Pin;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use serde::Deserialize;
use serde_json::{json, Value};
use tauri::Manager;
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use tokio::sync::{oneshot, watch, Mutex};
use tokio::time::Instant;
use url::Url;

use crate::chrome::{is_clickable, web_origin, ChromeTab, Document, Element};

// Gleich den Grenzen in packages/contracts/src/schemas/computerUse.ts.
const MAX_CALLS: usize = 12;
const MAX_RUN_TIME: Duration = Duration::from_secs(10 * 60);
const MAX_ELEMENTS: usize = 50;
const MAX_TEXT_BYTES: usize = 8 * 1024;

#[derive(Debug, Deserialize)]
#[serde(tag = "action", rename_all = "lowercase")]
enum Action {
    Observe,
    Scroll,
    Navigate {
        url: String,
    },
    Click {
        #[serde(rename = "snapshotId")]
        snapshot_id: String,
        #[serde(rename = "ref")]
        reference: String,
    },
}

/// Fragt die Person. `true` nur bei ausdrücklicher Zustimmung.
type Ask = Box<dyn Fn(Question) -> Pin<Box<dyn Future<Output = bool> + Send>> + Send + Sync>;

#[derive(Clone, Debug, PartialEq)]
enum Question {
    OpenSite { origin: String, url: String },
    OpenAddress { origin: String, url: String },
    Click { name: String, origin: String },
}

/// Warum ein Schritt nicht zu einer neuen Beobachtung geführt hat.
struct Refusal {
    status: &'static str,
    note: String,
}

fn refuse<T>(status: &'static str, note: impl Into<String>) -> Result<T, Refusal> {
    Err(Refusal { status, note: note.into() })
}

/// Fehler von Chrome vor einer Wirkung auf der Seite: der Auftrag ist zu Ende,
/// wenn der Tab weg ist, sonst darf das Modell es einmal neu versuchen.
impl From<String> for Refusal {
    fn from(note: String) -> Self {
        Self { status: "outcome_unknown", note }
    }
}

struct Snapshot {
    id: String,
    document: Document,
    elements: HashMap<String, Element>,
    /// Letztes ausgegebenes Element: hier liest `scroll` weiter.
    last: Option<i64>,
}

#[derive(Default)]
struct Progress {
    calls: usize,
    snapshots: usize,
    snapshot: Option<Snapshot>,
    /// Adressen mit Parametern, die die Person gesehen und freigegeben hat.
    addresses: HashSet<String>,
    /// Abgelehnte Websites und Adressen.
    refused: HashSet<String>,
    refused_clicks: HashSet<(String, i64)>,
    done: HashMap<String, (Value, Value)>,
}

struct Run {
    id: String,
    tab: ChromeTab,
    ask: Ask,
    deadline: Instant,
    stopped: watch::Sender<bool>,
    /// Der laufende Schritt hat die Seite womöglich schon verändert.
    touched: AtomicBool,
    progress: Mutex<Progress>,
}

impl Run {
    fn new(tab: ChromeTab, ask: Ask) -> Self {
        Self {
            id: uuid::Uuid::new_v4().to_string(),
            tab,
            ask,
            deadline: Instant::now() + MAX_RUN_TIME,
            stopped: watch::channel(false).0,
            touched: AtomicBool::new(false),
            progress: Mutex::default(),
        }
    }

    async fn step(&self, call_id: &str, action: Value) -> Value {
        let mut stopped = self.stopped.subscribe();
        let interrupted = |note: &str| match self.touched.load(Ordering::SeqCst) {
            true => ("outcome_unknown", note.to_string()),
            false => ("cancelled", note.to_string()),
        };
        // Der Stopp steht zuerst: er gewinnt gegen einen Schritt, der gleichzeitig weiterkommt.
        let (status, note) = tokio::select! {
            biased;
            _ = stopped.wait_for(|s| *s) => interrupted("Der Auftrag wurde gestoppt."),
            _ = tokio::time::sleep_until(self.deadline) => interrupted("Die Zeit für diesen Auftrag ist abgelaufen."),
            result = self.step_once(call_id, action) => return result,
        };
        result(status, &note)
    }

    async fn step_once(&self, call_id: &str, action: Value) -> Value {
        let mut progress = self.progress.lock().await;
        if let Some((known, outcome)) = progress.done.get(call_id) {
            return match *known == action {
                true => outcome.clone(),
                false => result("denied", "Diese Schrittkennung gehört zu einer anderen Aktion."),
            };
        }
        if progress.calls >= MAX_CALLS {
            return result("cancelled", "Die Schritte für diesen Auftrag sind aufgebraucht.");
        }
        progress.calls += 1;
        self.touched.store(false, Ordering::SeqCst);

        let outcome = match self.perform(&mut progress, &action).await {
            Ok(observation) => observation,
            Err(refusal) => result(refusal.status, &refusal.note),
        };
        progress.done.insert(call_id.to_string(), (action, outcome.clone()));
        outcome
    }

    async fn perform(&self, progress: &mut Progress, action: &Value) -> Result<Value, Refusal> {
        let action = Action::deserialize(action)
            .or_else(|_| refuse("denied", "Diese Aktion gibt es hier nicht. Möglich sind observe, scroll, navigate und click."))?;
        let mut after = None;
        match action {
            Action::Observe => {}
            Action::Scroll => {
                after = progress.snapshot.as_ref().and_then(|s| s.last);
                if let Some(element) = after {
                    let _ = self.tab.scroll_to(element).await;
                }
            }
            Action::Navigate { url } => {
                self.allow_address(progress, &url).await?;
                self.go_to(progress, &url).await?
            }
            Action::Click { snapshot_id, reference } => self.click(progress, &snapshot_id, &reference).await?,
        }
        self.read(progress, after).await
    }

    async fn go_to(&self, progress: &mut Progress, url: &str) -> Result<(), Refusal> {
        self.allow_site(progress, url).await?;
        self.touched.store(true, Ordering::SeqCst);
        Ok(self.tab.navigate(url).await?)
    }

    /// Gibt eine Website für diesen Auftrag frei, bei der ersten Begegnung durch die Person.
    async fn allow_site(&self, progress: &mut Progress, url: &str) -> Result<(), Refusal> {
        let Some(origin) = web_origin(url) else {
            return refuse("denied", "Nur Webseiten mit http oder https lassen sich öffnen.");
        };
        if self.tab.allows(&origin) {
            return Ok(());
        }
        let question = Question::OpenSite { origin: origin.clone(), url: url.to_string() };
        if !progress.refused.contains(&origin) && (self.ask)(question).await {
            self.tab.allow(origin);
            return Ok(());
        }
        let note = format!("Die Person hat {origin} für diesen Auftrag nicht freigegeben.");
        progress.refused.insert(origin);
        refuse("denied", note)
    }

    /// Eine Adresse, die der Chat nennt, kann in ihren Parametern Angaben an die Website übertragen.
    /// Auch auf einer freigegebenen Website sieht die Person sie deshalb vorher.
    async fn allow_address(&self, progress: &mut Progress, url: &str) -> Result<(), Refusal> {
        let new_site = web_origin(url).is_none_or(|origin| !self.tab.allows(&origin));
        if new_site {
            self.allow_site(progress, url).await?;
        }
        let Some(address) = carries_data(url) else { return Ok(()) };
        if progress.addresses.contains(&address) {
            return Ok(());
        }
        let question =
            Question::OpenAddress { origin: web_origin(url).unwrap_or_default(), url: address.clone() };
        // Wer die Website gerade freigegeben hat, hat die Adresse im selben Dialog gesehen.
        if new_site || (!progress.refused.contains(&address) && (self.ask)(question).await) {
            progress.addresses.insert(address);
            return Ok(());
        }
        progress.refused.insert(address);
        refuse("denied", "Die Person hat diese Adresse nicht freigegeben.")
    }

    /// Hat Chrome auf dem Weg eine Website angehalten, entscheidet jetzt die Person darüber.
    async fn follow_blocked(&self, progress: &mut Progress) -> Result<bool, Refusal> {
        let Some(blocked) = self.tab.take_blocked() else { return Ok(false) };
        self.allow_site(progress, &blocked.url).await?;
        // Ein abgesendetes Formular lässt sich nicht als einfacher Aufruf nachholen.
        if blocked.method != "GET" {
            return refuse("stale_target", "Die Website ist jetzt freigegeben. Lies die Seite mit observe neu und wiederhole den Schritt.");
        }
        self.tab.navigate(&blocked.url).await?;
        Ok(true)
    }

    async fn click(&self, progress: &mut Progress, snapshot_id: &str, reference: &str) -> Result<(), Refusal> {
        let stale = || refuse("stale_target", "Die Seite hat sich geändert. Lies sie mit observe neu.");
        let (document, element) = match progress.snapshot.as_ref().filter(|s| s.id == snapshot_id) {
            Some(s) => match s.elements.get(reference) {
                Some(element) => (s.document.clone(), element.clone()),
                None => return stale(),
            },
            None => return stale(),
        };
        if !is_clickable(&element.role) {
            return refuse("denied", "Dieses Element ist nur zum Lesen da.");
        }
        if !self.still_there(&document, &element).await? {
            return stale();
        }
        if let Some(href) = element.href.as_deref().filter(|href| leads_elsewhere(&document.url, href)) {
            return self.go_to(progress, href).await;
        }

        let refused = (document.loader_id.clone(), element.backend_id);
        let question = Question::Click {
            name: element.name.clone(),
            origin: web_origin(&document.url).unwrap_or_default(),
        };
        if progress.refused_clicks.contains(&refused) || !(self.ask)(question).await {
            progress.refused_clicks.insert(refused);
            return refuse("denied", "Die Person hat diesen Klick abgelehnt.");
        }
        // Während der Rückfrage kann sich die Seite geändert haben.
        if !self.still_there(&document, &element).await? {
            return stale();
        }
        self.touched.store(true, Ordering::SeqCst);
        Ok(self.tab.click(&element).await?)
    }

    async fn still_there(&self, document: &Document, element: &Element) -> Result<bool, Refusal> {
        Ok(self.tab.document().await?.loader_id == document.loader_id && self.tab.is_unchanged(element).await)
    }

    async fn read(&self, progress: &mut Progress, after: Option<i64>) -> Result<Value, Refusal> {
        // Eine Anmeldung kann über mehrere Websites führen, jede davon hält einmal an.
        for _ in 0..6 {
            self.tab.settle().await?;
            if self.follow_blocked(progress).await? {
                continue;
            }
            let document = self.tab.document().await?;
            if document.url == "about:blank" {
                return refuse("stale_target", "Der Tab ist noch leer. Öffne zuerst mit navigate eine Seite.");
            }
            // Zweite Prüfung nach der in `chrome.rs`: gelesen wird nur, was freigegeben ist.
            self.allow_site(progress, &document.url).await?;
            let elements = self.tab.elements().await?;
            // Hat die Seite beim Lesen gewechselt, gehört der Inhalt zu keiner geprüften Adresse.
            if self.tab.document().await? != document {
                continue;
            }
            return Ok(progress.observe(document, elements, after));
        }
        refuse("outcome_unknown", "Die Seite lädt immer wieder neu und ließ sich nicht lesen.")
    }
}

impl Progress {
    /// Macht aus der Seite die begrenzte Beobachtung, die das Gerät verlässt.
    fn observe(&mut self, document: Document, elements: Vec<Element>, after: Option<i64>) -> Value {
        let start = after.and_then(|id| elements.iter().position(|e| e.backend_id == id)).map_or(0, |i| i + 1);
        let mut bytes = 0;
        let page: Vec<Element> = elements[start..]
            .iter()
            .take(MAX_ELEMENTS)
            .take_while(|e| {
                bytes += e.name.len();
                bytes <= MAX_TEXT_BYTES
            })
            .cloned()
            .collect();
        let left = elements.len() - start - page.len();

        self.snapshots += 1;
        let id = format!("s{}", self.snapshots);
        let site = web_origin(&document.url).unwrap_or_default();
        let note = match (page.is_empty(), left) {
            (true, _) => format!("{site}: hier steht nichts weiter."),
            (false, 0) => format!("{site}: Ende der Seite."),
            (false, left) => format!("{site}: {left} weitere Elemente, scroll liest weiter."),
        };
        let last = page.last().map(|e| e.backend_id).or(after);
        let listed: Vec<(String, Element)> =
            page.into_iter().enumerate().map(|(i, e)| (format!("e{}", i + 1), e)).collect();
        let observation = json!({
            "status": "observed",
            "snapshotId": id,
            "elements": listed.iter().map(|(r, e)| json!({ "ref": r, "role": e.role, "text": e.name })).collect::<Vec<_>>(),
            "note": note,
        });
        self.snapshot = Some(Snapshot { id, document, elements: listed.into_iter().collect(), last });
        observation
    }
}

fn result(status: &str, note: &str) -> Value {
    json!({ "status": status, "note": note })
}

/// Die Adresse ohne Sprungmarke, wenn sie neben dem Pfad etwas mitschickt.
fn carries_data(url: &str) -> Option<String> {
    let mut url = Url::parse(url).ok()?;
    url.set_fragment(None);
    let extra = url.query().is_some() || !url.username().is_empty() || url.password().is_some();
    extra.then(|| url.to_string())
}

/// Fremder Text für einen Dialog: eine Zeile, ohne Zeichen, die unsichtbar sind oder die
/// Leserichtung drehen. Was nicht mehr passt, wird gezählt statt verschwiegen.
fn plain(text: &str, max: usize) -> String {
    let hidden = |c: char| {
        matches!(c, '\u{ad}' | '\u{61c}' | '\u{180e}' | '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}'
            | '\u{2060}'..='\u{206f}' | '\u{feff}' | '\u{fff9}'..='\u{fffb}' | '\u{e0000}'..='\u{e007f}')
    };
    let line: String = text.chars().filter(|c| !hidden(*c)).map(|c| if c.is_control() { ' ' } else { c }).collect();
    let line = line.split_whitespace().collect::<Vec<_>>().join(" ");
    match line.chars().count().saturating_sub(max) {
        0 => line,
        more => format!("{} … (und {more} weitere Zeichen)", line.chars().take(max).collect::<String>()),
    }
}

/// So zeigt ein Dialog eine Adresse: in der Form, in der Chrome sie aufruft.
fn shown(url: &str) -> String {
    plain(Url::parse(url).map(String::from).as_deref().unwrap_or(url), 300)
}

/// Führt der Link auf eine andere Seite? Sprungmarken und `javascript:` tun es
/// nicht: was sie auslösen, weiß nur die Seite, also gelten sie als Klick.
fn leads_elsewhere(current: &str, href: &str) -> bool {
    let (Ok(mut current), Ok(mut href)) = (Url::parse(current), Url::parse(href)) else { return false };
    current.set_fragment(None);
    href.set_fragment(None);
    matches!(href.scheme(), "http" | "https") && current != href
}

// ── Tauri ────────────────────────────────────────────────────────────────────

/// Der eine laufende Auftrag auf diesem Gerät.
#[derive(Default)]
pub struct ComputerUseState(std::sync::Mutex<Option<Arc<Run>>>);

impl ComputerUseState {
    fn current(&self, run_id: &str) -> Option<Arc<Run>> {
        self.0.lock().unwrap().as_ref().filter(|r| r.id == run_id).cloned()
    }

    fn replace(&self, run: Option<Arc<Run>>) {
        if let Some(old) = std::mem::replace(&mut *self.0.lock().unwrap(), run) {
            old.stopped.send_replace(true);
        }
    }

    fn stop(&self, run_id: &str) {
        if self.current(run_id).is_some() {
            self.replace(None);
        }
    }
}

/// Nur das Hauptfenster darf etwas davon auslösen.
pub(crate) fn only_main(window: &tauri::WebviewWindow) -> Result<(), String> {
    match window.label() {
        "main" => Ok(()),
        _ => Err("Nur im Hauptfenster verfügbar.".into()),
    }
}

fn chrome_profile_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    #[cfg(debug_assertions)]
    if let Ok(dir) = std::env::var("GRUENERATOR_CHROME_PROFILE_DIR") {
        return Ok(dir.into());
    }
    let paths = app.path();
    #[cfg(target_os = "macos")]
    let dir = paths.data_dir().map(|d| d.join("Google/Chrome"));
    #[cfg(target_os = "windows")]
    let dir = paths.local_data_dir().map(|d| d.join("Google/Chrome/User Data"));
    #[cfg(target_os = "linux")]
    let dir = paths.config_dir().map(|d| d.join("google-chrome"));
    dir.map_err(|e| e.to_string())
}

fn ask_in_dialog(window: tauri::WebviewWindow) -> Ask {
    Box::new(move |question| {
        let (title, text, yes) = match question {
            Question::OpenSite { origin, url } => (
                "Website freigeben?",
                format!("Der Chat möchte {origin} in deinem Chrome öffnen und lesen, mit deinen Anmeldungen dort.\n\n{}\n\nGelesener Text geht zur Verarbeitung an den Grünerator.", shown(&url)),
                "Freigeben",
            ),
            Question::OpenAddress { origin, url } => (
                "Adresse öffnen?",
                format!("Der Chat möchte auf {origin} diese Adresse öffnen:\n\n{}\n\nWas darin steht, geht an die Website.", shown(&url)),
                "Öffnen",
            ),
            Question::Click { name, origin } => (
                "Klick erlauben?",
                format!("Der Chat möchte auf {origin} dieses Element anklicken:\n\n„{}“\n\nDas kann etwas absenden oder ändern.", plain(&name, 240)),
                "Anklicken",
            ),
        };
        let (reply, answer) = oneshot::channel();
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        window
            .dialog()
            .message(text)
            .title(title)
            .kind(MessageDialogKind::Warning)
            .buttons(MessageDialogButtons::OkCancelCustom(yes.into(), "Ablehnen".into()))
            .parent(&window)
            .show(move |approved| {
                let _ = reply.send(approved);
            });
        let open = OpenDialog(Some(window.clone()));
        Box::pin(async move {
            let approved = answer.await.unwrap_or(false);
            open.answered();
            approved
        })
    })
}

/// Nimmt eine offene Rückfrage vom Bildschirm, wenn der Auftrag endet, bevor jemand antwortet.
/// Nur macOS: Unter Windows und Linux gibt das Dialog-Plugin keinen Weg dafür her, dort bleibt
/// der Dialog stehen, seine Antwort läuft ins Leere.
struct OpenDialog(Option<tauri::WebviewWindow>);

impl OpenDialog {
    fn answered(mut self) {
        self.0 = None;
    }
}

#[cfg(target_os = "macos")]
impl Drop for OpenDialog {
    fn drop(&mut self) {
        use objc2::{runtime::NSObjectProtocol, ClassType};
        use objc2_app_kit::{NSSavePanel, NSWindow};

        let Some(window) = self.0.take() else { return };
        let _ = window.clone().run_on_main_thread(move || {
            let Ok(handle) = window.ns_window() else { return };
            // SAFETY: Tauri liefert den NSWindow-Zeiger des lebenden Fensters, wir sind im Main-Thread.
            let window = unsafe { &*handle.cast::<NSWindow>() };
            // Die eigene Rückfrage ist das jüngste Blatt. Einen Dateidialog fasst das nie an.
            if let Some(sheet) = window.sheets().lastObject() {
                if !sheet.isKindOfClass(NSSavePanel::class()) {
                    window.endSheet(&sheet);
                }
            }
        });
    }
}

/// Öffnet einen eigenen Tab im laufenden Chrome und beendet einen früheren Auftrag.
#[tauri::command]
pub async fn computer_use_start(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, ComputerUseState>,
) -> Result<String, String> {
    only_main(&window)?;
    state.replace(None);
    let app = window.app_handle().clone();
    let tab = ChromeTab::open(&chrome_profile_dir(&app)?).await?;
    let run = Arc::new(Run::new(tab, ask_in_dialog(window)));
    let id = run.id.clone();
    state.replace(Some(run));
    // Danach ist auch die Verbindung zu Chrome zu, nicht nur der nächste Schritt gesperrt.
    let expired = id.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(MAX_RUN_TIME).await;
        app.state::<ComputerUseState>().stop(&expired);
    });
    Ok(id)
}

#[tauri::command]
pub async fn computer_use_action(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, ComputerUseState>,
    run_id: String,
    tool_call_id: String,
    action: Value,
) -> Result<Value, String> {
    only_main(&window)?;
    match state.current(&run_id) {
        Some(run) => Ok(run.step(&tool_call_id, action).await),
        None => Ok(result("cancelled", "Dieser Auftrag ist beendet.")),
    }
}

#[tauri::command]
pub fn computer_use_stop(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, ComputerUseState>,
    run_id: String,
) -> Result<(), String> {
    only_main(&window)?;
    state.stop(&run_id);
    Ok(())
}

#[cfg(test)]
mod tests;
