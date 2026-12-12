const { createHash } = require('node:crypto');
const { failure } = require('../studio-prototype/session');

const sides = ['A', 'B'];
const timeOf = (position) => position?.actualTime ?? position?.timeSec;
const noteHash = (note) => note ? createHash('sha256').update(JSON.stringify(Object.fromEntries(
    ['id', 'materialRevision', 'startSec', 'endSec', 'frameIndex', 'sourcePts', 'timeBase', 'text', 'category'].map((key) => [key, note[key]])
))).digest('hex') : null;
function inSource(source, time) { return Number.isFinite(time) && time >= source.startSec - 1e-8 && time < source.summary.duration - 1e-8; }
function validateMapping(input, sources) {
    if (!input || !['unconfirmed', 'same-edit', 'segments'].includes(input.mode)) throw failure('AB_INVALID_MAPPING');
    const mapping = { mode: input.mode, offsetSec: input.offsetSec ?? 0, segments: [] };
    if (!Number.isFinite(mapping.offsetSec) || Math.abs(mapping.offsetSec) > 7200) throw failure('AB_INVALID_MAPPING');
    if (input.mode === 'segments') {
        if (!Array.isArray(input.segments) || input.segments.length > 50) throw failure('AB_INVALID_MAPPING');
        mapping.segments = input.segments.map(({ aStart, aEnd, bStart }) => {
            if (![aStart, aEnd, bStart].every(Number.isFinite) || aEnd <= aStart || !inSource(sources.A, aStart) ||
                aEnd > sources.A.summary.duration + 1e-8 || !inSource(sources.B, bStart) || bStart + aEnd - aStart > sources.B.summary.duration + 1e-8) throw failure('AB_INVALID_MAPPING');
            return { aStart, aEnd, bStart };
        }).sort((a, b) => a.aStart - b.aStart);
        for (let i = 0; i < mapping.segments.length; i++) for (let j = i + 1; j < mapping.segments.length; j++) {
            const a = mapping.segments[i], b = mapping.segments[j];
            if (b.aStart < a.aEnd || a.bStart < b.bStart + b.aEnd - b.aStart && b.bStart < a.bStart + a.aEnd - a.aStart) throw failure('AB_AMBIGUOUS_MAPPING');
        }
    }
    return mapping;
}
function mapTime(pair, side, time) {
    if (!sides.includes(side) || !Number.isFinite(time)) return { status: 'unmapped' };
    const { sources, mapping } = pair;
    if (!mapping || mapping.mode === 'unconfirmed') return { status: 'unconfirmed' };
    let offset = mapping.offsetSec;
    if (mapping.mode === 'segments') {
        const segment = mapping.segments.find((s) => side === 'A' ? time >= s.aStart && time < s.aEnd : time >= s.bStart && time < s.bStart + s.aEnd - s.aStart);
        if (!segment) return { status: 'unmapped' };
        offset = segment.bStart - segment.aStart;
    }
    const aTime = side === 'A' ? time : time - offset, bTime = side === 'B' ? time : time + offset;
    return { status: inSource(sources.A, aTime) && inSource(sources.B, bTime) ? 'mapped' : 'out-of-range', aTime, bTime };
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
function mapNote(pair, note) {
    const start = mapTime(pair, 'A', note.startSec), endTime = note.endSec ?? note.startSec;
    const end = mapTime(pair, 'A', endTime > note.startSec ? endTime - 1e-8 : note.startSec);
    const section = pair.mapping.mode !== 'segments' || pair.mapping.segments.some((s) => note.startSec >= s.aStart && endTime <= s.aEnd + 1e-8);
    if (start.status !== 'mapped' || end.status !== 'mapped' || !section || Math.abs(start.bTime - start.aTime - (end.bTime - end.aTime)) > 1e-6) {
        throw failure('AB_UNMAPPED', 'Match the full note range in one explicit section before checking it on B.');
    }
    return start;
}

module.exports = { mapTime, mapNote, validateMapping, updatePosition, noteHash, timeOf };
