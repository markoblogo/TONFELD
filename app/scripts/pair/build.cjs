'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync: run} = require('node:child_process');
const {root, pkg, pair, output, folder} = require('./layout.cjs');
require('../check-release-version.js');
if (process.platform !== 'darwin' || process.arch !== 'arm64') throw Error('Apple Silicon Mac required');
if (process.argv.slice(2).some(a => !['--dir','--arm64'].includes(a))) throw Error('Unexpected option');
const electronVersion = require('electron/package.json').version;
if (electronVersion !== pkg.devDependencies.electron) throw Error('Run npm ci first');
const source = (...parts) => path.join(root, ...parts);
const copy = (a,b) => run('/usr/bin/ditto', ['--norsrc','--noextattr','--noacl',a,b]);
const lock = require('../../package-lock.json');
function stageRole(tmp, role) {
    const dir = path.join(tmp,role);
    fs.mkdirSync(dir);
    for (const name of ['src','plugins','assets','licenses']) copy(source(name),path.join(dir,name));
    copy(source('paired','common'),dir);
    copy(source('paired',role.toLowerCase()),dir);
    if (role === 'PLAYER') {
        run('/usr/bin/patch',['-s','-p1','-F0','-i',source('paired','player-ui.patch')],{cwd:dir});
    } else {
        const panel = path.join(dir,'panel/index.html');
        fs.writeFileSync(panel,fs.readFileSync(panel,'utf8').replaceAll('@PAIR_VERSION@',pkg.version));
    }
    const {version,description,author,license,dependencies,homepage,os,cpu} = pkg;
    const manifest = {name: role === 'PLAYER' ? pkg.name : 'tonfeld-browser', productName: pair[role].name,
        version,description,author,license,dependencies,homepage,os,cpu,main:'entry.js',pairRole:role,pair};
    fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify(manifest,null,2));
    for (const [key,dep] of Object.entries(lock.packages)) {
        if (!key || dep.dev) continue;
        if (!key.startsWith('node_modules/') || key.includes('..') || dep.link) throw Error('Unexpected dependency '+key);
        if (dep.optional && !fs.existsSync(source(key))) continue;
        copy(source(key),path.join(dir,key));
    }
    return dir;
}
async function assemble(tmp) {
    const {build,Platform,Arch} = require('electron-builder');
    const headers = path.join(process.env.npm_package_config_node_gyp_nodedir ||
        path.resolve(fs.realpathSync(process.execPath),'../..'),'include/node');
    const peer = path.join(tmp,'peer.node'), watch = path.join(tmp,'quit-watch');
    const flags = ['-arch','arm64','-Os'];
    run('clang',[...flags,'-bundle','-undefined','dynamic_lookup','-framework','Security','-framework',
        'CoreFoundation','-I',headers,source('paired/peer.c'),'-o',peer]);
    run('clang',[...flags,'-DTF_PARENT="/Contents/MacOS/'+pair.Browser.name+'"',source('paired/quit-watch.c'),'-o',watch]);
    for (const file of [peer,watch]) run('codesign',['-f','-s','-',file]);
    const bundles = path.join(tmp,'bundles');
    fs.mkdirSync(bundles);
    for (const [role,{id,name}] of Object.entries(pair)) {
        const projectDir = stageRole(tmp,role);
        const dest = path.join(tmp,role+'-build');
        const config = structuredClone(pkg.build);
        delete config.dmg;
        Object.assign(config,{appId:id,productName:name,electronVersion,electronDist:source('node_modules/electron/dist'),
            npmRebuild:false,directories:{output:dest,buildResources:'assets'}});
        config.files.push('*.js','panel/**/*','!**/__pycache__/**','!**/*.orig','!**/*.rej');
        config.mac.target = [{target:'dir',arch:['arm64']}];
        for (const k of ['entitlements','entitlementsInherit']) config.mac[k] = source(config.mac[k]);
        for (const r of config.mac.extraResources) r.from = source(r.from);
        config.mac.extraResources.push({from:peer,to:'peer.node'});
        if (role === 'PLAYER') config.mac.extraResources.push({
            from:source('native/bin/tonfeld-default-player'),to:'native/tonfeld-default-player'
        });
        if (role === 'Browser') {
            delete config.fileAssociations;
            config.extraFiles = [{from:watch,to:'MacOS/quit-watch'}];
        }
        await build({projectDir,targets:Platform.MAC.createTarget(['dir'],Arch.arm64),publish:'never',config});
        fs.renameSync(path.join(dest,'mac-arm64',name+'.app'),path.join(bundles,name+'.app'));
    }
    fs.renameSync(bundles,folder);
}
async function main() {
    fs.mkdirSync(output,{recursive:true});
    if (fs.existsSync(folder)) throw Error('Use an empty TONFELD_PAIR_OUT for a new build');
    const tmp = fs.mkdtempSync(path.join(output,'.pair-'));
    try { await assemble(tmp); } finally { fs.rmSync(tmp,{recursive:true,force:true}); }
    if (!process.argv.includes('--dir')) require('./archive.cjs');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
