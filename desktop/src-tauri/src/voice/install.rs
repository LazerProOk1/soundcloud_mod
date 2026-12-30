//! Brings the model and the library that runs it to this computer. Both come from their makers and
//! are used only if every byte is the one this version was made for.

use std::io::{BufWriter, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use flate2::read::DeflateDecoder;
use reqwest::{header::RANGE, Client, StatusCode};
use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::Notify;

use super::{helper, weights};
use crate::app::diagnostics::log_native;
use crate::network::outside::Outside;

/// Everything is in it or it does not exist. Another model gets another name.
const DIR: &str = "voice-1";
const DRAFT: &str = "voice-1.tmp";
pub const MODEL: &str = "model.onnx";
const WEIGHTS: &str = "weights.bin";
pub const LIBRARY: &str = if cfg!(windows) {
    "onnxruntime.dll"
} else if cfg!(target_os = "macos") {
    "libonnxruntime.dylib"
} else {
    "libonnxruntime.so"
};

/// GigaAM v4 (MIT), kept at one revision.
const MODEL_URL: &str = "https://huggingface.co/istupakov/gigaam-v4-onnx/resolve/8dc5855a691fb7f77081a46bf74c33980647c137/v4_ctc.int8.onnx";
const MODEL_SIZE: u64 = 250_327_515;
const MODEL_SHA256: &str = "5e186aac1fdd2e3a0e6e94a7f80d3ba827b1c28f3a4a68d7aad96f0cf6a1fef9";
/// ONNX Runtime (MIT): one archive with the libraries for all systems, of which only one is taken.
/// This version is the last one for Macs with an Intel processor.
const LIBRARY_URL: &str = "https://api.nuget.org/v3-flatcontainer/microsoft.ml.onnxruntime/1.23.2/microsoft.ml.onnxruntime.1.23.2.nupkg";

/// Where a library lies in the archive, how long it is there, and what it must be when unpacked.
struct Packed {
    from: u64,
    size: u64,
    sha256: &'static str,
}

const fn packed(from: u64, size: u64, sha256: &'static str) -> Option<Packed> {
    Some(Packed { from, size, sha256 })
}

fn library() -> Option<Packed> {
    match (std::env::consts::OS, std::env::consts::ARCH) {
        ("macos", "aarch64") => packed(
            90_931_007,
            9_821_051,
            "d306d2bc768540766c7ed8a1e0ff05d2870c77a934ebeee4a7bafa1b732ef299",
        ),
        ("macos", "x86_64") => packed(
            100_752_132,
            11_498_106,
            "8c9c78de65ea3786f987c0d980e9c1b13a3a5fbc6b3e2965ba05b450e6e4c054",
        ),
        ("windows", "x86_64") => packed(
            117_650_311,
            5_378_414,
            "dec964ab1ee36cc9b0ae247d13b376627992fc57dec0454354017ab8fd84f1ea",
        ),
        ("windows", "aarch64") => packed(
            112_250_309,
            5_387_260,
            "99a11bb077f723a81d100fd98099f332e4178bbb7025ac10fd40699a0b82c2f0",
        ),
        ("linux", "x86_64") => packed(
            82_801_673,
            8_127_488,
            "13ab8084954fa4a47c777880180b90810d6020f021441395712b48a75b74c68b",
        ),
        ("linux", "aarch64") => packed(
            75_727_728,
            7_071_758,
            "648ffa64fbe027ae27139109410900cf776a030dec2dbbac51053318cc44c286",
        ),
        _ => None,
    }
}

#[derive(Serialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum State {
    /// Nobody has built the library for this computer.
    Unsupported,
    None,
    Loading,
    Ready,
    Failed,
}

/// Why it did not work, as far as the listener can do something about it.
#[derive(Serialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Reason {
    Network,
    Disk,
    Start,
}

#[derive(Serialize, Clone, Copy)]
pub struct Files {
    state: State,
    /// From 0 to 1.
    progress: f64,
    reason: Option<Reason>,
}

struct Trouble(Reason, String);

impl From<reqwest::Error> for Trouble {
    fn from(error: reqwest::Error) -> Self {
        Self(Reason::Network, error.to_string())
    }
}

impl From<std::io::Error> for Trouble {
    fn from(error: std::io::Error) -> Self {
        Self(Reason::Disk, error.to_string())
    }
}

/// How the download goes; none while there is nothing to tell but what lies on the disk.
static STATUS: Mutex<Option<Files>> = Mutex::new(None);
/// Held while files are brought or removed.
static BUSY: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
static STOP: Notify = Notify::const_new();

fn parent(app: &AppHandle) -> Result<PathBuf, String> {
    // On Windows the other folder travels with the account from computer to computer.
    app.path().app_local_data_dir().map_err(|e| e.to_string())
}

/// The folder with the files, if they are all here.
pub fn folder(app: &AppHandle) -> Option<PathBuf> {
    parent(app).ok().map(|dir| dir.join(DIR)).filter(|dir| dir.is_dir())
}

pub fn files(app: &AppHandle) -> Files {
    let told = *STATUS.lock().unwrap_or_else(|e| e.into_inner());
    told.unwrap_or_else(|| {
        let state = match (library(), folder(app)) {
            (None, _) => State::Unsupported,
            (_, Some(_)) => State::Ready,
            _ => State::None,
        };
        Files { state, progress: 0.0, reason: None }
    })
}

fn tell(app: &AppHandle, status: Option<Files>) {
    *STATUS.lock().unwrap_or_else(|e| e.into_inner()) = status;
    let _ = app.emit("voice:files", files(app));
}

/// Downloads what is missing. How it goes is told by the event `voice:files`.
pub async fn install(app: &AppHandle) -> Result<(), String> {
    let Ok(_busy) = BUSY.try_lock() else { return Ok(()) };
    let (Some(library), None) = (library(), folder(app)) else { return Ok(()) };
    let dir = parent(app)?;
    let (draft, ready) = (dir.join(DRAFT), dir.join(DIR));
    let _ = std::fs::remove_dir_all(&draft);
    tell(app, Some(Files { state: State::Loading, progress: 0.0, reason: None }));
    let brought = tokio::select! {
        brought = bring(app, &library, &draft, &ready) => Some(brought),
        () = STOP.notified() => None,
    };
    let status = match brought {
        Some(Err(Trouble(reason, said))) => {
            log_native(app, "ERROR", format!("[Voice] {reason:?}: {said}"));
            Some(Files { state: State::Failed, progress: 0.0, reason: Some(reason) })
        }
        _ => None,
    };
    let _ = std::fs::remove_dir_all(&draft);
    tell(app, status);
    Ok(())
}

/// Stops a download and deletes the files.
pub async fn remove(app: &AppHandle) -> Result<(), String> {
    STOP.notify_waiters();
    let _busy = BUSY.lock().await;
    // Left behind when the app was closed in the middle of a download.
    let _ = parent(app).map(|dir| std::fs::remove_dir_all(dir.join(DRAFT)));
    let removed = folder(app).map_or(Ok(()), std::fs::remove_dir_all);
    tell(app, None);
    removed.map_err(|e| e.to_string())
}

async fn bring(
    app: &AppHandle,
    library: &Packed,
    draft: &Path,
    ready: &Path,
) -> Result<(), Trouble> {
    std::fs::create_dir_all(draft)?;
    let client = Outside::new(|| {
        Client::builder()
            .connect_timeout(Duration::from_secs(15))
            .read_timeout(Duration::from_secs(30))
    });
    let total = library.size + MODEL_SIZE;
    let mut shown = 0;
    let mut progress = |done: u64| {
        let percent = done * 100 / total;
        if percent > shown {
            shown = percent;
            let progress = percent as f64 / 100.0;
            tell(app, Some(Files { state: State::Loading, progress, reason: None }));
        }
    };

    let mut packed = Vec::with_capacity(library.size as usize);
    fetch(&client, LIBRARY_URL, library.from, library.size, |bytes, done| {
        packed.extend_from_slice(bytes);
        progress(done);
        Ok(())
    })
    .await?;
    let mut unpacked = Vec::new();
    DeflateDecoder::new(packed.as_slice()).read_to_end(&mut unpacked)?;
    check(Sha256::digest(&unpacked), library.sha256)?;
    std::fs::write(draft.join(LIBRARY), unpacked)?;

    let whole = draft.join("model.part");
    let mut file = BufWriter::new(std::fs::File::create(&whole)?);
    let mut hash = Sha256::new();
    fetch(&client, MODEL_URL, 0, MODEL_SIZE, |bytes, done| {
        hash.update(bytes);
        progress(library.size + done);
        file.write_all(bytes)
    })
    .await?;
    file.flush()?;
    drop(file);
    check(hash.finalize(), MODEL_SHA256)?;

    let into = draft.to_path_buf();
    tokio::task::spawn_blocking(move || {
        let mut weights = BufWriter::new(std::fs::File::create(into.join(WEIGHTS))?);
        let model = weights::take_out(&std::fs::read(&whole)?, &mut weights, WEIGHTS)?;
        weights.flush()?;
        std::fs::write(into.join(MODEL), model)?;
        std::fs::remove_file(whole)
    })
    .await
    .map_err(|e| Trouble(Reason::Disk, e.to_string()))??;

    helper::try_out(draft).await.map_err(|said| Trouble(Reason::Start, said))?;
    Ok(std::fs::rename(draft, ready)?)
}

fn check(hash: impl AsRef<[u8]>, expected: &str) -> Result<(), Trouble> {
    if hex::encode(hash) == expected {
        return Ok(());
    }
    Err(Trouble(Reason::Network, "the file is not the expected one".into()))
}

/// Passes a part of a remote file on, with how much of it has come. A connection that breaks is
/// taken up where it broke.
async fn fetch(
    client: &Outside,
    url: &str,
    from: u64,
    size: u64,
    mut pass: impl FnMut(&[u8], u64) -> std::io::Result<()>,
) -> Result<(), Trouble> {
    const TRIES: u32 = 4;
    let mut done = 0;
    let mut failed = 0;
    loop {
        let began = done;
        let range = format!("bytes={}-{}", from + done, from + size - 1);
        let broke = match client.now().get(url).header(RANGE, range).send().await {
            Err(error) => error,
            Ok(answer) => {
                let mut answer = answer.error_for_status()?;
                if answer.status() != StatusCode::PARTIAL_CONTENT {
                    return Err(Trouble(Reason::Network, "the server sends only whole files".into()));
                }
                loop {
                    match answer.chunk().await {
                        Ok(Some(bytes)) if done + bytes.len() as u64 <= size => {
                            done += bytes.len() as u64;
                            pass(&bytes, done)?;
                        }
                        Ok(_) if done == size => return Ok(()),
                        Ok(_) => return Err(Trouble(Reason::Network, "another length".into())),
                        Err(error) => break error,
                    }
                }
            }
        };
        failed = if done > began { 1 } else { failed + 1 };
        if failed == TRIES {
            return Err(broke.into());
        }
        tokio::time::sleep(Duration::from_secs(2 * u64::from(failed))).await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn this_computer_has_a_library() {
        let library = library().expect("a library for the computer the tests run on");
        assert_eq!(library.sha256.len(), 64);
    }

    #[test]
    fn only_the_expected_file_is_taken() {
        let empty = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
        assert!(check(Sha256::digest(b""), empty).is_ok());
        assert!(check(Sha256::digest(b"x"), empty).is_err());
    }
}
