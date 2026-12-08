const { EventEmitter } = require('node:events');
const path = require('node:path');
const ENTRY = 'https://music.youtube.com/';
function allowed(url) {
    try { const u = new URL(url); return u.protocol === 'https:' && !u.username && !u.password && !u.port && (u.hostname === 'www.youtube.com' ? u.pathname === '/signin' || u.pathname.startsWith('/signin/') : ['music.youtube.com', 'accounts.google.com', 'accounts.google.fr', 'accounts.youtube.com', 'consent.youtube.com', 'consent.google.com', 'myaccount.google.com'].includes(u.hostname)); }
    catch { return false; }
}
function music(url) { try { return new URL(url).origin === 'https://music.youtube.com'; } catch { return false; } }
function safeHost(url) { try { const u = new URL(url); return ['https:', 'http:'].includes(u.protocol) ? u.hostname.slice(0, 120) : 'non-web destination'; } catch { return 'unknown destination'; } }

class EmbeddedYtm extends EventEmitter {
    constructor({ electron, entry = ENTRY, allowNavigation = allowed, isMusic = music } = {}) {
        super(); this.electron = electron; this.entry = entry; this.allowNavigation = allowNavigation; this.isMusic = isMusic;
        this.window = null; this.active = false; this.closed = false; this.track = null; this.state = null; this.capture = ''; this.captureSequence = -1;
        this.failed = false;
        this.connectionEvents = [];
        this.visualizerVisible = true; this.lastWaveAt = 0;
    }
    note(event, url, code) {
        const value = { event, host: safeHost(url) };
        if (Number.isInteger(code)) value.code = code;
        this.connectionEvents.push(value); this.connectionEvents = this.connectionEvents.slice(-20);
    }
    diagnostics() { return { v: 1, active: this.active, failed: this.failed, musicPage: !!this.window && !this.window.isDestroyed() && this.isMusic(this.window.webContents.getURL()), events: this.connectionEvents.map((e) => ({ ...e })) }; }
    blocked(url, event) {
        this.note(event, url);
        this.emit('notice', 'Navigation blocked at ' + safeHost(url) + '. Copy YouTube connection diagnostics from the menu.');
    }
    ensure() {
        if (this.window && !this.window.isDestroyed()) return this.window;
        const { BrowserWindow, session } = this.electron;
        const isolated = session.fromPartition('persist:tonfeld-ytm', { cache: false });
        isolated.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
        isolated.setPermissionCheckHandler(() => false);
        isolated.on('will-download', (event) => event.preventDefault());
        // In-memory connection metadata only: never request bodies, headers, queries, paths or account values.
        const filter = { urls: ['https://accounts.google.com/*', 'https://accounts.google.fr/*', 'https://accounts.youtube.com/*', 'https://music.youtube.com/*', 'https://www.youtube.com/signin*'] };
        isolated.webRequest.onErrorOccurred(filter, (details) => {
            this.note('network-error', details.url);
            if (this.active && details.resourceType === 'mainFrame') this.emit('notice', 'YouTube sign-in could not continue. Copy connection diagnostics from the menu.');
        });
        isolated.webRequest.onCompleted(filter, (details) => { if (details.statusCode >= 400) this.note('http-error', details.url, details.statusCode); });
        const window = this.window = new BrowserWindow({ width: 1040, height: 760, show: false, title: 'TONFELD / YouTube Music', autoHideMenuBar: true,
            webPreferences: { session: isolated, preload: path.join(__dirname, 'ytm_preload.js'), nodeIntegration: false, contextIsolation: true, sandbox: true,
                webSecurity: true, allowRunningInsecureContent: false, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' } });
        window.webContents.setWindowOpenHandler(({ url }) => {
            if (this.allowNavigation(url)) { window.show(); window.webContents.loadURL(url).catch(() => this.emit('notice', 'Could not open YouTube Music. Press OPEN to retry.')); }
            else this.blocked(url, 'blocked-popup');
            return { action: 'deny' };
        });
        for (const event of ['will-navigate', 'will-redirect']) window.webContents.on(event, (e, url) => {
            if (e.isMainFrame === false) return;
            if (!this.allowNavigation(e.url || url)) { e.preventDefault(); this.blocked(e.url || url, 'blocked-navigation'); }
            else this.note(event === 'will-redirect' ? 'redirect' : 'navigation', e.url || url);
        });
        window.webContents.on('did-navigate', (_event, url) => {
            const host = (() => { try { return new URL(url).hostname; } catch { return ''; } })();
            this.note('page-loaded', url);
            window.setTitle('TONFELD / ' + host);
            if (this.capture && this.isMusic(url)) { this.track = null; this.state = null; this.stopCapture(); this.emit('lost', 'YouTube Music reloaded; recording stopped.'); }
            if (!this.isMusic(url)) { this.track = null; this.state = null; this.stopCapture(); this.emit('lost', 'Sign in to YouTube Music in OPEN.'); this.emit('status', 'WAITING / sign in with OPEN'); window.show(); }
        });
        window.webContents.on('page-title-updated', (e) => e.preventDefault());
        window.webContents.on('did-fail-load', (_event, code, _description, _url, isMainFrame) => {
            if (isMainFrame && code !== -3) { this.note('page-load-failed', _url, code); this.failed = true; this.track = null; this.state = null; this.stopCapture(); this.emit('lost', 'YouTube Music could not load. Check the connection and press OPEN.'); }
        });
        window.webContents.on('render-process-gone', () => { this.failed = true; this.track = null; this.state = null; this.stopCapture(); this.emit('lost', 'YouTube Music stopped. Press OPEN to reload.'); });
        window.webContents.on('did-finish-load', () => { this.failed = false; this.syncVisualizer(); });
        window.on('close', (event) => { if (!this.closed) { event.preventDefault(); window.hide(); } });
        window.webContents.once('did-finish-load', () => { if (this.active && !this.track) window.show(); });
        window.webContents.loadURL(this.entry).catch(() => this.emit('notice', 'Could not load YouTube Music. Press OPEN to retry.'));
        return window;
    }
    setVisualizerVisible(visible) { this.visualizerVisible = !!visible; this.syncVisualizer(); }
    syncVisualizer() { if (this.window && !this.window.isDestroyed() && this.isMusic(this.window.webContents.getURL())) this.window.webContents.send('ytm-internal-visualizer', { enabled: this.active && this.visualizerVisible }); }
    activate() { this.active = true; this.ensure(); this.syncVisualizer(); if (this.track) { this.emit('track', this.track); if (this.state) this.emit('state', this.state); this.emit('status', 'Connected / internal YT Music'); } }
    open() { const window = this.ensure(); if (!window.webContents.isLoading() && (this.failed || !this.allowNavigation(window.webContents.getURL()))) window.webContents.loadURL(this.entry).catch(() => {}); window.show(); window.focus(); }
    deactivate() { this.active = false; this.syncVisualizer(); this.command({ cmd: 'pause' }); this.stopCapture(); this.window?.hide(); }
    command(command) {
        if (!this.window || this.window.isDestroyed() || !this.isMusic(this.window.webContents.getURL())) return false;
        if (!this.active && command.cmd !== 'pause') return false;
        this.window.webContents.send('ytm-internal-command', command); return true;
    }
    trusted(event) {
        try { return !!this.window && !this.window.isDestroyed() && event.sender === this.window.webContents &&
            event.senderFrame === this.window.webContents.mainFrame && this.isMusic(event.senderFrame.url) && this.isMusic(this.window.webContents.getURL()); } catch { return false; }
    }
    report(event, value) {
        if (!this.trusted(event) || !value || typeof value !== 'object') return false;
        if (value.type === 'track') {
            if (typeof value.title !== 'string' || typeof value.artist !== 'string') return false;
            this.track = { v: 1, type: 'track', source: 'ytm', title: value.title.slice(0, 300), artist: value.artist.slice(0, 300), album: typeof value.album === 'string' ? value.album.slice(0, 300) : '' };
            if (Number.isFinite(value.volume) && value.volume >= 0 && value.volume <= 1) this.track.volume = value.volume;
            if (this.active) { this.emit('track', this.track); this.emit('status', 'Connected / internal YT Music'); }
        } else if (value.type === 'state') {
            if (typeof value.playing !== 'boolean' || !Number.isFinite(value.positionSec) || !Number.isFinite(value.durationSec) || value.positionSec < 0 || value.durationSec < 0 || value.positionSec > 864000 || value.durationSec > 864000) return false;
            this.state = { playing: value.playing, positionSec: value.positionSec, durationSec: value.durationSec };
            if (!this.active && value.playing) this.command({ cmd: 'pause' });
            if (this.active) this.emit('state', this.state);
        } else if (value.type === 'wave' || value.type === 'waveFallback') {
            if (!this.active || !this.visualizerVisible) return false;
            if (value.type === 'wave') {
                if (!Array.isArray(value.data) || value.data.length < 32 || value.data.length > 512 || !value.data.every((x) => Number.isInteger(x) && x >= 0 && x <= 255)) return false;
                const now = Date.now(); if (now - this.lastWaveAt < 40) return false; this.lastWaveAt = now;
                this.emit('wave', { type: 'wave', data: value.data });
            } else this.emit('wave', { type: 'waveFallback', reason: typeof value.reason === 'string' ? value.reason.slice(0, 120) : 'Audio analysis unavailable' });
        } else if (value.type === 'capture') {
            if (!this.active || !this.capture || value.session !== this.capture) return false;
            if (value.action === 'chunk') {
                if (!(value.data instanceof ArrayBuffer) || !value.data.byteLength || value.data.byteLength % 8 || value.data.byteLength > 65536 || !Number.isSafeInteger(value.sequence) || value.sequence <= this.captureSequence) return false;
                this.captureSequence = value.sequence;
            } else if (!['ready', 'error', 'ended'].includes(value.action)) return false;
            this.emit('capture', value);
        } else if (value.type === 'notice' && typeof value.message === 'string' && this.active) this.emit('notice', value.message.slice(0, 180));
        else return false;
        return true;
    }
    startCapture(session) { this.capture = session; this.captureSequence = -1; return this.command({ cmd: 'record', session }); }
    captureControl(state) { if (this.capture && this.window && !this.window.isDestroyed()) this.window.webContents.send('ytm-internal-capture', state); }
    stopCapture() { this.captureControl({ active: false, session: this.capture }); this.capture = ''; }
    close() { this.closed = true; this.stopCapture(); this.window?.destroy(); this.window = null; }
}
module.exports = { EmbeddedYtm, allowed, music };
