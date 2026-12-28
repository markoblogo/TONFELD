# TONFELD roadmap

[Published builds](https://github.com/markoblogo/TONFELD/releases) · [0.46.0 release record](../releases/native-0460.md)

## 0.48 · distribution preparation

[Build 636](../releases/v0.48.8.md) includes the source and notice kit. Isolated checks covered fresh installation, upgrade from stock 626 and rollback. Require independent acceptance, green CI, merge approval and final artifact verification before publication.

## 0.47.0 · published

[Build 626](../releases/native-0470.md) brings network playback, Browser shortcuts, Reader formats and MCP diagnostics together.

## 0.48 · playback and reliability

1. Extend the [Framewright baseline](fw-playback.md) with real HLS and DASH interruptions, live streams and resumed YouTube sessions. Record time to first presented frame and seek latency separately.
2. Measure audible sync and text readability across quality changes. Include external audio and longer variable-frame-rate material.
3. Compare resource use during concurrent personal browsing and agent recording. Keep permissions separate. Surface diagnostic results in TONFELD OS without coupling application startup to it.

## Before expanding the editors

1. Check audible sync with a non-silent source, a longer variable-frame-rate timeline and proxy playback. Compare the same real Framewright edit in ChatCut.
2. Check Photo cutouts on difficult edges, keyboard focus and repeatable batch recovery. Keep existing photo tools until the daily workflow passes.
3. Investigate the TV permission warning and the Rezka automatic playback failure. Verify Netflix playback separately when an account is available.
4. Retest radio failover, sleep and browser shutdown during ordinary use.

## Retirement rule

Research donors and licenses first. Compare actual daily workflows on a short fixture. Obtain owner acceptance and complete any required data transfer before removing an application. Obtain independent Framewright acceptance for agent-facing changes. A roadmap entry alone never authorizes removal.
