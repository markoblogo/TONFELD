// UTF-16 offsets also match DOM text node positions. Keep the original text intact.
class Reading {
    constructor(text) {
        this.text=text;
        let offsets=new Uint32Array(4096),count=0;
        for(const m of text.matchAll(/\S+/gu)){
            if(count===offsets.length){
                const larger=new Uint32Array(count*2);
                larger.set(offsets);
                offsets=larger;
            }
            offsets[count++]=m.index;
        }
        this.starts=offsets.subarray(0,count);
        this.count=count;
    }
    at(offset){
        let lo=0,hi=this.count;
        while(lo<hi){
            const mid=(lo+hi)>>>1;
            if(this.starts[mid]<=offset)lo=mid+1;else hi=mid;
        }
        return Math.max(0,lo-1);
    }
    offset(i){return this.starts[i]??this.text.length;}
    slice(i,j){return this.text.slice(this.offset(i),this.offset(j));}
    next(i,mode){
        if(mode<2)return Math.min(this.count,i+mode+1);
        // Long unwrapped paragraphs are split into readable groups.
        let j=i+1;
        while(j<this.count && j<i+10 && this.offset(j+1)-this.offset(i)<=68 && !/[\r\n]/.test(this.slice(j-1,j)))j++;
        return j;
    }
    previous(i,mode){
        if(mode<2)return Math.max(0,i-mode-1);
        let j=Math.max(0,i-1);
        while(j>0 && j>i-10 && this.offset(i)-this.offset(j-1)<=68 && !/[\r\n]/.test(this.slice(j-1,j)))j--;
        return j;
    }
    delay(i,mode,wpm){return 60000*(this.next(i,mode)-i)/wpm;}
}
if(typeof module!=='undefined')module.exports={Reading};
