# TONFELD 0.47.0 RC-D · 625

Use the 625 sources and companion manifests. RC-C evidence applies only to 624.
Build with the bundle feature. The build identifier is compiled from release/BUILD.
The Rust bridge checks all eleven worker tools before adding browser_diagnostics.
The Browser MCP now has twelve tools. Studio has twenty.

Follow README.txt for version pins. Empty Browser arguments return DISCOVERY with compatible=null. A partial or stale tuple returns VERSION_MISMATCH as a tool error. A successful response concerns protocol compatibility only. Check SHA-256 separately. No origins, cookies or profile paths are included.

For local staging, create a fresh output directory with package and mount subdirectories. Use the verified 625 ZIP from qa047rcd/finish.py as package/payload.zip alongside runtime.sha256 and the reviewed links.txt. Keep SHA256SUMS at the top level and run bash build.sh OUTPUT. Send both digests to the independent reviewer separately. Run bash test.sh OUTPUT BASELINE_PACKAGE for an isolated 620 upgrade and rollback. Use a disposable folder only. The installer does not migrate or restore profiles.
