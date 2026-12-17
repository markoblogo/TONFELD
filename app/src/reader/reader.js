'use strict';
const $=id=>document.getElementById(id);
const box=$('box'),page=$('page'),flash=$('flash'),books=$('books'),api=window.reader;
let model,book,at=0,mark=null,fast=false,running=false,timer,deadline,busy=false;
let prefs={font:0,size:20,wpm:350,mode:0};
let start=0,end=0,scrollTimer,ignoreScroll=false;
function status(message=''){
    $('status').hidden=!message;
    $('status').textContent=message;
}
function controls(){
    for(const el of document.querySelectorAll('nav button,nav select,footer button,footer input'))el.disabled=!model||busy;
    books.disabled=busy||!books.length;
    $('choose').disabled=$('refresh').disabled=$('start').disabled=busy;
    $('empty').hidden=!!model;
    $('back').disabled=busy||mark==null||!model;
}
function save(){
    if(!model)return;
    api.save({...prefs,key:book.key,version:book.version,position:model.offset(at),mark});
}
function progress(){
    $('pos').value=at;
    $('pct').textContent=Math.round(100*at/Math.max(1,model.count-1))+'%';
    $('mark').textContent=mark===model.offset(at)?'★':'☆';
    $('back').disabled=busy||mark===null;
    save();
}
function renderPage(align='nearest'){
    // Keep only a window around the cursor in the DOM, including original spaces.
    start=Math.max(0,at-600);
    end=Math.min(model.count,at+1200);
    const focus=document.createElement('mark');
    const unit=model.slice(at,at+1);
    focus.textContent=unit.trimEnd();
    page.replaceChildren(model.slice(start,at),focus,unit.slice(focus.textContent.length)+model.slice(at+1,end));
    ignoreScroll=true;
    focus.scrollIntoView({block:align});
    requestAnimationFrame(()=>requestAnimationFrame(()=>{ignoreScroll=false;}));
}
function draw(align){
    clearTimeout(scrollTimer);
    page.hidden=fast;flash.hidden=!fast;
    box.style.fontFamily=['Georgia,serif','Arial,sans-serif','monospace'][prefs.font];
    page.style.fontSize=prefs.size+'px';
    flash.style.fontSize=(prefs.mode===2?prefs.size:Math.min(prefs.size*1.9,54))+'px';
    $('face').selectedIndex=prefs.font;$('mode').selectedIndex=prefs.mode;
    $('read').className=fast?'':'tf-button-selected';
    $('speed').className=fast?'tf-button-selected':'';
    $('rate').textContent=prefs.wpm+' WPM';
    if(fast){flash.textContent=model.slice(at,model.next(at,prefs.mode)).trim();box.scrollTop=0;}
    else renderPage(align);
    progress();
}
function wordAt(node,offset){
    const range=document.createRange();
    range.setStart(page,0);range.setEnd(node,offset);
    return model.at(model.offset(start)+range.toString().length);
}
function captureScroll(){
    clearTimeout(scrollTimer);
    if(!model||fast||ignoreScroll||!page.firstChild)return;
    const rect=page.getBoundingClientRect();
    const y=box.getBoundingClientRect().top+prefs.size;
    const caret=document.caretPositionFromPoint(rect.left+parseFloat(getComputedStyle(page).paddingLeft)+1,y);
    if(!caret||!page.contains(caret.offsetNode))return;
    at=wordAt(caret.offsetNode,caret.offset);progress();
    if((start>0&&at<start+90)||(end<model.count&&at>end-150))renderPage('start');
    else {
        const top=box.scrollTop;
        const unit=model.slice(at,at+1);
        const focus=page.querySelector('mark');
        focus.textContent=unit.trimEnd();
        page.firstChild.data=model.slice(start,at);
        page.lastChild.data=unit.slice(focus.textContent.length)+model.slice(at+1,end);
        box.scrollTop=top;
    }
}
box.onscroll=()=>{
    if(!fast&&!ignoreScroll&&!busy){
        clearTimeout(scrollTimer);
        scrollTimer=setTimeout(captureScroll,120);
    }
};
page.onclick=e=>{
    if(!model||busy||!window.getSelection().isCollapsed)return;
    const caret=document.caretPositionFromPoint(e.clientX,e.clientY);
    if(caret&&page.contains(caret.offsetNode))jump(wordAt(caret.offsetNode,caret.offset));
};
function stop(){running=false;clearTimeout(timer);$('play').textContent='▶';}
function jump(n){stop();at=Math.min(model.count-1,Math.max(0,n));draw();}
function schedule(){
    const next=model.next(at,prefs.mode);
    deadline+=model.delay(at,prefs.mode,prefs.wpm);
    timer=setTimeout(()=>{
        if(next>=model.count){stop();return;}
        at=next;
        flash.textContent=model.slice(at,model.next(at,prefs.mode)).trim();
        progress();
        deadline=Math.max(deadline,performance.now()-8);
        schedule();
    },Math.max(0,deadline-performance.now()));
}
function toggle(){
    if(running)return stop();
    fast=running=true;draw();$('play').textContent='Ⅱ';deadline=performance.now();schedule();
}
function pace(delta){
    prefs.wpm=Math.max(100,Math.min(1000,prefs.wpm+delta));draw();
    if(running){clearTimeout(timer);deadline=performance.now();schedule();}
}
function changeMode(value){stop();fast=true;prefs.mode=value;draw();}
async function load(refresh,choose=false){
    if(busy)return;
    stop();clearTimeout(scrollTimer);busy=true;controls();status();
    try{
        if(refresh){
            const result=await (choose?api.choose():api.list());
            if(!result)return;
            books.replaceChildren();
            if(result.error)throw Error(result.error);
            prefs=result.prefs;
            $('folder').textContent=result.label||'';
            for(const f of result.files)books.add(new Option(f.name,f.key));
            if(!books.length){
                if(result.label)status('No TXT or Markdown files in this folder.');
                clearBook();return;
            }
            if(result.files.some(f=>f.key===result.last))books.value=result.last;
        }
        const data=await api.read(books.value);
        if(data.error)throw Error(data.error);
        book=data;model=new Reading(data.text);at=model.at(data.position);mark=data.mark;
        $('pos').max=model.count-1;fast=false;draw('center');
        books.title=books.selectedOptions[0].text+' · '+data.encoding;
        if(data.changed)status('File changed. Reading from the beginning.');
        else if(data.encoding!=='UTF-8')status(data.encoding);
    }catch(error){clearBook();status(error.message);}
    finally{busy=false;controls();box.focus();}
}
function clearBook(){
    model=book=null;mark=null;page.replaceChildren();flash.replaceChildren();
    $('pct').textContent='0%';$('pos').value=0;
}
$('choose').onclick=$('start').onclick=()=>load(true,true);
$('refresh').onclick=()=>load(true);
books.onchange=()=>load(false);
$('leave').onclick=()=>{stop();api.close();};
$('read').onclick=()=>{fast=false;jump(at);};
$('speed').onclick=()=>changeMode(prefs.mode);
$('mode').onchange=e=>changeMode(e.target.selectedIndex);
$('face').onchange=e=>{prefs.font=e.target.selectedIndex;draw();};
$('more').onclick=()=>{prefs.size=Math.min(34,prefs.size+2);draw();};
$('less').onclick=()=>{prefs.size=Math.max(14,prefs.size-2);draw();};
$('mark').onclick=()=>{mark=mark===model.offset(at)?null:model.offset(at);progress();};
$('back').onclick=()=>jump(model.at(mark));
$('pos').oninput=e=>jump(+e.target.value);
$('next').onclick=()=>jump(model.next(at,fast?prefs.mode:0));
$('prev').onclick=()=>jump(model.previous(at,fast?prefs.mode:0));
$('play').onclick=toggle;
$('up').onclick=()=>pace(50);$('down').onclick=()=>pace(-50);
document.addEventListener('click',e=>{if(e.target.closest('button'))box.focus();});
document.onkeydown=e=>{
    if(e.ctrlKey||e.altKey||e.metaKey||e.isComposing)return;
    if(e.code==='Escape'){
        if(fast&&model)$('read').click();else $('leave').click();
        return;
    }
    if(!model||busy||e.target.matches('select,input,button'))return;
    const fn={Space:toggle,ArrowUp:()=>pace(50),ArrowDown:()=>pace(-50),
        ArrowLeft:()=>changeMode((prefs.mode+2)%3),ArrowRight:()=>changeMode((prefs.mode+1)%3)}[e.code];
    if(fn){e.preventDefault();if(!e.repeat||e.code!=='Space')fn();}
};
api.onPause(stop);api.onOpen(()=>load(true));api.onError(()=>status('Could not save reading progress.'));
controls();
