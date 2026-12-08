const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { saveSettingsFile } = require('../src/main/settings_file');

test('settings replacement preserves profile fields and uses private file permissions', (t) => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tonfeld-settings-')); t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const file = path.join(directory, 'settings.json'), settings = { localFolders: ['/external/music'], bridgeAuthToken: 'sentinel', playerScale: 75, checkForUpdates: false };
    saveSettingsFile(file, settings); assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), settings);
    if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.deepEqual(fs.readdirSync(directory), ['settings.json']);
});
test('failed settings writes or replacement retain the previous profile and clean temporary files', (t) => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tonfeld-settings-')); t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const file = path.join(directory, 'settings.json'); fs.writeFileSync(file, '{"previous":true}');
    for (const operation of ['writeFileSync', 'renameSync']) {
        const io = { ...fs, [operation]: (...args) => {
            if (operation === 'writeFileSync') fs.writeFileSync(args[0], '{partial', args[2]);
            throw Error('Simulated disk failure');
        } };
        assert.throws(() => saveSettingsFile(file, { next: true }, io), /disk failure/);
        assert.equal(fs.readFileSync(file, 'utf8'), '{"previous":true}'); assert.deepEqual(fs.readdirSync(directory), ['settings.json']);
    }
});
