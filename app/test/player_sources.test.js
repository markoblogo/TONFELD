const test=require('node:test');
const assert=require('node:assert/strict');
const {parseList,serializeList,streamItem}=require('../src/main/player_sources');
const {FileMedia}=require('../src/main/file_media');
const {sourceMenu}=require('../src/main/player_file_menu');
const paths=['/tmp/01 Кадр #1.mp4','/tmp/é=.wma'];
for(const extension of ['m3u','m3u8','pls']) test(extension+' queue round trip',()=>{
    const file='/tmp/q.'+extension;
    assert.deepEqual(parseList(file,serializeList(file,paths)),paths);
});
test('relative entries, BOM, file URL and PLS order',()=>{
    assert.deepEqual(parseList('/tmp/q.m3u','\uFEFF#EXTM3U\r\n01 Кадр #1.mp4\r\nfile:///tmp/%C3%A9=.wma'),paths);
    assert.deepEqual(parseList('/tmp/q.pls','[playlist]\nFile2=é=.wma\nFile1=01 Кадр #1.mp4'),paths);
});
test('no automatic URLs, nested lists, HLS segments, device protocols or excessive lists',()=>{
    for(const entry of ['https://site/a.mp4','//share/a.mp4','fd://0','next.pls','#EXT-X-TARGETDURATION:1\na.ts','a.mp4\n'.repeat(129),'file:///tmp/%00.mp4'])
        assert.throws(()=>parseList('/tmp/test.m3u8',entry));
    assert.throws(()=>serializeList('q.m3u',['/a\nb.mp4']));
    assert.throws(()=>parseList('q.pls','[playlist]\nFile1=a.mp3\nFile1=b.mp3'));
});
test('network sources are transient and do not expose query strings to transport or Studio',async()=>{
    for(const url of ['file:///tmp/a.mp4','https://user:pass@site/video','http://site/\na','javascript:1','rtsp://site/a']) assert.throws(()=>streamItem(url));
    const m=new FileMedia(),item=streamItem('https://example.org/a?token=private');
    const events=[];
    m.on('audio',v=>events.push(v));
    m.install([item],item);
    assert.equal(m.reference(),null);
    assert.equal(await m.checkCurrent(),true);
    assert.doesNotMatch(JSON.stringify([events,m.player.catalog(),m.player.track(),item]),/private/);
});
test('cancel network confirmation without starting playback',async()=>{
    let played=false;
    const menu=sourceMenu({owner:()=>null,dialog:{showMessageBox:async()=>({response:0})},clipboard:{readText:()=> 'https://example.org/test.mp4'},openStream:()=>{played=true;}});
    await menu[0].click();
    assert.equal(played,false);
});
test('media information distinguishes measured values from unavailable data',()=>{
    const {mediaInfo}=require('../src/main/player_file_menu');
    assert.throws(()=>mediaInfo(null));
    const text=mediaInfo({loaded:true,statistics:()=>({output:'gpu',engine:{
        'video-format':'h264','audio-codec-name':'aac','container-fps':29.97,
        width:1920,height:1080,'frame-drop-count':0,'audio-params/samplerate':48000
    }})});
    for(const s of ['h264','aac','1920 × 1080','29.97 fps','48000 Hz','Dropped frames  ·  0'])assert.ok(text.includes(s));
    assert.doesNotMatch(text,/undefined|null|NaN/);
});
test('menu opens only the confirmed URL and clipboard changes do not redirect playback',async()=>{
    let value='https://example.org/a.m3u8?secret=private',source;
    const menu=sourceMenu({owner:()=>null,dialog:{showMessageBox:async(_,opts)=>{
        assert.doesNotMatch(JSON.stringify(opts),/private/);
        value='https://other.invalid';
        return {response:1};
    }},clipboard:{readText:()=>value},openStream:item=>{source=item;}});
    await menu[0].click();
    assert.equal(source.stream,'https://example.org/a.m3u8?secret=private');
});
