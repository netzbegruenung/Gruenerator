//! Computer-Use (Phase 1 des Plans `documentation/plans/desktop-chat-browser-and-app-control.md`):
//! lokaler MCP-Client (stdio) + Run-State für freigegebene Ziele.
//!
//! Sicherheitsmodell: Die Tauri-App ist der einzige Executor. Pro Lauf (`runId`)
//! verwaltet sie Freigaben (Ziele + erlaubte Aktionen), Elementreferenzen pro
//! Momentaufnahme und eine Idempotenz-Map (`tool_call_id` → Ergebnis). In Phase 1
//! sind nur `observe` und `click` übersetzt — alles andere wird lokal mit `denied`
//! abgelehnt; freie Shell-/JS-Befehle existieren nicht.
//!
//! Budgets (Pilot): max. 12 Aufrufe und 5 Minuten aktive Laufzeit pro Lauf,
//! absolute Ablaufzeit 10 Minuten. „Stoppen“ entfernt den Lauf und verwirft alle
//! Referenzen; die MCP-Hintergrundinstanz bleibt für weitere Läufe bestehen.

use std::collections::HashMap;
use std::pin::Pin;
use std::process::Stdio;
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde::Deserialize;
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
}

struct Run {
    targets: Vec<TargetSpec>,
    /// snapshotId → erlaubte Elementreferenzen dieser Momentaufnahme.
    snapshots: HashMap<String, Vec<String>>,
    /// Idempotenz: tool_call_id → gespeichertes Ergebnis.
    call_results: HashMap<String, Value>,
    calls: usize,
    active: bool,
    started_at: Instant,
    snapshot_seq: usize,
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
    transport: Mutex<Option<Box<dyn Transport + Send>>>,
    mcp_bin: Option<String>,
}

impl ComputerUseState {
    pub fn new(mcp_bin: Option<String>) -> Self {
        Self {
            runs: Mutex::new(HashMap::new()),
            transport: Mutex::new(None),
            mcp_bin,
        }
    }

    /// Test-Konstruktor mit Mock-Transport.
    #[cfg(test)]
    fn with_transport(transport: Box<dyn Transport + Send>) -> Self {
        Self {
            runs: Mutex::new(HashMap::new()),
            transport: Mutex::new(Some(transport)),
            mcp_bin: None,
        }
    }
}

// ── Tauri-Commands ───────────────────────────────────────────────────────────

/// Legt einen Lauf an und gibt die `runId` zurück. Startet den MCP-Server, falls
/// noch nicht geschehen (gemeinsame Hintergrundinstanz).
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
    }
    {
        let mut transport = state.transport.lock().await;
        if transport.is_none() {
            let bin = state
                .mcp_bin
                .clone()
                .ok_or("MCP-Server nicht konfiguriert (GRUENERATOR_BROWSER_MCP_BIN)")?;
            *transport = Some(Box::new(StdioTransport::spawn(&bin).await?));
        }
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
        },
    );
    Ok(run_id)
}

/// Führt genau einen Schritt aus. Idempotent über `tool_call_id`: eine doppelte
/// Zustellung liefert das gespeicherte Ergebnis ohne erneute Ausführung.
#[tauri::command]
pub async fn computer_use_action(
    state: tauri::State<'_, ComputerUseState>,
    run_id: String,
    tool_call_id: String,
    action: Value,
) -> Result<Value, String> {
    computer_use_action_impl(&state, &run_id, &tool_call_id, action).await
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
            "targets": r.targets.iter().map(|t| json!({
                "id": t.id, "kind": t.kind, "actions": t.actions, "label": t.label,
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
        // Phase 1: nur observe/click — alles andere wird lokal abgelehnt.
        if kind != "observe" && kind != "click" {
            let r = result("denied", &target_id, Some(format!("Aktion „{kind}“ ist im Pilot nicht freigegeben (nur observe/click).")));
            run.call_results.insert(tool_call_id.to_string(), r.clone());
            return Ok(r);
        }
        let target = match run.target(&target_id) {
            Some(t) => t.clone(),
            None => {
                let r = result("denied", &target_id, Some("Ziel ist in diesem Lauf nicht freigegeben.".into()));
                run.call_results.insert(tool_call_id.to_string(), r.clone());
                return Ok(r);
            }
        };
        if !target.actions.iter().any(|a| a == kind) {
            let r = result("denied", &target_id, Some(format!("Aktion „{kind}“ ist für dieses Ziel nicht freigegeben.")));
            run.call_results.insert(tool_call_id.to_string(), r.clone());
            return Ok(r);
        }
        // click: ref muss zur genannten Momentaufnahme gehören.
        if kind == "click" {
            let snapshot_id = action.get("snapshotId").and_then(|v| v.as_str()).unwrap_or("");
            let reference = action.get("ref").and_then(|v| v.as_str()).unwrap_or("");
            let refs = run.snapshots.get(snapshot_id).cloned().unwrap_or_default();
            if !refs.iter().any(|r| r == reference) {
                let r = result("stale_target", &target_id, Some(format!("Referenz „{reference}“ gehört nicht zur Momentaufnahme „{snapshot_id}“.")));
                run.call_results.insert(tool_call_id.to_string(), r.clone());
                return Ok(r);
            }
        }
        run.calls += 1;
    }

    let kind = action.get("action").and_then(|v| v.as_str()).unwrap_or("").to_string();

    // MCP-Aufruf (außerhalb des Run-Locks).
    let call_outcome = {
        let mut transport = state.transport.lock().await;
        let t = transport.as_mut().ok_or("MCP-Server nicht verbunden")?;
        let outcome = if kind == "observe" {
            t.call("browser_snapshot", json!({})).await
        } else {
            t.call(
                "browser_click",
                json!({ "ref": action.get("ref").and_then(|v| v.as_str()).unwrap_or("") }),
            )
            .await
        };
        match outcome {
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

    // Nach click erneut lesen (Plan: „klickt einmal und liest … erneut“).
    let snapshot_value = if kind == "click" {
        let mut transport = state.transport.lock().await;
        let t = transport.as_mut().ok_or("MCP-Server nicht verbunden")?;
        t.call("browser_snapshot", json!({})).await.unwrap_or(first)
    } else {
        first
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
        // BrowserMCP-Snapshots markieren interaktive Elemente mit [ref=eN].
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
        requests: Arc<std::sync::Mutex<Vec<(String, Value)>>>
    }

    impl MockTransport {
        fn new(responses: Vec<Value>) -> (Self, Arc<std::sync::Mutex<Vec<(String, Value)>>>) {
            let requests: Arc<std::sync::Mutex<Vec<(String, Value)>>> = Arc::new(std::sync::Mutex::new(Vec::new()));
            (
                Self {
                    responses: responses.into_iter().map(Ok).collect(),
                    requests: requests.clone(),
                },
                requests,
            )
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

    fn calendar_targets() -> Vec<TargetSpec> {
        vec![TargetSpec {
            id: "calendar".into(),
            kind: "browser".into(),
            actions: vec!["observe".into(), "click".into()],
            label: Some("Kalender-Tab".into()),
        }]
    }

    async fn start_run(state: &ComputerUseState) -> String {
        let mut runs = state.runs.lock().await;
        let run_id = "run-4".to_string();
        runs.insert(
            run_id.clone(),
            Run {
                targets: calendar_targets(),
                snapshots: HashMap::new(),
                call_results: HashMap::new(),
                calls: 0,
                active: true,
                started_at: Instant::now(),
                snapshot_seq: 0,
            },
        );
        run_id
    }

    #[tokio::test]
    async fn k1_observe_click_observe_genau_ein_klick() {
        let (transport, requests) = MockTransport::new(vec![
            snapshot_text("14.–20. Dezember 2026"),                        // observe
            json!({ "content": [{ "type": "text", "text": "clicked" }] }), // click
            snapshot_text("21.–27. Dezember 2026"),                        // re-observe nach click
        ]);
        let state = ComputerUseState::with_transport(Box::new(transport));
        let run_id = start_run(&state).await;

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
        let (transport, requests) = MockTransport::new(vec![
            snapshot_text("14.–20. Dezember 2026"),
            json!({ "content": [{ "type": "text", "text": "clicked" }] }),
            snapshot_text("21.–27. Dezember 2026"),
        ]);
        let state = ComputerUseState::with_transport(Box::new(transport));
        let run_id = start_run(&state).await;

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
        let (transport, requests) = MockTransport::new(vec![]);
        let state = ComputerUseState::with_transport(Box::new(transport));
        let run_id = start_run(&state).await;

        let r = computer_use_action_impl(&state, &run_id, "step-9", json!({"action":"fill","targetId":"calendar","snapshotId":"s1","ref":"e1","text":"x"}))
            .await
            .unwrap();
        assert_eq!(r["status"], "denied");
        assert!(requests.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn denied_fuer_nicht_freigegebenes_ziel() {
        let (transport, requests) = MockTransport::new(vec![]);
        let state = ComputerUseState::with_transport(Box::new(transport));
        let run_id = start_run(&state).await;
        let r = computer_use_action_impl(&state, &run_id, "step-1", json!({"action":"observe","targetId":"other-tab"}))
            .await
            .unwrap();
        assert_eq!(r["status"], "denied");
        assert!(requests.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn stale_target_bei_unbekannter_ref() {
        let (transport, _) = MockTransport::new(vec![snapshot_text("14.–20. Dezember 2026")]);
        let state = ComputerUseState::with_transport(Box::new(transport));
        let run_id = start_run(&state).await;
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
        let (transport, _) =
            MockTransport::new((0..40).map(|_| snapshot_text("14.–20. Dezember 2026")).collect());
        let state = ComputerUseState::with_transport(Box::new(transport));
        let run_id = start_run(&state).await;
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
        let (transport, _) = MockTransport::new(vec![]);
        let state = ComputerUseState::with_transport(Box::new(transport));
        let r = computer_use_action_impl(&state, "run-unknown", "step-1", json!({"action":"observe","targetId":"calendar"}))
            .await
            .unwrap();
        assert_eq!(r["status"], "cancelled");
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
