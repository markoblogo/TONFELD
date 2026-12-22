export const rate = 48000;
const bytes = async (file, at, n) => new DataView(await file.slice(at, at+n).arrayBuffer());
const tag = (v, i) => String.fromCharCode(...new Uint8Array(v.buffer,i,4));
export async function openPCM(file) {
    const header = await bytes(file,0,12);
    if (header.byteLength!==12 || tag(header,0)!=='RIFF' || tag(header,8)!=='WAVE') throw Error('Expected WAV');
    let channels;
    for(let i=12, n=0;i+8<=file.size && n<256;n++){
        const h=await bytes(file,i,24), size=h.getUint32(4,true);
        i+=8;
        if(i+size>file.size) throw Error('Incomplete WAV');
        if(tag(h,0)==='fmt '){
            channels=h.getUint16(10,true);
            if(size<16 || h.getUint16(8,true)!==1 || ![1,2].includes(channels) ||
                h.getUint32(12,true)!==rate || h.getUint16(22,true)!==16 ||
                h.getUint16(20,true)!==channels*2) throw Error('Use 48 kHz PCM16 mono or stereo WAV');
        }
        if(tag(h,0)==='data' && channels && size && size%(channels*2)===0){
            const frames=size/(channels*2);
            const stride=Math.max(256,2**Math.ceil(Math.log2(frames/200000)));
            return {file,channels,frames,offset:i,stride,peaks:new Int16Array(2*Math.ceil(frames/stride)),ready:0};
        }
        i+=size+(size%2);
    }
    throw Error('Missing PCM data');
}
export async function read(src,from,to){
    const offset=src.offset+from*src.channels*2;
    const count=(to-from)*src.channels;
    const pcm=new Int16Array((await bytes(src.file,offset,count*2)).buffer);
    if(pcm.length!==count) throw Error('Source changed');
    return pcm;
}
// Build progressively so an overview never needs to paint every source bucket.
export function overview(src, pixelsPerFrame){
    let level=src;
    while(level.coarse && level.stride*pixelsPerFrame<0.5)level=level.coarse;
    return level;
}
function reduce(level,complete){
    while(level.peaks.length>2048){
        const coarse=level.coarse??={stride:level.stride*2,ready:0,
            peaks:new Int16Array(2*Math.ceil(level.peaks.length/4))};
        while(coarse.ready*2+4<=level.ready){
            const i=coarse.ready*2,p=level.peaks;
            coarse.peaks[coarse.ready++]=Math.min(p[i],p[i+2]);
            coarse.peaks[coarse.ready++]=Math.max(p[i+1],p[i+3]);
        }
        if(complete && coarse.ready*2<level.ready){
            coarse.peaks.set(level.peaks.subarray(level.ready-2),coarse.ready);
            coarse.ready+=2;
        }
        level=coarse;
    }
}
export async function scan(src,progress){
    const {stride,frames,channels,peaks}=src;
    const chunk=Math.max(stride,262144);
    for(let i=0;i<frames;i+=chunk){
        const pcm=await read(src,i,Math.min(frames,i+chunk));
        for(let j=0;j<pcm.length;j+=stride*channels){
            let lo=32767,hi=-32768;
            const limit=Math.min(pcm.length,j+stride*channels);
            for(let k=j;k<limit;k++){lo=Math.min(lo,pcm[k]);hi=Math.max(hi,pcm[k]);}
            peaks[src.ready++]=lo;peaks[src.ready++]=hi;
        }
        reduce(src,src.ready===peaks.length);
        if(progress && !progress(src.ready/peaks.length))return;
    }
}
export function amplitude(c,i){
    const up=c.fadeIn ? Math.min(1,(i+(c.left||0))/c.fadeIn) : 1;
    const down=c.fadeOut ? Math.min(1,(c.end-c.start-1-i+(c.right||0))/c.fadeOut) : 1;
    return c.gain*Math.max(0,Math.min(up,down));
}
export async function mix(clips,sources,from,to){
    const pair=[new Float32Array(to-from),new Float32Array(to-from)];
    for(const c of clips){
        const a=Math.max(from,c.at),b=Math.min(to,c.at+c.end-c.start);
        if(b<=a)continue;
        const src=sources[c.id],pcm=await read(src,c.start+a-c.at,c.start+b-c.at);
        for(let i=0;i<b-a;i++){
            const k=i*src.channels,gain=amplitude(c,a+i-c.at);
            pair[0][i+a-from]+=pcm[k]*gain/32768;
            pair[1][i+a-from]+=pcm[k+src.channels-1]*gain/32768;
        }
    }
    return pair;
}

// Preserve the original gain envelope on both sides of a timeline cut.
export function splitPCM(c,at){
    const offset=at-c.at,cut=c.start+offset;
    if(!Number.isSafeInteger(at)||offset<=0||cut>=c.end)throw Error('INVALID_CUT');
    return [
        {...c,end:cut,right:(c.right||0)+c.end-cut},
        {...c,at,start:cut,left:(c.left||0)+offset}
    ];
}
