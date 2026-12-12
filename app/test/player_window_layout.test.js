const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fitToWorkArea } = require('../src/main/player_window_layout');
test('expanded PLAYER fits above the Dock without changing its video area size', () => {
    assert.deepEqual(fitToWorkArea({ x: 620, y: 635, width: 800, height: 566 }, { x: 0, y: 34, width: 1470, height: 922 }), { x: 620, y: 390, width: 800, height: 566 });
});
test('a visible compact PLAYER retains its original geometry', () => {
    const b = { x: 620, y: 635, width: 360, height: 116 };
    assert.deepEqual(fitToWorkArea(b, { x: 0, y: 34, width: 1470, height: 922 }), b);
});
test('left-hand and upper displays keep their own negative coordinate origins', () => {
    assert.deepEqual(fitToWorkArea({ x: -200, y: -900, width: 800, height: 566 }, { x: -1280, y: -800, width: 1280, height: 800 }), { x: -800, y: -800, width: 800, height: 566 });
});
test('a smaller work area can contain the whole window after a display change', () => {
    assert.deepEqual(fitToWorkArea({ x: 620, y: 635, width: 800, height: 566 }, { x: 0, y: 34, width: 640, height: 480 }), { x: 0, y: 34, width: 640, height: 480 });
});
