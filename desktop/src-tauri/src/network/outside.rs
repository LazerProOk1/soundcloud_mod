//! The listener's own proxy. Every client that asks the outside world for something is made here, so
//! that nothing goes past it.

use std::sync::{RwLock, RwLockReadGuard};

use reqwest::{Client, ClientBuilder, Proxy};

struct Chosen {
    url: Option<String>,
    proxy: Option<Proxy>,
    /// Grows with every change: a client made before it is out of date.
    change: u64,
}

static CHOSEN: RwLock<Chosen> = RwLock::new(Chosen { url: None, proxy: None, change: 0 });

fn chosen() -> RwLockReadGuard<'static, Chosen> {
    CHOSEN.read().unwrap_or_else(|e| e.into_inner())
}

/// The address of the proxy, for programs that make their own connections.
pub fn proxy_url() -> Option<String> {
    chosen().url.clone()
}

/// Sends everything a client asks for through the proxy. Without one, the proxy of the system holds.
pub fn through(builder: ClientBuilder) -> ClientBuilder {
    match &chosen().proxy {
        Some(proxy) => builder.proxy(proxy.clone()),
        None => builder,
    }
}

/// A client that lives as long as the app and is made anew when the proxy changes.
pub struct Outside {
    make: fn() -> ClientBuilder,
    made: RwLock<(u64, Client)>,
}

impl Outside {
    pub fn new(make: fn() -> ClientBuilder) -> Self {
        let change = chosen().change;
        Self { make, made: RwLock::new((change, build(make))) }
    }

    pub fn now(&self) -> Client {
        let change = chosen().change;
        {
            let made = self.made.read().unwrap_or_else(|e| e.into_inner());
            if made.0 == change {
                return made.1.clone();
            }
        }
        let client = build(self.make);
        *self.made.write().unwrap_or_else(|e| e.into_inner()) = (change, client.clone());
        client
    }
}

fn build(make: fn() -> ClientBuilder) -> Client {
    through(make()).build().expect("failed to build a network client")
}

/// `url`: `socks5h://`, `socks4a://` or `http://` with a host and a port; none turns the proxy off.
#[tauri::command]
pub fn set_proxy(url: Option<String>) -> Result<(), String> {
    let proxy = url
        .as_deref()
        .map(Proxy::all)
        .transpose()
        .map_err(|e| e.to_string())?;
    let mut chosen = CHOSEN.write().unwrap_or_else(|e| e.into_inner());
    if chosen.url != url {
        chosen.change += 1;
        chosen.url = url;
        chosen.proxy = proxy;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::{TcpListener, TcpStream};

    const SITE: &str = "http://songs.invalid/cover";

    /// A stand-in for a proxy: understands one kind of greeting, says which site was asked for and
    /// answers in its place.
    async fn serve(mut to: TcpStream, kind: &str) -> String {
        let mut asked = [0u8; 512];
        let site = match kind {
            "socks5h" => {
                let _ = to.read(&mut asked).await.unwrap();
                to.write_all(&[5, 0]).await.unwrap();
                let _ = to.read(&mut asked).await.unwrap();
                to.write_all(&[5, 0, 0, 1, 0, 0, 0, 0, 0, 0]).await.unwrap();
                assert_eq!(asked[3], 3, "the name has to be looked up behind the proxy");
                String::from_utf8_lossy(&asked[5..5 + asked[4] as usize]).into_owned()
            }
            "socks4a" => {
                let n = to.read(&mut asked).await.unwrap();
                to.write_all(&[0, 90, 0, 0, 0, 0, 0, 0]).await.unwrap();
                let name = asked[8..n].split(|b| *b == 0).find(|part| !part.is_empty());
                String::from_utf8_lossy(name.unwrap()).into_owned()
            }
            _ => String::new(),
        };
        let n = to.read(&mut asked).await.unwrap();
        let request = String::from_utf8_lossy(&asked[..n]).into_owned();
        to.write_all(b"HTTP/1.1 200 OK\r\ncontent-length: 2\r\nconnection: close\r\n\r\nok")
            .await
            .unwrap();
        if site.is_empty() {
            request
        } else {
            site
        }
    }

    #[tokio::test]
    async fn everything_goes_through_the_proxy_that_is_set() {
        let outside = Outside::new(Client::builder);
        assert!(outside.now().get(SITE).send().await.is_err(), "there is no such site");
        for kind in ["socks5h", "socks4a", "http"] {
            let door = TcpListener::bind("127.0.0.1:0").await.unwrap();
            let port = door.local_addr().unwrap().port();
            set_proxy(Some(format!("{kind}://127.0.0.1:{port}"))).unwrap();
            let asked = tokio::spawn(async move { serve(door.accept().await.unwrap().0, kind).await });
            let answer = outside.now().get(SITE).send().await.unwrap();
            assert_eq!(answer.text().await.unwrap(), "ok", "{kind}");
            assert!(asked.await.unwrap().contains("songs.invalid"), "{kind}");
        }

        // A proxy that does not answer is an error, never a way around it.
        assert!(outside.now().get(SITE).send().await.is_err());
        assert!(set_proxy(Some("http://192.168.1.300:1080".into())).is_err());
        assert!(proxy_url().is_some(), "a wrong address changes nothing");
        set_proxy(None).unwrap();
        assert_eq!(proxy_url(), None);
    }
}
