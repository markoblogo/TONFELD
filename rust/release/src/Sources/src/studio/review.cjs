'use strict';
const run=require('./review.node');
const {failure}=require('../studio-prototype/session');
function review(op, payload){
 const result=JSON.parse(run(JSON.stringify({op,...payload})));
 if(result.error)throw failure(result.error);
 return result.value;
}
function versions(record,add,trim=true){
 const rows=record.versions.concat(add);
 const ids=list=>list.map(x=>x.revision);
 record.versions=review('versions',{ids:ids(record.versions),add:ids(add),trim}).map(i=>rows[i]);
}
function session(store,expected,id,arg,root){
 const data=structuredClone(store.data);
 const result=review(arg===undefined?'select':'create',{expected,id,arg,root,
  ids:data.sessions.map(s=>s.id),generation:data.generation,now:new Date().toISOString()});
 if(result.session)data.sessions.push(result.session);
 data.activeId=result.activeId;
 data.generation=result.generation;
 store.save(data);
}
function sources(pair){
 const out={};
 for(const k of ['A','B']){
  const s=pair?.[k];
  out[k]={startSec:s?.startSec,summary:{duration:s?.summary?.duration},revision:s?.revision,pin:s?.pin};
 }
 return out;
}
module.exports={review,versions,session,sources};
