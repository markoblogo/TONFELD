const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {Library,destination,stored}=require('../src/browser/library');
const {bookmarks,translation,clip}=require('../src/browser/daily');
test('search engine, single search override and URL precedence',()=>{
    assert.equal(destination('film & фото','kagi'),'https://kagi.com/search?q=film%20%26%20%D1%84%D0%BE%D1%82%D0%BE');
    assert.equal(destination('!g blue sky','kagi'),'https://www.google.com/search?q=blue%20sky');
    assert.equal(destination('!k film'),'https://kagi.com/search?q=film');
    assert.equal(destination('example.org','kagi'),'https://example.org/');
    assert.equal(destination('127.0.0.1:8937/review.html','google'),'http://127.0.0.1:8937/review.html');
    assert.throws(()=>destination('javascript:alert(1)','kagi'));
    assert.equal(destination('film','unknown'),'https://duckduckgo.com/?q=film');
});
test('Netscape and Chrome imports merge, ignore secrets, preserve prior names and survive restart',()=>{
    const file=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'tf412-')),'library.json');
    const l=new Library(file);
    l.star('https://old.org/','Keep');
    l.engine='kagi';l.language='fr';
    const html='<DL><DT><H3>Folder</H3><DL><DT><A HREF="https://old.org/">Change</A><DT><A HREF="https://new.org/?utm_medium=ad">Тест &amp; EN</A><DT><A HREF="javascript:1">Bad</A><DT><A HREF="https://new.org/?token=private">Secret</A></DL></DL>';
    const r=bookmarks(html,l.favorites);
    assert.deepEqual([r.add.length,r.duplicates,r.skipped],[1,1,2]);
    assert.deepEqual(r.add[0],{title:'Тест & EN',url:'https://new.org/'});
    l.favorites.push(...r.add);l.save({tabs:[]});
    const l2=new Library(file);
    assert.equal(l2.favorites[0].title,'Keep');
    assert.equal(l2.engine,'kagi');assert.equal(l2.language,'fr');
    assert.equal(bookmarks(html,l2.favorites).add.length,0);
    const json=JSON.stringify({roots:{bookmark_bar:{children:[{type:'url',name:'A',url:'https://new.org/'},{type:'url',name:'B',url:'https://site.org/'},{type:'url',url:'file:///tmp/x'}]}}});
    const b=bookmarks(json,l2.favorites);
    assert.deepEqual([b.add.length,b.duplicates,b.skipped],[1,1,1]);
    assert.throws(()=>bookmarks('not a file',[]));
    assert.throws(()=>bookmarks('{"roots":1}',[]));
});
test('translation links are opt-in and never stored in history or restore',()=>{
    const page=translation('https://example.org/page?x=1#notes','uk');
    assert.equal(new URL(page).searchParams.get('u'),'https://example.org/page?x=1');
    assert.equal(stored(page),null);
    const link=translation('https://example.org/','ru','a & b');
    assert.equal(new URL(link).searchParams.get('text'),'a & b');
    assert.equal(stored(link),null);
    for(const url of ['http://127.0.0.1:8937/review','https://a.org/login','https://a.org/?token=private','https://x:y@a.org/'])assert.throws(()=>translation(url,'fr'));
});
test('PNG full extent in CSS pixels and bounded memory',()=>{
    assert.deepEqual(clip({width:980.4,height:4271.2},2),{x:0,y:0,width:981,height:4272,scale:0.5});
    for(const h of [0,NaN,500000])assert.throws(()=>clip({width:1000,height:h},2));
});
test('Kagi translation is explicit, never persisted, query ambiguity fails closed',()=>{
    const page=translation('https://example.org/doc?utm_source=abc#top','fr',undefined,'kagi');
    assert.equal(page,'https://translate.kagi.com/fr/example.org/doc');
    assert.equal(stored(page),null);
    const text=translation('https://example.org/doc','uk','a & b','kagi');
    assert.equal(new URL(text).searchParams.get('text'),'a & b');
    assert.equal(stored(text),null);
    assert.throws(()=>translation('https://a.org/path?to=en','uk',undefined,'kagi'));
    assert.throws(()=>translation('https://a.org/path?token=a','ru',undefined,'kagi'));
});
test('translation status uses page body and catches unchanged or wrong script',()=>{
    const {translationIssue}=require('../src/browser/daily');
    const before='A number of domains are maintained for documentation and help purposes.';
    assert.ok(translationIssue(before,before,'fr'));
    assert.ok(translationIssue(before,'هذا النطاق مُخصص للاستخدام في أمثلة التوثيق','ru'));
    assert.equal(translationIssue(before,'Несколько доменов используются для примеров в документации.','ru'),null);
});
test('import action reports number to refresh an already open Favorites drawer',async()=>{
    const {tools}=require('../src/browser/daily-menu');
    const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'tf412-'));
    const file=path.join(tmp,'Bookmarks');
    fs.writeFileSync(file,'<a href="https://example.org/">New</a>');
    const d={library:new Library(path.join(tmp,'saved')),status:()=>({tabs:[]}),shortcut:()=>{}};
    const menu=tools(d,null,{dialog:{showOpenDialog:async()=>({filePaths:[file]}),showMessageBox:async()=>({response:1})}});
    assert.equal(await menu.importFile(),1);
    assert.equal(await menu.importFile(),undefined);
});
test('isolated login runs with normal navigation budget except explicit timeout fixtures',()=>{
    const {navigationLimits,LIMIT}=require('../paired/browser/stability');
    assert.equal(navigationLimits(['--preview-test']).navigation,15000);
    assert.equal(navigationLimits(['--short-navigation-test']),LIMIT);
    assert.equal(navigationLimits(['--preview-test','--short-navigation-test']).navigation,1300);
});
test('Kagi language path and translated content are independent of the toolbar',async()=>{
    const {translatedSample}=require('../src/browser/daily');
    for(const lang of ['en','ru','uk','fr']){
        assert.equal(translation('https://www.iana.org/help/example-domains',lang,undefined,'kagi'),
            'https://translate.kagi.com/'+lang+'/www.iana.org/help/example-domains');
    }
    const url='https://www-iana-org-adblock.kagiproxy.com/help/example-domains';
    assert.equal(stored(url),null);
    const frame={url,executeJavaScript:async()=> 'Примеры доменов'};
    const wc={mainFrame:{frames:[{url:url.replace('.com/','.com.invalid/'),executeJavaScript:()=>assert.fail()}]}};
    assert.equal(await translatedSample(wc,'translate.kagi.com'),'');
    wc.mainFrame.frames.push(frame);
    assert.equal(await translatedSample(wc,'translate.kagi.com'),'Примеры доменов');
});
