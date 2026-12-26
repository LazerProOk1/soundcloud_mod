//! The likes of a listener, as SoundCloud shows them to everybody on the profile page.

use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::{AnonClient, SC_API_V2};

/// A blocked connection can open and then stay silent.
const PAGE_TIMEOUT: Duration = Duration::from_secs(15);
const PAGE_SIZE: usize = 200;
const MAX_PAGES: usize = 100;

#[derive(Deserialize)]
struct LikesPage {
    collection: Vec<Value>,
    next_href: Option<String>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all(serialize = "camelCase"))]
pub struct SiteLike {
    #[serde(rename(deserialize = "created_at"))]
    liked_at: String,
    track: SiteTrack,
}

/// The fields the interface has a use for: the whole answer is three times larger.
#[derive(Deserialize, Serialize)]
struct SiteTrack {
    id: u64,
    urn: String,
    title: String,
    /// Half a minute where only a preview is given.
    duration: u64,
    #[serde(skip_serializing)]
    full_duration: Option<u64>,
    #[serde(skip_serializing)]
    policy: Option<String>,
    #[serde(skip_deserializing)]
    access: &'static str,
    #[serde(skip_deserializing)]
    user_favorite: bool,
    artwork_url: Option<String>,
    permalink_url: Option<String>,
    waveform_url: Option<String>,
    genre: Option<String>,
    tag_list: Option<String>,
    created_at: Option<String>,
    comment_count: Option<u64>,
    playback_count: Option<u64>,
    likes_count: Option<u64>,
    reposts_count: Option<u64>,
    sharing: Option<String>,
    publisher_metadata: Option<Value>,
    user: SiteUser,
}

#[derive(Deserialize, Serialize)]
struct SiteUser {
    id: u64,
    urn: String,
    username: String,
    avatar_url: Option<String>,
    permalink_url: Option<String>,
}

/// Entries without a song that can be shown are left out.
fn read_page(collection: Vec<Value>) -> impl Iterator<Item = SiteLike> {
    collection
        .into_iter()
        .filter_map(|entry| serde_json::from_value::<SiteLike>(entry).ok())
        .map(|mut like| {
            let track = &mut like.track;
            track.duration = track.duration.max(track.full_duration.unwrap_or(0));
            track.access = match track.policy.as_deref() {
                Some("BLOCK") => "blocked",
                Some("SNIP") => "preview",
                _ => "playable",
            };
            track.user_favorite = true;
            like
        })
}

fn is_likes_url(url: &str) -> bool {
    url.strip_prefix(SC_API_V2)
        .is_some_and(|path| path.starts_with("/users/"))
}

impl AnonClient {
    /// Every like of an open profile, newest first. Needs no sign-in.
    pub async fn user_likes(&self, user_id: u64) -> Result<Vec<SiteLike>, String> {
        if self.in_cooldown() {
            return Err("soundcloud.com does not answer".into());
        }
        let result = self.read_likes(user_id).await;
        match &result {
            Ok(likes) => {
                self.note_success();
                self.log("INFO", format!("read {} likes from the site", likes.len()));
            }
            Err(error) => {
                // A refusal is an answer too: the site opens.
                if !error.starts_with("HTTP") {
                    self.note_failure();
                }
                self.log("WARN", format!("likes of the site: {error}"));
            }
        }
        result
    }

    async fn read_likes(&self, user_id: u64) -> Result<Vec<SiteLike>, String> {
        let mut url = format!("{SC_API_V2}/users/{user_id}/track_likes?limit={PAGE_SIZE}");
        let mut likes = Vec::new();
        for _ in 0..MAX_PAGES {
            let page = tokio::time::timeout(PAGE_TIMEOUT, self.fetch_api::<LikesPage>(&url))
                .await
                .map_err(|_| "no answer in time".to_string())??;
            likes.extend(read_page(page.collection));
            match page.next_href {
                Some(next) if is_likes_url(&next) => url = next,
                Some(_) => return Err("the next page is not on SoundCloud".into()),
                None => return Ok(likes),
            }
        }
        // A part of the list would pass for the whole one.
        Err("too many likes".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn like(id: u64, extra: Value) -> Value {
        let mut track = json!({
            "id": id,
            "urn": format!("soundcloud:tracks:{id}"),
            "title": "Song",
            "duration": 30_000,
            "full_duration": 180_000,
            "policy": "SNIP",
            "media": { "transcodings": [] },
            "user": { "id": 7, "urn": "soundcloud:users:7", "username": "Artist" },
        });
        track
            .as_object_mut()
            .unwrap()
            .extend(extra.as_object().unwrap().clone());
        json!({ "created_at": "2026-12-20T10:00:00Z", "kind": "like", "track": track })
    }

    #[test]
    fn a_like_reaches_the_interface_in_the_shape_of_its_tracks() {
        let likes: Vec<_> = read_page(vec![like(1, json!({}))]).collect();
        let sent = serde_json::to_value(&likes).unwrap();
        assert_eq!(sent[0]["likedAt"], "2026-12-20T10:00:00Z");
        let track = &sent[0]["track"];
        assert_eq!(track["urn"], "soundcloud:tracks:1");
        assert_eq!(track["duration"], 180_000);
        assert_eq!(track["access"], "preview");
        assert_eq!(track["user_favorite"], true);
        assert_eq!(track["user"]["username"], "Artist");
        assert!(track.get("media").is_none() && track.get("policy").is_none());
    }

    #[test]
    fn an_entry_without_a_song_does_not_spoil_the_page() {
        let page = vec![
            json!({ "created_at": "2026-12-20T10:00:00Z", "track": null }),
            like(2, json!({ "policy": "BLOCK" })),
            like(3, json!({ "policy": "MONETIZE" })),
        ];
        let access: Vec<_> = read_page(page).map(|like| like.track.access).collect();
        assert_eq!(access, ["blocked", "playable"]);
    }

    #[test]
    fn the_next_page_is_asked_for_only_on_soundcloud() {
        assert!(is_likes_url(
            "https://api-v2.soundcloud.com/users/7/track_likes?offset=1"
        ));
        assert!(!is_likes_url(
            "https://api-v2.soundcloud.com.evil.example/users/7"
        ));
        assert!(!is_likes_url("https://evil.example/users/7"));
    }

    /// Reads a real open profile: `cargo test --lib site_likes_live -- --ignored --nocapture`.
    #[tokio::test]
    #[ignore = "needs SoundCloud"]
    async fn site_likes_live() {
        let client = AnonClient::new(reqwest::Client::new());
        let likes = client.user_likes(126_878_975).await.unwrap();
        println!("{} likes", likes.len());
        assert!(likes.len() > 1000);
        assert!(likes
            .windows(2)
            .all(|two| two[0].liked_at >= two[1].liked_at));
    }
}
