# TONFELD development plan

Updated 8 December 2026. Current work is the explicitly agreed updates → audit/optimisation → documentation → public-release block. See [the concrete work plan](../workplan-0.12.md).

## Working agreement

Complete an agreed block, verify it, report what changed and stop for review before starting unrelated features. Keep the 360 × 116 player compact; browsing/visualizations belong in collapsible panels. Music stays in selected original folders; whole-computer scanning remains excluded. No landing page or hardware expansion is part of this block.

## Accepted product blocks

| Block | Status |
| --- | --- |
| 0.9: local/radio/brand | Public release accepted on Mac. Multi-folder tagged library, albums/search, global radio/saved stations, local FM SEEK/saved cities, shared WAV recording, scaling/hide and TONFELD identity. |
| 0.10: local listening | Owner accepted vinyl, playlists/editable queue and centered station-art wordmark. Missing files remain listed; lists and queue restore paused. |
| 0.11: internal YT MUSIC | Owner accepted real login/playback and then corrected Next/Prev/real waveform in 0.11.2. Internal session is default; companion remains optional. |
| 0.12: updates and maintenance | Public release published and verified. Native 0.11.3 preview accepted; managed updates, profile/IPC/resource fixes, current documentation and checked public assets are included. See release verification. |

Historical tests and incidents remain in [smoke-test.md](../smoke-test.md), the changelog and prior reviews. Earlier instructions to stop before the updater or defer all releases were superseded by the owner's explicit request for this combined block.

## Current release boundary

[0.12.0 is published and verified](../releases/v0.12.0-verification.md). This agreed release block is closed; the next feature block requires a separate discussion. The owner also confirmed the real in-app 0.11.3-to-0.12.0 update/installer/reopen and retained-data check on Mac.

Managed updates show versions/notes, optionally check once daily, explicitly download/verify and open the normal system installer. The first update-capable version needs one manual installation. Existing ad-hoc Mac builds do not support standard fully automatic signed replacement; Apple Developer signing/notarization is later setup.

The audit checks source/IPC/network/file boundaries, recording coexistence, bounded storage, dependencies and packaging. Documentation must distinguish generated checks, real service diagnostics and owner-native acceptance. About remains owner-applied and Website empty. Public publication is a separate verified workflow step, never implied by a green preview.

## Next proposed blocks

Version numbers are provisional, not delivery dates.

| Block | Concrete scope | Exit / review |
| --- | --- | --- |
| Retro TV / YouTube, proposed 0.13 | Visible collapsible/resizable retro monitor, YouTube video/navigation, keyboard/fullscreen and optional CRT effects using the isolated browser foundation. | Actual video/account playback and source switching; no unintended background audio. One test build and owner review. |
| Preset video services | Separate feasibility check for Netflix and selected services before implementation. | Packaged-app sign-in and actual protected-video playback, with a service/platform compatibility table. No promise from page loading alone. |
| Radio artist metadata | Show artist/title when a station provides usable metadata; retain station identity as fallback. | Review source/protocol support and scope as a bounded block, without expanding travel providers. |
| Recording workspace | Separate later passes for capture/source selection, recording library, calls/meetings, transcription, summaries and export. | Agree supported capture methods, explicit indicators, local/cloud processing, providers and storage before coding. |

The owner placed travel-radio expansion and hardware remotes later. Preserve existing local FM directories; do not expand countries/providers during the current music/update pass.

## Browser and service limits

Use lazy isolated persistent service sessions; no browser instance for every preset on startup. Keep remote content away from local files and privileged app APIs. Supported visible account steps remain necessary when a service asks for them.

Google/YouTube website authentication, ordinary capture and DOM controls are compatibility dependencies. Never extract external cookies or bypass account/DRM warnings. Netflix support requires a separate actual packaged-app check of protected video, codecs/CDM and any signing dependencies. [Netflix browser requirements](https://help.netflix.com/en/node/30081) and [Widevine overview](https://developers.google.com/widevine/drm/overview) are reference points, not proof TONFELD supports the service.

## Maintenance and deferred ideas

- Compatibility-tested replacement/backports for the 11 moderate build-tool findings; retain the high-severity audit gate. Migrate opt-in ScriptProcessor capture to AudioWorklet separately.
- Apple Developer signing/notarization and true automatic updates need separate setup.
- A physical groove/stylus simulation based on rauchg/vinyl remains an optional measured experiment. The accepted deck is a visualization, without preprocessing or copied music.
- Meeting/call capture, recording manager, transcription and summarization remain future work; no external audio/text transmission without an explicit user action.
- Cardputer remotes, Divoom displays and other hardware integrations: later.
- Landing page: later. GitHub About is prepared for manual owner insertion.
- Sleep timer, numerical presets, gapless albums and settings export are suggestions to review, not accepted coding scope.

## Donor references

| Reference | Scope / decision |
| --- | --- |
| [Webamp](https://github.com/captbaritone/webamp) | MIT retro audio/visualization reference; narrow reuse only where useful. |
| [Museeks](https://github.com/martpie/museeks) | Local library/playlist product reference, not a drop-in replacement. |
| [Radio Browser](https://docs.radio-browser.info/) | Integrated catalog/metadata/health hints; device decoding remains the current-availability check. |
| [Radiola](https://github.com/SokoloffA/radiola) | MIT native-radio UX reference. |
| [Pear Desktop](https://github.com/pear-devs/pear-desktop) | Internal YouTube architecture reference; no donor source bundled. |
| [vinyl](https://github.com/rauchg/vinyl) | Physical/WebGL experiment deferred; code attribution and separate media licenses need review before reuse. |
| [Musicat](https://github.com/basharovV/musicat) | GPL product reference; no GPL source copied into this MIT project. |
