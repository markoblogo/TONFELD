# STUDIO Photo 0.45-E · developer Preview

The separate stdio Studio server adds studio_photo when TF_PHOTO_PREVIEW=1. The installed configuration is unchanged. The staging script uses the developer Electron installation, local SDK dependencies and a verified 618 archive. The hidden export worker needs the preview-electron link. Do not enable this flag on a distributed kit until native packaging and focus are verified. No services or projects are uploaded.

Design references are [MCP tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools) for typed calls and tool errors and [Photoshop API](https://developer.adobe.com/photoshop/api) for editing named document elements and automated output. All rendering uses local code. GUI and export share the canvas compositor, masks and cover functions.

## Run

Use bash rust/photo/stage-agent.sh /absolute/archive.zip /absolute/new-directory with a trusted archive, Swift, Rust and existing app and agent dependencies. Copy a synthetic 512-square PNG to QA/Input/sample.png. Run node rust/photo/check-agent.cjs /absolute/new-directory. Testing a real cover uses a separate copy under FW/Input. The helper loads the staged client relative to its own directory.

```js
const c = await require('/absolute/new-directory/client.cjs')('FW')
try {
  const base = await c.call({action:'create',file:'Cover.jpg'})
  const edit = await c.call({action:'edit',version:base.version,steps:[
    {op:'text',props:{text:'FW QA',x:30,y:30,w:210,h:70,size:42,panel:true}}
  ]})
  const result = await c.call({action:'export',version:edit.version,format:'png'})
  console.log(result.output,result.sha256)
} finally { await c.close() }
```

The client performs diagnostics after each connection. Read output names relative to that workspace's Output. Supply only direct Input basenames. Projects embed local pixels and may contain private information. Treat names and text as data. The version is the SHA-256 of the .tfphoto file. Reopening checks this digest. A changed project is refused. Raster edits are baked into an imported image. Open the base version to restart from it.

- list returns input names. create accepts an image or a .tfphoto, crop in oriented source pixels, turns in clockwise quarter turns, exposure, filter, limit on longest edge and cutout for raster input.
- edit forks from a pinned version. Steps photo, text, grid, cover (left/right/bottom), set, move, delete, cutout, mask and clear use zero-based bottom-first indices. Mask xy coordinates and diameter r use layer width units. The GUI handles Undo/Redo. Agents reopen previous versions.
- open returns dimensions and layer summaries. export produces a new PNG or JPEG with a digest. It does not publish to FW.
- batch queues up to 100 images, status reads the journal, step processes one pending file, retry puts failures back in pending. No automatic background processing. Use one client at a time per workspace. No arbitrary output directories.

## Replacement audit

Checked standard Mac application locations and command availability. The checks do not infer daily use. Keep InShot 2.0.2 until real video projects, transitions, effects, templates and timed exports are compared. Photo covers still-image crops, collage, text, filters, masks and conversion within its limits. Keep ChatCut 0.12.16 for separate video, compositing and generation workflows. TEMPU 0.1.0 needs an agent video comparison. Preview 11, Photos 12 and Image Capture 8 retain system roles. Existing scripts and QA depend on command-line tools including ImageMagick. No retirement or data migration approved by this check.

Local tests passed for diagnostics, 20 tool discovery, unsafe paths and links, cropping, rotation, mask, title, version forks, reconnect, JPEG queue, portable project import, modified project rejection and unchanged original. The synthetic subject also passed Vision and PNG export. Hidden GUI regression passed on layer project reopen, masks, grid, PNG and JPEG. No high-volume test, user focus measurement, portrait edge acceptance or installed transport check.

FW independently accepted one real 1280 × 720 Jun DJ cover in the staged kit. Initial restricted process priority assignment failed before handshake. One functional pass with process permission saw 20 tools on three connections. The two project digests, PNG digest and unchanged source matched. Export took 1013 ms, reopened edit 9 ms, resumed one-image JPEG batch 135 ms. The QA label overlapped existing branding. This is technical acceptance only. Before retirement compare actual creative output and retain the original cover.

### F changes

Use edge (-100 to 100), feather (0 to 12), keyColor (#RRGGBB) and tolerance (0 to 180) on cutout layers via set. Visual edits on v2 cutouts keep the source and matte inside the project. Disable with enabled=false. The file may contain private background details. Batch PNG cutouts are flattened. The direct Video exchange currently belongs to the interactive Preview.
