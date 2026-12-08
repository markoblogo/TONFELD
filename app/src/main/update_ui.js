const path = require('node:path');
const { pathToFileURL } = require('node:url');
class UpdatesWindow {
    constructor({ electron, updater, isRecording, getAutomatic, setAutomatic }) {
        Object.assign(this, { electron, updater, isRecording, getAutomatic, setAutomatic }); this.window = null;
        this.entry = path.join(__dirname, '../renderer/updates.html');
        updater.on('status', () => this.send());
        electron.ipcMain.handle('updates-action', (event, action, value) => this.action(event, action, value));
    }
    snapshot() { return { ...this.updater.snapshot(), automatic: this.getAutomatic() }; }
    owned(event) {
        try { return !!this.window && !this.window.isDestroyed() && event.sender === this.window.webContents && event.senderFrame === this.window.webContents.mainFrame && event.senderFrame.url === pathToFileURL(this.entry).href; } catch { return false; }
    }
    send() { if (this.window && !this.window.isDestroyed()) this.window.webContents.send('updates-status', this.snapshot()); }
    open() {
        if (!this.window || this.window.isDestroyed()) {
            this.window = new this.electron.BrowserWindow({ width: 520, height: 600, minWidth: 400, minHeight: 450, title: 'TONFELD / Updates', autoHideMenuBar: true,
                webPreferences: { preload: path.join(__dirname, 'update_preload.js'), partition: 'tonfeld-updates', nodeIntegration: false, sandbox: true, contextIsolation: true, webSecurity: true } });
            if (this.configuredSession !== this.window.webContents.session) {
                this.configuredSession = this.window.webContents.session;
                this.configuredSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
                this.configuredSession.setPermissionCheckHandler(() => false);
                this.configuredSession.on('will-download', (event) => event.preventDefault());
            }
            this.window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
            this.window.webContents.on('will-navigate', (event) => event.preventDefault());
            this.window.webContents.on('did-finish-load', () => this.send());
            this.window.loadFile(this.entry);
        }
        this.window.show(); this.window.focus();
        if (!['checking', 'downloading', 'ready'].includes(this.updater.state.phase)) this.updater.check();
    }
    async action(event, action, value) {
        if (!this.owned(event)) return { error: 'Untrusted update request.' };
        if (this.installing && ['install', 'check', 'download'].includes(action)) return { error: 'An installer request is already in progress.' };
        try {
            if (action === 'status') return this.snapshot();
            if (action === 'check') return await this.updater.check();
            if (action === 'download') return await this.updater.download();
            if (action === 'cancel') { this.updater.cancel(); return this.snapshot(); }
            if (action === 'automatic' && typeof value === 'boolean') { this.setAutomatic(value); this.send(); return this.snapshot(); }
            if (action === 'releases') { await this.electron.shell.openExternal('https://github.com/markoblogo/TONFELD/releases'); return this.snapshot(); }
            if (action !== 'install') return { error: 'Unknown update action.' };
            this.installing = true;
            if (this.isRecording()) throw Error('Finish and save or discard the recording before opening the installer.');
            const file = await this.updater.verifiedFile();
            if (this.updater.platform === 'linux' && this.updater.portable) { this.electron.shell.showItemInFolder(file); return this.snapshot(); }
            const result = await this.electron.dialog.showMessageBox(this.window, { type: 'info', buttons: ['Open installer and quit', 'Cancel'], defaultId: 1, cancelId: 1,
                message: 'Ready to update TONFELD?', detail: 'Playback will stop. On Mac, replace TONFELD in Applications using the installer window. Your music folders, playlists, saved stations, settings and app profile are kept. macOS may still ask you to approve opening this build.' });
            if (result.response !== 0) return this.snapshot();
            if (this.isRecording()) throw Error('Finish recording before installing.');
            // Recheck after the dialog as well; only this fixed, verified local package can be opened.
            const verified = await this.updater.verifiedFile();
            if (this.isRecording()) throw Error('Finish recording before installing.');
            const error = await this.electron.shell.openPath(verified); if (error) throw Error('The system could not open the installer. Retry or use the releases page.');
            this.electron.app.quit(); return this.snapshot();
        } catch (error) { return { error: error.message }; }
        finally { if (action === 'install') this.installing = false; }
    }
}
module.exports = { UpdatesWindow };
