use warp::http::StatusCode;
use warp::{Filter, Reply};

use crate::network::image_cache;
use crate::network::proxy::{cache_control_for, proxy_request, STATE};
use crate::shared::constants::is_domain_whitelisted;

/// Passes on a video as it comes. The window loads videos by itself and knows nothing of the
/// listener's proxy, so with one it asks for them here.
async fn video(
    encoded: String,
    range: Option<String>,
) -> Result<warp::reply::Response, warp::Rejection> {
    let url = urlencoding::decode(&encoded)
        .ok()
        .and_then(|text| reqwest::Url::parse(&text).ok())
        .filter(|url| url.scheme() == "https" && url.host_str().is_some_and(is_domain_whitelisted));
    let (Some(url), Some(state)) = (url, STATE.get()) else {
        return Ok(StatusCode::BAD_REQUEST.into_response());
    };
    let mut request = state.video_client.now().get(url);
    if let Some(range) = range {
        request = request.header("range", range);
    }
    let Ok(answer) = request.send().await else {
        return Ok(StatusCode::BAD_GATEWAY.into_response());
    };
    let (status, headers) = (answer.status(), answer.headers().clone());
    let mut reply = warp::reply::stream(answer.bytes_stream()).into_response();
    *reply.status_mut() = status;
    for name in ["content-type", "content-length", "content-range", "accept-ranges"] {
        if let Some(value) = headers.get(name) {
            reply.headers_mut().insert(name, value.clone());
        }
    }
    Ok(reply)
}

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

    let video_route = warp::path("video")
        .and(warp::path::param::<String>())
        .and(warp::path::end())
        .and(warp::header::optional::<String>("range"))
        .and_then(video);

    image_route.or(proxy_route).or(video_route)
}
