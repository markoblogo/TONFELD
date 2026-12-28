'use strict';
// Run with Node against the assembled candidate directory. No network or user profile.
const assert=require('node:assert/strict');
const path=require('node:path');
const root=path.resolve(process.argv[2]);
const moduleLoader=require('node:module'),load=moduleLoader._load;
process.env.TONFELD_FFMPEG=path.join(root,'bin','ffmpeg');
process.env.TONFELD_FFPROBE=path.join(root,'bin','ffprobe');
moduleLoader._load=function(name,...args){
    return name==='electron'?{}:load.call(this,name,...args);
};
const {Desktop}=require(path.join(root,'Browser/src/browser/desktop'));
const {episode,verifyPost,maveTrack}=require(path.join(root,'Browser/src/browser/posts'));
moduleLoader._load=load;
const id='TS3Ovvk3VAA',url='https://music.youtube.com/podcast/'+id;
const watch='https://www.youtube.com/watch?v='+id;
const item=episode(url+'/?list=different&si=ignore');
assert.deepEqual(item,{id,site:'YouTube',url:watch});
for(const invalid of [watch,url+'0',url+'/more',url.replace('https','http'),url.replace('music.','evil@music.'),
    url.replace('.com/','.com.evil/'),url.replace('/podcast/','/playlist/'),url.replace('.com/','.com:444/')])
    assert.equal(episode(invalid),null);
for(const data of [{id:'different'},{has_drm:true},{is_live:true},{availability:'private'}])
    assert.throws(()=>verifyPost(item,{id,webpage_url:watch,...data}));
const calls=[];
const client={publicSession:{},start(...args){calls.push(args);return {jobId:'test'}}};
const send=args=>Desktop.prototype.command.call(client,{action:'save-link',url,...args});
(async()=>{
    assert.deepEqual(await send({}),{episode:id,provider:'YouTube',formats:['m4a','mp3']});
    await assert.rejects(send({format:'wav'}),/INVALID_AUDIO_FORMAT/);
    await assert.rejects(send({url:watch,format:'mp3'}),/INVALID_AUDIO_FORMAT/);
    await assert.rejects(send({url:'https://music.youtube.com/playlist?list=x'}),/EPISODE_REQUIRED/);
    assert.equal(calls.length,0);
    for(const format of ['mp3','m4a']){
        await send({url:url+'?list=other',format});
        const args=calls.at(-1);
        assert.equal(args[3],watch);
        assert.deepEqual(args[7],{podcastFormat:format});
    }
    await send({url:watch});
    const card='https://podcast.ru/e/abc';
    assert.equal((await send({url:card})).provider,'Podcast.ru');
    const page=(slug,trackUrl)=>'window.__URQL_DATA__ = '+JSON.stringify({a:{data:JSON.stringify({episode:{episode:{slug,trackUrl}}})}})+';';
    const track='https://api.mave.digital/storage/podcasts/'+'a'.repeat(36)+'/episodes/'+'b'.repeat(36)+'.mp3';
    assert.equal(maveTrack(page('abc',track),'abc'),track.replace('api.','cdn.'));
    assert.throws(()=>maveTrack(page('xyz',track),'abc'),/EPISODE_UNAVAILABLE/);
    assert.throws(()=>maveTrack(page('abc',track.replace('api.mave.digital','localhost')),'abc'),/UNSUPPORTED_PODCAST_HOST/);
    assert.equal(calls.length,3);
    assert.equal(calls[2][1],'post');
    assert.equal(calls[2][7],undefined);
    console.log('PASS episode routing, format choice, single ID, access checks and ordinary video');
})().catch(e=>{console.error(e);process.exitCode=1});
