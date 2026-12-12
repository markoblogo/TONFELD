// Compact controls reuse the literal PLAYER/STUDIO components and the existing view.
export function createCollectionUI({act,getState,status,decorate}){
 const $=id=>document.getElementById(id);let key='',selected=null;
 const tags=value=>value.split(',').map(s=>s.trim().normalize('NFC')).filter(Boolean);
 const run=(action,data={})=>act(action,{...data,expectedRevision:getState().revision});
 for(const [id,icon,label]of[['collection-choose','folder','Choose collection folder'],['collection-stop','close','Cancel folder scan'],['collection-label-save','save','Save manual labels'],['collection-add','plus','Add this choice'],['collection-inspect','eye','Sample exact video frames'],['collection-export','save','Export selected choices as JSON'],['collection-reveal','files','Show selection JSON']])decorate(id,icon,label);
 $('collection-choose').onclick=()=>{status('Checking only the chosen folder…');run('collection-choose');};
 $('collection-stop').onclick=()=>window.studio.command('collection-cancel',{}).catch(e=>status(e.message,true));
 $('collection-label-save').onclick=()=>{if(selected)run('collection-labels',{sourceId:selected,labels:tags($('collection-labels').value)});};
 for(const edge of ['in','out'])$('collection-'+edge).onclick=()=>run('collection-mark',{edge});
 $('collection-add').onclick=()=>run('collection-add');$('collection-inspect').onclick=()=>run('collection-inspect');
 $('collection-export').onclick=async()=>{const ids=[...document.querySelectorAll('#collection-choices input:checked')].map(e=>e.value);const result=await run('collection-export',{...(ids.length?{selectionIds:ids}:{}),includeLocal:$('collection-local').checked});if(result?.packet)status((result.reused?'Reused':'Saved')+' selection JSON · '+result.packet.packetId);};
 $('collection-reveal').onclick=()=>run('collection-reveal');
 for(const id of ['collection-search','collection-filter-labels','collection-type','collection-min','collection-max'])$(id).oninput=()=>{key='';refresh(getState());};
 function refresh(state){
  const c=state?.collection,busy=!!state?.busy;const preview=c?.preview;selected=preview?.sourceId||selected;
  $('collection-folder').textContent=c?.folderName||'Choose a folder';$('collection-count').textContent=c?'('+c.groups.reduce((n,g)=>n+g.locations.length,0)+')':'';
  const fold=s=>s.normalize('NFC').toLowerCase(),name=fold($('collection-search').value),wanted=tags($('collection-filter-labels').value).map(fold),type=$('collection-type').value,min=$('collection-min').value,max=$('collection-max').value;
  const groups=(c?.groups||[]).filter(g=>(type==='all'||g.kind===type)&&wanted.every(t=>g.labels.some(v=>fold(v)===t))&&(!min&&!max||g.kind==='video'&&Number.isFinite(g.durationSec)&&g.durationSec>=Number(min||0)&&g.durationSec<=Number(max||Infinity))).map(g=>({...g,locations:g.locations.filter(l=>!name||fold(l.name).includes(name))})).filter(g=>g.locations.length);
  const next=JSON.stringify([groups,c?.selections,preview,c?.draft,busy]);if(next!==key){key=next;
   $('collection-items').replaceChildren(...groups.map(g=>{const box=document.createElement('article'),title=document.createElement('p');title.textContent=g.kind+(g.totalCopies>1?' · '+g.totalCopies+' identical copies'+(g.locations.length<g.totalCopies?' ('+g.locations.length+' shown)':''):'')+(g.durationSec===null?'':' · '+g.durationSec.toFixed(3)+' s');box.append(title);
    for(const l of g.locations){const row=document.createElement('div'),button=document.createElement('button'),text=document.createElement('span');row.className='collection-row';text.textContent=l.name+(l.error?' · '+l.error:'');button.disabled=busy||l.status!=='available';button.setAttribute('aria-pressed',String(preview?.locationId===l.id));button.onclick=()=>{selected=g.sourceId;run('collection-open',{locationId:l.id});};decorate(button,'eye','Preview '+l.name);row.append(button,text);box.append(row);}return box;}));
   const checked=new Set([...document.querySelectorAll('#collection-choices input:checked')].map(e=>e.value));
   $('collection-choices').replaceChildren(...(c?.selections||[]).map(choice=>{const row=document.createElement('div'),check=document.createElement('input'),label=document.createElement('label'),remove=document.createElement('button');row.className='collection-row';check.type='checkbox';check.value=choice.id;check.checked=checked.has(choice.id);check.setAttribute('aria-label','Export '+choice.name);label.append(check,document.createTextNode(choice.name+(choice.time?' · ['+choice.time.in+','+choice.time.out+') @ '+choice.time.timeBase:' · image')));remove.textContent='×';remove.title='Remove saved choice';remove.disabled=busy;remove.onclick=()=>run('collection-remove',{id:choice.id});row.append(label,remove);return row;}));
  }
  const group=c?.groups.find(g=>g.sourceId===selected);if(document.activeElement!==$('collection-labels'))$('collection-labels').value=(group?.labels||[]).join(', ');
  $('collection-choose').disabled=busy;$('collection-stop').disabled=!c?.scanning;
  $('collection-label-save').disabled=busy||!group;
  for(const id of ['in','out','inspect'])$('collection-'+id).disabled=busy||!preview||preview.kind!=='video'||!!preview.error||state.position?.mode!=='confirmed-still';
  $('collection-add').disabled=busy||!preview||!!preview.error||preview.kind==='video'&&(state.position?.mode!=='confirmed-still'||c?.draft?.inFrame===undefined||c?.draft?.outFrameExclusive===undefined);
  $('collection-export').disabled=busy||!c?.selections.length;$('collection-reveal').disabled=busy||!c?.lastExport;
  $('collection-range').textContent=preview?.kind==='image'?'Static image · no timeline':c?.draft?.inFrame!==undefined?'Frames ['+c.draft.inFrame+','+(c.draft.outFrameExclusive??'?')+') · Out is after the displayed frame.':'Preview a source, then mark In / Out.';
  $('collection-result').textContent=c?.lastExport?'Last JSON · '+c.lastExport.packetId:'Unchecked rows: export all. Paths are omitted unless enabled.';
  if(c?.error)status(c.error,true);
 }
 return {refresh};
}
