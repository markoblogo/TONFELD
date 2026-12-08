// Public stable release download diagnostic. Never opens/runs the installer or touches the owner's profile.
const { AppUpdates } = require('../src/main/app_updates');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
(async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'tonfeld-live-update-'));
    try {
        const fromVersion = process.env.TONFELD_UPDATE_FROM_VERSION || '0.8.0';
        const updater = new AppUpdates({ current: fromVersion, directory, platform: 'darwin', arch: 'arm64' });
        const found = await updater.check(); if (found.phase !== 'available') throw Error(found.message);
        const expected = process.env.TONFELD_EXPECT_UPDATE_VERSION;
        if (expected && found.latest !== expected.replace(/^v/, '')) throw Error('Public feed did not offer the expected release.');
        const done = await updater.download(); if (done.phase !== 'ready') throw Error(done.message);
        const file = await updater.verifiedFile();
        let osDownloadMarker = 'not required';
        if (process.platform === 'darwin') {
            const { promisify } = require('node:util');
            const result = await promisify(require('node:child_process').execFile)('/usr/bin/xattr', ['-p', 'com.apple.quarantine', file]);
            if (!/^0001;[a-f0-9]+;TONFELD;/.test(result.stdout)) throw Error('Missing macOS download marker.');
            osDownloadMarker = 'macOS quarantine verified';
        }
        const report = { checkedAt: new Date().toISOString(), fromVersion, discoveredVersion: found.latest, package: found.name, bytes: found.size, checksumVerified: true, osDownloadMarker, installerExecuted: false, ownerProfileAccessed: false };
        await fs.writeFile(path.join(__dirname, '../update-live-check.json'), JSON.stringify(report, null, 2));
        console.log('UPDATES_LIVE_CHECK PASS: ' + JSON.stringify(report));
    } finally { await fs.rm(directory, { recursive: true, force: true }); }
})().catch((error) => { console.error('UPDATES_LIVE_CHECK UNAVAILABLE: ' + error.message); process.exitCode = 1; });
