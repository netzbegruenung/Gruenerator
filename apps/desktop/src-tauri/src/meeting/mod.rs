#[cfg_attr(not(target_os = "macos"), path = "capture_unsupported.rs")]
pub mod capture;
pub mod spool;

/// 200 ms of the call: 16 kHz, mono, 16 bit.
pub struct Chunk {
    pub samples: Vec<i16>,
    /// Peaks between 0 and 1.
    pub mic_level: f32,
    pub system_level: f32,
}
