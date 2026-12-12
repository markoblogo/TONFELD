const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const crypto = require('node:crypto');
const { AppUpdates, newer, assetName, releaseInfo, checksum, checkedURL, markDownloaded } = require('../src/main/app_updates');
function release(payload = Buffer.from('generated installer fixture')) {
    const name = 'TONFELD-0.12.0-mac.dmg', root = 'https://github.com/markoblogo/TONFELD/releases/download/v0.12.0/';
    const hash = crypto.createHash('sha256').update(payload).digest('hex');
    return { data: { tag_name: 'v0.12.0', draft: false, prerelease: false, body: '<script>untrusted notes stay text</script>', assets: [
        { name, size: payload.length, browser_download_url: root + name, digest: 'sha256:' + hash }, { name: 'SHA256SUMS', browser_download_url: root + 'SHA256SUMS' }
    ] }, payload, name, hash, root };
}
async function fixture(t, options = {}) {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'tonfeld-update-test-')); t.after(() => fs.rm(directory, { recursive: true, force: true }));
    const r = release(), routes = [], control = { manifest: r.hash + '  ' + r.name + '\n', payload: r.payload, lowDisk: false };
    const transport = async (url, signal) => {
        signal?.throwIfAborted(); routes.push(url);
        if (url.endsWith('/releases/latest')) return Readable.from([Buffer.from(JSON.stringify(r.data))]);
        if (url.endsWith('/SHA256SUMS')) return Readable.from([Buffer.from(control.manifest)]);
        if (url === r.root + r.name) return Readable.from([control.payload]);
        throw Error('Unexpected fixture request');
    };
    const updater = new AppUpdates({ current: '0.11.3', directory: path.join(directory, 'updates'), platform: 'darwin', arch: 'arm64', transport,
        statfs: async () => ({ bsize: 4096, bavail: control.lowDisk ? 1 : 1000000 }), ...options });
    return { updater, directory, r, routes, control };
}
test('numeric versions and platform packages never downgrade or select the wrong architecture', () => {
    assert.equal(newer('0.12.0', '0.11.3'), true); assert.equal(newer('0.9.0', '0.11.3'), false); assert.equal(newer('1.0.0', '1.0.0'), false);
    assert.throws(() => newer('v1.0.0', '0.11.3')); assert.throws(() => newer('1.0.0-beta', '0.11.3'));
    assert.equal(assetName('0.12.0', 'darwin', 'x64'), ''); assert.equal(assetName('0.12.0', 'win32', 'x64'), '');
    assert.equal(assetName('0.12.0', 'linux', 'x64', true), '');
    const r = release();
    for (const [platform, arch, suffix] of [['win32', 'x64', 'win.exe'], ['linux', 'x64', 'linux.deb'], ['linux', 'x64', 'linux.AppImage'], ['darwin', 'x64', 'mac.dmg']]) {
        const name = 'TONFELD-0.12.0-' + suffix;
        const data = structuredClone(r.data); data.assets.push({ name, browser_download_url: r.root + name, size: 10 });
        assert.equal(releaseInfo(data, '0.11.3', platform, arch, suffix.endsWith('AppImage')).phase, 'unsupported');
    }
});
test('only exact official HTTPS update hosts and expected repository packages are accepted', () => {
    for (const url of ['http://github.com/', 'https://github.com.evil.test/', 'https://x@github.com/', 'https://github.com:8443/', 'file:///tmp/a', 'https://127.0.0.1/']) assert.throws(() => checkedURL(url));
    assert.equal(checkedURL('https://release-assets.githubusercontent.com/package').hostname, 'release-assets.githubusercontent.com');
    const r = release(); r.data.assets[0].browser_download_url = 'https://github.com/other/project/releases/download/v0.12.0/a.dmg';
    assert.throws(() => releaseInfo(r.data, '0.11.3', 'darwin', 'arm64'));
});
test('stable release discovery rejects malformed/prerelease metadata and ambiguous checksums', () => {
    const r = release(); assert.equal(releaseInfo(r.data, '0.12.1', 'darwin', 'arm64').phase, 'current');
    r.data.prerelease = true; assert.throws(() => releaseInfo(r.data, '0.11.3', 'darwin', 'arm64'));
    assert.throws(() => checksum(r.hash + '  ' + r.name + '\n' + r.hash + '  ' + r.name, r.name));
    assert.throws(() => checksum('', r.name));
});
test('download verifies bytes, preserves the existing profile and exposes no local paths to the renderer', async (t) => {
    const f = await fixture(t); await fs.writeFile(path.join(f.directory, 'settings.json'), 'profile sentinel');
    const found = await f.updater.check(); assert.equal(found.phase, 'available'); assert.equal(found.latest, '0.12.0');
    assert.equal('url' in found, false); assert.equal('sumsURL' in found, false);
    const done = await f.updater.download(); assert.equal(done.phase, 'ready');
    const file = await f.updater.verifiedFile(); assert.deepEqual(await fs.readFile(file), f.r.payload);
    assert.equal(await fs.readFile(path.join(f.directory, 'settings.json'), 'utf8'), 'profile sentinel');
    assert.equal('file' in f.updater.snapshot(), false); assert.equal((await fs.readdir(path.join(f.directory, 'updates'))).length, 1);
    await fs.writeFile(file, Buffer.alloc(f.r.payload.length)); await assert.rejects(() => f.updater.verifiedFile()); assert.equal(f.updater.state.phase, 'error');
});
test('failed checksum/size downloads leave no executable or partial file', async (t) => {
    for (const bad of [Buffer.from('bad'), Buffer.alloc(1000)]) {
        const f = await fixture(t); await f.updater.check(); f.control.payload = bad;
        assert.equal((await f.updater.download()).phase, 'error'); assert.deepEqual(await fs.readdir(path.join(f.directory, 'updates')), []);
    }
});
test('low disk and checksum disagreement fail before package download', async (t) => {
    const f = await fixture(t); await f.updater.check(); f.control.lowDisk = true;
    assert.equal((await f.updater.download()).phase, 'error'); assert.equal(f.routes.some((url) => url.endsWith('.dmg')), false);
    f.control.lowDisk = false; f.control.manifest = 'a'.repeat(64) + '  ' + f.r.name;
    assert.equal((await f.updater.download()).phase, 'error'); assert.equal(f.routes.some((url) => url.endsWith('.dmg')), false);
});
test('symlink cache is rejected without touching the target or existing files', async (t) => {
    const f = await fixture(t); await fs.mkdir(path.join(f.directory, 'other')); await fs.writeFile(path.join(f.directory, 'other', 'keep'), 'safe');
    await fs.symlink(path.join(f.directory, 'other'), path.join(f.directory, 'updates'), process.platform === 'win32' ? 'junction' : 'dir');
    await f.updater.check(); assert.equal((await f.updater.download()).phase, 'error'); assert.equal(await fs.readFile(path.join(f.directory, 'other', 'keep'), 'utf8'), 'safe');
});
test('cancellation discards partial data and permits retry', async (t) => {
    const f = await fixture(t); await f.updater.check(); const normal = f.updater.transport;
    f.updater.transport = async (url, signal) => url.endsWith('.dmg') ? Readable.from((async function* () { yield f.r.payload.subarray(0, 3); signal.throwIfAborted(); yield f.r.payload.subarray(3); })()) : normal(url, signal);
    f.updater.on('status', (state) => { if (state.phase === 'downloading' && state.received > 0) f.updater.cancel(); });
    assert.equal((await f.updater.download()).phase, 'available'); assert.deepEqual(await fs.readdir(path.join(f.directory, 'updates')), []);
    f.updater.removeAllListeners(); f.updater.transport = normal; assert.equal((await f.updater.download()).phase, 'ready');
});
test('download security marking must succeed before a verified installer becomes available', async (t) => {
    const marked = [];
    const f = await fixture(t, { mark: async (file, url) => { marked.push({ file, url, data: await fs.readFile(file) }); throw Error('Cannot mark downloaded installer.'); } });
    await f.updater.check(); assert.equal((await f.updater.download()).phase, 'error');
    assert.deepEqual(marked[0].data, f.r.payload); assert.ok(marked[0].file.endsWith('.part')); assert.equal(marked[0].url, f.r.root + f.r.name);
    await assert.rejects(() => f.updater.verifiedFile()); assert.deepEqual(await fs.readdir(path.join(f.directory, 'updates')), []);
});
test('OS download markers use fixed commands or Internet-zone metadata without a shell', async () => {
    const calls = [], file = '/tmp/installer with spaces.dmg', url = release().root + release().name;
    await markDownloaded(file, url, { platform: 'darwin', execute: async (...args) => calls.push(args) });
    assert.equal(calls[0][0], '/usr/bin/xattr'); assert.deepEqual(calls[0][1].slice(0, 2), ['-w', 'com.apple.quarantine']);
    assert.match(calls[0][1][2], /^0001;[a-f0-9]+;TONFELD;$/); assert.equal(calls[0][1][3], file); assert.equal(calls[0][2].shell, undefined);
    await markDownloaded(file, url, { platform: 'win32', write: async (...args) => calls.push(args) });
    assert.equal(calls[1][0], file + ':Zone.Identifier'); assert.equal(calls[1][1], '[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=' + url + '\r\n');
});
