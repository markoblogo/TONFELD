"""Read the PyInstaller notice from the hash-pinned upstream executable."""
import hashlib
import struct
import zlib

MAC_SHA = '1f5896e8d8f6a29c97ce1b9831923284cbe852d086a52b9d7286065e5bbed619'
SOURCE_SHA = '8376e3b29d340851a8e17fe1d061dc78c9e9ff137f0e3bc21581105039acec25'


def notices(data):
    if hashlib.sha256(data).hexdigest() != MAC_SHA:
        raise ValueError('Unrecognized yt-dlp_macos')
    cookie = data.rindex(b'MEI\014\013\012\013\016')
    length, toc, size = struct.unpack_from('!3I', data, cookie + 8)
    base = cookie + 88 - length
    pos = base + toc
    while pos < base + toc + size:
        step, offset, stored, raw, compressed = struct.unpack_from('!4IB', data, pos)
        if step < 19:
            raise ValueError('Bad TOC')
        name = data[pos+18:pos+step].rstrip(b'\0')
        pos += step
        if name == b'THIRD_PARTY_LICENSES.txt':
            buf = data[base+offset:base+offset+stored]
            text = zlib.decompress(buf) if compressed else buf
            if len(text) == raw and text.startswith(b'THIRD-PARTY LICENSES'):
                return text
    raise ValueError('Missing yt-dlp notices')
