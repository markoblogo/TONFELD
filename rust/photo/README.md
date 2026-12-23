# STUDIO Photo · 0.45-B local Preview

See [B verification](#b-verification) below.

## A baseline

Architecture decision for Apple Silicon. The Rust planner and macOS probe are
isolated experiments. No installed application, service, profile or file
association is changed. No new runtime dependency or MCP tool is registered.

## What this Mac needs

Inventory on macOS 27.2.1 covers /Applications, user application folders,
system media apps and commands on PATH. This measures availability, not usage.
No personal assets, accounts, catalogues or editing histories were opened.

| Local tool | Task to cover | Retirement decision |
|---|---|---|
| InShot 2.0.2 (InstaShot.app, about 230 MiB) | Crop, canvas, image filters and collage. Local resources include a collage controller and filter assets. [Product reference](https://inshot.com/) | First photo comparison. Check the user's video workflows separately in STUDIO Video before retirement. |
| ChatCut 0.12.16 (about 1.2 GiB) | Installed tools include background replacement, grading and image generation. Compare real thumbnails, cutouts and transfers to video. | Photo alone cannot establish video or generative parity. Keep. |
| TEMPU 0.1.0 | Compare agent-directed editing in the video workflow. | Separate evaluation. |
| Preview 11, Photos 12, Image Capture 8 | Quick crop, format conversion, photo library and device ingestion | Complementary system tools. No library migration. |
| ImageMagick 7.1.2-8, sips, FFmpeg | Reference outputs and scripted conversion | Keep. Check script dependencies independently. |
| Converter 3.0.48 | Currency and unit resources | Excluded from image tools. |

No dedicated Photoshop, Affinity Photo, Lightroom, GIMP or Pixelmator installation
was identified in the checked locations. This is not a full disk inventory.

## Donors and decisions

| Reference | Adopt or evaluate | Boundary |
|---|---|---|
| [Graphite](https://github.com/GraphiteEditor/Graphite) | Non-destructive operations with stable layer IDs | Start with an ordered stack. No full graph editor or copied UI. |
| [ImageIO](https://developer.apple.com/documentation/imageio/cgimagesourcecreatethumbnailatindex(_:_:_:)) and [Core Image](https://developer.apple.com/documentation/coreimage/cicontext) | First macOS adapter for oriented previews, ICC-aware decode, adjustments, compositing and export | System frameworks. Reuse a context per worker. Select software explicitly on render failure. |
| [Vision](https://developer.apple.com/documentation/vision/vngenerateforegroundinstancemaskrequest) | Evaluate an editable foreground mask in C | Persist the accepted mask. Never infer approval or send a photo to a remote service. |
| [image-rs](https://github.com/image-rs/image) and [fast_image_resize](https://docs.rs/fast_image_resize/latest/fast_image_resize/) | Candidates for WebP and a Rust CPU comparison on ARM NEON | Check formats, profiles and limits first. Linearize colour before resizing. No crates added in A. |
| [libvips evaluation](https://www.libvips.org/API/current/how-it-works.html) | Demand-driven tiles and bounded working sets | Design reference only. Avoid adding another native dependency until measurements justify it. |

Graphite, image-rs and fast_image_resize repositories list MIT and Apache-2.0
licensing. libvips lists LGPL-2.1. No donor code, weights or assets were
vendored. Pin versions and inventory transitive licenses before packaging.

## Ownership and data flow

    STUDIO desktop picker       FW / proposed studio_photo
               │                       │
       desktop-owned files      permitted Input basenames
               └───────┬───────────────┘
                  photo session
                Rust edit planner
                       │
             isolated macOS worker
             ├─ disposable preview
             └─ staged export → verified publication → receipt

Follow the [Video](../video/README.md) split between session, project store and
export worker. The desktop entry belongs beside Audio and Video in
app/src/studio-prototype. Keep access grants in the host. The renderer gets
asset IDs and bounded previews. Agent access never inherits a desktop selection.
Stage both Sources and Browser through ../release/layout.json during integration.
Reuse job cancellation and publication in ../r4c/src/main.rs after confirming
the file and receipt contracts. Keep existing studio_image for completed PNG
inspection. Register studio_photo separately in the Studio agent in E.

### Project and edit contract (proposed tonfeld-photo/1)

- Immutable project ID and revision. Save a new version on explicit save.
  Drafts rotate separately as in Audio. Reopen validates the original SHA-256,
  pixel dimensions and orientation. Relink only to identical bytes. On mismatch
  return SOURCE_CHANGED and preserve the last good version.
- Sources carry a logical ID, digest, decoded bounds, orientation, colour profile
  identity and frame index. No absolute paths in portable manifests. Keep asset
  grants local. Refer to masks and embedded fonts by digest and record font
  licensing before packing. Missing fonts require explicit substitution.
- Canvas has integer output dimensions. Layers are ordered bottom to top, with
  stable IDs, opacity, visibility, transforms, adjustment lists and optional
  masks. Text stays editable. Store crop as a half-open rectangle in oriented
  source pixels. Rotate clockwise by quarter turns after crop. A centers the
  aspect-fit result and puts an odd spare pixel on the right or bottom.
- Normalize EXIF orientation once. Composite premultiplied alpha in linear light.
  Convert to target sRGB for the initial SDR release. Embed the output profile,
  set orientation upright and omit GPS, device IDs and unrelated EXIF by default.
  JPEG requires an explicit matte. PNG retains alpha. Flag unsupported HDR,
  animated and multi-page files before editing. Never silently flatten them.
- Preview and export share the same logical operations. Scale the geometry to
  the preview target before rasterization. Export always decodes the original.
  Cache by source digest, normalized operations, mask/font hashes, renderer
  version, profile and output size. Never use a preview as an export source.

### Bounded work and failure behaviour

The A model caps the input at 100 MP with a 65,535-pixel side limit, canvas
at 40 MP and 16,384 per side, preview at 1,600 per side. These are provisional
validation limits, not proof of safe allocation. B must read metadata first,
check decoded byte counts, enforce a worker memory budget and reject oversized
inputs before full decode. A 40 MP RGBA16F surface alone needs about 305 MiB.
Use one full render at a time initially. Cancel stale previews, discard late
results and keep the last valid preview. No preview when both backends fail.

For export, validate the revision and source again, stage on the destination
volume, decode the completed output, check size and digest, sync and publish
without overwriting. On cancellation, low space or detached Work, keep the
project and any existing destination. Resume only from verified state. Batch
jobs have per-file receipts and do not repeat already verified outputs.

### Agent proposal

After diagnostics, use import → inspect → apply(expectedRevision, operations)
→ preview → export → verify. Reject stale mutations, traversal, symlinks,
untrusted URLs and output collisions. Use existing agent Input and Output
roots. An idempotency key binds project, revision, operations and export settings.
Return job ID for large exports. Poll or cancel via the job service. Separate
technical validation from approval of a thumbnail. Test concurrent desktop and
FW edits, reconnect, repeated export and cleanup before enabling production MCP.

## Short checks and exit criteria

Run from the repository root with the pinned Rust compiler and macOS SDK.
Use a scratch folder for tools and outputs.

    out=$(mktemp -d)
    rustc --edition 2024 --test rust/photo/plan.rs -o "$out/plan" && "$out/plan"
    swiftc rust/photo/probe.swift -o "$out/probe"
    "$out/probe" && "$out/probe" --software

Five Rust checks cover stale revision, digest mismatch, bounds, geometry,
quarter turns and explicit matte. The planner trusts a digest supplied by the
host. It performs no file I/O, image decoding or actual pixel comparison.

The native probe uses a synthetic half-transparent 160 × 96 frame and −1 EV.
Both default and software modes passed outside the restricted environment.
A restricted interpreter attempt returned no image. A first geometry check
incorrectly assumed the encoder kept the original pixel order. GIF stored
96 × 160 upright pixels. PNG, JPEG, HEIC and TIFF retained orientation 6.
All five thumbnails measured 48 × 80. PNG alpha endpoints and an exposure
range were checked. GIF transparency was lost in this fixture. ImageIO reported
WebP read support only. No WebP sample was decoded. No GPU usage, peak memory,
production paths or full-resolution visual fidelity are claimed.

| Milestone | Required result |
|---|---|
| B | Single image import, crop, transform, colour, undo/redo and PNG/JPEG export. Compare actual preview/export pixels on oriented JPEG, transparent PNG and wide-gamut HEIC. Measure peak memory and cancellation on a large file. |
| C | Reopen layers, collage, text, fonts and editable masks. Check edges and transparency manually. |
| D | Thumbnail templates, original-safe batch processing, restore after interruption, explicit format matrix including WebP. |
| E | Isolated MCP, independent FW acceptance on one real thumbnail, one batch and one interrupted job. Compare InShot workflows before any removal. |

## B verification

The STUDIO Photo dialog sends edit parameters and a session identifier to the host. Native dialogs select originals and destinations. The host keeps a temporary snapshot, checks the original before publishing, and refuses replacement. Export to a new name on a volume supporting hard links. Save an export before leaving. Layered project persistence and MCP are deferred.

Rust checks geometry, ImageIO orients input and Core Image renders the same adjustment recipe at preview and export sizes. PNG preserves alpha, JPEG uses a white background. Output is sRGB without copying source EXIF. Restrict input to single-frame 8-bit SDR within 40 MP and 128 MiB. The preview is capped at 1600 px. Colour conversion to sRGB may clip wide-gamut colours.

Design references include [darktable crop](https://docs.darktable.org/usermanual/development/en/module-reference/processing-modules/crop/), [history](https://docs.darktable.org/usermanual/development/en/module-reference/utility-modules/darkroom/history-stack/) and [Core Image filters](https://developer.apple.com/library/archive/documentation/GraphicsImaging/Reference/CoreImageFilterReference/index.html). History stores parameters per completed gesture.

For local QA copy app/src to a separate Sources/src, build with bash rust/photo/build.sh "$kit/Sources/src/studio-prototype", then run swift rust/photo/fixtures.swift "$out" in a fresh temporary output directory and node rust/photo/check.cjs "$kit/Sources/src/studio-prototype" "$out". ImageMagick is test-only. For the Electron check set kit to the staging root containing a synthetic sample.png (320 × 240), qa to a new temporary directory and launch Electron with --user-data-dir="$qa" and rust/photo/check-ui.cjs.

Local checks passed for decoded preview vs PNG pixels at equal dimensions on oriented JPEG, P3 HEIC, TIFF, transparent PNG and WebP. This does not measure source colour accuracy. The hidden window test used simulated file dialogs, dragged 320 × 240 to 160 × 120, undid the crop, rotated, cropped square, resized, applied Sepia, undid/redid and exported 200 × 200. One 4000 × 3000 synthetic JPEG preview took 0.19 s with 139 MiB max RSS and 224 MiB peak footprint for the helper alone. Superseded preview and changed-source rejection passed. No packaged release or manual acceptance.

## C local Preview

Photo → Layers + collage starts an empty canvas or takes the current B render as one raster layer. Add photos and text, select a row, drag to move, use Auto grid for visible photos only. Choose Brush hide/reveal for reversible alpha strokes anchored to each layer. Disable mask bypasses strokes. Reset mask clears them. Undo and redo retain up to 32 changes in memory.

Design references include [GIMP masks](https://docs.gimp.org/3.0/en/gimp-layer-mask-add.html), [Krita transparency masks](https://docs.krita.org/en/reference_manual/layers_and_masks/transparency_masks.html) and [Canvas compositing](https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/globalCompositeOperation). No new runtime dependency.

Save as writes a new .tfphoto v1 JSON with embedded sRGB PNG layers, geometry, visibility, opacity, editable text and normalized brush paths. Fonts reference local families and can fall back. No embedded font files, undo history, B adjustment history or automatic recovery. Export writes flattened PNG or white-backed JPEG. Keep a project separately. Limits are 24 layers, 16 MP canvas up to 8192 per edge, 32 MP of imported bitmaps including history, 64 MiB per output. Preview only, no MCP registration.

Run check-layers.cjs in the same isolated Electron setup as check-ui.cjs using the opaque 320 × 240 test image. Local check passed for alpha 255 → 0 → 255, Undo/Redo, two-photo grid, Ukrainian and French text in Georgia, PNG equality across project reopen, subsequent mask reset and undo, PNG and JPEG writes. File dialogs simulated. Electron reported sandbox extension warnings. Large compositions and manual acceptance remain untested.

## D local Preview

Photo → Layers + collage → Remove background runs [Apple Vision](https://developer.apple.com/documentation/vision/vngenerateforegroundinstancemaskrequest) locally on the active raster, preserving its extent. Undo restores the previous bitmap within this session. Keep a project copy before cutting out. The brush can mask the resulting layer but cannot recover removed source pixels. Use PNG for transparency.

The three editable [YouTube cover](https://support.google.com/youtube/answer/72431?hl=en) layouts add a heading and tag over a toggleable backdrop at 3840 × 2160 or 1280 × 720. Select 1280 × 720 before applying for the smaller canvas. Apply adds layers, so undo before switching designs. Use this Preview to reopen these projects. Older C readers lack panel and backdrop rendering.

Photo → Batch borrows the queue workflow idea from [digiKam](https://docs.digikam.org/en/batch_queue/bqm_workflow.html). Choose PNG or JPEG with white matte, a longest edge without enlargement, a filter and optional foreground extraction. Select 1–100 files and a destination, then Start. One sequential queue per profile. Pause finishes the active file. After relaunch use Batch → Resume. Retry failed retains the original settings. Forget drops the journal only. Original paths and hashes are local to the profile. Use one Preview instance and an output volume supporting hard links. Input formats and SDR limits follow B. WebP is input only.

Run check-cover.cjs as for C with a 512 × 512 opaque subject.png fixture on a uniform background. Run node rust/photo/check-batch.cjs with kit set to the staging directory. Short Mac tests passed for local segmentation of a test icon, the left layout, 4K canvas and 720p PNG export, batch PNG, three mono JPEG copies, forced exit after link before completion checkpoint, resume without a duplicate, collision preservation and retry. Electron sandbox extension warning observed. Other layouts, high-volume performance, portraits, intricate edges and physical disk removal remain outside this check. No MCP or installed application change.

## E local Preview

[Agent contract and replacement audit](AGENT.md). The installed MCP remains unchanged.

## F local Preview

Photo → Layers + collage → Remove background retains the original together with a separate [Vision](https://developer.apple.com/documentation/vision/vninstancemaskobservation) matte. Inspired by [Adobe edge refinement](https://helpx.adobe.com/uk/photoshop/desktop/make-selections/automatic-color-based-selections/make-improved-hair-selections.html), Feather softens the mask and Edge bias changes partial coverage. Pick background samples the original layer. Remove similar affects all matching colours. Use Brush reveal or Brush hide for local corrections. Disable mask bypasses both stages. Restore source removes the automatic mask while retaining manual strokes.

Projects using this feature are .tfphoto v2. Earlier v1 files still open but cannot recover pixels already baked out. V2 project files contain the entire original layer including hidden content. Share a flattened export if that content is private. Both images count against the existing bitmap and file limits. This is local subject segmentation, not guaranteed hair extraction.

Photo → Video appends a silent 1, 3, 5 or 10 second H.264 still at timeline cadence (default 30 fps), capped at 1920 px on the longer side, black matte. It is an independent snapshot. Keep the layered project for further edits. Generated MP4 assets stay beside the Video project journal to support reopen and undo. Use Pack when moving a project.

Video → Frame → Photo reads the original clip at the playhead and composites the timeline look and titles at output dimensions. See [Kdenlive project monitor](https://docs.kdenlive.org/en/user_interface/monitors/project_monitor.html). It creates a new composition or adds a top layer and adjusts the canvas in one undoable step. Direct exchange is interactive only. Photo MCP understands v2 assets, edge, feather, keyColor and tolerance. No new cross-workspace file access.

Short checks with isolated profiles and simulated file dialogs:
- check-transfer.cjs uses fixtures/Owl.png or SUBJECT=Dandelion with fixtures/Dandelion.png (768 square Mac sample pictures). Saved and reopened mask, original restoration, colour pick, brush reveal, undo, 30-frame 1080p export with title and frame return. Dandelion sample at 305,246 changed alpha 254 to 13, centre 391,404 retained 252. These are sample points, not a global quality score.
- check-video-first.cjs uses fixtures/clip.mp4 from the transfer test. Imported frame, appended still, saved and reopened both clips. An outstanding thumbnail request was interrupted when switching projects.
- Local regression covered five input formats, filters, crop, cancellation, stale input, 12 MP preview, layers, batch recovery and YouTube cover. Separate MCP reopened the saved v2 project and matched the UI PNG pixels. Electron reported a sandbox extension warning. No independent F acceptance, production change or large batch soak.
