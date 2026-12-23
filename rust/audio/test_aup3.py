"""Small independent binary project fixtures. Run with Python 3.11+."""
import runpy
import sqlite3
import struct
import tempfile
import unittest
from pathlib import Path

reader = runpy.run_path(str(Path(__file__).resolve().parents[2]/'app/src/studio-prototype/aup3.py'))


class ImportTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dest = Path(tmp.name)
        self.db = sqlite3.connect(':memory:')
        self.addCleanup(self.db.close)
        self.db.executescript('''
            CREATE TABLE project(dict,doc);
            CREATE TABLE autosave(id);
            CREATE TABLE sampleblocks(blockid,sampleformat,samples);
            INSERT INTO sampleblocks VALUES(7,131073,x'01000200'),(2,131073,x'0300'),(1,131073,x'ffff');
        ''')
        names='project wavetrack waveclip sequence waveblock rate sampleformat numsamples start blockid channel'.split()
        dictionary=b'\0\1'+b''.join(struct.pack('<BHH',15,i,len(n))+n.encode() for i,n in enumerate(names))
        tag=lambda n:struct.pack('<BH',1,n)
        end=lambda n:struct.pack('<BH',2,n)
        attr=lambda n,v:struct.pack('<BHi',4,n,v)
        doc=tag(0)+tag(1)+attr(5,48000)+attr(10,2)+tag(2)+tag(3)+attr(6,131073)+attr(7,3)
        for start,key in [(0,7),(2,2)]:
            doc+=tag(4)+attr(8,start)+attr(9,key)+end(4)
        doc+=b''.join(end(i) for i in reversed(range(4)))
        self.db.execute('INSERT INTO project VALUES(?,?)',(dictionary,doc))

    def test_order(self):
        reader['extract'](self.db,self.dest)
        self.assertEqual((self.dest/'0').read_bytes(),struct.pack('<hhh',1,2,3))

    def test_autosave(self):
        self.db.execute('INSERT INTO autosave VALUES (1)')
        with self.assertRaises(ValueError):
            reader['extract'](self.db,self.dest)

    def test_missing(self):
        self.db.execute('DELETE FROM sampleblocks WHERE blockid=2')
        with self.assertRaises(ValueError):
            reader['extract'](self.db,self.dest)


if __name__=='__main__':
    unittest.main()
