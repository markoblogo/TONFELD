# Network playback · 0.47.0

PLAYER File → Open Network Stream (Cmd+U) opens network playback in the PLAYER window. Browser and TV use Cmd+Shift+U. Direct media URLs can start immediately. Ordinary site pages open an empty field. Browser also supports eligible media links in the context menu. URLs travel via stdin. The helper uses ephemeral storage and has no access to the Browser cookie store.

Use HTTPS or HTTP on localhost/127.0.0.1. Use + VTT with a WebVTT URL for on-demand video. Codec support, CORS and available track variants depend on the stream. No DRM license integration or site extraction.

## Preview staging

From rust, run `bash network/stage.sh /absolute/path/to/fresh-staged-pair` before signing the outer PLAYER bundle. Use SHAKA_ARCHIVE for an offline npm tarball. The helper bundles SHA-512 pinned Shaka Player 4.16.12 and three license files. No runtime CDN. The release packager runs this step before sealing the apps.

Run `node /absolute/path/to/qa047g/routes.cjs` from the directory containing pair/. For media fixtures see release/qa047g/media.sh and check.py. Instrument menu.cjs only in an isolated menu-test copy.

## References

[mpv](https://mpv.io/manual/stable/) for track selection, [IINA](https://github.com/iina/iina) for URL opening, [hls.js](https://github.com/video-dev/hls.js) for HLS handling and [Shaka Player](https://github.com/shaka-project/shaka-player) for shared adaptive HLS/DASH playback.

## 0.47-H embedded Preview

Build PLAYER with TF047_NETWORK and link WebKit alongside the R6-D feature set. Stage the shared helper resources as above, add Contents/Resources/network-embedded to that PLAYER only, then sign the outer app. Browser and TV use the marker to send direct URLs to PLAYER on stdin. Each handoff launches a PLAYER process. No routing into an already running process. No public updater changes.

Choose LOCAL → Network Stream or File → Open Network Stream (Cmd+U). Esc or ‹ LOCAL releases the ephemeral view and returns to the previous deck. The star explicitly toggles one of up to 20 exact URLs. The list persists locally in streams.plist. It is plain text. Never save a private path. Credentials, queries and fragments are excluded from saving. No automatic history or playback on launch.

Following [Shaka network configuration](https://shaka-project.github.io/shaka-player/docs/api/tutorial-network-and-buffering-config.html), separate manifest and segment attempts precede at most three reloads per open (0.5, 1, 2 seconds). Stop or new URL invalidates outstanding callbacks. VOD requests the last observed position. Live uses the manifest default. Track selections may reset on reload.

From a staging directory with pair/ and media/ run release/qa047h/check.py and segment.py separately. Both create isolated profiles. Run retry.cjs with Node for mocked timer, cancellation and VOD position checks. Keep owner listening and visual acceptance separate.

## 0.47-I / combined local candidate 622

This supersedes H's separate window per handoff. A network launch first checks the private Unix socket for this executable and home. An existing owner accepts the link from a short-lived peer after UID and executable checks. The payload is bounded and stays out of argv. An acknowledgement means queued, not playing. The owner keeps the PLAYER window. Regular Finder launches are unchanged.

For starred streams the active audio, text and quality choices persist in stream-tracks.plist. Matching prefers language, role, label, channels and forced flag over transient IDs. An unavailable language falls back to the manifest. Stable same-origin external VTT can be restored. Removing a star clears that saved preference. Never save a private path.

For the isolated QA harness copy check.py and menu.cjs from release/qa047i alongside a disposable pair and media fixtures. Prepend require('../../menu.cjs'); to the disposable Browser/entry.js and TV/youtube.cjs only. Run python3 check.py there. The hook supplies sample URLs at the menu boundary. No QA hooks in the distributed scripts. Public samples require network availability.

References: [IINA open handling](https://github.com/iina/iina/blob/develop/iina/AppDelegate.swift), [mpv local IPC](https://github.com/mpv-player/mpv/blob/master/DOCS/man/ipc.rst), [Shaka Player](https://shaka-player-demo.appspot.com/docs/api/shaka.Player.html).
