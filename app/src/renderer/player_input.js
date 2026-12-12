// KeyboardEvent.code is the physical key, independent of the current input source.
const PlayerInput = (() => {
    const rates = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];
    const keys = new Map([
        ['Space','toggle'], ['KeyS','stop'], ['KeyM','mute'], ['KeyG','time'], ['KeyF','fullscreen'],
        ['KeyB','bookmark'], ['KeyJ','previousChapter'], ['KeyK','nextChapter'],
        ['KeyP','pip'], ['KeyR','rotate'], ['Digit0','resetPicture'], ['Equal','zoomIn'], ['Minus','zoomOut'],
        ['ArrowLeft','back'], ['ArrowRight','forward'], ['ArrowUp','louder'], ['ArrowDown','quieter'],
        ['Comma','previousFrame'], ['Period','nextFrame'],
        ['BracketLeft','slower'], ['BracketRight','faster'], ['Backslash','normal']
    ]);
    const continuous = new Set(['back','forward','quieter','louder']);
    const modified = e => e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.isComposing;
    function shortcut(e, protectedFocus = false) {
        if (protectedFocus || modified(e) || e.keyCode === 229) return null;
        const action = keys.get(e.code);
        if (!action || (e.repeat && !continuous.has(action))) return null;
        if (e.shiftKey) return ['back','forward'].includes(action) ? action + '30' : null;
        return action;
    }

    // One axis per gesture. Discard momentum after losing focus or changing files.
    class WheelGesture {
        last = -Infinity;
        cancel() { this.blocked = true; }
        read(e) {
            const now = e.timeStamp;
            if (now - this.last > 250) {
                this.x = this.y = 0;
                this.blocked = false;
                this.axis = null;
                this.sent = -Infinity;
            }
            this.last = now;
            if (modified(e) || e.shiftKey) this.cancel();
            if (this.blocked || now - this.sent < 100) return null;
            const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 48 : 1;
            this.x += e.deltaX * unit;
            this.y += e.deltaY * unit;
            if (Math.max(Math.abs(this.x), Math.abs(this.y)) < 40) return null;
            this.axis ||= Math.abs(this.x) > Math.abs(this.y) ? 'x' : 'y';
            if (Math.abs(this[this.axis]) < 40) return null;
            const positive = this[this.axis] > 0;
            this.x = this.y = 0;
            this.sent = now;
            return this.axis === 'x' ? (positive ? 'forward' : 'back') : (positive ? 'quieter' : 'louder');
        }
    }

    function bind(win, doc, { get, perform, popup }) {
        const gesture = new WheelGesture();
        const deck = '#main-content, #bottom-bar, #file-video-panel';
        const protectedArea = 'input, textarea, select, [contenteditable], [role="textbox"], [role="menu"], #plugin-panels';
        const blocked = element => element?.closest(protectedArea);
        win.addEventListener('keydown', e => {
            if (!get() || !doc.hasFocus()) return;
            const target = e.target;
            if (!target?.closest) return;
            const outside = target !== doc.body && !target.closest(deck);
            const action = shortcut(e, outside || blocked(target) || target.closest('button'));
            if (action && perform(action)) e.preventDefault();
        });
        win.addEventListener('wheel', e => {
            if (!get() || !doc.hasFocus() || !e.target?.closest || e.buttons || blocked(doc.activeElement) ||
                !e.target.closest('#main-content,.file-display,#volume-container') ||
                e.target.closest('button,select,input:not([type=range]),[contenteditable]')) return;
            const action = gesture.read(e);
            if (action && perform(action)) e.preventDefault();
        }, {passive:false});
        win.addEventListener('contextmenu', e => {
            if (!get() || !e.target?.closest || e.defaultPrevented || e.shiftKey || !e.target.closest(deck) ||
                e.target.closest('select,textarea,input:not([type=range]),[contenteditable]')) return;
            e.preventDefault();
            gesture.cancel();
            popup();
        });
        win.addEventListener('blur', () => gesture.cancel());
        return gesture;
    }
    return { rates, shortcut, WheelGesture, bind };
})();
if (typeof module !== 'undefined') module.exports = PlayerInput;
