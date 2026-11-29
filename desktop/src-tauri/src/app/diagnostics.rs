use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{Receiver, Sender};
use std::sync::OnceLock;

use chrono::Local;
use tauri::{AppHandle, Manager};

const LOG_FILE_NAME: &str = "desktop.log";
const LOG_ROTATED_NAME: &str = "desktop.log.1";
/// The log was never rotated and reached 2 MB in two weeks of warnings.
const LOG_MAX_BYTES: u64 = 2 * 1024 * 1024;

fn log_file_path(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    let dir = app
        .path()
        .app_log_dir()
        .map_err(|e| format!("failed to resolve app log dir: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("failed to create app log dir: {e}"))?;
    Ok(dir.join(LOG_FILE_NAME))
}

/// Started on the first logged line; until then `append_log_line` writes directly and is the
/// only place allowed to rotate (a running writer keeps its handle on the rotated file).
static WRITER: OnceLock<Option<Sender<String>>> = OnceLock::new();

fn rotate_file(path: &Path) {
    let rotated = path.with_file_name(LOG_ROTATED_NAME);
    fs::remove_file(&rotated).ok();
    fs::rename(path, &rotated).ok();
}

fn append_log_line(app: &AppHandle, line: &str) -> Result<(), String> {
    let path = log_file_path(app)?;
    // The previous session's log is rotated here, before this session's header goes in: rotating
    // from the writer thread later would leave SESSION STARTED in desktop.log.1.
    if WRITER.get().is_none() && fs::metadata(&path).is_ok_and(|meta| meta.len() >= LOG_MAX_BYTES) {
        rotate_file(&path);
    }
    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .map_err(|e| format!("failed to open log file: {e}"))?;

    writeln!(file, "{line}").map_err(|e| format!("failed to write log file: {e}"))?;
    Ok(())
}

fn format_log_line(level: &str, message: &str) -> String {
    let timestamp = Local::now().format("%Y-%m-%d %H:%M:%S");
    format!("[{timestamp}] [{level}] {message}")
}

pub fn log_native(app: &AppHandle, level: &str, message: impl AsRef<str>) {
    let _ = append_log_line(app, &format_log_line(level, message.as_ref()));
}

/// Routes a panic into `desktop.log` before the process unwinds: a release build has no
/// console (windows_subsystem = "windows") and the default hook's output goes nowhere.
pub fn install_panic_hook(app: &AppHandle) {
    let handle = app.clone();
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let payload = info
            .payload()
            .downcast_ref::<&str>()
            .map(|text| (*text).to_string())
            .or_else(|| info.payload().downcast_ref::<String>().cloned())
            .unwrap_or_else(|| "unknown panic".to_string());
        let location = info
            .location()
            .map(|place| format!("{}:{}:{}", place.file(), place.line(), place.column()))
            .unwrap_or_else(|| "unknown location".to_string());
        let thread = std::thread::current()
            .name()
            .unwrap_or("unnamed")
            .to_string();
        // Synchronous on purpose: the log writer thread may not run before the process dies.
        let _ = append_log_line(
            &handle,
            &format_log_line(
                "PANIC",
                &format!("{payload} in thread '{thread}' at {location}"),
            ),
        );
        default_hook(info);
    }));
}

/// Before `Builder::build` there is no AppHandle, so a panic while plugins initialise would
/// leave nothing behind. This writes it to a temp file; `install_panic_hook` replaces the hook
/// with the log-file one once the app exists.
pub fn install_early_panic_hook() {
    let path = std::env::temp_dir().join("soundcloud-mod-panic.log");
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let payload = info
            .payload()
            .downcast_ref::<&str>()
            .map(|text| (*text).to_string())
            .or_else(|| info.payload().downcast_ref::<String>().cloned())
            .unwrap_or_else(|| "unknown panic".to_string());
        let location = info
            .location()
            .map(|place| format!("{}:{}:{}", place.file(), place.line(), place.column()))
            .unwrap_or_else(|| "unknown location".to_string());
        let line = format_log_line(
            "PANIC",
            &format!("{payload} at {location} (before the app handle existed)"),
        );
        if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(&path) {
            let _ = writeln!(file, "{line}");
        }
        default_hook(info);
    }));
}

pub fn mark_session_ended(app: &AppHandle) {
    let _ = append_log_line(
        app,
        &format_log_line("INFO", "------------ SESSION ENDED ------------------"),
    );
}

pub fn mark_session_started(app: &AppHandle) {
    let _ = append_log_line(
        app,
        &format_log_line("INFO", "------------ SESSION STARTED -----------------"),
    );
    if let Ok(path) = log_file_path(app) {
        let _ = append_log_line(
            app,
            &format_log_line("INFO", &format!("Log file: {}", path.display())),
        );
    }
    let version = app.package_info().version.to_string();
    let _ = append_log_line(
        app,
        &format_log_line(
            "INFO",
            &format!("SoundCloud Mod {version} on {}", std::env::consts::OS),
        ),
    );
}

#[tauri::command]
pub fn diagnostics_log(app: AppHandle, level: String, message: String) -> Result<(), String> {
    let line = format_log_line(&level, &message);
    let Some(tx) = log_writer(&app) else {
        return append_log_line(&app, &line);
    };
    tx.send(line).map_err(|_| "log writer stopped".to_string())
}

fn rotate_if_needed(path: &Path, written: u64, file: &mut Option<std::fs::File>) -> u64 {
    if written < LOG_MAX_BYTES {
        return written;
    }
    *file = None;
    rotate_file(path);
    *file = OpenOptions::new().create(true).append(true).open(path).ok();
    0
}

fn writer_loop(path: PathBuf, rx: Receiver<String>) {
    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .ok();
    let mut written = fs::metadata(&path).map(|meta| meta.len()).unwrap_or(0);

    while let Ok(line) = rx.recv() {
        if file.is_none() {
            file = OpenOptions::new()
                .create(true)
                .append(true)
                .open(&path)
                .ok();
        }
        written = rotate_if_needed(&path, written, &mut file);
        if let Some(handle) = file.as_mut() {
            if handle.write_all(line.as_bytes()).is_ok() && handle.write_all(b"\n").is_ok() {
                written += line.len() as u64 + 1;
            }
        }
    }
}

/// Console lines leave the caller on a channel and are written by one thread with an open
/// handle: every warning used to open, write and close the file on the main thread, and the
/// slow-task warnings alone did that thousands of times per session.
fn log_writer(app: &AppHandle) -> Option<&'static Sender<String>> {
    WRITER
        .get_or_init(|| {
            let path = log_file_path(app).ok()?;
            let (tx, rx) = std::sync::mpsc::channel::<String>();
            std::thread::Builder::new()
                .name("diagnostics-log".into())
                .spawn(move || writer_loop(path, rx))
                .ok()?;
            Some(tx)
        })
        .as_ref()
}

#[cfg(target_os = "linux")]
#[derive(Default)]
struct FdSnapshot {
    open: usize,
    soft_limit: u64,
    hard_limit: u64,
    sockets: usize,
    pipes: usize,
    anon_inodes: usize,
    files: usize,
    other: usize,
}

#[cfg(target_os = "linux")]
const FD_MONITOR_INTERVAL_SECS: u64 = 15;
#[cfg(target_os = "linux")]
const FD_HIGH_WATER_LOG_MIN: usize = 256;
#[cfg(target_os = "linux")]
const FD_WARN_PCT: u64 = 70;
#[cfg(target_os = "linux")]
const FD_CRITICAL_PCT: u64 = 85;

#[cfg(target_os = "linux")]
fn read_fd_limits() -> Result<(u64, u64), String> {
    let mut limit = libc::rlimit {
        rlim_cur: 0,
        rlim_max: 0,
    };

    unsafe {
        if libc::getrlimit(libc::RLIMIT_NOFILE, &mut limit) != 0 {
            return Err("getrlimit(RLIMIT_NOFILE) failed".into());
        }
    }

    Ok((limit.rlim_cur, limit.rlim_max))
}

#[cfg(target_os = "linux")]
fn classify_fd(target: &str, snapshot: &mut FdSnapshot) {
    if target.starts_with("socket:") {
        snapshot.sockets += 1;
    } else if target.starts_with("pipe:") {
        snapshot.pipes += 1;
    } else if target.starts_with("anon_inode:") {
        snapshot.anon_inodes += 1;
    } else if target.starts_with('/') {
        snapshot.files += 1;
    } else {
        snapshot.other += 1;
    }
}

#[cfg(target_os = "linux")]
fn read_fd_snapshot() -> Result<FdSnapshot, String> {
    let (soft_limit, hard_limit) = read_fd_limits()?;
    let mut snapshot = FdSnapshot {
        soft_limit,
        hard_limit,
        ..FdSnapshot::default()
    };

    let entries =
        fs::read_dir("/proc/self/fd").map_err(|e| format!("read_dir(/proc/self/fd): {e}"))?;
    for entry in entries {
        let entry = entry.map_err(|e| format!("fd entry read failed: {e}"))?;
        snapshot.open += 1;

        let target = fs::read_link(entry.path())
            .ok()
            .map(|p| p.to_string_lossy().into_owned())
            .unwrap_or_default();
        classify_fd(&target, &mut snapshot);
    }

    Ok(snapshot)
}

#[cfg(target_os = "linux")]
fn format_fd_snapshot(snapshot: &FdSnapshot) -> String {
    let pct = if snapshot.soft_limit > 0 {
        (snapshot.open as u64).saturating_mul(100) / snapshot.soft_limit
    } else {
        0
    };

    format!(
        "[FD] open={}/{} (hard={}) {}% sockets={} pipes={} anon_inode={} files={} other={}",
        snapshot.open,
        snapshot.soft_limit,
        snapshot.hard_limit,
        pct,
        snapshot.sockets,
        snapshot.pipes,
        snapshot.anon_inodes,
        snapshot.files,
        snapshot.other
    )
}

#[cfg(target_os = "linux")]
pub fn start_linux_fd_monitor(app: &AppHandle) {
    let handle = app.clone();

    tauri::async_runtime::spawn(async move {
        let mut high_water = 0usize;
        let mut last_warn_bucket = 0u64;
        let mut last_critical_bucket = 0u64;

        loop {
            let snapshot = match tauri::async_runtime::spawn_blocking(read_fd_snapshot).await {
                Ok(Ok(snapshot)) => snapshot,
                Ok(Err(err)) => {
                    log_native(&handle, "WARN", format!("[FD] Snapshot failed: {err}"));
                    tokio::time::sleep(std::time::Duration::from_secs(FD_MONITOR_INTERVAL_SECS))
                        .await;
                    continue;
                }
                Err(err) => {
                    log_native(&handle, "WARN", format!("[FD] Snapshot task failed: {err}"));
                    tokio::time::sleep(std::time::Duration::from_secs(FD_MONITOR_INTERVAL_SECS))
                        .await;
                    continue;
                }
            };

            let usage_pct = if snapshot.soft_limit > 0 {
                (snapshot.open as u64).saturating_mul(100) / snapshot.soft_limit
            } else {
                0
            };

            if high_water == 0 {
                high_water = snapshot.open;
                log_native(
                    &handle,
                    "INFO",
                    format!("[FD] Monitor started {}", format_fd_snapshot(&snapshot)),
                );
            } else if snapshot.open > high_water {
                high_water = snapshot.open;
                if snapshot.open >= FD_HIGH_WATER_LOG_MIN {
                    log_native(
                        &handle,
                        "INFO",
                        format!("[FD] New high-water mark {}", format_fd_snapshot(&snapshot)),
                    );
                }
            }

            if usage_pct >= FD_CRITICAL_PCT {
                let bucket = usage_pct / 2;
                if bucket > last_critical_bucket {
                    last_critical_bucket = bucket;
                    log_native(
                        &handle,
                        "ERROR",
                        format!(
                            "[FD] Critical descriptor pressure {}",
                            format_fd_snapshot(&snapshot)
                        ),
                    );
                }
            } else if usage_pct >= FD_WARN_PCT {
                let bucket = usage_pct / 5;
                if bucket > last_warn_bucket {
                    last_warn_bucket = bucket;
                    log_native(
                        &handle,
                        "WARN",
                        format!(
                            "[FD] High descriptor pressure {}",
                            format_fd_snapshot(&snapshot)
                        ),
                    );
                }
            }

            tokio::time::sleep(std::time::Duration::from_secs(FD_MONITOR_INTERVAL_SECS)).await;
        }
    });
}

#[cfg(not(target_os = "linux"))]
pub fn start_linux_fd_monitor(_app: &AppHandle) {}
