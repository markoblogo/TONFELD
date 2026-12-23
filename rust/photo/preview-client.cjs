const deps=require('module').createRequire(__dirname+'/kit/TONFELD R6-D/MCP/Studio/agent/package.json')
const {Client}=deps('@modelcontextprotocol/sdk/client/index.js')
const {StdioClientTransport}=deps('@modelcontextprotocol/sdk/client/stdio.js')
async function connect(dir){
 const c=new Client({name:'test',version:'1'})
 const home=__dirname+'/'+dir
 await c.connect(new StdioClientTransport({command:__dirname+'/kit/TONFELD R6-D/MCP/studio-mcp',env:{HOME:home,TF_R6B_DATA:home,TF_PHOTO_PREVIEW:'1'}}))
 const tools=(await c.listTools()).tools
 const call=async (args,name='studio_photo')=>{
 const r=await c.callTool({name,arguments:args})
 if(r.isError)throw Error(r.content[0].text)
 return JSON.parse(r.content[0].text)
 }
 const diag=await call({app:'R4-D.1',bridge:'0.2.0-r4d1',schema:'studio-r4d1/1'},'studio_diagnostics')
 if(!diag.connected)throw Error('STALE')
 return {tools,call,close:()=>c.close()}
}
module.exports=connect
