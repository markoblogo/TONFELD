const {app,Menu}=require('electron')
if(!__dirname.endsWith('/menu-test'))throw Error('Use isolated QA copy')
app.commandLine.appendSwitch('host-resolver-rules','MAP * ~NOTFOUND')
app.commandLine.appendSwitch('mute-audio')
const set=Menu.setApplicationMenu.bind(Menu)
const child=require('node:child_process'),spawn=child.spawn
child.spawn=(file,args,opts)=>{
 if(!file.endsWith('Network.app/Contents/MacOS/Network'))return spawn(file,args,opts)
 if(!file.startsWith(__dirname+'/')||args[0]!=='--stdin')throw Error('bad handoff')
 const p=spawn(file,args,opts)
 p.on('spawn',()=>setTimeout(()=>{
   if(p.exitCode!==null)app.exit(3)
   else {console.log('PASS menu launched',p.pid);p.kill('SIGTERM');app.exit(0)}
 },850))
 return p
}
Menu.setApplicationMenu=m=>{
 set(m)
 const item=m?.items.flatMap(t=>t.submenu?.items||[]).find(t=>t.label==='Open Network Stream in PLAYER…')
 if(item?.visible)setImmediate(()=>item.click())
}
setTimeout(()=>app.exit(4),6500)
