const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs/promises');
const { run } = require('../studio-prototype/media');
const { failure } = require('../studio-prototype/session');

const cli = process.env.TONFELD_FRAMEWRIGHT_PROJECT_CLI || path.join(os.homedir(), '.codex/skills/video-production-router/scripts/project.py');
const python = process.env.TONFELD_PYTHON || (process.platform === 'darwin' ? '/usr/bin/python3' : 'python3');
async function framewright(action, project, subject, packet) {
    try { await fs.access(cli); } catch { throw failure('FRAMEWRIGHT_UNAVAILABLE', 'Install/configure the Framewright project library before exchanging a project.'); }
    const helper = path.join(__dirname, 'framewright_bridge.py').replace(/([/\\])app\.asar([/\\])/, '$1app.asar.unpacked$2');
    const args = [helper, cli, action, project];
    if (subject) args.push(subject);
    if (packet) args.push(packet);
    try { return JSON.parse(await run(python, args, { limit: 8 * 1024 * 1024, timeout: 120000 })); }
    catch (error) {
        throw failure(/SOURCE_CHANGED/.test(error.message) ? 'FRAMEWRIGHT_SOURCE_CHANGED' : 'FRAMEWRIGHT_FAILED', error.message);
    }
}
module.exports = { framewright, cli, python };
