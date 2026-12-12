const studioScheme = { scheme: 'tonfeld-studio', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } };
let registered = false;
function markRegistered() { registered = true; }
function registerStandalone(protocol) {
    if (!registered) { protocol.registerSchemesAsPrivileged([studioScheme]); registered = true; }
}
module.exports = { studioScheme, markRegistered, registerStandalone };
