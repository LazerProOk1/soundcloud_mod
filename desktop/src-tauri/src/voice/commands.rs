use std::path::PathBuf;
use std::sync::{Arc, LazyLock};

use tauri::AppHandle;
use tokio::sync::{watch, Mutex};

use super::helper::{self, Heard};
use super::install::{self, Files};
use super::place::{self, Line, Place};

/// The song heard last: the listener may ask about other texts for it.
static HEARD: Mutex<Option<(PathBuf, Arc<Heard>)>> = Mutex::const_new(None);
/// The song that matters now. Listening to another one stops.
static WANTED: LazyLock<watch::Sender<PathBuf>> = LazyLock::new(watch::Sender::default);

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
    *heard = None;
    install::remove(&app).await
}

/// Finds which of the texts is sung in this file, and where its words are; None when the voice does
/// not tell. A single text is only looked for, not compared.
#[tauri::command]
pub async fn voice_place_lyrics(
    path: PathBuf,
    texts: Vec<Vec<Line>>,
    app: AppHandle,
) -> Result<Option<Place>, String> {
    let heard = hear(&app, path).await?;
    tauri::async_runtime::spawn_blocking(move || place::find(&heard, &texts))
        .await
        .map_err(|e| e.to_string())
}

async fn hear(app: &AppHandle, song: PathBuf) -> Result<Arc<Heard>, String> {
    WANTED.send_replace(song.clone());
    let mut wanted = WANTED.subscribe();
    let mut last = HEARD.lock().await;
    if let Some((_, heard)) = last.as_ref().filter(|(path, _)| *path == song) {
        return Ok(Arc::clone(heard));
    }
    let dir = install::folder(app).ok_or("not installed")?;
    let heard = tokio::select! {
        biased;
        _ = wanted.wait_for(|path| *path != song) => return Err("another song".into()),
        heard = helper::hear(&dir, &song) => Arc::new(heard?),
    };
    *last = Some((song, Arc::clone(&heard)));
    Ok(heard)
}
