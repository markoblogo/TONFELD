'use strict';
// Resolve the same module graph at package time instead of over the custom
// protocol on every cold launch. Keep the original modules for offline tools.
const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('../../agent/node_modules/esbuild');
const dir = path.resolve(process.argv[2]);
const html = path.join(dir,'index.html');
const page = fs.readFileSync(html,'utf8');
const tags = /<script type="module" src="([a-z_]+\.mjs)"><\/script>/g;
const entries = Array.from(page.matchAll(tags), m=>m[1]);
if(entries.join(',') !== 'video_editor.mjs,audio_editor.mjs,renderer.mjs,photo_editor.mjs')
    throw Error('Review STUDIO entry order');
const code = entries.map(file=>"import './"+file+"';").join('\n');
const result = buildSync({
    stdin:{contents:code,resolveDir:dir,sourcefile:'studio-entry.mjs'},
    bundle:true,format:'esm',platform:'browser',target:'es2022',
    minifyWhitespace:true,legalComments:'inline',write:false,
    absWorkingDir:dir,
    external:['./mediabunny.mjs']
});
if(result.outputFiles.length!==1)throw Error('Unexpected STUDIO output');
fs.writeFileSync(path.join(dir,'renderer.mjs'),result.outputFiles[0].contents);
fs.writeFileSync(html,page.replace(tags,(_,file)=>file==='renderer.mjs'?_:''));
