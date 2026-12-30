//! Likes that go to SoundCloud from this computer. A window of soundcloud.com, where the listener has
//! signed in, opens the page of a song and presses its like button. The page cannot call the app: it
//! is not in any capability. The app learns from it only what `soundcloud_page.js` returns.

use std::sync::atomic::{AtomicU32, Ordering};
use std::time::Duration;

use tauri::utils::config::BackgroundThrottlingPolicy;
use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

const LABEL: &str = "soundcloud";
const TITLE: &str = "SoundCloud";
const PAGE: &str = include_str!("soundcloud_page.js");
const SIGN_IN: &str = "https://soundcloud.com/signin";
const HOME: &str = "https://soundcloud.com/discover";
const BLANK: &str = "about:blank";
/// Its own store of cookies, apart from the pages of the app. macOS 13 has only one store.
#[cfg(any(target_os = "macos", windows))]
const PROFILE: [u8; 16] = *b"scmod-soundcloud";
/// The sign-in through these opens a window of its own. Everything else is advertising.
const SIGN_IN_HOSTS: [&str; 5] = [
    "secure.soundcloud.com",
    "accounts.google.com",
    "appleid.apple.com",
    "www.facebook.com",
    "m.facebook.com",
];

const LOOK_EVERY: Duration = Duration::from_millis(500);
/// Looks at a page before giving up on it: 25 seconds.
const LOOKS: u32 = 50;
/// Looks that have to agree, since the heart lights up later than it appears.
const SETTLED: u32 = 3;
/// How long the page may take to read the likes of the listener after the heart has appeared.
const LIKES_KNOWN_BY: u32 = 12;
/// Looks after the press. A like that SoundCloud refuses goes out again within this time.
const HELD: u32 = 6;

#[derive(serde::Deserialize, Default, Clone, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
struct Page {
    ready: bool,
    account: Option<u64>,
    signed_in: bool,
    signed_out: bool,
    song: Option<u64>,
    liked: Option<bool>,
    likes_known: bool,
    check: bool,
}

/// What became of a like or of the sign-in.
#[derive(serde::Serialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
pub enum Outcome {
    Done,
    /// SoundCloud had it already.
    Already,
    /// There is no such song on SoundCloud any more.
    Gone,
    SignedOut,
    OtherAccount,
    /// SoundCloud asks whether a person is there. Only the listener answers that.
    Check,
    /// The like went out again.
    Refused,
    /// The song is open, but its like button is not where it was.
    NoButton,
    NoAnswer,
    /// The listener has closed the window.
    Closed,
}

/// The song whose like is changed, and what it should become.
struct Wanted {
    account: u64,
    song: u64,
    liked: bool,
}

#[derive(PartialEq, Debug)]
enum Step {
    Wait,
    Press,
    End(Outcome),
}

/// What to do about a page that has looked the same for `same` looks.
fn next_step(page: &Page, wanted: &Wanted, same: u32) -> Step {
    if page.check {
        return Step::End(Outcome::Check);
    }
    if !page.ready || same < SETTLED {
        return Step::Wait;
    }
    match page.account {
        None if page.signed_out => return Step::End(Outcome::SignedOut),
        None => return Step::Wait,
        Some(account) if account != wanted.account => return Step::End(Outcome::OtherAccount),
        Some(_) => {}
    }
    // The address of a removed song may belong to another one now.
    if page.song != Some(wanted.song) {
        return Step::End(Outcome::Gone);
    }
    match page.liked {
        None => Step::Wait,
        Some(_) if !page.likes_known && same < LIKES_KNOWN_BY => Step::Wait,
        Some(liked) if liked == wanted.liked => Step::End(Outcome::Already),
        Some(_) => Step::Press,
    }
}

/// Only the address of a song: the window must not be led anywhere else.
fn song_url(address: &str) -> Option<Url> {
    let mut url = Url::parse(address).ok()?;
    let parts = url.path_segments()?.filter(|part| !part.is_empty()).count();
    if url.scheme() != "https" || url.host_str() != Some("soundcloud.com") || parts < 2 {
        return None;
    }
    url.set_query(None);
    url.set_fragment(None);
    Some(url)
}

/// The web engines know only some kinds of proxies, and macOS 13 none at all. What would go past the
/// proxy of the listener does not go.
fn no_proxy() -> Result<(), String> {
    match crate::network::outside::proxy_url() {
        Some(_) => Err("a proxy is on".into()),
        None => Ok(()),
    }
}

fn open(app: &AppHandle, address: &str, visible: bool) -> Result<WebviewWindow, String> {
    let url: Url = address.parse().map_err(|_| "not an address")?;
    let opener = app.clone();
    let builder = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::External(url))
        .title(TITLE)
        .inner_size(1100.0, 800.0)
        .center()
        .visible(visible)
        .focused(visible)
        // The window is hidden while it works.
        .background_throttling(BackgroundThrottlingPolicy::Disabled)
        .on_new_window(move |url, features| {
            static COUNT: AtomicU32 = AtomicU32::new(0);
            let blank = url.as_str() == BLANK || url.as_str().is_empty();
            if !blank && !url.host_str().is_some_and(|h| SIGN_IN_HOSTS.contains(&h)) {
                return NewWindowResponse::Deny;
            }
            let label = format!("{LABEL}-{}", COUNT.fetch_add(1, Ordering::Relaxed));
            let blank = WebviewUrl::External(BLANK.parse().unwrap());
            match WebviewWindowBuilder::new(&opener, label, blank)
                .window_features(features)
                .title(TITLE)
                .build()
            {
                Ok(window) => NewWindowResponse::Create { window },
                Err(_) => NewWindowResponse::Deny,
            }
        });
    #[cfg(any(target_os = "macos", windows))]
    let builder = builder.profile_identifier(PROFILE);
    #[cfg(not(any(target_os = "macos", windows)))]
    let builder = builder.data_directory(
        app.path()
            .app_local_data_dir()
            .map_err(|e| e.to_string())?
            .join(LABEL),
    );
    builder.build().map_err(|e| e.to_string())
}

/// Windows of SoundCloud are closed for good: a hidden one would hold memory and play on.
pub fn owns(label: &str) -> bool {
    label.starts_with(LABEL)
}

fn close(app: &AppHandle) {
    for (label, window) in app.webview_windows() {
        if owns(&label) {
            let _ = window.destroy();
        }
    }
}

async fn look(window: &WebviewWindow, press: bool) -> Option<Page> {
    let (tell, told) = tokio::sync::oneshot::channel();
    let tell = std::sync::Mutex::new(Some(tell));
    window
        .eval_with_callback(format!("{}({press})", PAGE.trim_end()), move |json| {
            if let Some(tell) = tell.lock().unwrap().take() {
                let _ = tell.send(json);
            }
        })
        .ok()?;
    let json = tokio::time::timeout(Duration::from_secs(3), told).await;
    read(&json.ok()?.ok()?)
}

/// The script tells JSON as text, and the web engine wraps the text in JSON once more.
fn read(told: &str) -> Option<Page> {
    serde_json::from_str(&serde_json::from_str::<String>(told).ok()?).ok()
}

/// Shows the window until the listener has signed in to the account of the app or closed it.
#[tauri::command]
pub async fn soundcloud_sign_in(app: AppHandle, account: u64) -> Result<Outcome, String> {
    no_proxy()?;
    close(&app);
    let window = open(&app, SIGN_IN, true)?;
    // Signed out and then not any more: the page signs in without loading anew.
    let (mut was_out, mut asked_who) = (false, false);
    loop {
        tokio::time::sleep(LOOK_EVERY * 2).await;
        if app.get_webview_window(LABEL).is_none() {
            return Ok(Outcome::Closed);
        }
        let Some(page) = look(&window, false).await.filter(|page| page.ready) else {
            continue;
        };
        match page.account {
            Some(who) if who == account => {
                close(&app);
                return Ok(Outcome::Done);
            }
            Some(_) => {
                forget(&window);
                close(&app);
                return Ok(Outcome::OtherAccount);
            }
            None if page.signed_out => (was_out, asked_who) = (true, false),
            // Only a page loaded anew tells whose the sign-in is.
            None if (page.signed_in || was_out) && !asked_who => {
                asked_who = true;
                let _ = window.navigate(HOME.parse().unwrap());
            }
            None => {}
        }
    }
}

/// Makes a song liked or not liked on SoundCloud, as the listener who has signed in there.
#[tauri::command]
pub async fn soundcloud_like(
    app: AppHandle,
    address: String,
    account: u64,
    song: u64,
    liked: bool,
) -> Result<Outcome, String> {
    let url = song_url(&address).ok_or("not a song")?;
    no_proxy()?;
    let window = match app.get_webview_window(LABEL) {
        Some(window) => {
            let _ = window.eval("window.scModLeft = true");
            window.navigate(url).map_err(|e| e.to_string())?;
            window
        }
        None => open(&app, url.as_str(), false)?,
    };
    let wanted = Wanted {
        account,
        song,
        liked,
    };
    let (mut last, mut same) = (Page::default(), 0);
    for _ in 0..LOOKS {
        tokio::time::sleep(LOOK_EVERY).await;
        if window.is_visible().is_err() {
            return Ok(Outcome::Closed);
        }
        let page = look(&window, false).await.unwrap_or_default();
        same = if page == last { same + 1 } else { 1 };
        match next_step(&page, &wanted, same) {
            Step::Wait => last = page,
            Step::End(outcome) => return Ok(outcome),
            Step::Press => {
                look(&window, true).await;
                return Ok(held(&window, liked).await);
            }
        }
    }
    Ok(if last.ready && last.song == Some(song) {
        Outcome::NoButton
    } else {
        Outcome::NoAnswer
    })
}

async fn held(window: &WebviewWindow, liked: bool) -> Outcome {
    let mut now = None;
    for _ in 0..HELD {
        tokio::time::sleep(LOOK_EVERY).await;
        let page = look(window, false).await.unwrap_or_default();
        if page.check {
            return Outcome::Check;
        }
        now = page.liked;
    }
    if now == Some(liked) {
        Outcome::Done
    } else {
        Outcome::Refused
    }
}

/// Shows the page that asks for a check and waits until the listener closes it.
#[tauri::command]
pub async fn soundcloud_show(app: AppHandle) -> Result<(), String> {
    no_proxy()?;
    match app.get_webview_window(LABEL) {
        Some(window) => {
            window.show().map_err(|e| e.to_string())?;
            let _ = window.set_focus();
        }
        None => {
            open(&app, HOME, true)?;
        }
    }
    while app.get_webview_window(LABEL).is_some() {
        tokio::time::sleep(LOOK_EVERY).await;
    }
    Ok(())
}

/// Nothing is left to send: the page gives its memory back, and the sign-in stays.
#[tauri::command]
pub async fn soundcloud_rest(app: AppHandle) {
    close(&app);
}

/// Forgets the sign-in on this computer.
#[tauri::command]
pub async fn soundcloud_forget(app: AppHandle) -> Result<(), String> {
    let window = match app.get_webview_window(LABEL) {
        Some(window) => window,
        None => open(&app, BLANK, false)?,
    };
    forget(&window);
    close(&app);
    Ok(())
}

/// Cookie by cookie: macOS 13 keeps them together with everything the app itself remembers.
fn forget(window: &WebviewWindow) {
    for cookie in window.cookies().unwrap_or_default() {
        let domain = cookie.domain().unwrap_or_default().trim_start_matches('.');
        if domain == "soundcloud.com" || domain.ends_with(".soundcloud.com") {
            let _ = window.delete_cookie(cookie);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const WANTED: Wanted = Wanted {
        account: 7,
        song: 293,
        liked: true,
    };

    fn page() -> Page {
        Page {
            ready: true,
            account: Some(7),
            signed_in: true,
            song: Some(293),
            liked: Some(false),
            likes_known: true,
            ..Default::default()
        }
    }

    #[test]
    fn the_button_is_pressed_only_for_the_right_song_and_account() {
        let step = |page: Page| next_step(&page, &WANTED, SETTLED);
        assert_eq!(step(page()), Step::Press);
        let other = |change: fn(&mut Page)| {
            let mut page = page();
            change(&mut page);
            step(page)
        };
        assert_eq!(
            other(|p| p.account = Some(8)),
            Step::End(Outcome::OtherAccount)
        );
        assert_eq!(other(|p| p.song = Some(1)), Step::End(Outcome::Gone));
        assert_eq!(other(|p| p.song = None), Step::End(Outcome::Gone));
        assert_eq!(other(|p| p.liked = Some(true)), Step::End(Outcome::Already));
        assert_eq!(other(|p| p.check = true), Step::End(Outcome::Check));
        assert_eq!(other(|p| p.liked = None), Step::Wait);
        assert_eq!(
            other(|p| (p.account, p.signed_out) = (None, true)),
            Step::End(Outcome::SignedOut)
        );
    }

    #[test]
    fn an_empty_heart_is_not_believed_at_once() {
        assert_eq!(next_step(&page(), &WANTED, SETTLED - 1), Step::Wait);
        let unread = Page {
            likes_known: false,
            ..page()
        };
        assert_eq!(next_step(&unread, &WANTED, SETTLED), Step::Wait);
        assert_eq!(next_step(&unread, &WANTED, LIKES_KNOWN_BY), Step::Press);
        let last_song = Page {
            ready: false,
            ..page()
        };
        assert_eq!(next_step(&last_song, &WANTED, SETTLED), Step::Wait);
    }

    #[test]
    fn the_window_goes_only_to_songs() {
        let url = song_url("https://soundcloud.com/forss/flickermood?utm_source=x#t=1").unwrap();
        assert_eq!(url.as_str(), "https://soundcloud.com/forss/flickermood");
        for wrong in [
            "http://soundcloud.com/forss/flickermood",
            "https://soundcloud.com.evil.example/forss/flickermood",
            "https://soundcloud.com/forss",
            "javascript:alert(1)",
            "",
        ] {
            assert!(song_url(wrong).is_none(), "{wrong}");
        }
    }

    #[test]
    fn the_page_is_read_as_the_script_tells_it() {
        let told = r#""{\"ready\":true,\"account\":7,\"signedIn\":true,\"signedOut\":false,\"song\":293,\"liked\":false,\"likesKnown\":true,\"check\":false}""#;
        assert_eq!(read(told), Some(page()));
    }
}
