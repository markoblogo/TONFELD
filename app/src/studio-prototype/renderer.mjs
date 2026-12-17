import './browser_renderer.mjs';
import { createDeliveryUI } from './delivery_renderer.mjs';
import { createCollectionUI } from './collection_renderer.mjs';
import { Input, UrlSource, ALL_FORMATS, CanvasSink, EncodedPacketSink } from './mediabunny.mjs';
const $ = (id) => document.getElementById(id);
const canvas = $('frame'), video = $('preview');
let input, sink, material, offset = 0, currentState, rendering = false, commandBusy = false;
let confirmedIndex = 0;
let editingNote = null, notesKey = '', sessionsKey = '', rangeKey = '';
let audioPreview=false;
let activePanel = 'notes';
let abMappingKey = '', abNotesKey = '', abChecksKey = '';
const status = (text, error = false) => { $('status').textContent = text; document.querySelector('footer').classList.toggle('error', error); };
window.studio.onSourceNotice?.(message => status(message, !message.startsWith('Framewright') && !message.startsWith('Opening')));
const command = (action, data) => window.studio.command(action, data);
const iconPaths = {
    play: 'M6 3l14 9-14 9z', pause: 'M8 4v16M16 4v16',
    previous: 'M5 4v16M19 4l-10 8 10 8z', next: 'M19 4v16M5 4l10 8-10 8z',
    eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    download: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4', copy: 'M8 8h12v13H8z M15 5V3H4v13h1',
    folder: 'M3 7V4h7l3 3h8v13H3z', plus: 'M12 4v16M4 12h16',
    save: 'M4 3h13l3 3v15H4z M8 3v6h8V3M8 21v-8h8v8',
    arrow: 'M4 12h16M14 6l6 6-6 6', close: 'M5 5l14 14M19 5L5 19',
    hide: 'M4 16h16', maximize: 'M4 4h16v16H4z',
    files: 'M4 7h7l2 3h8v11H3V7z M7 7V3h9l4 4v3',
    refresh: 'M20 9a8 8 0 1 0 0 7M20 3v6h-6'
};
function iconButton(id, name, label) {
    const button=typeof id==='string'?$(id):id; if(!button)return;
    button.title=label; button.setAttribute('aria-label',label); button.classList.add('icon-button');
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'); svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
    const shape=document.createElementNS(svg.namespaceURI,'path');shape.setAttribute('d',iconPaths[name]);svg.append(shape);button.replaceChildren(svg);
}
for (const [id,name,label] of [
    ['open','folder','Open video'],['session-new','plus','New session'],['session-rename','save','Save session name'],
    ['previous','previous','Previous exact frame'],['next','next','Next exact frame'],['play','play','Play video preview'],
    ['pause','pause','Pause and confirm exact frame'],['go-frame','arrow','Show frame number'],['go-time','eye','Show exact frame at time'],
    ['save-range','save','Save In / Out range'],['reveal','files','Show exported files'],['cancel','close','Cancel current export'],
    ['framewright-refresh','refresh','Refresh Framewright sources'],['app-hide','hide','Hide TONFELD'],
    ['app-maximize','maximize','Maximize or restore STUDIO'],['app-quit','close','Quit TONFELD']
]) iconButton(id,name,label);
$('workspace-select').onchange=()=>{ const mode=$('workspace-select').value; const web=document.body.classList.contains('web-mode');
    $('workspace-select').value=web?'browser':'studio';
    if(['browser','studio'].includes(mode)){ if(web!==(mode==='browser')) $('web-toggle').click(); return; }
    command('workspace',{mode}).catch(e=>status(e.message,true)); };
for(const action of ['hide','maximize','quit'])$('app-'+action).onclick=()=>command('app-'+action).catch(e=>status(e.message,true));

window.studio.onPlayerEnter?.(()=>{
    if(document.body.classList.contains('web-mode')) $('web-toggle').click();
    activePanel='notes';
    video.pause();
    status('Opening PLAYER source…');
});
window.studio.onPlayerFrame?.(({rgba,width,height,sequence,id,revision})=>{
    try {
        if(rendering || !currentState?.player || currentState.material?.id!==id) return;
        if(canvas.width!==width || canvas.height!==height) {canvas.width=width; canvas.height=height;}
        canvas.hidden=false; canvas.style.visibility='visible'; video.hidden=true;
        const pixels=new Uint8ClampedArray(rgba.buffer,rgba.byteOffset,rgba.byteLength);
        canvas.getContext('2d',{alpha:false}).putImageData(new ImageData(pixels,width,height),0,0);
    } finally { command('player-drawn',{sequence,id,revision}).catch(()=>{}); }
});
window.studio.onFrame(async (request) => {
    rendering = true;
    try {
        if (request.clear) {
            video.pause(); video.removeAttribute('src'); video.load(); video.hidden = true;
            input?.dispose(); input = null; sink = null; material = null; confirmedIndex = 0;
            canvas.style.visibility = 'hidden'; $('empty').hidden = false;
            $('source-name').textContent = 'Open a local video'; $('source-info').textContent = 'Your original stays in its folder.';
            window.studio.frameResult({ operationId: request.operationId, actualTime: 0 }); return;
        }
        if (request.image) {
            video.pause(); video.removeAttribute('src'); video.load(); video.hidden=true; canvas.hidden=false;
            input?.dispose(); input=null; sink=null; material=null; confirmedIndex=null;
            const picture=new Image(); picture.src=request.material.url; await picture.decode();
            canvas.width=picture.naturalWidth; canvas.height=picture.naturalHeight;
            canvas.getContext('2d',{alpha:false}).drawImage(picture,0,0);
            canvas.style.visibility='visible'; $('empty').hidden=true;
            window.studio.frameResult({operationId:request.operationId,image:true});
            status('Static image. Original bytes are pinned; there is no timeline.'); return;
        }
        if (request.control) {
            if (request.control.action === 'play') {
                canvas.hidden = true; video.hidden = false; video.currentTime = request.control.timeSec;
                await video.play();
            } else video.pause();
            window.studio.frameResult({ operationId: request.operationId, playing: !video.paused, timeSec: video.currentTime }); return;
        }
        video.pause(); video.hidden = true; canvas.hidden = false;
        if (request.load) {
            input?.dispose();
            input = new Input({ source: new UrlSource(request.material.url), formats: ALL_FORMATS });
            const track = await input.getPrimaryVideoTrack();
            if (!track || !await track.canDecode()) throw new Error('This Electron build cannot decode the video codec.');
            const times = [];
            for await (const packet of new EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) times.push(packet.timestamp);
            times.sort((a, b) => a - b);
            const frames = request.material.frames;
            if (times.length !== frames.length) throw new Error('Decoder/source frame-count mismatch.');
            offset = times[0] - frames[0].time;
            for (let i = 0; i < times.length; i++) {
                if (Math.abs(times[i] - offset - frames[i].time) > 0.00001) throw new Error('Decoder/source presentation-time mismatch at frame ' + i);
            }
            material = request.material;
            sink = new CanvasSink(track, { poolSize: 1 });
            canvas.width = material.video.width; canvas.height = material.video.height;
            video.src = material.url;
        }
        if (material?.id !== request.material.id || material.revision !== request.material.revision) throw new Error('Source revision mismatch.');
        const result = await sink.getCanvas(request.frame.time + offset + 1e-8);
        if (!result || Math.abs(result.timestamp - offset - request.frame.time) > 0.00001) throw new Error('Decoded frame differs from requested source PTS.');
        if(canvas.width!==material.video.width || canvas.height!==material.video.height) {
            canvas.width=material.video.width; canvas.height=material.video.height;
        }
        canvas.getContext('2d', { alpha: false }).drawImage(result.canvas, 0, 0);
        canvas.style.visibility = 'visible'; $('empty').hidden = true; confirmedIndex = request.frame.index;
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        window.studio.frameResult({ operationId: request.operationId, actualTime: result.timestamp - offset, decoderTime: result.timestamp });
        status(material.video.colorAssessment === 'unknown-preview-color'
            ? 'Exact frame confirmed. Source color tags are missing; preview color is unqualified.'
            : 'Exact frame confirmed. Exports remain bound to this source version.');
    } catch (error) {
        canvas.style.visibility = 'hidden';
        status(error.message, true);
        window.studio.frameResult({ operationId: request.operationId, error: error.message });
    } finally { rendering = false; }
});

function refresh(state) {
    if(audioPreview && state?.material?.video!==null) {
        $('empty').textContent='One frame. One moment. Exact.';
        $('mode').title='';
        audioPreview=false;
    }
    currentState = state;
    refreshStudio(state);
    const photo=state?.collection?.preview?.kind==='image';
    document.querySelector('.transport').hidden=photo; document.querySelector('.time-controls').hidden=photo;
    if(photo){$('source-name').textContent=state.collection.preview.name;$('source-info').textContent='Static image · original bytes pinned';$('position').textContent='No timeline';$('mode').textContent='IMAGE';}
    const active = !photo && !!state?.material && !state?.sourceError;
    const busy = commandBusy || rendering || !!state?.busy;
    for (const id of ['previous', 'next', 'go-frame', 'go-time', 'play', 'pause', 'export']) $(id).disabled = !active || busy;
    $('open').disabled = busy || !!state?.comparison || !!state?.player;
    if(state?.player) $('open').title='Create a new session to open another file';
    else $('open').title='Open a local video';
    if (state?.sourceError) status(state.sourceError + ': reopen the source to continue.', true);
    if (!active) return;
    const m = state.material;
    if (state.studio && state.position?.mode !== 'confirmed-still') $('export').disabled = true;
    $('source-name').textContent = state.delivery?.heading || m.name;
    $('source-name').title = state.delivery ? state.delivery.heading+' · '+m.name : m.name;
    if(state.player) {
        const {audio,sub,audioDelay,subDelay}=state.player;
        $('source-info').textContent=['PLAYER',m.duration.toFixed(3)+' s','Audio '+(audio?.id??'off')+(audioDelay?' ('+audioDelay+' s)':''),
            'Subs '+(sub?.id??'off')+(subDelay?' ('+subDelay+' s)':'')].join(' · ');
        if(!m.video) {
            for(const id of ['previous','next','go-frame','export','save-range','note-save']) $(id).disabled=true;
            $('empty').hidden=false;
            $('empty').textContent='AUDIO  ·  '+(state.position?.timeSec??0).toFixed(3)+' s';
            $('mode').title='Audio preview · Use Play or Go to time';
            if(!audioPreview) status('Audio preview · Use Play or Go to time.');
            audioPreview=true;
            if(document.activeElement!==$('time')) $('time').value=(state.position?.timeSec??0).toFixed(3);
        }
    } else $('source-info').textContent = m.video.width + ' × ' + m.video.height + ' · ' + m.frameCount + ' frames · ' + m.duration.toFixed(3) + ' s · ' + (m.audio ? 'source audio' : 'no source audio');
    $('frame-index').max = Math.max(0,m.frameCount - 1);
    if (state.position?.mode === 'confirmed-still') {
        $('position').textContent = 'Frame ' + state.position.frameIndex + ' · ' + state.position.actualTime.toFixed(6) + ' s';
        $('mode').textContent = 'CONFIRMED STILL';
        if (document.activeElement !== $('frame-index')) $('frame-index').value = state.position.frameIndex;
        if (document.activeElement !== $('time')) $('time').value = state.position.actualTime.toFixed(6);
    } else { $('position').textContent = 'Preview · ' + (state.player ? state.position?.timeSec??0 : video.currentTime).toFixed(3) + ' s'; $('mode').textContent = state.position?.mode==='paused-preview'?'PAUSED':'CONTINUOUS PREVIEW'; }
    const job = state.job;
    if (job) {
        $('progress').value = job.progress;
        $('job').textContent = job.phase === 'complete' ? (job.kind === 'inspection' ? 'Inspection PNGs, preview sheets and manifest ready. Viewing pending.' : 'PNG, WAV, MP4 and timing receipt ready.') : job.phase + (job.error ? ': ' + job.error.message : '');
        $('cancel').disabled = ['complete', 'cancelled', 'failed', 'committing', 'unavailable', 'interrupted'].includes(job.phase);
        $('reveal').disabled = job.phase !== 'complete';
    } else { $('progress').value = 0; $('job').textContent = 'No export yet'; $('cancel').disabled = true; $('reveal').disabled = true; }
}
async function act(action, data) {
    commandBusy = true; refresh(currentState);
    try {
        const result = await command(action, data);
        if (result?.sessionId) refresh(result);
        if (result?.sources) setFramewrightSources(result.sources);
        if (result?.packetId) status('Framewright review packet registered. Source review remains pending.');
        return result;
    }
    catch (error) { status(error.message, true); }
    finally { commandBusy = false; refresh(await command('state')); }
}
const deliveryUI=createDeliveryUI({act,status,decorate:iconButton,getState:()=>currentState,show:()=>{activePanel='framewright';}});
const collectionUI=createCollectionUI({act,getState:()=>currentState,status,decorate:iconButton});
const seek = (data) => act('seek', { ...data, expectedRevision: currentState.revision });
$('open').onclick = () => { status('Reading source and checking frame timestamps…'); act('choose'); };
$('previous').onclick = () => seek({ frameIndex: Math.max(0, confirmedIndex - 1) });
$('next').onclick = () => seek({ frameIndex: Math.min(currentState.material.frameCount - 1, confirmedIndex + 1) });
$('go-frame').onclick = () => seek({ frameIndex: Number($('frame-index').value) });
$('go-time').onclick = () => seek({ timeSec: Number($('time').value) });
$('play').onclick = async () => {
    if(currentState.player) return act('transport',{action:'play',expectedRevision:currentState.revision});
    canvas.hidden = true; video.hidden = false;
    video.currentTime = currentState.position?.actualTime ?? video.currentTime;
    try { await video.play(); status('Continuous audiovisual preview. Pause & exact frame confirms a source frame.'); }
    catch (error) { status(error.message, true); }
};
$('pause').onclick = async () => {
    if(currentState.player) {
        if(currentState.position?.mode==='confirmed-still') return;
        return act('transport',{action:'pause',expectedRevision:currentState.revision});
    }
    const timeSec = video.currentTime; video.pause(); seek({ timeSec: Math.min(timeSec, currentState.material.duration - 1e-6) }); };
for (const name of ['play', 'pause', 'timeupdate']) video.addEventListener(name, () => {
    if (!rendering && material && !video.hidden) command('preview-state', { materialId: material.id, playing: !video.paused, timeSec: video.currentTime });
});
$('export').onclick = () => act('export', { startSec: Number($('in').value), endSec: Number($('out').value), expectedRevision: currentState.revision });
$('cancel').onclick = () => act('cancel', { jobId: currentState.job.id });
$('reveal').onclick = () => act('reveal');
setInterval(async () => { try { refresh(await command('state')); } catch { /* Closing window. */ } }, 250);
await command('ready');

function refreshStudio(state) {
    for (const id of ['web-toggle','workspace-select','app-hide','app-maximize','app-quit']) $(id).hidden = !state?.embedded;
    if (!state?.studio) return;
    document.title = 'TONFELD · STUDIO';
    document.body.classList.add('studio-mode'); $('studio-mode').textContent = 'STUDIO / REVIEW';
    $('engine-info').textContent = 'Mediabunny · MPL-2.0 · Originals remain in their folders.';
    $('studio-library').hidden = false;
    document.querySelectorAll('.studio-only').forEach((item) => { item.hidden = false; });
    $('prototype-checks').hidden = true;
    const key = JSON.stringify([state.sessionId, state.sessions.map((s) => [s.id, s.title, s.sourceName])]);
    if (key !== sessionsKey) {
        sessionsKey = key;
        $('sessions').replaceChildren(...state.sessions.map((s) => { const option = document.createElement('option'); option.value = s.id; option.textContent = s.title; return option; }));
        $('sessions').value = state.sessionId;
    }
    if (document.activeElement !== $('session-title')) $('session-title').value = state.title;
    const selectedRange = JSON.stringify([state.sessionId, state.material?.revision, state.range]);
    if (selectedRange !== rangeKey) {
        rangeKey = selectedRange;
        $('in').value = state.range?.startSec ?? 0; $('out').value = state.range?.endSec ?? Math.min(2, state.material?.duration || 2);
    }
    const keyNotes = JSON.stringify([state.sessionId, state.notes, state.sourceError]);
    if (keyNotes !== notesKey) {
        notesKey = keyNotes;
        $('note-count').textContent = String(state.notes.length);
        $('notes').replaceChildren(...state.notes.map((note) => {
            const row = document.createElement('article'); row.className = 'note' + (note.stale ? ' stale' : '') + (note.status === 'resolved' ? ' resolved' : '');
            const label = document.createElement('small'); label.textContent = note.startSec.toFixed(3) + ' s' + (note.endSec === null ? '' : ' – ' + note.endSec.toFixed(3) + ' s') +
                ' · ' + note.category + ' · ' + (note.stale ? 'earlier source version' : note.status);
            const text = document.createElement('p'); text.textContent = note.text;
            const actions = document.createElement('div'); actions.className = 'actions';
            const button = (label, callback) => { const node = document.createElement('button'); node.textContent = label; node.onclick = callback; actions.append(node); return node; };
            const jump = button('Go to frame', () => act('note-jump', { id: note.id, expectedRevision: currentState.revision }));
            jump.dataset.unavailable = note.stale || !!state.sourceError ? 'true' : 'false';
            button(note.status === 'resolved' ? 'Reopen' : 'Resolve', () => act('note-update', { id: note.id, status: note.status === 'resolved' ? 'open' : 'resolved', expectedRevision: currentState.revision }));
            button('Edit', () => { editingNote = note.id; $('note-text').value = note.text; $('note-category').value = note.category; $('note-save').textContent = 'Save note'; $('note-edit-cancel').hidden = false; $('note-text').focus(); });
            row.append(label, text, actions); return row;
        }));
    }
    refreshComparison(state);
    deliveryUI(state,commandBusy||state.busy);
    collectionUI.refresh(state); $('studio-collection').hidden=activePanel!=='collection';
    $('studio-comparison').hidden = activePanel !== 'comparison';
    $('export-panel').hidden = activePanel !== 'export'; $('studio-notes').hidden = activePanel !== 'notes'; $('studio-framewright').hidden = activePanel !== 'framewright';
    document.querySelectorAll('#studio-tabs button').forEach((button) => button.setAttribute('aria-selected', String(button.dataset.panel === activePanel)));
    document.querySelectorAll('#notes button').forEach((button) => { button.disabled = !!state.busy || commandBusy || button.dataset.unavailable === 'true'; });
    $('save-status').textContent = state.saveError ? 'Not saved' : state.busy ? 'Working…' : 'Saved on this Mac';
    if (state.saveError) status('Review could not be saved: ' + state.saveError + '. Keep this window open and check available storage.', true);
    for (const id of ['sessions', 'session-new', 'session-rename', 'save-range', 'note-save', 'framewright-choose', 'framewright-refresh', 'framewright-import', 'framewright-export']) $(id).disabled = !!state.busy || commandBusy;
    $('save-range').disabled ||= !state.material || !!state.sourceError;
    $('note-save').disabled ||= !editingNote && (!state.material || !!state.sourceError);
    $('framewright-project').textContent = state.binding ? state.binding.name + (state.binding.subject ? ' · ' + state.binding.subject : '') : 'No project connected';
    $('framewright-choose').disabled ||= !!state.comparison; $('framewright-import').disabled ||= !!state.comparison;
    $('framewright-export').disabled ||= !state.binding?.subject || !state.material || !!state.sourceError;
    if (state.binding?.lastTransfer) $('framewright-result').textContent = 'Review packet registered with ' + state.binding.lastTransfer.artifactIds.length + ' artifacts. Source review remains pending.';
}
function setFramewrightSources(sources) {
    const videos = sources.filter((s) => /\.(mp4|mov|mkv|webm)$/i.test(s.file));
    for (const id of ['framewright-source', 'ab-source-a', 'ab-source-b']) {
        $(id).replaceChildren(...videos.map((source) => {
            const option = document.createElement('option'); option.value = source.subject; option.textContent = source.subject + ' · ' + source.name; return option;
        }));
    }
    if (videos.length > 1) $('ab-source-b').selectedIndex = 1;
    if (currentState?.binding?.subject) $('framewright-source').value = currentState.binding.subject;
}
function endEdit() { editingNote = null; $('note-text').value = ''; $('note-save').textContent = 'Add note at frame'; $('note-edit-cancel').hidden = true; }
$('session-new').onclick = () => { endEdit(); act('session-new', { expectedRevision: currentState.revision }); };
$('sessions').onchange = () => { endEdit(); act('session-select', { id: $('sessions').value, expectedRevision: currentState.revision }); };
$('session-rename').onclick = () => act('session-rename', { title: $('session-title').value, expectedRevision: currentState.revision });
$('save-range').onclick = () => act('range', { startSec: Number($('in').value), endSec: Number($('out').value), expectedRevision: currentState.revision });
$('note-save').onclick = async () => {
    const result = editingNote ? await act('note-update', { id: editingNote, text: $('note-text').value, category: $('note-category').value, expectedRevision: currentState.revision })
        : await act('note-add', { text: $('note-text').value, category: $('note-category').value, expectedRevision: currentState.revision,
            ...($('note-range').checked ? { startSec: Number($('in').value), endSec: Number($('out').value) } : {}) });
    if (result?.sessionId) endEdit();
};
$('note-edit-cancel').onclick = endEdit;
$('framewright-choose').onclick = () => act('framewright-choose');
$('framewright-refresh').onclick = () => act('framewright-status');
$('framewright-import').onclick = () => { endEdit(); act('framewright-import', { subject: $('framewright-source').value, expectedRevision: currentState.revision }); };
$('framewright-export').onclick = () => act('framewright-export', { expectedRevision: currentState.revision });
document.querySelectorAll('#studio-tabs button').forEach((button) => { button.onclick = () => { activePanel = button.dataset.panel; refreshStudio(currentState); }; });

function refreshComparison(state) {
    const pair = state.comparison, busy = !!state.busy || commandBusy;
    $('ab-strip').hidden = !pair; $('ab-pick').hidden = !!pair; $('ab-tools').hidden = !pair;
    $('ab-create').disabled = busy || !state.binding || !$('ab-source-a').value || !$('ab-source-b').value;
    if (!pair) return;
    $('ab-pins').textContent = ['A', 'B'].map((side) => side + ' · ' + pair.sources[side].pin.subject + ' · ' + pair.sources[side].revision.slice(0, 12)).join('\n');
    for (const side of ['A', 'B']) {
        $('ab-side-' + side.toLowerCase()).setAttribute('aria-pressed', String(pair.activeSide === side));
        $('ab-side-' + side.toLowerCase()).disabled = busy;
    }
    const errors = Object.entries(pair.sourceErrors).map(([side, code]) => side + ': ' + code).join(' · ');
    $('ab-position').textContent = pair.activeSide + ' · ' + pair.mappingStatus + (pair.commonTimeSec === null ? '' : ' · A ' + pair.commonTimeSec.toFixed(3) + ' s') + (errors ? ' · ' + errors : '');
    if (abMappingKey !== pair.mapping.id) {
        abMappingKey = pair.mapping.id; $('ab-settings').open = pair.mapping.mode === 'unconfirmed'; $('ab-mode').value = pair.mapping.mode; $('ab-offset').value = pair.mapping.offsetSec;
        $('ab-sections').replaceChildren(...pair.mapping.segments.map((segment, index) => {
            const row = document.createElement('p'); row.textContent = 'A ' + segment.aStart + '–' + segment.aEnd + ' → B ' + segment.bStart + ' ';
            const remove = document.createElement('button'); remove.textContent = 'Remove';
            remove.onclick = () => abAct('comparison-mapping', { mode: 'segments', segments: currentState.comparison.mapping.segments.filter((_s, i) => i !== index) });
            row.append(remove); return row;
        }));
    }
    $('ab-manual').hidden = $('ab-mode').value !== 'segments';
    if (document.activeElement !== $('ab-time') && pair.commonTimeSec !== null) $('ab-time').value = pair.commonTimeSec.toFixed(6);
    const referenceNotes = state.notes.filter((n) => n.materialRevision === pair.sources.A.revision);
    const noteKey = JSON.stringify([pair.id, referenceNotes]);
    if (noteKey !== abNotesKey) {
        abNotesKey = noteKey; const selected = $('ab-note').value;
        $('ab-note').replaceChildren(...referenceNotes.map((note) => {
            const option = document.createElement('option'); option.value = note.id; option.textContent = note.startSec.toFixed(3) + ' s · ' + note.text.slice(0, 90); return option;
        }));
        if (referenceNotes.some((n) => n.id === selected)) $('ab-note').value = selected;
    }
    const checkKey = JSON.stringify([pair.id, pair.verifications]);
    if (checkKey !== abChecksKey) {
        abChecksKey = checkKey;
        $('ab-verifications').replaceChildren(...pair.verifications.map((check) => {
            const row = document.createElement('article'); if (check.stale) row.className = 'stale';
            for (const value of [check.result + ' · ' + check.actor + (check.stale ? ' · context changed or source unavailable' : ''), check.noteSnapshot.text, check.comment,
                'A ' + check.frames.A.timeSec.toFixed(3) + ' s ↔ B ' + check.frames.B.timeSec.toFixed(3) + ' s · ' + check.checkedAt]) {
                const p = document.createElement('p'); p.textContent = value; row.append(p);
            }
            const reveal = document.createElement('button'); reveal.textContent = 'Evidence frames'; reveal.onclick = () => act('comparison-reveal', { id: check.id }); row.append(reveal); return row;
        }));
    }
    for (const id of ['ab-map', 'ab-add-section', 'ab-go', 'ab-check-sources', 'ab-prepare', 'ab-verify']) $(id).disabled = busy;
    $('ab-go').disabled ||= pair.mapping.mode === 'unconfirmed';
    $('ab-prepare').disabled ||= !$('ab-note').value;
    $('ab-verify').disabled ||= pair.activeSide !== 'B' || state.position?.mode !== 'confirmed-still' || pair.mappingStatus !== 'mapped' ||
        !$('ab-note').value || pair.reviewingNoteId !== $('ab-note').value || !!Object.keys(pair.sourceErrors).length;
    document.querySelectorAll('#ab-sections button, #ab-verifications button').forEach((button) => { button.disabled = busy; });
}
const abAct = (action, data = {}) => act(action, { ...data, expectedRevision: currentState.revision });
$('ab-create').onclick = () => abAct('comparison-create', { aSubject: $('ab-source-a').value, bSubject: $('ab-source-b').value });
for (const side of ['A', 'B']) $('ab-side-' + side.toLowerCase()).onclick = () => abAct('comparison-switch', { side });
$('ab-map').onclick = () => abAct('comparison-mapping', { mode: $('ab-mode').value, offsetSec: Number($('ab-offset').value), segments: currentState.comparison.mapping.segments });
$('ab-add-section').onclick = () => abAct('comparison-mapping', { mode: 'segments', segments: [...currentState.comparison.mapping.segments,
    { aStart: Number($('ab-a-start').value), aEnd: Number($('ab-a-end').value), bStart: Number($('ab-b-start').value) }] });
$('ab-go').onclick = () => abAct('comparison-seek', { timeSec: Number($('ab-time').value) });
$('ab-check-sources').onclick = () => abAct('comparison-check');
$('ab-prepare').onclick = () => abAct('comparison-note', { id: $('ab-note').value });
$('ab-verify').onclick = async () => {
    const result = await abAct('comparison-verify', { noteId: $('ab-note').value, actor: $('ab-actor').value, result: $('ab-verdict').value, comment: $('ab-comment').value });
    if (result?.sessionId) $('ab-comment').value = '';
};
