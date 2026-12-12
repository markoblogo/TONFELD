const fs=require('node:fs/promises'),p=require('node:path'),os=require('node:os'),{spawn}=require('node:child_process'),asar=require('@electron/asar');
(async()=>{
 const root=await fs.mkdtemp(p.join(os.tmpdir(),'tonfeld-denied-runtime-')),bundle=p.resolve(__dirname,'../studio-preview-dist/mac-arm64/TONFELD STUDIO Preview.app'),resources=p.join(bundle,'Contents/Resources'),source=p.join(root,'source');
 asar.extractAll(p.join(resources,'app.asar'),source);const addon=p.join(source,'src/main/native/mpv_addon.node');await fs.unlink(addon);await fs.symlink(p.join(resources,'app.asar.unpacked/src/main/native/mpv_addon.node'),addon);
 const file=p.join(root,'uhd.mp4');await fs.copyFile(p.resolve(__dirname,'../../.tmp/media-hd/uhd.mp4'),file);
 const policy='(version 1) (allow default) (deny file-read* (subpath "/opt/homebrew") (subpath "/usr/local") (literal "/usr/bin/python3") (subpath "/Library/Developer/CommandLineTools"))';await fs.writeFile(p.join(root,'sandbox.sb'),policy);
 const child=spawn('/usr/bin/sandbox-exec',['-f',p.join(root,'sandbox.sb'),p.join(bundle,'Contents/MacOS/TONFELD STUDIO Preview'),p.resolve(__dirname,'probe-bundled-media.js'),source,resources,root,file],{env:{...process.env,ELECTRON_RUN_AS_NODE:'1',NODE_OPTIONS:'',PATH:'/usr/bin:/bin',TONFELD_FFMPEG:'',TONFELD_FFPROBE:'',TONFELD_INSPECTION_PYTHON:''},stdio:'inherit'});
 const timer=setTimeout(()=>child.kill('SIGKILL'),180000);child.on('exit',async code=>{clearTimeout(timer);await fs.copyFile(p.join(root,'qualification.json'),p.resolve(__dirname,'../../.tmp/media-hd/denied-runtime.json')).catch(()=>{});console.log('DENIED_RUNTIME_ROOT',root);process.exitCode=code===0?0:1});
})().catch(error=>{console.error(error);process.exitCode=1});
