//! Notices a running call from which programs use microphone and speakers.
//! Nothing is listened to, stored or logged.

use std::time::{Duration, Instant};

const ASK_AFTER: Duration = Duration::from_secs(10);
/// Shorter breaks belong to the same call.
const OVER_AFTER: Duration = Duration::from_secs(60);

/// Bundle ids; their helper processes add a suffix.
const CALL_APPS: [&str; 20] = [
    "us.zoom.xos",
    "com.microsoft.teams",
    "com.microsoft.teams2",
    "com.cisco.webexmeetingsapp",
    "Cisco-Systems.Spark",
    "com.apple.FaceTime",
    "com.apple.avconferenced", // plays and records for FaceTime
    "com.tinyspeck.slackmacgap",
    "com.hnc.Discord",
    "org.whispersystems.signal-desktop",
    "net.whatsapp.WhatsApp",
    "com.apple.Safari",
    "com.apple.WebKit", // plays and records for Safari
    "com.google.Chrome",
    "org.mozilla.firefox",
    "com.microsoft.edgemac",
    "com.brave.Browser",
    "company.thebrowser.Browser",
    "com.vivaldi.Vivaldi",
    "com.operasoftware.Opera",
];

/// What one process does with the sound devices.
pub struct AudioUse {
    pub app_id: String,
    pub input: bool,
    pub output: bool,
}

#[derive(Default)]
pub struct Calls {
    since: Option<Instant>,
    last: Option<Instant>,
    is_active: bool,
}

impl Calls {
    /// `Some(true)` once per call, `Some(false)` when it is over.
    pub fn update(&mut self, using_audio: &[AudioUse], now: Instant) -> Option<bool> {
        if is_call(using_audio) {
            self.last = Some(now);
            let since = *self.since.get_or_insert(now);
            if !self.is_active && now - since >= ASK_AFTER {
                self.is_active = true;
                return Some(true);
            }
            return None;
        }
        if !self.is_active {
            self.since = None;
            return None;
        }
        if self.last.is_some_and(|last| now - last < OVER_AFTER) {
            return None;
        }
        *self = Self::default();
        Some(false)
    }
}

/// One program uses both. Its processes count together: some split the two.
fn is_call(using_audio: &[AudioUse]) -> bool {
    CALL_APPS.iter().any(|app| {
        let does = |sound: fn(&AudioUse) -> bool| {
            using_audio.iter().any(|process| sound(process) && belongs_to(&process.app_id, app))
        };
        does(|process| process.input) && does(|process| process.output)
    })
}

fn belongs_to(app_id: &str, app: &str) -> bool {
    app_id.strip_prefix(app).is_some_and(|rest| rest.is_empty() || rest.starts_with('.'))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn using(app_id: &str, input: bool, output: bool) -> AudioUse {
        AudioUse { app_id: app_id.into(), input, output }
    }

    fn zoom() -> Vec<AudioUse> {
        vec![using("us.zoom.xos", true, true)]
    }

    /// What a new watcher says after watching the same programs for ten seconds.
    fn asks_for(programs: &[AudioUse]) -> bool {
        let (mut calls, start) = (Calls::default(), Instant::now());
        assert_eq!(calls.update(programs, start), None);
        calls.update(programs, start + Duration::from_secs(10)) == Some(true)
    }

    #[test]
    fn asks_after_ten_seconds_in_a_call() {
        let (mut calls, start) = (Calls::default(), Instant::now());
        assert_eq!(calls.update(&zoom(), start), None);
        assert_eq!(calls.update(&zoom(), start + Duration::from_secs(9)), None);
        assert_eq!(calls.update(&zoom(), start + Duration::from_secs(10)), Some(true));
    }

    #[test]
    fn a_ringtone_does_not_add_up() {
        let (mut calls, start) = (Calls::default(), Instant::now());
        for second in (0..60).step_by(3) {
            let programs = if second % 6 == 0 { zoom() } else { Vec::new() };
            assert_eq!(calls.update(&programs, start + Duration::from_secs(second)), None);
        }
    }

    #[test]
    fn asks_once_per_call() {
        let (mut calls, start) = (Calls::default(), Instant::now());
        let questions = (0..3_600)
            .step_by(3)
            .filter(|second| calls.update(&zoom(), start + Duration::from_secs(*second)).is_some())
            .count();
        assert_eq!(questions, 1);
    }

    #[test]
    fn a_short_break_is_the_same_call() {
        let at = |start: Instant, second| start + Duration::from_secs(second);
        let (mut calls, start) = (Calls::default(), Instant::now());
        calls.update(&zoom(), start);
        assert_eq!(calls.update(&zoom(), at(start, 10)), Some(true));
        assert_eq!(calls.update(&[], at(start, 69)), None);
        assert_eq!(calls.update(&zoom(), at(start, 70)), None);
        assert_eq!(calls.update(&zoom(), at(start, 90)), None);
        assert_eq!(calls.update(&[], at(start, 149)), None);
        assert_eq!(calls.update(&[], at(start, 150)), Some(false));
        // The next call is a new one.
        assert_eq!(calls.update(&zoom(), at(start, 200)), None);
        assert_eq!(calls.update(&zoom(), at(start, 210)), Some(true));
    }

    #[test]
    fn ignores_dictation_and_music() {
        assert!(!asks_for(&[using("com.google.Chrome.helper", true, false)]));
        assert!(!asks_for(&[using("com.google.Chrome.helper", false, true)]));
        // Dictating into one program while another one plays music.
        assert!(!asks_for(&[using("com.google.Chrome", true, false), using("com.apple.Safari", false, true)]));
    }

    #[test]
    fn recognises_browser_calls() {
        assert!(asks_for(&[using("com.google.Chrome.helper", true, true)]));
        assert!(asks_for(&[using("com.apple.WebKit.GPU", true, true)]));
        assert!(asks_for(&[
            using("org.mozilla.firefox", false, true),
            using("org.mozilla.firefox.plugincontainer", true, false),
        ]));
    }

    #[test]
    fn ignores_unknown_programs_and_ourselves() {
        for app_id in ["com.apple.garageband", "de.gruenerator.desktop", "com.google.ChromeRemoteDesktop", ""] {
            assert!(!asks_for(&[using(app_id, true, true)]), "{app_id}");
        }
    }
}
