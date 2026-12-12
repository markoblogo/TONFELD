const test = require('node:test');
const assert = require('node:assert/strict');
const { attach, format, parse } = require('../src/renderer/player_timeline');

function fixture() {
    const sent = [], nodes = {};
    function node(id) {
        return nodes[id] ||= {
            style: {}, hidden: true, addEventListener(name, fn) { this['on'+name] = fn; },
            setAttribute(key,v){ this[key]=v; }, removeAttribute(key){delete this[key];},
            focus(){}, select(){}, getBoundingClientRect: () => ({width: 200,left:0})
        };
    }
    const bar = node('progress-bar'), win = node('window');
    const t = attach({getElementById:node},win,x=>sent.push(x));
    t.update({durationSec:16,positionSec:0});
    const input = value => {bar.value=value;bar.oninput();};
    return {bar,win,t,sent,input,node};
}

test('quick drag commits only the final 75% even inside 100 ms', () => {
    const {bar,win,t,sent,input,node} = fixture();
    bar.onmousedown({button:0});input(25);input(75);
    t.update({durationSec:16,positionSec:1});
    assert.equal(node('timer').textContent,'00:12');
    assert.deepEqual(sent,[]);
    win.onpointerup();win.onmouseup();
    assert.deepEqual(sent,[12]);
});
test('fractional positions, hover and hour boundaries',()=>{
    const {bar,t,sent,input,node} = fixture();
    t.update({durationSec:7200,positionSec:3599});
    assert.equal(node('timer').textContent,'59:59');
    bar.onpointermove({clientX:100});
    assert.equal(node('time-preview').textContent,'▸ 1:00:00');
    assert.deepEqual(sent,[]);
    input(50.125);assert.equal(sent[0],3609);
    assert.equal(format(7200),'2:00:00');
    node('timer-end').onclick();
    assert.equal(node('timer-end').textContent,'−1:00:01');
    t.update({durationSec:7200,positionSec:sent[0]});
    assert.equal(node('timer-end').textContent,'−59:51');
});
test('switching media, lost focus and cancellation invalidate the gesture',()=>{
    for(const action of ['switch','onblur','onpointercancel']){
        const {bar,win,t,sent,input} = fixture();
        bar.onpointerdown({button:0});input(25);
        if(action==='switch'){t.update({});t.update({durationSec:25,positionSec:0});}
        else win[action]();
        input(75);win.onmouseup();assert.deepEqual(sent,[]);
        bar.onpointerdown({button:0});input(50);win.onmouseup();
        assert.equal(sent.length,1);
    }
});
test('time input accepts bounded absolute and relative times with fractions',()=>{
    for(const [text,expected] of [['1:02:03.5',3723.5],['90:00',5400],['+10',30],['-5,25',14.75],['0',0],['2:00:00',7200]]){
        assert.equal(parse(text,20,7200),expected);
    }
    for(const invalid of ['','1:60','1:99:20','-21','2:00:01','NaN','1.0001','1e3','1::3']){
        assert.equal(parse(invalid,20,7200),null);
    }
    assert.equal(parse('0',0,Infinity),null);
});
test('live sources cannot seek',()=>{
    const {t,bar,input,sent}=fixture();
    t.update({durationSec:Infinity,positionSec:10});input(50);
    assert.equal(bar.disabled,true);assert.deepEqual(sent,[]);
});

