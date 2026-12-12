const test = require('node:test');
const assert = require('node:assert/strict');
const { createApi } = require('../src/studio-prototype/api');

test('studio HTTP requires a token, denies browser origins and acknowledges completed commands', async (t) => {
    let completed = false;
    const api = await createApi({ token: 'test-secret', getSession: () => ({
        state: () => ({ revision: 1 }),
        seek: async () => { await new Promise((resolve) => setTimeout(resolve, 10)); completed = true; return { revision: 2 }; }
    }) });
    t.after(() => api.close());
    const url = 'http://127.0.0.1:' + api.port;
    assert.equal((await fetch(url + '/status')).status, 401);
    assert.equal((await fetch(url + '/status', { headers: { Authorization: 'Bearer test-secret', Origin: 'https://hostile.example' } })).status, 403);
    const response = await fetch(url + '/seek', { method: 'POST', headers: { Authorization: 'Bearer test-secret' }, body: '{}' });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).revision, 2);
    assert.equal(completed, true);
    const invalid = await fetch(url + '/seek', { method: 'POST', headers: { Authorization: 'Bearer test-secret' }, body: '[]' });
    assert.equal((await invalid.json()).error, 'INVALID_JSON');
});
