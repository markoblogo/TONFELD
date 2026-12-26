# TONFELD 0.47.0 RC-C

Install media uses the exact RC-B ZIP accepted by Framewright. Keep the 624 source companions and license evidence with this image. Local ad hoc signing only. The internal checksums detect damaged files. Obtain the image digest independently before trusting the commands.

## Rehearsal

Use a new absolute output directory with empty mount and package subdirectories. Stage the frozen 624 archive as package/payload.zip, its runtime.sha256 and the reviewed 26-entry links.txt in package. Run bash build.sh OUTPUT, then bash test.sh OUTPUT BASELINE_PACKAGE with a 620 package containing payload.zip and runtime.sha256. Never pass /Applications as a test root. Install and rollback share the same atomic swap implementation. Only application files are exchanged. Back up profiles and projects separately while closed.

## Diagnostics

Diagnostics.command runs against a disposable copy extracted from the DMG. It checks signatures, links, runtime hashes, Browser tools and empty space list, plus the Studio handshake. Its JSON lines identify the failing stage. It never authenticates, opens browsing spaces or inspects existing clients. A passing Browser list does not prove browser playback.

## Separate bridge preview

Build the Rust bridge with the bundle feature and TF_BRIDGE_BUILD=624-diag-preview. Use a disposable kit only. Run smoke.py KIT browser-diagnostics. Before packaging a changed runtime, assign a new build, refresh the source kit, manifests and installer pins, and request fresh acceptance. The 624 image has 11 Browser tools. The preview has 12. Studio remains at 20.

After initialize, notifications/initialized and tools/list, browser_diagnostics with {} returns actual and compatible=null. Send all four independently pinned values for a compatibility check. Mismatches and partial pins return isError=true with VERSION_MISMATCH. The bridge checks the downstream name, app version and full 11-tool worker schema before exposing the local tool. The reported build identifies the bridge compilation, not a cryptographic verification of all package files. No origins, URLs, paths or account data are returned. This read-only check does not alter permissions or replace Studio negotiation.
