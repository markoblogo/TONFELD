'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {hls,request}=require('../src/browser/streams');
const {describe}=require('../src/browser/discovery');
test('HLS variant preserves resolution, separate audio language and relative URL',()=>{
    const [v]=hls('#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",LANGUAGE="uk",URI="ua.m3u8"\n#EXT-X-STREAM-INF:BANDWIDTH=400,RESOLUTION=480x270,AUDIO="a"\nv.m3u8');
    assert.deepEqual(v,{label:'HLS · 480x270 uk',lists:['v.m3u8','ua.m3u8']});
});
test('VOD keeps initialization order and rejects unknown boundaries and encryption',()=>{
    assert.deepEqual(hls('#EXTM3U\n#EXT-X-MAP:URI="init"\nseg\n#EXT-X-ENDLIST')[0].tracks,[['init','seg']]);
    for(const s of ['KEY:METHOD=AES-128','SESSION-KEY:METHOD=SAMPLE-AES','BYTERANGE:30','DISCONTINUITY','PART:URI="xx"'])
        assert.throws(()=>hls('#EXTM3U\n#EXT-X-'+s+'\nseg\n#EXT-X-ENDLIST'));
    assert.throws(()=>hls('#EXTM3U\nseg'));
});
test('network labels omit signed links and fragments',()=>{
    assert.equal(describe('https://example.org/a.m4s','video/mp4'),undefined);
    assert.equal(describe('https://example.org/a?token=test','video/mp4',1048576).label,'video/mp4 · 1.00 MB');
    assert.equal(describe('https://example.org/playlist','application/dash+xml').manifest,true);
});
test('playlist fetch keeps local origin, private page and URL guards',async()=>{
    for(const url of ['file:///tmp/x','http://127.0.0.1:8001/x','https://example.org/'])
        await assert.rejects(request({origins:['http://127.0.0.1:8000']},url),/DENIED|NOT_ALLOWED/);
    await assert.rejects(request({blocked:true},'https://example.org/'),/PRIVATE_PAGE/);
});
