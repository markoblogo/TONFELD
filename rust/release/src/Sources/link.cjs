'use strict';
const fs=require('node:fs');
const {signature}=require('./src/main/file_media');
const {fromPlayer,returnPosition}=require('./src/studio/player_link');
async function apply(w,{file,expected,choice,note,external}){
 if(!file||!expected||!choice||!Number.isFinite(choice.cursor)||choice.cursor<0)throw Error('INVALID_LINK');
 function guard(){
  const s=fs.lstatSync(file);
  const [size,ms]=expected.split(':');
  if(!s.isFile()||fs.realpathSync(file)!==file||
      (expected.startsWith('file:')?'file:'+signature(s)!==expected:
       s.size!==Number(size)||s.mtimeMs!==Number(ms)))throw Error('SOURCE_CHANGED');
 }
 if(external){
  if(typeof external.text!=='string'||!external.text||external.text.includes('\0')||
     external.id!==choice.sub?.id||!Number.isSafeInteger(external.id))throw Error('INVALID_SUBTITLE');
  choice.sub={id:external.id,digest:require('node:crypto').createHash('sha256').update(external.text).digest('hex')};
 }
 guard();
 let position;
 const link={file,choice,guard,external,transport:{pause(){},command({valueSec}){position=valueSec}}};
 await fromPlayer(w,link);
 if(note)await w.addNote({text:note,expectedRevision:w.revision});
 return ()=>{position=undefined;returnPosition(w,link);return position};
}
module.exports={apply};
