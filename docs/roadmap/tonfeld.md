# TONFELD roadmap

[Published builds](https://github.com/markoblogo/TONFELD/releases) · [0.46.0 release record](../releases/native-0460.md)

## 0.46.0 · local acceptance complete

Build 620 brings together the 0.44.3 radio and audio changes, [Photo](../../rust/photo/README.md), [Video FX](../../rust/fx/README.md) and [TV](../../rust/fx/TV.md). Framewright verified the installers, icons, Photo export, Film8 round trip and local TV playback. The Mac upgrade from 618 preserved the existing Browser sign-ins. Public availability is tracked on GitHub.

## Before expanding the editors

1. Check audible sync with a non-silent source, a longer variable-frame-rate timeline and proxy playback. Compare the same real Framewright edit in ChatCut.
2. Check Photo cutouts on difficult edges, keyboard focus and repeatable batch recovery. Keep existing photo tools until the daily workflow passes.
3. Investigate the TV permission warning and the Rezka automatic playback failure. Verify Netflix playback separately when an account is available.
4. Retest radio failover, sleep and browser shutdown during ordinary use.

## 0.47–0.48 · Browser and shared media

Measure concurrent personal and agent workloads, resource use and capture quality before moving more logic to Rust or changing engines. Keep process isolation. Unify asset references, search, presets and job tracking while retaining separate permissions and compatible MCP entry points.

## Retirement rule

Research donors and licenses first. Compare actual daily workflows on a short fixture. Obtain owner acceptance and complete any required data transfer before removing an application. Obtain independent Framewright acceptance for agent-facing changes. A roadmap entry alone never authorizes removal.
