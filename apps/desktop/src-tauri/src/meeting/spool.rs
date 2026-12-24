//! Meeting audio on disk, so a crash or a failed upload does not lose it.
//!
//! Every recording is a `<uuid>.wav` (16 kHz, mono, 16 bit) next to a
//! `<uuid>.json` that names the account it belongs to.

use std::fs::{self, DirBuilder, File, OpenOptions};
use std::io::{self, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::process::Command;

use serde::{Deserialize, Serialize};
use uuid::Uuid;

const HEADER_BYTES: u64 = 44;
const BYTES_PER_SECOND: u64 = 32_000;
const KEEP_SECONDS: u64 = 7 * 24 * 60 * 60;

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Meta {
    user_id: String,
    started_at: u64,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Recording {
    pub id: String,
    pub started_at: u64,
    pub seconds: u32,
}

pub struct Spool<W = File> {
    id: String,
    file: W,
}

impl Spool {
    pub fn create(dir: &Path, user_id: &str, now: u64) -> io::Result<Self> {
        let mut builder = DirBuilder::new();
        builder.recursive(true);
        #[cfg(unix)]
        std::os::unix::fs::DirBuilderExt::mode(&mut builder, 0o700);
        builder.create(dir)?;

        let id = Uuid::new_v4().to_string();
        let meta = Meta { user_id: user_id.into(), started_at: now };
        create_private(&path(dir, &id, "json"))?.write_all(&serde_json::to_vec(&meta)?)?;
        let mut file = create_private(&path(dir, &id, "wav"))?;
        file.write_all(&wav_header(0))?;
        Ok(Self { id, file })
    }

    /// Stands in for a full disk.
    #[cfg(test)]
    pub fn fail_writes(&mut self) {
        self.file = File::open("/dev/null").unwrap();
    }
}

impl<W: Write> Spool<W> {
    pub fn id(&self) -> &str {
        &self.id
    }

    pub fn write(&mut self, samples: &[i16]) -> io::Result<()> {
        let bytes: Vec<u8> = samples.iter().flat_map(|sample| sample.to_le_bytes()).collect();
        self.file.write_all(&bytes)
    }

    pub fn finish(mut self) -> io::Result<String> {
        self.file.flush()?;
        Ok(self.id)
    }
}

/// The account's recordings on disk, newest first. A running one is among them.
pub fn unfinished(dir: &Path, user_id: &str) -> Vec<Recording> {
    let mut recordings: Vec<Recording> = ids(dir)
        .into_iter()
        .filter_map(|id| {
            let meta = read_meta(dir, &id).ok().filter(|meta| meta.user_id == user_id)?;
            let bytes = audio_bytes(&fs::metadata(path(dir, &id, "wav")).ok()?);
            Some(Recording { id, started_at: meta.started_at, seconds: (bytes / BYTES_PER_SECOND) as u32 })
        })
        .collect();
    recordings.sort_by_key(|recording| std::cmp::Reverse(recording.started_at));
    recordings
}

pub fn to_m4a(dir: &Path, user_id: &str, id: &str) -> io::Result<Vec<u8>> {
    let id = owned(dir, user_id, id)?;
    let (wav, m4a) = (path(dir, &id, "wav"), path(dir, &id, "m4a"));

    // The header was written before the length was known.
    let mut file = OpenOptions::new().write(true).open(&wav)?;
    let bytes = audio_bytes(&file.metadata()?);
    file.seek(SeekFrom::Start(0))?;
    file.write_all(&wav_header(bytes))?;
    drop(file);

    let converted = Command::new("/usr/bin/afconvert")
        .args(["-f", "m4af", "-d", "aac", "-b", "48000"])
        .args([&wav, &m4a])
        .output()
        .and_then(|output| match output.status.success() {
            true => fs::read(&m4a),
            false => Err(io::Error::other(String::from_utf8_lossy(&output.stderr).into_owned())),
        });
    remove_if_present(&m4a)?;
    converted
}

pub fn discard(dir: &Path, user_id: &str, id: &str) -> io::Result<()> {
    remove(dir, &owned(dir, user_id, id)?)
}

pub fn remove_expired(dir: &Path, now: u64) {
    for id in ids(dir) {
        let expired = match read_meta(dir, &id) {
            Ok(meta) => now >= meta.started_at.saturating_add(KEEP_SECONDS),
            // Cut off while it was written: nobody can open this recording any more.
            Err(error) => matches!(error.kind(), io::ErrorKind::InvalidData | io::ErrorKind::UnexpectedEof),
        };
        if expired {
            if let Err(error) = remove(dir, &id) {
                eprintln!("could not remove an expired meeting recording: {error}");
            }
        }
    }
}

fn path(dir: &Path, id: &str, extension: &str) -> PathBuf {
    dir.join(format!("{id}.{extension}"))
}

fn create_private(path: &Path) -> io::Result<File> {
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    options.open(path)
}

fn read_meta(dir: &Path, id: &str) -> io::Result<Meta> {
    Ok(serde_json::from_slice(&fs::read(path(dir, id, "json"))?)?)
}

/// The id in its canonical form, once it is known to belong to `user_id`.
fn owned(dir: &Path, user_id: &str, id: &str) -> io::Result<String> {
    let id = Uuid::parse_str(id).map_err(|error| io::Error::new(io::ErrorKind::InvalidInput, error))?.to_string();
    match read_meta(dir, &id)?.user_id == user_id {
        true => Ok(id),
        false => Err(io::ErrorKind::NotFound.into()),
    }
}

fn ids(dir: &Path) -> Vec<String> {
    let Ok(entries) = fs::read_dir(dir) else { return Vec::new() };
    entries
        .filter_map(|entry| Some(entry.ok()?.path()))
        .filter(|path| path.extension().is_some_and(|extension| extension == "json"))
        .filter_map(|path| Some(Uuid::parse_str(path.file_stem()?.to_str()?).ok()?.to_string()))
        .collect()
}

/// The JSON goes last: as long as it exists, a failed removal can be repeated.
fn remove(dir: &Path, id: &str) -> io::Result<()> {
    ["m4a", "wav", "json"].iter().try_for_each(|extension| remove_if_present(&path(dir, id, extension)))
}

fn remove_if_present(path: &Path) -> io::Result<()> {
    match fs::remove_file(path) {
        Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error),
        _ => Ok(()),
    }
}

/// Whole samples only; a full disk can cut one in half.
fn audio_bytes(file: &fs::Metadata) -> u64 {
    file.len().saturating_sub(HEADER_BYTES) & !1
}

fn wav_header(audio_bytes: u64) -> Vec<u8> {
    let length = u32::try_from(audio_bytes).unwrap_or(u32::MAX - 36);
    let mut header = Vec::with_capacity(HEADER_BYTES as usize);
    header.extend(b"RIFF");
    header.extend((36 + length).to_le_bytes());
    header.extend(b"WAVEfmt ");
    header.extend(16u32.to_le_bytes());
    header.extend(1u16.to_le_bytes()); // PCM
    header.extend(1u16.to_le_bytes()); // mono
    header.extend(16_000u32.to_le_bytes());
    header.extend((BYTES_PER_SECOND as u32).to_le_bytes());
    header.extend(2u16.to_le_bytes()); // bytes per sample
    header.extend(16u16.to_le_bytes()); // bits per sample
    header.extend(b"data");
    header.extend(length.to_le_bytes());
    header
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: u64 = 1_800_000_000;

    struct Dir(PathBuf);

    impl Dir {
        fn new() -> Self {
            Self(std::env::temp_dir().join(format!("gruenerator-meeting-{}", Uuid::new_v4())))
        }

        fn files(&self) -> Vec<PathBuf> {
            fs::read_dir(&self.0).unwrap().map(|entry| entry.unwrap().path()).collect()
        }
    }

    impl Drop for Dir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    /// Two seconds of silence for `u1`.
    fn recorded(dir: &Dir) -> String {
        let mut spool = Spool::create(&dir.0, "u1", NOW).unwrap();
        spool.write(&[0; 32_000]).unwrap();
        spool.finish().unwrap()
    }

    #[test]
    fn keeps_what_was_written_before_a_crash() {
        let dir = Dir::new();
        let mut spool = Spool::create(&dir.0, "u1", NOW).unwrap();
        for _ in 0..15 {
            spool.write(&[1; 3_200]).unwrap();
        }
        let id = spool.id.clone();
        drop(spool);
        assert_eq!(unfinished(&dir.0, "u1"), [Recording { id, started_at: NOW, seconds: 3 }]);
    }

    #[test]
    fn lists_the_newest_recording_first() {
        let dir = Dir::new();
        for started_at in [NOW, NOW + 60, NOW + 30] {
            Spool::create(&dir.0, "u1", started_at).unwrap();
        }
        let starts: Vec<u64> = unfinished(&dir.0, "u1").iter().map(|recording| recording.started_at).collect();
        assert_eq!(starts, [NOW + 60, NOW + 30, NOW]);
        assert!(unfinished(&dir.0.join("missing"), "u1").is_empty());
    }

    #[cfg(unix)]
    #[test]
    fn is_readable_by_the_person_only() {
        use std::os::unix::fs::PermissionsExt;
        let mode = |path: &Path| fs::metadata(path).unwrap().permissions().mode() & 0o777;
        let dir = Dir::new();
        recorded(&dir);
        assert_eq!(dir.files().len(), 2);
        for file in dir.files() {
            assert_eq!(mode(&file), 0o600, "{file:?}");
        }
        // Covers the M4A as well, which `afconvert` creates.
        assert_eq!(mode(&dir.0), 0o700);
    }

    #[test]
    fn hides_recordings_of_another_account() {
        let dir = Dir::new();
        let id = recorded(&dir);
        assert!(unfinished(&dir.0, "u2").is_empty());
        assert_eq!(to_m4a(&dir.0, "u2", &id).unwrap_err().kind(), io::ErrorKind::NotFound);
        assert_eq!(discard(&dir.0, "u2", &id).unwrap_err().kind(), io::ErrorKind::NotFound);
        assert_eq!(unfinished(&dir.0, "u1").len(), 1);
    }

    #[test]
    fn rejects_ids_that_are_not_uuids() {
        let dir = Dir::new();
        recorded(&dir);
        for id in ["../auth", "", "x"] {
            assert_eq!(to_m4a(&dir.0, "u1", id).unwrap_err().kind(), io::ErrorKind::InvalidInput);
            assert_eq!(discard(&dir.0, "u1", id).unwrap_err().kind(), io::ErrorKind::InvalidInput);
        }
    }

    #[test]
    fn discards_a_recording_completely() {
        let dir = Dir::new();
        let id = recorded(&dir);
        discard(&dir.0, "u1", &id).unwrap();
        assert!(dir.files().is_empty());
    }

    #[test]
    fn removes_recordings_after_seven_days() {
        const WEEK: u64 = 7 * 24 * 60 * 60;
        let dir = Dir::new();
        let id = recorded(&dir);
        fs::write(dir.0.join(format!("{id}.m4a")), "left by a crash").unwrap();
        remove_expired(&dir.0, NOW + WEEK - 1);
        assert_eq!(unfinished(&dir.0, "u1").len(), 1);
        remove_expired(&dir.0, NOW + WEEK);
        assert!(dir.files().is_empty());
    }

    #[test]
    fn removes_a_recording_nobody_can_open() {
        let dir = Dir::new();
        let id = recorded(&dir);
        fs::write(path(&dir.0, &id, "json"), "{\"userId\":").unwrap();
        remove_expired(&dir.0, NOW);
        assert!(dir.files().is_empty());
    }

    /// A disk with room for `left` more bytes.
    struct Full {
        file: File,
        left: usize,
    }

    impl Write for Full {
        fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
            if self.left == 0 {
                return Err(io::ErrorKind::StorageFull.into());
            }
            let written = self.file.write(&bytes[..bytes.len().min(self.left)])?;
            self.left -= written;
            Ok(written)
        }

        fn flush(&mut self) -> io::Result<()> {
            self.file.flush()
        }
    }

    #[test]
    fn reports_a_failed_write_and_keeps_the_rest() {
        let dir = Dir::new();
        let Spool { id, file } = Spool::create(&dir.0, "u1", NOW).unwrap();
        // The disk fills up in the middle of a sample.
        let mut spool = Spool { id: id.clone(), file: Full { file, left: 64_000 + 101 } };
        spool.write(&[0; 32_000]).unwrap();
        assert_eq!(spool.write(&[0; 3_200]).unwrap_err().kind(), io::ErrorKind::StorageFull);
        assert_eq!(unfinished(&dir.0, "u1")[0].seconds, 2);
        #[cfg(target_os = "macos")]
        assert!(!to_m4a(&dir.0, "u1", &id).unwrap().is_empty());
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn converts_to_m4a() {
        let dir = Dir::new();
        // Never finished, so the header still says "no audio".
        let mut spool = Spool::create(&dir.0, "u1", NOW).unwrap();
        let tone: Vec<i16> = (0..32_000).map(|n| ((n as f32 * 0.17).sin() * 9_000.0) as i16).collect();
        spool.write(&tone).unwrap();
        let id = spool.id.clone();
        drop(spool);

        let audio = to_m4a(&dir.0, "u1", &id).unwrap();
        assert_eq!(&audio[4..8], b"ftyp");
        assert_eq!(dir.files().len(), 2);

        let copy = dir.0.join("copy.m4a");
        fs::write(&copy, audio).unwrap();
        let info = Command::new("/usr/bin/afinfo").arg(&copy).output().unwrap();
        let info = String::from_utf8_lossy(&info.stdout).into_owned();
        assert!(info.contains("1 ch,  16000 Hz"), "{info}");
        let seconds = info.split("estimated duration: ").nth(1).and_then(|rest| rest.split(' ').next()).unwrap();
        assert!((seconds.parse::<f32>().unwrap() - 2.0).abs() < 0.2, "{info}");
    }
}
