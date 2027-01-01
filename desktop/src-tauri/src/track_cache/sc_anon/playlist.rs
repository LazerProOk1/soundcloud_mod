//! The songs of an open playlist, as SoundCloud shows them to everybody.

use serde::Deserialize;

use super::{AnonClient, SC_API_V2};

#[derive(Deserialize)]
struct Songs {
    track_count: usize,
    tracks: Vec<Song>,
}

/// Past the first few a song comes with its number only, so nothing else is read here.
#[derive(Deserialize)]
struct Song {
    id: u64,
}

impl Songs {
    /// None when SoundCloud keeps some of them to itself: a part would pass for the whole list.
    fn whole(self) -> Option<Vec<String>> {
        (self.tracks.len() == self.track_count).then(|| {
            self.tracks
                .iter()
                .map(|song| format!("soundcloud:tracks:{}", song.id))
                .collect()
        })
    }
}

impl AnonClient {
    /// The urns of all songs of an open playlist, in its order. Needs no sign-in.
    pub async fn site_playlist(&self, id: u64) -> Result<Vec<String>, String> {
        let url = format!("{SC_API_V2}/playlists/{id}?representation=full");
        let songs = self
            .read_site("Songs", self.site_page::<Songs>(&url), |it| it.tracks.len())
            .await?;
        songs
            .whole()
            .ok_or_else(|| "SoundCloud does not name every song".into())
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use super::*;
    use crate::network::outside::Outside;
    use serde_json::json;

    fn whole(track_count: usize) -> Option<Vec<String>> {
        let songs = json!({
            "track_count": track_count,
            "tracks": [{ "id": 3, "title": "Song" }, { "id": 1, "policy": "BLOCK" }, { "id": 3 }],
        });
        serde_json::from_value::<Songs>(songs).unwrap().whole()
    }

    #[test]
    fn the_songs_keep_their_order_and_their_copies() {
        let urns = ["3", "1", "3"].map(|id| format!("soundcloud:tracks:{id}"));
        assert_eq!(whole(3).unwrap(), urns);
    }

    #[test]
    fn a_part_of_a_playlist_does_not_pass_for_all_of_it() {
        assert_eq!(whole(4), None);
    }

    /// Reads a real open playlist: `cargo test --lib site_playlist_live -- --ignored --nocapture`.
    #[tokio::test]
    #[ignore = "needs SoundCloud"]
    async fn site_playlist_live() {
        let client = AnonClient::new(Arc::new(Outside::new(reqwest::Client::builder)));
        let lists = client
            .site_list(1_375_869_859, super::super::SiteList::Playlists)
            .await
            .unwrap();
        for list in lists.iter().take(5) {
            let list = serde_json::to_value(list).unwrap();
            let id = list["item"]["id"].as_u64().unwrap();
            let songs = client.site_playlist(id).await.unwrap();
            println!("{id}: {}", songs.len());
            assert_eq!(
                Some(songs.len() as u64),
                list["item"]["track_count"].as_u64()
            );
        }
        assert!(client.site_playlist(0).await.is_err());
        assert!(
            !client.in_cooldown(),
            "a playlist that is not there is an answer"
        );
    }
}
