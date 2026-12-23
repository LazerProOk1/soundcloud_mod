# Local video background: desktop prototype

Open the lyrics view and choose **Video background**. Select a local MP4 or WebM you have rights to use (32 MiB max), then explicitly enable video backgrounds. **Clip** follows playback once; **Loop** repeats decoratively. Video audio is muted. The music clock, lyrics and transport are independent. Darkening remains effective on bright frames. **Detach video** removes the stored copy but preserves opt-in.

When audio is unavailable, the clip is missing or fails to decode, the clip ends, the lyrics pane closes, or the system requests reduced motion, playback continues normally with the usual background. If you enabled the visualizer, it returns when there is no visible video. Video playback is limited to 15 minutes, a long edge of 1920 pixels, and 1920×1080 decoded pixels; codec support depends on the platform WebView.

Copies stay in the app-origin WebView profile (one per track and account scope, 24 clips and 96 MiB overall). Neither preferences, binaries, nor paths are added to profile exports. The app does not traverse directories, upload/download clips, request extra Tauri scopes, or talk to external providers. Clearing app/site storage removes local media.

## Reproduce

From `desktop/` with FFmpeg + Playwright/Chromium installed, run `pnpm dev --port 1439`, then `python tests/lyrics-video/verify.py` and `python tests/lyrics-video/storage.py` against that same local server. Real production React and media paths use a synthetic song fixture and mock only Tauri IPC and networking. `CHROMIUM` and `SC_TEST_URL` override runtime and URL. The prototype was reconstructed from a reviewed local design after workspace loss; this commit does not claim to be byte-identical to the lost candidate.
