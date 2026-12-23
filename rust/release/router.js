'use strict';
const path=require('node:path');
const root=path.resolve(__dirname,'../../../..');
const targets=['TV/youtube.cjs','Sources/src/studio-prototype/photo_render.cjs','Sources','Sources/integrations.cjs','MCP/Browser/agent/browser.cjs'];
const mode=targets.find(name=>path.join(root,name)===process.argv[1]);
require(path.join(root,mode||'Browser'));
