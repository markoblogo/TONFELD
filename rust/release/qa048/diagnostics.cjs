'use strict'
const {spawn} = require('node:child_process')
const {createInterface} = require('node:readline')
const {once} = require('node:events')
const path = require('node:path')
const root = process.argv[2]
const release=JSON.parse(require('node:fs').readFileSync(path.join(root,'build.json'),'utf8'))
const browserPin={app:release.browserMcp?.app??release.version,build:String(release.browserMcp?.build??release.build),bridge:'browser-bridge/2',schema:'browser-r5d2/2'}
const pin = {app:'R4-D.1',bridge:'0.2.0-r4d1',schema:'studio-r4d1/1'}
async function probe(role, count) {
  const started = Date.now()
  let stage = 'spawn', timeout = false
  const p = spawn(path.join(root,'MCP',role+'-mcp'),[],{stdio:['pipe','pipe','ignore']})
  const done = once(p,'close').catch(()=>[-1])
  const timer = setTimeout(()=>{timeout=true; p.kill('SIGKILL')},9000)
  const lines = createInterface({input:p.stdout})[Symbol.asyncIterator]()
  p.stdin.on('error',()=>{})
  let seq=0
  async function rpc(method,params,notify=false) {
    stage = params.name || method
    const id = notify ? undefined : ++seq
    p.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')
    if (notify) return
    for (;;) {
      const row = await lines.next()
      if (row.done) throw Error('EOF')
      const msg=JSON.parse(row.value)
      if (msg.id===undefined) continue
      if (msg.id!==id || !msg.result || msg.result.isError) throw Error('RPC')
      return msg.result
    }
  }
  let code='PASS'
  try {
    await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'TF-Check',version:'1'}})
    await rpc('notifications/initialized',{},true)
    const {tools}=await rpc('tools/list',{})
    if (tools.length!==count || new Set(tools.map(t=>t.name)).size!==count) throw Error('SCHEMA')
    const browser=role==='browser'
    if(browser) {
      const probe=await rpc('tools/call',{name:'browser_diagnostics',arguments:browserPin})
      const info=JSON.parse(probe.content[0].text)
      if(info.code!=='OK'||info.connected!==true||info.compatible!==true||info.microphone!==false||
         info.verifiedWorkerTools!==11||info.tools!==count||
         Object.entries(browserPin).some(([k,v])=>info.actual?.[k]!==v)) throw Error('STATE')
    }
    const result=await rpc('tools/call',browser ? {name:'browser_space',arguments:{action:'list'}} : {name:'studio_diagnostics',arguments:pin})
    const data=JSON.parse(result.content[0].text)
    if (browser ? !Array.isArray(data)||data.length : data.connected!==true||data.compatible!==true||data.microphone!==false) throw Error('STATE')
    stage='shutdown'
  } catch(e) { code=['EOF','RPC','SCHEMA','STATE'].includes(e.message)?e.message:'INVALID_RESPONSE' }
  finally {
    p.stdin.end()
    const [exit]=await done
    clearTimeout(timer)
    if(timeout) code='TIMEOUT'
    else if(exit!==0 && code==='PASS') code='EXIT'
    if(code!=='PASS') process.exitCode=1
    console.log(JSON.stringify({role,code,stage,expectedTools:count,ms:Date.now()-started}))
  }
}
async function main(){
  const {version,build}=require(path.join(root,'build.json'))
  if(version!==require('node:fs').readFileSync(path.join(__dirname,'../VERSION'),'utf8').trim()||
     String(build)!==require('node:fs').readFileSync(path.join(__dirname,'../BUILD'),'utf8').trim()) throw Error('BUILD')
  console.log(JSON.stringify({version,build,browserHandshake:browserPin,studioHandshake:pin}))
  await probe('browser',12)
  await probe('studio',20)
}
main().catch(()=>{console.error('Diagnostic failed. Check build and MCP launchers.'); process.exitCode=1})
