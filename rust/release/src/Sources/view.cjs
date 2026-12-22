'use strict';
// Capture only the active STUDIO view. Never fall back to desktop capture.
async function snapshot(c){
 const pane=c.window,host=pane.ownerWindow,wc=pane.webContents;
 const check=async()=>{
  if(host.isDestroyed()||!host.isFocused()||!host.isVisible()||host.isMinimized()||!pane.active||
     !pane.view.getVisible()||wc.isDestroyed()||!await wc.executeJavaScript('document.visibilityState==="visible"'))
   throw Error('RESELECT_STUDIO');
 };
 await check();
 const image=await wc.capturePage();
 await check();
 if(image.isEmpty())throw Error('RESELECT_STUDIO');
 return image.toPNG();
}
module.exports={snapshot};
