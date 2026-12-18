'use strict';
const fs=require('node:fs/promises');
const {engines}=require('./library');
const {translatedSample,translationIssue,translation,languages,bookmarks,readFile,screenshot}=require('./daily');
const {check}=require('./policy');

const errors={
    PRIVATE_PAGE:'Unavailable on local, private or sign-in pages.',
    IMPORT_LIMIT:'Choose a UTF-8 file up to 4 MiB. Maximum 5,000 favorites.',
    INVALID_BOOKMARKS:'Choose a bookmarks HTML export or Chrome Bookmarks JSON.',
    SELECTION_LIMIT:'Select up to 1,500 characters.',
    ADDRESS_TOO_LONG:'Address too long to translate.',
    PAGE_BUSY:'Close DevTools before capturing this page.',
    PAGE_TOO_LARGE:'Page too large. Capture up to 24 MP and 32,000 pixels high.',
    PAGE_CHANGED:'The page changed. Try again.',
    INVALID_SCREENSHOT:'Could not capture the full page.',
    EEXIST:'Choose a new file name. The existing file is unchanged.',
    TAB_LIMIT:'Close a tab first.',PAGE_UNAVAILABLE:'Could not open the translation service.'
};
function commit(d,fields){
    const lib=d.library,old={};
    for(const k of Object.keys(fields))old[k]=lib[k];
    Object.assign(lib,fields);
    try{lib.save(d.status());}catch(e){Object.assign(lib,old);throw e;}
}
function tools(d,t,ui=require('electron')){
    const lib=d.library,notify=notice=>d.shortcut({notice});
    const url=t?.wc.getURL(),doc=t?.documentId;
    const valid=()=>!!t&&d.visible&&!d.covered&&!d.stopping&&!d.closing&&d.tabs.get(t.id)===t&&
        d.selected===t.id&&!t.wc.isDestroyed()&&!t.blocked&&!t.loginBlocked&&!t.wc.isLoadingMainFrame()&&
        t.documentId===doc&&t.wc.getURL()===url;
    const lang=Object.hasOwn(languages,lib.language)?lib.language:'en';
    const run=fn=>async()=>{
        if(d.pageToolBusy)return notify('Finish the current action first.');
        d.pageToolBusy=true;
        try{return await fn();}catch(e){notify(errors[e.code]||errors[e.message]||'Action failed. Check the file or page.');}
        finally{d.pageToolBusy=false;}
    };
    async function confirm(message,detail,label){
        const {response}=await ui.dialog.showMessageBox(d.host,{message,detail,buttons:['Cancel',label],cancelId:0,defaultId:0});
        return response===1;
    }
    const translate=selection=>run(async()=>{
        check(valid(),'PAGE_CHANGED');
        const address=translation(url,lang,selection);
        const source=new URL(address).searchParams.get('u');
        const offerKagi=!source||!new URL(source).search;
        const detail=source?
            'The selected service receives this address. Only share public pages.\n\n'+source+
                (offerKagi?'':'\n\nKagi is unavailable for links with query parameters.'):
            'The selected service receives the selected text ('+selection.length+' characters).';
        const {response}=await ui.dialog.showMessageBox(d.host,{message:'Translate to '+languages[lang]+'?',detail,
            buttons:offerKagi?['Cancel','Google Translate','Kagi Translate']:['Cancel','Google Translate'],cancelId:0,defaultId:0});
        if(response!==1&&!(response===2&&offerKagi))return;
        check(valid(),'PAGE_CHANGED');
        const before=source?await translatedSample(t.wc):'';
        check(valid(),'PAGE_CHANGED');
        const tab=await d.open(response===2?translation(url,lang,selection,'kagi'):address);
        d.persist();d.shortcut({action:'select',tab});
        const dest=d.tabs.get(tab);
        if(!dest||dest.wc.isDestroyed())return;
        const host=new URL(dest.wc.getURL()).hostname;
        if(host==='consent.google.com')return notify('Google needs your consent. Review the options in this tab.');
        if(!source||!(host.endsWith('.translate.goog')||host==='translate.kagi.com'))return;
        const docId=dest.documentId;
        const current=()=>!d.closing&&d.selected===tab&&d.tabs.get(tab)===dest&&
            dest.documentId===docId&&!dest.blocked&&!dest.loginBlocked&&!dest.wc.isDestroyed();
        const inspect=async remaining=>{
            if(!current())return;
            let after='';
            try{after=await translatedSample(dest.wc,host);}catch{} // Frame can be replaced during translation.
            if(!current())return;
            const issue=translationIssue(before,after,lang);
            if(!issue)return;
            if(remaining)setTimeout(()=>inspect(remaining-1),1800).unref();
            else notify(issue);
        };
        setTimeout(()=>inspect(2),2500).unref();
    });
    const capture=run(async()=>{
        check(valid(),'PAGE_CHANGED');
        const pick=await ui.dialog.showSaveDialog(d.host,{title:'Save Full Page',defaultPath:new URL(url).hostname+'-'+Date.now()+'.png',
            filters:[{name:'PNG image',extensions:['png']}]});
        if(pick.canceled)return;
        check(valid(),'PAGE_CHANGED');
        notify('Capturing page…');
        const png=await screenshot(t.wc,valid);
        await fs.writeFile(pick.filePath,png,{flag:'wx',mode:0o600});
        notify('Full page saved · '+png.readUInt32BE(16)+' × '+png.readUInt32BE(20));
    });
    const importFile=run(async()=>{
        const pick=await ui.dialog.showOpenDialog(d.host,{title:'Import Bookmarks',properties:['openFile'],
            message:'Choose a bookmark export (.html) or a Chrome Bookmarks file. Folders merge into Favorites.'});
        if(pick.canceled)return;
        const text=await readFile(pick.filePaths[0]);
        const r=bookmarks(text,lib.favorites);
        const summary=r.duplicates+(r.duplicates===1?' duplicate · ':' duplicates · ')+r.skipped+' skipped';
        if(!r.add.length)return notify('No new bookmarks · '+summary);
        if(!await confirm('Add '+r.add.length+(r.add.length===1?' bookmark':' bookmarks')+' to Favorites?',summary+'\nOnly HTTPS bookmarks are imported. Existing names stay unchanged.','Import'))return;
        const added=bookmarks(text,lib.favorites).add;
        commit(d,{favorites:lib.favorites.concat(added)});
        notify('Added '+added.length+(added.length===1?' bookmark':' bookmarks')+' · '+summary);
        return added.length;
    });
    const providers=Object.entries(engines).map(([id,[label,,bang]])=>({
        label:label+'   !'+bang,type:'radio',checked:lib.engine===id,
        click:run(async()=>{commit(d,{engine:id});notify('Search · '+label);})
    }));
    const menu=[
        {label:'Search Engine',submenu:providers},
        {label:'Open Kagi',click:run(async()=>{const tab=await d.open('https://kagi.com/');d.persist();d.shortcut({action:'select',tab});})},
        {type:'separator'},
        {label:'Translate Page to '+languages[lang]+'…',enabled:valid()&&url.startsWith('https:'),click:translate()},
        {label:'Translation Language',submenu:Object.entries(languages).map(([id,label])=>({
            label,type:'radio',checked:lang===id,click:run(async()=>{commit(d,{language:id});notify('Translate · '+label);})
        }))},
        {type:'separator'},
        {label:'Save Full Page as PNG…',enabled:valid(),click:capture},
        {label:'Import Bookmarks…',click:importFile}
    ];
    return {menu,translate,capture,importFile,providers,lang};
}
module.exports={tools,commit};
