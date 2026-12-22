// One-sided amplitude spectrum. Combine channel power, not samples, for anti-phase material.
const rate=48000;
const db=power=>10*Math.log10(Math.max(1e-14,power));
function fft(re,im){
    const n=re.length;
    for(let i=1,j=0;i<n;i++){
        let bit=n>>1;
        while(j&bit){j^=bit;bit>>=1;}
        j|=bit;
        if(i<j)[re[i],re[j]]=[re[j],re[i]];
    }
    for(let width=2;width<=n;width*=2){
        const half=width/2,step=-2*Math.PI/width;
        for(let k=0;k<half;k++){
            const cos=Math.cos(k*step),sin=Math.sin(k*step);
            for(let a=k;a<n;a+=width){
                const b=a+half,r=re[b]*cos-im[b]*sin,i=re[b]*sin+im[b]*cos;
                re[b]=re[a]-r;im[b]=im[a]-i;re[a]+=r;im[a]+=i;
            }
        }
    }
}
export function spectrum(pair,n=4096){
    const length=pair[0].length;
    if(![1024,4096,8192].includes(n)||length<64||length>rate*30)throw Error('Select 64 samples to 30 seconds');
    const size=Math.min(n,length);
    const win=Float64Array.from({length:size},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/size));
    const re=new Float64Array(n),im=new Float64Array(n),avg=new Float64Array(n/2+1);
    const columns=[],count=Math.min(480,1+Math.ceil((length-size)/(n/2)));
    for(let col=0;col<count;col++){
        const start=Math.round(col*(length-size)/Math.max(1,count-1));
        const power=new Float32Array(avg.length);
        for(const channel of pair){
            re.fill(0);im.fill(0);
            for(let i=0;i<size;i++)re[i]=channel[start+i]*win[i];
            fft(re,im);
            for(let k=0;k<power.length;k++){
                const mul=(k===0||k===n/2?2:4)/size;
                power[k]+=(re[k]**2+im[k]**2)*mul*mul/pair.length;
            }
        }
        for(let k=0;k<power.length;k++)avg[k]+=power[k]/count;
        columns.push(power);
    }
    let peak=1;
    for(let k=2;k<avg.length;k++)if(avg[k]>avg[peak])peak=k;
    const y=db(avg[peak]),l=db(avg[peak-1]),r=db(avg[peak+1]||0);
    const offset=(peak>1 && peak<n/2 && 2*y>l+r) ? 0.5*(r-l)/(2*y-l-r) : 0;
    return {avg,columns,n,hz:y< -120?null:(peak+offset)*rate/n,level:y+.25*(r-l)*offset};
}
export function plot(canvas,data,start,end,mode){
    const g=canvas.getContext('2d'),{n,avg,columns}=data;
    const w=920,h=328;
    canvas.width=w+80;canvas.height=h+56;
    g.fillStyle='#101615';g.fillRect(0,0,canvas.width,canvas.height);
    g.font='14px monospace';g.translate(62,16);
    const freq=t=>20*1200**t;
    const bin=t=>Math.max(1,Math.round(freq(t)*n/rate));
    function maximum(arr,a,b){
        let max=0;for(let i=a;i<=b;i++)max=Math.max(max,arr[i]);
        return db(max);
    }
    if(mode==='map'){
        for(let j=0;j<h;j++){
            const a=bin(j/h),b=bin((j+1)/h);
            for(let i=0;i<columns.length;i++){
                const v=Math.max(0,Math.min(1,(maximum(columns[i],a,b)+96)/96));
                g.fillStyle='hsl('+(244-204*v)+' 78% '+(6+69*v)+'%)';
                g.fillRect(i*w/columns.length,h-1-j,Math.ceil(w/columns.length)+1,1);
            }
        }
    }else{
        g.fillStyle='#94e8b3';
        for(let i=0;i<w;i++){
            const v=maximum(avg,bin(i/w),bin((i+1)/w));
            g.fillRect(i,h,1,-h*Math.max(0,Math.min(1,1+v/96)));
        }
    }
    g.fillStyle='#c9d6d3';
    for(let i=0;i<=6;i++){
        const t=i/6;
        g.fillStyle='#ffffff25';g.fillRect(t*w,0,1,h);g.fillRect(0,h-t*h,w,1);
        g.fillStyle='#c9d6d3';g.textAlign='right';
        g.fillText(mode==='map'?Math.round(freq(t)):String(-96+16*i),-7,h-t*h+4);
        g.textAlign=i===0?'left':i===6?'right':'center';
        g.fillText(mode==='map'?((start+(end-start)*t)/rate).toFixed(3)+'s':Math.round(freq(t))+' Hz',w*t,h+26);
    }
    canvas.onpointermove=e=>{
        const rect=canvas.getBoundingClientRect();
        const t=Math.max(0,Math.min(1,((e.clientX-rect.left)*canvas.width/rect.width-62)/w));
        const y=Math.max(0,Math.min(1,1-((e.clientY-rect.top)*canvas.height/rect.height-16)/h));
        const k=bin(mode==='map'?y:t);
        const arr=mode==='map'?columns[Math.round(t*(columns.length-1))]:avg;
        canvas.title=(k*rate/n).toFixed(1)+' Hz · '+db(arr[k]).toFixed(1)+' dBFS';
    };
}
