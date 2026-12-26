const {spawn}=require('node:child_process'),path=require('node:path'),fs=require('node:fs')
const home=process.env.HOME
if(path.dirname(home)!==__dirname||!path.basename(home).startsWith('session.')||fs.realpathSync('pair')!==__dirname+'/pair')throw Error('QA clone only')
const exe=__dirname+'/pair/TONFELD Browser R6-D.app/Contents/MacOS/Electron'
const child=spawn(exe,['--inspect-brk=127.0.0.1:0','--user-data-dir='+home+'/start','--disable-background-networking','--mute-audio','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],{stdio:['ignore','inherit','pipe']})
let attached=false
const timeout=setTimeout(()=>child.kill('SIGTERM'),16000)
child.on('exit',code=>{clearTimeout(timeout);process.exit(code??2)})
child.stderr.on('data',buf=>{
 const endpoint=buf.toString().match(/ws:\/\/127\.0\.0\.1:\d+\/[\da-f-]+/)
 if(!endpoint||attached)return
 attached=true
 const socket=new WebSocket(endpoint[0]);let n=0,callbacks=new Map()
 const send=(method,params={})=>new Promise(resolve=>{callbacks.set(++n,resolve);socket.send(JSON.stringify({id:n,method,params}))})
 socket.onopen=async()=>{await send('Debugger.enable');await send('Runtime.runIfWaitingForDebugger')}
 socket.onmessage=async({data})=>{
  const msg=JSON.parse(data)
  if(msg.id){callbacks.get(msg.id)?.(msg.result);return}
  if(msg.method!=='Debugger.paused')return
  const frame=msg.params.callFrames[0]
  const res=await send('Debugger.evaluateOnCallFrame',{callFrameId:frame.callFrameId,expression:'require('+JSON.stringify(__dirname+'/harness.cjs')+');true',returnByValue:true})
  if(res?.result?.value!==true){console.error('QA bootstrap failed',res?.exceptionDetails?.exception?.description?.slice(0,200));child.kill();return}
  clearTimeout(timeout);await send('Debugger.resume');socket.close()
 }
})
