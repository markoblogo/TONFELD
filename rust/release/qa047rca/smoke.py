from pathlib import Path
import sys,subprocess,tempfile,os
root=Path(sys.argv[1]).resolve()
assert root.parent.name=='TONFELD-047RCA' and root.is_relative_to(Path.home()/'Library')
source=Path(__file__).resolve().parents[1]/'smoke.py'
code=source.read_text().replace('env=dict(HOME=str(temp),','env=dict(CFFIXED_USER_HOME=str(temp),HOME=str(temp),')
assert 'CFFIXED_USER_HOME=' in code
exec(compile(code,str(source),'exec'),{'__file__':str(source)})
