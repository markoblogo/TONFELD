// Generated ground truth only; never scans the owner's media.
const fs = require('node:fs/promises');
const path = require('node:path');
const { run } = require('../src/studio-prototype/media');

async function createFixtures(root) {
    await fs.mkdir(root, { recursive: true });
    const fixtures = {};
    for (const [name, rate, filter, audio, offset] of [
        ['fractional', '30000/1001', null, true, 0],
        ['vfr', '30', 'select=if(lt(n\\,30)\\,1\\,not(mod(n\\,3)))', true, 0],
        ['offset', '30', null, true, 5],
        ['silent', '30', null, false, 0],
        ['untagged', '30', null, true, 0]
    ]) {
        const file = path.join(root, name + (offset ? '.mov' : '.mp4'));
        const args = ['-v', 'error', '-nostdin', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=' + rate + ':duration=4'];
        if (audio) args.push('-itsoffset', '0.18', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=4');
        if (filter) args.push('-vf', filter);
        args.push('-t', '4', '-c:v', 'libx264', '-preset', 'ultrafast', '-threads', '2', '-g', '90', '-bf', '2', '-pix_fmt', 'yuv420p', '-fps_mode', 'vfr');
        if (name !== 'untagged') args.push('-colorspace', 'bt709', '-color_trc', 'bt709', '-color_primaries', 'bt709', '-color_range', 'tv',
            '-x264-params', 'colorprim=bt709:transfer=bt709:colormatrix=bt709');
        if (audio) args.push('-c:a', 'aac');
        if (offset) args.push('-output_ts_offset', String(offset));
        args.push(file);
        await run('ffmpeg', args);
        fixtures[name] = file;
    }
    return fixtures;
}
module.exports = { createFixtures };
if (require.main === module) createFixtures(path.resolve(process.argv[2] || '../.tmp/studio-fixtures'))
    .then((files) => console.log(JSON.stringify(files))).catch((error) => { console.error(error); process.exitCode = 1; });
