const {rates} = require('../renderer/player_input');

function menuItems({playing, muted, gif, speed, frames, video, fullscreen, pip, pinned}, choose) {
    // All labels and actions are local constants, never supplied by a renderer.
    const item = (label, action, accelerator) => ({
        label, click: () => choose(action),
        ...(accelerator ? {accelerator, registerAccelerator:false} : {})
    });
    const sep = () => ({type:'separator'});
    const items = [item(playing ? 'Pause' : 'Play','toggle','Space'), item('Stop','stop','S'), sep(),
        item('Back 5 Seconds','back','Left'), item('Forward 5 Seconds','forward','Right'),
        item('Back 30 Seconds','back30','Shift+Left'), item('Forward 30 Seconds','forward30','Shift+Right'),
        item('Go to Time…','time','G')];
    if (frames) items.push(item('Previous Frame','previousFrame',','),item('Next Frame','nextFrame','.'));
    items.push(sep(), {label:'Speed', submenu:[
        item('Slower','slower','['), item('Faster','faster',']'), item('Normal Speed','normal','\\'), sep(),
        ...rates.map(rate=>({...item(rate+'×','rate:'+rate),type:'radio',checked:rate===speed}))
    ]});
    if (!gif) items.push(item(muted ? 'Unmute' : 'Mute','mute','M'),
        item('Volume Up','louder','Up'),item('Volume Down','quieter','Down'));
    if (video) {
        items.push(sep(), {label:'Picture', submenu:[
            item('Fit','fit'),item('Fill and Crop','fill'),sep(),
            item('Zoom In','zoomIn','='),item('Zoom Out','zoomOut','-'),
            item('Rotate Clockwise','rotate','R'),item('Reset Picture','resetPicture','0')
        ]});
        if (!fullscreen && !pip) items.push({...item('Always on Top','pin'), type:'checkbox', checked:!!pinned});
        if (!fullscreen) items.push(item(pip ? 'Return to Player' : 'Picture in Picture','pip','P'));
        if (!pip) items.push(item(fullscreen ? 'Exit Full Screen' : 'Enter Full Screen','fullscreen','F'));
    }
    return items;
}
module.exports = {menuItems};
