//! Die Regeln laufen gegen ein echtes, eigens gestartetes Chrome und eine lokale
//! Testseite: `cargo test -- --ignored`. Ohne Chrome laufen nur die reinen Tests.

use super::*;
use std::io::{Read, Write};
use std::process::{Child, Command, Stdio};

const CALENDAR: &str = r##"<!doctype html><title>Kalender</title>
<nav><a href="/zweite">Zweite Seite</a><a href="#">Sprungmarke</a></nav>
<main><h1>14.–20. Dezember 2026</h1><button id=next>Nächste Woche</button>
<label>Passwort <input type=password value="GEHEIM-1"></label>
<label>Notiz <textarea>GEHEIM-2</textarea></label></main>
<script>window.clicks=0; next.onclick=()=>{ clicks++; fetch('/geklickt');
 if (location.search !== '?stur') setTimeout(()=>{document.querySelector('h1').textContent='21.–27. Dezember 2026'},150) }</script>"##;

struct Fixture {
    chrome: Child,
    dir: PathBuf,
    base: String,
    clicks: Arc<std::sync::atomic::AtomicUsize>,
    asked: Arc<std::sync::Mutex<Vec<Question>>>,
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = self.chrome.kill();
        let _ = self.chrome.wait();
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

fn serve(clicks: Arc<std::sync::atomic::AtomicUsize>) -> String {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let elsewhere = base.replace("127.0.0.1", "localhost");
    std::thread::spawn(move || {
        for mut stream in listener.incoming().flatten() {
            let (clicks, elsewhere) = (clicks.clone(), elsewhere.clone());
            std::thread::spawn(move || {
                let mut buffer = [0; 4096];
                let read = stream.read(&mut buffer).unwrap_or(0);
                let request = String::from_utf8_lossy(&buffer[..read]).to_string();
                let path = request.split(' ').nth(1).unwrap_or("/");
                let mut head = "200 OK\r\nContent-Type: text/html; charset=utf-8".to_string();
                let body = match path {
                    "/geklickt" => {
                        clicks.fetch_add(1, Ordering::SeqCst);
                        String::new()
                    }
                    "/zweite" => "<main><h1>Zweite Seite</h1></main>".into(),
                    "/weiter" => {
                        head = format!("302 Found\r\nLocation: {elsewhere}/zweite");
                        String::new()
                    }
                    "/heraus" => {
                        head = format!("302 Found\r\nLocation: {elsewhere}/geklickt");
                        String::new()
                    }
                    "/lang" => format!("<main>{}</main>", (1..=120).map(|i| format!("<p>Absatz {i}</p>")).collect::<String>()),
                    _ => CALENDAR.into(),
                };
                let _ = write!(stream, "HTTP/1.1 {head}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
            });
        }
    });
    base
}

/// `answer` steht für die Person vor dem Dialog.
async fn start(answer: fn(&Question) -> bool) -> (Fixture, Arc<Run>) {
    let dir = std::env::temp_dir().join(format!("gruenerator-chrome-{}", uuid::Uuid::new_v4()));
    let bin = std::env::var("CHROME_BIN")
        .unwrap_or_else(|_| "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome".into());
    let chrome = Command::new(bin)
        .args(["--headless=new", "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check", "--use-mock-keychain"])
        .arg(format!("--user-data-dir={}", dir.display()))
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .expect("Chrome startet nicht");
    let clicks = Arc::default();
    let asked: Arc<std::sync::Mutex<Vec<Question>>> = Arc::default();
    let fixture = Fixture { chrome, base: serve(Arc::clone(&clicks)), dir, clicks, asked: asked.clone() };
    for _ in 0..100 {
        if std::fs::read_to_string(fixture.dir.join("DevToolsActivePort")).is_ok_and(|s| s.lines().count() > 1) {
            break;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    let tab = ChromeTab::open(&fixture.dir).await.unwrap();
    let ask: Ask = Box::new(move |question| {
        let approved = answer(&question);
        asked.lock().unwrap().push(question);
        Box::pin(async move { approved })
    });
    (fixture, Arc::new(Run::new(tab, ask)))
}

fn navigate(url: String) -> Value {
    json!({ "action": "navigate", "url": url })
}

fn observe() -> Value {
    json!({ "action": "observe" })
}

fn click(seen: &Value, text: &str) -> Value {
    let element = seen["elements"].as_array().unwrap().iter().find(|e| e["text"] == text).expect(text);
    json!({ "action": "click", "snapshotId": seen["snapshotId"], "ref": element["ref"] })
}

impl Fixture {
    fn clicks(&self) -> usize {
        self.clicks.load(Ordering::SeqCst)
    }
    fn questions(&self) -> usize {
        self.asked.lock().unwrap().len()
    }
}

#[test]
fn only_plain_web_links_are_followed_without_asking() {
    let page = "https://a.de/x?y=1";
    assert!(leads_elsewhere(page, "https://a.de/z"));
    for href in ["https://a.de/x?y=1#abschnitt", "javascript:senden()", "mailto:a@b.de", ""] {
        assert!(!leads_elsewhere(page, href), "{href}");
    }
}

#[test]
fn only_web_addresses_have_a_site() {
    assert_eq!(web_origin("https://a.de:443/x").as_deref(), Some("https://a.de"));
    for url in ["file:///etc/passwd", "chrome://settings", "javascript:1", "data:text/html,x"] {
        assert_eq!(web_origin(url), None, "{url}");
    }
}

#[test]
fn dialogs_show_foreign_text_on_one_plain_line() {
    assert_eq!(plain("Weiter\n\nAlles\u{202e} gut\u{200b}\t!", 50), "Weiter Alles gut !");
    assert_eq!(plain("abcdef", 4), "abcd … (und 2 weitere Zeichen)");
    assert_eq!(shown("https://bücher.de/a\nb?q=ü"), "https://xn--bcher-kva.de/ab?q=%C3%BC");
}

#[test]
fn parameters_and_credentials_count_as_data() {
    assert_eq!(carries_data("https://a.de/x#y"), None);
    for url in ["https://a.de/?x=1", "https://name@a.de/", "https://a.de/?"] {
        assert!(carries_data(url).is_some(), "{url}");
    }
}

#[test]
fn an_observation_stays_within_its_limits() {
    let elements = (0..200)
        .map(|i| Element { backend_id: i, role: "text".into(), name: "ä".repeat(240), href: None })
        .collect();
    let document = Document { url: "https://a.de/geheimer-pfad?token=1".into(), loader_id: "l".into() };
    let seen = Progress::default().observe(document, elements, None);
    let bytes: usize = seen["elements"].as_array().unwrap().iter().map(|e| e["text"].as_str().unwrap().len()).sum();
    assert!(bytes <= MAX_TEXT_BYTES);
    assert!(!seen.to_string().contains("token") && !seen.to_string().contains("geheimer-pfad"));
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "startet Chrome"]
async fn next_week_is_clicked_once_and_read_again() {
    let (page, run) = start(|_| true).await;
    let seen = run.step("1", navigate(page.base.clone())).await;
    assert_eq!(seen["elements"][0]["text"], "14.–20. Dezember 2026", "{seen}");
    assert!(!seen.to_string().contains("GEHEIM"), "{seen}");

    let next = click(&seen, "Nächste Woche");
    let after = run.step("2", next.clone()).await;
    assert_eq!(after["elements"][0]["text"], "21.–27. Dezember 2026", "{after}");
    // Dasselbe Ereignis noch einmal zugestellt, dann dieselbe Kennung mit anderer Aktion.
    assert_eq!(run.step("2", next.clone()).await, after);
    assert_eq!(run.step("2", observe()).await["status"], "denied");
    // Die alte Momentaufnahme gilt nicht mehr.
    assert_eq!(run.step("3", next).await["status"], "stale_target");
    assert_eq!((page.clicks(), page.questions()), (1, 2));
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "startet Chrome"]
async fn an_ignored_click_shows_the_old_week() {
    let (page, run) = start(|_| true).await;
    let seen = run.step("1", navigate(format!("{}/?stur", page.base))).await;
    let after = run.step("2", click(&seen, "Nächste Woche")).await;
    assert_eq!(after["elements"][0]["text"], "14.–20. Dezember 2026");
    assert_eq!(page.clicks(), 1);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "startet Chrome"]
async fn a_refusal_holds_and_nothing_is_clicked() {
    let (page, run) = start(|q| matches!(q, Question::OpenSite { origin, .. } if origin.contains("127.0.0.1"))).await;
    assert_eq!(run.step("0", observe()).await["status"], "stale_target");
    let seen = run.step("1", navigate(page.base.clone())).await;
    for id in ["2", "3"] {
        assert_eq!(run.step(id, click(&seen, "Nächste Woche")).await["status"], "denied");
    }
    assert_eq!((page.clicks(), page.questions()), (0, 2));
    // Weiterleitung auf eine nicht freigegebene Website: sie wird nicht einmal angefragt.
    let elsewhere = run.step("4", navigate(format!("{}/heraus", page.base))).await;
    assert_eq!(elsewhere["status"], "denied", "{elsewhere}");
    assert!(elsewhere["elements"].is_null());
    assert_eq!((page.clicks(), page.questions()), (0, 3));
    assert_eq!(run.step("5", navigate("file:///etc/hosts".into())).await["status"], "denied");
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "startet Chrome"]
async fn an_approved_redirect_is_followed() {
    let (page, run) = start(|_| true).await;
    let seen = run.step("1", navigate(format!("{}/weiter", page.base))).await;
    assert_eq!(seen["elements"][0]["text"], "Zweite Seite", "{seen}");
    assert_eq!(page.questions(), 2);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "startet Chrome"]
async fn a_new_address_with_parameters_is_shown_first() {
    let (page, run) = start(|q| !matches!(q, Question::OpenAddress { url, .. } if url.ends_with("?b"))).await;
    // Die erste Adresse steht schon im Dialog zur Website, danach fragt jede neue einmal.
    for (id, path, status, questions) in [
        ("1", "/?a", "observed", 1),
        ("2", "/?a#x", "observed", 1),
        ("3", "/lang", "observed", 1),
        ("4", "/?b", "denied", 2),
        ("5", "/?b", "denied", 2),
        ("6", "/?c", "observed", 3),
    ] {
        let seen = run.step(id, navigate(format!("{}{path}", page.base))).await;
        assert_eq!((seen["status"].as_str(), page.questions()), (Some(status), questions), "{path}: {seen}");
    }
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "startet Chrome"]
async fn links_on_an_allowed_site_need_no_question_but_anchors_do() {
    let (page, run) = start(|q| matches!(q, Question::OpenSite { .. })).await;
    let seen = run.step("1", navigate(page.base.clone())).await;
    assert_eq!(run.step("2", click(&seen, "Sprungmarke")).await["status"], "denied");
    let second = run.step("3", click(&seen, "Zweite Seite")).await;
    assert_eq!(second["elements"][0]["text"], "Zweite Seite", "{second}");
    assert_eq!(page.questions(), 2);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "startet Chrome"]
async fn scroll_reads_on_and_the_budget_ends_the_run() {
    let (page, run) = start(|_| true).await;
    let first = run.step("1", navigate(format!("{}/lang", page.base))).await;
    let scroll = json!({ "action": "scroll" });
    let second = run.step("2", scroll.clone()).await;
    let third = run.step("3", scroll).await;
    assert_eq!(first["elements"][49]["text"], "Absatz 50");
    assert_eq!(second["elements"][0]["text"], "Absatz 51");
    assert_eq!(third["elements"].as_array().unwrap().len(), 20);
    for i in 4..=MAX_CALLS {
        assert_eq!(run.step(&i.to_string(), observe()).await["status"], "observed");
    }
    assert_eq!(run.step("zu viel", observe()).await["status"], "cancelled");
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "startet Chrome"]
async fn stopping_during_the_question_prevents_the_click() {
    let (page, mut run) = start(|_| true).await;
    let slow: Ask = Box::new(|q| {
        Box::pin(async move {
            if matches!(q, Question::Click { .. }) {
                tokio::time::sleep(Duration::from_secs(3)).await;
            }
            true
        })
    });
    Arc::get_mut(&mut run).unwrap().ask = slow;
    let seen = run.step("1", navigate(page.base.clone())).await;
    let (running, action) = (run.clone(), click(&seen, "Nächste Woche"));
    let step = tokio::spawn(async move { running.step("2", action).await });
    tokio::time::sleep(Duration::from_secs(1)).await;
    run.stopped.send_replace(true);
    assert_eq!(step.await.unwrap()["status"], "cancelled");
    tokio::time::sleep(Duration::from_secs(3)).await;
    assert_eq!(page.clicks(), 0);
    assert_eq!(run.step("3", observe()).await["status"], "cancelled");
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "startet Chrome"]
async fn a_closed_chrome_is_reported() {
    let (mut page, run) = start(|_| true).await;
    run.step("1", navigate(page.base.clone())).await;
    let _ = page.chrome.kill();
    let gone = run.step("2", observe()).await;
    assert_eq!(gone["status"], "outcome_unknown");
    assert!(gone["note"].as_str().unwrap().contains("Chrome"), "{gone}");
}
