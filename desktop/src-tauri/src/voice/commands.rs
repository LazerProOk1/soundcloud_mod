use std::path::{Path, PathBuf};
use std::sync::{Arc, LazyLock};

use serde::Serialize;
use tauri::{ipc::Channel, AppHandle};
use tokio::sync::{watch, Mutex};

use super::helper::{self, Heard, ROW_SECS};
use super::install::{self, Files};
use super::place::{self, Answer, Line, Place};

/// The file of a song and what was heard in it.
type Song = (PathBuf, Arc<Heard>);

/// The songs heard last, the newest at the end: the one that plays, the two after it, and the one
/// before, which the listener may go back to.
static HEARD: LazyLock<watch::Sender<Vec<Song>>> = LazyLock::new(watch::Sender::default);
const KEPT: usize = 4;
/// One song is listened to at a time.
static LISTENING: Mutex<()> = Mutex::const_new(());
/// So often the words to look a song up by are told: later ones hardly find what these did not.
const TOLD: usize = 3;
/// The song that plays. Listening to another one stops when it changes.
static WANTED: LazyLock<watch::Sender<PathBuf>> = LazyLock::new(watch::Sender::default);
/// What was heard so far of the song that is being listened to.
static SO_FAR: LazyLock<watch::Sender<Song>> = LazyLock::new(watch::Sender::default);

/// What is known before the whole song was heard.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Early {
    /// Which text is sung and where, and how many seconds of the song were heard by then.
    Place(f64, Place),
    /// The words the song may be looked up by: it has no text, or that of another one.
    Phrases(Vec<String>),
}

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
    let _turn = LISTENING.lock().await;
    HEARD.send_modify(Vec::clear);
    install::remove(&app).await
}

/// Listens to a song while its text is still being looked for. `ahead`: it does not play yet.
#[tauri::command]
pub async fn voice_hear(path: PathBuf, ahead: bool, app: AppHandle) -> Result<(), String> {
    hear(&app, path, ahead).await.map(drop)
}

/// Finds which of the texts is sung in this file, and where its words are. A single text is only
/// looked for, not compared; `early` is told as soon as the beginning of the song gives something.
/// `ahead`: the song does not play yet.
#[tauri::command]
pub async fn voice_place_lyrics(
    path: PathBuf,
    texts: Vec<Vec<Line>>,
    ahead: bool,
    early: Channel<Early>,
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

/// Tells what is known by what was heard so far, piece after piece: the part that plays may come
/// later in the song. Never comes back.
async fn tell_early(path: &Path, texts: &Arc<Vec<Vec<Line>>>, early: &Channel<Early>) {
    let mut so_far = SO_FAR.subscribe();
    so_far.mark_changed();
    let mut told = 0;
    while so_far.changed().await.is_ok() {
        let (song, heard) = so_far.borrow_and_update().clone();
        if song != path {
            continue;
        }
        let texts = Arc::clone(texts);
        let secs = heard.len() as f64 * ROW_SECS;
        let look = texts.len() <= 1 && told < TOLD;
        let said = tauri::async_runtime::spawn_blocking(move || {
            if let Some(place) = place::early(&heard, &texts) {
                return Some(Early::Place(secs, place));
            }
            let phrases = if look { place::other_words(&heard, texts.first()) } else { vec![] };
            (!phrases.is_empty()).then_some(Early::Phrases(phrases))
        });
        if let Ok(Some(said)) = said.await {
            told += usize::from(matches!(said, Early::Phrases(_)));
            let _ = early.send(said);
        }
    }
    std::future::pending().await
}

async fn hear(app: &AppHandle, song: PathBuf, ahead: bool) -> Result<Arc<Heard>, String> {
    let mut wanted = WANTED.subscribe();
    if !ahead {
        // Asked about another text, the song that plays does not stop the listening to the next one.
        WANTED.send_if_modified(|plays| {
            let other = *plays != song;
            plays.clone_from(&song);
            other
        });
    }
    let kept = || {
        let kept = HEARD.borrow();
        kept.iter().find(|(path, _)| *path == song).map(|(_, heard)| Arc::clone(heard))
    };
    // Others may be waiting for their turn: what was heard meanwhile needs none.
    let mut changes = HEARD.subscribe();
    let _turn = tokio::select! {
        biased;
        _ = changes.wait_for(|kept| kept.iter().any(|(path, _)| *path == song)) => None,
        turn = LISTENING.lock() => Some(turn),
    };
    if let Some(heard) = kept() {
        return Ok(heard);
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
    HEARD.send_modify(|kept| {
        if kept.len() == KEPT {
            kept.remove(0);
        }
        kept.push((song, Arc::clone(&heard)));
    });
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
