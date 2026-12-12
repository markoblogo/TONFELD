// Local bounded load evidence; never persist URLs, paths, command arguments or tokens.
const fs=require('node:fs'),path=require('node:path');
const {saveSettingsFile}=require('./settings_file');
class StartupDiagnostics{
 constructor({directory,version}){this.file=path.join(directory,'startup-diagnostics.json');this.version=version;try{const rows=JSON.parse(fs.readFileSync(this.file,'utf8'));this.rows=Array.isArray(rows)?rows.slice(-39):[];}catch{this.rows=[];}}
 record(event,data={}){
  const row={at:new Date().toISOString(),pid:process.pid,version:this.version,event};
  for(const name of ['errorCode','exitCode','loading','page','reason','service'])if(['string','number','boolean'].includes(typeof data[name]))row[name]=typeof data[name]==='string'?data[name].slice(0,80):data[name];
  this.rows.push(row);this.rows=this.rows.slice(-40);try{saveSettingsFile(this.file,this.rows);}catch{/* Diagnostics must not prevent playback. */}
 }
}
module.exports={StartupDiagnostics};
