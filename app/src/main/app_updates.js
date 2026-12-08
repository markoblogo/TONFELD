const { EventEmitter } = require('node:events');
const https = require('node:https');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const executeFile = promisify(require('node:child_process').execFile);
const API = 'https://api.github.com/repos/markoblogo/TONFELD/releases/latest';
const RELEASES = 'https://github.com/markoblogo/TONFELD/releases/';
const LIMIT = 512 * 1024 * 1024;
function version(value) {
    if (typeof value !== 'string' || !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(value)) throw Error('Invalid release version.');
    return value.split('.').map(Number);
}
function newer(a, b) { const aa = version(a), bb = version(b); for (let i = 0; i < 3; i++) if (aa[i] !== bb[i]) return aa[i] > bb[i]; return false; }
function assetName(v, platform, arch, portable = false) {
    version(v);
    if (platform === 'darwin' && arch === 'arm64') return `TONFELD-${v}-mac.dmg`;
    if (platform === 'win32' && arch === 'x64') return `TONFELD-${v}-win.exe`;
    if (platform === 'linux' && arch === 'x64') return `TONFELD-${v}-linux.${portable ? 'AppImage' : 'deb'}`;
    return '';
}
function checkedURL(value) {
    const u = new URL(value);
    if (u.protocol !== 'https:' || u.username || u.password || u.port || !['api.github.com', 'github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com'].includes(u.hostname)) throw Error('Unexpected update server.');
    return u;
}
function open(url, signal, redirects = 5) {
    const target = checkedURL(url); signal?.throwIfAborted();
    return new Promise((resolve, reject) => {
        const request = https.get(target, { signal, headers: { 'User-Agent': 'TONFELD-update-check', Accept: target.hostname === 'api.github.com' ? 'application/vnd.github+json' : 'application/octet-stream' } }, (response) => {
            if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
                response.destroy();
                if (!redirects || !response.headers.location) return reject(Error('Too many update redirects.'));
                try { resolve(open(new URL(response.headers.location, target).href, signal, redirects - 1)); } catch (error) { reject(error); }
            } else if (response.statusCode !== 200) { response.destroy(); reject(Error('Update server returned HTTP ' + response.statusCode)); }
            else resolve(response);
        });
        request.setTimeout(20000, () => request.destroy(Error('Update connection timed out.'))); request.on('error', reject);
    });
}
async function bytes(url, signal, limit, transport) {
    const response = await transport(url, signal); const chunks = []; let size = 0;
    try { for await (const chunk of response) { size += chunk.length; if (size > limit) throw Error('Update information is too large.'); chunks.push(chunk); } }
    finally { response.destroy?.(); }
    return Buffer.concat(chunks);
}
function releaseInfo(data, current, platform, arch, portable) {
    if (!data || data.draft || data.prerelease || typeof data.tag_name !== 'string' || !data.tag_name.startsWith('v')) throw Error('No stable release information.');
    const v = data.tag_name.slice(1); version(v); version(current);
    if (!newer(v, current)) return { phase: 'current', latest: v, notes: '', message: 'You are up to date. Development previews can be newer than the public release.' };
    const name = assetName(v, platform, arch, portable);
    const url = RELEASES + 'download/v' + v + '/' + name;
    if (!Array.isArray(data.assets) || data.assets.length > 50) throw Error('Invalid release assets.');
    const asset = data.assets.find((a) => a.name === name), sums = data.assets.find((a) => a.name === 'SHA256SUMS');
    if (!name || !asset) return { phase: 'unsupported', latest: v, notes: '', message: 'No installer for this platform/architecture. Use the project release page.' };
    if (asset.browser_download_url !== url || !Number.isSafeInteger(asset.size) || asset.size <= 0 || asset.size > LIMIT || !sums || sums.browser_download_url !== RELEASES + 'download/v' + v + '/SHA256SUMS') throw Error('Release package information is invalid.');
    return { phase: 'available', latest: v, notes: typeof data.body === 'string' ? data.body.slice(0, 32768) : '', name, size: asset.size, url, sumsURL: sums.browser_download_url,
        digest: typeof asset.digest === 'string' && /^sha256:[a-f0-9]{64}$/.test(asset.digest) ? asset.digest.slice(7) : '', message: 'An update is available. Downloading does not stop playback.' };
}
function checksum(text, name) {
    const matches = text.split(/\r?\n/).map((line) => /^([a-fA-F0-9]{64}) [ *](.+)$/.exec(line)).filter((m) => m && m[2] === name);
    if (matches.length !== 1) throw Error('Release checksum is missing or ambiguous.');
    return matches[0][1].toLowerCase();
}
async function hashFile(file, signal) {
    const handle = await fs.open(file, 'r'); const hash = crypto.createHash('sha256');
    try { for await (const chunk of handle.createReadStream({ autoClose: false })) { signal?.throwIfAborted(); hash.update(chunk); } } finally { await handle.close(); }
    return hash.digest('hex');
}
async function markDownloaded(file, url, { platform = process.platform, execute = executeFile, write = fs.writeFile } = {}) {
    checkedURL(url);
    // Node's file writer is not a browser download. Preserve the normal OS
    // internet-download checks explicitly, without changing system policy.
    if (platform === 'darwin') await execute('/usr/bin/xattr', ['-w', 'com.apple.quarantine', '0001;' + Math.floor(Date.now() / 1000).toString(16) + ';TONFELD;', file], { timeout: 5000 });
    if (platform === 'win32') await write(file + ':Zone.Identifier', '[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=' + url + '\r\n');
}
class AppUpdates extends EventEmitter {
    constructor({ current, directory, platform = process.platform, arch = process.arch, portable = false, transport = open, statfs = fs.statfs, mark = markDownloaded }) {
        super(); version(current); this.current = current; this.directory = directory; this.platform = platform; this.arch = arch; this.portable = portable; this.transport = transport; this.statfs = statfs; this.mark = mark;
        this.state = { phase: 'idle', current, message: 'Check the official TONFELD releases for updates.' }; this.controller = null; this.release = null; this.file = ''; this.hash = '';
    }
    snapshot() { const { phase, current, latest, notes, name, size, message, received } = this.state; return { phase, current, latest, notes, name, size, message, received, platform: this.platform, portable: this.portable }; }
    publish(change) { this.state = { ...this.state, ...change }; this.emit('status', this.snapshot()); return this.snapshot(); }
    async check() {
        if (this.controller) return this.snapshot();
        this.controller = new AbortController(); const signal = AbortSignal.any([this.controller.signal, AbortSignal.timeout(30000)]);
        this.release = null; this.file = ''; this.hash = '';
        this.publish({ phase: 'checking', latest: undefined, notes: '', name: undefined, size: 0, received: 0, message: 'Checking official releases...' });
        try {
            const data = JSON.parse((await bytes(API, signal, 1024 * 1024, this.transport)).toString('utf8'));
            const info = releaseInfo(data, this.current, this.platform, this.arch, this.portable); this.release = info.phase === 'available' ? info : null;
            // A new check never trusts a previously downloaded package implicitly.
            this.file = ''; this.hash = ''; return this.publish({ ...info, received: 0 });
        } catch (error) { return this.publish({ phase: 'error', message: error.name === 'AbortError' ? 'Update check cancelled.' : error.message }); }
        finally { this.controller = null; }
    }
    cancel() { this.controller?.abort(); }
    async storage() {
        await fs.mkdir(this.directory, { recursive: true, mode: 0o700 });
        if (!(await fs.lstat(this.directory)).isDirectory() || (await fs.lstat(this.directory)).isSymbolicLink()) throw Error('Update cache must be a real directory.');
        for (const name of await fs.readdir(this.directory)) {
            if (!/^TONFELD-\d+\.\d+\.\d+-(mac\.dmg|win\.exe|linux\.(deb|AppImage))(\.part)?$/.test(name)) continue;
            const file = path.join(this.directory, name), stat = await fs.lstat(file);
            if (stat.isFile() || stat.isSymbolicLink()) await fs.unlink(file);
        }
    }
    async download() {
        if (this.controller || !this.release) return this.snapshot();
        const release = this.release; this.controller = new AbortController();
        const signal = AbortSignal.any([this.controller.signal, AbortSignal.timeout(10 * 60000)]);
        let partial, handle, response;
        this.publish({ phase: 'downloading', received: 0, message: 'Downloading and checking the installer...' });
        try {
            await this.storage();
            const disk = await this.statfs(this.directory); if (Number(disk.bavail) * Number(disk.bsize) < release.size + 256 * 1024 * 1024) throw Error('Not enough free space for the update and a 256 MiB reserve.');
            const sum = checksum((await bytes(release.sumsURL, signal, 65536, this.transport)).toString('utf8'), release.name);
            if (release.digest && sum !== release.digest) throw Error('Release checksum sources disagree.');
            partial = path.join(this.directory, release.name + '.part'); handle = await fs.open(partial, 'wx', 0o600);
            response = await this.transport(release.url, signal); let received = 0, last = 0; const hash = crypto.createHash('sha256');
            for await (const chunk of response) {
                signal.throwIfAborted(); received += chunk.length;
                if (received > release.size || received > LIMIT) throw Error('Update package exceeded its declared size.');
                hash.update(chunk); await handle.writeFile(chunk);
                if (Date.now() - last > 200) { last = Date.now(); this.publish({ received }); }
            }
            signal.throwIfAborted();
            if (received !== release.size || hash.digest('hex') !== sum) throw Error('Installer size or SHA-256 verification failed.');
            await handle.sync(); await handle.close(); handle = null;
            await this.mark(partial, release.url); signal.throwIfAborted();
            const file = path.join(this.directory, release.name); await fs.rename(partial, file); partial = null; this.file = file; this.hash = sum;
            return this.publish({ phase: 'ready', received, message: 'Installer verified. Open it when you are ready to quit and update. Your profile and music folders stay in place.' });
        } catch (error) { this.file = ''; this.hash = ''; return this.publish({ phase: this.controller.signal.aborted ? 'available' : 'error', message: this.controller.signal.aborted ? 'Download cancelled. You can retry.' : error.message }); }
        finally { response?.destroy?.(); await handle?.close().catch(() => {}); if (partial) await fs.unlink(partial).catch(() => {}); this.controller = null; }
    }
    async verifiedFile() {
        if (this.state.phase !== 'ready' || !this.file || !this.hash || !this.release) throw Error('Download and verify the installer first.');
        const stat = await fs.lstat(this.file);
        if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== this.release.size || await hashFile(this.file) !== this.hash) { this.file = ''; this.publish({ phase: 'error', message: 'The downloaded installer changed. Download it again.' }); throw Error('Installer verification failed.'); }
        return this.file;
    }
}
module.exports = { AppUpdates, newer, assetName, releaseInfo, checksum, checkedURL, markDownloaded };
