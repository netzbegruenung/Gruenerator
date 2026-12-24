//! Records microphone and system audio together on macOS 14.4 and later.
//!
//! A process tap for the system audio and the default microphone sit in one
//! private aggregate device. They share a clock that way, so they do not drift
//! apart over a long meeting. Nothing here plays or mutes anything.

use std::ffi::{c_void, CStr};
use std::mem::size_of;
use std::ptr::{null, NonNull};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use audioadapter_buffers::direct::InterleavedSlice;
use block2::RcBlock;
use objc2::rc::{Allocated, Retained};
use objc2::runtime::{AnyClass, AnyObject, Bool};
use objc2::{available, msg_send};
use objc2_core_audio::*;
use objc2_core_audio_types::{AudioBuffer, AudioBufferList, AudioTimeStamp};
use objc2_core_foundation::CFDictionary;
use objc2_foundation::{NSArray, NSDictionary, NSNumber, NSString};
use rtrb::{Consumer, Producer, RingBuffer};
use rubato::{Fft, FixedSync, Resampler};

use super::{calls::AudioUse, Chunk};

const RATE: usize = 16_000;
const CHUNK: usize = RATE / 5;
/// Microphone and system audio at the same moment.
type Frame = [f32; 2];

pub fn supported() -> bool {
    available!(macos = 14.4) && TapApi::load().is_some()
}

/// Dropping it ends the recording, after the last samples were delivered.
pub struct Capture {
    stop: Arc<AtomicBool>,
    worker: Option<JoinHandle<()>>,
}

impl Capture {
    /// Asks for the microphone if needed, so it must not run on the main thread.
    pub fn start(on_audio: impl FnMut(Chunk) + Send + 'static) -> Result<Self, String> {
        if !supported() {
            return Err("Die Meeting-Aufnahme braucht macOS 14.4 oder neuer.".into());
        }
        request_microphone()?;
        let source = Source::open()?;
        let stop = Arc::new(AtomicBool::new(false));
        let stopped = stop.clone();
        let worker = thread::Builder::new()
            .name("meeting-audio".into())
            .spawn(move || record(source, Source::open, &stopped, on_audio))
            .map_err(|error| error.to_string())?;
        Ok(Self { stop, worker: Some(worker) })
    }
}

impl Drop for Capture {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
        if let Some(worker) = self.worker.take() {
            let _ = worker.join();
        }
    }
}

/// What `record` needs from the open devices. The tests unplug theirs.
trait Device: Sized {
    fn rate(&self) -> f64;
    fn read(&mut self) -> Vec<Frame>;
    fn to_16k(&mut self, samples: &[f32]) -> Vec<f32>;
    fn is_outdated(&self) -> bool;
}

fn record<D: Device>(
    source: D,
    mut reopen: impl FnMut() -> Result<D, String>,
    stop: &AtomicBool,
    mut on_audio: impl FnMut(Chunk),
) {
    let mut source = Some(source);
    let mut packer = Packer::default();
    let mut last_audio = Instant::now();
    let mut last_check = Instant::now();
    let mut reopened: Option<Instant> = None;
    loop {
        let stopping = stop.load(Ordering::Relaxed);
        if let Some(open) = &mut source {
            let frames = open.read();
            if !frames.is_empty() {
                // Only now: filled earlier, silence would pass for a working microphone.
                if reopened.take().is_some() {
                    let missing = last_audio.elapsed().as_secs_f64() - frames.len() as f64 / open.rate();
                    packer.push(&[], &vec![0.0; (missing.max(0.0) * RATE as f64) as usize]);
                }
                last_audio = Instant::now();
                let (mic, system): (Vec<f32>, Vec<f32>) = frames.iter().map(|frame| (frame[0], frame[1])).unzip();
                packer.push(&frames, &open.to_16k(&mix(&mic, &system)));
            }
        }
        while let Some(chunk) = packer.next() {
            on_audio(chunk);
        }
        if stopping {
            break;
        }
        // Headphones plugged in, microphone unplugged, Mac woken up.
        if last_check.elapsed() >= Duration::from_secs(1) {
            last_check = Instant::now();
            // A reopened device gets the same two seconds to deliver.
            let stalled = reopened.unwrap_or(last_audio).elapsed() >= Duration::from_secs(2);
            if stalled || source.as_ref().is_none_or(D::is_outdated) {
                source = None;
                match reopen() {
                    Ok(open) => {
                        reopened = Some(Instant::now());
                        source = Some(open);
                    }
                    Err(error) => eprintln!("meeting audio is interrupted: {error}"),
                }
            }
        }
        thread::sleep(Duration::from_millis(50));
    }
    drop(source);
    if let Some(chunk) = packer.rest() {
        on_audio(chunk);
    }
}

/// Clamped, so two loud voices at once cannot wrap around.
pub fn mix(mic: &[f32], system: &[f32]) -> Vec<f32> {
    mic.iter().zip(system).map(|(mic, system)| (mic + system).clamp(-1.0, 1.0)).collect()
}

struct To16k {
    resampler: Fft<f32>,
    pending: Vec<f32>,
}

impl To16k {
    fn new(rate: usize) -> Result<Self, String> {
        let resampler = Fft::new(rate, RATE, 256, 1, FixedSync::Both).map_err(|error| error.to_string())?;
        Ok(Self { resampler, pending: Vec::new() })
    }

    fn push(&mut self, samples: &[f32]) -> Vec<f32> {
        self.pending.extend(samples);
        let mut out = Vec::new();
        loop {
            let frames = self.resampler.input_frames_next();
            if self.pending.len() < frames {
                return out;
            }
            let input = InterleavedSlice::new(&self.pending[..frames], 1, frames).expect("one channel");
            let resampled = self.resampler.process(&input, None).expect("a full block");
            out.extend(resampled.take_data());
            self.pending.drain(..frames);
        }
    }
}

/// Collects 200 ms at a time.
#[derive(Default)]
struct Packer {
    samples: Vec<i16>,
    levels: Frame,
}

impl Packer {
    fn push(&mut self, frames: &[Frame], mixed: &[f32]) {
        for frame in frames {
            for (level, sample) in self.levels.iter_mut().zip(frame) {
                *level = level.max(sample.abs());
            }
        }
        self.samples.extend(mixed.iter().map(|sample| (sample * f32::from(i16::MAX)) as i16));
    }

    fn next(&mut self) -> Option<Chunk> {
        (self.samples.len() >= CHUNK).then(|| self.take(CHUNK))
    }

    fn rest(&mut self) -> Option<Chunk> {
        (!self.samples.is_empty()).then(|| self.take(self.samples.len()))
    }

    fn take(&mut self, count: usize) -> Chunk {
        let [mic_level, system_level] = std::mem::take(&mut self.levels);
        Chunk { samples: self.samples.drain(..count).collect(), mic_level, system_level }
    }
}

/// The open devices. Dropping it closes them in reverse order.
struct Source {
    microphone: AudioObjectID,
    rate: f64,
    frames: Consumer<Frame>,
    to_16k: To16k,
    device: Aggregate,
    _tap: Tap,
}

impl Source {
    fn open() -> Result<Self, String> {
        let microphone = default_microphone()?;
        let tap = Tap::create()?;
        let mut device = Aggregate::create(microphone, &tap)?;
        let rate: f64 = property(device.id, kAudioDevicePropertyNominalSampleRate)?;
        let to_16k = To16k::new(rate as usize)?;
        // The worker reads every 50 ms; two seconds cover a busy machine.
        let (producer, frames) = RingBuffer::new(rate as usize * 2);
        device.start(producer)?;
        Ok(Self { microphone, rate, frames, to_16k, device, _tap: tap })
    }
}

impl Device for Source {
    fn rate(&self) -> f64 {
        self.rate
    }

    fn read(&mut self) -> Vec<Frame> {
        let mut frames = vec![[0.0; 2]; self.frames.slots()];
        self.frames.pop_entire_slice(&mut frames).expect("only this thread reads");
        frames
    }

    fn to_16k(&mut self, samples: &[f32]) -> Vec<f32> {
        self.to_16k.push(samples)
    }

    fn is_outdated(&self) -> bool {
        default_microphone() != Ok(self.microphone)
            || property::<f64>(self.device.id, kAudioDevicePropertyNominalSampleRate) != Ok(self.rate)
    }
}

struct Aggregate {
    id: AudioObjectID,
    proc_id: AudioDeviceIOProcID,
    producer: Option<NonNull<Producer<Frame>>>,
}

// SAFETY: Core Audio takes these calls from any thread, and the producer is
// only touched by the audio callback until `drop` has destroyed it.
unsafe impl Send for Aggregate {}

impl Aggregate {
    fn create(microphone: AudioObjectID, tap: &Tap) -> Result<Self, String> {
        let microphone = string_property(microphone, kAudioDevicePropertyDeviceUID)?;
        let (yes, no) = (NSNumber::new_bool(true), NSNumber::new_bool(false));
        let sub_device = dictionary(&[(kAudioSubDeviceUIDKey, &microphone)]);
        let sub_tap = dictionary(&[(kAudioSubTapUIDKey, &tap.uid), (kAudioSubTapDriftCompensationKey, &yes)]);
        let uid = NSString::from_str(&uuid::Uuid::new_v4().to_string());
        let description = dictionary(&[
            (kAudioAggregateDeviceNameKey, &NSString::from_str("Grünerator Meeting-Aufnahme")),
            (kAudioAggregateDeviceUIDKey, &uid),
            (kAudioAggregateDeviceIsPrivateKey, &yes),
            (kAudioAggregateDeviceMainSubDeviceKey, &microphone),
            (kAudioAggregateDeviceTapAutoStartKey, &no),
            (kAudioAggregateDeviceSubDeviceListKey, &NSArray::from_retained_slice(&[sub_device])),
            (kAudioAggregateDeviceTapListKey, &NSArray::from_retained_slice(&[sub_tap])),
        ]);
        let mut id = 0;
        // SAFETY: NSDictionary is toll-free bridged to CFDictionary.
        check("aggregate device", unsafe {
            let description = &*Retained::as_ptr(&description).cast::<CFDictionary>();
            AudioHardwareCreateAggregateDevice(description, NonNull::from(&mut id))
        })?;
        Ok(Self { id, proc_id: None, producer: None })
    }

    fn start(&mut self, producer: Producer<Frame>) -> Result<(), String> {
        let producer = NonNull::from(Box::leak(Box::new(producer)));
        self.producer = Some(producer);
        // SAFETY: `drop` destroys the callback before it frees the producer.
        unsafe {
            let proc_id = NonNull::from(&mut self.proc_id);
            check("audio callback", AudioDeviceCreateIOProcID(self.id, Some(on_input), producer.as_ptr().cast(), proc_id))?;
            check("start", AudioDeviceStart(self.id, self.proc_id))
        }
    }
}

impl Drop for Aggregate {
    fn drop(&mut self) {
        // SAFETY: after these calls Core Audio no longer runs the callback.
        unsafe {
            if self.proc_id.is_some() {
                AudioDeviceStop(self.id, self.proc_id);
                AudioDeviceDestroyIOProcID(self.id, self.proc_id);
            }
            AudioHardwareDestroyAggregateDevice(self.id);
            if let Some(producer) = self.producer {
                drop(Box::from_raw(producer.as_ptr()));
            }
        }
    }
}

/// Runs on the audio thread: no allocation, no lock, no logging.
unsafe extern "C-unwind" fn on_input(
    _device: AudioObjectID,
    _now: NonNull<AudioTimeStamp>,
    input: NonNull<AudioBufferList>,
    _input_time: NonNull<AudioTimeStamp>,
    _output: NonNull<AudioBufferList>,
    _output_time: NonNull<AudioTimeStamp>,
    producer: *mut c_void,
) -> i32 {
    let producer = &mut *producer.cast::<Producer<Frame>>();
    let first = (&raw const (*input.as_ptr()).mBuffers).cast::<AudioBuffer>();
    let buffers = std::slice::from_raw_parts(first, (*input.as_ptr()).mNumberBuffers as usize);
    // The microphone comes first, the tap last.
    let [mic, .., system] = buffers else { return 0 };
    for (mic, system) in first_channel(mic).zip(first_channel(system)) {
        // A full buffer drops audio; waiting here would disturb all sound.
        let _ = producer.push([mic, system]);
    }
    0
}

unsafe fn first_channel(buffer: &AudioBuffer) -> impl Iterator<Item = f32> + '_ {
    let samples = match buffer.mData.is_null() {
        true => &[],
        false => std::slice::from_raw_parts(buffer.mData.cast::<f32>(), buffer.mDataByteSize as usize / size_of::<f32>()),
    };
    samples.iter().step_by(buffer.mNumberChannels.max(1) as usize).copied()
}

/// Looked up at run time: linked directly, the app would not start before macOS 14.2.
struct TapApi {
    create: unsafe extern "C" fn(*mut AnyObject, *mut AudioObjectID) -> i32,
    destroy: unsafe extern "C" fn(AudioObjectID) -> i32,
    description: &'static AnyClass,
}

impl TapApi {
    fn load() -> Option<Self> {
        let symbol = |name: &CStr| {
            // SAFETY: both arguments are valid, a missing symbol is null.
            let address = unsafe { libc::dlsym(libc::RTLD_DEFAULT, name.as_ptr()) };
            (!address.is_null()).then_some(address)
        };
        let create = symbol(c"AudioHardwareCreateProcessTap")?;
        let destroy = symbol(c"AudioHardwareDestroyProcessTap")?;
        // SAFETY: the signatures are those of AudioHardwareTapping.h.
        unsafe {
            Some(Self {
                create: std::mem::transmute::<*mut c_void, unsafe extern "C" fn(*mut AnyObject, *mut AudioObjectID) -> i32>(create),
                destroy: std::mem::transmute::<*mut c_void, unsafe extern "C" fn(AudioObjectID) -> i32>(destroy),
                description: AnyClass::get(c"CATapDescription")?,
            })
        }
    }
}

struct Tap {
    id: AudioObjectID,
    uid: Retained<NSString>,
    destroy: unsafe extern "C" fn(AudioObjectID) -> i32,
}

impl Tap {
    /// Everything the Mac plays, without muting it.
    fn create() -> Result<Self, String> {
        let api = TapApi::load().ok_or("process taps are missing")?;
        let (description, uid) = Self::describe(&api);
        let mut id = 0;
        // SAFETY: a valid description and a place for the id.
        check("system audio", unsafe { (api.create)(Retained::as_ptr(&description).cast_mut(), &mut id) })?;
        Ok(Self { id, uid, destroy: api.destroy })
    }

    fn describe(api: &TapApi) -> (Retained<AnyObject>, Retained<NSString>) {
        const UNMUTED: isize = 0;
        let nobody = NSArray::<NSNumber>::new();
        // SAFETY: selectors and types as declared in CATapDescription.h.
        unsafe {
            let new: Allocated<AnyObject> = msg_send![api.description, alloc];
            let description: Retained<AnyObject> = msg_send![new, initMonoGlobalTapButExcludeProcesses: &*nobody];
            let _: () = msg_send![&description, setPrivate: true];
            let _: () = msg_send![&description, setMuteBehavior: UNMUTED];
            let uuid: Retained<AnyObject> = msg_send![&description, UUID];
            let uid: Retained<NSString> = msg_send![&uuid, UUIDString];
            (description, uid)
        }
    }
}

impl Drop for Tap {
    fn drop(&mut self) {
        // SAFETY: created by `create`, destroyed once.
        unsafe { (self.destroy)(self.id) };
    }
}

// SAFETY: an id, an immutable string and a function pointer.
unsafe impl Send for Tap {}

#[link(name = "AVFoundation", kind = "framework")]
extern "C" {}

/// The microphone permission. macOS shows its dialog only the first time.
fn request_microphone() -> Result<(), String> {
    const NOT_DETERMINED: isize = 0;
    const AUTHORIZED: isize = 3;
    let denied = || {
        String::from("Der Grünerator darf dein Mikrofon nicht nutzen. Erlaube es in den Systemeinstellungen unter „Datenschutz & Sicherheit“ → „Mikrofon“.")
    };
    let device = AnyClass::get(c"AVCaptureDevice").ok_or("AVFoundation is missing")?;
    let audio = NSString::from_str("soun");
    // SAFETY: selectors and types as declared in AVCaptureDevice.h.
    let status: isize = unsafe { msg_send![device, authorizationStatusForMediaType: &*audio] };
    let granted = match status {
        AUTHORIZED => true,
        NOT_DETERMINED => {
            let (answer, answered) = mpsc::channel();
            let on_answer = RcBlock::new(move |granted: Bool| {
                let _ = answer.send(granted.as_bool());
            });
            // SAFETY: as above; AVFoundation copies the block.
            let _: () = unsafe { msg_send![device, requestAccessForMediaType: &*audio, completionHandler: &*on_answer] };
            answered.recv().unwrap_or(false)
        }
        _ => false,
    };
    granted.then_some(()).ok_or_else(denied)
}

/// Which programs use microphone or speakers right now. Needs no permission.
pub fn using_audio() -> Vec<AudioUse> {
    let is_on = |process, selector| property::<u32>(process, selector).is_ok_and(|on| on != 0);
    processes()
        .into_iter()
        .filter_map(|process| {
            let input = is_on(process, kAudioProcessPropertyIsRunningInput);
            let output = is_on(process, kAudioProcessPropertyIsRunningOutput);
            if !input && !output {
                return None;
            }
            if is_ours(process) {
                return None;
            }
            let app_id = string_property(process, kAudioProcessPropertyBundleID).ok()?.to_string();
            Some(AudioUse { app_id, input, output })
        })
        .collect()
}

/// Also the web view's audio process, which has the same bundle id as Safari's.
fn is_ours(process: AudioObjectID) -> bool {
    property::<i32>(process, kAudioProcessPropertyPID).is_ok_and(|pid| responsible_for(pid) == std::process::id() as i32)
}

/// The app a helper process works for, as Activity Monitor groups them.
fn responsible_for(pid: i32) -> i32 {
    // Not in the SDK, so looked up at run time. Without it a process stands for itself.
    // SAFETY: both arguments are valid, a missing symbol is null.
    let address = unsafe { libc::dlsym(libc::RTLD_DEFAULT, c"responsibility_get_pid_responsible_for_pid".as_ptr()) };
    if address.is_null() {
        return pid;
    }
    // SAFETY: the function takes and returns a pid.
    unsafe { std::mem::transmute::<*mut c_void, unsafe extern "C" fn(i32) -> i32>(address)(pid) }
}

fn processes() -> Vec<AudioObjectID> {
    let system = kAudioObjectSystemObject as AudioObjectID;
    let (mut address, mut size) = (global(kAudioHardwarePropertyProcessObjectList), 0_u32);
    // SAFETY: Core Audio writes the size, then at most that many bytes. A list
    // that grew in between comes shortened, one that shrank updates `size`.
    unsafe {
        let address = NonNull::from(&mut address);
        if AudioObjectGetPropertyDataSize(system, address, 0, null(), NonNull::from(&mut size)) != 0 || size == 0 {
            return Vec::new();
        }
        let mut processes = vec![0; size as usize / size_of::<AudioObjectID>()];
        let list = NonNull::new(processes.as_mut_ptr()).expect("not empty").cast();
        if AudioObjectGetPropertyData(system, address, 0, null(), NonNull::from(&mut size), list) != 0 {
            return Vec::new();
        }
        processes.truncate(size as usize / size_of::<AudioObjectID>());
        processes
    }
}

fn default_microphone() -> Result<AudioObjectID, String> {
    match property(kAudioObjectSystemObject as AudioObjectID, kAudioHardwarePropertyDefaultInputDevice)? {
        0 => Err("Es ist kein Mikrofon angeschlossen.".into()),
        id => Ok(id),
    }
}

fn global(selector: AudioObjectPropertySelector) -> AudioObjectPropertyAddress {
    AudioObjectPropertyAddress {
        mSelector: selector,
        mScope: kAudioObjectPropertyScopeGlobal,
        mElement: kAudioObjectPropertyElementMain,
    }
}

/// `T` must be the plain number type Core Audio documents for `selector`.
fn property<T: Copy + Default>(object: AudioObjectID, selector: AudioObjectPropertySelector) -> Result<T, String> {
    let (mut address, mut size, mut value) = (global(selector), size_of::<T>() as u32, T::default());
    // SAFETY: Core Audio writes at most `size` bytes into `value`.
    check("audio property", unsafe {
        let (address, value) = (NonNull::from(&mut address), NonNull::from(&mut value).cast());
        AudioObjectGetPropertyData(object, address, 0, null(), NonNull::from(&mut size), value)
    })?;
    Ok(value)
}

fn string_property(object: AudioObjectID, selector: AudioObjectPropertySelector) -> Result<Retained<NSString>, String> {
    let (mut address, mut size) = (global(selector), size_of::<*mut NSString>() as u32);
    let mut value: *mut NSString = std::ptr::null_mut();
    // SAFETY: the property is a CFString that the caller owns, bridged to NSString.
    unsafe {
        let (address, out) = (NonNull::from(&mut address), NonNull::from(&mut value).cast());
        check("audio name", AudioObjectGetPropertyData(object, address, 0, null(), NonNull::from(&mut size), out))?;
        Retained::from_raw(value).ok_or_else(|| "audio name is empty".into())
    }
}

fn dictionary(entries: &[(&CStr, &AnyObject)]) -> Retained<NSDictionary<NSString, AnyObject>> {
    let keys: Vec<Retained<NSString>> =
        entries.iter().map(|(key, _)| NSString::from_str(&key.to_string_lossy())).collect();
    let keys: Vec<&NSString> = keys.iter().map(|key| &**key).collect();
    let values: Vec<&AnyObject> = entries.iter().map(|(_, value)| *value).collect();
    NSDictionary::from_slices(&keys, &values)
}

fn check(what: &str, status: i32) -> Result<(), String> {
    match status {
        0 => Ok(()),
        _ => Err(format!("Die Tonaufnahme lässt sich nicht starten ({what}: {status}).")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mix_never_clips() {
        assert_eq!(mix(&[0.9, -0.9], &[0.9, -0.9]), [1.0, -1.0]);
    }

    #[test]
    fn mix_keeps_a_single_source_unchanged() {
        assert_eq!(mix(&[0.5, -0.25], &[0.0, 0.0]), [0.5, -0.25]);
        assert_eq!(mix(&[0.0], &[0.5]), [0.5]);
    }

    #[test]
    fn resamples_to_16k() {
        for rate in [48_000, 44_100, 24_000] {
            let sine: Vec<f32> =
                (0..rate).map(|n| (n as f32 * 440.0 * std::f32::consts::TAU / rate as f32).sin() * 0.5).collect();
            let mut to_16k = To16k::new(rate).unwrap();
            // Core Audio delivers small, uneven pieces.
            let out: Vec<f32> = sine.chunks(470).flat_map(|piece| to_16k.push(piece)).collect();
            assert!(out.len().abs_diff(16_000) <= 200, "{rate} Hz: {} samples", out.len());
            let crossings = out[1_000..].windows(2).filter(|pair| (pair[0] < 0.0) != (pair[1] < 0.0)).count();
            let expected = 880.0 * (out.len() - 1_000) as f32 / 16_000.0;
            assert!((crossings as f32 - expected).abs() <= expected * 0.02, "{rate} Hz: {crossings}, not {expected}");
        }
    }

    #[test]
    fn packs_200_ms_with_the_peaks_of_both_sources() {
        let mut packer = Packer::default();
        packer.push(&[[0.1, 0.0]; 3_000], &[0.1; 3_000]);
        assert!(packer.next().is_none());
        packer.push(&[[-0.5, 0.25]; 400], &[-0.25; 400]);
        let chunk = packer.next().unwrap();
        assert_eq!((chunk.samples.len(), chunk.mic_level, chunk.system_level), (3_200, 0.5, 0.25));
        assert!(packer.next().is_none());
        // Stopping keeps what is left.
        assert_eq!(packer.rest().unwrap().samples.len(), 200);
        assert!(packer.rest().is_none());
    }

    /// Delivers a constant tone while it is plugged in.
    struct Fake {
        rate: f64,
        to_16k: To16k,
        opened: Instant,
        /// Seconds after opening in which it delivers.
        delivers: std::ops::Range<f64>,
        read: usize,
    }

    impl Fake {
        fn open(rate: usize, delivers: std::ops::Range<f64>) -> Self {
            Self { rate: rate as f64, to_16k: To16k::new(rate).unwrap(), opened: Instant::now(), delivers, read: 0 }
        }
    }

    impl Device for Fake {
        fn rate(&self) -> f64 {
            self.rate
        }

        fn read(&mut self) -> Vec<Frame> {
            let now = self.opened.elapsed().as_secs_f64().min(self.delivers.end);
            let due = ((now - self.delivers.start).max(0.0) * self.rate) as usize;
            let frames = vec![[0.5, 0.0]; due - self.read];
            self.read = due;
            frames
        }

        fn to_16k(&mut self, samples: &[f32]) -> Vec<f32> {
            self.to_16k.push(samples)
        }

        fn is_outdated(&self) -> bool {
            self.opened.elapsed().as_secs_f64() > self.delivers.end
        }
    }

    /// Runs `record` for some seconds. Returns when each chunk came, and all samples.
    fn record_for(seconds: f64, first: Fake, reopen: impl FnMut() -> Result<Fake, String>) -> (Vec<f64>, Vec<i16>) {
        let (started, stop) = (Instant::now(), AtomicBool::new(false));
        let (mut times, mut samples) = (Vec::new(), Vec::new());
        thread::scope(|scope| {
            scope.spawn(|| {
                thread::sleep(Duration::from_secs_f64(seconds));
                stop.store(true, Ordering::Relaxed);
            });
            record(first, reopen, &stop, |chunk| {
                times.push(started.elapsed().as_secs_f64());
                samples.extend(chunk.samples);
            });
        });
        (times, samples)
    }

    #[test]
    fn goes_on_with_the_next_microphone_and_keeps_the_time() {
        let mut attempts = 0;
        // Unplugged after a second, nothing there at first, then a headset at another rate.
        let (times, samples) = record_for(5.0, Fake::open(48_000, 0.0..1.2), || {
            attempts += 1;
            match attempts {
                1 => Err("no microphone".into()),
                _ => Ok(Fake::open(24_000, 0.5..60.0)),
            }
        });
        let seconds = samples.len() as f64 / RATE as f64;
        assert!((seconds - 5.0).abs() < 0.3, "{seconds} s recorded in 5 s");

        let spoken = |range: std::ops::Range<f64>| {
            let part = &samples[(range.start * RATE as f64) as usize..(range.end * RATE as f64) as usize];
            part.iter().filter(|sample| sample.abs() > 10_000).count() as f64 / part.len() as f64
        };
        assert!(spoken(0.1..1.0) > 0.95 && spoken(4.0..4.7) > 0.95);
        assert!(spoken(1.4..2.4) < 0.05);
        // Nothing arrives meanwhile, so the page can say that it is interrupted.
        assert!(times.windows(2).any(|pair| pair[1] - pair[0] > 1.0), "{times:?}");
    }

    #[test]
    fn a_silent_device_is_opened_again_and_never_passes_for_audio() {
        let mut attempts = 0;
        let (_, samples) = record_for(6.5, Fake::open(48_000, 0.0..0.5), || {
            attempts += 1;
            Ok(Fake::open(48_000, 50.0..60.0))
        });
        assert!((2..=3).contains(&attempts), "opened {attempts} times");
        assert!(samples.len() < RATE, "{} samples", samples.len());
    }

    /// Only builds the description, nothing listens.
    #[test]
    fn the_tap_is_private_and_mutes_nothing() {
        if !supported() {
            return;
        }
        let (description, uid) = Tap::describe(&TapApi::load().unwrap());
        // SAFETY: selectors and types as declared in CATapDescription.h.
        let (private, mute): (bool, isize) =
            unsafe { (msg_send![&description, isPrivate], msg_send![&description, isMuted]) };
        assert_eq!((private, mute), (true, 0));
        assert!(uuid::Uuid::parse_str(&uid.to_string()).is_ok());
    }

    /// Reads which programs play or record. It hears nothing.
    #[test]
    fn lists_the_programs_that_use_audio() {
        if supported() {
            assert!(!processes().is_empty());
            assert!(using_audio().iter().all(|process| process.input || process.output));
        }
    }
}
