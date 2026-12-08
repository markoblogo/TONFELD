# YouTube Music support

Current previews default to the internal isolated YouTube Music session. No external Chrome or companion is needed. OPEN/LIBRARY shows the service for sign-in and selection; closing it hides the service window while listening. The owner accepted Google login/playback on 0.11.1 and corrected Next/real waveform on 0.11.2. This does not certify every account, protected stream or future site change.

The internal session has its own persistent profile partition, with no imported Chrome cookies. SOURCE changes pause it. Metadata uses bounded Media Session/DOM fallbacks. Visualization analyses the actual ordinary media stream; if unavailable it stays flat. Explicit REC uses the ordinary media capture API when supported, never microphone/system-wide capture.

## Optional browser companion

Select YouTube Music connection / Browser companion in the TONFELD menu for the compatibility backend. Chrome, Comet and Atlas were manually tested for bridge/playback in earlier blocks. Other Chromium browsers need Manifest V3, unpacked extensions, tabs/storage and content scripts on music.youtube.com. Firefox/Safari companions are not provided.

Extract the matching companion ZIP, enable Developer mode in chrome://extensions and load the folder. Paste TONFELD's Copy bridge token value into the popup and connect. Install per browser profile. Retain the same unpacked folder when updating to preserve its extension identity/preferences.

Browser-tab recording additionally requires Chromium 116+, tabCapture/offscreen support and active-tab permission. Press desktop REC, then explicitly START RECORDING in the companion on the active music.youtube.com tab; click the pinned extension icon if automatic popup opening is blocked. The earlier browser playback list does not certify tab recording in every browser. Source/session checks and the bounded desktop WAV writer apply.

## Recovery

If a service or sign-in page fails, use OPEN and the service's supported account steps. The menu can copy bounded connection diagnostics containing hosts/event names/status codes only, not full URLs, passwords, codes, cookies or account data. Never erase the profile or extract browser cookies as an update/login workaround. Browser companion remains an explicit alternative where supported. No account/DRM protection bypass is included.
