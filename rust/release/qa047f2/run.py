from pathlib import Path
import subprocess as sp,os,sys
def play(name,file,**kw):
 d=Path.cwd()
 exe=d/'pair/TONFELD PLAYER R6-D.app/Contents/MacOS/PLAYER'
 assert exe.resolve().is_relative_to(d/'pair')
 out=d/name;out.mkdir()
 env=dict(os.environ,HOME=str(d/'home'),CFFIXED_USER_HOME=str(d/'home'),TMPDIR=str(d/'home/tmp'),TF_R3C_OUT=str(out),TF_R3C_TEST=str(d/file),TF_R3G_SINGLE='1',**kw)
 with (out/'player.log').open('w') as f:sp.run([exe],env=env,stderr=f,timeout=13,check=True)
if __name__=='__main__':play('physical','flash.mkv',TF047_PHYSICAL='1')
