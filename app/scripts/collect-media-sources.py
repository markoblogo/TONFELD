"""Build-time corresponding-source materials from the installed matching recipes."""
import concurrent.futures, hashlib, json, os, pathlib, shutil, subprocess, sys, tempfile, urllib.request
root=pathlib.Path(__file__).resolve().parents[1]
runtime=root/'native/runtime/darwin-arm64'
output=root.parent/'.tmp/media18-sources';output.mkdir(parents=True,exist_ok=True)
manifest=json.loads((runtime/'manifest.json').read_text())
recipes=[str(pathlib.Path(f['keg'])/'.brew'/(f['name']+'.rb')) for f in manifest['formulae']]
raw=subprocess.check_output(['/opt/homebrew/bin/brew','ruby',str(root/'scripts/media-source-specs.rb'),*recipes],env={**os.environ,'HOMEBREW_NO_AUTO_UPDATE':'1'})
specs=json.loads(raw);(output/'source-specs.json').write_bytes(raw)
shutil.copytree(runtime/'recipes',output/'recipes',dirs_exist_ok=True);shutil.copytree(runtime/'licenses',output/'licenses',dirs_exist_ok=True)
jobs=[]
for f in specs:
 for kind,source in [('source',f['source']),*[(str(r['name']),r) for r in f['resources']],*[(str(i)+'-patch',r) for i,r in enumerate(f['patches'])]]:
  name=f['name']+'-'+kind
  jobs.append((name,source))
archives=output/'archives';archives.mkdir(exist_ok=True)
def sha(file):
 h=hashlib.sha256()
 with file.open('rb') as stream:
  for chunk in iter(lambda:stream.read(1024*1024),b''):h.update(chunk)
 return h.hexdigest()
def fetch(job):
 name,spec=job;url=spec['url'];expected=spec.get('checksum') or '';options=spec.get('specs') or {}
 if not url:raise RuntimeError('No source URL '+name)
 git=bool(options.get('revision') or options.get('tag')) and not expected
 target=archives/(name+('.tar.gz' if git else '-'+pathlib.PurePosixPath(url.split('?')[0]).name))
 if target.exists() and (not expected or sha(target)==expected):return {'name':name,'file':target.name,'url':url,'sha256':sha(target),'git':options if git else None}
 if git:
  revision=options.get('revision') or options.get('tag')
  with tempfile.TemporaryDirectory(prefix='source-',dir=output) as temp:
   subprocess.run(['git','init','-q',temp],check=True)
   subprocess.run(['git','-C',temp,'remote','add','origin',url],check=True)
   subprocess.run(['git','-C',temp,'fetch','--quiet','--depth','1','origin',revision],check=True)
   commit=subprocess.check_output(['git','-C',temp,'rev-parse','FETCH_HEAD'],text=True).strip()
   if options.get('revision') and commit!=options['revision']:raise RuntimeError('Git revision mismatch '+name)
   subprocess.run(['git','-C',temp,'checkout','--quiet','--detach',commit],check=True)
   # Formula resources explicitly carry shaderc's pinned source dependencies.
   subprocess.run(['git','-C',temp,'submodule','update','--init','--recursive','--quiet'],check=True)
   for repo in pathlib.Path(temp).rglob('.git'):
    if repo.is_dir():shutil.rmtree(repo)
    else:repo.unlink()
   subprocess.run(['tar','-czf',str(target),'-C',temp,'.'],check=True)
 else:
  request=urllib.request.Request(url,headers={'User-Agent':'TONFELD-source-materials/0.18'})
  temporary=target.with_suffix(target.suffix+'.partial')
  with urllib.request.urlopen(request,timeout=120) as response,temporary.open('wb') as stream:shutil.copyfileobj(response,stream)
  if expected and sha(temporary)!=expected:raise RuntimeError('Source checksum mismatch '+name)
  temporary.replace(target)
 return {'name':name,'file':target.name,'url':url,'sha256':sha(target),'git':options if git else None}
results=[];errors=[]
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
 for job,future in [(j,pool.submit(fetch,j)) for j in jobs]:
  try:results.append(future.result());print('SOURCE',job[0],'OK',flush=True)
  except Exception as error:errors.append({'name':job[0],'error':str(error)});print('SOURCE',job[0],'FAIL',str(error),flush=True)
(output/'downloads.json').write_text(json.dumps({'sources':results,'errors':errors},indent=2)+'\n')
if errors:sys.exit(1)
print('MEDIA_SOURCES_READY',len(results))
