pub const DISCORD_CLIENT_ID: &str = "1431978756687265872";

const THIS_COMPUTER: &[&str] = &["localhost", "127.0.0.1", "tauri.localhost"];

pub const DOMAIN_WHITELIST: &[&str] = &[
    // Direct SoundCloud API (used in direct-mode settings)
    "api-v2.soundcloud.com",
    "api.soundcloud.su",
    "images.soundcloud.su",
    "stream.soundcloud.su",
    "api.scdinternal.site",
    "images.scdinternal.site",
    "storage.scdinternal.site",
    "white.storage.scdinternal.site",
    "stream.scdinternal.site",
    "stream-premium.scdinternal.site",
    "white.api.scdinternal.site",
    "white.images.scdinternal.site",
    "white.stream.scdinternal.site",
    "white.stream-premium.scdinternal.site",
    // Upstream mirrors used as fallbacks.
    "api.scnative.space",
    "images.scnative.space",
    "storage.scnative.space",
    "api.r1.relay.scnative.space",
    "api.r2.relay.scnative.space",
];

pub fn is_this_computer(host: &str) -> bool {
    THIS_COMPUTER.contains(&host)
}

pub fn is_domain_whitelisted(host: &str) -> bool {
    DOMAIN_WHITELIST.iter().any(|&w| host == w)
}
