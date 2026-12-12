const test = require('node:test');
const assert = require('node:assert/strict');
const { shortcut, WheelGesture } = require('../src/renderer/player_input');
const { menuItems } = require('../src/main/player_menu');

test('physical shortcuts ignore EN, Ukrainian and Russian glyphs', () => {
    for (const [code, keys, action] of [
        ['KeyM', 'mьь', 'mute'], ['KeyF', 'fаа', 'fullscreen'], ['KeyG', 'gпп', 'time'],
        ['KeyS', 'sіы', 'stop'], ['Comma', ',бб', 'previousFrame'], ['Period', '.юю', 'nextFrame'],
        ['BracketLeft', '[хх', 'slower'], ['BracketRight', ']їъ', 'faster']
    ]) for (const key of keys) assert.equal(shortcut({code, key}), action);
    assert.equal(shortcut({code:'KeyA',key:'m'}),null);
});
test('leave composition, controls, modifiers and toggle repeats alone', () => {
    for (const prop of ['ctrlKey','metaKey','altKey','isComposing','defaultPrevented','shiftKey'])
        assert.equal(shortcut({code:'KeyS',[prop]:true}),null);
    assert.equal(shortcut({code:'Space',repeat:true}),null);
    assert.equal(shortcut({code:'ArrowRight',shiftKey:true,repeat:true}),'forward30');
    for (const code of ['Space','KeyM','ArrowUp','ArrowLeft']) assert.equal(shortcut({code},true),null);
});
test('gesture dead zone, dominant axis, bursts, cancellation and natural wheel units', () => {
    const g = new WheelGesture();
    const move = (deltaX,deltaY,timeStamp,more={}) => g.read({deltaX,deltaY,timeStamp,deltaMode:0,...more});
    assert.equal(move(4,3,0),null);
    assert.equal(move(49,4,10),'forward');
    assert.equal(move(1,80,40),null);
    assert.equal(move(220,0,50),null);
    assert.equal(move(0,0,110),null);
    assert.equal(move(-60,0,180),'back');
    assert.equal(move(0,-3,510,{deltaMode:1}),'louder');
    assert.equal(move(0,100,680,{ctrlKey:true}),null);
    assert.equal(move(0,100,900),null);
    assert.equal(move(0,100,1200),'quieter');
    g.cancel();
    assert.equal(move(0,100,1320),null);
    assert.equal(move(0,100,1680),'quieter');
});
test('context menu respects media capabilities and binds speed and seek actions', () => {
    const chosen=[];
    const menu=opts=>menuItems(opts,a=>chosen.push(a));
    const audio=menu({speed:1});
    assert.ok(!audio.some(i=>i.label?.includes('Frame')||i.label?.includes('Full Screen')));
    const video=menu({frames:true,video:true,gif:true,playing:true,fullscreen:true,speed:1.5});
    assert.ok(!video.some(i=>i.label==='Mute'));
    video.find(i=>i.label==='Next Frame').click();
    const speeds=video.find(i=>i.label==='Speed').submenu;
    assert.deepEqual(speeds.filter(i=>i.checked).map(i=>i.label),['1.5×']);
    speeds.at(-1).click();
    assert.deepEqual(chosen,['nextFrame','rate:4']);
});


const {LocalControls} = require('../src/main/local_controls');
const {LocalPlayer} = require('../src/main/local_player');
test('seek bursts accumulate, clamp, and never leak to a new selection', () => {
    const p = new LocalPlayer(), controls = new LocalControls(), events = [];
    p.setLibrary({tracks:[{id:'a',durationSec:45},{id:'b',durationSec:12}]});
    p.on('audio', c => {if(c.action==='seek')events.push(c.positionSec);});
    const send = seconds => controls.dispatch(p,{action:'jump',seconds,revision:p.revision,id:p.current.id});
    send(5);send(5);send(30);send(30);send(-5);
    assert.deepEqual(events,[5,10,40,45,40]);
    p.select(1,false);send(5);send(-30);
    assert.deepEqual(events.slice(-2),[5,0]);
    assert.equal(send(3),null);
});
test('gain and speed steps respect bounds and do not unmute', () => {
    const p = new LocalPlayer({volume:0.98}), controls = new LocalControls();
    p.setLibrary({tracks:[{id:'clip',durationSec:45}]});
    const send = (action,direction)=>controls.dispatch(p,{action,direction,revision:p.revision,id:p.current.id});
    send('mute');
    assert.equal(send('gain',1).volume,1);
    assert.equal(send('gain',-1).volume,.95);
    assert.equal(controls.muted,true);
    for(let i=0;i<15;i++)send('rateStep',1);
    assert.equal(controls.speed,4);
    for(let i=0;i<15;i++)send('rateStep',-1);
    assert.equal(controls.speed,.25);
    for(const action of ['gain','rateStep'])assert.equal(send(action,2),null);
});

test('return to LOCAL releases the mode selector, but retains text focus', () => {
    const vm = require('node:vm');
    const fs = require('node:fs');
    const listeners = {};
    const nodes = new Map();
    const doc = {
        body:{classList:{toggle(){}}}, addEventListener(){},
        getElementById(id) {
            if (!nodes.has(id)) nodes.set(id, {id,add(){},setAttribute(){},blur(){doc.activeElement=doc.body;}});
            return nodes.get(id);
        }
    };
    const api = {
        onSourceChange(fn){listeners.change=fn;},
        onLocalMenu(){}, onLocalAudioCommand(){}, onDirectMediaCommand(){}
    };
    vm.runInNewContext(fs.readFileSync(require.resolve('../src/renderer/local_controls'),'utf8'),{
        document:doc,window:{electronAPI:api,addEventListener(){}},
        Option:class {}, PlayerInput:require('../src/renderer/player_input')
    });
    const picker=doc.getElementById('source-select'), search=doc.getElementById('library-search');
    doc.activeElement=picker;
    listeners.change('local');
    assert.equal(doc.activeElement,doc.body);
    doc.activeElement=search;
    listeners.change('local');
    assert.equal(doc.activeElement,search);
});

test('only active local playback consumes keyboard commands, never a focused widget', () => {
    const events = {}, calls = [];
    let active = true;
    const doc={body:{closest:()=>null},hasFocus:()=>true};
    const win={addEventListener:(name,fn)=>{events[name]=fn;}};
    require('../src/renderer/player_input').bind(win,doc,{
        get:()=>active,perform:action=>calls.push(action),popup:()=>calls.push('popup')
    });
    const fire=target=>events.keydown({target,code:'Space',preventDefault:()=>calls.push('handled')});
    for(const tag of ['button','input','textarea','select','[contenteditable]']){
        fire({closest:sel=>sel.includes('#main-content')||sel.includes(tag)});
    }
    active=false;fire(doc.body);
    assert.deepEqual(calls,[]);
    active=true;fire(doc.body);
    assert.deepEqual(calls,['toggle','handled']);
});
