const rustReview = require('./review.cjs');
const { createHash } = require('node:crypto');
const { failure } = require('../studio-prototype/session');

const sides = ['A', 'B'];
const timeOf = (position) => position?.actualTime ?? position?.timeSec;
const noteHash = (note) => note ? createHash('sha256').update(JSON.stringify(Object.fromEntries(
    ['id', 'materialRevision', 'startSec', 'endSec', 'frameIndex', 'sourcePts', 'timeBase', 'text', 'category'].map((key) => [key, note[key]])
))).digest('hex') : null;
function validateMapping(input,sources){
    if(input?.offsetSec!=null&&!Number.isFinite(input.offsetSec))throw failure('AB_INVALID_MAPPING');
    return rustReview.review('mapping',{input:{mode:input?.mode,offsetSec:input?.offsetSec,segments:input?.segments},sources:rustReview.sources(sources)});
}
function mapTime(pair,side,time){
    return rustReview.review('map',{side,time,mapping:pair.mapping,sources:rustReview.sources(pair.sources)});
}
function updatePosition(record, position) {
    const pair = record.comparison;
    if (!pair) return;
    const time = timeOf(position);
    if (!Number.isFinite(time)) return;
    pair.sideTimes[pair.activeSide] = time;
    pair.unmatchedStatus = null;
    const mapped = mapTime(pair, pair.activeSide, time);
    pair.commonTimeSec = mapped.status === 'mapped' ? mapped.aTime : null;
}
function mapNote(pair,note){
    return rustReview.review('mapNote',{mapping:pair.mapping,sources:rustReview.sources(pair.sources),arg:{startSec:note.startSec,endSec:note.endSec}});
}

module.exports = { mapTime, mapNote, validateMapping, updatePosition, noteHash, timeOf };
