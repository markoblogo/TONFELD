'use strict';

// Query display identities independently of the optional preview images.
// Never substitute a different display, even if the order changes.
async function displays(capturer,active){
    const query=(width,height)=>capturer.getSources({types:['screen'],thumbnailSize:{width,height}});
    const plain=await query(0,0).catch(()=>[]);
    if(!active())return [];
    const images=await query(480,270).catch(error=>{
        if(!plain.length)throw error;
        return [];
    });
    if(!images.length)return plain;
    return images;
}
module.exports={displays};
