// Build-time runtime is for development; a packaged app uses its own Resources/media.
const fs=require('node:fs'),path=require('node:path');
const candidates=[process.resourcesPath&&path.join(process.resourcesPath,'media'),path.resolve(__dirname,'../../native/runtime/darwin-arm64')].filter(Boolean);
const runtime=candidates.find(p=>fs.existsSync(path.join(p,'manifest.json')))||null;
function mediaTool(name,override){
 if(override)return override;
 if(runtime){const file=path.join(runtime,'bin',name);if(!fs.existsSync(file))throw Error('Incomplete bundled media runtime: '+name);return file;}
 if(__dirname.includes('app.asar'))throw Error('Bundled media runtime missing');
 return process.platform==='darwin'?'/opt/homebrew/bin/'+name:name;
}
function contactSheets(){
 const file=process.resourcesPath&&path.join(process.resourcesPath,'native/tonfeld-contact-sheets');
 const dev=path.resolve(__dirname,'../../native/bin/tonfeld-contact-sheets');
 return file&&fs.existsSync(file)?file:fs.existsSync(dev)?dev:null;
}
module.exports={runtime,mediaTool,contactSheets};
