//! Verbindung zum laufenden Chrome der Person über das Chrome DevTools Protocol.
//!
//! Chrome (ab 144) öffnet den Zugang erst, wenn die Person ihn unter
//! `chrome://inspect/#remote-debugging` einschaltet, und fragt bei jeder neuen
//! Verbindung selbst nach. Den Port legt Chrome in `DevToolsActivePort` ab.
//!
//! Die App öffnet einen eigenen Tab und spricht nur mit diesem. Was hier an
//! Protokollbefehlen steht, ist alles, was der Chat auslösen kann.
//!
//! Chrome legt der App jeden Seitenaufruf des Tabs vor, auch jede Weiterleitung.
//! Eine Website, die nicht freigegeben ist, wird gar nicht erst angefragt.

use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tokio::sync::{mpsc, oneshot};
use tokio_tungstenite::tungstenite::{protocol::WebSocketConfig, Message};
use url::Url;

const CALL_TIMEOUT: Duration = Duration::from_secs(15);
/// Die Person muss die Nachfrage in Chrome erst sehen und bestätigen.
const CONSENT_TIMEOUT: Duration = Duration::from_secs(60);
const SETTLE_POLL: Duration = Duration::from_millis(350);
const SETTLE_POLLS: usize = 20;
const MAX_NAME_CHARS: usize = 240;

const NOT_ENABLED: &str = "Chrome ist noch nicht freigegeben. Öffne in Chrome die Adresse chrome://inspect/#remote-debugging, erlaube dort das Remote-Debugging und versuche es noch einmal.";

type Pending = Arc<Mutex<HashMap<u64, oneshot::Sender<Result<Value, String>>>>>;

/// Ein Seitenaufruf, den die App angehalten hat.
#[derive(Clone, Debug, PartialEq)]
pub struct Blocked {
    pub url: String,
    pub method: String,
}

/// Welche Websites der Tab laden darf.
#[derive(Default)]
struct Gate {
    /// Der Hauptrahmen des Tabs trägt dieselbe Kennung wie der Tab. Eingebettete Rahmen laufen durch.
    tab: String,
    allowed: HashSet<String>,
    blocked: Option<Blocked>,
}

impl Gate {
    /// Die Antwort auf einen angehaltenen Aufruf. „Aborted“ lässt die bisherige Seite stehen.
    fn answer(&mut self, event: &Value) -> Option<Value> {
        if event["method"] != "Fetch.requestPaused" {
            return None;
        }
        let paused = &event["params"];
        let url = paused["request"]["url"].as_str().unwrap_or_default();
        let allowed = web_origin(url).is_some_and(|origin| self.allowed.contains(&origin));
        let (method, mut params) = if allowed || paused["frameId"] != self.tab.as_str() {
            ("Fetch.continueRequest", json!({}))
        } else {
            let method = paused["request"]["method"].as_str().unwrap_or_default();
            self.blocked = Some(Blocked { url: url.into(), method: method.into() });
            ("Fetch.failRequest", json!({ "errorReason": "Aborted" }))
        };
        params["requestId"] = paused["requestId"].clone();
        // Auf die Kennung 0 wartet niemand.
        Some(json!({ "id": 0, "sessionId": event["sessionId"], "method": method, "params": params }))
    }
}

struct Cdp {
    gate: Arc<Mutex<Gate>>,
    outgoing: mpsc::UnboundedSender<Message>,
    pending: Pending,
    next_id: AtomicU64,
    task: tokio::task::JoinHandle<()>,
}

impl Drop for Cdp {
    fn drop(&mut self) {
        self.task.abort();
    }
}

impl Cdp {
    async fn connect(url: &str) -> Result<Self, String> {
        // Der Seitenbaum einer großen Seite sprengt das Standardlimit von 16 MiB je Frame.
        let config = WebSocketConfig::default()
            .max_message_size(Some(128 << 20))
            .max_frame_size(Some(128 << 20));
        let connect = tokio_tungstenite::connect_async_with_config(url, Some(config), false);
        let (mut socket, _) = tokio::time::timeout(CONSENT_TIMEOUT, connect)
            .await
            .map_err(|_| "Chrome hat die Verbindung nicht bestätigt. Erlaube sie im Dialog, den Chrome zeigt.")?
            .map_err(|e| match e {
                tokio_tungstenite::tungstenite::Error::Io(_) => NOT_ENABLED.to_string(),
                _ => "Chrome hat die Verbindung abgelehnt.".to_string(),
            })?;

        let (outgoing, mut queue) = mpsc::unbounded_channel::<Message>();
        let pending: Pending = Arc::default();
        let waiting = pending.clone();
        let gate: Arc<Mutex<Gate>> = Arc::default();
        let guard = gate.clone();
        let task = tokio::spawn(async move {
            loop {
                tokio::select! {
                    message = queue.recv() => match message {
                        Some(message) => if socket.send(message).await.is_err() { break },
                        None => break,
                    },
                    frame = socket.next() => match frame {
                        Some(Ok(Message::Text(text))) => {
                            if let Some(answer) = deliver(&waiting, &guard, text.as_str()) {
                                if socket.send(Message::text(answer.to_string())).await.is_err() { break }
                            }
                        }
                        Some(Ok(_)) => {}
                        _ => break,
                    },
                }
            }
            // Erst die Warteschlange schließen: ein späterer Aufruf scheitert dann
            // beim Senden, statt auf eine Antwort zu warten, die nie kommt.
            drop(queue);
            waiting.lock().unwrap().clear();
        });
        Ok(Self { gate, outgoing, pending, next_id: AtomicU64::new(1), task })
    }

    async fn call(&self, session: Option<&str>, method: &str, params: Value) -> Result<Value, String> {
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let mut request = json!({ "id": id, "method": method, "params": params });
        if let Some(session) = session {
            request["sessionId"] = json!(session);
        }
        let (reply, answer) = oneshot::channel();
        self.pending.lock().unwrap().insert(id, reply);
        if self.outgoing.send(Message::text(request.to_string())).is_err() {
            self.pending.lock().unwrap().remove(&id);
            return Err("Die Verbindung zu Chrome ist beendet.".into());
        }
        match tokio::time::timeout(CALL_TIMEOUT, answer).await {
            Ok(Ok(result)) => result,
            Ok(Err(_)) => Err("Die Verbindung zu Chrome ist beendet.".into()),
            Err(_) => {
                self.pending.lock().unwrap().remove(&id);
                Err("Chrome antwortet nicht. Vielleicht ist im Tab ein Dialog offen.".into())
            }
        }
    }
}

/// Gibt eine Antwort an den Aufruf, der darauf wartet. Für ein Ereignis kommt zurück, was Chrome hören muss.
fn deliver(pending: &Pending, gate: &Mutex<Gate>, text: &str) -> Option<Value> {
    let mut message = serde_json::from_str::<Value>(text).ok()?;
    let Some(id) = message["id"].as_u64() else { return gate.lock().unwrap().answer(&message) };
    let reply = pending.lock().unwrap().remove(&id)?;
    let _ = reply.send(match message["error"]["message"].as_str() {
        Some(error) => Err(error.to_string()),
        None => Ok(message["result"].take()),
    });
    None
}

/// Schema, Host und Port einer Webseite, sonst nichts.
pub fn web_origin(url: &str) -> Option<String> {
    let url = Url::parse(url).ok().filter(|u| matches!(u.scheme(), "http" | "https"))?;
    Some(url.origin().ascii_serialization())
}

/// Die geladene Seite: `loader_id` wechselt mit jedem neuen Dokument.
#[derive(Clone, Debug, PartialEq)]
pub struct Document {
    pub url: String,
    pub loader_id: String,
}

/// Ein lesbares oder klickbares Element der Seite.
#[derive(Clone, Debug, PartialEq)]
pub struct Element {
    pub backend_id: i64,
    pub role: String,
    pub name: String,
    /// Nur Links: das vollständige Ziel. Verlässt das Gerät nicht.
    pub href: Option<String>,
}

pub struct ChromeTab {
    cdp: Cdp,
    session: String,
}

impl ChromeTab {
    /// Verbindet sich mit dem Chrome, das `profile_dir` benutzt, und öffnet einen eigenen Tab.
    pub async fn open(profile_dir: &Path) -> Result<Self, String> {
        let file = std::fs::read_to_string(profile_dir.join("DevToolsActivePort")).map_err(|e| {
            if e.kind() == std::io::ErrorKind::PermissionDenied {
                "macOS verweigert den Zugriff auf Chrome. Erlaube ihn unter Systemeinstellungen → Datenschutz & Sicherheit → Dateien & Ordner → Gruenerator.".to_string()
            } else {
                NOT_ENABLED.to_string()
            }
        })?;
        let mut lines = file.lines();
        let port: u16 = lines.next().and_then(|l| l.trim().parse().ok()).ok_or(NOT_ENABLED)?;
        let path = lines.next().map(str::trim).filter(|p| p.starts_with("/devtools/")).ok_or(NOT_ENABLED)?;

        let cdp = Cdp::connect(&format!("ws://127.0.0.1:{port}{path}")).await?;
        let target = cdp.call(None, "Target.createTarget", json!({ "url": "about:blank" })).await?;
        let attached = cdp
            .call(None, "Target.attachToTarget", json!({ "targetId": target["targetId"], "flatten": true }))
            .await?;
        let session = attached["sessionId"].as_str().ok_or("Chrome hat keinen Tab geöffnet.")?.to_string();
        cdp.gate.lock().unwrap().tab = target["targetId"].as_str().unwrap_or_default().to_string();
        let tab = Self { cdp, session };
        tab.call("Page.enable", json!({})).await?;
        tab.call("Fetch.enable", json!({ "patterns": [{ "urlPattern": "*", "resourceType": "Document" }] })).await?;
        Ok(tab)
    }

    /// Ab jetzt darf der Tab Seiten dieser Website laden.
    pub fn allow(&self, origin: String) {
        self.cdp.gate.lock().unwrap().allowed.insert(origin);
    }

    pub fn allows(&self, origin: &str) -> bool {
        self.cdp.gate.lock().unwrap().allowed.contains(origin)
    }

    /// Der letzte angehaltene Aufruf, höchstens einmal.
    pub fn take_blocked(&self) -> Option<Blocked> {
        self.cdp.gate.lock().unwrap().blocked.take()
    }

    async fn call(&self, method: &str, params: Value) -> Result<Value, String> {
        self.cdp.call(Some(&self.session), method, params).await
    }

    pub async fn document(&self) -> Result<Document, String> {
        let tree = self.call("Page.getFrameTree", json!({})).await?;
        let frame = &tree["frameTree"]["frame"];
        Ok(Document {
            url: frame["url"].as_str().unwrap_or_default().to_string(),
            loader_id: frame["loaderId"].as_str().unwrap_or_default().to_string(),
        })
    }

    pub async fn navigate(&self, url: &str) -> Result<(), String> {
        self.take_blocked();
        let result = self.call("Page.navigate", json!({ "url": url })).await?;
        match result["errorText"].as_str() {
            // Ein Download oder ein angehaltener Aufruf bricht die Navigation ab, die alte Seite bleibt stehen.
            None | Some("") | Some("net::ERR_ABORTED") => Ok(()),
            Some(error) => Err(format!("Die Seite lädt nicht ({error}).")),
        }
    }

    pub async fn elements(&self) -> Result<Vec<Element>, String> {
        let tree = self.call("Accessibility.getFullAXTree", json!({})).await?;
        Ok(outline(tree["nodes"].as_array().map(Vec::as_slice).unwrap_or_default()))
    }

    /// Wartet, bis die Seite geladen ist und sich ihr Inhalt nicht mehr ändert.
    pub async fn settle(&self) -> Result<(), String> {
        let mut previous = None;
        for _ in 0..SETTLE_POLLS {
            tokio::time::sleep(SETTLE_POLL).await;
            let state = self
                .call("Runtime.evaluate", json!({ "expression": "document.readyState", "returnByValue": true }))
                .await;
            // Während eines Seitenwechsels gibt es kurz keinen Ausführungskontext.
            if !matches!(&state, Ok(s) if s["result"]["value"] == "complete") {
                previous = None;
                continue;
            }
            let current = self.elements().await.ok();
            if current.is_some() && current == previous {
                return Ok(());
            }
            previous = current;
        }
        Ok(())
    }

    pub async fn scroll_to(&self, backend_id: i64) -> Result<(), String> {
        self.call("DOM.scrollIntoViewIfNeeded", json!({ "backendNodeId": backend_id })).await.map(|_| ())
    }

    /// Ist das Element noch dasselbe, das der Chat gelesen hat?
    pub async fn is_unchanged(&self, element: &Element) -> bool {
        let params = json!({ "backendNodeId": element.backend_id, "fetchRelatives": false });
        let Ok(tree) = self.call("Accessibility.getPartialAXTree", params).await else { return false };
        let node = &tree["nodes"][0];
        text_of(&node["role"]) == element.role && shorten(&text_of(&node["name"])) == element.name
    }

    /// Klickt genau dieses Element, unabhängig davon, was an seiner Stelle darüber liegt.
    pub async fn click(&self, element: &Element) -> Result<(), String> {
        self.take_blocked();
        let node = self.call("DOM.resolveNode", json!({ "backendNodeId": element.backend_id })).await?;
        self.call(
            "Runtime.callFunctionOn",
            json!({
                "objectId": node["object"]["objectId"],
                "functionDeclaration": "function () { HTMLElement.prototype.click.call(this); }",
                "userGesture": true,
            }),
        )
        .await
        .and_then(|r| match r["exceptionDetails"].is_null() {
            true => Ok(()),
            false => Err("Das Element lässt sich nicht anklicken.".into()),
        })
    }
}

const CLICKABLE: &[&str] = &[
    "link", "button", "menuitem", "menuitemcheckbox", "menuitemradio", "tab", "checkbox", "radio",
    "switch", "option", "treeitem", "DisclosureTriangle",
];
/// Eingabefelder: nur die Beschriftung, nie der Inhalt. Er kann ein Passwort,
/// ein Einmalcode oder ein privater Entwurf sein.
const INPUTS: &[&str] = &["textbox", "searchbox", "spinbutton", "combobox", "listbox", "slider"];
const INLINE: &[&str] = &["generic", "none", "strong", "emphasis", "mark", "code", "time", "LabelText"];

pub fn is_clickable(role: &str) -> bool {
    CLICKABLE.contains(&role)
}

fn text_of(value: &Value) -> String {
    value["value"].as_str().unwrap_or_default().split_whitespace().collect::<Vec<_>>().join(" ")
}

fn shorten(text: &str) -> String {
    text.chars().take(MAX_NAME_CHARS).collect()
}

/// Macht aus dem Barrierefreiheitsbaum eine flache Liste in Lesereihenfolge.
/// Hauptinhalt und offene Dialoge stehen vor Navigation und Fußzeile.
fn outline(nodes: &[Value]) -> Vec<Element> {
    let by_id: HashMap<&str, &Value> =
        nodes.iter().filter_map(|n| Some((n["nodeId"].as_str()?, n))).collect();
    let mut walk = Walk { by_id, main: Vec::new(), rest: Vec::new() };
    if let Some(root) = nodes.first() {
        walk.visit(root, Context { block: "", in_main: false, named: false });
    }
    walk.main.extend(walk.rest);
    walk.main.into_iter().map(|(element, _)| element).collect()
}

#[derive(Clone, Copy)]
struct Context<'a> {
    /// Nächstes Blockelement: Text darin wird zu einem Eintrag zusammengezogen.
    block: &'a str,
    in_main: bool,
    /// Ein Vorfahr hat den Text schon als Namen ausgegeben.
    named: bool,
}

struct Walk<'a> {
    by_id: HashMap<&'a str, &'a Value>,
    main: Vec<(Element, &'a str)>,
    rest: Vec<(Element, &'a str)>,
}

impl<'a> Walk<'a> {
    fn visit(&mut self, node: &'a Value, mut context: Context<'a>) {
        let role = node["role"]["value"].as_str().unwrap_or_default();
        if node["ignored"].as_bool() != Some(true) {
            if matches!(role, "main" | "dialog" | "alertdialog") {
                context.in_main = true;
            }
            if !INLINE.contains(&role) && role != "StaticText" {
                context.block = node["nodeId"].as_str().unwrap_or_default();
            }
            let property = |name: &str| {
                node["properties"].as_array()?.iter().find(|p| p["name"] == name).map(|p| &p["value"]["value"])
            };
            if is_clickable(role) {
                let href = property("url").and_then(Value::as_str).map(String::from);
                return self.push(node, role, href, context);
            }
            if INPUTS.contains(&role) || property("editable").is_some() {
                return self.push(node, "textbox", None, context);
            }
            if role == "heading" {
                self.push(node, role, None, context);
                context.named = true;
            }
            if role == "StaticText" {
                if !context.named {
                    self.push(node, "text", None, context);
                }
                return;
            }
        }
        for id in node["childIds"].as_array().into_iter().flatten().filter_map(Value::as_str) {
            if let Some(child) = self.by_id.get(id).copied() {
                self.visit(child, context);
            }
        }
    }

    fn push(&mut self, node: &'a Value, role: &str, href: Option<String>, context: Context<'a>) {
        let name = shorten(&text_of(&node["name"]));
        let Some(backend_id) = node["backendDOMNodeId"].as_i64() else { return };
        if name.is_empty() {
            return;
        }
        let list = if context.in_main { &mut self.main } else { &mut self.rest };
        if let Some((last, block)) = list.last_mut() {
            let fits = last.name.chars().count() + name.chars().count() < MAX_NAME_CHARS;
            if role == "text" && last.role == "text" && *block == context.block && fits {
                last.name = format!("{} {name}", last.name);
                return;
            }
        }
        list.push((Element { backend_id, role: role.to_string(), name, href }, context.block));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn node(id: i64, role: &str, name: &str, children: &[i64]) -> Value {
        json!({
            "nodeId": id.to_string(), "backendDOMNodeId": id, "role": { "value": role }, "name": { "value": name },
            "childIds": children.iter().map(i64::to_string).collect::<Vec<_>>(),
        })
    }

    fn lines(nodes: &[Value]) -> Vec<String> {
        outline(nodes).iter().map(|e| format!("{}: {}", e.role, e.name)).collect()
    }

    #[test]
    fn only_allowed_websites_are_requested() {
        let mut gate = Gate { tab: "tab".into(), ..Gate::default() };
        gate.allowed.insert("https://a.de".into());
        let mut ask = |frame: &str, url: &str| {
            let event = json!({
                "method": "Fetch.requestPaused", "sessionId": "s",
                "params": { "requestId": "r", "frameId": frame, "request": { "url": url, "method": "GET" } },
            });
            let answer = gate.answer(&event).unwrap();
            assert_eq!((&answer["sessionId"], &answer["params"]["requestId"]), (&json!("s"), &json!("r")));
            (answer["method"] == "Fetch.continueRequest", gate.blocked.take().map(|b| b.url))
        };
        assert_eq!(ask("tab", "https://a.de/x"), (true, None));
        assert_eq!(ask("tab", "https://a.de.b.de/"), (false, Some("https://a.de.b.de/".into())));
        assert_eq!(ask("tab", "http://a.de/"), (false, Some("http://a.de/".into())));
        assert_eq!(ask("embedded", "https://b.de/"), (true, None));
        assert_eq!(gate.answer(&json!({ "method": "Page.loadEventFired" })), None);
    }

    #[test]
    fn main_content_comes_before_navigation() {
        let nodes = [
            node(1, "RootWebArea", "Kalender", &[2, 4]),
            node(2, "navigation", "", &[3]),
            node(3, "link", "Start", &[]),
            node(4, "main", "", &[5, 7]),
            node(5, "heading", "14.–20. Dezember 2026", &[6]),
            node(6, "StaticText", "14.–20. Dezember 2026", &[]),
            node(7, "button", "Nächste Woche", &[]),
        ];
        assert_eq!(lines(&nodes), ["heading: 14.–20. Dezember 2026", "button: Nächste Woche", "link: Start"]);
    }

    #[test]
    fn text_of_one_paragraph_is_one_entry() {
        let nodes = [
            node(1, "RootWebArea", "", &[2, 6]),
            node(2, "paragraph", "", &[3, 4]),
            node(3, "StaticText", "Sitzung am", &[]),
            node(4, "strong", "", &[5]),
            node(5, "StaticText", "Montag", &[]),
            node(6, "paragraph", "", &[7]),
            node(7, "StaticText", "Rathaus", &[]),
        ];
        assert_eq!(lines(&nodes), ["text: Sitzung am Montag", "text: Rathaus"]);
    }

    #[test]
    fn field_contents_never_leave_the_page() {
        let mut free_text = node(5, "generic", "Entwurf", &[6]);
        free_text["properties"] = json!([{ "name": "editable", "value": { "value": "richtext" } }]);
        let nodes = [
            node(1, "RootWebArea", "", &[2, 5]),
            node(2, "textbox", "Einmalcode", &[3]),
            node(3, "StaticText", "GEHEIM-1", &[]),
            free_text,
            node(6, "StaticText", "GEHEIM-2", &[]),
        ];
        assert_eq!(lines(&nodes), ["textbox: Einmalcode", "textbox: Entwurf"]);
    }
}
