'use strict';
process.env.TONFELD_FFMPEG=process.cwd()+'/bin/ffmpeg';process.env.TONFELD_FFPROBE=process.cwd()+'/bin/ffprobe';
const assert=require('node:assert/strict');
const loader=require('node:module'),load=loader._load;
loader._load=function(x,...args){return x==='electron'?{}:load.call(this,x,...args)};
const {podcastStreams}=require(process.cwd()+'/Browser/src/browser/engine');
const audio={codec_type:'audio',codec_name:'mp3'};
const cover={codec_type:'video',codec_name:'mjpeg',disposition:{attached_pic:1}};
const verify=(streams,duration=3,expectedSeconds)=>podcastStreams({streams,format:{duration}},{podcastFormat:'mp3',expectedSeconds});
assert.deepEqual(verify([cover,audio]),[audio]);
for(const streams of [[audio,audio],[cover],[audio,{...cover,disposition:{attached_pic:0}}],[audio,{...cover,codec_name:'h264'}],[]])
    assert.throws(()=>verify(streams),/PODCAST_TRACKS/);
assert.throws(()=>verify([{...audio,codec_name:'aac'}]),/PODCAST_CODEC/);
assert.throws(()=>verify([audio],0),/PODCAST_DURATION/);
assert.throws(()=>verify([audio],3,4),/PODCAST_LENGTH_CHANGED/);
console.log('PASS artwork and eight negative cases');
const aac={...audio,codec_name:'aac'},text={codec_type:'data',codec_name:'bin_data',codec_tag_string:'text'};
const chapterTest=(streams,chapters=[{}],podcastFormat='m4a')=>podcastStreams({streams,chapters,format:{duration:3}},{podcastFormat});
assert.deepEqual(chapterTest([aac,text]),[aac]);
for(const run of [()=>chapterTest([aac,text],[]),()=>chapterTest([aac,text,text]),()=>chapterTest([aac,{...text,codec_tag_string:'other'}]),()=>chapterTest([audio,text],[{}],'mp3'),()=>chapterTest([aac,text,aac])])
    assert.throws(run,/PODCAST_TRACKS/);
console.log('PASS M4A chapters and five rejection cases');
