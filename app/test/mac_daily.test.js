const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {extensions, pathsFromArguments} = require('../src/main/file_media');
const {AUDIO_TYPES} = require('../src/main/local_library');

for (const [name, config] of [
    ['public', require('../package.json').build],
    ['preview', require('../studio-preview-builder.json')]
]) {
    test(name + ' Mac declarations match supported file delivery without changing defaults', () => {
        const media = config.fileAssociations.find(a => a.name === 'TONFELD media');
        assert.equal(media.role, 'Viewer');
        assert.equal(media.rank, 'Alternate');
        assert.deepEqual([...media.ext].sort(), [...extensions].sort());
        const files = media.ext.map(ext => path.resolve('Проба 01.' + ext.toUpperCase()));
        assert.deepEqual(pathsFromArguments(files), files);
    });
}

test('library includes all nine direct audio extensions', () => {
    const directAudio = ['mp3','wav','flac','m4a','aac','ogg','opus','aif','aiff'];
    assert.ok(directAudio.every(ext => extensions.includes(ext)));
    assert.deepEqual(directAudio.filter(ext => !AUDIO_TYPES['.' + ext]), []);
});

const fs = require('node:fs');
const {LocalPlayer} = require('../src/main/local_player');
const {LocalCollection} = require('../src/main/local_collection');
const {LibraryAudio} = require('../src/main/library_audio');

test('AIFF uses native playback in the same library queue and rejects changed sources', async t => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'daily-aif-')));
    t.after(() => fs.rmSync(dir, {recursive:true,force:true}));
    const root = path.join(dir,'tracks');
    fs.mkdirSync(root);
    for (const name of ['01.AIF','02.AiFf','03.mp3']) fs.writeFileSync(path.join(root,name),'dummy');
    const library = new LocalCollection({directory:dir,readMetadata:async()=>({metadata:{}})});
    await library.load();
    await library.update({folders:[root]});
    const restored = new LocalCollection({directory:dir});
    await restored.load();
    const player = new LocalPlayer(), sent=[], native=[], errors=[];
    class Engine {
        static available(){return true;}
        constructor(options){this.report=options.report;}
        load(item,cmd){native.push(this); this.cmd=cmd; assert.ok(item.signature);}
        command(cmd){this.last=cmd;}
        close(){this.closed=true;}
    }
    const audio = new LibraryAudio(player,c=>sent.push(c),e=>errors.push(e),Engine);
    player.on('audio',c=>audio.dispatch(c));
    player.setLibrary(restored.snapshot());
    assert.equal(player.availableQueue().length,3);
    assert.equal(sent.at(-1).backend,'mpv');
    assert.equal(native[0].cmd.autoplay,false);
    player.command({cmd:'playPause'});
    assert.equal(native[0].last.action,'play');
    const end = e=>e.report({...e.cmd,positionSec:2,durationSec:2,playing:false,ended:true});
    end(native[0]);
    assert.ok(native[0].closed);
    assert.equal(native[1].cmd.autoplay,true);
    end(native[0]);
    assert.equal(player.index,1);
    end(native[1]);
    assert.ok(native[1].closed);
    assert.equal(player.index,2);
    assert.equal(sent.at(-1).backend,undefined);
    fs.appendFileSync(path.join(root,'01.AIF'),'changed');
    player.select(0);
    assert.equal(errors.length,1);
    assert.equal(native.length,2);
    assert.ok(!JSON.stringify(sent).includes(dir));
});
