'use strict';
const path=require('node:path');
const helper=path.join(__dirname,'..','TONFELD PLAYER R6-D.app','Contents','Helpers','TONFELD Network.app','Contents','MacOS','Network');
const embedded=require('node:fs').existsSync(path.resolve(__dirname,'../TONFELD PLAYER R6-D.app/Contents/Resources/network-embedded'));
const executable=embedded?path.resolve(__dirname,'../TONFELD PLAYER R6-D.app/Contents/MacOS/PLAYER'):helper;
function available(){return require('node:fs').existsSync(executable)}
function start(raw='',spawn=require('node:child_process').spawn){
 let link='';
 if(raw){
  const u=new URL(raw);
  if(u.username||u.password||!(u.protocol==='https:'||u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname))||Buffer.byteLength(u.href)>8192)throw Error('Use HTTPS or a local preview');
  link=u.href;
 }
 const task=spawn(executable,[embedded?'--network-stdin':'--stdin'],{stdio:['pipe','ignore','ignore'],detached:true});
 task.once('error',()=>require('electron').dialog.showErrorBox('TONFELD','Network player unavailable'));
 task.stdin.on('error',()=>{});task.stdin.end(link);task.unref();
}
function menu(wc,launch=start){
 const url=wc?.getURL()||'';
 try{launch(/\.(m3u8|mpd|mp4|webm|mov|mp3|m4a|aac|ogg|wav)([?#]|$)/i.test(url)?url:'')}
 catch{launch()}
}
module.exports={available,start,menu};
