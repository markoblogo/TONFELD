'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {execFileSync: run} = require('node:child_process');
const asar = require('@electron/asar');
const {pkg,pair,folder,output,base} = require('./layout.cjs');
function check(dir, disk=false) {
    const expected = Object.values(pair).map(p=>p.name+'.app');
    if (disk) {
        expected.push('Applications');
        assert.equal(fs.readlinkSync(path.join(dir,'Applications')),'/Applications');
    }
    assert.deepEqual(fs.readdirSync(dir).filter(n=>!n.startsWith('.')).sort(), expected.sort());
    const hashes = {};
    for (const [role,{name,id}] of Object.entries(pair)) {
        const bundle = path.join(dir,name+'.app');
        assert.ok(fs.lstatSync(bundle).isDirectory());
        const contents = path.join(bundle,'Contents');
        const res = path.join(contents,'Resources');
        const read = key => run('plutil',['-extract',key,'raw',path.join(contents,'Info.plist')],{encoding:'utf8'}).trim();
        assert.equal(read('CFBundleIdentifier'),id);
        assert.equal(read('CFBundleShortVersionString'),pkg.version);
        assert.equal(read('CFBundleExecutable'),name);
        assert.ok(read('NSMicrophoneUsageDescription'));
        run('codesign',['--verify','--deep','--strict',bundle]);
        const addon = path.join(res,'app.asar.unpacked/src/main/native/mpv_addon.node');
        const binaries = [path.join(contents,'MacOS',name),path.join(res,'peer.node'),addon];
        if (role==='PLAYER') binaries.push(path.join(res,'native/tonfeld-default-player'));
        if (role==='Browser') binaries.push(path.join(contents,'MacOS/quit-watch'));
        for (const binary of binaries) assert.equal(run('lipo',['-archs',binary],{encoding:'utf8'}).trim(),'arm64');
        const file = path.join(res,'app.asar');
        const get = key => asar.extractFile(file,key).toString();
        const manifest = JSON.parse(get('package.json'));
        assert.equal(manifest.pairRole,role);
        assert.deepEqual(manifest.pair,pair);
        assert.equal(manifest.version,pkg.version);
        assert.equal(manifest.main,'entry.js');
        for (const key of ['entry.js','launch.js','handoff.js',role==='PLAYER'?'receive.js':'browser-host.js']) assert.ok(get(key));
        if (role==='Browser') {
            assert.ok(get('panel/index.html').includes('BROWSER · '+pkg.version));
            for (const key of ['browser-preload.js','panel/browser.mjs','materials.js','host-support.js','src/browser/desktop.js']) assert.ok(get(key));
            assert.ok(!asar.listPackage(file).includes('/receive.js'));
        } else {
            assert.ok(get('src/renderer/index.html').includes('id="peer-browser"'));
            assert.ok(get('src/renderer/library_ui.js').includes("$('peer-browser')"));
            assert.ok(!asar.listPackage(file).includes('/browser-host.js'));
        }
        hashes[role] = run('shasum',['-a','256',file],{encoding:'utf8'}).slice(0,64);
    }
    return hashes;
}
function verify() {
    const hashes = check(folder);
    console.log('Both signed arm64 bundles verified',hashes);
    if (process.argv.includes('--dir')) return;
    const tmp = fs.mkdtempSync(path.join(output,'.verify-'));
    const mount = path.join(tmp,'disk');
    let mounted = false;
    try {
        const zip = path.join(tmp,'zip');
        run('ditto',['-x','-k',base+'.zip',zip]);
        assert.deepEqual(check(zip),hashes);
        console.log('ZIP verified');
        run('hdiutil',['verify','-quiet',base+'.dmg']);
        fs.mkdirSync(mount);
        run('hdiutil',['attach','-quiet','-readonly','-nobrowse','-noautoopen','-mountpoint',mount,base+'.dmg']);
        mounted = true;
        assert.deepEqual(check(mount,true),hashes);
        console.log('DMG verified');
    } finally {
        if (mounted) run('hdiutil',['detach','-quiet',mount]);
        fs.rmSync(tmp,{recursive:true,force:true});
    }
}
module.exports = check;
if (require.main === module) verify();
