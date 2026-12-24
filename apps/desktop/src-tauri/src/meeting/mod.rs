//! Records a meeting on this computer: microphone and system audio, into a
//! local file. The page starts, stops and evaluates; it never sees a path.

mod calls;
#[cfg_attr(not(target_os = "macos"), path = "capture_unsupported.rs")]
mod capture;
mod spool;

use std::io;
use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::ipc::Response;
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_notification::NotificationExt;

use crate::computer_use::only_main;
use calls::Calls;
use spool::{Recording, Spool};

pub const TRAY_ID: &str = "main";
/// ⌃⌥⌘M. Global, so it also works during the call.
const SHORTCUT: &str = "Control+Alt+Super+KeyM";
const SAMPLES_PER_SECOND: u64 = 16_000;
/// Longer than switching to other headphones takes.
const INTERRUPTED_AFTER: Duration = Duration::from_secs(5);
const NO_SPACE: &str = "Der Speicherplatz reicht nicht. Mach Platz frei und versuch es noch einmal.";

/// 200 ms of the call: 16 kHz, mono, 16 bit.
pub struct Chunk {
    pub samples: Vec<i16>,
    /// Peaks between 0 and 1.
    pub mic_level: f32,
    pub system_level: f32,
}

type OnAudio = Box<dyn FnMut(Chunk) + Send>;
/// Whatever keeps the recording going until it is dropped.
type Source = Box<dyn Send>;

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Phase {
    #[default]
    Idle,
    Recording,
    Paused,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MeetingStatus {
    phase: Phase,
    id: Option<String>,
    seconds: u64,
    mic_level: f32,
    system_level: f32,
    /// No audio arrives, for example because the microphone was unplugged.
    interrupted: bool,
    /// Why the last recording ended on its own.
    error: Option<String>,
}

#[derive(Default)]
struct Live {
    phase: Phase,
    spool: Option<Spool>,
    samples: u64,
    levels: (f32, f32),
    last_audio: Option<Instant>,
    error: Option<String>,
}

#[derive(Default)]
pub struct Meeting {
    live: Arc<Mutex<Live>>,
    /// Locked for as long as a start or stop takes. Never lock it while holding
    /// `live`: closing the source waits for its last samples.
    source: Arc<Mutex<Option<Source>>>,
    converting: Mutex<()>,
    /// Set while a thread watches for calls; clearing it ends that thread.
    watching: Mutex<Option<Arc<AtomicBool>>>,
}

impl Meeting {
    fn start(
        &self,
        dir: &Path,
        user_id: Option<&str>,
        now: u64,
        on_failure: impl Fn() + Send + 'static,
        open: impl FnOnce(OnAudio) -> Result<Source, String>,
    ) -> Result<String, String> {
        let user_id = user_id.ok_or("Bitte melde dich zuerst an.")?;
        let mut source = lock(&self.source);
        if lock(&self.live).phase != Phase::Idle {
            return Err("Es läuft schon eine Aufnahme.".into());
        }
        *source = None;

        let spool = Spool::create(dir, user_id, now).map_err(|error| describe(&error))?;
        let id = spool.id().to_owned();
        *lock(&self.live) = Live { phase: Phase::Recording, spool: Some(spool), ..Live::default() };

        let (shared, open_source) = (self.live.clone(), self.source.clone());
        let on_audio = move |chunk: Chunk| {
            let mut live = lock(&shared);
            if live.phase != Phase::Recording {
                return;
            }
            let Some(spool) = &mut live.spool else { return };
            if let Err(error) = spool.write(&chunk.samples) {
                *live = Live { error: Some(describe(&error)), ..Live::default() };
                on_failure();
                // Closing the source waits for this very thread, so another one has to.
                let (live, open_source) = (shared.clone(), open_source.clone());
                thread::spawn(move || close_when_idle(&live, &open_source));
                return;
            }
            live.samples += chunk.samples.len() as u64;
            live.levels = (chunk.mic_level, chunk.system_level);
            live.last_audio = Some(Instant::now());
        };
        match open(Box::new(on_audio)) {
            Ok(opened) => {
                *source = Some(opened);
                // Not earlier: opening may wait for a permission dialog.
                lock(&self.live).last_audio.get_or_insert_with(Instant::now);
                Ok(id)
            }
            Err(error) => {
                *lock(&self.live) = Live::default();
                let _ = spool::discard(dir, user_id, &id);
                Err(error)
            }
        }
    }

    fn pause(&self, paused: bool) {
        let mut live = lock(&self.live);
        if live.phase != Phase::Idle {
            live.phase = if paused { Phase::Paused } else { Phase::Recording };
            live.levels = (0.0, 0.0);
            live.last_audio = Some(Instant::now());
        }
    }

    /// Ends the recording and returns its id.
    fn stop(&self) -> Result<String, String> {
        let mut source = lock(&self.source);
        *source = None;
        let live = std::mem::take(&mut *lock(&self.live));
        let error = live.error;
        let spool = live.spool.ok_or_else(|| error.unwrap_or_else(|| "Es läuft keine Aufnahme.".into()))?;
        spool.finish().map_err(|error| describe(&error))
    }

    fn status(&self) -> MeetingStatus {
        let live = lock(&self.live);
        let interrupted = live.phase == Phase::Recording
            && live.last_audio.is_some_and(|heard| heard.elapsed() >= INTERRUPTED_AFTER);
        let levels = if interrupted { (0.0, 0.0) } else { live.levels };
        MeetingStatus {
            phase: live.phase,
            id: live.spool.as_ref().map(|spool| spool.id().to_owned()),
            seconds: live.samples / SAMPLES_PER_SECOND,
            mic_level: levels.0,
            system_level: levels.1,
            interrupted,
            error: live.error.clone(),
        }
    }

    fn unfinished(&self, dir: &Path, user_id: &str) -> Vec<Recording> {
        let mut recordings = spool::unfinished(dir, user_id);
        recordings.retain(|recording| !self.is_running(&recording.id));
        recordings
    }

    fn read(&self, dir: &Path, user_id: &str, id: &str) -> Result<Vec<u8>, String> {
        self.refuse_running(id)?;
        let _one_at_a_time = lock(&self.converting);
        spool::to_m4a(dir, user_id, id).map_err(|error| describe(&error))
    }

    fn discard(&self, dir: &Path, user_id: &str, id: &str) -> Result<(), String> {
        self.refuse_running(id)?;
        let _not_while_reading = lock(&self.converting);
        spool::discard(dir, user_id, id).map_err(|error| describe(&error))
    }

    #[cfg(test)]
    fn fail_writes(&self) {
        lock(&self.live).spool.as_mut().unwrap().fail_writes();
    }

    fn is_running(&self, id: &str) -> bool {
        lock(&self.live).spool.as_ref().is_some_and(|spool| spool.id().eq_ignore_ascii_case(id))
    }

    fn refuse_running(&self, id: &str) -> Result<(), String> {
        match self.is_running(id) {
            true => Err("Die Aufnahme läuft noch.".into()),
            false => Ok(()),
        }
    }
}

#[derive(Debug, PartialEq)]
enum Action {
    Open,
    Stop,
}

/// Never starts a recording: the person has to confirm first that everybody agrees.
fn on_shortcut(phase: Phase) -> Action {
    match phase {
        Phase::Idle => Action::Open,
        Phase::Recording | Phase::Paused => Action::Stop,
    }
}

fn close_when_idle(live: &Mutex<Live>, source: &Mutex<Option<Source>>) {
    let mut source = lock(source);
    // A new recording may have started since.
    if lock(live).phase == Phase::Idle {
        *source = None;
    }
}

/// A panic elsewhere must not make a running recording unstoppable.
fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn describe(error: &io::Error) -> String {
    match error.kind() {
        io::ErrorKind::StorageFull => NO_SPACE.into(),
        io::ErrorKind::NotFound => "Die Aufnahme gibt es nicht mehr.".into(),
        _ => {
            eprintln!("meeting recording: {error}");
            "Die Aufnahme lässt sich nicht speichern oder lesen. Prüf den freien Speicherplatz und versuch es noch einmal.".into()
        }
    }
}

/// Keeps the Mac from falling asleep in the middle of a meeting.
struct Awake(Child);

impl Awake {
    fn start() -> io::Result<Self> {
        let app = std::process::id().to_string();
        Command::new("/usr/bin/caffeinate").args(["-i", "-w", &app]).spawn().map(Self)
    }
}

impl Drop for Awake {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

fn dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_local_data_dir().map_err(|error| error.to_string())?.join("meetings"))
}

fn user_id(app: &AppHandle) -> Result<Option<String>, String> {
    Ok(crate::session::user_id(&app.path().app_data_dir().map_err(|error| error.to_string())?))
}

/// Folder and account of the signed-in person.
fn own(app: &AppHandle) -> Result<(PathBuf, String), String> {
    Ok((dir(app)?, user_id(app)?.ok_or("Bitte melde dich zuerst an.")?))
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |elapsed| elapsed.as_secs())
}

/// Tells the page and shows in the menu bar whether a recording runs.
fn changed(app: &AppHandle) {
    let title = (app.state::<Meeting>().status().phase != Phase::Idle).then_some("● Aufnahme");
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_title(title);
    }
    let _ = app.emit("meeting-changed", ());
}

fn shortcut_pressed(app: &AppHandle) {
    let meeting = app.state::<Meeting>();
    match on_shortcut(meeting.status().phase) {
        Action::Open => {
            crate::show_main_window(app);
            let _ = app.emit("meeting-open", ());
        }
        Action::Stop => {
            // The page evaluates the recording once it hears that it ended.
            if let Err(error) = meeting.stop() {
                eprintln!("could not stop the meeting recording: {error}");
            }
            changed(app);
        }
    }
}

fn watch_calls(app: &AppHandle, is_on: &AtomicBool) {
    let mut calls = Calls::default();
    while is_on.load(Ordering::Relaxed) {
        if let Some(active) = calls.update(&capture::using_audio(), Instant::now()) {
            let _ = app.emit("meeting-call", active);
            if active && app.state::<Meeting>().status().phase == Phase::Idle {
                ask_to_record(app);
            }
        }
        thread::sleep(Duration::from_secs(3));
    }
}

fn ask_to_record(app: &AppHandle) {
    let how = match app.global_shortcut().is_registered(SHORTCUT) {
        true => "Drück ⌃⌥⌘M oder öffne den Grünerator.",
        false => "Öffne den Grünerator.",
    };
    let body = format!("Du bist in einem Gespräch. Aufnehmen? {how}");
    notify(app, &body);
}

fn notify(app: &AppHandle, body: &str) {
    if let Err(error) = app.notification().builder().title("Meeting-Aufnahme").body(body).show() {
        eprintln!("could not notify about the meeting recording: {error}");
    }
}

/// Removes recordings nobody evaluated. The app often stays open for weeks.
pub fn remove_expired_regularly(app: &AppHandle) {
    let Ok(dir) = dir(app) else { return };
    thread::spawn(move || loop {
        spool::remove_expired(&dir, now());
        thread::sleep(Duration::from_secs(60 * 60));
    });
}

/// Quits, but asks first while a recording runs.
pub fn quit(app: &AppHandle) {
    if app.state::<Meeting>().status().phase == Phase::Idle {
        return app.exit(0);
    }
    let quitting = app.clone();
    app.dialog()
        .message("Die Meeting-Aufnahme läuft noch. Trotzdem beenden? Die Aufnahme bleibt gespeichert.")
        .title("Grünerator beenden")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom("Beenden".into(), "Abbrechen".into()))
        .show(move |confirmed| {
            if confirmed {
                quitting.exit(0);
            }
        });
}

// `async`: all of these can wait for the disk, Core Audio or a permission dialog.

#[tauri::command(async)]
pub fn meeting_support(window: WebviewWindow) -> Result<bool, String> {
    only_main(&window)?;
    Ok(capture::supported())
}

#[tauri::command(async)]
pub fn meeting_start(app: AppHandle, window: WebviewWindow, meeting: State<Meeting>) -> Result<String, String> {
    only_main(&window)?;
    let (dir, user_id) = (dir(&app)?, user_id(&app)?);
    let failed = app.clone();
    // Not from the audio thread: `changed` waits for the main thread.
    let on_failure = move || {
        let app = failed.clone();
        thread::spawn(move || {
            changed(&app);
            // The window may be hidden during the call.
            if let Some(error) = app.state::<Meeting>().status().error {
                notify(&app, &format!("Die Aufnahme wurde beendet. {error}"));
            }
        });
    };
    let id = meeting.start(&dir, user_id.as_deref(), now(), on_failure, |on_audio| {
        let capture = capture::Capture::start(on_audio)?;
        Ok(Box::new((capture, Awake::start().ok())))
    })?;
    // Otherwise a backup would outlive the deleted recording.
    if let Err(error) = Command::new("/usr/bin/tmutil").arg("addexclusion").arg(&dir).output() {
        eprintln!("could not keep meeting recordings out of backups: {error}");
    }
    changed(&app);
    Ok(id)
}

#[tauri::command(async)]
pub fn meeting_pause(app: AppHandle, window: WebviewWindow, meeting: State<Meeting>, paused: bool) -> Result<(), String> {
    only_main(&window)?;
    meeting.pause(paused);
    changed(&app);
    Ok(())
}

#[tauri::command(async)]
pub fn meeting_stop(app: AppHandle, window: WebviewWindow, meeting: State<Meeting>) -> Result<String, String> {
    only_main(&window)?;
    let stopped = meeting.stop();
    changed(&app);
    stopped
}

#[tauri::command(async)]
pub fn meeting_status(window: WebviewWindow, meeting: State<Meeting>) -> Result<MeetingStatus, String> {
    only_main(&window)?;
    Ok(meeting.status())
}

#[tauri::command(async)]
pub fn meeting_unfinished(app: AppHandle, window: WebviewWindow, meeting: State<Meeting>) -> Result<Vec<Recording>, String> {
    only_main(&window)?;
    let (dir, user_id) = own(&app)?;
    Ok(meeting.unfinished(&dir, &user_id))
}

/// The recording as M4A.
#[tauri::command(async)]
pub fn meeting_read(app: AppHandle, window: WebviewWindow, meeting: State<Meeting>, id: String) -> Result<Response, String> {
    only_main(&window)?;
    let (dir, user_id) = own(&app)?;
    meeting.read(&dir, &user_id, &id).map(Response::new)
}

#[tauri::command(async)]
pub fn meeting_discard(app: AppHandle, window: WebviewWindow, meeting: State<Meeting>, id: String) -> Result<(), String> {
    only_main(&window)?;
    let (dir, user_id) = own(&app)?;
    meeting.discard(&dir, &user_id, &id)
}

#[tauri::command(async)]
pub fn meeting_shortcut(app: AppHandle, window: WebviewWindow, enabled: bool) -> Result<(), String> {
    only_main(&window)?;
    let shortcuts = app.global_shortcut();
    // The page asks again after every reload.
    if shortcuts.is_registered(SHORTCUT) == enabled {
        return Ok(());
    }
    if !enabled {
        return shortcuts.unregister(SHORTCUT).map_err(|error| error.to_string());
    }
    shortcuts
        .on_shortcut(SHORTCUT, |app, _, event| {
            if event.state == ShortcutState::Pressed {
                let app = app.clone();
                // Stopping waits for the audio, the main thread must not.
                thread::spawn(move || shortcut_pressed(&app));
            }
        })
        .map_err(|_| "Das Tastenkürzel ist schon von einem anderen Programm belegt.".into())
}

#[tauri::command(async)]
pub fn meeting_watch_calls(app: AppHandle, window: WebviewWindow, meeting: State<Meeting>, enabled: bool) -> Result<(), String> {
    only_main(&window)?;
    let mut watching = lock(&meeting.watching);
    // The page asks again after every reload. A new watcher would repeat its question.
    if watching.is_some() == enabled {
        return Ok(());
    }
    if let Some(is_on) = watching.take() {
        is_on.store(false, Ordering::Relaxed);
    }
    if enabled && capture::supported() {
        let is_on = Arc::new(AtomicBool::new(true));
        *watching = Some(is_on.clone());
        let app = app.clone();
        thread::spawn(move || watch_calls(&app, &is_on));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;

    type Speak = Box<dyn FnMut(Chunk) + Send>;

    struct Dir(PathBuf);

    impl Dir {
        fn new() -> Self {
            Self(std::env::temp_dir().join(format!("gruenerator-meeting-{}", uuid::Uuid::new_v4())))
        }
    }

    impl Drop for Dir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn chunk() -> Chunk {
        Chunk { samples: vec![1; 3_200], mic_level: 0.5, system_level: 0.25 }
    }

    /// Starts a recording and hands back what Core Audio would call.
    fn start(meeting: &Meeting, dir: &Dir) -> Result<Speak, String> {
        let (sender, speak) = mpsc::channel();
        meeting.start(&dir.0, Some("u1"), 100, || {}, move |on_audio| {
            sender.send(on_audio).unwrap();
            Ok(Box::new(()))
        })?;
        Ok(speak.recv().unwrap())
    }

    #[test]
    fn counts_only_what_was_recorded() {
        let (meeting, dir) = (Meeting::default(), Dir::new());
        let mut speak = start(&meeting, &dir).unwrap();
        (0..10).for_each(|_| speak(chunk()));
        let status = meeting.status();
        assert_eq!((status.phase, status.seconds), (Phase::Recording, 2));
        assert_eq!((status.mic_level, status.system_level), (0.5, 0.25));

        let id = meeting.stop().unwrap();
        assert_eq!(meeting.status().phase, Phase::Idle);
        let unfinished = meeting.unfinished(&dir.0, "u1");
        assert_eq!((unfinished[0].id.as_str(), unfinished[0].seconds), (id.as_str(), 2));
    }

    /// The other process of `a_killed_app_keeps_the_recording`.
    #[test]
    #[ignore = "records until it is killed"]
    fn records_until_killed() {
        let dir = Dir(std::env::var_os("MEETING_DIR").unwrap().into());
        let meeting = Meeting::default();
        let mut speak = start(&meeting, &dir).unwrap();
        loop {
            speak(chunk());
            thread::sleep(Duration::from_millis(20));
        }
    }

    #[test]
    fn a_killed_app_keeps_the_recording() {
        let dir = Dir::new();
        let mut app = std::process::Command::new(std::env::current_exe().unwrap())
            .args(["--ignored", "--exact", "meeting::tests::records_until_killed"])
            .env("MEETING_DIR", &dir.0)
            .stdout(std::process::Stdio::null())
            .spawn()
            .unwrap();
        let reopened = Meeting::default();
        let recorded = || reopened.unfinished(&dir.0, "u1").first().map_or(0, |recording| recording.seconds);
        let deadline = Instant::now() + Duration::from_secs(20);
        while recorded() < 3 && Instant::now() < deadline {
            thread::sleep(Duration::from_millis(20));
        }
        // SIGKILL, like "Sofort beenden": nothing in the app runs any more.
        app.kill().unwrap();
        app.wait().unwrap();

        let recording = &reopened.unfinished(&dir.0, "u1")[0];
        assert!(recording.seconds >= 3);
        #[cfg(target_os = "macos")]
        assert!(!reopened.read(&dir.0, "u1", &recording.id).unwrap().is_empty());
        reopened.discard(&dir.0, "u1", &recording.id).unwrap();
        assert!(reopened.unfinished(&dir.0, "u1").is_empty());
    }

    #[test]
    fn starts_only_once() {
        let (meeting, dir) = (Meeting::default(), Dir::new());
        let _speak = start(&meeting, &dir).unwrap();
        assert_eq!(start(&meeting, &dir).err().unwrap(), "Es läuft schon eine Aufnahme.");
        meeting.stop().unwrap();
        let _speak = start(&meeting, &dir).unwrap();
    }

    #[test]
    fn says_when_no_audio_arrives() {
        let (meeting, dir) = (Meeting::default(), Dir::new());
        let mut speak = start(&meeting, &dir).unwrap();
        speak(chunk());
        assert!(!meeting.status().interrupted);

        let long_ago = Instant::now() - Duration::from_secs(6);
        lock(&meeting.live).last_audio = Some(long_ago);
        let status = meeting.status();
        assert!(status.interrupted);
        assert_eq!((status.mic_level, status.system_level), (0.0, 0.0));
        speak(chunk());
        assert!(!meeting.status().interrupted);

        // A pause is no interruption, and neither is the moment after it.
        lock(&meeting.live).last_audio = Some(long_ago);
        meeting.pause(true);
        assert!(!meeting.status().interrupted);
        meeting.pause(false);
        assert!(!meeting.status().interrupted);
    }

    #[test]
    fn pause_writes_nothing() {
        let (meeting, dir) = (Meeting::default(), Dir::new());
        let mut speak = start(&meeting, &dir).unwrap();
        (0..5).for_each(|_| speak(chunk()));
        meeting.pause(true);
        (0..5).for_each(|_| speak(chunk()));
        let status = meeting.status();
        assert_eq!((status.phase, status.seconds, status.mic_level), (Phase::Paused, 1, 0.0));
        meeting.pause(false);
        (0..5).for_each(|_| speak(chunk()));
        assert_eq!((meeting.status().phase, meeting.status().seconds), (Phase::Recording, 2));
        meeting.stop().unwrap();
        assert_eq!(meeting.unfinished(&dir.0, "u1")[0].seconds, 2);
        meeting.pause(true);
        assert_eq!(meeting.status().phase, Phase::Idle);
    }

    #[test]
    fn a_full_disk_stops_and_keeps_the_recording() {
        let (meeting, dir) = (Meeting::default(), Dir::new());
        let (stopped, was_stopped) = mpsc::channel();
        let (closed, was_closed) = mpsc::channel();
        /// Tells when the microphone is released.
        struct Microphone(mpsc::Sender<()>);
        impl Drop for Microphone {
            fn drop(&mut self) {
                let _ = self.0.send(());
            }
        }
        let (sender, speak) = mpsc::channel();
        let on_failure = move || stopped.send(()).unwrap();
        meeting
            .start(&dir.0, Some("u1"), 100, on_failure, move |on_audio| {
                sender.send(on_audio).unwrap();
                Ok(Box::new(Microphone(closed)))
            })
            .unwrap();
        let mut speak: Speak = speak.recv().unwrap();
        (0..5).for_each(|_| speak(chunk()));
        meeting.fail_writes();
        speak(chunk());
        speak(chunk());

        was_stopped.recv_timeout(Duration::from_secs(5)).unwrap();
        was_closed.recv_timeout(Duration::from_secs(5)).unwrap();
        let status = meeting.status();
        assert_eq!(status.phase, Phase::Idle);
        assert!(status.error.is_some());
        assert_eq!(meeting.unfinished(&dir.0, "u1")[0].seconds, 1);

        let _speak = start(&meeting, &dir).unwrap();
        assert_eq!(meeting.status().error, None);
    }

    #[test]
    fn a_signed_out_person_cannot_start() {
        let (meeting, dir) = (Meeting::default(), Dir::new());
        let started = meeting.start(&dir.0, None, 100, || {}, |_| panic!("must not listen"));
        assert_eq!(started.unwrap_err(), "Bitte melde dich zuerst an.");
    }

    #[test]
    fn a_failed_start_leaves_nothing_behind() {
        let (meeting, dir) = (Meeting::default(), Dir::new());
        let started = meeting.start(&dir.0, Some("u1"), 100, || {}, |_| Err("kein Mikrofon".into()));
        assert_eq!(started.unwrap_err(), "kein Mikrofon");
        assert_eq!(meeting.status().phase, Phase::Idle);
        assert!(meeting.unfinished(&dir.0, "u1").is_empty());
    }

    #[test]
    fn the_running_recording_is_not_unfinished() {
        let (meeting, dir) = (Meeting::default(), Dir::new());
        let _speak = start(&meeting, &dir).unwrap();
        let id = meeting.status().id.unwrap();
        assert!(meeting.unfinished(&dir.0, "u1").is_empty());
        // Also when the page spells the id differently.
        for id in [id.clone(), id.to_uppercase()] {
            assert_eq!(meeting.read(&dir.0, "u1", &id).unwrap_err(), "Die Aufnahme läuft noch.");
            assert_eq!(meeting.discard(&dir.0, "u1", &id).unwrap_err(), "Die Aufnahme läuft noch.");
        }
        meeting.stop().unwrap();
        meeting.discard(&dir.0, "u1", &id).unwrap();
        assert!(meeting.unfinished(&dir.0, "u1").is_empty());
    }

    #[test]
    fn the_shortcut_opens_the_view_when_idle() {
        assert_eq!(on_shortcut(Phase::Idle), Action::Open);
    }

    #[test]
    fn the_shortcut_stops_a_running_recording() {
        assert_eq!(on_shortcut(Phase::Recording), Action::Stop);
        assert_eq!(on_shortcut(Phase::Paused), Action::Stop);
    }

    #[test]
    fn the_shortcut_is_a_valid_one() {
        assert!(SHORTCUT.parse::<tauri_plugin_global_shortcut::Shortcut>().is_ok());
    }
}
