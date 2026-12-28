'use strict';
function sheet(createCanvas,state,visual){
    const cols=Math.min(3,visual.selected),width=336,height=222;
    const canvas=createCanvas(cols*width,Math.ceil(visual.selected/cols)*height);
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#14191b';ctx.fillRect(0,0,canvas.width,canvas.height);
    return {
        add(image,sample){
            const i=visual.checked,x=i%cols*width,y=Math.floor(i/cols)*height;
            const scale=Math.min(324/image.width,182/image.height);
            const w=Math.round(scale*image.width),h=Math.round(scale*image.height);
            ctx.drawImage(image,x+(width-w)/2,y+6+(182-h)/2,w,h);
            const ms=Math.round(1000*sample.at*state.plan.den/state.plan.num);
            const stamp=Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0');
            ctx.font='bold 13px monospace';
            ctx.fillStyle=sample.warning?'#ffbf68':'#aafac1';
            ctx.fillText('F'+sample.at+'   '+stamp+'   '+(sample.warning||sample.reasons.join('/')).toUpperCase(),x+8,y+209,318);
        },
        finish(){
            const jpg=canvas.toBuffer('image/jpeg',82);
            return {mime:'image/jpeg',width:canvas.width,height:canvas.height,
                sha256:require('node:crypto').createHash('sha256').update(jpg).digest('hex'),base64:jpg.toString('base64')};
        }
    };
}
module.exports={sheet};
