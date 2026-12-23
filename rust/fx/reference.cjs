// Local WebGL2 control. Never inject into a remote site.
const {app,BrowserWindow}=require('electron');
const {pathToFileURL}=require('node:url');
app.setActivationPolicy('prohibited');
async function run(){
 const v=document.querySelector('video');
 v.muted=true;v.pause();
 await new Promise((ok,fail)=>{v.onseeked=ok;v.onerror=fail;v.currentTime=5/30});
 const c=document.createElement('canvas');
 c.width=v.videoWidth;c.height=v.videoHeight;
 const g=c.getContext('webgl2',{antialias:false});
 if(!g)throw Error('WebGL2 unavailable');
 const p=g.createProgram();
 function add(type,src){
   const s=g.createShader(type);
   g.shaderSource(s,'#version 300 es\n'+src);g.compileShader(s);
   if(!g.getShaderParameter(s,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(s));
   g.attachShader(p,s);
 }
 add(g.VERTEX_SHADER,'void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}');
 add(g.FRAGMENT_SHADER,`precision highp float; precision highp int;
 uniform sampler2D tex; uniform int mask; out vec4 color;
 float hash(uint x){x^=x>>16;x*=0x7feb352du;x^=x>>15;return float(x&65535u)/65535.-.5;}
 void main(){
 vec2 size=vec2(textureSize(tex,0)),p=gl_FragCoord.xy,uv=p/size;
 vec3 c=texture(tex,uv).rgb;
 if((mask&1)!=0){
 float tear=1.-smoothstep(0.,.023,abs(fract(uv.y-5./240.+.12)-.5));
 uint l=uint(uv.y*540.)+4055u;
 vec2 at=uv+vec2((hash(l)*(.65+14.*tear)+sin(uv.y*17.+.5))/1080.,0.);
 vec3 y=texture(tex,at).rgb;
 vec3 chroma=mix(y,texture(tex,at-vec2(1./410.,0.)).rgb,.68);
 c=chroma+dot(y-chroma,vec3(.299,.587,.114))+hash(l*2111u+uint(p.x))*(.045+.17*tear);
 }
 if((mask&2)!=0){
 vec2 r=uv*2.-1.;
 c*=(1.-.12*dot(r,r))*((int(p.y)&1)!=0?1.07:.79);
 c*=1.+.065*cos(p.x*2.094395+vec3(0.,2.094395,4.18879));
 }
 color=vec4(c,1.);
 }`);
 g.linkProgram(p);if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p));
 g.useProgram(p);
 g.bindTexture(g.TEXTURE_2D,g.createTexture());
 for(const key of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T])g.texParameteri(g.TEXTURE_2D,key,g.CLAMP_TO_EDGE);
 g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR);
 g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,v);
 const results=[];
 for(const m of [0,1,2,3]){
   g.uniform1i(g.getUniformLocation(p,'mask'),m);
   const data=new Uint8Array(64*64*4);
   const draw=()=>{g.drawArrays(g.TRIANGLES,0,3);g.readPixels(c.width/2,c.height/2,64,64,g.RGBA,g.UNSIGNED_BYTE,data)};
   draw();const start=performance.now();for(let i=0;i<5;i++)draw();
   results.push({m,wallWithReadback:(performance.now()-start)/5,sum:data.reduce((a,b)=>a+b)});
 }
 if(g.getError()||new Set(results.map(r=>r.sum)).size!==4)throw Error('Invalid output');
 return [c.width,c.height,results];
}
app.whenReady().then(async()=>{
 setTimeout(()=>app.exit(2),6500);
 try{
 const w=new BrowserWindow({show:false,webPreferences:{partition:'fx-qa',sandbox:true,backgroundThrottling:false}});
 w.webContents.setAudioMuted(true);
 await w.loadURL(pathToFileURL(process.argv[2]).href);
 console.log(JSON.stringify(await w.webContents.executeJavaScript('('+run.toString()+')()')));
 app.exit(0);
 }catch(e){console.error(e.message);app.exit(1)}
});
