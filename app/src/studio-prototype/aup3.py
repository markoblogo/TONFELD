"""Read saved Audacity projects, never autosaves. No external entities."""
import io, json, sqlite3, struct, sys, time
from pathlib import Path
from xml.etree.ElementTree import Element


def require(ok, message='Invalid AUP3 structure'):
    if not ok:
        raise ValueError(message)


def document(db):
    require(not db.execute('SELECT 1 FROM autosave LIMIT 1').fetchone(),
            'Recover and save the project in Audacity first')
    rows = db.execute('SELECT dict,doc FROM project LIMIT 2').fetchall()
    require(len(rows) == 1)
    stream = io.BytesIO(b''.join(rows[0]))
    root = Element('root')
    stack = [root]
    names = {}
    encoding = None

    def number(fmt):
        return struct.unpack('<'+fmt, stream.read(struct.calcsize('<'+fmt)))[0]

    def string(short=False):
        length = number('H' if short else 'I')
        require(encoding and length <= 1048576)
        raw = stream.read(length)
        require(len(raw) == length)
        return raw.decode(encoding)

    for _ in range(250000):
        token = stream.read(1)
        if not token:
            break
        op = token[0]
        if op == 0:
            encoding = {1:'utf8', 2:'utf-16le', 4:'utf-32le'}[number('B')]
        elif op == 15:
            key = number('H')
            names[key] = string(True)
        elif op in (11,12):
            require(not string().strip() or len(stack)==1)
        else:
            require(1 <= op <= 10, 'Unsupported AUP3 token')
            name = names[number('H')]
            if op == 1:
                require(len(stack)<64)
                node = Element(name)
                stack[-1].append(node)
                stack.append(node)
            elif op == 2:
                require(len(stack)>1 and stack.pop().tag == name)
            else:
                value = string() if op == 3 else number('i?iqIfd'[op-4])
                if op in (9,10):
                    number('i')
                stack[-1].set(name,value)
    else:
        raise ValueError('Project too complex')
    require(len(stack)==1 and len(root)==1 and root[0].tag=='project')
    return root[0]


def samples(db, seq):
    fmt = seq.get('sampleformat')
    width = {131073:2, 262159:4}[fmt]
    count = 0
    for block in seq:
        require(block.tag == 'waveblock' and block.get('start') == count)
        key = block.get('blockid')
        if key < 0:
            require(-key <= 1048576)
            data = bytes(-key * width)
        else:
            row = db.execute('SELECT sampleformat,samples FROM sampleblocks WHERE blockid=?',(key,)).fetchone()
            require(row and row[0]==fmt and isinstance(row[1], bytes), 'Missing or inconsistent sample block')
            data = row[1]
        n, tail = divmod(len(data),width)
        require(n and not tail and n == block.get('length',n))
        count += n
        require(count <= seq.get("numsamples"))
        yield data
    require(count == seq.get('numsamples') and count > 0)


def interleave(db, sequences, out):
    width = {131073:2, 262159:4}[sequences[0].get('sampleformat')]
    readers = [samples(db,s) for s in sequences]
    buffers = [memoryview(b'') for _ in readers]
    while True:
        buffers = [b if b else memoryview(next(r,b'')) for b,r in zip(buffers,readers)]
        if not any(buffers):
            return
        require(all(buffers),'Unequal stereo lengths')
        length = min(map(len,buffers))
        data = bytearray(length*len(buffers))
        for channel,b in enumerate(buffers):
            for i in range(width):
                data[channel*width+i::width*len(buffers)] = b[i:length:width]
        out.write(data)
        buffers = [b[length:] for b in buffers]


def extract(db, dest):
    root = document(db)
    require(all(t.tag in ('wavetrack','labeltrack','tags','effects') for t in root),
            'Unsupported track type')
    require(not any(len(e) for e in root.iter('effects')), 'Render effects in Audacity first')
    tracks = root.findall('wavetrack')
    solo = any(t.get('solo') for t in tracks)
    clips, markers = [], []
    for label in root.iter('label'):
        require(label.get('t1',label.get('t'))==label.get('t'), 'Range labels require conversion')
        markers.append(dict(at=round(label.get('t')*48000),label=label.get('title','')))
    i = total = 0
    while i < len(tracks):
        left = tracks[i]
        pair = [left]
        i += 1
        if left.get('linked',0):
            require(left.get('channel')==0 and i<len(tracks) and tracks[i].get('channel')==1, 'Broken stereo pair')
            pair.append(tracks[i])
            i += 1
        else:
            require(left.get('channel',2)==2, 'Unpaired channel')
        rate = int(left.get('rate'))
        require(8000<=rate<=192000 and all(t.get('rate')==rate and not t.get('pan',0) for t in pair),
                'Unsupported pan or rate')
        lanes = [t.findall('waveclip') for t in pair]
        require(all(len(l)==len(lanes[0]) for l in lanes))
        for group in zip(*lanes):
            clip = group[0]
            for part in group:
                require(not part.get('centShift') and part.get('clipStretchRatio',1)==1 and
                        not part.findall('waveclip') and not any(len(e) for e in part.findall('envelope')),
                        'Render pitch, stretch, envelopes or cut lines first')
                require(all(part.get(k,0)==clip.get(k,0) for k in ('offset','trimLeft','trimRight')))
            seq = [s for part in group for s in part.findall('sequence')]
            require(len(seq)==len(pair) and len(clips)<16,'Unsupported channels or more than 16 clips')
            fmt = seq[0].get('sampleformat')
            require(all(s.get('sampleformat')==fmt for s in seq))
            require(fmt in (131073,262159),'Only 16-bit and float32 sample blocks supported')
            total += sum(s.get('numsamples') for s in seq)*4
            require(0<total<=536870912,'Project exceeds import limit')
            with (dest/str(len(clips))).open('xb') as out:
                interleave(db,seq,out)
                require(out.tell()<=total)
            offset = round(48000*clip.get('offset',0))
            start = max(-offset,round(48000*clip.get('trimLeft',0)))
            gain = 0 if left.get('mute') or (solo and not left.get('solo')) else left.get('gain',1)
            clips.append(dict(id=len(clips),lane=i-len(pair),name=clip.get('name') or left.get('name') or 'Audio',
                              fmt='f32le' if fmt==262159 else 's16le',channels=len(pair),rate=rate,
                              start=start,at=offset+start,tail=round(48000*clip.get('trimRight',0)),gain=gain))
    require(clips,'No audio clips')
    return dict(clips=clips,markers=markers)


if __name__=='__main__':
    source = Path(sys.argv[1]).resolve(strict=True)
    with sqlite3.connect(source.as_uri()+'?mode=ro&immutable=1',uri=True) as db:
        db.execute('PRAGMA trusted_schema=OFF')
        db.execute('PRAGMA query_only=ON')
        db.setlimit(sqlite3.SQLITE_LIMIT_LENGTH,16777216)
        deadline = time.monotonic()+20
        db.set_progress_handler(lambda: int(time.monotonic()>deadline),10000)
        require(dict(db.execute("SELECT name,type FROM sqlite_master WHERE name IN ('project','autosave','sampleblocks')")) ==
                dict(project='table',autosave='table',sampleblocks='table'))
        print(json.dumps(extract(db,Path(sys.argv[2])),allow_nan=False))
