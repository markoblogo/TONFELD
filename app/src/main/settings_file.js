const fs = require('node:fs');
const { randomBytes } = require('node:crypto');

// Replacing a complete sibling file avoids truncating the last saved profile
// if serialization, writing or renaming fails. No profile migration is needed.
function saveSettingsFile(file, settings, io = fs) {
    const text = JSON.stringify(settings, null, 2);
    const temporary = file + '.' + randomBytes(6).toString('hex') + '.tmp';
    try {
        io.writeFileSync(temporary, text, { flag: 'wx', mode: 0o600 });
        io.renameSync(temporary, file);
    } finally { if (io.existsSync(temporary)) io.unlinkSync(temporary); }
}
module.exports = { saveSettingsFile };
