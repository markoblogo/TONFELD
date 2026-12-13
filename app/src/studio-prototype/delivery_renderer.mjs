export function createDeliveryUI({act,status,getState,show,decorate}) {
    const el=id=>document.getElementById('delivery-'+id);
    const video=document.getElementById('preview');
    let key='',track;
    const run=(action,data={})=>act('delivery-'+action,{...data,sessionId:key,expectedRevision:getState().revision});
    el('choose').onclick=()=>run('choose');
    el('go').onclick=()=>run('url',{url:el('url').value.trim()});
    el('url').onkeydown=event=>{if(event.key==='Enter')el('go').click();};
    el('text').onclick=async()=>{if(await run('text'))status('Publication text saved.');};
    function row(parent,label,icon,action,available){
        const line=document.createElement('div'),button=document.createElement('button');
        const info=document.createElement('span');
        line.className='delivery-row';
        decorate(button,icon,action);
        button.append(label);
        if(!available){
            button.dataset.missing='true';
            button.title=info.textContent='Not provided';
        }
        line.append(button,info);
        el(parent).append(line);
        return {line,button,info};
    }
    function attachment(role,file,index){
        const label=({video:'Video',cover:'Cover',subtitles:'Subtitles',copy:'Text'})[role]||'Extra';
        const {line,button,info}=row('files',label,'download','Download '+label.toLowerCase(),file);
        if(!file)return;
        button.onclick=async()=>{if(await run('save',{index}))status(file.name+' saved and verified.');};
        info.textContent=info.title=file.name;
        const size=document.createElement('small'),finder=document.createElement('button');
        const n=file.bytes;
        size.textContent=!n?'':n>=1e6?(n/1e6).toFixed(2)+' MB':n>=1000?Math.round(n/1000)+' KB':n+' B';
        decorate(finder,'folder','Show '+file.name+' in Finder');
        finder.onclick=()=>run('reveal',{index});
        line.append(size,finder);
    }
    function publication(field,count){
        const label='Copy '+field.replaceAll('_',' ');
        const {button,info}=row('copy',label,'copy',label,count);
        if(!count)return;
        info.textContent=count+' chars';
        let timer;
        button.onclick=async()=>{
            if(!await run('copy',{field}))return;
            clearTimeout(timer);
            info.textContent='✓ Copied';
            info.classList.add('done');
            status(label.slice(5)+' copied.');
            timer=setTimeout(()=>{info.classList.remove('done');info.textContent=count+' chars';},2000);
        };
    }
    function reset(){
        if(track) {
            track.mode='hidden';
            for(const cue of Array.from(track.cues||[]))track.removeCue(cue);
            track.mode='disabled';
        }
        el('cc').setAttribute('aria-pressed','false');
    }
    const seconds=s=>s.split(':').reduce((n,v)=>60*n+Number(v.replace(',','.')),0);
    el('cc').onclick=async()=>{
        if(track?.mode==='showing'){reset();return;}
        const id=key;
        const text=await run('captions',{index:Number(el('cc').dataset.index)});
        if(!text || id!==key)return;
        track??=video.addTextTrack('subtitles','FW');
        reset();track.mode='hidden';
        const times=/^((?:\d+:)?\d\d:\d\d[.,]\d{3})\s+-->\s+((?:\d+:)?\d\d:\d\d[.,]\d{3})/;
        for(const block of text.replace(/\r/g,'').split(/\n\s*\n/)){
            const lines=block.split('\n'),i=lines.findIndex(l=>times.test(l));
            if(i<0)continue;
            const [,a,b]=times.exec(lines[i]);
            if(seconds(a)<seconds(b))track.addCue(new VTTCue(seconds(a),seconds(b),lines.slice(i+1).join('\n')));
        }
        if(!track.cues.length){reset();status('No readable subtitle cues.',true);return;}
        track.mode='showing';el('cc').setAttribute('aria-pressed','true');
        status('Subtitles enabled for playback.');
    };
    return (state,busy)=>{
        const d=state.delivery;
        const next=d?state.sessionId:'';
        if(key!==next){
            reset();key=next;
            el('exchange').open=!d;
            if(d){
                show();
                el('title').textContent=[d.title,d.revision,d.state==='unverified'?'Local page · unverified':d.state].filter(Boolean).join(' · ');
                const platform=d.files[d.selected].platform;
                el('variant').replaceChildren();el('files').replaceChildren();el('copy').replaceChildren();
                el('cc').hidden=true;
                for(const {index,label} of d.variants){
                    const button=document.createElement('button');
                    button.textContent=label;
                    button.title=label+' · '+d.files[index].name;
                    button.setAttribute('aria-pressed',String(index===d.selected));
                    button.onclick=()=>{if(index!==d.selected)return run('switch',{index});};
                    el('variant').append(button);
                }
                const roles=['video','cover','subtitles'];
                for(const role of roles){
                    const index=role==='video'?d.selected:d.files.findIndex(f=>f.role===role && f.platform===platform);
                    attachment(role,d.files[index],index);
                    if(role==='subtitles' && index>=0){
                        el('cc').dataset.index=index;el('cc').hidden=false;
                    }
                }
                d.files.forEach((f,i)=>{
                    if(f.platform==='common' || (f.platform===platform && !roles.includes(f.role)))attachment(f.role,f,i);
                });
                const fields=platform==='tiktok'?['caption','first_comment']:['title','description','tags'];
                for(const field of fields)publication(field,d.counts[field]);
                el('text').dataset.missing=String(!Object.keys(d.counts).length);
            }
        }
        el('details').hidden=!d;
        for(const item of el('panel').querySelectorAll('button,select'))item.disabled=busy || item.dataset.missing==='true';
    };
}

