process.on('uncaughtException',e=>{console.error(e.stack);process.exit(2)})
const {app,Menu}=require('electron'),path=require('path')
const root=path.join(__dirname,'pair')
if(!process.env.TF047I_CHECK||!process.env.CFFIXED_USER_HOME.includes('/qa.'))throw Error('Isolation required')
app.setPath('appData',process.env.CFFIXED_USER_HOME)
app.commandLine.appendSwitch('host-resolver-rules','MAP * ~NOTFOUND')
app.commandLine.appendSwitch('mute-audio')
const set=Menu.setApplicationMenu.bind(Menu),mod=require(root+'/Browser/network.cjs')
const real=mod.menu
mod.menu=()=>real({getURL:()=>process.env.SAMPLE})
const child=require('node:child_process'),spawn=child.spawn
child.spawn=(file,args,opts)=>{
 const p=spawn(file,args,opts)
 if(file.endsWith('MacOS/PLAYER')){
  if(args.join(' ')!=='--network-stdin')throw Error('Unexpected argv')
  p.ref();p.on('exit',code=>{console.log('FORWARD',code);app.exit(code??1)})
 }
 return p
}
Menu.setApplicationMenu=m=>{
 set(m)
 const item=m?.items.flatMap(t=>t.submenu?.items||[]).find(t=>t.label==='Open Network Stream in PLAYER…')
 if(item?.visible)setTimeout(()=>item.click(),450)
}
setTimeout(()=>app.exit(9),5500)
