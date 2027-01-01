//! The lists of a listener, as SoundCloud shows them to everybody on the profile page.

use std::future::Future;
use std::time::Duration;

use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::Value;

use super::{AnonClient, SC_API_V2};

/// A blocked connection can open and then stay silent.
const PAGE_TIMEOUT: Duration = Duration::from_secs(15);
const MAX_PAGES: usize = 100;

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum SiteList {
    Likes,
    Playlists,
    LikedPlaylists,
    Followings,
}

impl SiteList {
    fn path(self) -> &'static str {
        match self {
            Self::Likes => "track_likes?limit=200",
            // They come with their songs, so a page is heavy.
            Self::Playlists => "playlists?limit=50",
            Self::LikedPlaylists => "playlist_likes?limit=200",
            Self::Followings => "followings?limit=200",
        }
    }

    /// None for an entry that cannot be shown: a removed song leaves an empty one.
    fn read(self, entry: Value) -> Option<SiteEntry> {
        let (at, item) = match self {
            Self::Likes => {
                let Liked { created_at, item } = serde_json::from_value(entry).ok()?;
                (created_at, SiteItem::Track(as_liked_track(item)))
            }
            Self::Playlists => {
                let playlist: SitePlaylist = serde_json::from_value(entry).ok()?;
                (playlist.created_at.clone(), as_playlist(playlist, None))
            }
            Self::LikedPlaylists => {
                let Liked { created_at, item } = serde_json::from_value(entry).ok()?;
                (created_at, as_playlist(item, Some(true)))
            }
            Self::Followings => (None, SiteItem::User(serde_json::from_value(entry).ok()?)),
        };
        Some(SiteEntry { at, item })
    }
}

#[derive(Deserialize)]
struct Page {
    collection: Vec<Value>,
    next_href: Option<String>,
}

#[derive(Deserialize)]
struct Liked<T> {
    created_at: Option<String>,
    #[serde(alias = "track", alias = "playlist")]
    item: T,
}

#[derive(Serialize)]
pub struct SiteEntry {
    /// When it got into the list; SoundCloud does not tell it of followings.
    at: Option<String>,
    item: SiteItem,
}

#[derive(Serialize)]
#[serde(untagged)]
enum SiteItem {
    Track(SiteTrack),
    Playlist(SitePlaylist),
    User(SiteUser),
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
struct SitePlaylist {
    id: u64,
    #[serde(skip_deserializing)]
    urn: String,
    title: String,
    #[serde(default)]
    description: Option<String>,
    duration: u64,
    artwork_url: Option<String>,
    permalink_url: Option<String>,
    #[serde(default)]
    genre: String,
    #[serde(default)]
    tag_list: String,
    track_count: u64,
    likes_count: Option<u64>,
    created_at: Option<String>,
    last_modified: Option<String>,
    sharing: Option<String>,
    #[serde(rename(serialize = "playlist_type"))]
    set_type: Option<String>,
    #[serde(skip_deserializing, skip_serializing_if = "Option::is_none")]
    user_favorite: Option<bool>,
    user: SiteUser,
    #[serde(default, skip_serializing)]
    tracks: Vec<Cover>,
}

#[derive(Deserialize)]
struct Cover {
    artwork_url: Option<String>,
}

#[derive(Deserialize, Serialize)]
struct SiteUser {
    id: u64,
    urn: String,
    username: String,
    avatar_url: Option<String>,
    permalink_url: Option<String>,
    followers_count: Option<u64>,
    followings_count: Option<u64>,
    track_count: Option<u64>,
    city: Option<String>,
}

fn as_liked_track(mut track: SiteTrack) -> SiteTrack {
    track.duration = track.duration.max(track.full_duration.unwrap_or(0));
    track.access = match track.policy.as_deref() {
        Some("BLOCK") => "blocked",
        Some("SNIP") => "preview",
        _ => "playable",
    };
    track.user_favorite = true;
    track
}

fn as_playlist(mut playlist: SitePlaylist, user_favorite: Option<bool>) -> SiteItem {
    playlist.urn = format!("soundcloud:playlists:{}", playlist.id);
    playlist.user_favorite = user_favorite;
    // SoundCloud shows a playlist without a cover of its own under the cover of its first song.
    if playlist.artwork_url.is_none() {
        playlist.artwork_url = playlist.tracks.iter().find_map(|it| it.artwork_url.clone());
    }
    SiteItem::Playlist(playlist)
}

fn is_profile_url(url: &str) -> bool {
    url.strip_prefix(SC_API_V2)
        .is_some_and(|path| path.starts_with("/users/"))
}

impl AnonClient {
    /// A whole list of an open profile, newest first. Needs no sign-in.
    pub async fn site_list(&self, user_id: u64, list: SiteList) -> Result<Vec<SiteEntry>, String> {
        self.read_site(
            &format!("{list:?}"),
            self.read_site_list(user_id, list),
            Vec::len,
        )
        .await
    }

    /// Reads `what` past the server, unless the site has just kept silent, and remembers how it went.
    pub(super) async fn read_site<T>(
        &self,
        what: &str,
        read: impl Future<Output = Result<T, String>>,
        count: impl Fn(&T) -> usize,
    ) -> Result<T, String> {
        if self.in_cooldown() {
            return Err("soundcloud.com does not answer".into());
        }
        let result = read.await;
        match &result {
            Ok(items) => {
                self.note_success();
                self.log("INFO", format!("{what} of the site: {} read", count(items)));
            }
            Err(error) => {
                // A refusal is an answer too: the site opens.
                if !error.starts_with("HTTP") {
                    self.note_failure();
                }
                self.log("WARN", format!("{what} of the site: {error}"));
            }
        }
        result
    }

    pub(super) async fn site_page<T: DeserializeOwned>(&self, url: &str) -> Result<T, String> {
        tokio::time::timeout(PAGE_TIMEOUT, self.fetch_api(url))
            .await
            .map_err(|_| "no answer in time".to_string())?
    }

    async fn read_site_list(&self, user_id: u64, list: SiteList) -> Result<Vec<SiteEntry>, String> {
        let mut url = format!("{SC_API_V2}/users/{user_id}/{}", list.path());
        let mut entries = Vec::new();
        for _ in 0..MAX_PAGES {
            let page: Page = self.site_page(&url).await?;
            entries.extend(page.collection.into_iter().filter_map(|it| list.read(it)));
            match page.next_href {
                Some(next) if is_profile_url(&next) => url = next,
                Some(_) => return Err("the next page is not on SoundCloud".into()),
                None => return Ok(entries),
            }
        }
        // A part of the list would pass for the whole one.
        Err("the list is too long".into())
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use super::*;
    use crate::network::outside::Outside;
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

    fn sent(list: SiteList, entries: Vec<Value>) -> Value {
        let read: Vec<_> = entries.into_iter().filter_map(|it| list.read(it)).collect();
        serde_json::to_value(read).unwrap()
    }

    #[test]
    fn a_like_reaches_the_interface_in_the_shape_of_its_tracks() {
        let sent = sent(SiteList::Likes, vec![like(1, json!({}))]);
        assert_eq!(sent[0]["at"], "2026-12-20T10:00:00Z");
        let track = &sent[0]["item"];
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
        let sent = sent(SiteList::Likes, page);
        assert_eq!(sent.as_array().unwrap().len(), 2);
        assert_eq!(sent[0]["item"]["access"], "blocked");
        assert_eq!(sent[1]["item"]["access"], "playable");
    }

    #[test]
    fn a_playlist_gets_its_urn_and_the_cover_of_its_first_song() {
        let playlist = json!({
            "id": 5, "title": "Mine", "duration": 1, "track_count": 2, "set_type": "album",
            "artwork_url": null, "created_at": "2026-12-01T10:00:00Z", "genre": "",
            "tracks": [{ "id": 1 }, { "id": 2, "artwork_url": "https://i1.sndcdn.com/a.jpg" }],
            "user": { "id": 7, "urn": "soundcloud:users:7", "username": "Me" },
        });
        let own = sent(SiteList::Playlists, vec![playlist.clone()]);
        assert_eq!(own[0]["at"], "2026-12-01T10:00:00Z");
        let item = &own[0]["item"];
        assert_eq!(item["urn"], "soundcloud:playlists:5");
        assert_eq!(item["artwork_url"], "https://i1.sndcdn.com/a.jpg");
        assert_eq!(item["playlist_type"], "album");
        assert!(item.get("tracks").is_none() && item.get("user_favorite").is_none());

        let entry = json!({ "created_at": "2026-12-20T10:00:00Z", "playlist": playlist });
        let liked = sent(SiteList::LikedPlaylists, vec![entry]);
        assert_eq!(liked[0]["at"], "2026-12-20T10:00:00Z");
        assert_eq!(liked[0]["item"]["user_favorite"], true);
    }

    #[test]
    fn the_next_page_is_asked_for_only_on_soundcloud() {
        assert!(is_profile_url(
            "https://api-v2.soundcloud.com/users/7/track_likes?offset=1"
        ));
        assert!(!is_profile_url(
            "https://api-v2.soundcloud.com.evil.example/users/7"
        ));
        assert!(!is_profile_url("https://evil.example/users/7"));
    }

    /// Reads real open profiles: `cargo test --lib site_lists_live -- --ignored --nocapture`.
    #[tokio::test]
    #[ignore = "needs SoundCloud"]
    async fn site_lists_live() {
        let client = AnonClient::new(Arc::new(Outside::new(reqwest::Client::builder)));
        for (user, list, least) in [
            (126_878_975, SiteList::Likes, 1000),
            (1_375_869_859, SiteList::Playlists, 20),
            (1_375_869_859, SiteList::LikedPlaylists, 201),
            (1_375_869_859, SiteList::Followings, 201),
        ] {
            let entries = client.site_list(user, list).await.unwrap();
            println!("{list:?}: {}", entries.len());
            assert!(entries.len() >= least);
            assert!(entries.windows(2).all(|two| two[0].at >= two[1].at));
        }
    }
}
