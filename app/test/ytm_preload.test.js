const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const { EventEmitter } = require('node:events');
function fixture({ buttons = [], metadata = null, title = 'YouTube Music' } = {}) {
    const ipc = new EventEmitter(), sent = [], events = {};
    ipc.send = (_name, value) => sent.push(value);
    const root = { querySelector: () => null, querySelectorAll: () => buttons };
    const context = vm.createContext({ require: () => ({ ipcRenderer: ipc }), navigator: { mediaSession: { metadata } },
        document: { title, querySelectorAll: () => [], querySelector: (selector) => selector === '[aria-label="PLAYBACK_CONTROLS"]' ? root : null },
        window: { addEventListener: (name, callback) => { events[name] = callback; } }, setInterval: () => 1, clearInterval() {} });
    vm.runInContext(fs.readFileSync(require.resolve('../src/main/ytm_preload'), 'utf8'), context);
    return { ipc, sent, events };
}
function button(label, disabled = false) { return { disabled, clicks: 0, textContent: '', getClientRects: () => [{}], getAttribute: (name) => name === 'aria-label' ? label : null, click() { this.clicks++; } }; }
test('modern Russian Next/Prev use scoped accessible transport controls without a legacy player bar', () => {
    const next = button('Далее'), prev = button('Назад'); const f = fixture({ buttons: [next, prev] });
    f.ipc.emit('ytm-internal-command', {}, { cmd: 'next' }); f.ipc.emit('ytm-internal-command', {}, { cmd: 'prev' });
    assert.equal(next.clicks, 1); assert.equal(prev.clicks, 1); assert.equal(f.sent.length, 0);
});
test('disabled Next is not clicked and missing/disabled controls produce an actionable notice', () => {
    const next = button('Next', true); const f = fixture({ buttons: [next] });
    f.ipc.emit('ytm-internal-command', {}, { cmd: 'next' });
    assert.equal(next.clicks, 0); assert.equal(f.sent.at(-1).type, 'notice');
});
test('Media Session metadata is forwarded without relying on legacy DOM classes', () => {
    const f = fixture({ metadata: { title: 'Modern track', artist: 'Modern artist', album: 'Modern album' } }); f.events.DOMContentLoaded();
    assert.equal(f.sent[0].title, 'Modern track'); assert.equal(f.sent[0].artist, 'Modern artist'); assert.equal(f.sent[0].album, 'Modern album');
});
test('the document track title is a fallback and a bare home-page title is not a track', () => {
    const f = fixture({ title: 'Track fixture | YouTube Music' }); f.events.DOMContentLoaded(); assert.equal(f.sent[0].title, 'Track fixture');
    const empty = fixture(); empty.events.DOMContentLoaded(); assert.equal(empty.sent.length, 0);
});
