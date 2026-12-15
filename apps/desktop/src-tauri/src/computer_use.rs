//! Computer-Use (Plan `documentation/plans/desktop-chat-browser-and-app-control.md`):
//! lokaler MCP-Client (stdio) + Run-State für freigegebene Ziele.
//!
//! Phase 1+3: zwei Adapter — Browser MCP (Chrome-Tab, `browser_*`) und
//! agent-desktop (native Fenster, `desktop_*`). Pro Lauf (`runId`) verwaltet die
//! App Freigaben (Ziele + erlaubte Aktionen), Elementreferenzen pro Momentaufnahme
//! und eine Idempotenz-Map (`tool_call_id` → Ergebnis).
//!
//! Schreibzugriff (`fill`) ist nur nach ausdrücklicher Bestätigung des konkreten
//! Aufrufs erlaubt: ohne Bestätigung meldet die App `needs_user` und merkt sich
//! den Aufruf; `computer_use_confirm` führt ihn dann aus (oder lehnt ab).
//!
//! Budgets (Pilot): max. 12 Aufrufe pro Lauf, absolute Ablaufzeit 10 Minuten.
//! „Stoppen“ entfernt den Lauf und verwirft alle Referenzen.

use std::collections::{HashMap, HashSet};
use std::pin::Pin;
use std::process::Stdio;
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde::Deserialize;
use tauri::Manager;
use serde_json::{json, Value};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::Command;
use tokio::sync::{Mutex, oneshot};

pub const MAX_CALLS_PER_RUN: usize = 12;
pub const ABSOLUTE_TIMEOUT: Duration = Duration::from_secs(10 * 60);
pub const MAX_ELEMENTS: usize = 50;
pub const MAX_TEXT_BYTES: usize = 8 * 1024;
pub const MAX_TARGETS: usize = 4;
pub const MCP_CALL_TIMEOUT: Duration = Duration::from_secs(30);

/// Ein freigegebenes Ziel, wie es der Client (Web-Frontend) an `computer_use_start` schickt.
#[derive(Clone, Debug, Deserialize)]
pub struct TargetSpec {
    pub id: String,
    pub kind: String,
    #[serde(default)]
    pub actions: Vec<String>,
    #[serde(default)]
    pub label: Option<String>,
    /// Nur kind=„desktop“: das gebundene native Fenster (agent-desktop window id).
    #[serde(default)]
    pub window_id: Option<String>,
}

struct Run {
    targets: Vec<TargetSpec>,
    /// snapshotId → erlaubte Elementreferenzen dieser Momentaufnahme.
    snapshots: HashMap<String, Vec<String>>,
    /// Idempotenz: tool_call_id → terminal gespeichertes Ergebnis.
    call_results: HashMap<String, Value>,
    calls: usize,
    active: bool,
    started_at: Instant,
    snapshot_seq: usize,
    /// fill-Aufrufe, die auf Bestätigung warten (tool_call_id → Aktion).
    pending_fills: HashMap<String, Value>,
    /// tool_call_ids, für die fill bestätigt wurde.
    confirmed: HashSet<String>,
}

impl Run {
    fn target(&self, id: &str) -> Option<&TargetSpec> {
        self.targets.iter().find(|t| t.id == id)
    }
}

/// Transport zum MCP-Server — in Produktion stdio, in Tests ein Mock.
pub trait Transport: Send {
    fn call<'a>(
        &'a mut self,
        method: &'a str,
        params: Value,
    ) -> Pin<Box<dyn std::future::Future<Output = Result<Value, String>> + Send + 'a>>;
}

type Pending = Arc<std::sync::Mutex<HashMap<u64, oneshot::Sender<Result<Value, String>>>>>;

/// MCP über Standard-Ein-/Ausgabe: zeilenbasiertes JSON-RPC 2.0.
struct StdioTransport {
    stdin: tokio::process::ChildStdin,
    pending: Pending,
    next_id: u64,
}

impl StdioTransport {
    async fn spawn(bin: &str) -> Result<Self, String> {
        let mut child = Command::new(bin)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true)
            .spawn()
            .map_err(|e| format!("MCP-Server nicht startbar ({bin}): {e}"))?;
        let mut stdin = child.stdin.take().ok_or("kein stdin")?;
        let stdout = child.stdout.take().ok_or("kein stdout")?;

        let pending: Pending = Arc::new(std::sync::Mutex::new(HashMap::new()));
        let reader_pending = pending.clone();
        // Reader-Task: jede Zeile ist eine JSON-RPC-Antwort; wird nach id an den
        // wartenden Aufruf zugestellt. Notifications (ohne id) werden verworfen.
        tokio::spawn(async move {
            let mut lines = BufReader::new(stdout).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                let Ok(msg) = serde_json::from_str::<Value>(&line) else {
                    continue;
                };
                let Some(id) = msg.get("id").and_then(|v| v.as_u64()) else {
                    continue;
                };
                let result = if let Some(err) = msg.get("error") {
                    Err(err.to_string())
                } else {
                    Ok(msg.get("result").cloned().unwrap_or(Value::Null))
                };
                let tx = reader_pending.lock().ok().and_then(|mut p| p.remove(&id));
                if let Some(tx) = tx {
                    let _ = tx.send(result);
                }
            }
        });

        // initialize-Handshake, bevor der Transport freigegeben wird.
        let init_req = json!({
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {
                "protocolVersion": "2024-11-05",
                "capabilities": {},
                "clientInfo": { "name": "gruenerator-desktop", "version": env!("CARGO_PKG_VERSION") }
            }
        });
        stdin
            .write_all(init_req.to_string().as_bytes())
            .await
            .map_err(|e| e.to_string())?;
        stdin.write_all(b"\n").await.map_err(|e| e.to_string())?;
        stdin.flush().await.map_err(|e| e.to_string())?;

        Ok(Self {
            stdin,
            pending,
            next_id: 2,
        })
    }
}

impl Transport for StdioTransport {
    fn call<'a>(
        &'a mut self,
        method: &'a str,
        params: Value,
    ) -> Pin<Box<dyn std::future::Future<Output = Result<Value, String>> + Send + 'a>> {
        let id = self.next_id;
        self.next_id += 1;
        let (tx, rx) = oneshot::channel();
        if let Ok(mut p) = self.pending.lock() {
            p.insert(id, tx);
        }
        let stdin = &mut self.stdin;
        let pending = self.pending.clone();
        Box::pin(async move {
            let request = json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params });
            if let Err(e) = stdin.write_all(request.to_string().as_bytes()).await {
                return Err(format!("MCP-Schreibfehler: {e}"));
            }
            let _ = stdin.write_all(b"\n").await;
            let _ = stdin.flush().await;
            match tokio::time::timeout(MCP_CALL_TIMEOUT, rx).await {
                Ok(Ok(result)) => result,
                Ok(Err(_)) => Err("MCP-Antwortkanal geschlossen".into()),
                Err(_) => {
                    if let Ok(mut p) = pending.lock() {
                        p.remove(&id);
                    }
                    Err(format!("MCP-Timeout nach {}s", MCP_CALL_TIMEOUT.as_secs()))
                }
            }
        })
    }
}

pub struct ComputerUseState {
    runs: Mutex<HashMap<String, Run>>,
    browser: Mutex<Option<Box<dyn Transport + Send>>>,
    desktop: Mutex<Option<Box<dyn Transport + Send>>>,
    browser_bin: Option<String>,
    desktop_bin: Option<String>,
}

/// Löst das Sidecar-Binary auf: Env-Var (Dev) zuerst, sonst gebündeltes
/// `binaries/<name>[-<target-triple>]` im resource_dir (Release).
pub fn sidecar_bin(env_value: Option<String>, app: &tauri::AppHandle, name: &str) -> Option<String> {
    if let Some(v) = env_value.filter(|v| !v.is_empty()) {
        return Some(v);
    }
    let Ok(resource_dir) = app.path().resource_dir() else {
        return None;
    };
    let triple = match (std::env::consts::ARCH, std::env::consts::OS) {
        ("aarch64", "macos") => "aarch64-apple-darwin",
        ("x86_64", "macos") => "x86_64-apple-darwin",
        ("aarch64", "windows") => "aarch64-pc-windows-msvc",
        ("x86_64", "windows") => "x86_64-pc-windows-msvc",
        ("x86_64", "linux") => "x86_64-unknown-linux-gnu",
        ("aarch64", "linux") => "aarch64-unknown-linux-gnu",
        _ => "",
    };
    let with_triple = resource_dir.join("binaries").join(format!("{name}-{triple}"));
    if with_triple.is_file() {
        return Some(with_triple.to_string_lossy().to_string());
    }
    let plain = resource_dir.join("binaries").join(name);
    if plain.is_file() {
        return Some(plain.to_string_lossy().to_string());
    }
    None
}

impl ComputerUseState {
    pub fn new(browser_bin: Option<String>, desktop_bin: Option<String>) -> Self {
        Self {
            runs: Mutex::new(HashMap::new()),
            browser: Mutex::new(None),
            desktop: Mutex::new(None),
            browser_bin,
            desktop_bin,
        }
    }

    /// Test-Konstruktor mit Mock-Transporten.
    #[cfg(test)]
    fn with_transports(
        browser: Box<dyn Transport + Send>,
        desktop: Box<dyn Transport + Send>,
    ) -> Self {
        Self {
            runs: Mutex::new(HashMap::new()),
            browser: Mutex::new(Some(browser)),
            desktop: Mutex::new(Some(desktop)),
            browser_bin: None,
            desktop_bin: None,
        }
    }

    async fn ensure_transport(
        slot: &Mutex<Option<Box<dyn Transport + Send>>>,
        bin: &Option<String>,
        label: &str,
    ) -> Result<(), String> {
        let mut guard = slot.lock().await;
        if guard.is_none() {
            let bin = bin
                .clone()
                .ok_or_else(|| format!("{label}-MCP-Server nicht konfiguriert"))?;
            *guard = Some(Box::new(StdioTransport::spawn(&bin).await?));
        }
        Ok(())
    }
}

// ── Tauri-Commands ───────────────────────────────────────────────────────────

/// Legt einen Lauf an und gibt die `runId` zurück. Startet die MCP-Server
/// (Browser und/oder agent-desktop), falls noch nicht geschehen.
#[tauri::command]
pub async fn computer_use_start(
    state: tauri::State<'_, ComputerUseState>,
    targets: Vec<TargetSpec>,
) -> Result<String, String> {
    if targets.is_empty() || targets.len() > MAX_TARGETS {
        return Err(format!("1..={MAX_TARGETS} Ziele pro Lauf"));
    }
    for t in &targets {
        if t.id.is_empty() || t.id.len() > 64 {
            return Err("ungültige Ziel-Id".into());
        }
        if t.actions.is_empty() || t.actions.len() > 5 {
            return Err(format!("ungültige Aktionen für Ziel {}", t.id));
        }
        if t.kind == "desktop" && t.window_id.is_none() {
            return Err(format!("Desktop-Ziel {} braucht eine window_id", t.id));
        }
    }
    if targets.iter().any(|t| t.kind == "browser") {
        ComputerUseState::ensure_transport(&state.browser, &state.browser_bin, "Browser")
            .await?;
    }
    if targets.iter().any(|t| t.kind == "desktop") {
        ComputerUseState::ensure_transport(&state.desktop, &state.desktop_bin, "Desktop")
            .await?;
    }
    // Pro Gerät zunächst ein aktiver Lauf; abgelaufene Läufe werden aufgeräumt.
    let mut runs = state.runs.lock().await;
    runs.retain(|_, r| r.active && r.started_at.elapsed() < ABSOLUTE_TIMEOUT);
    if runs.values().any(|r| r.active) {
        return Err("Es läuft bereits ein Computer-Use-Lauf auf diesem Gerät".into());
    }
    let run_id = uuid::Uuid::new_v4().to_string();
    runs.insert(
        run_id.clone(),
        Run {
            targets,
            snapshots: HashMap::new(),
            call_results: HashMap::new(),
            calls: 0,
            active: true,
            started_at: Instant::now(),
            snapshot_seq: 0,
            pending_fills: HashMap::new(),
            confirmed: HashSet::new(),
        },
    );
    Ok(run_id)
}

/// Führt genau einen Schritt aus. Idempotent über `tool_call_id`.
#[tauri::command]
pub async fn computer_use_action(
    state: tauri::State<'_, ComputerUseState>,
    run_id: String,
    tool_call_id: String,
    action: Value,
) -> Result<Value, String> {
    computer_use_action_impl(&state, &run_id, &tool_call_id, action).await
}

/// Bestätigt (oder lehnt ab) einen wartenden `fill`-Aufruf. Erst nach
/// Bestätigung darf Text in ein Fenster eingetragen werden.
#[tauri::command]
pub async fn computer_use_confirm(
    state: tauri::State<'_, ComputerUseState>,
    run_id: String,
    tool_call_id: String,
    approved: bool,
) -> Result<Value, String> {
    computer_use_confirm_impl(&state, &run_id, &tool_call_id, approved).await
}

async fn computer_use_confirm_impl(
    state: &ComputerUseState,
    run_id: &str,
    tool_call_id: &str,
    approved: bool,
) -> Result<Value, String> {
    let action = {
        let mut runs = state.runs.lock().await;
        let run = runs
            .get_mut(run_id)
            .filter(|r| r.active)
            .ok_or("Lauf unbekannt, beendet oder abgelaufen.")?;
        match run.pending_fills.get(tool_call_id) {
            Some(a) => a.clone(),
            None => return Err("Keine ausstehende Bestätigung für diesen Aufruf.".into()),
        }
    };
    if approved {
        {
            let mut runs = state.runs.lock().await;
            if let Some(run) = runs.get_mut(run_id) {
                run.confirmed.insert(tool_call_id.to_string());
                run.pending_fills.remove(tool_call_id);
            }
        } // Lock vor der erneuten Ausführung freigeben (tokio-Mutex nicht reentrant)
        computer_use_action_impl(&state, &run_id, &tool_call_id, action).await
    } else {
        let mut runs = state.runs.lock().await;
        if let Some(run) = runs.get_mut(run_id) {
            run.pending_fills.remove(tool_call_id);
            let target_id = action
                .get("targetId")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let r = result("denied", &target_id, Some("Vom Nutzer abgelehnt.".into()));
            run.call_results.insert(tool_call_id.to_string(), r.clone());
            return Ok(r);
        }
        Err("Lauf nicht mehr aktiv.".into())
    }
}

/// Stoppt einen Lauf: sperrt lokal, verwirft Referenzen und Ergebnisse.
#[tauri::command]
pub async fn computer_use_stop(
    state: tauri::State<'_, ComputerUseState>,
    run_id: String,
) -> Result<(), String> {
    let mut runs = state.runs.lock().await;
    runs.remove(&run_id);
    Ok(())
}

/// Status eines Laufs für die Fortschrittskarte.
#[tauri::command]
pub async fn computer_use_status(
    state: tauri::State<'_, ComputerUseState>,
    run_id: String,
) -> Result<Option<Value>, String> {
    let runs = state.runs.lock().await;
    Ok(runs.get(&run_id).map(|r| {
        json!({
            "runId": run_id,
            "active": r.active,
            "calls": r.calls,
            "pendingFills": r.pending_fills.len(),
            "targets": r.targets.iter().map(|t| json!({
                "id": t.id, "kind": t.kind, "actions": t.actions, "label": t.label,
                "windowId": t.window_id,
            })).collect::<Vec<_>>(),
        })
    }))
}

// ── Implementierung (testbar ohne Tauri) ────────────────────────────────────

fn result(status: &str, target_id: &str, note: Option<String>) -> Value {
    json!({
        "status": status,
        "targetId": target_id,
        "note": note,
    })
}

/// Erlaubte Aktionen pro Ziel-Kind. Browser: lesen + navigieren + klicken.
/// Desktop (Phase 3): lesen + klicken + fill (nur nach Bestätigung).
fn allowed_actions(kind: &str) -> &'static [&'static str] {
    match kind {
        "browser" => &["observe", "navigate", "scroll", "click"],
        "desktop" => &["observe", "click", "fill"],
        _ => &[],
    }
}

async fn computer_use_action_impl(
    state: &ComputerUseState,
    run_id: &str,
    tool_call_id: &str,
    action: Value,
) -> Result<Value, String> {
    let target_id = action
        .get("targetId")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    // Idempotenz + Budget + Freigaben lokal prüfen, BEVOR irgendetwas ausgeführt wird.
    {
        let mut runs = state.runs.lock().await;
        let run = match runs.get_mut(run_id) {
            Some(r) if r.active => r,
            _ => return Ok(result("cancelled", &target_id, Some("Lauf unbekannt, beendet oder abgelaufen.".into()))),
        };
        if let Some(cached) = run.call_results.get(tool_call_id) {
            return Ok(cached.clone());
        }
        if run.started_at.elapsed() >= ABSOLUTE_TIMEOUT || run.calls >= MAX_CALLS_PER_RUN {
            run.active = false;
            return Ok(result("cancelled", &target_id, Some("Budget oder absolute Laufzeit erschöpft.".into())));
        }
        let kind = action.get("action").and_then(|v| v.as_str()).unwrap_or("");
        let target = match run.target(&target_id) {
            Some(t) => t.clone(),
            None => {
                let r = result("denied", &target_id, Some("Ziel ist in diesem Lauf nicht freigegeben.".into()));
                run.call_results.insert(tool_call_id.to_string(), r.clone());
                return Ok(r);
            }
        };
        if !allowed_actions(&target.kind).contains(&kind) {
            let r = result("denied", &target_id, Some(format!("Aktion „{kind}“ ist für {}-Ziele nicht freigegeben.", target.kind)));
            run.call_results.insert(tool_call_id.to_string(), r.clone());
            return Ok(r);
        }
        if !target.actions.iter().any(|a| a == kind) {
            let r = result("denied", &target_id, Some(format!("Aktion „{kind}“ ist für dieses Ziel nicht freigegeben.")));
            run.call_results.insert(tool_call_id.to_string(), r.clone());
            return Ok(r);
        }
        // click/fill: ref muss zur genannten Momentaufnahme gehören.
        if kind == "click" || kind == "fill" {
            let snapshot_id = action.get("snapshotId").and_then(|v| v.as_str()).unwrap_or("");
            let reference = action.get("ref").and_then(|v| v.as_str()).unwrap_or("");
            let refs = run.snapshots.get(snapshot_id).cloned().unwrap_or_default();
            if !refs.iter().any(|r| r == reference) {
                let r = result("stale_target", &target_id, Some(format!("Referenz „{reference}“ gehört nicht zur Momentaufnahme „{snapshot_id}“.")));
                run.call_results.insert(tool_call_id.to_string(), r.clone());
                return Ok(r);
            }
        }
        // fill braucht die ausdrückliche Bestätigung des konkreten Aufrufs.
        if kind == "fill" && !run.confirmed.contains(tool_call_id) {
            run.pending_fills
                .insert(tool_call_id.to_string(), action.clone());
            // needs_user wird NICHT gecacht — nach Bestätigung läuft derselbe
            // Aufruf erneut durch (confirm → action_impl).
            return Ok(result("needs_user", &target_id, Some("Schreibzugriff wartet auf Bestätigung.".into())));
        }
        run.calls += 1;
    }

    let kind = action.get("action").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let target = {
        let runs = state.runs.lock().await;
        runs.get(run_id).and_then(|r| r.target(&target_id)).cloned()
    };
    let Some(target) = target else {
        return Ok(result("cancelled", &target_id, Some("Lauf während der Ausführung beendet.".into())));
    };

    // Ersten MCP-Aufruf je nach Ziel-Kind und Aktion.
    let (slot, first_method, first_params) = match target.kind.as_str() {
        "browser" => {
            let method = match kind.as_str() {
                "observe" | "scroll" => "browser_snapshot",
                "navigate" => "browser_navigate",
                "click" => "browser_click",
                _ => "browser_snapshot",
            };
            let params = match kind.as_str() {
                "navigate" => json!({ "url": action.get("url").cloned().unwrap_or(Value::Null) }),
                "click" => json!({ "ref": action.get("ref").and_then(|v| v.as_str()).unwrap_or("") }),
                _ => json!({}),
            };
            (&state.browser, method, params)
        }
        _ => {
            let window_id = target.window_id.clone().unwrap_or_default();
            let method = match kind.as_str() {
                "observe" => "desktop_snapshot",
                "click" => "desktop_click",
                "fill" => "desktop_fill",
                _ => "desktop_snapshot",
            };
            let params = match kind.as_str() {
                "click" => json!({ "windowId": window_id, "ref": action.get("ref").and_then(|v| v.as_str()).unwrap_or("") }),
                "fill" => json!({ "windowId": window_id, "ref": action.get("ref").and_then(|v| v.as_str()).unwrap_or(""), "text": action.get("text").cloned().unwrap_or(Value::Null) }),
                _ => json!({ "windowId": window_id }),
            };
            (&state.desktop, method, params)
        }
    };

    let call_outcome = {
        let mut guard = slot.lock().await;
        let t = guard.as_mut().ok_or("MCP-Server nicht verbunden")?;
        match t.call(first_method, first_params).await {
            Ok(v) => Some(v),
            Err(e) => {
                let r = result("outcome_unknown", &target_id, Some(format!("MCP-Fehler: {e}")));
                let mut runs = state.runs.lock().await;
                if let Some(run) = runs.get_mut(run_id) {
                    run.call_results.insert(tool_call_id.to_string(), r.clone());
                }
                return Ok(r);
            }
        }
    };
    let Some(first) = call_outcome else { unreachable!() };

    // Nach einer ändernden Aktion erneut lesen (Plan: „klickt einmal und liest …
    // erneut“). Ein reines observe ist bereits die Momentaufnahme.
    let snapshot_value = if kind == "observe" {
        first
    } else {
        let (method, params) = match target.kind.as_str() {
            "browser" => ("browser_snapshot", json!({})),
            _ => (
                "desktop_snapshot",
                json!({ "windowId": target.window_id.clone().unwrap_or_default() }),
            ),
        };
        let mut guard = slot.lock().await;
        let t = guard.as_mut().ok_or("MCP-Server nicht verbunden")?;
        t.call(method, params).await.unwrap_or(first)
    };

    let elements = parse_snapshot(&snapshot_value);
    let mut runs = state.runs.lock().await;
    let run = match runs.get_mut(run_id) {
        Some(r) if r.active => r,
        _ => return Ok(result("cancelled", &target_id, Some("Lauf während der Ausführung beendet.".into()))),
    };
    run.snapshot_seq += 1;
    let snapshot_id = format!("s{}", run.snapshot_seq);
    let refs: Vec<String> = elements
        .iter()
        .filter_map(|e| e.get("ref").and_then(|v| v.as_str()).map(String::from))
        .collect();
    run.snapshots.insert(snapshot_id.clone(), refs);
    let r = json!({
        "status": "observed",
        "targetId": target_id,
        "snapshotId": snapshot_id,
        "elements": elements,
    });
    run.call_results.insert(tool_call_id.to_string(), r.clone());
    Ok(r)
}

/// Parst die Snapshot-Antwort des MCP-Servers in gekürzte Elemente
/// (max. MAX_ELEMENTS / MAX_TEXT_BYTES — die Beobachtung verlässt das Gerät gekürzt).
fn parse_snapshot(value: &Value) -> Vec<Value> {
    let text = value
        .get("content")
        .and_then(|c| c.as_array())
        .and_then(|arr| arr.first())
        .and_then(|c| c.get("text"))
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let mut elements = Vec::new();
    for line in text.lines() {
        if elements.len() >= MAX_ELEMENTS {
            break;
        }
        // BrowserMCP/agent-desktop-Snapshots markieren Elemente mit [ref=eN].
        if let Some(start) = line.find("[ref=") {
            if let Some(end) = line[start..].find(']') {
                let reference = &line[start + 5..start + end];
                let mut rest = line[start + end + 1..].trim().to_string();
                rest.truncate(MAX_TEXT_BYTES);
                elements.push(json!({
                    "ref": reference,
                    "role": "element",
                    "text": rest,
                }));
            }
        }
    }
    elements
}

// ── Tests mit simuliertem MCP ────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::VecDeque;

    struct MockTransport {
        responses: VecDeque<Result<Value, String>>,
        requests: Arc<std::sync::Mutex<Vec<(String, Value)>>>,
    }

    impl MockTransport {
        fn new(responses: Vec<Value>) -> (Self, Arc<std::sync::Mutex<Vec<(String, Value)>>>) {
            let requests: Arc<std::sync::Mutex<Vec<(String, Value)>>> =
                Arc::new(std::sync::Mutex::new(Vec::new()));
            (
                Self {
                    responses: responses.into_iter().map(Ok).collect(),
                    requests: requests.clone(),
                },
                requests,
            )
        }
        fn empty() -> (Self, Arc<std::sync::Mutex<Vec<(String, Value)>>>) {
            Self::new(vec![])
        }
    }

    impl Transport for MockTransport {
        fn call<'a>(
            &'a mut self,
            method: &'a str,
            params: Value,
        ) -> Pin<Box<dyn std::future::Future<Output = Result<Value, String>> + Send + 'a>> {
            self.requests
                .lock()
                .unwrap()
                .push((method.to_string(), params));
            Box::pin(async move { self.responses.pop_front().unwrap_or(Ok(Value::Null)) })
        }
    }

    fn snapshot_text(heading: &str) -> Value {
        json!({
            "content": [{
                "type": "text",
                "text": format!("[ref=e1] {heading}\n[ref=e3] Nächste Woche")
            }]
        })
    }

    fn doc_snapshot(body: &str) -> Value {
        json!({
            "content": [{
                "type": "text",
                "text": format!("[ref=e1] Dokument\n[ref=e2] {body}")
            }]
        })
    }

    fn targets_for(kind: &str) -> Vec<TargetSpec> {
        if kind == "desktop" {
            vec![TargetSpec {
                id: "doc".into(),
                kind: "desktop".into(),
                actions: vec!["observe".into(), "click".into(), "fill".into()],
                label: Some("Dokumentfenster".into()),
                window_id: Some("w2".into()),
            }]
        } else {
            vec![TargetSpec {
                id: "calendar".into(),
                kind: "browser".into(),
                actions: vec!["observe".into(), "click".into()],
                label: Some("Kalender-Tab".into()),
                window_id: None,
            }]
        }
    }

    async fn start_run(state: &ComputerUseState, kind: &str) -> String {
        let mut runs = state.runs.lock().await;
        let run_id = format!("run-{kind}");
        runs.insert(
            run_id.clone(),
            Run {
                targets: targets_for(kind),
                snapshots: HashMap::new(),
                call_results: HashMap::new(),
                calls: 0,
                active: true,
                started_at: Instant::now(),
                snapshot_seq: 0,
                pending_fills: HashMap::new(),
                confirmed: HashSet::new(),
            },
        );
        run_id
    }

    fn state_with(browser: Vec<Value>, desktop: Vec<Value>) -> (ComputerUseState, Arc<std::sync::Mutex<Vec<(String, Value)>>>, Arc<std::sync::Mutex<Vec<(String, Value)>>>) {
        let (b, b_req) = MockTransport::new(browser);
        let (d, d_req) = MockTransport::new(desktop);
        (ComputerUseState::with_transports(Box::new(b), Box::new(d)), b_req, d_req)
    }

    #[tokio::test]
    async fn k1_observe_click_observe_genau_ein_klick() {
        let (state, requests, _) = state_with(
            vec![
                snapshot_text("14.–20. Dezember 2026"),
                json!({ "content": [{ "type": "text", "text": "clicked" }] }),
                snapshot_text("21.–27. Dezember 2026"),
            ],
            vec![],
        );
        let run_id = start_run(&state, "browser").await;

        let r1 = computer_use_action_impl(&state, &run_id, "step-1", json!({"action":"observe","targetId":"calendar"}))
            .await
            .unwrap();
        assert_eq!(r1["status"], "observed");
        assert_eq!(r1["elements"][0]["text"], "14.–20. Dezember 2026");
        let snap1 = r1["snapshotId"].as_str().unwrap().to_string();

        let r2 = computer_use_action_impl(&state, &run_id, "step-2", json!({"action":"click","targetId":"calendar","snapshotId":snap1,"ref":"e3"}))
            .await
            .unwrap();
        assert_eq!(r2["status"], "observed");
        assert_eq!(r2["elements"][0]["text"], "21.–27. Dezember 2026");

        let reqs = requests.lock().unwrap();
        let clicks = reqs.iter().filter(|(m, _)| m == "browser_click").count();
        assert_eq!(clicks, 1);
    }

    #[tokio::test]
    async fn k3_doppelte_zustellung_nur_eine_ausfuehrung() {
        let (state, requests, _) = state_with(
            vec![
                snapshot_text("14.–20. Dezember 2026"),
                json!({ "content": [{ "type": "text", "text": "clicked" }] }),
                snapshot_text("21.–27. Dezember 2026"),
            ],
            vec![],
        );
        let run_id = start_run(&state, "browser").await;

        let r0 = computer_use_action_impl(&state, &run_id, "step-0", json!({"action":"observe","targetId":"calendar"}))
            .await
            .unwrap();
        let snap = r0["snapshotId"].as_str().unwrap().to_string();
        let action = json!({"action":"click","targetId":"calendar","snapshotId":snap,"ref":"e3"});

        let first = computer_use_action_impl(&state, &run_id, "step-2", action.clone()).await.unwrap();
        let second = computer_use_action_impl(&state, &run_id, "step-2", action).await.unwrap();
        assert_eq!(first, second);

        let reqs = requests.lock().unwrap();
        let clicks = reqs.iter().filter(|(m, _)| m == "browser_click").count();
        assert_eq!(clicks, 1);
    }

    #[tokio::test]
    async fn denied_fuer_nicht_freigegebene_aktion_ohne_mcp_aufruf() {
        let (state, requests, _) = state_with(vec![], vec![]);
        let run_id = start_run(&state, "browser").await;

        let r = computer_use_action_impl(&state, &run_id, "step-9", json!({"action":"fill","targetId":"calendar","snapshotId":"s1","ref":"e1","text":"x"}))
            .await
            .unwrap();
        assert_eq!(r["status"], "denied");
        assert!(requests.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn stale_target_bei_unbekannter_ref() {
        let (state, _, _) = state_with(vec![snapshot_text("14.–20. Dezember 2026")], vec![]);
        let run_id = start_run(&state, "browser").await;
        let r0 = computer_use_action_impl(&state, &run_id, "step-0", json!({"action":"observe","targetId":"calendar"}))
            .await
            .unwrap();
        let snap = r0["snapshotId"].as_str().unwrap().to_string();
        let r = computer_use_action_impl(&state, &run_id, "step-1", json!({"action":"click","targetId":"calendar","snapshotId":snap,"ref":"e99"}))
            .await
            .unwrap();
        assert_eq!(r["status"], "stale_target");
    }

    #[tokio::test]
    async fn budget_erschoepft_nach_max_calls() {
        let (state, _, _) = state_with(
            (0..40).map(|_| snapshot_text("14.–20. Dezember 2026")).collect(),
            vec![],
        );
        let run_id = start_run(&state, "browser").await;
        let mut last = Value::Null;
        for i in 0..MAX_CALLS_PER_RUN + 1 {
            last = computer_use_action_impl(
                &state,
                &run_id,
                &format!("step-{i}"),
                json!({"action":"observe","targetId":"calendar"}),
            )
            .await
            .unwrap();
        }
        assert_eq!(last["status"], "cancelled");
    }

    #[tokio::test]
    async fn unbekannter_lauf_gibt_cancelled() {
        let (state, _, _) = state_with(vec![], vec![]);
        let r = computer_use_action_impl(&state, "run-unknown", "step-1", json!({"action":"observe","targetId":"calendar"}))
            .await
            .unwrap();
        assert_eq!(r["status"], "cancelled");
    }

    // ── Phase 3: fill mit Bestätigung, Fensterbindung (K7), mehrere Runden (K8) ──

    #[tokio::test]
    async fn fill_bedarf_bestaetigung_und_geht_an_gebundenes_fenster() {
        // K7: desktop-Ziel mit window_id "w2" — fill darf nur dieses Fenster ändern.
        let (state, _, d_req) = state_with(
            vec![],
            vec![
                doc_snapshot("alt"),                       // observe
                json!({ "content": [{ "type": "text", "text": "filled" }] }), // desktop_fill
                doc_snapshot("neu: drei Termine"),         // re-observe
            ],
        );
        let run_id = start_run(&state, "desktop").await;

        let r0 = computer_use_action_impl(&state, &run_id, "step-1", json!({"action":"observe","targetId":"doc"}))
            .await
            .unwrap();
        let snap = r0["snapshotId"].as_str().unwrap().to_string();

        // Ohne Bestätigung: needs_user, kein MCP-Aufruf für fill.
        let r1 = computer_use_action_impl(&state, &run_id, "step-2", json!({"action":"fill","targetId":"doc","snapshotId":snap,"ref":"e2","text":"drei Termine"}))
            .await
            .unwrap();
        assert_eq!(r1["status"], "needs_user");
        assert!(d_req.lock().unwrap().iter().all(|(m, _)| m != "desktop_fill"));

        // Bestätigen → fill läuft, gebunden an windowId w2.
        let r2 = computer_use_confirm_impl(&state, &run_id, "step-2", true).await.unwrap();
        assert_eq!(r2["status"], "observed");
        let reqs = d_req.lock().unwrap();
        let fills: Vec<&(String, Value)> = reqs.iter().filter(|(m, _)| m == "desktop_fill").collect();
        assert_eq!(fills.len(), 1);
        assert_eq!(fills[0].1["windowId"], "w2");
        assert_eq!(fills[0].1["text"], "drei Termine");
    }

    #[tokio::test]
    async fn fill_abgelehnt_gibt_denied_ohne_mcp() {
        let (state, _, d_req) = state_with(
            vec![],
            vec![doc_snapshot("alt")],
        );
        let run_id = start_run(&state, "desktop").await;
        let r0 = computer_use_action_impl(&state, &run_id, "step-1", json!({"action":"observe","targetId":"doc"}))
            .await
            .unwrap();
        let snap = r0["snapshotId"].as_str().unwrap().to_string();
        computer_use_action_impl(&state, &run_id, "step-2", json!({"action":"fill","targetId":"doc","snapshotId":snap,"ref":"e2","text":"x"}))
            .await
            .unwrap();
        let r = computer_use_confirm_impl(&state, &run_id, "step-2", false).await.unwrap();
        assert_eq!(r["status"], "denied");
        assert!(d_req.lock().unwrap().iter().all(|(m, _)| m != "desktop_fill"));
    }

    #[tokio::test]
    async fn k8_mehrere_runden_und_fill_genau_einmal() {
        // K8: mehr als drei Runden überstehen; derselbe fill-Aufruf (toolCallId)
        // landet genau einmal im Dokument.
        let (state, b_req, d_req) = state_with(
            (0..20).map(|_| snapshot_text("Woche")).collect(),
            vec![
                doc_snapshot("leer"),
                json!({ "content": [{ "type": "text", "text": "filled" }] }),
                doc_snapshot("drei Termine eingetragen"),
                doc_snapshot("drei Termine eingetragen"),
            ],
        );
        let run_id = start_run(&state, "browser").await;
        // 4 Runden observe am Browser (> 3 Runden des alten Limits).
        for i in 0..4 {
            let r = computer_use_action_impl(&state, &run_id, &format!("b-{i}"), json!({"action":"observe","targetId":"calendar"}))
                .await
                .unwrap();
            assert_eq!(r["status"], "observed");
        }
        // Ein aktiver Lauf pro Gerät: Browser-Lauf beenden, dann Desktop-Lauf.
        let run_id2 = {
            let mut runs = state.runs.lock().await;
            runs.get_mut(&run_id).unwrap().active = false;
            drop(runs);
            start_run(&state, "desktop").await
        };
        let _ = b_req;
        let r0 = computer_use_action_impl(&state, &run_id2, "d-0", json!({"action":"observe","targetId":"doc"}))
            .await
            .unwrap();
        let snap = r0["snapshotId"].as_str().unwrap().to_string();
        let fill = json!({"action":"fill","targetId":"doc","snapshotId":snap,"ref":"e2","text":"drei Termine"});
        let _ = computer_use_action_impl(&state, &run_id2, "d-1", fill.clone()).await.unwrap();
        computer_use_confirm_impl(&state, &run_id2, "d-1", true).await.unwrap();
        // Erneute Zustellung (z. B. Resume wiederholt): kein zweites fill.
        computer_use_confirm_impl(&state, &run_id2, "d-1", true).await.err(); // keine Pending mehr
        let reqs = d_req.lock().unwrap();
        let fills = reqs.iter().filter(|(m, _)| m == "desktop_fill").count();
        assert_eq!(fills, 1);
    }

    #[test]
    fn parse_snapshot_kuerzt_elemente() {
        let mut text = String::new();
        for i in 0..100 {
            text.push_str(&format!("[ref=e{i}] Element {i}\n"));
        }
        let value = json!({ "content": [{ "type": "text", "text": text }] });
        let elements = parse_snapshot(&value);
        assert_eq!(elements.len(), MAX_ELEMENTS);
        assert_eq!(elements[0]["ref"], "e0");
    }
}
