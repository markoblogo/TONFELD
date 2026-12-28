'use strict';
// Build the two MCP transports from source, keeping Electron and app modules external.
const fs = require('node:fs');
const path = require('node:path');
const repo = path.resolve(__dirname, '../..');
const app = path.join(repo, 'app');
const agent = path.join(repo, 'agent');
const { build } = require(path.join(agent, 'node_modules/esbuild'));
const out = path.resolve(process.argv[2]);
const schema = require('../r5d2/schema.json');
const description = schema.find(tool => tool.name === 'browser_record_sequence').description;
const replace = (s, from, to) => {
    if (s.split(from).length !== 2) throw Error('Expected exactly one occurrence of ' + from);
    return s.replace(from, () => to);
};
const native = {
    name: 'native-runtime',
    setup(api) {
        api.onLoad({filter: /\/main\/media_runtime\.js$/}, () => ({
            contents: fs.readFileSync(path.join(__dirname,'src/Browser/src/main/media_runtime.js'),'utf8')
                .replace('../../native/runtime/darwin-arm64','../app/native/runtime/darwin-arm64')
        }));
        api.onLoad({filter: /\/agent\/sequence\.js$/}, ({path: file}) => ({
            contents: replace(replace(fs.readFileSync(file,'utf8'),
                'execute(resolve,p,signal)', 'execute(resolve,p,signal,admitted)'),
                'job.timeline=timeline;', 'job.timeline=timeline; admitted?.({jobId,accepted:true});')
        }));
        api.onLoad({filter: /\/agent\/browser\.js$/}, ({path: file}) => {
            let code = fs.readFileSync(file,'utf8').replaceAll("version:require('./package.json').version", "version:"+JSON.stringify(process.env.TF_RC_VERSION||fs.readFileSync(path.join(__dirname,'VERSION'),'utf8').trim()));
            code = replace(code, "const home=path.resolve(__dirname,'../..');", 'const home=process.cwd();');
            code = replace(code,description.split(' With background=')[0],description);
            code = replace(code,'inputSchema:sequence.schema(z)','inputSchema:{...sequence.schema(z),background:z.boolean().optional()}');
            code = replace(code,'const result=await sequence.execute(()=>spaces.engine(p.space),p,signal);',
                'const run=admitted=>sequence.execute(()=>spaces.engine(p.space),p,signal,admitted);' +
                'const result=p.background?await new Promise((resolve,reject)=>run(resolve).then(resolve,reject)):await run();');
            return {contents:code};
        });
    }
};
async function bundle(entry, target, external, plugins=[]) {
    const result = await build({entryPoints:[entry], bundle:true, platform:'node', target:'node22',
        nodePaths:[agent,app].map(d=>path.join(d,'node_modules')), external, plugins, metafile:true, write:false});
    if (process.argv[3]) {
        const inputs = Object.keys(result.metafile.inputs);
        fs.appendFileSync(process.argv[3], JSON.stringify({target,inputs})+'\n');
    }
    let code = result.outputFiles[0].text;
    if (target === 'Browser/agent/browser.cjs') {
        // Preserve the EOF drain window only for orderly Browser shutdown.
        code = replace(code, 'setTimeout(resolve, 2e3).unref())]);\n          if (processToClose.exitCode',
            'setTimeout(resolve, quitting ? 14e3 : 2e3).unref())]);\n          if (processToClose.exitCode');
    }
    fs.writeFileSync(path.join(out,'MCP',target),code);
}
async function main() {
    await bundle(path.join(agent,'browser.js'),'Browser/agent/browser.cjs',['electron','../app/src/browser/*','./browser-service/*'],[native]);
    await bundle(path.join(agent,'browser-service/public-source.js'),'Browser/agent/browser-service/public.cjs',['../../app/src/browser/*']);
    await bundle(path.join(app,'src/browser/post-assets.js'),'Browser/app/src/browser/post-assets.js',['./posts','./policy'],[native]);
    for (const name of ['fw','server']) {
        const target = 'Studio/agent/'+name+'.js';
        await bundle(path.join(__dirname,'src/MCP',target),target,['../app/*','./jobs']);
    }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
