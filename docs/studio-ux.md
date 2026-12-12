# TONFELD workspace UX — private Preview 0.16.0

11 December 2026. Owner-selected UX-1, following 0.15.0 implementation.
The owner's direction supersedes the earlier two-window presentation contract.
Inspection-pack independent FW acceptance and public release remain separate.

## Interaction

Normal startup opens the compact PLAYER only. The existing mode selector now lists
LOCAL, YT MUSIC, RADIO and STUDIO. Choosing STUDIO expands the same native window;
choosing a music mode returns it to its PLAYER dimensions. Workspace menu, tray
Mode menu and Cmd/Ctrl+Shift+S provide the same entry points.
An explicit agent launch with `--studio` opens directly in STUDIO, still one window.

The STUDIO renderer is created lazily as a WebContentsView of the PLAYER's native
BrowserWindow. It retains `persist:tonfeld-studio`, its own sandboxed preload,
permission denial, protocol and sender/main-frame checks. PLAYER's renderer stays
alive underneath. Returning to PLAYER retains the STUDIO renderer, session, exact
frame, notes and pending work; it does not reload media or infer review approval.
PLAYER audio and STUDIO transport remain independent. Switching music source uses
the existing source-switch behavior. Explicit YouTube login/library windows and
file dialogs keep their existing behavior; they are not duplicate PLAYER/STUDIO windows.

STUDIO is resizable and remembers its bounds within the process; PLAYER retains its
scale/layout and position. Studio movement does not overwrite PLAYER's saved bounds.
The app's hide/quit semantics remain explicit: underscore hides the shared window,
X quits after workspace save/job cleanup, square maximizes/restores STUDIO.
The main process owns live-engine close; historical jobs are never cancelled as live jobs.

## Literal shared components

`app/src/renderer/components/player-controls.css` is imported by PLAYER and served
to STUDIO by its allowlisted static protocol. Its base button rules were extracted
verbatim from the existing PLAYER: gray #444→#222 gradient, #555 border, #ccc text,
uppercase 9px labels, small corner radius, hover and inset pressed state.
The shared titlebar/mode selector/window-control/panel recipes use the existing
PLAYER values: 20px header, 16px controls, transparent window buttons and #333 chrome.
STUDIO uses the same SVG wordmark. No external fonts or icon dependency were added.

STUDIO's surrounding layout uses PLAYER-style panel gradients, black inset fields,
small monochrome text and green LCD readouts. Normal controls are compact; transport
icons are 24×20 CSS pixels, titlebar controls 16px high. This is a desktop-density
choice requested by the owner, not a mobile/touch layout. The minimum viewport is
800×560; the video keeps its source aspect ratio and tool panels scroll independently.

Play, pause, frame steps, exact still (eye), open, new session, save, refresh, cancel
and reveal use local SVG icons with title tooltips and accessible names. Semantic
review decisions and complex operations retain words. FW is the compact tab label,
with a full Framewright accessible name/tooltip. All original element IDs and
agent routes remain stable. Focus feedback is visible; no decorative motion was added.

## Evidence / boundaries

The native shell check proves one actual BrowserWindow, lazy startup, round-trip
session/frame retention, independent PLAYER audio, partition/bridge isolation,
tooltip names and computed-style equality with PLAYER for buttons/window controls.
Screenshots cover empty/video states at 1120×760 and compact 800×560.
The existing workspace qualification now discovers the pane through the main-process
entry point rather than searching for a second BrowserWindow; its media/history/A/B
assertions stay intact. The routing VM fixture supplies its CommonJS module object.

Primary visual source: the existing TONFELD PLAYER and owner's screenshot.
Supplemental toolbar reference: [private UI research](https://www.lazyweb.com/agentic-search/efcd86ce-6c0d-4165-a074-4047ef320323).
Composition follows Electron's [WebContentsView](https://www.electronjs.org/docs/latest/api/web-contents-view)
and [explicit view cleanup](https://www.electronjs.org/docs/latest/api/base-window#resource-management) contracts.
Native/local verification does not substitute for owner visual acceptance or FW acceptance.
