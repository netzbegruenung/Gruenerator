//! Stands in for `capture.rs` where the app cannot record system audio yet.

use super::{calls::AudioUse, Chunk};

pub fn supported() -> bool {
    false
}

pub fn using_audio() -> Vec<AudioUse> {
    Vec::new()
}

pub struct Capture;

impl Capture {
    pub fn start(_on_audio: impl FnMut(Chunk) + Send + 'static) -> Result<Self, String> {
        Err("Die Meeting-Aufnahme gibt es bisher nur auf dem Mac.".into())
    }
}
