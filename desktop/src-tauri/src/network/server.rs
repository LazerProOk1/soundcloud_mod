use std::collections::hash_map::RandomState;
use std::hash::{BuildHasher, Hasher};
use std::net::Ipv4Addr;
use std::path::PathBuf;

use warp::{Filter, Reply};

pub struct ServerState {
    static_port: u16,
    proxy_port: u16,
    secret: String,
}

#[tauri::command]
pub fn get_server_ports(
    state: tauri::State<'_, std::sync::Arc<ServerState>>,
) -> (u16, u16, String) {
    (state.static_port, state.proxy_port, state.secret.clone())
}

fn cors() -> warp::cors::Builder {
    warp::cors()
        .allow_any_origin()
        .allow_methods(vec![
            "GET", "POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS",
        ])
        .allow_headers(vec![
            "range",
            "content-type",
            "accept",
            "authorization",
            "accept-encoding",
        ])
        .expose_headers(vec!["content-range", "content-length", "accept-ranges"])
}

/// Any page in the listener's browser can send requests to 127.0.0.1, and through these servers it
/// could read the home network. So every address starts with a secret of this run, which only the
/// app's own page is told. The system seeds `RandomState`.
fn new_secret() -> String {
    let part = || RandomState::new().build_hasher().finish();
    format!("{:016x}{:016x}", part(), part())
}

/// Serves `routes` below the secret on a free port of this computer.
async fn serve<F>(name: &str, secret: &str, routes: F) -> u16
where
    F: Filter<Error = warp::Rejection> + Clone + Send + Sync + 'static,
    F::Extract: Reply,
{
    let listener = tokio::net::TcpListener::bind((Ipv4Addr::LOCALHOST, 0))
        .await
        .expect("no free local port");
    let port = listener.local_addr().expect("a bound port").port();
    let routes = warp::path(secret.to_owned()).and(routes).with(cors());
    tokio::spawn(warp::serve(routes).incoming(listener).run());

    println!("[{name}] http://127.0.0.1:{port}");
    port
}

pub async fn start_all(wallpapers_dir: PathBuf) -> ServerState {
    let secret = new_secret();
    let wallpapers = crate::network::static_server::routes(wallpapers_dir);
    let pictures = crate::network::proxy_server::routes();
    ServerState {
        static_port: serve("StaticServer", &secret, wallpapers).await,
        proxy_port: serve("ProxyServer", &secret, pictures).await,
        secret,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn only_an_address_with_the_secret_is_answered() {
        let dir = std::env::temp_dir().join(format!("scmod-server-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("dunes.png"), b"picture").unwrap();
        let state = start_all(dir.clone()).await;
        let status = |port: u16, path: String| async move {
            let url = format!("http://127.0.0.1:{port}/{path}");
            reqwest::get(url).await.unwrap().status().as_u16()
        };
        let ServerState { static_port, proxy_port, secret } = &state;

        assert_eq!(status(*static_port, format!("{secret}/wallpapers/dunes.png")).await, 200);
        assert_eq!(status(*static_port, "wallpapers/dunes.png".into()).await, 404);
        // 400: the picture server read the address and found no picture in it.
        for route in ["p", "img", "video"] {
            assert_ne!(status(*proxy_port, format!("{secret}/{route}/x")).await, 404);
            assert_eq!(status(*proxy_port, format!("{route}/x")).await, 404);
            assert_eq!(status(*proxy_port, format!("{}/{route}/x", new_secret())).await, 404);
        }
        std::fs::remove_dir_all(dir).unwrap();
    }
}
