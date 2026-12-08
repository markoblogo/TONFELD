const api = window.updatesAPI, $ = (id) => document.getElementById(id);
function render(state) {
    if (!state || state.error) { $('error').textContent = state?.error || 'Update request failed.'; return; }
    $('error').textContent = '';
    $('versions').textContent = 'Installed: ' + state.current + (state.latest ? '  /  Public: ' + state.latest : '');
    $('message').textContent = state.message;
    $('notes').textContent = state.notes || '';
    const busy = ['checking', 'downloading'].includes(state.phase);
    $('check').disabled = busy;
    $('automatic').checked = state.automatic;
    $('download').hidden = !['available', 'error'].includes(state.phase) || !state.name;
    $('cancel').hidden = !busy;
    $('cancel').textContent = state.phase === 'checking' ? 'Cancel check' : 'Cancel download';
    $('install').hidden = state.phase !== 'ready';
    $('install').textContent = state.portable ? 'Show verified AppImage' : 'Open installer';
    $('progress').hidden = state.phase !== 'downloading';
    $('progress').value = state.size ? Math.min(100, (state.received || 0) / state.size * 100) : 0;
}
async function action(name, value) {
    if (name === 'install') $('install').disabled = true;
    try { const result = await api.action(name, value); if (result && !result.error) render({ ...result, automatic: $('automatic').checked }); else render(result); }
    catch { render({ error: 'Could not complete the update action. Retry.' }); }
    finally { if (name === 'install') $('install').disabled = false; }
}
for (const name of ['check', 'download', 'cancel', 'install', 'releases']) $(name).onclick = () => action(name);
$('automatic').onchange = () => action('automatic', $('automatic').checked);
api.onStatus(render); api.action('status').then(render).catch(() => render({ error: 'Could not read update status.' }));
