# Platform policy — Apple Silicon Mac only

Owner decision:12December2026. TONFELD is a personal macOS media player, shared through GitHub. All current development, CI, packaging, qualification and future public releases target **Apple Silicon / arm64 only**. Windows, Linux and Intel Mac are outside the product plan; no ports, installers or support commitment are scheduled.

| Target | Packages | Update/install | Verification |
| --- | --- | --- | --- |
| Apple Silicon Mac | DMG, app ZIP, matching media-sources ZIP | Verified DMG, normal replacement in Applications | Native files/Dock/Finder, permissions, profiles/sessions, sleep/resume, playback and update retention |
| Optional Chromium companion on Mac | Extension ZIP | Explicit manual installation/reload | Per-profile pairing and explicit tab capture |

The current bundled media runtime requires **macOS27.2+**. Mac only does not mean every macOS version. Keep this minimum until a separately built and qualified SDK proves another minimum. The user needs no Homebrew/Node/Python for ordinary playback; the build machine needs the documented native SDK. Framewright/Python remains an optional external review integration.

Mac packages are ad-hoc signed, not Apple-notarized. Existing application ID/profile keys and accepted private-preview identity remain stable. Signing/notarization and managed installation are release work, with normal system approval preserved.

CI uses Apple Silicon `macos-latest` runners, builds the native SDK closure and runs generated checks on Mac without Linux/Xvfb/--no-sandbox. See [GitHub runner architecture](https://docs.github.com/en/actions/reference/runners/github-hosted-runners). A CI build is separate from native owner/FW acceptance on the supported Mac. CI collects the actual installed SDK recipes/versions; if its native SDK differs from the accepted candidate, qualify those new bytes before release. Release assets are Mac DMG/ZIP, corresponding media sources, optional companion ZIP and SHA256SUMS. The build workflow stages a draft; publication is explicit after acceptance of those exact CI bytes. The updater selects only darwin/arm64; old foreign-platform assets cannot become new update candidates.

Historical Windows/Linux assets and cross-platform reports through0.12.0 remain unchanged as history. They do not define ongoing support. This policy does not delete published assets, owner data or old evidence.

## Agreed sequence

1. Verify the combined Apple Silicon build locally and publish the exact verified assets.
2. Install 0.27.0 on Mac, preserve the public profile and keep private previews separate.
3. Run independent Framewright acceptance after installation. Keep default-app changes optional.
