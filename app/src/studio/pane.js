// A STUDIO renderer in the PLAYER's native window. Its session/preload remain isolated.
const { WebContentsView, screen } = require('electron');
const { EventEmitter } = require('node:events');
class StudioPane extends EventEmitter {
    constructor(host, options, { onPlayer, onStudio }) {
        super(); this.title=options.title||'TONFELD · STUDIO';
        this.minimum=options.minimum||[800,560];
        this.initial=options.initial||[1120,760];
        this.ownerWindow = host; this.onPlayer = onPlayer; this.onStudio = onStudio;
        this.view = new WebContentsView({ webPreferences: options.webPreferences });
        this.webContents = this.view.webContents; this.active = false;
        this.layout = () => { if (!host.isDestroyed() && this.active) { const [width,height]=host.getContentSize(); this.view.setBounds({x:0,y:0,width,height}); } };
        host.contentView.addChildView(this.view); this.view.setVisible(false);
        host.on('resize', this.layout);
        this.webContents.once('destroyed',()=>{host.removeListener('resize',this.layout);this.emit('closed');});
        host.once('closed',()=>{if(!this.isDestroyed())this.webContents.close();});
    }
    loadURL(url) { return this.webContents.loadURL(url); }
    isDestroyed() { return this.webContents.isDestroyed(); }
    show() {
        const host=this.ownerWindow;
        if(this.isDestroyed() || host.isDestroyed())return;
        if(!this.active){
            this.playerBounds=host.getBounds();this.active=true;this.onStudio();
            host.setAlwaysOnTop(false);host.setResizable(true);host.setMaximizable(true);
            const area=screen.getDisplayMatching(host.getBounds()).workArea;
            host.setMinimumSize(Math.min(this.minimum[0],area.width),Math.min(this.minimum[1],area.height));
            const next=this.studioBounds||{x:area.x+Math.round((area.width-Math.min(this.initial[0],area.width))/2),y:area.y+Math.round((area.height-Math.min(this.initial[1],area.height))/2),width:Math.min(this.initial[0],area.width),height:Math.min(this.initial[1],area.height)};
            host.setBounds(require('../main/player_window_layout').fitToWorkArea(next,area));host.setTitle(this.title);
            host.contentView.addChildView(this.view);this.view.setVisible(true);this.layout();
        }
        host.show();this.webContents.focus();this.emit('show');
    }
    hide() {
        const host=this.ownerWindow;
        if(!this.active||host.isDestroyed())return;
        this.studioBounds=host.getBounds();this.active=false;this.view.setVisible(false);
        if(host.isMaximized())host.unmaximize();
        host.setMinimumSize(0,0);host.setResizable(false);host.setMaximizable(false);host.setAlwaysOnTop(true);
        if(this.playerBounds)host.setBounds(this.playerBounds);
        this.onPlayer();host.setTitle('TONFELD');host.webContents?.focus();this.emit('hide');
    }
    focus(){this.webContents.focus();}
    close(){const event={defaultPrevented:false,preventDefault(){this.defaultPrevented=true;}};this.emit('close',event);if(!event.defaultPrevented)this.destroy();}
    destroy(){if(this.isDestroyed())return;this.hide();if(!this.ownerWindow.isDestroyed())this.ownerWindow.contentView.removeChildView(this.view);this.webContents.close();}
}
module.exports={StudioPane};
