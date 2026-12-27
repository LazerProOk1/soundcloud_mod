use std::path::{Path, PathBuf};
use std::sync::{Arc, LazyLock};

use tauri::{ipc::Channel, AppHandle};
use tokio::sync::{watch, Mutex};

use super::helper::{self, Heard, ROW_SECS};
use super::install::{self, Files};
use super::place::{self, Answer, Line, Place};

/// The songs heard last, the newest at the end: the one that plays, the one after it, and the one
/// before, which the listener may go back to.
static HEARD: Mutex<Vec<(PathBuf, Arc<Heard>)>> = Mutex::const_new(Vec::new());
const KEPT: usize = 3;
/// The song that plays. Listening to another one stops when it changes.
static WANTED: LazyLock<watch::Sender<PathBuf>> = LazyLock::new(watch::Sender::default);
/// What was heard so far of the song that is being listened to.
static SO_FAR: LazyLock<watch::Sender<(PathBuf, Arc<Heard>)>> =
    LazyLock::new(watch::Sender::default);

#[tauri::command]
pub fn voice_files(app: AppHandle) -> Files {
    install::files(&app)
}

#[tauri::command]
pub async fn voice_install(app: AppHandle) -> Result<(), String> {
    install::install(&app).await
}

#[tauri::command]
pub async fn voice_remove(app: AppHandle) -> Result<(), String> {
    // A library in use cannot be deleted everywhere.
    WANTED.send_replace(PathBuf::new());
    let mut heard = HEARD.lock().await;
    heard.clear();
    install::remove(&app).await
}

/// Listens to a song while its text is still being looked for. `ahead`: it does not play yet.
#[tauri::command]
pub async fn voice_hear(path: PathBuf, ahead: bool, app: AppHandle) -> Result<(), String> {
    hear(&app, path, ahead).await.map(drop)
}

/// Finds which of the texts is sung in this file, and where its words are. A single text is only
/// looked for, not compared; `early` is told its place as soon as the beginning of the song gives
/// it, and how many seconds of the song were heard by then. `ahead`: the song does not play yet.
#[tauri::command]
pub async fn voice_place_lyrics(
    path: PathBuf,
    texts: Vec<Vec<Line>>,
    ahead: bool,
    early: Channel<(f64, Place)>,
    app: AppHandle,
) -> Result<Answer, String> {
    let texts = Arc::new(texts);
    let heard = tokio::select! {
        biased;
        heard = hear(&app, path.clone(), ahead) => heard?,
        () = tell_early(&path, &texts, &early) => unreachable!(),
    };
    tauri::async_runtime::spawn_blocking(move || place::answer(&heard, &texts))
        .await
        .map_err(|e| e.to_string())
}

/// Tells the place of a single text by what was heard so far, piece after piece: the part that
/// plays may come later in the song. Never comes back.
async fn tell_early(path: &Path, texts: &Arc<Vec<Vec<Line>>>, early: &Channel<(f64, Place)>) {
    let mut so_far = SO_FAR.subscribe();
    so_far.mark_changed();
    while texts.len() == 1 && so_far.changed().await.is_ok() {
        let (song, heard) = so_far.borrow_and_update().clone();
        if song != path {
            continue;
        }
        let texts = Arc::clone(texts);
        let secs = heard.len() as f64 * ROW_SECS;
        let place = tauri::async_runtime::spawn_blocking(move || place::early(&heard, &texts[0]));
        if let Ok(Some(place)) = place.await {
            let _ = early.send((secs, place));
        }
    }
    std::future::pending().await
}

async fn hear(app: &AppHandle, song: PathBuf, ahead: bool) -> Result<Arc<Heard>, String> {
    let mut wanted = WANTED.subscribe();
    if !ahead {
        WANTED.send_replace(song.clone());
    }
    let mut kept = HEARD.lock().await;
    if let Some((_, heard)) = kept.iter().find(|(path, _)| *path == song) {
        return Ok(Arc::clone(heard));
    }
    let dir = install::folder(app).ok_or("not installed")?;
    let tell = |heard: &Heard| {
        SO_FAR.send_replace((song.clone(), Arc::new(heard.clone())));
    };
    let heard = tokio::select! {
        biased;
        () = left(&mut wanted, &song) => return Err("another song".into()),
        heard = helper::hear(&dir, &song, tell) => Arc::new(heard?),
    };
    if kept.len() == KEPT {
        kept.remove(0);
    }
    kept.push((song, Arc::clone(&heard)));
    Ok(heard)
}

/// Comes back when another song than this begins to play.
async fn left(wanted: &mut watch::Receiver<PathBuf>, song: &Path) {
    while wanted.changed().await.is_ok() {
        if *wanted.borrow_and_update() != song {
            return;
        }
    }
    std::future::pending().await
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::time::{timeout, Duration};

    #[tokio::test]
    async fn listening_ahead_stops_only_for_another_song() {
        let (plays, _) = watch::channel(PathBuf::from("one"));
        let mut wanted = plays.subscribe();
        let soon = Duration::from_millis(20);
        let next = Path::new("two");
        assert!(timeout(soon, left(&mut wanted, next)).await.is_err());
        plays.send_replace("two".into());
        assert!(timeout(soon, left(&mut wanted, next)).await.is_err());
        plays.send_replace("three".into());
        assert!(timeout(soon, left(&mut wanted, next)).await.is_ok());
    }
}
