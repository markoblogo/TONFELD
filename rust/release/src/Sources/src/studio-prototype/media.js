const rustJobs=require('../studio/jobs.cjs');
const { spawn } = require('node:child_process');

const fail = (code, message = code) => Object.assign(new Error(message), { code });
const {mediaTool}=require('../main/media_runtime');
const tools = { ffmpeg: mediaTool('ffmpeg',process.env.TONFELD_FFMPEG), ffprobe: mediaTool('ffprobe',process.env.TONFELD_FFPROBE) };
const activeProcesses = new Set();

function run(tool, args, { signal, onProgress, limit = 64 * 1024 * 1024, timeout = 120000 } = {}) {
    return new Promise((resolve, reject) => {
        if (signal?.aborted) return reject(fail('CANCELLED'));
        const managed=tool==='ffmpeg'||tool==='ffprobe';
        const child = spawn(managed?rustJobs.worker:(tools[tool]||tool),managed?['run',tool,String(timeout),...args]:args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
        activeProcesses.add(child);
        let stdout = '', stderr = '', bytes = 0, reason;
        const stop = (code) => {
            if (reason) return;
            reason = code; child.kill('SIGTERM');
            const kill = setTimeout(() => child.kill('SIGKILL'), 1000); kill.unref();
        };
        const cancel = () => stop('CANCELLED');
        const timer = setTimeout(() => stop('TOOL_TIMEOUT'), timeout); timer.unref();
        signal?.addEventListener('abort', cancel, { once: true });
        child.stdout.on('data', (data) => {
            bytes += data.length;
            if (bytes > limit) { stop('OUTPUT_LIMIT'); return; }
            stdout += data;
            onProgress?.(data.toString());
        });
        child.stderr.on('data', (data) => { stderr = (stderr + data).slice(-4096); });
        child.once('error', (error) => { cleanup(); reject(fail('TOOL_UNAVAILABLE', error.message)); });
        child.once('close', (code) => {
            cleanup();
            if (reason) reject(fail(reason));
            else if (code !== 0) reject(fail('TOOL_FAILED', stderr.trim() || tool + ': exit ' + code));
            else resolve(stdout);
        });
        function cleanup() { activeProcesses.delete(child); clearTimeout(timer); signal?.removeEventListener('abort', cancel); }
    });
}

async function probe(file, options = {}) {
    return JSON.parse(await run('ffprobe', ['-v', 'error', '-protocol_whitelist', 'file,pipe,fd', ...(options.inputArgs || []), '-show_streams', '-show_format', '-of', 'json', file], options));
}

async function inspectMedia(file, options = {}) {
    const data = await probe(file, options);
    const video = data.streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
    const audio = data.streams.find(s=>s.codec_type==='audio' && (options.audioIndex===undefined || s.index===options.audioIndex));
    if(options.audioIndex!=null && !audio) throw fail('TRACK_UNAVAILABLE');
    const seconds=Number(data.format.duration);
    if(!video && options.allowAudio && audio && seconds>0 && seconds<=7200)
        return {frames:[],video:null,origin:Number(data.format.start_time||0),duration:seconds,
            audio:{index:audio.index,codec:audio.codec_name,startTime:0,sampleRate:Number(audio.sample_rate)}};
    if (!video || !(video.width > 0) || !(video.height > 0) || video.width > 4096 || video.height > 2160 ||
        !Number.isFinite(Number(data.format.duration)) || Number(data.format.duration) > 7200) throw fail('UNSUPPORTED_MEDIA', 'Prototype requires a finite video up to 4096x2160 and two hours.');
    if (video.color_transfer && ['smpte2084', 'arib-std-b67'].includes(video.color_transfer)) throw fail('UNSUPPORTED_HDR');
    const raw = JSON.parse(await run('ffprobe', ['-v', 'error', '-threads', '6', '-protocol_whitelist', 'file,pipe,fd', ...(options.inputArgs || []), '-select_streams', String(video.index),
        '-show_frames', '-show_entries', 'frame=pts,best_effort_timestamp,duration,pkt_duration', '-of', 'json', file], options));
    const [numerator, denominator] = video.time_base.split('/').map(Number);
    const tick = numerator / denominator;
    const origin = Number(data.format.start_time || 0);
    const frames = raw.frames.map((f, index) => {
        const pts = Number(f.pts ?? f.best_effort_timestamp);
        return { index, pts, time: pts * tick - origin, duration: Number(f.duration || f.pkt_duration || 0) * tick };
    });
    if (!frames.length || frames.length > 200000 || frames.some((f, i) => !Number.isSafeInteger(f.pts) || !Number.isFinite(f.time) || i > 0 && f.time <= frames[i - 1].time)) throw fail('UNSUPPORTED_TIMESTAMPS');
    for (let i = 0; i < frames.length - 1; i++) frames[i].duration = frames[i + 1].time - frames[i].time;
    const last = frames.at(-1);
    if (!(last.duration > 0)) throw fail('UNKNOWN_LAST_FRAME_DURATION');
    const duration = last.time + last.duration;
    const color = { space: video.color_space || null, transfer: video.color_transfer || null, primaries: video.color_primaries || null, range: video.color_range || null };
    return { frames, origin, duration, video: { index: video.index, codec: video.codec_name, width: video.width, height: video.height, timeBase: video.time_base,
        color, colorAssessment: color.space && color.transfer && color.primaries ? 'tagged-sdr' : 'unknown-preview-color' },
        audio: audio ? { index: audio.index, codec: audio.codec_name, startTime: Number(audio.start_time || 0) - origin, sampleRate: Number(audio.sample_rate) } : null };
}
module.exports = { run, probe, inspectMedia, tools, stopAll: () => { for (const child of activeProcesses) child.kill('SIGTERM'); } };
