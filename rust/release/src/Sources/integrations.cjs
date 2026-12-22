'use strict';
// Dedicated helper. Never use the installed profile or the production ports in QA.
const {app}=require('electron');
const path=require('node:path');
const qa=process.env.TF_R3K_QA==='1';
app.setPath('userData',path.join(app.getPath('appData'),qa?'TONFELD R6-A.2 QA':'TONFELD R6-A.2 Preview','Integrations'));
process.env.INTEGRATION_HOST='127.0.0.1';
process.env.LOCAL_TRUST='false';
if(qa){
 for(const key of Object.keys(process.env))if(key.startsWith('LASTFM_'))delete process.env[key];
 process.env.INTEGRATION_PORT='39882';
 process.env.BRIDGE_TOKEN=require('node:crypto').randomBytes(32).toString('hex');
 process.env.INTEGRATION_TOKEN=require('node:crypto').randomBytes(32).toString('hex');
}
app.dock?.hide();
require('./src/main/linked-main');
