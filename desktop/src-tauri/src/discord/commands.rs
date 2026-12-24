use std::sync::{Arc, Mutex};

use discord_rich_presence::{
    activity::{Activity, ActivityType, Assets, Button, StatusDisplayType, Timestamps},
    DiscordIpc, DiscordIpcClient,
};

use crate::shared::constants::DISCORD_CLIENT_ID;

pub struct DiscordState {
    pub client: Mutex<Option<DiscordIpcClient>>,
}

/// What to show; the frontend decides it, because its settings page draws the same card.
#[derive(serde::Deserialize)]
pub struct DiscordCard {
    details: String,
    state: String,
    cover: Option<String>,
    /// Whether to show how far the track is.
    time: bool,
    button: Option<String>,
    button_label: String,
    status: DiscordStatus,
    duration_secs: i64,
    elapsed_secs: i64,
    playback_rate: f64,
}

/// Which line stands beside the name in the member list.
#[derive(Clone, Copy, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DiscordStatus {
    App,
    Artist,
    Track,
}

/// Discord refuses the whole card when a line is shorter than 2 or longer than 128 characters.
fn line(text: &str) -> Option<String> {
    let text = text.trim();
    match text.chars().count() {
        0 => None,
        1 => Some(format!("{text}\u{200b}")),
        _ => Some(text.chars().take(128).collect()),
    }
}

#[tauri::command]
pub fn discord_connect(state: tauri::State<'_, Arc<DiscordState>>) -> Result<bool, String> {
    let mut guard = state.client.lock().map_err(|e| e.to_string())?;
    if guard.is_some() {
        return Ok(true);
    }
    let mut client = DiscordIpcClient::new(DISCORD_CLIENT_ID);
    match client.connect() {
        Ok(_) => {
            println!("[Discord] Connected");
            *guard = Some(client);
            Ok(true)
        }
        // Discord not running is expected, not an error: the frontend retries with backoff.
        Err(_) => Ok(false),
    }
}

#[tauri::command]
pub fn discord_disconnect(state: tauri::State<'_, Arc<DiscordState>>) {
    let Ok(mut guard) = state.client.lock() else {
        return;
    };
    if let Some(ref mut client) = *guard {
        let _ = client.close();
        println!("[Discord] Disconnected");
    }
    *guard = None;
}

#[tauri::command]
pub fn discord_set_activity(
    state: tauri::State<'_, Arc<DiscordState>>,
    card: DiscordCard,
) -> Result<(), String> {
    let mut guard = state.client.lock().map_err(|e| e.to_string())?;
    let client = guard.as_mut().ok_or("Discord not connected")?;

    let mut activity = Activity::new()
        .name("SoundCloud")
        .activity_type(ActivityType::Listening)
        .assets(Assets::new().large_image(card.cover.as_deref().unwrap_or("soundcloud_logo")))
        .status_display_type(match card.status {
            DiscordStatus::App => StatusDisplayType::Name,
            DiscordStatus::Artist => StatusDisplayType::State,
            DiscordStatus::Track => StatusDisplayType::Details,
        });
    if let Some(details) = line(&card.details) {
        activity = activity.details(details);
    }
    if let Some(text) = line(&card.state) {
        activity = activity.state(text);
    }

    if card.time {
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_secs() as i64;
        let mut timestamps = Timestamps::new().start(now - card.elapsed_secs);
        if card.duration_secs > 0 {
            // Real seconds until the end, not seconds of audio: the rate changes how long it takes.
            let left = (card.duration_secs - card.elapsed_secs).max(0) as f64;
            timestamps =
                timestamps.end(now + (left / card.playback_rate.max(0.01)).round() as i64);
        }
        activity = activity.timestamps(timestamps);
    }

    if let Some(url) = &card.button {
        activity = activity.buttons(vec![Button::new(&card.button_label, url)]);
    }

    let result = client.set_activity(activity);

    if result.is_err() {
        *guard = None;
    }

    result.map_err(|e| format!("set_activity: {e}"))?;

    Ok(())
}

#[tauri::command]
pub fn discord_clear_activity(state: tauri::State<'_, Arc<DiscordState>>) -> Result<(), String> {
    let mut guard = state.client.lock().map_err(|e| e.to_string())?;
    if let Some(ref mut client) = *guard {
        client
            .clear_activity()
            .map_err(|e| format!("clear_activity: {e}"))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::line;

    #[test]
    fn lines_have_a_length_discord_takes() {
        assert_eq!(line("  "), None);
        assert_eq!(line("X").unwrap().chars().count(), 2);
        assert_eq!(line(&"ы".repeat(200)).unwrap().chars().count(), 128);
        assert_eq!(line("Freaks").unwrap(), "Freaks");
    }
}
