const {ipcRenderer}=require('electron');
// Media visibility is independent of the stricter credential grant rules.
const mediaBlocked=()=>!!document.activeElement?.matches('input[type=password],input[autocomplete~="one-time-code" i],input[autocomplete~="new-password" i],input[name="otp" i]');

// Isolated desktop preload only. No page-facing IPC.
if(process.isMainFrame&&process.argv.includes('--tonfeld-desktop-media')){
    let target,control;
    const hide=()=>{control?.remove();control=null;target=null;};
    addEventListener('pointermove',e=>{
        if(!e.isTrusted||e.target===control)return;
        const n=e.target;
        if(!(n instanceof HTMLMediaElement||n instanceof HTMLImageElement)||mediaBlocked())return hide();
        if(target===n&&control?.isConnected)return;
        hide();
        const r=n.getBoundingClientRect();
        if(r.width<120||r.height<30)return;
        target=n;
        control=document.createElement('span');
        control.title='Download media';
        control.textContent='↓';
        control.style.cssText='all:initial;position:fixed;z-index:2147483647;cursor:pointer;background:linear-gradient(#424742,#202320);color:#e2eee5;border:1px solid #78847b;border-radius:4px;text-align:center;font: bold 16px/24px system-ui;width:25px;top:'+Math.max(3,r.top+3)+'px;left:'+Math.min(innerWidth-30,r.right-32)+'px';
        control.addEventListener('click',event=>{
            if(!event.isTrusted||!n.isConnected||target!==n||event.target!==control)return;
            const rect=n.getBoundingClientRect();
            if(Math.abs(event.clientX-Math.min(innerWidth-30,rect.right-32)-13)>14||
                Math.abs(event.clientY-Math.max(3,rect.top+3)-13)>14)return;
            event.preventDefault();event.stopPropagation();
            ipcRenderer.send('tf:save-media',n.currentSrc||n.src,location.href);hide();
        });
        document.documentElement.append(control);
    },true);
    addEventListener('scroll',hide,true);addEventListener('resize',hide);
    addEventListener('blur',hide);
}
