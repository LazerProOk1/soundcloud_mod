use warp::{Filter, Reply};

use crate::network::image_cache;
use crate::network::proxy::{cache_control_for, proxy_request};

pub fn routes(
) -> impl Filter<Extract = (impl Reply,), Error = warp::Rejection> + Clone + Send + Sync + 'static {
    let proxy_route = warp::path("p")
        .and(warp::path::tail())
        .and_then(|tail: warp::path::Tail| async move {
            let encoded_url = tail.as_str();
            let result = proxy_request(encoded_url).await;
            Ok::<_, warp::Rejection>(
                warp::http::Response::builder()
                    .status(result.status)
                    .header("Content-Type", &result.content_type)
                    .header("Cache-Control", cache_control_for(result.status))
                    .header("Access-Control-Allow-Origin", "*")
                    .body(result.data)
                    .unwrap(),
            )
        });

    let image_route = warp::path("img")
        .and(warp::path::tail())
        .and_then(|tail: warp::path::Tail| async move {
            let encoded = tail.as_str();
            let result = image_cache::handle(encoded).await;
            Ok::<_, warp::Rejection>(
                warp::http::Response::builder()
                    .status(result.status)
                    .header("Content-Type", &result.content_type)
                    .header("Cache-Control", cache_control_for(result.status))
                    .header("Access-Control-Allow-Origin", "*")
                    .body(result.data)
                    .unwrap(),
            )
        });

    image_route.or(proxy_route)
}
