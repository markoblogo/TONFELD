// The range is expressed in fractional percentages. Only the player owns elapsed time.
const PlayerTimeline = (() => {
    function format(seconds) {
        if (!Number.isFinite(seconds) || seconds < 0) return '--:--';
        const n = Math.floor(seconds);
        const pad = x => String(x).padStart(2, '0');
        const hours = Math.floor(n / 3600);
        return (hours ? hours + ':' : '') + pad(Math.floor(n / 60) % 60) + ':' + pad(n % 60);
    }

    function parse(text, current, duration) {
        const match = /^([+-]?)(\d+(?::[0-5]\d){0,2}(?:[.,]\d{1,3})?)$/.exec(text.trim());
        if (!match || !Number.isFinite(duration) || duration <= 0) return null;
        const seconds = match[2].replace(',', '.').split(':').reduce((n, field) => n * 60 + Number(field), 0);
        const target = match[1] ? current + (match[1] === '-' ? -seconds : seconds) : seconds;
        return Number.isFinite(target) && target >= 0 && target <= duration ? target : null;
    }

    function attach(doc, win, seek) {
        const byId = id => doc.getElementById(id);
        const bar = byId('progress-bar'), fill = byId('progress-fill');
        const clock = byId('timer'), end = byId('timer-end'), hint = byId('time-preview');
        const editor = byId('time-input');
        let duration = 0, position = 0, remaining = false, drag = null, cancelled = false;

        function paint(value) {
            const percent = duration ? 100 * value / duration : 0;
            if (!drag) bar.value = percent;
            fill.style.width = percent + '%';
            clock.textContent = format(value);
            end.textContent = !duration ? '--:--' : remaining ? '−' + format(Math.ceil(duration - value)) : format(duration);
            bar.setAttribute('aria-valuetext', format(value) + ' of ' + format(duration || NaN));
        }

        function preview(value) {
            hint.textContent = value == null ? '' : '▸ ' + format(value);
        }

        function closeEditor() {
            editor.hidden = true;
            editor.removeAttribute('aria-invalid');
            clock.hidden = false;
        }

        function cancel() {
            if (drag) cancelled = true;
            drag = null;
            preview(null);
            closeEditor();
            paint(position);
        }

        function update(state) {
            const next = Number.isFinite(state.durationSec) && state.durationSec > 0 ? state.durationSec : 0;
            duration = next;
            position = Number.isFinite(state.positionSec) ? Math.max(0, state.positionSec) : 0;
            if (duration) position = Math.min(duration, position);
            bar.disabled = clock.disabled = end.disabled = !duration;
            if (!duration) cancel();
            else if (!drag) paint(position);
        }

        function begin(event) {
            if (!duration || event.button !== 0 || event.isPrimary === false || drag) return;
            cancelled = false;
            drag = { duration, target: null };
            preview(null);
        }
        function finish() {
            if (!drag) return;
            const target = drag.target;
            drag = null;
            if (target !== null && duration) seek(Math.min(duration, target));
            else paint(position);
        }
        bar.addEventListener('pointerdown', begin);
        bar.addEventListener('mousedown', begin);
        bar.addEventListener('input', () => {
            if (cancelled || !duration) return paint(position);
            const target = Number(bar.value) / 100 * (drag?.duration ?? duration);
            if (drag) drag.target = target;
            else seek(target);
            paint(Math.min(target, duration));
        });
        win.addEventListener('pointerup', finish);
        win.addEventListener('mouseup', finish);
        win.addEventListener('pointercancel', cancel);
        win.addEventListener('blur', cancel);
        bar.addEventListener('pointermove', event => {
            if (!duration || drag || !editor.hidden) return;
            const {left, width} = bar.getBoundingClientRect();
            // The CSS thumb is 4px wide, so its centre travels from 2px to width - 2px.
            const ratio = (event.clientX - left - 2) / Math.max(1, width - 4);
            preview(duration * Math.max(0, Math.min(1, ratio)));
        });
        bar.addEventListener('pointerleave', () => preview(null));
        bar.addEventListener('keydown', event => {
            if (event.key === 'Escape') return cancel();
            if (!duration || drag || event.metaKey || event.ctrlKey || event.altKey) return;
            cancelled = false;
            const step = event.shiftKey ? 30 : 5;
            const delta = {ArrowLeft:-step, ArrowRight:step, ArrowDown:-step, ArrowUp:step}[event.key];
            if (!delta) return;
            event.preventDefault();
            const value = Math.max(0, Math.min(duration, Number(bar.value) / 100 * duration + delta));
            paint(value);
            seek(value);
        });
        end.addEventListener('click', () => {
            remaining = !remaining;
            end.setAttribute('aria-pressed', String(remaining));
            paint(position);
        });
        let restoreFocus = false;
        clock.addEventListener('click', event => {
            restoreFocus = event.detail === 0 && doc.activeElement === clock;
            if (!duration) return;
            preview(null);
            clock.hidden = true;
            editor.hidden = false;
            editor.value = format(position);
            editor.focus();
            editor.select();
        });
        editor.addEventListener('blur', closeEditor);
        editor.addEventListener('input', () => editor.removeAttribute('aria-invalid'));
        editor.addEventListener('keydown', event => {
            if (event.isComposing || !['Escape', 'Enter'].includes(event.key)) return;
            event.preventDefault();
            event.stopPropagation();
            if (event.key === 'Enter') {
                const value = parse(editor.value, position, duration);
                if (value === null) {
                    editor.setAttribute('aria-invalid', 'true');
                    editor.select();
                    return;
                }
                seek(value);
                paint(value);
            }
            closeEditor();
            if (restoreFocus) clock.focus();
        });
        update({});
        return {update, cancel};
    }
    return {attach, format, parse};
})();
if (typeof module !== 'undefined') module.exports = PlayerTimeline;

